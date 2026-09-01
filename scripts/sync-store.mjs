/**
 * Store em disco para D-S5 (sync LAN). Sem banco — pasta .asbuildo-data/.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { buildSessionFile, parseSessionFile } from '../js/domain/sessionFile.js';
import { hydrateSession } from '../js/domain/session.js';
import { entryFromSession } from '../js/domain/sessionLibrary.js';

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
  const libraryPath = path.join(root, 'library.json');

  async function ensureLayout() {
    await fs.mkdir(sessionsDir, { recursive: true });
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
   * @param {{ libraryMeta?: { title?: string, projectId?: string, projectName?: string } }} [opts]
   */
  async function putSession(body, opts = {}) {
    const parsed = parseSessionFile(body);
    if (!parsed.ok) return { ok: false, error: parsed.error, status: 400 };
    const session = parsed.session;
    if (!isSafeSessionId(session.id)) {
      return { ok: false, error: 'ID de sessão inválido.', status: 400 };
    }
    await ensureLayout();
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

  return {
    root,
    ensureLayout,
    readLibrary,
    writeLibrary,
    getSession,
    putSession,
    deleteSession,
  };
}
