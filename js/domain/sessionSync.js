// @ts-check
import { mergeEvidencePhotos } from './evidencePhotoMerge.js';
/**
 * Helpers D-S5: token persistido neste aparelho (localStorage) + apply pull.
 * sessionStorage só entra como legado (uma migração).
 */

import { mergeImportedSession } from './sessionLibrary.js';
import { normalizeDeletedMedia } from './sessionFile.js';
import { hydrateSession } from './session.js';
import { withWidePhotos } from './sessionPhotos.js';

export const SYNC_TOKEN_STORAGE_KEY = 'asbuildo_sync_token_v1';
/** Cômodos apagados neste aparelho — o pull do Atlas não pode ressuscitá-los. */
export const SYNC_DELETED_SESSIONS_KEY = 'asbuildo_sync_deleted_v1';
export const SYNC_DELETED_MEDIA_KEY = 'asbuildo_sync_deleted_media_v1';
export const SYNC_PENDING_DELETIONS_KEY = 'asbuildo_sync_pending_deletions_v1';

/**
 * A missing key is an empty/legacy state; unreadable evidence is never empty.
 * @param {Storage|null|undefined} store
 * @param {string} deletedKey
 * @param {string} pendingKey
 */
export function checkDeletionKeys(store, deletedKey, pendingKey) {
  const local = resolveStore(store);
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

export function checkSessionDeletionState(store) {
  const state = checkDeletionKeys(store, SYNC_DELETED_SESSIONS_KEY, SYNC_PENDING_DELETIONS_KEY);
  if (!state.ok) return state;
  try {
    const raw = resolveStore(store)?.getItem(SYNC_DELETED_MEDIA_KEY);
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
 * @returns {Storage|null}
 */
function defaultPersistentStore() {
  if (typeof localStorage !== 'undefined') return localStorage;
  if (typeof sessionStorage !== 'undefined') return sessionStorage;
  return null;
}

/**
 * @param {Storage|null|undefined} store
 * @returns {Storage|null}
 */
function resolveStore(store) {
  if (store !== undefined) return store;
  return defaultPersistentStore();
}

/**
 * @param {Storage|null} store
 * @returns {string}
 */
function readKey(store) {
  if (!store) return '';
  try {
    const token = String(store.getItem(SYNC_TOKEN_STORAGE_KEY) || '').trim();
    return token.length >= 16 ? token : '';
  } catch {
    return '';
  }
}

/**
 * @param {Storage|null|undefined} [store]
 * @returns {string}
 */
export function loadSyncToken(store) {
  const primary = resolveStore(store);
  const fromPrimary = readKey(primary);
  if (fromPrimary) return fromPrimary;
  // Ritual de oficina: token colado uma vez no WebAPK. Migra o valor
  // antigo de sessionStorage (some ao fechar a aba) para localStorage.
  if (store !== undefined) return '';
  if (typeof sessionStorage === 'undefined' || primary === sessionStorage) return '';
  const legacy = readKey(sessionStorage);
  if (!legacy) return '';
  if (!saveSyncToken(legacy, primary).ok) return legacy;
  try {
    sessionStorage.removeItem(SYNC_TOKEN_STORAGE_KEY);
  } catch {
    /* ignore */
  }
  return legacy;
}

/**
 * @param {string} token
 * @param {Storage|null|undefined} [store]
 */
export function saveSyncToken(token, store) {
  const local = resolveStore(store);
  if (!local) return { ok: false, error: 'Armazenamento indisponível.' };
  const value = String(token || '').trim();
  if (value && value.length < 16)
    return {
      ok: false,
      error: 'Token de sync inválido: use pelo menos 16 caracteres, igual ao configurado no PC.',
    };
  try {
    if (value) local.setItem(SYNC_TOKEN_STORAGE_KEY, value);
    else local.removeItem(SYNC_TOKEN_STORAGE_KEY);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Não foi possível gravar o token.',
    };
  }
}

/**
 * @param {Storage|null|undefined} [store]
 * @returns {string[]}
 */
export function loadDeletedSessionIds(store) {
  const local = resolveStore(store);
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
  const local = resolveStore(store);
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
  const local = resolveStore(store);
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

/** Pending commands are not a bounded history. Existing tombstones migrate once. */
export function loadPendingDeletedSessionIds(store) {
  const local = resolveStore(store);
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

export function acknowledgeDeletedSession(id, store) {
  const local = resolveStore(store);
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

/** Diferença antes da gravação local: fallback de cota posterior não é exclusão.
 * @param {Record<string, any>|null|undefined} previous
 * @param {Record<string, any>|null|undefined} current
 */
export function deletedMediaBetween(previous, current) {
  if (!previous || !current || previous.id !== current.id) return [];
  const removed = [];
  for (const [field, kind] of [
    ['widePhotos', 'wide'],
    ['clarifiedPhotos', 'clarified'],
  ]) {
    const ids = new Set((Array.isArray(current[field]) ? current[field] : []).map((p) => p?.id));
    for (const p of Array.isArray(previous[field]) ? previous[field] : []) {
      if (p?.id && !ids.has(p.id)) removed.push({ kind, id: p.id });
    }
  }
  if (previous.widePhotoDataUrl && !current.widePhotoDataUrl)
    removed.push({ kind: 'legacyWide', id: 'wide_legacy' });
  for (const [stepId, entry] of Object.entries(previous.measures || {})) {
    const currentAttachments = current.measures?.[stepId]?.attachments;
    const ids = new Set(
      (Array.isArray(currentAttachments) ? currentAttachments : []).map((a) => a?.id)
    );
    for (const a of Array.isArray(entry?.attachments) ? entry.attachments : []) {
      if (a?.id && !ids.has(a.id)) removed.push({ kind: 'attachment', id: a.id, stepId });
    }
  }
  return normalizeDeletedMedia(removed);
}

/** @param {Storage|null|undefined} store */
function readDeletedMedia(store) {
  try {
    const raw = JSON.parse(resolveStore(store)?.getItem(SYNC_DELETED_MEDIA_KEY) || '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw)
      ? Object.assign(Object.create(null), raw)
      : Object.create(null);
  } catch {
    return Object.create(null);
  }
}

/** @param {string} id @param {Storage|null|undefined} [store] */
export function loadDeletedMedia(id, store) {
  return normalizeDeletedMedia(readDeletedMedia(store)[id]);
}

/** @param {string} id @param {unknown} removed @param {Storage|null|undefined} [store] */
export function queueDeletedMedia(id, removed, store) {
  const state = checkSessionDeletionState(store);
  if (!state.ok) return state;
  const current = readDeletedMedia(store);
  current[id] = normalizeDeletedMedia([
    ...loadDeletedMedia(id, store),
    ...normalizeDeletedMedia(removed),
  ]);
  try {
    const local = resolveStore(store);
    if (!local) return { ok: false };
    local.setItem(SYNC_DELETED_MEDIA_KEY, JSON.stringify(current));
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

/** Remove somente as exclusões confirmadas; preserva novas exclusões durante o PUT.
 * @param {string} id @param {unknown} acknowledged @param {Storage|null|undefined} [store]
 */
export function acknowledgeDeletedMedia(id, acknowledged, store) {
  if (!checkSessionDeletionState(store).ok) return;
  const current = readDeletedMedia(store);
  const keys = new Set(normalizeDeletedMedia(acknowledged).map((item) => JSON.stringify(item)));
  current[id] = loadDeletedMedia(id, store).filter((item) => !keys.has(JSON.stringify(item)));
  if (!current[id].length) delete current[id];
  try {
    const local = resolveStore(store);
    if (Object.keys(current).length)
      local?.setItem(SYNC_DELETED_MEDIA_KEY, JSON.stringify(current));
    else local?.removeItem(SYNC_DELETED_MEDIA_KEY);
  } catch {
    /* Reenviar uma exclusão é idempotente. */
  }
}

/**
 * @param {import('./session.js').Session} localSession
 * @param {import('./session.js').Session} remoteSession
 * @param {'new'|'merge'} mode
 */
export function applyPulledSession(localSession, remoteSession, mode) {
  if (mode === 'merge') {
    const merged = mergeImportedSession(localSession, remoteSession);
    const evidence = mergeEvidencePhotos(null, localSession, remoteSession);
    const withEvidence = {
      ...merged.session,
      ...evidence,
    };
    merged.session = withWidePhotos(withEvidence, evidence.widePhotos);
    return merged;
  }
  return { session: hydrateSession(remoteSession), merge: null };
}
