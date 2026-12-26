import { mergeMeasurementPhotoState } from '../js/domain/photoDimensionMerge.js';
/**
 * Store em disco para D-S5 (sync LAN). Sem banco — pasta .asbuildo-data/.
 */
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import {
  measurementAssetDocument,
  safeAssetFileStem,
  checkExpectedRevision,
  hasMeasurementPhotos,
  deletedSessionResult,
} from './measurement-assets.mjs';
import { isPhotoId } from '../js/domain/measurementPhotos.js';
import path from 'node:path';
import {
  buildSessionFile,
  applyDeletedMedia,
  mergeStoredSessionMedia,
  parseSessionFile,
  shouldPruneStoredMedia,
  stripEmbeddedMedia,
} from '../js/domain/sessionFile.js';
import { hydrateSession } from '../js/domain/session.js';
import { entryFromSession } from '../js/domain/sessionLibrary.js';
import { unionCustomProfiles } from '../js/domain/profiles.js';
import {
  MAX_STORE_SNAPSHOTS,
  rawSessionFromSyncBody,
  checkSyncSessionSchema,
} from './mongo-documents.mjs';

export const DEFAULT_SYNC_DIR = '.asbuildo-data';
export const SYNC_TOKEN_MIN_LENGTH = 16;
export const SYNC_BODY_MAX_BYTES = 8 * 1024 * 1024;
export const SYNC_BODY_MAX_BYTES_MEDIA = 16 * 1024 * 1024;

/**
 * @param {unknown} id
 */
export function isSafeSessionId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9._-]{6,80}$/.test(id);
}

/**
 * @param {unknown} value
 */
export function normalizeSyncToken(value) {
  const token = String(value || '').trim();
  return token.length >= SYNC_TOKEN_MIN_LENGTH ? token : '';
}

const RETRYABLE_RENAME_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);

async function atomicWriteText(targetPath, content) {
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  const temp = `${targetPath}.${randomUUID()}.tmp`;
  let handle = null;
  try {
    handle = await fs.open(temp, 'w');
    await handle.writeFile(content, 'utf8');
    try {
      await handle.sync();
    } catch (syncErr) {
      if (syncErr?.code !== 'EINVAL' && syncErr?.code !== 'ENOTSUP') throw syncErr;
    }
    await handle.close();
    handle = null;

    let lastErr = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        await fs.rename(temp, targetPath);
        return;
      } catch (err) {
        lastErr = err;
        if (!RETRYABLE_RENAME_CODES.has(err?.code) || attempt === 3) break;
        await new Promise((r) => setTimeout(r, 15 * 2 ** attempt));
      }
    }
    throw lastErr;
  } catch (err) {
    if (handle) await handle.close().catch(() => {});
    await fs.unlink(temp).catch(() => {});
    throw err;
  }
}

/**
 * @param {string} rootDir
 * @param {{ onDeleteSession?: (id: string) => Promise<void> | void }} [storeOpts]
 */
export function createSyncStore(rootDir, storeOpts = {}) {
  const root = path.resolve(rootDir);
  const sessionsDir = path.join(root, 'sessions');
  const snapshotsDir = path.join(root, 'snapshots');
  const libraryPath = path.join(root, 'library.json');
  const catalogPath = path.join(root, 'catalog.json');
  const assetsDir = path.join(root, 'measurement-assets'),
    tombstonesDir = path.join(root, 'session-tombstones');
  const journalPath = path.join(root, 'session-commit-journal.json');
  const snapshotTombstonesDir = path.join(root, 'snapshot-tombstones');
  let queue = Promise.resolve();
  let lastAssetSweepAt = 0;
  /** @type {Map<string, any>} */
  const mutationCache = new Map();
  function extractClientMutationId(body) {
    const raw =
      body && typeof body === 'object' && typeof body.clientMutationId === 'string'
        ? body.clientMutationId.trim()
        : '';
    return isSafeSessionId(raw) ? raw : '';
  }

  async function writeJournal(journal) {
    await atomicWriteText(journalPath, JSON.stringify(journal));
  }

  function validateAssetIds(sid, aid) {
    if (!isSafeSessionId(sid) || !isPhotoId(aid)) throw new Error('ID de asset inválido.');
  }
  const sessionAssetDir = (sid) => {
    if (!isSafeSessionId(sid)) throw new Error('ID de sessão inválido.');
    return path.join(assetsDir, sid);
  };
  const assetPath = (sid, aid) => {
    validateAssetIds(sid, aid);
    return path.join(assetsDir, sid, `${safeAssetFileStem(aid)}.json`);
  };
  const assetMetaPath = (sid, aid) => {
    validateAssetIds(sid, aid);
    return path.join(assetsDir, sid, `${safeAssetFileStem(aid)}.meta`);
  };
  const legacyAssetPath = (sid, aid) => {
    validateAssetIds(sid, aid);
    return path.join(assetsDir, `${sid}.${safeAssetFileStem(aid)}.json`);
  };

  async function readStoredAssetRow(sid, aid) {
    try {
      const row = JSON.parse(await fs.readFile(assetPath(sid, aid), 'utf8'));
      const isOldSidecar =
        row?.asset === undefined &&
        row?.sessionId === sid &&
        aid.endsWith('.meta') &&
        row?.assetId === aid.slice(0, -'.meta'.length);
      if (!isOldSidecar) return row;
    } catch (err) {
      if (err?.code !== 'ENOENT') throw err;
    }
    const row = JSON.parse(await fs.readFile(legacyAssetPath(sid, aid), 'utf8'));
    if (row?.sessionId && row.sessionId !== sid) {
      const notFound = new Error('ENOENT');
      notFound.code = 'ENOENT';
      throw notFound;
    }
    return row;
  }

  async function readStoredAssetSha256(sid, aid) {
    const hasAssetFile =
      (await fs
        .access(assetPath(sid, aid))
        .then(() => true)
        .catch(() => false)) ||
      (await fs
        .access(legacyAssetPath(sid, aid))
        .then(() => true)
        .catch(() => false));
    if (hasAssetFile) {
      try {
        const meta = JSON.parse(await fs.readFile(assetMetaPath(sid, aid), 'utf8'));
        if (meta?.sessionId === sid && meta?.assetId === aid && typeof meta?.sha256 === 'string') {
          return meta.sha256;
        }
      } catch (err) {
        if (err?.code !== 'ENOENT') throw err;
      }
    }
    const stored = await readStoredAssetRow(sid, aid);
    const verified = measurementAssetDocument(sid, aid, {
      ...stored.asset,
      dataUrl: stored.dataUrl,
    });
    return verified.sha256;
  }

  async function removeSessionAssets(id) {
    await fs.rm(sessionAssetDir(id), { recursive: true, force: true }).catch(() => {});
    let entries;
    try {
      entries = await fs.readdir(assetsDir, { withFileTypes: true });
    } catch (err) {
      if (err?.code === 'ENOENT') return;
      throw err;
    }
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      if (!entry.name.startsWith(`${id}.`)) continue;
      const target = path.join(assetsDir, entry.name);
      try {
        const row = JSON.parse(await fs.readFile(target, 'utf8'));
        if (row?.sessionId === id) await fs.unlink(target).catch(() => {});
      } catch {
        /* ignore unrelated/corrupt flat file */
      }
    }
  }

  async function recover() {
    let rawJournal;
    try {
      rawJournal = await fs.readFile(journalPath, 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') return;
      throw error;
    }
    let journal;
    try {
      journal = JSON.parse(rawJournal);
      if (!journal || typeof journal !== 'object' || !isSafeSessionId(journal.id)) {
        throw new SyntaxError('Invalid journal structure');
      }
    } catch (parseErr) {
      if (parseErr instanceof SyntaxError) {
        // Journal truncated before target files were touched: quarantine and continue safely.
        const corruptPath = `${journalPath}.corrupt.${Date.now()}.json`;
        await fs
          .rename(journalPath, corruptPath)
          .catch(() => fs.unlink(journalPath).catch(() => {}));
        return;
      }
      throw parseErr;
    }
    if (await isSessionDeleted(journal.id)) {
      await fs.unlink(sessionPath(journal.id)).catch(() => {});
      const library = JSON.parse(journal.library);
      await writeLibraryInternal({
        ...library,
        entries: library.entries.filter((e) => e.id !== journal.id),
        activeId: library.activeId === journal.id ? null : library.activeId,
      });
      await removeSessionAssets(journal.id);
      await fs.unlink(journalPath).catch(() => {});
      return;
    }
    if (journal.previous === null) await fs.unlink(sessionPath(journal.id)).catch(() => {});
    else await atomicWriteText(sessionPath(journal.id), journal.previous);
    await atomicWriteText(libraryPath, journal.library);
    await fs.unlink(journalPath).catch(() => {});
  }

  function locked(work) {
    const pending = queue.then(async () => {
      await ensureLayout();
      await recover();
      return work();
    });
    queue = pending.catch(() => {});
    return pending;
  }

  async function isSessionDeleted(id) {
    if (!isSafeSessionId(id)) return false;
    try {
      await fs.access(path.join(tombstonesDir, id + '.json'));
      return true;
    } catch (error) {
      if (error.code === 'ENOENT') return false;
      throw Object.assign(
        new Error(
          'Não foi possível consultar a intenção de exclusão. Nenhum dado deve ser regravado.',
          { cause: error }
        ),
        { code: 'DELETION_STATE_UNREADABLE' }
      );
    }
  }

  async function ensureLayout() {
    await fs.mkdir(sessionsDir, { recursive: true });
    await fs.mkdir(assetsDir, { recursive: true });
    await fs.mkdir(tombstonesDir, { recursive: true });
    await fs.mkdir(snapshotsDir, { recursive: true });
    await fs.mkdir(snapshotTombstonesDir, { recursive: true });
    try {
      await fs.access(libraryPath);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      await writeLibraryInternal({ activeId: null, entries: [] });
    }
  }

  function normalizeLibraryProjectsList(rawProjects) {
    if (!Array.isArray(rawProjects)) return [];
    const out = [];
    for (const p of rawProjects) {
      if (!p || typeof p !== 'object') continue;
      const id = typeof p.id === 'string' ? p.id.trim() : '';
      if (!id) continue;
      const name = typeof p.name === 'string' && p.name.trim() ? p.name.trim() : id;
      out.push({
        id,
        name,
        ...(typeof p.archived === 'boolean' ? { archived: p.archived } : {}),
      });
    }
    return out;
  }

  async function readLibrary() {
    await ensureLayout();
    try {
      const raw = JSON.parse(await fs.readFile(libraryPath, 'utf8'));
      if (!raw || typeof raw !== 'object' || !Array.isArray(raw.entries))
        throw new Error('Estrutura de índice inválida.');
      const entries = raw.entries.filter((e) => e && e.id);
      const projects = normalizeLibraryProjectsList(raw.projects);
      return {
        activeId: raw?.activeId || null,
        entries,
        ...(projects.length > 0 ? { projects } : {}),
      };
    } catch (cause) {
      throw Object.assign(
        new Error(
          'Índice library.json ilegível. Preserve o arquivo e recupere/reindexe antes de gravar.',
          { cause }
        ),
        { code: 'LIBRARY_CORRUPT' }
      );
    }
  }

  async function writeLibraryInternal(library) {
    const projects = normalizeLibraryProjectsList(library?.projects);
    const payload = {
      activeId: library?.activeId || null,
      entries: Array.isArray(library?.entries) ? library.entries : [],
      ...(projects.length > 0 ? { projects } : {}),
    };
    await atomicWriteText(libraryPath, JSON.stringify(payload, null, 2));
    return payload;
  }

  function sessionPath(id) {
    if (!isSafeSessionId(id)) throw new Error('ID de sessão inválido.');
    return path.join(sessionsDir, `${id}.json`);
  }

  /**
   * @param {string} id
   * @param {{ includePhoto?: boolean }} [opts]
   */
  async function getSession(id, opts = {}) {
    if (!isSafeSessionId(id)) return { ok: false, error: 'ID inválido.', status: 400 };
    await ensureLayout();
    let raw;
    try {
      raw = await fs.readFile(sessionPath(id), 'utf8');
    } catch (error) {
      return error.code === 'ENOENT'
        ? { ok: false, error: 'Ambiente não encontrado no PC.', status: 404 }
        : {
            ok: false,
            code: 'SESSION_UNREADABLE',
            error: 'O corpo do cômodo não pôde ser lido.',
            status: 500,
          };
    }
    if (await isSessionDeleted(id)) return deletedSessionResult();
    const parsed = parseSessionFile(raw);
    if (!parsed.ok) return { ok: false, error: parsed.error, status: 500 };
    if (parsed.session.id !== id) {
      return { ok: false, error: 'Ambiente não encontrado no PC.', status: 404 };
    }
    const includePhoto = opts.includePhoto === true;
    const availability = {};
    for (const asset of Object.values(parsed.session.measurementPhotoAssets || {})) {
      try {
        if (includePhoto) {
          const stored = await readStoredAssetRow(id, asset.id);
          const verified = measurementAssetDocument(id, asset.id, {
            ...stored.asset,
            dataUrl: stored.dataUrl,
          });
          availability[asset.id] = verified.sha256 === asset.sha256 ? 'committed' : 'pending';
        } else {
          const sha = await readStoredAssetSha256(id, asset.id);
          availability[asset.id] = sha === asset.sha256 ? 'committed' : 'pending';
        }
      } catch {
        availability[asset.id] = 'pending';
      }
    }
    return {
      ok: true,
      envelope: {
        ...buildSessionFile(parsed.session, { includePhoto }),
        serverRevision: JSON.parse(raw).serverRevision || 0,
        measurementMediaAvailability: availability,
      },
    };
  }

  /**
   * @param {unknown} body
   * @param {{ libraryMeta?: { title?: string, projectId?: string, projectName?: string }, pruneMedia?: boolean, mediaSyncMode?: string, deletedMedia?: unknown }} [opts]
   */
  async function putSession(body, opts = {}) {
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
    await ensureLayout();
    if (await isSessionDeleted(parsedSession.id)) return deletedSessionResult();
    const library = await readLibrary();
    let rawSession = applyDeletedMedia(
      rawSessionFromSyncBody(body, parsedSession),
      opts.deletedMedia
    );
    /** @type {import('../js/domain/session.js').Session|null} */
    let previous = null;
    let previousText = null,
      revision = 0;
    try {
      const existing = await fs.readFile(sessionPath(parsedSession.id), 'utf8');
      previousText = existing;
      revision = JSON.parse(existing).serverRevision || 0;
      const prevParsed = parseSessionFile(existing);
      if (!prevParsed.ok)
        return {
          ok: false,
          status: prevParsed.code === 'CLIENT_UPGRADE_REQUIRED' ? 409 : 500,
          code: prevParsed.code,
          error:
            prevParsed.code === 'CLIENT_UPGRADE_REQUIRED'
              ? 'Atualize o servidor Asbuildo antes de alterar esta sessão.'
              : 'O arquivo do cômodo no PC está inválido. Recupere o backup antes de enviar.',
        };
      if (prevParsed.session.id !== parsedSession.id) {
        return {
          ok: false,
          status: 409,
          code: 'CASE_COLLISION',
          error: 'Colisão de identificador case-insensitive no armazenamento local.',
        };
      }
      previous = prevParsed.session;
    } catch (error) {
      if (error.code !== 'ENOENT')
        return {
          ok: false,
          status: 500,
          error: 'Não foi possível ler a versão gravada no PC. Nenhum dado foi sobrescrito.',
        };
    }
    const clientMutId = extractClientMutationId(body);
    const conflict = checkExpectedRevision(
      body,
      revision,
      hasMeasurementPhotos(rawSession) || hasMeasurementPhotos(previous)
    );
    if (conflict) {
      if (clientMutId) {
        const cached = mutationCache.get(`${parsedSession.id}::${clientMutId}`);
        if (cached && cached.serverRevision === revision) return cached;
      }
      return conflict;
    }
    rawSession = applyDeletedMedia(rawSession, previous?.mediaTombstones);
    const merge = opts.mediaSyncMode === 'merge';
    const prune = !merge && shouldPruneStoredMedia(rawSession, opts);
    const previousBody = applyDeletedMedia(previous, rawSession.mediaTombstones);
    const mergedRaw = mergeStoredSessionMedia(rawSession, previousBody, { prune, merge });
    const session = hydrateSession(
      applyDeletedMedia(
        { ...mergedRaw, ...mergeMeasurementPhotoState(previousBody || {}, mergedRaw) },
        rawSession.mediaTombstones
      )
    );
    const envelope = {
      ...buildSessionFile(session, { includePhoto: true }),
      serverRevision: revision + 1,
      measurementMediaAvailability: {},
    };
    for (const asset of Object.values(session.measurementPhotoAssets || {})) {
      try {
        const storedSha = await readStoredAssetSha256(session.id, asset.id);
        if (storedSha !== asset.sha256) {
          return { ok: false, status: 409, error: 'Asset divergente.' };
        }
        envelope.measurementMediaAvailability[asset.id] = 'committed';
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        envelope.measurementMediaAvailability[asset.id] = 'pending';
      }
    }
    await writeJournal({
      id: session.id,
      previous: previousText,
      library: await fs.readFile(libraryPath, 'utf8'),
    });
    await atomicWriteText(sessionPath(session.id), JSON.stringify(envelope, null, 2));
    const prev = library.entries.find((e) => e.id === session.id);
    const base = entryFromSession(hydrateSession(session));
    const meta = opts.libraryMeta || {};
    const nextRev = revision + 1;
    const entry = {
      ...base,
      title: String(meta.title || prev?.title || base.title).trim() || base.title,
      projectId: meta.projectId !== undefined ? meta.projectId : prev?.projectId,
      projectName: meta.projectName !== undefined ? meta.projectName : prev?.projectName,
      archived:
        typeof meta.archived === 'boolean'
          ? meta.archived
          : typeof prev?.archived === 'boolean'
            ? prev.archived
            : Boolean(base.archived),
      serverRevision: nextRev,
    };
    const entries = [entry, ...library.entries.filter((e) => e.id !== session.id)];
    await writeLibraryInternal({ ...library, entries });
    try {
      await fs.unlink(journalPath);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    for (const del of session.mediaTombstones || []) {
      if (del && (del.kind === 'measurementOriginal' || del.kind === 'measurementImagine')) {
        try {
          await fs.unlink(assetPath(session.id, del.id)).catch(() => {});
          await fs.unlink(assetMetaPath(session.id, del.id)).catch(() => {});
          await fs.unlink(legacyAssetPath(session.id, del.id)).catch(() => {});
        } catch {
          /* ignore invalid or already-deleted tombstone asset */
        }
      }
    }
    const result = {
      ok: true,
      id: session.id,
      entry,
      serverRevision: nextRev,
      measurementMediaAvailability: envelope.measurementMediaAvailability,
    };
    if (clientMutId) {
      const cacheKey = `${session.id}::${clientMutId}`;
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

  async function deleteSession(id) {
    if (!isSafeSessionId(id)) return { ok: false, error: 'ID inválido.', status: 400 };
    for (const k of [...mutationCache.keys()]) {
      if (k.startsWith(`${id}::`)) mutationCache.delete(k);
    }
    await ensureLayout();
    if (await isSessionDeleted(id)) return { ok: true, id };
    await writeJournal({
      id,
      previous: await fs.readFile(sessionPath(id), 'utf8').catch(() => null),
      library: await fs.readFile(libraryPath, 'utf8'),
    });
    await fs.writeFile(
      path.join(tombstonesDir, id + '.json'),
      JSON.stringify({
        id,
        deletedAt: new Date().toISOString(),
        operationId: globalThis.crypto.randomUUID(),
      }),
      { flag: 'wx' }
    );
    try {
      await fs.unlink(sessionPath(id));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    await removeSessionAssets(id);
    await storeOpts.onDeleteSession?.(id);
    const library = await readLibrary();
    await writeLibraryInternal({
      ...library,
      activeId: library.activeId === id ? null : library.activeId,
      entries: library.entries.filter((e) => e.id !== id),
    });
    try {
      await fs.unlink(journalPath);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    return { ok: true, id };
  }

  function snapshotPath(id) {
    if (!isSafeSessionId(id)) throw new Error('ID de snapshot inválido.');
    return path.join(snapshotsDir, `${id}.json`);
  }
  async function isSnapshotDeleted(id) {
    try {
      await fs.access(path.join(snapshotTombstonesDir, id + '.json'));
      return true;
    } catch (error) {
      if (error.code === 'ENOENT') return false;
      throw error;
    }
  }

  async function listAllActiveSnapshotsSorted() {
    await ensureLayout();
    /** @type {object[]} */
    const items = [];
    let names;
    try {
      names = await fs.readdir(snapshotsDir);
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
    for (const name of names) {
      if (!name.endsWith('.json')) continue;
      try {
        const raw = JSON.parse(await fs.readFile(path.join(snapshotsDir, name), 'utf8'));
        if (
          raw &&
          typeof raw === 'object' &&
          raw.id &&
          raw.session &&
          !(await isSnapshotDeleted(raw.id))
        )
          items.push(raw);
      } catch {
        /* arquivo lixo: ignora */
      }
    }
    return items.sort(
      (a, b) => (Date.parse(b.savedAt || '') || 0) - (Date.parse(a.savedAt || '') || 0)
    );
  }

  async function listSnapshots() {
    const items = await listAllActiveSnapshotsSorted();
    return items.slice(0, MAX_STORE_SNAPSHOTS);
  }

  /**
   * @param {unknown} snap
   */
  async function putSnapshot(snap) {
    if (!snap || typeof snap !== 'object')
      return { ok: false, error: 'Snapshot inválido.', status: 400 };
    const row = /** @type {Record<string, unknown>} */ (snap);
    const id = typeof row.id === 'string' ? row.id : '';
    if (!isSafeSessionId(id) || !row.session || typeof row.session !== 'object') {
      return { ok: false, error: 'Snapshot inválido.', status: 400 };
    }
    await ensureLayout();
    if (await isSnapshotDeleted(id))
      return {
        ok: false,
        code: 'SNAPSHOT_DELETED',
        status: 410,
        error: 'Snapshot excluído; restaure como nova identidade.',
      };
    const targetSnapPath = snapshotPath(id);
    try {
      const existingSnapRaw = JSON.parse(await fs.readFile(targetSnapPath, 'utf8'));
      if (existingSnapRaw?.id && existingSnapRaw.id !== id) {
        return {
          ok: false,
          status: 409,
          code: 'CASE_COLLISION',
          error: 'Colisão de identificador de snapshot no armazenamento local.',
        };
      }
    } catch (err) {
      if (err?.code !== 'ENOENT') {
        /* ignore unreadable */
      }
    }
    const strippedSession = stripEmbeddedMedia(row.session);
    if (
      strippedSession &&
      typeof strippedSession === 'object' &&
      strippedSession.widePhotoDataUrl === ''
    ) {
      strippedSession.widePhotoDataUrl = null;
    }
    const cleanSnap = {
      ...row,
      session: strippedSession,
    };
    await atomicWriteText(targetSnapPath, JSON.stringify(cleanSnap, null, 2));
    const all = await listAllActiveSnapshotsSorted();
    for (const excess of all.slice(MAX_STORE_SNAPSHOTS)) {
      if (excess?.id && excess.id !== id && isSafeSessionId(excess.id)) {
        await fs.unlink(snapshotPath(excess.id)).catch(() => {});
      }
    }
    return { ok: true, id };
  }

  /**
   * @param {string} id
   */
  async function deleteSnapshot(id) {
    if (!isSafeSessionId(id)) return { ok: false, error: 'ID inválido.', status: 400 };
    await ensureLayout();
    if (!(await isSnapshotDeleted(id))) {
      await fs.writeFile(
        path.join(snapshotTombstonesDir, id + '.json'),
        JSON.stringify({ id, version: 1, deletedAt: new Date().toISOString() }),
        { flag: 'wx' }
      );
    }
    try {
      await fs.unlink(snapshotPath(id));
    } catch {
      return { ok: false, error: 'Snapshot não encontrado.', status: 404 };
    }
    return { ok: true, id };
  }

  async function getCatalogInternal() {
    await ensureLayout();
    let rawText;
    try {
      rawText = await fs.readFile(catalogPath, 'utf8');
    } catch (error) {
      if (error?.code === 'ENOENT') return { ok: true, items: [] };
      throw Object.assign(
        new Error('Catálogo catalog.json ilegível. Arquivo preservado sem sobrescrita.', {
          cause: error,
        }),
        { code: 'CATALOG_CORRUPT', status: 503 }
      );
    }
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (cause) {
      throw Object.assign(
        new Error(
          'Catálogo catalog.json corrompido. Preserve ou restaure o arquivo antes de gravar.',
          { cause }
        ),
        { code: 'CATALOG_CORRUPT', status: 503 }
      );
    }
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items)) {
      throw Object.assign(
        new Error('Estrutura de catalog.json inválida (items ausente). Arquivo preservado.'),
        { code: 'CATALOG_CORRUPT', status: 503 }
      );
    }
    return { ok: true, items: unionCustomProfiles([], parsed.items) };
  }

  /**
   * @param {{ items?: unknown }} body
   */
  async function putCatalogInternal(body) {
    await ensureLayout();
    const incoming = Array.isArray(body?.items) ? body.items : [];
    let current;
    try {
      current = await getCatalogInternal();
    } catch (error) {
      if (error?.code === 'CATALOG_CORRUPT') {
        return { ok: false, status: 503, code: error.code, error: error.message };
      }
      throw error;
    }
    const items = unionCustomProfiles(current.items, incoming);
    await atomicWriteText(catalogPath, JSON.stringify({ items }, null, 2));
    return { ok: true, items };
  }

  async function pingReady() {
    try {
      await ensureLayout();
      await readLibrary();
      const probe = path.join(root, `.health-probe-${randomUUID()}.tmp`);
      await fs.writeFile(probe, 'ok', 'utf8');
      await fs.unlink(probe);
      return true;
    } catch {
      return false;
    }
  }

  async function sweepStagedAssets() {
    const now = Date.now();
    if (now - lastAssetSweepAt < 3_600_000) return;
    const cutoff = now - 86_400_000;
    let removed = 0;
    const rooms = await fs.opendir(assetsDir);
    for await (const room of rooms) {
      if (!room.isDirectory() || !isSafeSessionId(room.name)) continue;
      const sid = room.name;
      const dir = sessionAssetDir(sid);
      let references;
      const entries = await fs.opendir(dir);
      for await (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith('.meta')) continue;
        const sidecar = path.join(dir, entry.name);
        if ((await fs.stat(sidecar)).mtimeMs >= cutoff) continue;
        const meta = JSON.parse(await fs.readFile(sidecar, 'utf8'));
        if (
          meta?.sessionId !== sid ||
          !isPhotoId(meta.assetId) ||
          meta.state !== 'staged' ||
          (meta.addedAt && !(Date.parse(meta.addedAt) < cutoff)) ||
          assetMetaPath(sid, meta.assetId) !== sidecar
        )
          continue;
        references ??= await fs
          .readFile(sessionPath(sid), 'utf8')
          .then((text) => JSON.parse(text).session?.measurementPhotoAssets || {})
          .catch((error) => {
            if (error.code === 'ENOENT') return {};
            throw error;
          });
        if (Object.hasOwn(references, meta.assetId)) continue;
        await fs.rm(assetPath(sid, meta.assetId), { force: true });
        await fs.rm(sidecar, { force: true });
        if (++removed >= 16) return;
      }
    }
    lastAssetSweepAt = now;
  }

  async function putMeasurementAsset(sid, aid, body) {
    if (await isSessionDeleted(sid)) return deletedSessionResult();
    let row;
    try {
      row = measurementAssetDocument(sid, aid, body);
    } catch (error) {
      return { ok: false, status: 400, error: error.message };
    }
    await fs.mkdir(assetsDir, { recursive: true });
    await sweepStagedAssets().catch(() => {});
    try {
      const old = await readStoredAssetRow(sid, aid);
      return old.sha256 === row.sha256 && old.kind === row.kind
        ? { ok: true, id: aid, state: old.state, sha256: row.sha256 }
        : { ok: false, status: 409, error: 'Asset imutável.' };
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    await fs.mkdir(sessionAssetDir(sid), { recursive: true });
    const addedAt = new Date().toISOString();
    await atomicWriteText(assetPath(sid, aid), JSON.stringify({ ...row, addedAt }));
    await atomicWriteText(
      assetMetaPath(sid, aid),
      JSON.stringify({ sessionId: sid, assetId: aid, sha256: row.sha256, state: 'staged', addedAt })
    );
    return { ok: true, id: aid, state: 'staged', sha256: row.sha256 };
  }

  async function getMeasurementAsset(sid, aid) {
    if (await isSessionDeleted(sid)) return deletedSessionResult();
    try {
      const row = await readStoredAssetRow(sid, aid);
      const verified = measurementAssetDocument(sid, aid, { ...row.asset, dataUrl: row.dataUrl });
      const session = await getSession(sid);
      return {
        ok: true,
        asset: { ...row.asset, dataUrl: row.dataUrl },
        state:
          session.ok &&
          session.envelope.session.measurementPhotoAssets?.[aid]?.sha256 === verified.sha256
            ? 'committed'
            : 'staged',
      };
    } catch (error) {
      if (error.code === 'ENOENT')
        return { ok: false, status: 404, error: 'Imagem ainda não disponível.' };
      throw error;
    }
  }

  return {
    kind: 'disk',
    root,
    pingReady: () => locked(pingReady).catch(() => false),
    isSessionDeleted,
    putMeasurementAsset: (sid, aid, body) => locked(() => putMeasurementAsset(sid, aid, body)),
    getMeasurementAsset: (sid, aid) => locked(() => getMeasurementAsset(sid, aid)),
    ensureLayout,
    readLibrary: () => locked(readLibrary),
    writeLibrary: (library) => locked(() => writeLibraryInternal(library)),
    getSession: (id, opts) => locked(() => getSession(id, opts)),
    putSession: (body, opts) =>
      locked(async () => {
        try {
          return await putSession(body, opts);
        } catch (error) {
          await recover();
          if (error.code === 'LIBRARY_CORRUPT')
            return { ok: false, status: 503, code: error.code, error: error.message };
          throw error;
        }
      }),
    deleteSession: (id) => locked(() => deleteSession(id)),
    listSnapshots: () => locked(listSnapshots),
    putSnapshot: (snap) => locked(() => putSnapshot(snap)),
    deleteSnapshot: (id) => locked(() => deleteSnapshot(id)),
    getCatalog: () => locked(getCatalogInternal),
    putCatalog: (body) => locked(() => putCatalogInternal(body)),
  };
}
