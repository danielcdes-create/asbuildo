/**
 * Store D-S5 em MongoDB (database `asbuildo`). Mesma interface de sync-store.
 */
import { buildSessionFile, parseSessionFile } from '../js/domain/sessionFile.js';
import { isSafeSessionId } from './sync-store.mjs';
import {
  CATALOG_DOC_ID,
  COLLECTIONS,
  MAX_STORE_SNAPSHOTS,
  isSafeMongoId,
  joinSessionFromMongo,
  libraryFromSessionDocs,
  projectDocFromSessions,
  rawSessionFromSyncBody,
  snapshotFromMongoDoc,
  snapshotToMongoDoc,
  splitSessionForMongo,
} from './mongo-documents.mjs';
import { mergeStoredSessionMedia, shouldPruneStoredMedia } from '../js/domain/sessionFile.js';
import { unionCustomProfiles } from '../js/domain/profiles.js';
import { getAsbuildoDb } from './mongo-client.mjs';

/**
 * @param {{ uri?: string, dbName?: string, db?: import('mongodb').Db, client?: import('mongodb').MongoClient }} [opts]
 */
export async function createMongoStore(opts = {}) {
  const db = opts.db || (await getAsbuildoDb(opts));
  const sessions = db.collection(COLLECTIONS.sessions);
  const media = db.collection(COLLECTIONS.media);
  const projects = db.collection(COLLECTIONS.projects);
  const snapshots = db.collection(COLLECTIONS.snapshots);
  const catalog = db.collection(COLLECTIONS.catalog);

  async function readLibrary() {
    const docs = await sessions
      .find({}, { projection: { body: 0 } })
      .sort({ updatedAt: -1 })
      .toArray();
    return libraryFromSessionDocs(docs, null);
  }

  /**
   * Atualiza título/projeto das entradas; não apaga sessões ausentes da lista.
   * @param {{ activeId?: string|null, entries?: object[] }} library
   */
  async function writeLibrary(library) {
    const entries = Array.isArray(library?.entries) ? library.entries : [];
    for (const entry of entries) {
      if (!isSafeMongoId(entry?.id)) continue;
      const projectIdRaw = String(entry.projectId || '').trim();
      const projectId = isSafeMongoId(projectIdRaw) ? projectIdRaw : null;
      await sessions.updateOne(
        { _id: entry.id },
        {
          $set: {
            title: String(entry.title || '').trim(),
            projectId,
            projectName: projectId ? String(entry.projectName || '').trim() : '',
          },
        }
      );
    }
    await rebuildProjects();
    return readLibrary();
  }

  /**
   * @param {string} id
   * @param {{ includePhoto?: boolean }} [opts]
   */
  async function getSession(id, getOpts = {}) {
    if (!isSafeSessionId(id)) return { ok: false, error: 'ID inválido.', status: 400 };
    const sessionDoc = await sessions.findOne({ _id: id });
    if (!sessionDoc)
      return { ok: false, error: 'Ambiente não encontrado no MongoDB.', status: 404 };
    /** @type {object[]} */
    let mediaDocs = [];
    if (getOpts.includePhoto === true) {
      mediaDocs = await media.find({ sessionId: id }).toArray();
    }
    const session = joinSessionFromMongo(sessionDoc, mediaDocs);
    if (!session) return { ok: false, error: 'Documento de sessão ilegível.', status: 500 };
    return {
      ok: true,
      envelope: buildSessionFile(session, { includePhoto: getOpts.includePhoto === true }),
    };
  }

  /**
   * @param {unknown} body
   * @param {{ libraryMeta?: { title?: string, projectId?: string, projectName?: string }, pruneMedia?: boolean }} [putOpts]
   */
  async function putSession(body, putOpts = {}) {
    const parsed = parseSessionFile(body);
    if (!parsed.ok) return { ok: false, error: parsed.error, status: 400 };
    const parsedSession = parsed.session;
    if (!isSafeSessionId(parsedSession.id)) {
      return { ok: false, error: 'ID de sessão inválido.', status: 400 };
    }
    const rawSession = rawSessionFromSyncBody(body, parsedSession);
    const prev = await sessions.findOne({ _id: rawSession.id });
    // Mesmo contrato do sync-store em disco: campo omitido em libraryMeta
    // NÃO apaga obra/título já gravados no Atlas (auto-sync manda só o que
    // o aparelho tem; um PUT sem meta não pode desvincular o cômodo).
    const incoming =
      putOpts.libraryMeta && typeof putOpts.libraryMeta === 'object' ? putOpts.libraryMeta : {};
    const libraryMeta = {
      title: incoming.title !== undefined ? incoming.title : prev?.title,
      projectId: incoming.projectId !== undefined ? incoming.projectId : prev?.projectId,
      projectName: incoming.projectName !== undefined ? incoming.projectName : prev?.projectName,
    };
    const prune = shouldPruneStoredMedia(rawSession, putOpts);
    const forSplit =
      !prune && prev?.body
        ? mergeStoredSessionMedia(rawSession, prev.body, { prune: false })
        : rawSession;
    let split;
    try {
      split = splitSessionForMongo(forSplit, libraryMeta);
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Falha ao montar documento.',
        status: 400,
      };
    }
    if (prev?.createdAt) split.sessionDoc.createdAt = prev.createdAt;
    const prevProjectId = prev?.projectId || null;
    await sessions.replaceOne({ _id: rawSession.id }, split.sessionDoc, { upsert: true });
    for (const row of split.media) {
      await media.replaceOne({ _id: row._id }, row, { upsert: true });
    }
    const referenced = split.referencedMediaIds || [];
    if (prune) {
      await media.deleteMany({
        sessionId: rawSession.id,
        _id: { $nin: referenced },
      });
    }
    const nextProjectId = split.sessionDoc.projectId || null;
    if (prevProjectId && prevProjectId !== nextProjectId) {
      await rebuildOneProject(prevProjectId, '');
    }
    if (nextProjectId) {
      await rebuildOneProject(nextProjectId, split.sessionDoc.projectName);
    }
    return { ok: true, id: rawSession.id, entry: split.entry };
  }

  async function deleteSession(id) {
    if (!isSafeSessionId(id)) return { ok: false, error: 'ID inválido.', status: 400 };
    const existing = await sessions.findOne({ _id: id }, { projection: { projectId: 1 } });
    if (!existing) return { ok: false, error: 'Ambiente não encontrado no MongoDB.', status: 404 };
    await media.deleteMany({ sessionId: id });
    await sessions.deleteOne({ _id: id });
    if (existing.projectId) await rebuildOneProject(existing.projectId, '');
    return { ok: true, id };
  }

  async function rebuildOneProject(projectId, projectName) {
    if (!isSafeMongoId(projectId)) return;
    const docs = await sessions.find({ projectId }).toArray();
    if (docs.length === 0) {
      await projects.deleteOne({ _id: projectId });
      return;
    }
    const name =
      String(projectName || '').trim() || docs.find((d) => d.projectName)?.projectName || projectId;
    await projects.replaceOne({ _id: projectId }, projectDocFromSessions(projectId, name, docs), {
      upsert: true,
    });
  }

  async function rebuildProjects() {
    const docs = await sessions.find({ projectId: { $type: 'string' } }).toArray();
    const byProject = new Map();
    for (const d of docs) {
      if (!d.projectId) continue;
      if (!byProject.has(d.projectId)) byProject.set(d.projectId, []);
      byProject.get(d.projectId).push(d);
    }
    const seen = new Set(byProject.keys());
    for (const [projectId, list] of byProject) {
      const name = list.find((d) => d.projectName)?.projectName || projectId;
      await projects.replaceOne({ _id: projectId }, projectDocFromSessions(projectId, name, list), {
        upsert: true,
      });
    }
    const stale = await projects.find({ _id: { $nin: [...seen] } }).toArray();
    for (const p of stale) await projects.deleteOne({ _id: p._id });
  }

  async function listSnapshots() {
    const docs = await snapshots.find({}).sort({ savedAt: -1 }).toArray();
    return docs
      .map((d) => snapshotFromMongoDoc(d))
      .filter(Boolean)
      .slice(0, MAX_STORE_SNAPSHOTS);
  }

  /**
   * @param {unknown} snap
   */
  async function putSnapshot(snap) {
    const doc = snapshotToMongoDoc(snap);
    if (!doc) return { ok: false, error: 'Snapshot inválido.', status: 400 };
    await snapshots.replaceOne({ _id: doc._id }, doc, { upsert: true });
    return { ok: true, id: doc._id };
  }

  /**
   * @param {string} id
   */
  async function deleteSnapshot(id) {
    if (!isSafeMongoId(id)) return { ok: false, error: 'ID inválido.', status: 400 };
    const r = await snapshots.deleteOne({ _id: id });
    if (!r.deletedCount) return { ok: false, error: 'Snapshot não encontrado.', status: 404 };
    return { ok: true, id };
  }

  async function getCatalog() {
    const doc = await catalog.findOne({ _id: CATALOG_DOC_ID });
    const items = Array.isArray(doc?.items) ? doc.items : [];
    return { items: unionCustomProfiles([], items) };
  }

  /**
   * @param {{ items?: unknown }} body
   */
  async function putCatalog(body) {
    const incoming = Array.isArray(body?.items) ? body.items : [];
    const current = await getCatalog();
    const items = unionCustomProfiles(current.items, incoming);
    await catalog.replaceOne(
      { _id: CATALOG_DOC_ID },
      { _id: CATALOG_DOC_ID, items, updatedAt: new Date() },
      { upsert: true }
    );
    return { ok: true, items };
  }

  return {
    kind: 'mongo',
    db,
    ensureLayout: async () => {},
    readLibrary,
    writeLibrary,
    getSession,
    putSession,
    deleteSession,
    listSnapshots,
    putSnapshot,
    deleteSnapshot,
    getCatalog,
    putCatalog,
  };
}
