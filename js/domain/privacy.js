// @ts-check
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
  const result = { removed: 0, errors: /** @type {string[]} */ ([]) };
  if (!store) return result;
  /** @type {string[]} */
  const keys = [];
  try {
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (key?.startsWith(ASBUILDO_STORAGE_PREFIX)) keys.push(key);
    }
    for (const key of keys) {
      try {
        store.removeItem(key);
        if (store.getItem(key) !== null) result.errors.push(key);
        else result.removed += 1;
      } catch {
        result.errors.push(key);
      }
    }
    // Verify again: another tab can write while cleanup is underway.
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (key?.startsWith(ASBUILDO_STORAGE_PREFIX) && !result.errors.includes(key))
        result.errors.push(key);
    }
  } catch {
    result.errors.push('storage-unavailable');
  }
  return result;
}

/**
 * Remove dados locais e caches cujo nome pertence ao Asbuildo.
 * @param {{
 *   local?: Storage|null,
 *   session?: Storage|null,
 *   cacheStorage?: { keys: () => Promise<string[]>, delete: (key: string) => Promise<boolean> }|null,
 *   serviceWorker?: Pick<ServiceWorkerContainer, 'getRegistration'>|null,
 *   nativeWipe?: (() => Promise<{ ok?: boolean } | void>) | null,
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
  const serviceWorker =
    stores.serviceWorker !== undefined
      ? stores.serviceWorker
      : (globalThis.navigator?.serviceWorker ?? null);
  const localResult = clearAsbuildoStorageKeys(local);
  const sessionResult = clearAsbuildoStorageKeys(session);
  const localKeysRemoved = localResult.removed;
  const sessionKeysRemoved = sessionResult.removed;
  const errors = [
    ...localResult.errors.map((key) => `localStorage:${key}`),
    ...sessionResult.errors.map((key) => `sessionStorage:${key}`),
  ];
  let cachesRemoved = 0;
  let serviceWorkerCleared = true;
  if (cacheStorage && serviceWorker) {
    try {
      const registration = await serviceWorker.getRegistration();
      const worker = registration?.active ?? registration?.waiting ?? registration?.installing;
      // Reset only this app's registration. An unrelated worker on the same
      // origin must survive cleanup of the Asbuildo data.
      if (registration && worker?.scriptURL === new URL('./sw.js', registration.scope).href) {
        await registration.unregister();
        const remaining = await serviceWorker.getRegistration();
        const remainingWorker = remaining?.active ?? remaining?.waiting ?? remaining?.installing;
        if (
          remainingWorker?.scriptURL === worker.scriptURL &&
          remaining?.scope === registration.scope
        )
          throw new Error('service-worker-still-registered');
      }
    } catch {
      serviceWorkerCleared = false;
      errors.push('serviceWorker:registration-not-cleared');
    }
  }
  // An immutable offline build must not lose its cache while its registration
  // remains authoritative. Report partial cleanup and allow an explicit retry.
  if (cacheStorage && serviceWorkerCleared) {
    try {
      const names = await cacheStorage.keys();
      for (const name of names) {
        if (!String(name).toLowerCase().startsWith('asbuildo')) continue;
        try {
          if (await cacheStorage.delete(name)) cachesRemoved += 1;
        } catch {
          errors.push(`cache:${name}`);
        }
      }
      const remaining = await cacheStorage.keys();
      for (const name of remaining) {
        if (String(name).toLowerCase().startsWith('asbuildo') && !errors.includes(`cache:${name}`))
          errors.push(`cache:${name}`);
      }
    } catch {
      errors.push('cache:list-unavailable');
    }
  }
  let indexedDbCleared = !globalThis.indexedDB;
  if (globalThis.indexedDB) {
    try {
      await new Promise((resolve, reject) => {
        const request = globalThis.indexedDB.deleteDatabase('asbuildo_measurement_media_v1');
        request.onsuccess = () => resolve(undefined);
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error('indexedDB-blocked'));
      });
      indexedDbCleared = true;
    } catch {
      errors.push('indexedDB:measurement-media-not-cleared');
    }
  }
  forgetLocalMedia();

  const resolvedNativeWipe =
    stores.nativeWipe !== undefined
      ? stores.nativeWipe
      : typeof globalThis.window !== 'undefined'
        ? /** @type {any} */ (globalThis.window).__ASBUILDO_TAURI_WIPE_ALL__ ||
          /** @type {any} */ (
            /** @type {any} */ (globalThis.window).__TAURI__?.core?.invoke
              ? () =>
                  /** @type {any} */ (globalThis.window).__TAURI__.core.invoke(
                    'asbuildo_privacy_wipe_all'
                  )
              : null
          )
        : null;

  let nativeCleared = true;
  if (typeof resolvedNativeWipe === 'function') {
    try {
      const wipeRes = await resolvedNativeWipe();
      if (wipeRes && typeof wipeRes === 'object' && wipeRes.ok === false) {
        nativeCleared = false;
        errors.push('nativeStore:wipe-failed');
      }
    } catch {
      nativeCleared = false;
      errors.push('nativeStore:wipe-failed');
    }
  }

  const complete = errors.length === 0 && indexedDbCleared && nativeCleared;
  return {
    ok: complete,
    complete,
    errors,
    localKeysRemoved,
    sessionKeysRemoved,
    cachesRemoved,
    indexedDbCleared,
    nativeCleared,
    serviceWorkerCleared,
    localStorageCleared: localResult.errors.length === 0,
    sessionStorageCleared: sessionResult.errors.length === 0,
  };
}
