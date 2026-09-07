/**
 * Store em disco para D-S5 (sync LAN). Sem banco — pasta .asbuildo-data/.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  buildSessionFile,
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

  async function ensureLayout() {
    await fs.mkdir(sessionsDir, { recursive: true });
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
    const parsed = parseSessionFile(raw);
    if (!parsed.ok) return { ok: false, error: parsed.error, status: 500 };
    const includePhoto = opts.includePhoto === true;
    return { ok: true, envelope: buildSessionFile(parsed.session, { includePhoto }) };
  }

  /**
   * @param {unknown} body
   * @param {{ libraryMeta?: { title?: string, projectId?: string, projectName?: string }, pruneMedia?: boolean }} [opts]
   */
  async function putSession(body, opts = {}) {
    const parsed = parseSessionFile(body);
    if (!parsed.ok) return { ok: false, error: parsed.error, status: 400 };
    const parsedSession = parsed.session;
    if (!isSafeSessionId(parsedSession.id)) {
      return { ok: false, error: 'ID de sessão inválido.', status: 400 };
    }
    await ensureLayout();
    const rawSession = rawSessionFromSyncBody(body, parsedSession);
    /** @type {import('../js/domain/session.js').Session|null} */
    let previous = null;
    try {
      const existing = await fs.readFile(sessionPath(parsedSession.id), 'utf8');
      const prevParsed = parseSessionFile(existing);
      if (prevParsed.ok) previous = prevParsed.session;
    } catch {
      /* primeiro PUT deste id */
    }
    const prune = shouldPruneStoredMedia(rawSession, opts);
    const mergedRaw = mergeStoredSessionMedia(rawSession, previous, { prune });
    const session = hydrateSession(mergedRaw);
    const envelope = buildSessionFile(session, { includePhoto: true });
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
    return { ok: true, id: session.id, entry };
  }

  async function deleteSession(id) {
    if (!isSafeSessionId(id)) return { ok: false, error: 'ID inválido.', status: 400 };
    await ensureLayout();
    try {
      await fs.unlink(sessionPath(id));
    } catch {
      return { ok: false, error: 'Ambiente não encontrado no PC.', status: 404 };
    }
    const library = await readLibrary();
    await writeLibrary({
      activeId: library.activeId === id ? null : library.activeId,
      entries: library.entries.filter((e) => e.id !== id),
    });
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

  return {
    root,
    ensureLayout,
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
