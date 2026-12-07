// @ts-check
/**
 * Tombstones locais de sessões e mídias excluídas (D-S5 / MongoDB DDL v7).
 * Módulo folha compartilhado por `sessionFile.js`, `sessionLibrary.js` e `sessionSync.js`
 * para manter `js/domain/` estritamente acíclico.
 */

import { resolveCanonicalMeasureId } from './measureIds.js';

export const SYNC_TOKEN_STORAGE_KEY = 'asbuildo_sync_token_v1';
/** Cômodos apagados neste aparelho — o pull do Atlas não pode ressuscitá-los. */
export const SYNC_DELETED_SESSIONS_KEY = 'asbuildo_sync_deleted_v1';
export const SYNC_DELETED_MEDIA_KEY = 'asbuildo_sync_deleted_media_v1';
export const SYNC_PENDING_DELETIONS_KEY = 'asbuildo_sync_pending_deletions_v1';

/**
 * @typedef {{
 *   kind: 'wide'|'clarified'|'attachment'|'legacyWide'|'measurementOriginal'|'measurementImagine',
 *   id: string,
 *   stepId?: string
 * }} DeletedMedia
 */

const VALID_DELETED_MEDIA_KINDS = new Set([
  'wide',
  'clarified',
  'attachment',
  'legacyWide',
  'measurementOriginal',
  'measurementImagine',
]);

/**
 * Normaliza tombstones de mídia excluída (incluindo ativos separados `measurementOriginal`/`measurementImagine`).
 * @param {unknown} value
 * @returns {DeletedMedia[]}
 */
export function normalizeDeletedMedia(value) {
  if (!Array.isArray(value)) return [];
  const unique = new Map();
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    if (!VALID_DELETED_MEDIA_KINDS.has(item.kind)) continue;
    if (typeof item.id !== 'string' || !item.id.trim() || item.id.length > 500) continue;
    /** @type {DeletedMedia} */
    const entry = { kind: item.kind, id: item.id };
    if (item.kind === 'attachment') {
      if (typeof item.stepId !== 'string' || !item.stepId.trim() || item.stepId.length > 500)
        continue;
      const canonicalStepId = resolveCanonicalMeasureId(item.stepId);
      if (typeof canonicalStepId !== 'string') continue;
      entry.stepId = canonicalStepId;
    }
    if (item.kind === 'legacyWide' && item.id !== 'wide_legacy') continue;
    unique.set(JSON.stringify(entry), entry);
  }
  return [...unique.values()];
}

/**
 * @returns {Storage|null}
 */
export function defaultPersistentSyncStore() {
  if (typeof globalThis.localStorage !== 'undefined') return globalThis.localStorage;
  if (typeof globalThis.sessionStorage !== 'undefined') return globalThis.sessionStorage;
  return null;
}

/**
 * @param {Storage|null|undefined} store
 * @returns {Storage|null}
 */
export function resolveSyncStore(store) {
  if (store !== undefined) return store;
  return defaultPersistentSyncStore();
}

/**
 * A missing key is an empty/legacy state; unreadable evidence is never empty.
 * @param {Storage|null|undefined} store
 * @param {string} deletedKey
 * @param {string} pendingKey
 */
export function checkDeletionKeys(store, deletedKey, pendingKey) {
  const local = resolveSyncStore(store);
  if (!local)
    return {
      ok: true,
      deleted: /** @type {string[]} */ ([]),
      pending: /** @type {string[]} */ ([]),
    };
  const activeStore = local;
  try {
    /** @param {string} key */
    function read(key) {
      const raw = activeStore.getItem(key);
      if (raw === null) return null;
      const ids = JSON.parse(raw);
      if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string' || !id))
        throw new Error('Formato de intenções inválido.');
      return [...new Set(ids)];
    }
    const deleted = read(deletedKey) || [];
    return { ok: true, deleted, pending: read(pendingKey) || deleted };
  } catch {
    return {
      ok: false,
      deleted: [],
      pending: [],
      error:
        'O registro de exclusões está ilegível. Preserve o armazenamento e recupere as intenções antes de gravar/sincronizar.',
    };
  }
}

/**
 * @param {Storage|null|undefined} [store]
 */
export function checkSessionDeletionState(store) {
  const state = checkDeletionKeys(store, SYNC_DELETED_SESSIONS_KEY, SYNC_PENDING_DELETIONS_KEY);
  if (!state.ok) return state;
  try {
    const raw = resolveSyncStore(store)?.getItem(SYNC_DELETED_MEDIA_KEY);
    if (raw == null) return state;
    const media = JSON.parse(raw);
    if (
      !media ||
      typeof media !== 'object' ||
      Array.isArray(media) ||
      Object.values(media).some(
        (rows) =>
          !Array.isArray(rows) || rows.some((item) => normalizeDeletedMedia([item]).length !== 1)
      )
    )
      throw new Error('Fila de mídia inválida.');
    return state;
  } catch {
    return {
      ...state,
      ok: false,
      error:
        'O registro de exclusões de mídia está ilegível. Preserve-o antes de gravar/sincronizar.',
    };
  }
}

/**
 * @param {Storage|null|undefined} [store]
 * @returns {string[]}
 */
export function loadDeletedSessionIds(store) {
  const local = resolveSyncStore(store);
  if (!local) return [];
  try {
    const raw = local.getItem(SYNC_DELETED_SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((id) => typeof id === 'string' && id))];
  } catch {
    return [];
  }
}

/**
 * @param {string[]} ids
 * @param {Storage|null|undefined} [store]
 */
function writeDeletedSessionIds(ids, store) {
  const local = resolveSyncStore(store);
  if (!local) return { ok: false };
  const unique = [...new Set(ids.filter((id) => typeof id === 'string' && id))];
  try {
    if (unique.length) local.setItem(SYNC_DELETED_SESSIONS_KEY, JSON.stringify(unique));
    else local.removeItem(SYNC_DELETED_SESSIONS_KEY);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

/** Pending commands are not a bounded history. Existing tombstones migrate once.
 * @param {Storage|null|undefined} [store]
 */
export function loadPendingDeletedSessionIds(store) {
  const local = resolveSyncStore(store);
  if (!local) return [];
  try {
    const raw = local.getItem(SYNC_PENDING_DELETIONS_KEY);
    if (raw === null) return loadDeletedSessionIds(local);
    const ids = JSON.parse(raw);
    return Array.isArray(ids) ? [...new Set(ids.filter((id) => typeof id === 'string' && id))] : [];
  } catch {
    return [];
  }
}

/**
 * @param {string} id
 * @param {Storage|null|undefined} [store]
 */
export function markSessionDeleted(id, store) {
  const sid = String(id || '').trim();
  if (!sid) return { ok: false };
  const state = checkSessionDeletionState(store);
  if (!state.ok) return state;
  const next = [sid, ...loadDeletedSessionIds(store).filter((x) => x !== sid)];
  const local = resolveSyncStore(store);
  if (!local) return { ok: false };
  const before = local.getItem(SYNC_DELETED_SESSIONS_KEY);
  const saved = writeDeletedSessionIds(next, local);
  if (!saved.ok) return saved;
  try {
    local.setItem(
      SYNC_PENDING_DELETIONS_KEY,
      JSON.stringify([...new Set([sid, ...loadPendingDeletedSessionIds(local)])])
    );
    return { ok: true };
  } catch {
    try {
      if (before === null) local.removeItem(SYNC_DELETED_SESSIONS_KEY);
      else local.setItem(SYNC_DELETED_SESSIONS_KEY, before);
    } catch {
      /* Keep the deletion intention recoverable when rollback is unavailable. */
    }
    return { ok: false };
  }
}

/**
 * @param {string} id
 * @param {Storage|null|undefined} [store]
 */
export function acknowledgeDeletedSession(id, store) {
  const local = resolveSyncStore(store);
  if (!local) return { ok: false };
  const state = checkSessionDeletionState(local);
  if (!state.ok) return state;
  try {
    local.setItem(
      SYNC_PENDING_DELETIONS_KEY,
      JSON.stringify(loadPendingDeletedSessionIds(local).filter((sid) => sid !== id))
    );
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

/**
 * @param {string} id
 * @param {Storage|null|undefined} [store]
 */
export function unmarkSessionDeleted(id, store) {
  const sid = String(id || '').trim();
  if (!sid) return { ok: false };
  const acknowledged = acknowledgeDeletedSession(sid, store);
  if (!acknowledged.ok) return acknowledged;
  return writeDeletedSessionIds(
    loadDeletedSessionIds(store).filter((x) => x !== sid),
    store
  );
}
