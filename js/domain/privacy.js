import { forgetLocalMedia } from './localMediaCodec.js';
/**
 * Preferências e limpeza de privacidade. Funções sem dependência da UI.
 */

export const AI_PHOTO_CONSENT_KEY = 'asbuildo_ai_photo_consent_v1';
/** Web Speech (Chrome) manda áudio à nuvem Google — opt-in explícito (U3). */
export const VOICE_CLOUD_CONSENT_KEY = 'asbuildo_voice_cloud_consent_v1';
/** local_key / uuid / device_id da trena Tuya BLE. Limpo com o resto. */
export const TUYA_BLE_CREDS_KEY = 'asbuildo_tuya_ble_v1';
const ASBUILDO_STORAGE_PREFIX = 'asbuildo_';
const AI_PHOTO_CONSENT_VERSION = 1;
const VOICE_CLOUD_CONSENT_VERSION = 1;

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
 * @param {Storage|null} [store]
 */
export function hasVoiceCloudConsent(store) {
  const local = resolveLocalStore(store);
  if (!local) return false;
  try {
    const raw = local.getItem(VOICE_CLOUD_CONSENT_KEY);
    if (!raw) return false;
    const value = JSON.parse(raw);
    return value?.granted === true && value?.version === VOICE_CLOUD_CONSENT_VERSION;
  } catch {
    return false;
  }
}

/**
 * @param {Storage|null} [store]
 * @param {Date} [now]
 */
export function grantVoiceCloudConsent(store, now = new Date()) {
  const local = resolveLocalStore(store);
  if (!local) return { ok: false, error: 'localStorage indisponível.' };
  try {
    local.setItem(
      VOICE_CLOUD_CONSENT_KEY,
      JSON.stringify({
        granted: true,
        version: VOICE_CLOUD_CONSENT_VERSION,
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
export function revokeVoiceCloudConsent(store) {
  const local = resolveLocalStore(store);
  try {
    local?.removeItem(VOICE_CLOUD_CONSENT_KEY);
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Não foi possível revogar o consentimento.',
    };
  }
}

/**
 * JSON colado no celular (origem Tailscale não recebe GET loopback).
 * @param {unknown} raw
 * @returns {TuyaBleCredentials | null}
 */
export function parseTuyaBleCredentialsPaste(raw) {
  if (typeof raw === 'string') {
    try {
      return normalizeTuyaBleCredentials(JSON.parse(raw));
    } catch {
      return null;
    }
  }
  return normalizeTuyaBleCredentials(raw);
}

/**
 * @typedef {{ uuid: string, localKey: string, deviceId: string, address?: string, category?: string, productId?: string }} TuyaBleCredentials
 */

/**
 * @param {unknown} raw
 * @returns {TuyaBleCredentials | null}
 */
export function normalizeTuyaBleCredentials(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const row = /** @type {Record<string, unknown>} */ (raw);
  const uuid = String(row.uuid || '').trim();
  const localKey = String(row.localKey || row.local_key || '').trim();
  const deviceId = String(row.deviceId || row.device_id || '').trim();
  if (!uuid || localKey.length < 6 || !deviceId) return null;
  const address = String(row.address || '').trim();
  const category = String(row.category || '').trim();
  const productId = String(row.productId || row.product_id || '').trim();
  return {
    uuid,
    localKey,
    deviceId,
    ...(address ? { address } : {}),
    ...(category ? { category } : {}),
    ...(productId ? { productId } : {}),
  };
}

/**
 * @param {Storage|null} [store]
 * @returns {TuyaBleCredentials | null}
 */
export function loadTuyaBleCredentials(store) {
  const local = resolveLocalStore(store);
  if (!local) return null;
  try {
    const raw = local.getItem(TUYA_BLE_CREDS_KEY);
    if (!raw) return null;
    return normalizeTuyaBleCredentials(JSON.parse(raw));
  } catch {
    return null;
  }
}

/**
 * @param {TuyaBleCredentials} creds
 * @param {Storage|null} [store]
 */
export function saveTuyaBleCredentials(creds, store) {
  const local = resolveLocalStore(store);
  const normalized = normalizeTuyaBleCredentials(creds);
  if (!local || !normalized) return { ok: false, error: 'Credenciais Tuya BLE incompletas.' };
  try {
    local.setItem(TUYA_BLE_CREDS_KEY, JSON.stringify(normalized));
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error ? error.message : 'Não foi possível guardar as chaves da trena.',
    };
  }
}

/**
 * Remove somente chaves pertencentes ao Asbuildo.
 * @param {Storage|null|undefined} store
 */
function clearAsbuildoStorageKeys(store) {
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
  if (globalThis.indexedDB)
    await new Promise((resolve, reject) => {
      const request = globalThis.indexedDB.deleteDatabase('asbuildo_measurement_media_v1');
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
      request.onblocked = () =>
        reject(new Error('Feche as outras abas para apagar o banco de fotos.'));
    });
  forgetLocalMedia();
  return { localKeysRemoved, sessionKeysRemoved, cachesRemoved };
}
