// @ts-check
import { mergeEvidencePhotos } from './evidencePhotoMerge.js';
/**
 * Helpers D-S5: token persistido neste aparelho (localStorage) + apply pull.
 * sessionStorage só entra como legado (uma migração).
 */

import { mergeImportedSession } from './sessionLibrary.js';
import { hydrateSession } from './session.js';
import { withWidePhotos } from './sessionPhotos.js';
import {
  SYNC_TOKEN_STORAGE_KEY,
  SYNC_DELETED_SESSIONS_KEY,
  SYNC_DELETED_MEDIA_KEY,
  SYNC_PENDING_DELETIONS_KEY,
  normalizeDeletedMedia,
  resolveSyncStore as resolveStore,
  checkDeletionKeys,
  checkSessionDeletionState,
  loadDeletedSessionIds,
  loadPendingDeletedSessionIds,
  markSessionDeleted,
  acknowledgeDeletedSession,
  unmarkSessionDeleted,
} from './syncTombstones.js';

export {
  SYNC_TOKEN_STORAGE_KEY,
  SYNC_DELETED_SESSIONS_KEY,
  SYNC_DELETED_MEDIA_KEY,
  SYNC_PENDING_DELETIONS_KEY,
  checkDeletionKeys,
  checkSessionDeletionState,
  loadDeletedSessionIds,
  loadPendingDeletedSessionIds,
  markSessionDeleted,
  acknowledgeDeletedSession,
  unmarkSessionDeleted,
};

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
  return saveSyncTokenResult(local, value);
}

/**
 * @param {Storage} local
 * @param {string} value
 */
function saveSyncTokenResult(local, value) {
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
  const prevAssets =
    previous.measurementPhotoAssets && typeof previous.measurementPhotoAssets === 'object'
      ? previous.measurementPhotoAssets
      : {};
  const currAssets =
    current.measurementPhotoAssets && typeof current.measurementPhotoAssets === 'object'
      ? current.measurementPhotoAssets
      : {};
  for (const [assetId, asset] of Object.entries(prevAssets)) {
    if (!assetId || Object.prototype.hasOwnProperty.call(currAssets, assetId)) continue;
    removed.push({
      kind: asset?.kind === 'imagine' ? 'measurementImagine' : 'measurementOriginal',
      id: assetId,
    });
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
