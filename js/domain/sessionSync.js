// @ts-check
/**
 * Helpers D-S5: token persistido neste aparelho (localStorage) + apply pull.
 * sessionStorage só entra como legado (uma migração).
 */

import { mergeImportedSession } from './sessionLibrary.js';

export const SYNC_TOKEN_STORAGE_KEY = 'asbuildo_sync_token_v1';
/** Cômodos apagados neste aparelho — o pull do Atlas não pode ressuscitá-los. */
export const SYNC_DELETED_SESSIONS_KEY = 'asbuildo_sync_deleted_v1';
const MAX_DELETED_SESSION_IDS = 200;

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
    return String(store.getItem(SYNC_TOKEN_STORAGE_KEY) || '').trim();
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
  saveSyncToken(legacy, primary);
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
    return parsed.filter((id) => typeof id === 'string' && id).slice(0, MAX_DELETED_SESSION_IDS);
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
  const unique = [...new Set(ids.filter((id) => typeof id === 'string' && id))].slice(
    0,
    MAX_DELETED_SESSION_IDS
  );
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
  const next = [sid, ...loadDeletedSessionIds(store).filter((x) => x !== sid)];
  return writeDeletedSessionIds(next, store);
}

/**
 * @param {string} id
 * @param {Storage|null|undefined} [store]
 */
export function unmarkSessionDeleted(id, store) {
  const sid = String(id || '').trim();
  if (!sid) return { ok: false };
  return writeDeletedSessionIds(
    loadDeletedSessionIds(store).filter((x) => x !== sid),
    store
  );
}

/**
 * @param {import('./session.js').Session} localSession
 * @param {import('./session.js').Session} remoteSession
 * @param {'new'|'merge'} mode
 */
export function applyPulledSession(localSession, remoteSession, mode) {
  if (mode === 'merge') return mergeImportedSession(localSession, remoteSession);
  return { session: remoteSession, merge: null };
}
