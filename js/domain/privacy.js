/**
 * Preferências e limpeza de privacidade. Funções sem dependência da UI.
 */

export const AI_PHOTO_CONSENT_KEY = 'asbuildo_ai_photo_consent_v1';
export const ASBUILDO_STORAGE_PREFIX = 'asbuildo_';
export const AI_PHOTO_CONSENT_VERSION = 1;

/**
 * @param {Storage|null|undefined} store
 */
function resolveLocalStore(store) {
  if (store !== undefined) return store;
  return typeof localStorage !== 'undefined' ? localStorage : null;
}

/**
 * @param {Storage|null} [store]
 */
export function hasAiPhotoConsent(store) {
  const local = resolveLocalStore(store);
  if (!local) return false;
  try {
    const raw = local.getItem(AI_PHOTO_CONSENT_KEY);
    if (!raw) return false;
    const value = JSON.parse(raw);
    return value?.granted === true && value?.version === AI_PHOTO_CONSENT_VERSION;
  } catch {
    return false;
  }
}

/**
 * @param {Storage|null} [store]
 * @param {Date} [now]
 */
export function grantAiPhotoConsent(store, now = new Date()) {
  const local = resolveLocalStore(store);
  if (!local) return { ok: false, error: 'localStorage indisponível.' };
  try {
    local.setItem(
      AI_PHOTO_CONSENT_KEY,
      JSON.stringify({
        granted: true,
        version: AI_PHOTO_CONSENT_VERSION,
        grantedAt: now.toISOString(),
      })
    );
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Não foi possível salvar o consentimento.',
    };
  }
}

/**
 * @param {Storage|null} [store]
 */
export function revokeAiPhotoConsent(store) {
  const local = resolveLocalStore(store);
  try {
    local?.removeItem(AI_PHOTO_CONSENT_KEY);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Não foi possível revogar o consentimento.',
    };
  }
}

/**
 * Remove somente chaves pertencentes ao Asbuildo.
 * @param {Storage|null|undefined} store
 */
export function clearAsbuildoStorageKeys(store) {
  if (!store) return 0;
  /** @type {string[]} */
  const keys = [];
  try {
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (key?.startsWith(ASBUILDO_STORAGE_PREFIX)) keys.push(key);
    }
    for (const key of keys) store.removeItem(key);
    return keys.length;
  } catch {
    return 0;
  }
}

/**
 * Remove dados locais e caches cujo nome pertence ao Asbuildo.
 * @param {{
 *   local?: Storage|null,
 *   session?: Storage|null,
 *   cacheStorage?: { keys: () => Promise<string[]>, delete: (key: string) => Promise<boolean> }|null,
 * }} [stores]
 */
export async function clearAllAsbuildoData(stores = {}) {
  const local =
    stores.local !== undefined
      ? stores.local
      : typeof localStorage !== 'undefined'
        ? localStorage
        : null;
  const session =
    stores.session !== undefined
      ? stores.session
      : typeof sessionStorage !== 'undefined'
        ? sessionStorage
        : null;
  const cacheStorage =
    stores.cacheStorage !== undefined
      ? stores.cacheStorage
      : typeof globalThis !== 'undefined' && globalThis.caches
        ? globalThis.caches
        : null;
  const localKeysRemoved = clearAsbuildoStorageKeys(local);
  const sessionKeysRemoved = clearAsbuildoStorageKeys(session);
  let cachesRemoved = 0;
  if (cacheStorage) {
    try {
      const names = await cacheStorage.keys();
      for (const name of names) {
        if (!String(name).toLowerCase().startsWith('asbuildo')) continue;
        if (await cacheStorage.delete(name)) cachesRemoved += 1;
      }
    } catch {
      // Storage/Caches pode ser bloqueado em modo privado; chaves já removidas
      // não devem ser restauradas por causa desta falha.
    }
  }
  return { localKeysRemoved, sessionKeysRemoved, cachesRemoved };
}
