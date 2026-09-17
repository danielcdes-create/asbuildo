import { mergeMeasurementPhotoState } from '../js/domain/photoDimensionMerge.js';
/**
 * Store em disco para D-S5 (sync LAN). Sem banco — pasta .asbuildo-data/.
 */
import fs from 'node:fs/promises';
import {
  measurementAssetDocument,
  checkExpectedRevision,
  hasMeasurementPhotos,
  deletedSessionResult,
} from './measurement-assets.mjs';
import path from 'node:path';
import {
  buildSessionFile,
  applyDeletedMedia,
  mergeStoredSessionMedia,
  parseSessionFile,
  shouldPruneStoredMedia,
} from '../js/domain/sessionFile.js';
import { hydrateSession } from '../js/domain/session.js';
import { entryFromSession } from '../js/domain/sessionLibrary.js';
import { unionCustomProfiles } from '../js/domain/profiles.js';
import { MAX_STORE_SNAPSHOTS, rawSessionFromSyncBody } from './mongo-documents.mjs';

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

/**
 * @param {string} rootDir
 */
export function createSyncStore(rootDir) {
  const root = path.resolve(rootDir);
  const sessionsDir = path.join(root, 'sessions');
  const snapshotsDir = path.join(root, 'snapshots');
  const libraryPath = path.join(root, 'library.json');
  const catalogPath = path.join(root, 'catalog.json');
  const assetsDir = path.join(root, 'measurement-assets'),
    tombstonesDir = path.join(root, 'session-tombstones');
  const journalPath = path.join(root, 'session-commit-journal.json');
  let queue = Promise.resolve();
  async function writeJournal(journal) {
    const temp = journalPath + '.tmp';
    await fs.writeFile(temp, JSON.stringify(journal));
    await fs.rename(temp, journalPath);
  }
  async function removeSessionAssets(id) {
    for (const name of await fs.readdir(assetsDir)) {
      if (!name.endsWith('.json')) continue;
      const target = path.join(assetsDir, name);
      const row = JSON.parse(await fs.readFile(target, 'utf8'));
      if (row.sessionId === id) await fs.unlink(target);
    }
  }
  async function recover() {
    let journal;
    try {
      journal = JSON.parse(await fs.readFile(journalPath, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return;
      throw error;
    }
    if (await isSessionDeleted(journal.id)) {
      await fs.unlink(sessionPath(journal.id)).catch(() => {});
      const library = JSON.parse(journal.library);
      await writeLibrary({
        ...library,
        entries: library.entries.filter((e) => e.id !== journal.id),
        activeId: library.activeId === journal.id ? null : library.activeId,
      });
      await removeSessionAssets(journal.id);
      await fs.unlink(journalPath);
      return;
    }
    if (journal.previous === null) await fs.unlink(sessionPath(journal.id)).catch(() => {});
    else await fs.writeFile(sessionPath(journal.id), journal.previous);
    await fs.writeFile(libraryPath, journal.library);
    await fs.unlink(journalPath);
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
    } catch {
      return false;
    }
  }
  const assetPath = (sid, aid) => {
    if (!isSafeSessionId(sid) || !isSafeSessionId(aid)) throw new Error('ID de asset inválido.');
    return path.join(assetsDir, sid + '.' + aid + '.json');
  };

  async function ensureLayout() {
    await fs.mkdir(sessionsDir, { recursive: true });
    await fs.mkdir(assetsDir, { recursive: true });
    await fs.mkdir(tombstonesDir, { recursive: true });
    await fs.mkdir(snapshotsDir, { recursive: true });
    try {
      await fs.access(libraryPath);
    } catch {
      await writeLibrary({ activeId: null, entries: [] });
    }
  }

  async function readLibrary() {
    await ensureLayout();
    try {
      const raw = JSON.parse(await fs.readFile(libraryPath, 'utf8'));
      const entries = Array.isArray(raw?.entries) ? raw.entries.filter((e) => e && e.id) : [];
      return { activeId: raw?.activeId || null, entries };
    } catch {
      return { activeId: null, entries: [] };
    }
  }

  async function writeLibrary(library) {
    await fs.mkdir(root, { recursive: true });
    const payload = {
      activeId: library?.activeId || null,
      entries: Array.isArray(library?.entries) ? library.entries : [],
    };
    await fs.writeFile(libraryPath, JSON.stringify(payload, null, 2), 'utf8');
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
    } catch {
      return { ok: false, error: 'Ambiente não encontrado no PC.', status: 404 };
    }
    if (await isSessionDeleted(id)) return deletedSessionResult();
    const parsed = parseSessionFile(raw);
    if (!parsed.ok) return { ok: false, error: parsed.error, status: 500 };
    const includePhoto = opts.includePhoto === true;
    return {
      ok: true,
      envelope: {
        ...buildSessionFile(parsed.session, { includePhoto }),
        serverRevision: JSON.parse(raw).serverRevision || 0,
        measurementMediaAvailability: JSON.parse(raw).measurementMediaAvailability || {},
      },
    };
  }

  /**
   * @param {unknown} body
   * @param {{ libraryMeta?: { title?: string, projectId?: string, projectName?: string }, pruneMedia?: boolean, mediaSyncMode?: string, deletedMedia?: unknown }} [opts]
   */
  async function putSession(body, opts = {}) {
    const parsed = parseSessionFile(body);
    if (!parsed.ok) return { ok: false, error: parsed.error, status: 400 };
    const parsedSession = parsed.session;
    if (!isSafeSessionId(parsedSession.id)) {
      return { ok: false, error: 'ID de sessão inválido.', status: 400 };
    }
    await ensureLayout();
    if (await isSessionDeleted(parsedSession.id)) return deletedSessionResult();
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
          status: 500,
          error: 'O arquivo do cômodo no PC está inválido. Recupere o backup antes de enviar.',
        };
      previous = prevParsed.session;
    } catch (error) {
      if (error.code !== 'ENOENT')
        return {
          ok: false,
          status: 500,
          error: 'Não foi possível ler a versão gravada no PC. Nenhum dado foi sobrescrito.',
        };
    }
    const conflict = checkExpectedRevision(
      body,
      revision,
      hasMeasurementPhotos(rawSession) || hasMeasurementPhotos(previous)
    );
    if (conflict) return conflict;
    rawSession = applyDeletedMedia(rawSession, previous?.mediaTombstones);
    const merge = opts.mediaSyncMode === 'merge';
    const prune = !merge && shouldPruneStoredMedia(rawSession, opts);
    const mergedRaw = mergeStoredSessionMedia(
      rawSession,
      applyDeletedMedia(previous, rawSession.mediaTombstones),
      { prune, merge }
    );
    const session = hydrateSession({
      ...mergedRaw,
      ...mergeMeasurementPhotoState(previous || {}, mergedRaw),
    });
    const envelope = {
      ...buildSessionFile(session, { includePhoto: true }),
      serverRevision: revision + 1,
      measurementMediaAvailability: {},
    };
    for (const asset of Object.values(session.measurementPhotoAssets || {})) {
      try {
        const row = JSON.parse(await fs.readFile(assetPath(session.id, asset.id), 'utf8'));
        if (row.sha256 !== asset.sha256) throw new Error('Hash divergente.');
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
    await fs.writeFile(sessionPath(session.id), JSON.stringify(envelope, null, 2), 'utf8');
    const library = await readLibrary();
    const prev = library.entries.find((e) => e.id === session.id);
    const base = entryFromSession(hydrateSession(session));
    const meta = opts.libraryMeta || {};
    const entry = {
      ...base,
      title: String(meta.title || prev?.title || base.title).trim() || base.title,
      projectId: meta.projectId !== undefined ? meta.projectId : prev?.projectId,
      projectName: meta.projectName !== undefined ? meta.projectName : prev?.projectName,
    };
    const entries = [entry, ...library.entries.filter((e) => e.id !== session.id)];
    await writeLibrary({ ...library, entries });
    await fs.unlink(journalPath);
    return { ok: true, id: session.id, entry, serverRevision: revision + 1 };
  }

  async function deleteSession(id) {
    if (!isSafeSessionId(id)) return { ok: false, error: 'ID inválido.', status: 400 };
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
    const library = await readLibrary();
    await writeLibrary({
      activeId: library.activeId === id ? null : library.activeId,
      entries: library.entries.filter((e) => e.id !== id),
    });
    await fs.unlink(journalPath);
    return { ok: true, id };
  }

  function snapshotPath(id) {
    if (!isSafeSessionId(id)) throw new Error('ID de snapshot inválido.');
    return path.join(snapshotsDir, `${id}.json`);
  }

  async function listSnapshots() {
    await ensureLayout();
    /** @type {object[]} */
    const items = [];
    let names = [];
    try {
      names = await fs.readdir(snapshotsDir);
    } catch {
      return [];
    }
    for (const name of names) {
      if (!name.endsWith('.json')) continue;
      try {
        const raw = JSON.parse(await fs.readFile(path.join(snapshotsDir, name), 'utf8'));
        if (raw && typeof raw === 'object' && raw.id && raw.session) items.push(raw);
      } catch {
        /* arquivo lixo: ignora */
      }
    }
    return items
      .sort((a, b) => (Date.parse(b.savedAt || '') || 0) - (Date.parse(a.savedAt || '') || 0))
      .slice(0, MAX_STORE_SNAPSHOTS);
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
    await fs.writeFile(snapshotPath(id), JSON.stringify(row, null, 2), 'utf8');
    return { ok: true, id };
  }

  /**
   * @param {string} id
   */
  async function deleteSnapshot(id) {
    if (!isSafeSessionId(id)) return { ok: false, error: 'ID inválido.', status: 400 };
    await ensureLayout();
    try {
      await fs.unlink(snapshotPath(id));
    } catch {
      return { ok: false, error: 'Snapshot não encontrado.', status: 404 };
    }
    return { ok: true, id };
  }

  async function getCatalog() {
    await ensureLayout();
    try {
      const raw = JSON.parse(await fs.readFile(catalogPath, 'utf8'));
      const items = Array.isArray(raw?.items) ? raw.items : [];
      return { items: unionCustomProfiles([], items) };
    } catch {
      return { items: [] };
    }
  }

  /**
   * @param {{ items?: unknown }} body
   */
  async function putCatalog(body) {
    await ensureLayout();
    const incoming = Array.isArray(body?.items) ? body.items : [];
    const current = await getCatalog();
    const items = unionCustomProfiles(current.items, incoming);
    await fs.writeFile(catalogPath, JSON.stringify({ items }, null, 2), 'utf8');
    return { ok: true, items };
  }

  async function putMeasurementAsset(sid, aid, body) {
    if (await isSessionDeleted(sid)) return deletedSessionResult();
    let row;
    try {
      row = measurementAssetDocument(sid, aid, body);
    } catch (error) {
      return { ok: false, status: 400, error: error.message };
    }
    try {
      const old = JSON.parse(await fs.readFile(assetPath(sid, aid), 'utf8'));
      return old.sha256 === row.sha256
        ? { ok: true, id: aid, state: old.state }
        : { ok: false, status: 409, error: 'Asset imutável.' };
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    await fs.writeFile(assetPath(sid, aid), JSON.stringify(row), { flag: 'wx' });
    return { ok: true, id: aid, state: 'staged' };
  }
  async function getMeasurementAsset(sid, aid) {
    if (await isSessionDeleted(sid)) return deletedSessionResult();
    try {
      const row = JSON.parse(await fs.readFile(assetPath(sid, aid), 'utf8'));
      const session = await getSession(sid);
      return {
        ok: true,
        asset: { ...row.asset, dataUrl: row.dataUrl },
        state:
          session.ok && session.envelope.session.measurementPhotoAssets?.[aid]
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
    root,
    isSessionDeleted,
    putMeasurementAsset: (sid, aid, body) => locked(() => putMeasurementAsset(sid, aid, body)),
    getMeasurementAsset: (sid, aid) => locked(() => getMeasurementAsset(sid, aid)),
    ensureLayout,
    readLibrary: () => locked(readLibrary),
    writeLibrary,
    getSession: (id, opts) => locked(() => getSession(id, opts)),
    putSession: (body, opts) =>
      locked(async () => {
        try {
          return await putSession(body, opts);
        } catch (error) {
          await recover();
          throw error;
        }
      }),
    deleteSession: (id) => locked(() => deleteSession(id)),
    listSnapshots,
    putSnapshot,
    deleteSnapshot,
    getCatalog,
    putCatalog,
  };
}
