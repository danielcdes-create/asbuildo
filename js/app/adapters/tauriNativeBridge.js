// @ts-check
/**
 * Ponte nativa Tauri v2 (Windows .exe + Android .apk) apoiada em `asbuildo-core` (Rust).
 * Zero dependência de Chrome, abas, barra de endereço ou Web Bluetooth.
 */

import { APP_VERSION } from '../../domain/appVersion.js';
import { loadTuyaBleCredentials, normalizeTuyaBleCredentials } from '../../domain/privacy.js';

/**
 * @returns {any | null}
 */
function getTauriGlobal() {
  if (typeof window === 'undefined') return null;
  const w = /** @type {any} */ (window);
  return w.__TAURI__?.core?.invoke ? w.__TAURI__ : null;
}

/**
 * @returns {any | null}
 */
function getAndroidBridge() {
  if (typeof window === 'undefined') return null;
  const w = /** @type {any} */ (window);
  return w.__ASBUILDO_ANDROID__ || null;
}

export function isTauriNativeRuntime() {
  return Boolean(getTauriGlobal());
}

export function isAndroidNativeApk() {
  return Boolean(getTauriGlobal() && getAndroidBridge());
}

/** @type {Set<(kind: string, payload: any) => void>} */
const androidEventListeners = new Set();
let androidGlobalBridgeInstalled = false;

function ensureAndroidGlobalEventRouter() {
  if (androidGlobalBridgeInstalled || typeof window === 'undefined') return;
  androidGlobalBridgeInstalled = true;
  /** @type {any} */ (window).__ASBUILDO_ON_ANDROID_EVENT__ = (kind, payload) => {
    if (kind === 'safe-insets' && payload) {
      applyAndroidSafeInsets(payload);
    }
    for (const fn of androidEventListeners) {
      try {
        fn(kind, payload);
      } catch {
        /* listeners independentes */
      }
    }
  };
}

/**
 * Converte insets físicos da janela Android (cutout da câmera + barras visíveis)
 * para pixels CSS e injeta em `:root` (`--native-safe-*`).
 * @param {{ topPx?: number, bottomPx?: number, leftPx?: number, rightPx?: number, density?: number }} insets
 */
export function applyAndroidSafeInsets(insets) {
  if (!insets || typeof document === 'undefined' || !document.documentElement) return null;
  const dpr =
    (typeof window !== 'undefined' && Number(window.devicePixelRatio) > 0
      ? Number(window.devicePixelRatio)
      : Number(insets.density)) || 1;
  const top = Math.max(0, Math.ceil((Number(insets.topPx) || 0) / dpr));
  const bottom = Math.max(0, Math.ceil((Number(insets.bottomPx) || 0) / dpr));
  const left = Math.max(0, Math.ceil((Number(insets.leftPx) || 0) / dpr));
  const right = Math.max(0, Math.ceil((Number(insets.rightPx) || 0) / dpr));
  const style = document.documentElement.style;
  style.setProperty('--native-safe-top', `${top}px`);
  style.setProperty('--native-safe-bottom', `${bottom}px`);
  style.setProperty('--native-safe-left', `${left}px`);
  style.setProperty('--native-safe-right', `${right}px`);
  return { top, bottom, left, right };
}

/**
 * Sincroniza imediatamente o modo tela cheia imersiva e os insets de recorte (ex.: S23 Ultra) no Android.
 * @param {{ enforceFullscreen?: boolean }} [opts]
 */
export function syncAndroidSafeInsets(opts = {}) {
  const android = getAndroidBridge();
  if (!android) return null;
  try {
    if (opts.enforceFullscreen !== false && typeof android.enforceFullscreen === 'function') {
      android.enforceFullscreen();
    }
    if (typeof android.getSafeInsetsJson === 'function') {
      const raw = android.getSafeInsetsJson();
      if (raw) {
        return applyAndroidSafeInsets(JSON.parse(raw));
      }
    }
  } catch {
    /* best-effort */
  }
  return null;
}

/**
 * Alterna tela cheia nativa no Windows (.exe) ou reforça tela cheia imersiva no Android (.apk).
 * @param {boolean} [force]
 * @returns {Promise<boolean>}
 */
export async function tauriToggleFullscreen(force) {
  const android = getAndroidBridge();
  if (android && typeof android.enforceFullscreen === 'function') {
    syncAndroidSafeInsets();
    return true;
  }
  if (isTauriNativeRuntime()) {
    return Boolean(
      await tauriInvoke('asbuildo_toggle_fullscreen', {
        force: typeof force === 'boolean' ? force : null,
      })
    );
  }
  if (typeof document !== 'undefined' && document.fullscreenEnabled) {
    if (document.fullscreenElement && force !== true) {
      await document.exitFullscreen().catch(() => {});
      return false;
    }
    if (!document.fullscreenElement && force !== false) {
      await document.documentElement.requestFullscreen().catch(() => {});
      return Boolean(document.fullscreenElement);
    }
  }
  return false;
}

/**
 * Sincroniza o tema escolhido (`system` | `light` | `dark` + `sunMode`) com a camada nativa
 * (Android SharedPreferences + fundo do WebView/Activity; Windows Tauri background/theme),
 * eliminando flash inicial escuro/claro na reabertura do app.
 * @param {'system'|'light'|'dark'} themeMode
 * @param {boolean} sunMode
 */
export function syncNativeThemePreference(themeMode, sunMode) {
  try {
    const android = getAndroidBridge();
    if (android && typeof android.setThemePreference === 'function') {
      android.setThemePreference(themeMode, Boolean(sunMode));
    }
  } catch {
    /* best-effort no Android */
  }
  if (isTauriNativeRuntime() && !isAndroidNativeApk()) {
    void tauriInvoke('asbuildo_set_window_theme', {
      mode: themeMode,
      sunMode: Boolean(sunMode),
    }).catch(() => {});
  }
}

/**
 * @param {string} cmd
 * @param {Record<string, any>} [args]
 * @returns {Promise<any>}
 */
export async function tauriInvoke(cmd, args = {}) {
  const tauri = getTauriGlobal();
  if (!tauri) throw new Error('Runtime Tauri nativo indisponível.');
  return tauri.core.invoke(cmd, args);
}

/**
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function uint8ToBase64(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

/**
 * @param {string} b64
 * @returns {Uint8Array}
 */
export function base64ToUint8(b64) {
  const bin = atob(b64 || '');
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

/**
 * @param {Blob} blob
 * @returns {Promise<string>}
 */
export async function blobToRawBase64(blob) {
  const buf = await blob.arrayBuffer();
  return uint8ToBase64(new Uint8Array(buf));
}

let storageBootstrapped = false;
/** @type {Promise<any>} */
let storageWriteChain = Promise.resolve();
/** @type {string | null} */
let nativeKvRecoverableError = null;
let nativeWipeEpoch = 0;
let nativeHasSyncToken = false;

export function getNativeWipeEpoch() {
  return nativeWipeEpoch;
}

export function hasNativeSyncToken() {
  return isTauriNativeRuntime() && nativeHasSyncToken;
}

/**
 * Enfileira mutações de `NativeLocalStore` estritamente em ordem FIFO.
 * @template T
 * @param {() => Promise<T>} task
 * @returns {Promise<T>}
 */
function enqueueStorageMutation(task) {
  const run = storageWriteChain.then(task, task);
  storageWriteChain = run.then(
    () => {},
    () => {}
  );
  return run;
}

/**
 * Enfileira uma escrita nativa abortando automaticamente se um wipe começou desde o agendamento.
 * @template T
 * @param {() => Promise<T>} task
 * @param {number} [expectedEpoch]
 * @returns {Promise<T | undefined>}
 */
export function enqueueNativeStorageMutation(task, expectedEpoch = nativeWipeEpoch) {
  return enqueueStorageMutation(async () => {
    if (nativeWipeEpoch !== expectedEpoch) return undefined;
    return task();
  });
}

export function flushNativeStorageQueue() {
  return storageWriteChain;
}

export function getNativeKvRecoveryState() {
  return nativeKvRecoverableError
    ? { ok: false, recoverable: true, error: nativeKvRecoverableError }
    : { ok: true, recoverable: false, error: null };
}

/**
 * Apaga atomicamente todos os dados locais nativos (`kv_store.json`, mídias, `sync-bases`,
 * `native_config.json` e caches OTA/relatórios) após drenar a fila FIFO pendente.
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
export async function tauriWipeAllLocalData() {
  nativeWipeEpoch += 1;
  nativeHasSyncToken = false;
  if (!isTauriNativeRuntime()) return { ok: true };
  try {
    const res = await enqueueStorageMutation(() => tauriInvoke('asbuildo_privacy_wipe_all'));
    if (res?.ok === false) {
      return { ok: false, error: res.error || 'Falha na limpeza nativa.' };
    }
    nativeKvMemoryCache.clear();
    const android = getAndroidBridge();
    if (android && typeof android.clearPrivateCaches === 'function') {
      const cacheRaw = android.clearPrivateCaches();
      const cacheRes = cacheRaw ? JSON.parse(cacheRaw) : { ok: true };
      if (cacheRes?.ok === false) {
        return { ok: false, error: cacheRes.error || 'Falha ao limpar caches privados Android.' };
      }
    }
    nativeKvRecoverableError = null;
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/** @type {Map<string, string>} */
const nativeKvMemoryCache = new Map();

function reportNativeStorageFailure(err) {
  const msg = err instanceof Error ? err.message : String(err || 'Falha de escrita nativa.');
  nativeKvRecoverableError = msg;
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(
        new window.CustomEvent('asbuildo:native-storage-error', { detail: { error: msg } })
      );
    } catch {
      /* environment without CustomEvent constructor */
    }
  }
}

/** @internal Usado apenas em testes unitários para reexecutar o bootstrap nativo. */
export function resetTauriBridgeStateForTests() {
  storageBootstrapped = false;
  storageWriteChain = Promise.resolve();
  nativeKvRecoverableError = null;
  nativeWipeEpoch = 0;
  nativeHasSyncToken = false;
  nativeKvMemoryCache.clear();
  androidEventListeners.clear();
  androidGlobalBridgeInstalled = false;
}

/**
 * Hidrata `localStorage` a partir do `NativeLocalStore` em Rust (`AppLocalData/kv_store.json`)
 * tratando `kv_store.json` como fonte de verdade e instalando escrita FIFO atômica.
 */
export async function bootstrapTauriNativeRuntime() {
  if (!isTauriNativeRuntime() || storageBootstrapped) return;
  storageBootstrapped = true;

  if (typeof window !== 'undefined') {
    /** @type {any} */ (window).__ASBUILDO_TAURI_WIPE_ALL__ = tauriWipeAllLocalData;
  }

  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.dataset.nativeApp = 'true';
    document.documentElement.dataset.nativePlatform = isAndroidNativeApk() ? 'android' : 'desktop';
  }

  ensureAndroidGlobalEventRouter();
  syncAndroidSafeInsets();

  if (typeof window !== 'undefined') {
    if (isAndroidNativeApk()) {
      window.addEventListener('resize', () => {
        syncAndroidSafeInsets({ enforceFullscreen: false });
      });
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            syncAndroidSafeInsets();
          }
        });
      }
    } else {
      window.addEventListener('keydown', (ev) => {
        if (ev.key === 'F11') {
          ev.preventDefault();
          void tauriToggleFullscreen().catch(() => {});
        }
      });
    }
  }

  const hasWebStorage = typeof window !== 'undefined' && typeof localStorage !== 'undefined';
  const rawProto = hasWebStorage ? Object.getPrototypeOf(localStorage) : null;
  const targetObj =
    rawProto && rawProto !== Object.prototype && typeof rawProto.setItem === 'function'
      ? rawProto
      : hasWebStorage && typeof localStorage?.setItem === 'function'
        ? localStorage
        : null;
  const origSet = targetObj?.__asbuildoOrigSetItem || (targetObj ? targetObj.setItem : null);

  if (targetObj && !targetObj.__asbuildoTauriPatched) {
    const rawGet = targetObj.getItem;
    const rawSet = targetObj.setItem;
    const rawRemove = targetObj.removeItem;
    const rawClear = targetObj.clear;

    Object.defineProperty(targetObj, '__asbuildoTauriPatched', {
      value: true,
      enumerable: false,
      configurable: true,
    });
    Object.defineProperty(targetObj, '__asbuildoOrigSetItem', {
      value: rawSet,
      enumerable: false,
      configurable: true,
    });

    if (typeof rawGet === 'function') {
      targetObj.getItem = function patchedGetItem(key) {
        const strKey = String(key);
        if (this === window.localStorage && strKey.startsWith('asbuildo')) {
          if (nativeKvMemoryCache.has(strKey)) {
            return nativeKvMemoryCache.get(strKey) ?? null;
          }
        }
        return rawGet.call(this, strKey);
      };
    }

    targetObj.setItem = function patchedSetItem(key, value) {
      const strKey = String(key);
      const strVal = String(value);
      if (this === window.localStorage && strKey.startsWith('asbuildo')) {
        nativeKvMemoryCache.set(strKey, strVal);
        // Best-effort espelhamento no WebView localStorage (~5 MiB); fonte de verdade é o cache em memória + NativeLocalStore em disco.
        try {
          rawSet.call(this, strKey, strVal);
        } catch {
          /* WebView 5 MiB quota exceeded; Rust NativeLocalStore persists unbounded on disk */
        }
        const epoch = nativeWipeEpoch;
        void enqueueNativeStorageMutation(
          () => tauriInvoke('asbuildo_storage_set', { key: strKey, value: strVal }),
          epoch
        ).catch(reportNativeStorageFailure);
        return;
      }
      rawSet.call(this, strKey, strVal);
    };

    targetObj.removeItem = function patchedRemoveItem(key) {
      const strKey = String(key);
      if (this === window.localStorage && strKey.startsWith('asbuildo')) {
        nativeKvMemoryCache.delete(strKey);
      }
      try {
        rawRemove.call(this, strKey);
      } catch {
        /* ignore */
      }
      if (this === window.localStorage && strKey.startsWith('asbuildo')) {
        const epoch = nativeWipeEpoch;
        void enqueueNativeStorageMutation(
          () => tauriInvoke('asbuildo_storage_remove', { key: strKey }),
          epoch
        ).catch(reportNativeStorageFailure);
      }
    };

    targetObj.clear = function patchedClear() {
      if (this === window.localStorage) {
        nativeKvMemoryCache.clear();
      }
      try {
        rawClear.call(this);
      } catch {
        /* ignore */
      }
      if (this === window.localStorage) {
        const epoch = nativeWipeEpoch;
        void enqueueNativeStorageMutation(async () => {
          await tauriInvoke('asbuildo_storage_clear');
          nativeKvRecoverableError = null;
        }, epoch).catch(reportNativeStorageFailure);
      }
    };
  }

  try {
    const persisted = await tauriInvoke('asbuildo_storage_bootstrap');
    nativeKvRecoverableError = null;
    if (persisted && typeof persisted === 'object' && hasWebStorage) {
      for (const [k, v] of Object.entries(persisted)) {
        if (typeof v === 'string') {
          if (k.startsWith('asbuildo')) nativeKvMemoryCache.set(k, v);
          try {
            if (origSet) origSet.call(localStorage, k, v);
            else localStorage.setItem(k, v);
          } catch {
            /* WebView quota exceeded on large session; nativeKvMemoryCache holds authoritative value */
          }
        }
      }
      /** @type {Record<string, string>} */
      const missingInRust = {};
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (k && k.startsWith('asbuildo') && !(k in persisted)) {
          const val = localStorage.getItem(k);
          if (val !== null) missingInRust[k] = val;
        }
      }
      if (Object.keys(missingInRust).length > 0) {
        const epoch = nativeWipeEpoch;
        await enqueueNativeStorageMutation(
          () => tauriInvoke('asbuildo_storage_set_batch', { entries: missingInRust }),
          epoch
        );
      }
    }
    if (hasWebStorage) {
      const bootEpoch = nativeWipeEpoch;
      const cfg = await tauriInvoke('asbuildo_get_native_config').catch(() => null);
      const localToken = (localStorage.getItem('asbuildo_sync_token_v1') || '').trim();
      const configuredInRust = Boolean(
        cfg?.hasSyncToken ?? cfg?.has_sync_token ?? (cfg?.syncToken || cfg?.sync_token)
      );
      nativeHasSyncToken = configuredInRust || Boolean(localToken);
      if (localToken && !configuredInRust && nativeWipeEpoch === bootEpoch) {
        await enqueueNativeStorageMutation(
          () =>
            tauriInvoke('asbuildo_set_native_config', {
              serverUrl: null,
              syncToken: localToken,
            }),
          bootEpoch
        ).catch(() => {});
      }
      if (localToken) {
        try {
          localStorage.removeItem('asbuildo_sync_token_v1');
        } catch {
          /* ignore */
        }
      }
    }
  } catch (err) {
    nativeKvRecoverableError = err instanceof Error ? err.message : String(err);
  }
}

/**
 * @param {BodyInit | null | undefined} body
 * @returns {Promise<string | null>}
 */
async function encodeFetchBodyBase64(body) {
  if (body == null) return null;
  if (typeof body === 'string') {
    return uint8ToBase64(new TextEncoder().encode(body));
  }
  if (body instanceof Uint8Array) {
    return uint8ToBase64(body);
  }
  if (body instanceof ArrayBuffer) {
    return uint8ToBase64(new Uint8Array(body));
  }
  if (typeof Blob !== 'undefined' && body instanceof Blob) {
    return blobToRawBase64(body);
  }
  return uint8ToBase64(new TextEncoder().encode(String(body)));
}

/**
 * `fetch` nativo via `reqwest` (`rustls-tls`) no backend Rust do Tauri.
 * Evita bloqueios de CORS / cookies `SameSite=Strict` e opera direto sobre a malha Tailscale.
 *
 * @param {RequestInfo | URL} input
 * @param {RequestInit} [init]
 * @returns {Promise<Response>}
 */
export async function tauriNativeFetch(input, init = {}) {
  const urlStr =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.toString()
        : String(input?.url || '');

  const isApiOrRemote =
    urlStr.startsWith('/api/') ||
    urlStr === '/apk' ||
    urlStr === '/asbuildo.apk' ||
    urlStr === '/exe' ||
    urlStr === '/asbuildo.exe' ||
    urlStr.startsWith('https://') ||
    urlStr.startsWith('http://127.0.0.1') ||
    urlStr.startsWith('http://localhost');

  if (!isTauriNativeRuntime() || !isApiOrRemote) {
    return globalThis.fetch(input, init);
  }

  if (init.signal?.aborted) {
    throw new globalThis.DOMException('Requisição cancelada.', 'AbortError');
  }

  /** @type {Record<string, string>} */
  const headers = {};
  if (init.headers) {
    const h = new Headers(init.headers);
    h.forEach((v, k) => {
      headers[k] = v;
    });
  }

  const bodyBase64 = await encodeFetchBodyBase64(init.body);
  if (init.signal?.aborted) {
    throw new globalThis.DOMException('Requisição cancelada.', 'AbortError');
  }

  const invokePromise = tauriInvoke('asbuildo_http_request', {
    request: {
      url: urlStr,
      method: init.method || 'GET',
      headers,
      bodyBase64,
      timeoutMs: urlStr.includes('/api/ai/') ? 185000 : 65000,
    },
  });

  let res;
  if (init.signal) {
    let onAbort = () => {};
    const abortPromise = new Promise((_, reject) => {
      onAbort = () => {
        reject(new globalThis.DOMException('Requisição cancelada.', 'AbortError'));
      };
      init.signal?.addEventListener('abort', onAbort, { once: true });
    });
    try {
      res = await Promise.race([invokePromise, abortPromise]);
    } finally {
      init.signal.removeEventListener('abort', onAbort);
    }
  } else {
    res = await invokePromise;
  }

  const rawBytes = base64ToUint8(res.bodyBase64 || '');
  const respHeaders = new Headers();
  for (const [k, v] of Object.entries(res.headers || {})) {
    if (typeof v === 'string') {
      try {
        respHeaders.set(k, v);
      } catch {
        /* ignora header restrito */
      }
    }
  }
  const status = Number(res.status) || 200;
  const nullBodyStatus = status === 204 || status === 205 || status === 304;
  const bodyBuffer = new ArrayBuffer(rawBytes.byteLength);
  new Uint8Array(bodyBuffer).set(rawBytes);
  return new Response(nullBodyStatus ? null : bodyBuffer, {
    status,
    headers: respHeaders,
  });
}

/**
 * Exporta um `Blob` usando o diálogo nativo do Windows (`rfd`) ou `MediaStore.Downloads` no Android.
 * @param {Blob} blob
 * @param {string} fileName
 * @param {{ share?: boolean }} [opts]
 * @returns {Promise<{ ok: boolean, cancelled?: boolean, path?: string, error?: string }>}
 */
export async function tauriExportBlob(blob, fileName, opts = {}) {
  const b64 = await blobToRawBase64(blob);
  const cleanMime =
    String(blob.type || 'application/octet-stream')
      .split(';')[0]
      .trim()
      .toLowerCase() || 'application/octet-stream';
  const android = getAndroidBridge();
  if (android && typeof android.saveToDownloads === 'function') {
    ensureAndroidGlobalEventRouter();
    /** @type {((payload: any) => void) | null} */
    let resolvePending = null;
    /** @type {string | null} */
    let targetRequestId = null;
    /** @type {any} */
    let earlyPayload = null;
    /** @param {string} kind @param {any} payload */
    const onExportEvent = (kind, payload) => {
      if (kind !== 'export-result' || !payload?.requestId) return;
      if (targetRequestId && payload.requestId === targetRequestId) {
        androidEventListeners.delete(onExportEvent);
        if (resolvePending) resolvePending(payload);
        else earlyPayload = payload;
      } else if (!targetRequestId) {
        earlyPayload = payload;
      }
    };
    androidEventListeners.add(onExportEvent);
    try {
      const raw = android.saveToDownloads(fileName, cleanMime, b64, Boolean(opts.share));
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        androidEventListeners.delete(onExportEvent);
        return { ok: false, error: 'Resposta inválida da ponte de exportação Android.' };
      }
      if (parsed?.pending === true && typeof parsed.requestId === 'string') {
        targetRequestId = parsed.requestId;
        if (earlyPayload && earlyPayload.requestId === targetRequestId) {
          androidEventListeners.delete(onExportEvent);
          return earlyPayload;
        }
        return await new Promise((resolve) => {
          resolvePending = resolve;
        });
      }
      androidEventListeners.delete(onExportEvent);
      return parsed;
    } catch (err) {
      androidEventListeners.delete(onExportEvent);
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
  return tauriInvoke('asbuildo_export_file', {
    fileName,
    base64Data: b64,
  });
}

/**
 * Abre o relatório ilustrado HTML/SVG para impressão/PDF nativa (Android `PrintManager` ou janela dedicada Windows).
 * @param {string} title
 * @param {string} html
 * @returns {Promise<{ ok: boolean, error?: string }>}
 */
export async function tauriPresentIllustratedReport(title, html) {
  const android = getAndroidBridge();
  if (android && typeof android.printHtmlReport === 'function') {
    const raw = android.printHtmlReport(title, html);
    try {
      return JSON.parse(raw);
    } catch {
      return { ok: true };
    }
  }
  return tauriInvoke('asbuildo_open_report_window', { title, html });
}

/**
 * Adaptador BLE nativo da trena Mileseey D9 Pro apoiado em `asbuildo-core::tuya_ble` (Rust).
 * Preserva 100% do contrato de `createLaserAdapter` sem usar `navigator.bluetooth` do Chrome.
 *
 * @param {{ localStorage?: Storage | null }} [deps]
 */
export function createTauriNativeLaserAdapter(deps = {}) {
  const storage = deps.localStorage;
  const stateListeners = new Set();
  const readingListeners = new Set();
  /** @type {(() => void)[]} */
  const disconnectListeners = [];

  let cachedState = {
    connected: false,
    requestedLaserState: null,
    observedLaserState: 'unknown',
    unitRaw: null,
    firmware: null,
    protocol: null,
    hardware: null,
    connectionEpoch: null,
    requiresReconnect: false,
    acquisitionPhase: 'idle',
    capabilities: {
      receiveDistance: 'verified',
      setLaserEmission: 'unverified',
      triggerSingleMeasure: 'unverified',
      remoteReference: 'unverified',
      protocolProfileId: 'd9-tuya-v1',
      evidenceId: null,
      firmware: null,
      protocol: null,
      hardware: null,
    },
  };

  let eventsWired = false;
  /** @type {Map<string, { resolve: Function, reject: Function }>} */
  const pendingAndroidConnects = new Map();

  function publishState(next) {
    if (next && typeof next === 'object') {
      cachedState = { ...cachedState, ...next };
    }
    const snapshot = getPublicDeviceState();
    for (const fn of stateListeners) {
      try {
        fn(snapshot);
      } catch {
        /* independentes */
      }
    }
  }

  function getPublicDeviceState() {
    return {
      requestedLaserState: cachedState.requestedLaserState ?? null,
      observedLaserState: cachedState.observedLaserState ?? 'unknown',
      unitRaw: cachedState.unitRaw ?? null,
      firmware: cachedState.firmware ?? null,
      protocol: cachedState.protocol ?? null,
      hardware: cachedState.hardware ?? null,
      connectionEpoch: cachedState.connectionEpoch ?? null,
      requiresReconnect: Boolean(cachedState.requiresReconnect),
      acquisitionPhase: cachedState.acquisitionPhase ?? 'idle',
    };
  }

  /** @type {Promise<any>} */
  let bleNotifyChain = Promise.resolve();
  /** @type {Promise<any> | null} */
  let inflightConnect = null;

  function ensureNativeEventsWired() {
    if (eventsWired) return;
    const tauri = getTauriGlobal();
    if (!tauri?.event?.listen) return;
    eventsWired = true;

    ensureAndroidGlobalEventRouter();
    androidEventListeners.add((kind, payload) => {
      if (kind === 'ble-connect-result' && payload?.callbackId) {
        const waiter = pendingAndroidConnects.get(payload.callbackId);
        if (waiter) {
          pendingAndroidConnects.delete(payload.callbackId);
          if (payload.ok) waiter.resolve(payload);
          else waiter.reject(new Error(payload.error || 'Falha ao conectar BLE no Android.'));
        }
      } else if (kind === 'ble-notify' && payload?.base64) {
        const b64Chunk = String(payload.base64);
        bleNotifyChain = bleNotifyChain
          .then(() => tauriInvoke('asbuildo_ble_feed_raw_notify', { base64Chunk: b64Chunk }))
          .catch(() => {});
      } else if (kind === 'ble-disconnected' || kind === 'ble-write-failed') {
        const epochSnapshot = cachedState.connectionEpoch || null;
        bleNotifyChain = bleNotifyChain
          .then(() =>
            tauriInvoke('asbuildo_ble_notify_raw_disconnected', {
              expectedEpoch: epochSnapshot,
            })
          )
          .catch(() => {});
      }
    });

    void tauri.event.listen('asbuildo://ble-state', (ev) => {
      if (ev?.payload) publishState(ev.payload);
    });

    void tauri.event.listen('asbuildo://ble-reading', (ev) => {
      const reading = ev?.payload;
      if (!reading?.ok) return;
      for (const fn of readingListeners) {
        try {
          fn(reading);
        } catch {
          /* independentes */
        }
      }
    });

    void tauri.event.listen('asbuildo://ble-disconnected', () => {
      publishState({
        connected: false,
        connectionEpoch: null,
        acquisitionPhase: 'idle',
      });
      for (const fn of disconnectListeners.slice()) {
        try {
          fn();
        } catch {
          /* independentes */
        }
      }
    });

    void tauri.event.listen('asbuildo://android-ble-write', (ev) => {
      const b64 = ev?.payload?.base64;
      const android = getAndroidBridge();
      if (b64 && android && typeof android.writeBleBase64 === 'function') {
        android.writeBleBase64(b64);
      }
    });

    void tauri.event.listen('asbuildo://android-ble-close', () => {
      const android = getAndroidBridge();
      if (android && typeof android.disconnectBle === 'function') {
        android.disconnectBle();
      }
    });

    void tauriInvoke('asbuildo_ble_get_state')
      .then((initial) => {
        if (initial && typeof initial === 'object') publishState(initial);
      })
      .catch(() => {});
  }

  /**
   * @param {string} addressHint
   * @param {number} [timeoutMs]
   */
  function connectAndroidGattRadio(addressHint, timeoutMs = 60000) {
    const android = getAndroidBridge();
    if (!android || typeof android.connectD9Ble !== 'function') {
      return Promise.reject(new Error('Ponte BLE Android indisponível.'));
    }
    const callbackId = `ble_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (pendingAndroidConnects.delete(callbackId)) {
          try {
            if (typeof android.cancelBleConnect === 'function') {
              android.cancelBleConnect(callbackId);
            } else {
              android.disconnectBle?.();
            }
          } catch {
            /* best-effort */
          }
          reject(new Error('Tempo esgotado ao conectar à trena via Bluetooth no Android.'));
        }
      }, timeoutMs);
      pendingAndroidConnects.set(callbackId, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      android.connectD9Ble(callbackId, String(addressHint || ''));
    });
  }

  return {
    isAvailable: () => true,

    async resolveCredentials() {
      const startEpoch = nativeWipeEpoch;
      const local = loadTuyaBleCredentials(storage);
      if (local) {
        await enqueueNativeStorageMutation(
          () => tauriInvoke('asbuildo_ble_save_credentials', { credentials: local }),
          startEpoch
        ).catch(() => {});
        try {
          storage?.removeItem?.('asbuildo_tuya_ble_creds_v1');
        } catch {
          /* ignore */
        }
        if (nativeWipeEpoch !== startEpoch) return null;
        return {
          ...local,
          localKey: '',
          configured: true,
        };
      }
      try {
        const resolved = await tauriInvoke('asbuildo_ble_resolve_credentials');
        if (nativeWipeEpoch !== startEpoch || !resolved || typeof resolved !== 'object') {
          return null;
        }
        const uuid = String(resolved.uuid || '').trim();
        const deviceId = String(resolved.deviceId || resolved.device_id || '').trim();
        const localKey = String(resolved.localKey || resolved.local_key || '').trim();
        if (!uuid || !deviceId || (!localKey && !resolved.configured)) {
          return null;
        }
        return {
          uuid,
          localKey: '',
          deviceId,
          address: resolved.address ? String(resolved.address).trim() : '',
          category: resolved.category ? String(resolved.category).trim() : '',
          productId:
            resolved.productId || resolved.product_id
              ? String(resolved.productId || resolved.product_id).trim()
              : '',
          configured: true,
        };
      } catch {
        /* fallback manual */
      }
      return null;
    },

    isConnected: () => Boolean(cachedState.connected),

    subscribeDeviceState(fn) {
      ensureNativeEventsWired();
      stateListeners.add(fn);
      fn(getPublicDeviceState());
      return () => stateListeners.delete(fn);
    },

    subscribeReadingEvents(fn) {
      return this.subscribeMeasures(fn);
    },

    getCapabilities: () => ({ ...(cachedState.capabilities || {}) }),

    getDeviceState: getPublicDeviceState,

    async setLaserEmission() {
      throw new Error('Controle de emissão aguarda ensaio físico documentado.');
    },

    /** @param {{ operationId?: string, signal?: AbortSignal }} [options] */
    async triggerSingleMeasure({ operationId, signal } = {}) {
      ensureNativeEventsWired();
      if (signal?.aborted) throw new Error('Aquisição cancelada.');
      const onAbort = () => {
        void tauriInvoke('asbuildo_ble_cancel_acquisition').catch(() => {});
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      try {
        return await tauriInvoke('asbuildo_ble_trigger_single_measure', {
          operationId: String(operationId || ''),
        });
      } finally {
        signal?.removeEventListener('abort', onAbort);
      }
    },

    cancelAcquisition() {
      void tauriInvoke('asbuildo_ble_cancel_acquisition').catch(() => {});
      publishState({ requiresReconnect: true, acquisitionPhase: 'idle' });
      return { cancelled: true, physicalStopConfirmed: false };
    },

    onDisconnected(fn) {
      ensureNativeEventsWired();
      disconnectListeners.push(fn);
      return () => {
        const idx = disconnectListeners.indexOf(fn);
        if (idx >= 0) disconnectListeners.splice(idx, 1);
      };
    },

    async disconnect() {
      const android = getAndroidBridge();
      if (android && typeof android.disconnectBle === 'function') {
        try {
          android.disconnectBle();
        } catch {
          /* best-effort */
        }
      }
      await tauriInvoke('asbuildo_ble_disconnect').catch(() => {});
      publishState({
        connected: false,
        connectionEpoch: null,
        acquisitionPhase: 'idle',
      });
    },

    /** @param {import('../../domain/privacy.js').TuyaBleCredentials} creds */
    async connect(creds) {
      if (inflightConnect) return inflightConnect;
      const runConnect = async () => {
        ensureNativeEventsWired();
        const startEpoch = nativeWipeEpoch;
        const normalized = normalizeTuyaBleCredentials(creds);
        const rawUuid = String(creds?.uuid || '').trim();
        const rawDeviceId = String(creds?.deviceId || '').trim();
        const baseCreds =
          normalized ||
          (rawUuid && rawDeviceId && /** @type {any} */ (creds)?.configured
            ? {
                uuid: rawUuid,
                localKey: '',
                deviceId: rawDeviceId,
              }
            : null);
        if (!baseCreds) throw new Error('Credenciais Tuya BLE incompletas.');

        let discoveredAddress = String(/** @type {any} */ (creds)?.address || '').trim();
        let androidReady = false;
        if (isAndroidNativeApk()) {
          const radio = await connectAndroidGattRadio(discoveredAddress);
          if (radio?.address) {
            discoveredAddress = String(radio.address).trim();
          }
          androidReady = true;
        }

        const fullCreds = {
          ...baseCreds,
          address: discoveredAddress,
          configured: true,
        };

        let state;
        try {
          state = await tauriInvoke('asbuildo_ble_connect', {
            credentials: fullCreds,
            androidBridgeReady: androidReady,
          });
        } catch (err) {
          if (androidReady) {
            try {
              getAndroidBridge()?.disconnectBle?.();
            } catch {
              /* best-effort */
            }
          }
          throw err;
        }

        // ASB-2026-11 + ASB-2026-R2-09: Só persiste no NativeLocalStore em Rust se nenhum wipe ocorreu durante o handshake (nunca grava localKey em localStorage)
        if (nativeWipeEpoch === startEpoch) {
          await enqueueNativeStorageMutation(
            () => tauriInvoke('asbuildo_ble_save_credentials', { credentials: fullCreds }),
            startEpoch
          ).catch(() => {});
        }
        publishState(state);
        return state;
      };
      inflightConnect = runConnect();
      try {
        return await inflightConnect;
      } finally {
        inflightConnect = null;
      }
    },

    subscribeMeasures(fn) {
      ensureNativeEventsWired();
      if (!cachedState.connected) throw new Error('Trena não conectada.');
      readingListeners.add(fn);
      return () => readingListeners.delete(fn);
    },

    async waitForMeasure(opts = {}) {
      const timeoutMs = opts.timeoutMs ?? 25000;
      return new Promise((resolve, reject) => {
        let unsubMeasure = () => {};
        let unsubDisconnect = () => {};
        const cleanup = () => {
          clearTimeout(timer);
          unsubMeasure();
          unsubDisconnect();
        };
        const timer = setTimeout(() => {
          cleanup();
          reject(new Error('Tempo esgotado aguardando leitura da trena D9 Pro.'));
        }, timeoutMs);
        try {
          unsubMeasure = this.subscribeMeasures((reading) => {
            cleanup();
            resolve(reading);
          });
          unsubDisconnect = this.onDisconnected(() => {
            cleanup();
            reject(new Error('Conexão BLE com a trena D9 Pro encerrada durante a leitura.'));
          });
        } catch (err) {
          cleanup();
          reject(err);
        }
      });
    },

    async readSingleMeasure(opts = {}) {
      return this.waitForMeasure({ timeoutMs: opts.timeoutMs ?? 60000 });
    },
  };
}

export async function tauriGetRuntimeInfo() {
  if (!isTauriNativeRuntime()) return null;
  return tauriInvoke('asbuildo_runtime_info');
}

/**
 * @param {string | null} serverUrl
 * @param {string} [syncToken]
 */
export async function tauriSaveNativeConfig(serverUrl, syncToken) {
  const epoch = nativeWipeEpoch;
  const res = await enqueueNativeStorageMutation(
    () =>
      tauriInvoke('asbuildo_set_native_config', {
        serverUrl: typeof serverUrl === 'string' ? serverUrl : null,
        syncToken: syncToken !== undefined ? syncToken : null,
      }),
    epoch
  );
  if (res && typeof res === 'object') {
    if ('hasSyncToken' in res) {
      nativeHasSyncToken = Boolean(res.hasSyncToken);
    } else if (res.tokenCleared) {
      nativeHasSyncToken = false;
    } else if (syncToken !== undefined) {
      nativeHasSyncToken = Boolean(String(syncToken).trim());
    }
  }
  return res;
}

/**
 * Espelha alterações do token de sync feitas na Home para `native_config.json`.
 * @param {string} syncToken
 */
export async function tauriSyncNativeToken(syncToken) {
  if (!isTauriNativeRuntime()) return null;
  const trimmed = String(syncToken ?? '').trim();
  const epoch = nativeWipeEpoch;
  nativeHasSyncToken = Boolean(trimmed);
  return enqueueNativeStorageMutation(
    () =>
      tauriInvoke('asbuildo_set_native_config', {
        serverUrl: null,
        syncToken: trimmed,
      }),
    epoch
  );
}

/**
 * @param {string} semver
 * @returns {number}
 */
function semverToVersionCode(semver) {
  const clean = String(semver || '')
    .trim()
    .replace(/^v/i, '')
    .split('-')[0];
  const [maj = 0, min = 0, pat = 0] = clean.split('.').map((n) => Number.parseInt(n, 10) || 0);
  return maj * 10000 + min * 100 + pat;
}

export async function tauriCheckOtaUpdate() {
  if (!isTauriNativeRuntime()) {
    const res = await fetch('/api/apk/info', { cache: 'no-store' });
    if (!res.ok) return { ok: false, available: false, updateAvailable: false };
    const info = await res.json();
    const currentVersionCode = semverToVersionCode(APP_VERSION);
    const remoteCode = Number(info.version_code) || semverToVersionCode(info.version_name);
    return {
      ok: true,
      available: true,
      updateAvailable: remoteCode > currentVersionCode,
      currentVersionName: APP_VERSION,
      currentVersionCode,
      remoteVersionName: info.version_name,
      remoteVersionCode: remoteCode,
      sizeBytes: info.size_bytes,
      sha256: info.sha256,
      signerSha256: info.signer_sha256 || null,
    };
  }
  return tauriInvoke('asbuildo_ota_check');
}

/**
 * @param {{ sha256?: string | null, versionCode?: number | null }} [expected]
 */
export async function tauriDownloadAndInstallOtaApk(expected = {}) {
  const staged = await tauriInvoke('asbuildo_ota_stage_apk', {
    expectedSha256: expected?.sha256 || null,
    expectedVersionCode:
      typeof expected?.versionCode === 'number' ? Math.trunc(expected.versionCode) : null,
  });
  const android = getAndroidBridge();
  if (android && typeof android.installStagedOtaApk === 'function') {
    const raw = android.installStagedOtaApk(
      String(staged.fileName || ''),
      String(staged.sha256 || ''),
      String(staged.signerSha256 || ''),
      Number(staged.versionCode) || 0
    );
    const parsed = JSON.parse(raw);
    return { ...parsed, staged };
  }
  return {
    ok: true,
    staged,
    desktopSaved: true,
  };
}
