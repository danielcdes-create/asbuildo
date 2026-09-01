// @ts-check
/**
 * Helpers D-S5: token no sessionStorage + apply pull (novo vs merge).
 */

import { mergeImportedSession } from './sessionLibrary.js';

export const SYNC_TOKEN_STORAGE_KEY = 'asbuildo_sync_token_v1';

/**
 * @param {Storage|null|undefined} store
 */
function resolveStore(store) {
  if (store !== undefined) return store;
  return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
}

/**
 * @param {Storage|null|undefined} [store]
 * @returns {string}
 */
export function loadSyncToken(store) {
  const local = resolveStore(store);
  if (!local) return '';
  try {
    return String(local.getItem(SYNC_TOKEN_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

/**
 * @param {string} token
 * @param {Storage|null|undefined} [store]
 */
export function saveSyncToken(token, store) {
  const local = resolveStore(store);
  if (!local) return { ok: false, error: 'sessionStorage indisponível.' };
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
 * @param {import('./session.js').Session} localSession
 * @param {import('./session.js').Session} remoteSession
 * @param {'new'|'merge'} mode
 */
export function applyPulledSession(localSession, remoteSession, mode) {
  if (mode === 'merge') return mergeImportedSession(localSession, remoteSession);
  return { session: remoteSession, merge: null };
}
