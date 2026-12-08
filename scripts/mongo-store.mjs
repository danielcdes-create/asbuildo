import { mergeMeasurementPhotoState } from '../js/domain/photoDimensionMerge.js';
/**
 * Store D-S5 em MongoDB (database `asbuildo`). Mesma interface de sync-store.
 */
import { buildSessionFile, parseSessionFile } from '../js/domain/sessionFile.js';
import { SESSION_SCHEMA_VERSION } from '../js/domain/session.js';
import { isSafeSessionId } from './sync-store.mjs';
import {
  CATALOG_DOC_ID,
  COLLECTIONS,
  MAX_STORE_SNAPSHOTS,
  isSafeMongoId,
  mediaReferenceIds,
  joinSessionFromMongo,
  libraryFromSessionDocs,
  projectDocFromSessions,
  rawSessionFromSyncBody,
  checkSyncSessionSchema,
  snapshotFromMongoDoc,
  snapshotToMongoDoc,
  splitSessionForMongo,
} from './mongo-documents.mjs';
import {
  applyDeletedMedia,
  normalizeDeletedMedia,
  mergeStoredSessionMedia,
  shouldPruneStoredMedia,
} from '../js/domain/sessionFile.js';
import {
  measurementAssetDocument,
  checkExpectedRevision,
  hasMeasurementPhotos,
  deletedSessionResult,
} from './measurement-assets.mjs';
import { unionCustomProfiles } from '../js/domain/profiles.js';
import { getAsbuildoDb, resolveAsbuildoDbName } from './mongo-client.mjs';
import { splitMeasurementMedia, joinMeasurementMedia } from './measurement-media-chunks.mjs';

/**
 * @param {{ uri?: string, dbName?: string, db?: import('mongodb').Db, client?: import('mongodb').MongoClient }} [opts]
 */
export async function createMongoStore(opts = {}) {
  const db = opts.db || (await getAsbuildoDb(opts));
  if (db.databaseName) resolveAsbuildoDbName(db.databaseName);
  const client = db.client || opts.client;
  let topologyVerified = false;
  /** @type {Map<string, any>} */
  const mutationCache = new Map();
  function extractClientMutationId(body) {
    const raw =
      body && typeof body === 'object' && typeof body.clientMutationId === 'string'
        ? body.clientMutationId.trim()
        : '';
    return isSafeSessionId(raw) ? raw : '';
  }

  async function ensureTransactionalTopology() {
    if (!client?.startSession || topologyVerified) return;
    if (typeof db?.command === 'function') {
      let hello;
      try {
        hello = await db.command({ hello: 1 });
      } catch {
        hello = await db.command({ isMaster: 1 }).catch(() => null);
      }
      if (hello) {
        const supportsTx =
          Boolean(hello.setName || hello.msg === 'isdbgrid') &&
          hello.logicalSessionTimeoutMinutes != null;
        if (!supportsTx) {
          throw Object.assign(
            new Error(
              'Topologia MongoDB standalone recusada: o contrato de sincronização exige Replica Set ou mongos com transações ACID.'
            ),
            { code: 'MONGO_TRANSACTIONS_UNSUPPORTED', status: 503 }
          );
        }
      }
    }
    topologyVerified = true;
  }

  // Session, images and the project summary form one write. A failed media
  // write must not leave a new room body pointing to missing images.
  async function inTransaction(work) {
    // Injected in-memory stores used by unit tests do not have a MongoClient.
    if (!client?.startSession) return work({});
    await ensureTransactionalTopology();
    const session = client.startSession();
    try {
      return await session.withTransaction(() => work({ session }), {
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' },
        readPreference: 'primary',
        maxCommitTimeMS: 15000,
      });
    } finally {
      await session.endSession();
    }
  }
  // All writers touch this document in the same transaction, including uploads before session creation.
  async function guardNamespace(id, mongoOpts) {
    if (!isSafeSessionId(id)) throw new Error('ID de sessão inválido.');
    await db
      .collection(COLLECTIONS.sessionMutationGuards)
      .replaceOne(
        { _id: id },
        { _id: id, nonce: globalThis.crypto.randomUUID(), updatedAt: new Date() },
        { upsert: true, ...mongoOpts }
      );
  }
  const sessions = db.collection(COLLECTIONS.sessions);
  const media = db.collection(COLLECTIONS.media);
  const projects = db.collection(COLLECTIONS.projects);
  const snapshots = db.collection(COLLECTIONS.snapshots);
  const catalog = db.collection(COLLECTIONS.catalog);
  const tombstones = db.collection(COLLECTIONS.sessionTombstones);

  async function readLibrary(mongoOpts = {}) {
    const docs = await sessions
      .find({}, { projection: { body: 0 }, ...mongoOpts })
      .sort({ updatedAt: -1 })
      .toArray();
    const docIds = docs.map((d) => d._id).filter(Boolean);
    const tombDocs = docIds.length
      ? await tombstones
          .find({ _id: { $in: docIds } }, { projection: { _id: 1 }, ...mongoOpts })
          .toArray()
      : [];
    const tombSet = new Set(tombDocs.map((t) => t._id));
    const visibleDocs = docs.filter((d) => !tombSet.has(d._id));
    // Older envelopes have no lifecycle summary. Read their bodies only while
    // they await an ordinary client save; this read never rewrites history.
    for (let index = 0; index < visibleDocs.length; index++) {
      if (Array.isArray(visibleDocs[index].surveyProjects)) continue;
      const legacy = await sessions.findOne({ _id: visibleDocs[index]._id }, mongoOpts);
      if (legacy) visibleDocs[index] = legacy;
    }
    return libraryFromSessionDocs(visibleDocs, null);
  }

  /**
   * Atualiza título/projeto das entradas; não apaga sessões ausentes da lista.
   * OCC: filtra a revisão lida (ou `expectedServerRevision`/`serverRevision` da
   * entrada) e `$inc` de `serverRevision` — o mesmo contrato do PUT de sessão.
   * @param {{ activeId?: string|null, entries?: object[] }} library
   */
  async function writeLibrary(library, mongoOpts = {}) {
    const entries = Array.isArray(library?.entries) ? library.entries : [];
    for (const entry of entries) {
      if (!isSafeMongoId(entry?.id)) continue;
      const previous = await sessions.findOne({ _id: entry.id }, mongoOpts);
      if (!previous) continue;
      const projectIdRaw = String(
        entry.projectId !== undefined ? entry.projectId || '' : previous.projectId || ''
      ).trim();
      const projectId = isSafeMongoId(projectIdRaw) ? projectIdRaw : null;
      const expected = Number.isSafeInteger(entry.expectedServerRevision)
        ? entry.expectedServerRevision
        : Number.isSafeInteger(entry.serverRevision)
          ? entry.serverRevision
          : undefined;
      const filter = {
        _id: entry.id,
        ...(expected !== undefined
          ? { serverRevision: expected }
          : previous.serverRevision === undefined
            ? { serverRevision: { $exists: false } }
            : { serverRevision: previous.serverRevision || 0 }),
      };
      const result = await sessions.updateOne(
        filter,
        {
          $set: {
            title: String(entry.title !== undefined ? entry.title : previous.title || '').trim(),
            projectId,
            projectName: projectId
              ? String(
                  entry.projectName !== undefined ? entry.projectName : previous.projectName || ''
                ).trim()
              : '',
            ...(typeof entry.archived === 'boolean' ? { archived: entry.archived } : {}),
            updatedAt: new Date(),
          },
          $inc: { serverRevision: 1 },
        },
        mongoOpts
      );
      if (result?.matchedCount === 0) {
        throw Object.assign(new Error('Conflito de revisão.'), { code: 'VERSION_CONFLICT' });
      }
    }
    await rebuildProjects(mongoOpts);
    return readLibrary(mongoOpts);
  }

  /**
   * @param {string} id
   * @param {{ includePhoto?: boolean }} [opts]
   */
  async function getSession(id, getOpts = {}, mongoOpts = {}) {
    if (!isSafeSessionId(id)) return { ok: false, error: 'ID inválido.', status: 400 };
    if (await tombstones.findOne({ _id: id }, mongoOpts)) return deletedSessionResult();
    const sessionDoc = await sessions.findOne({ _id: id }, mongoOpts);
    if (!sessionDoc)
      return { ok: false, error: 'Ambiente não encontrado no MongoDB.', status: 404 };
    /** @type {object[]} */
    let mediaDocs = [];
    if (getOpts.includePhoto === true) {
      mediaDocs = await media
        .find(
          { sessionId: id, kind: { $in: ['wide', 'clarified', 'attachment', 'legacyWide'] } },
          mongoOpts
        )
        .toArray();
    }
    const session = joinSessionFromMongo(sessionDoc, mediaDocs);
    if (!session) return { ok: false, error: 'Documento de sessão ilegível.', status: 500 };
    const availability = {};
    const assetsList = Object.values(session.measurementPhotoAssets || {});
    if (assetsList.length > 0) {
      const assetIds = assetsList.map((a) => a.id).filter(Boolean);
      const storedRows = await media
        .find(
          { sessionId: id, assetId: { $in: assetIds } },
          { projection: { assetId: 1, sha256: 1 }, ...mongoOpts }
        )
        .toArray();
      const shaById = new Map(storedRows.map((r) => [r.assetId, r.sha256]));
      for (const asset of assetsList) {
        availability[asset.id] = shaById.get(asset.id) === asset.sha256 ? 'committed' : 'pending';
      }
    }
    return {
      ok: true,
      envelope: {
        ...buildSessionFile(session, { includePhoto: getOpts.includePhoto === true }),
        serverRevision: sessionDoc.serverRevision || 0,
        measurementMediaAvailability: availability,
      },
    };
  }

  /**
   * @param {unknown} body
   * @param {{ libraryMeta?: { title?: string, projectId?: string, projectName?: string }, pruneMedia?: boolean, deletedMedia?: unknown, mediaSyncMode?: string }} [putOpts]
   */
  async function putSession(body, putOpts = {}, mongoOpts = {}) {
    const parsed = parseSessionFile(body);
    if (!parsed.ok)
      return {
        ok: false,
        error: parsed.error,
        code: parsed.code,
        status: parsed.code === 'CLIENT_UPGRADE_REQUIRED' ? 409 : 400,
      };
    const incompatibleSchema = checkSyncSessionSchema(body);
    if (incompatibleSchema) return incompatibleSchema;
    const parsedSession = parsed.session;
    if (!isSafeSessionId(parsedSession.id)) {
      return { ok: false, error: 'ID de sessão inválido.', status: 400 };
    }
    let deletedMedia = normalizeDeletedMedia(putOpts.deletedMedia);
    let rawSession = applyDeletedMedia(rawSessionFromSyncBody(body, parsedSession), deletedMedia);
    await guardNamespace(rawSession.id, mongoOpts);
    if (await tombstones.findOne({ _id: rawSession.id }, mongoOpts)) return deletedSessionResult();
    const prev = await sessions.findOne({ _id: rawSession.id }, mongoOpts);
    if (
      prev?.schemaVersion > SESSION_SCHEMA_VERSION ||
      prev?.body?.sessionSchemaVersion > SESSION_SCHEMA_VERSION
    )
      return {
        ok: false,
        status: 409,
        code: 'CLIENT_UPGRADE_REQUIRED',
        error: 'Atualize o servidor Asbuildo antes de alterar esta sessão.',
      };
    deletedMedia = normalizeDeletedMedia([
      ...deletedMedia,
      ...(prev?.body?.mediaTombstones || []),
      ...(rawSession.mediaTombstones || []),
    ]);
    rawSession = applyDeletedMedia(rawSession, deletedMedia);
    const revision = prev?.serverRevision || 0;
    const clientMutId = extractClientMutationId(body);
    const conflict = checkExpectedRevision(
      body,
      revision,
      hasMeasurementPhotos(rawSession) || hasMeasurementPhotos(prev?.body)
    );
    if (conflict) {
      if (clientMutId) {
        const cached = mutationCache.get(`${rawSession.id}::${clientMutId}`);
        if (cached && cached.serverRevision === revision) return cached;
      }
      return conflict;
    }
    const incomingAssetEntries = Object.values(rawSession.measurementPhotoAssets || {});
    const incomingAssetIds = incomingAssetEntries.map((a) => a?.id).filter(Boolean);
    const existingAssetsById = new Map();
    if (incomingAssetIds.length) {
      const existingAssets = await media
        .find(
          { sessionId: rawSession.id, assetId: { $in: incomingAssetIds } },
          { projection: { assetId: 1, sha256: 1 }, ...mongoOpts }
        )
        .toArray();
      for (const stored of existingAssets) {
        if (stored?.assetId) existingAssetsById.set(stored.assetId, stored);
      }
    }
    for (const asset of incomingAssetEntries) {
      if (!asset?.id) continue;
      const stored = existingAssetsById.get(asset.id);
      if (stored && stored.sha256 !== asset.sha256)
        return { ok: false, status: 409, error: 'Asset divergente.' };
    }
    // Mesmo contrato do sync-store em disco: campo omitido em libraryMeta
    // NÃO apaga obra/título já gravados no Atlas (auto-sync manda só o que
    // o aparelho tem; um PUT sem meta não pode desvincular o cômodo).
    const incoming =
      putOpts.libraryMeta && typeof putOpts.libraryMeta === 'object' ? putOpts.libraryMeta : {};
    const libraryMeta = {
      title: incoming.title !== undefined ? incoming.title : prev?.title,
      projectId: incoming.projectId !== undefined ? incoming.projectId : prev?.projectId,
      projectName: incoming.projectName !== undefined ? incoming.projectName : prev?.projectName,
      archived:
        typeof incoming.archived === 'boolean'
          ? incoming.archived
          : typeof prev?.archived === 'boolean'
            ? prev.archived
            : undefined,
    };
    const mergeMedia = putOpts.mediaSyncMode === 'merge';
    const prune = !mergeMedia && shouldPruneStoredMedia(rawSession, putOpts);
    const previousBody = prev?.body ? applyDeletedMedia(prev.body, deletedMedia) : null;
    const forSplit =
      !prune && previousBody
        ? mergeStoredSessionMedia(rawSession, previousBody, {
            prune: false,
            merge: mergeMedia,
            keepPhotoMeta: true,
          })
        : rawSession;
    let split;
    try {
      split = splitSessionForMongo(
        { ...forSplit, ...mergeMeasurementPhotoState(prev?.body || {}, forSplit) },
        libraryMeta
      );
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Falha ao montar documento.',
        status: 400,
      };
    }
    if (prev?.createdAt) split.sessionDoc.createdAt = prev.createdAt;
    const prevProjectId = prev?.projectId || null;
    split.sessionDoc.serverRevision = revision + 1;
    split.sessionDoc.measurementMediaAvailability = {};
    const mergedAssets = Object.values(split.sessionDoc.body.measurementPhotoAssets || {});
    const missingCheckIds = mergedAssets
      .map((a) => a?.id)
      .filter((id) => id && !existingAssetsById.has(id));
    if (missingCheckIds.length) {
      const extraStored = await media
        .find(
          { sessionId: rawSession.id, assetId: { $in: missingCheckIds } },
          { projection: { assetId: 1, sha256: 1 }, ...mongoOpts }
        )
        .toArray();
      for (const stored of extraStored) {
        if (stored?.assetId) existingAssetsById.set(stored.assetId, stored);
      }
    }
    for (const asset of mergedAssets)
      split.sessionDoc.measurementMediaAvailability[asset.id] = existingAssetsById.has(asset.id)
        ? 'committed'
        : 'pending';
    if (prev) {
      const filter = {
        _id: rawSession.id,
        ...(prev.serverRevision === undefined
          ? { serverRevision: { $exists: false } }
          : { serverRevision: revision }),
      };
      const result = await sessions.replaceOne(filter, split.sessionDoc, { ...mongoOpts });
      if (result?.matchedCount === 0)
        throw Object.assign(new Error('Conflito de revisão.'), { code: 'VERSION_CONFLICT' });
    } else if (typeof sessions.insertOne === 'function')
      await sessions.insertOne(split.sessionDoc, mongoOpts);
    else
      await sessions.replaceOne({ _id: rawSession.id }, split.sessionDoc, {
        upsert: true,
        ...mongoOpts,
      });
    if (incomingAssetIds.length) {
      if (typeof media.updateMany === 'function') {
        await media.updateMany(
          { sessionId: rawSession.id, assetId: { $in: incomingAssetIds } },
          { $set: { state: 'committed' } },
          mongoOpts
        );
      } else {
        for (const asset of incomingAssetEntries)
          await media.updateOne(
            { sessionId: rawSession.id, assetId: asset.id },
            { $set: { state: 'committed' } },
            mongoOpts
          );
      }
    }
    for (const row of split.media) {
      await media.replaceOne({ _id: row._id }, row, { upsert: true, ...mongoOpts });
    }
    for (const descriptor of deletedMedia) {
      const filter = {
        sessionId: rawSession.id,
        kind: descriptor.kind,
        _id: { $in: mediaReferenceIds(rawSession.id, descriptor) },
        ...(descriptor.kind === 'attachment' ? { stepId: descriptor.stepId } : {}),
      };
      await media.deleteMany(filter, mongoOpts);
    }
    const referenced = [
      ...(split.referencedMediaIds || []),
      ...(split.legacyReferencedMediaIds || []),
    ];
    if (prune) {
      await media.deleteMany(
        {
          sessionId: rawSession.id,
          _id: { $nin: referenced },
        },
        mongoOpts
      );
    }
    const keptMedia = await media
      .find({ sessionId: rawSession.id }, { projection: { assetId: 1 }, ...mongoOpts })
      .toArray();
    const keptAssetIds = keptMedia
      .map((row) => row.assetId)
      .filter((id) => typeof id === 'string' && id);
    const chunkFilter = keptAssetIds.length
      ? { sessionId: rawSession.id, assetId: { $nin: keptAssetIds } }
      : { sessionId: rawSession.id };
    await db.collection(COLLECTIONS.mediaChunks).deleteMany(chunkFilter, mongoOpts);
    const nextProjectId = split.sessionDoc.projectId || null;
    if (prevProjectId && prevProjectId !== nextProjectId) {
      await rebuildOneProject(prevProjectId, '', mongoOpts);
    }
    if (nextProjectId) {
      await rebuildOneProject(nextProjectId, split.sessionDoc.projectName, mongoOpts);
    }
    const result = {
      ok: true,
      id: rawSession.id,
      entry: split.entry,
      serverRevision: revision + 1,
      measurementMediaAvailability: split.sessionDoc.measurementMediaAvailability,
    };
    if (clientMutId) {
      const cacheKey = `${rawSession.id}::${clientMutId}`;
      if (!mutationCache.has(cacheKey)) {
        if (mutationCache.size >= 512) {
          const oldest = mutationCache.keys().next().value;
          if (oldest) mutationCache.delete(oldest);
        }
        mutationCache.set(cacheKey, result);
      }
    }
    return result;
  }

  async function deleteSession(id, mongoOpts = {}) {
    if (!isSafeSessionId(id)) return { ok: false, error: 'ID inválido.', status: 400 };
    for (const k of [...mutationCache.keys()]) {
      if (k.startsWith(`${id}::`)) mutationCache.delete(k);
    }
    await guardNamespace(id, mongoOpts);
    const existingTombstone = await tombstones.findOne({ _id: id }, mongoOpts);
    const existing = await sessions.findOne(
      { _id: id },
      { projection: { projectId: 1, serverRevision: 1 }, ...mongoOpts }
    );
    if (!existingTombstone) {
      await tombstones.replaceOne(
        { _id: id },
        {
          _id: id,
          deletedAt: new Date(),
          deletionRevision: (existing?.serverRevision || 0) + 1,
          operationId: globalThis.crypto.randomUUID(),
        },
        { upsert: true, ...mongoOpts }
      );
    }
    await db.collection(COLLECTIONS.measurementPhotoJobs).deleteMany({ sessionId: id }, mongoOpts);
    await media.deleteMany({ sessionId: id }, mongoOpts);
    await db.collection(COLLECTIONS.mediaChunks).deleteMany({ sessionId: id }, mongoOpts);
    await sessions.deleteOne({ _id: id }, mongoOpts);
    if (existing?.projectId) {
      await rebuildOneProject(existing.projectId, '', mongoOpts);
    } else {
      const staleProjects = await projects
        .find({ 'rooms.sessionId': id }, { projection: { _id: 1, rooms: 1 }, ...mongoOpts })
        .toArray();
      for (const proj of staleProjects) {
        if (Array.isArray(proj?.rooms) && proj.rooms.some((r) => r?.sessionId === id)) {
          await rebuildOneProject(proj._id, '', mongoOpts);
        }
      }
    }
    return { ok: true, id };
  }

  async function rebuildOneProject(projectId, projectName, mongoOpts = {}) {
    if (!isSafeMongoId(projectId)) return;
    const docs = await sessions
      .find({ projectId }, { projection: { body: 0 }, ...mongoOpts })
      .toArray();
    if (docs.length === 0) {
      const previous = await projects.findOne({ _id: projectId }, mongoOpts);
      if (!previous) return;
      await projects.replaceOne(
        { _id: projectId },
        { ...previous, roomCount: 0, totalRoomCount: 0, rooms: [], updatedAt: new Date() },
        mongoOpts
      );
      return;
    }
    const name =
      String(projectName || '').trim() || docs.find((d) => d.projectName)?.projectName || projectId;
    const previous = await projects.findOne({ _id: projectId }, mongoOpts);
    const project = projectDocFromSessions(projectId, name, docs);
    if (previous?.createdAt && previous.createdAt < project.createdAt) {
      project.createdAt = previous.createdAt;
    }
    await projects.replaceOne({ _id: projectId }, project, {
      upsert: true,
      ...mongoOpts,
    });
  }

  async function rebuildProjects(mongoOpts = {}) {
    const rawDocs = await sessions
      .find({ projectId: { $type: 'string' } }, { projection: { body: 0 }, ...mongoOpts })
      .toArray();
    const tombDocs = await tombstones.find({}, { projection: { _id: 1 }, ...mongoOpts }).toArray();
    const tombSet = new Set(tombDocs.map((t) => t._id));
    const docs = rawDocs.filter((d) => !tombSet.has(d._id));
    const byProject = new Map();
    for (const d of docs) {
      if (!d.projectId) continue;
      if (!byProject.has(d.projectId)) byProject.set(d.projectId, []);
      byProject.get(d.projectId).push(d);
    }
    const seen = new Set(byProject.keys());
    for (const [projectId, list] of byProject) {
      const name = list.find((d) => d.projectName)?.projectName || projectId;
      const previous = await projects.findOne({ _id: projectId }, mongoOpts);
      const project = projectDocFromSessions(projectId, name, list);
      if (previous?.createdAt && previous.createdAt < project.createdAt) {
        project.createdAt = previous.createdAt;
      }
      await projects.replaceOne({ _id: projectId }, project, {
        upsert: true,
        ...mongoOpts,
      });
    }
    const stale = await projects.find({ _id: { $nin: [...seen] } }, mongoOpts).toArray();
    for (const project of stale) {
      await projects.replaceOne(
        { _id: project._id },
        { ...project, roomCount: 0, totalRoomCount: 0, rooms: [], updatedAt: new Date() },
        mongoOpts
      );
    }
  }

  async function listSnapshots() {
    const cursor = snapshots.find({ 'deletedSnapshot.version': { $ne: 1 } }).sort({ savedAt: -1 });
    const docs =
      typeof cursor.limit === 'function'
        ? await cursor.limit(MAX_STORE_SNAPSHOTS).toArray()
        : await cursor.toArray();
    return docs
      .map((d) => snapshotFromMongoDoc(d))
      .filter(Boolean)
      .slice(0, MAX_STORE_SNAPSHOTS);
  }

  /**
   * @param {unknown} snap
   */
  async function putSnapshot(snap, mongoOpts = {}) {
    const doc = snapshotToMongoDoc(snap);
    if (!doc) return { ok: false, error: 'Snapshot inválido.', status: 400 };
    await guardNamespace(doc._id, mongoOpts);
    const previous = await snapshots.findOne({ _id: doc._id }, mongoOpts);
    if (previous?.deletedSnapshot?.version === 1)
      return {
        ok: false,
        code: 'SNAPSHOT_DELETED',
        status: 410,
        error: 'Snapshot excluído; restaure como nova identidade.',
      };
    await snapshots.replaceOne({ _id: doc._id }, doc, { upsert: true, ...mongoOpts });
    const activeSnaps = await snapshots
      .find({ 'deletedSnapshot.version': { $ne: 1 } }, { projection: { _id: 1 }, ...mongoOpts })
      .sort({ savedAt: -1 })
      .toArray();
    if (activeSnaps.length > MAX_STORE_SNAPSHOTS) {
      const staleIds = activeSnaps
        .slice(MAX_STORE_SNAPSHOTS)
        .map((s) => s._id)
        .filter((sid) => sid && sid !== doc._id);
      if (staleIds.length > 0) {
        await snapshots.deleteMany({ _id: { $in: staleIds } }, mongoOpts);
      }
    }
    return { ok: true, id: doc._id };
  }

  /**
   * @param {string} id
   */
  async function deleteSnapshot(id, mongoOpts = {}) {
    if (!isSafeMongoId(id)) return { ok: false, error: 'ID inválido.', status: 400 };
    await guardNamespace(id, mongoOpts);
    const previous = await snapshots.findOne({ _id: id }, mongoOpts);
    if (previous?.deletedSnapshot?.version === 1) return { ok: true, id };
    // Retain a compact versioned deletion intention; strip heavy session payload.
    const retired =
      previous ||
      snapshotToMongoDoc({ id, sessionId: id, session: { id }, reason: 'deleted_identity' });
    await snapshots.replaceOne(
      { _id: id },
      {
        ...retired,
        session: { id: retired?.sessionId || id },
        deletedSnapshot: {
          version: 1,
          deletedAt: new Date(),
          operationId: globalThis.crypto.randomUUID(),
        },
      },
      { upsert: true, ...mongoOpts }
    );
    const retiredSnaps = await snapshots
      .find({ 'deletedSnapshot.version': 1 }, { projection: { _id: 1 }, ...mongoOpts })
      .sort({ 'deletedSnapshot.deletedAt': -1 })
      .toArray();
    if (retiredSnaps.length > 128) {
      const staleTombIds = retiredSnaps
        .slice(128)
        .map((s) => s._id)
        .filter((sid) => sid && sid !== id);
      if (staleTombIds.length > 0) {
        await snapshots.deleteMany({ _id: { $in: staleTombIds } }, mongoOpts);
      }
    }
    if (!previous)
      return {
        ok: false,
        error: 'Snapshot não encontrado; intenção de exclusão preservada.',
        status: 404,
      };
    return { ok: true, id };
  }

  async function getCatalog(mongoOpts = {}) {
    const doc = await catalog.findOne({ _id: CATALOG_DOC_ID }, mongoOpts);
    const items = Array.isArray(doc?.items) ? doc.items : [];
    return { items: unionCustomProfiles([], items) };
  }

  /**
   * @param {{ items?: unknown }} body
   */
  async function putCatalog(body, mongoOpts = {}) {
    const incoming = Array.isArray(body?.items) ? body.items : [];
    const current = await getCatalog(mongoOpts);
    const items = unionCustomProfiles(current.items, incoming);
    await catalog.replaceOne(
      { _id: CATALOG_DOC_ID },
      { _id: CATALOG_DOC_ID, items, updatedAt: new Date() },
      { upsert: true, ...mongoOpts }
    );
    return { ok: true, items };
  }

  async function putMeasurementAsset(sessionId, assetId, body, mongoOpts = {}) {
    await guardNamespace(sessionId, mongoOpts);
    if (await tombstones.findOne({ _id: sessionId }, mongoOpts)) return deletedSessionResult();
    let row;
    try {
      row = measurementAssetDocument(sessionId, assetId, body);
    } catch (error) {
      return { ok: false, status: 400, error: error.message };
    }
    const existing = await media.findOne({ _id: row._id }, mongoOpts);
    if (existing && existing.sha256 !== row.sha256)
      return { ok: false, status: 409, error: 'Asset imutável: ID já utilizado.' };
    if (!existing) {
      if (row.byteLength > 750000) {
        const split = splitMeasurementMedia(row);
        for (const chunk of split.chunks)
          await db
            .collection(COLLECTIONS.mediaChunks)
            .replaceOne({ _id: chunk._id }, chunk, { upsert: true, ...mongoOpts });
        row = split.metadata;
      }
      await media.replaceOne({ _id: row._id }, row, { upsert: true, ...mongoOpts });
    }
    const referenced = await sessions.findOne({ _id: sessionId }, mongoOpts);
    const state =
      referenced?.body?.measurementPhotoAssets?.[assetId]?.sha256 === row.sha256
        ? 'committed'
        : 'staged';
    try {
      const cutoff = new Date(Date.now() - 86_400_000);
      const stale = await media
        .find(
          { state: 'staged', addedAt: { $lt: cutoff } },
          { projection: { _id: 1, sessionId: 1, assetId: 1 }, ...mongoOpts }
        )
        .toArray();
      for (const st of stale.slice(0, 16)) {
        if (st?._id && st.sessionId && st.assetId) {
          await media.deleteMany({ _id: st._id, state: 'staged' }, mongoOpts);
          await db
            .collection(COLLECTIONS.mediaChunks)
            .deleteMany({ sessionId: st.sessionId, assetId: st.assetId }, mongoOpts);
        }
      }
    } catch {
      /* best-effort staged GC */
    }
    return { ok: true, id: assetId, state, sha256: row.sha256 };
  }
  async function getMeasurementAsset(sessionId, assetId, mongoOpts = {}) {
    if (await tombstones.findOne({ _id: sessionId }, mongoOpts)) return deletedSessionResult();
    const row = await media.findOne({ sessionId, assetId }, mongoOpts);
    const dataUrl = row
      ? joinMeasurementMedia(
          row,
          row.storage === 'chunks-v1'
            ? await db
                .collection(COLLECTIONS.mediaChunks)
                .find({ sessionId, assetId }, mongoOpts)
                .toArray()
            : []
        )
      : null;
    if (row) measurementAssetDocument(sessionId, assetId, { ...row.asset, dataUrl });
    const referenced = row ? await sessions.findOne({ _id: sessionId }, mongoOpts) : null;
    return row
      ? {
          ok: true,
          asset: { ...row.asset, dataUrl },
          state:
            referenced?.body?.measurementPhotoAssets?.[assetId]?.sha256 === row.sha256
              ? 'committed'
              : 'staged',
        }
      : { ok: false, status: 404, error: 'Imagem ainda não disponível.' };
  }
  return {
    kind: 'mongo',
    async saveMeasurementPhotoJob(job) {
      return inTransaction(async (tx) => {
        await guardNamespace(job.sessionId, tx);
        if (await tombstones.findOne({ _id: job.sessionId }, tx)) return;
        await db
          .collection(COLLECTIONS.measurementPhotoJobs)
          .replaceOne(
            { sessionId: job.sessionId, requestId: job.requestId },
            { ...job, updatedAt: new Date(job.updatedAt) },
            { upsert: true, ...tx }
          );
      });
    },
    async loadMeasurementPhotoJob(sessionId, requestId) {
      const job = await db
        .collection(COLLECTIONS.measurementPhotoJobs)
        .findOne({ sessionId, requestId });
      if (!job) return null;
      const { _id: ignored, ...body } = job;
      void ignored;
      return { ...body, updatedAt: new Date(body.updatedAt).toISOString() };
    },
    putMeasurementAsset: (sid, aid, body) =>
      inTransaction((tx) => putMeasurementAsset(sid, aid, body, tx)),
    getMeasurementAsset: (sid, aid) => inTransaction((tx) => getMeasurementAsset(sid, aid, tx)),
    isSessionDeleted: async (id) => Boolean(await tombstones.findOne({ _id: id })),
    pingReady: async () => {
      if (typeof db?.command !== 'function') return true;
      try {
        const res = await db.command({ ping: 1 });
        return Boolean(res && res.ok !== 0);
      } catch {
        return false;
      }
    },
    db,
    ensureLayout: async () => {},
    readLibrary,
    writeLibrary: (library) => inTransaction((tx) => writeLibrary(library, tx)),
    getSession: (id, getOpts = {}) => inTransaction((tx) => getSession(id, getOpts, tx)),
    putSession: (body, putOpts = {}) => inTransaction((tx) => putSession(body, putOpts, tx)),
    deleteSession: (id) => inTransaction((tx) => deleteSession(id, tx)),
    listSnapshots,
    putSnapshot: (snap) => inTransaction((tx) => putSnapshot(snap, tx)),
    deleteSnapshot: (id) => inTransaction((tx) => deleteSnapshot(id, tx)),
    getCatalog,
    putCatalog: (body) => inTransaction((tx) => putCatalog(body, tx)),
  };
}
