// @ts-check
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createFileAdapter } from '../js/app/adapters/fileAdapter.js';
import { createMeasurementMediaAdapter } from '../js/app/adapters/measurementMediaAdapter.js';
import {
  createTauriNativeLaserAdapter,
  resetTauriBridgeStateForTests,
  tauriCheckOtaUpdate,
  tauriDownloadAndInstallOtaApk,
  tauriExportBlob,
  tauriNativeFetch,
  tauriPresentIllustratedReport,
} from '../js/app/adapters/tauriNativeBridge.js';
import { clearAllAsbuildoData } from '../js/domain/privacy.js';
import { createSession, recordTripleMeasure } from '../js/domain/session.js';

function makeFakeIndexedDb() {
  const stores = new Map();
  return {
    open() {
      const req = /** @type {any} */ ({
        result: {
          objectStoreNames: { contains: (n) => stores.has(n) },
          createObjectStore(n) {
            stores.set(n, new Map());
          },
          close() {},
          transaction(names) {
            const list = Array.isArray(names) ? names : [names];
            for (const n of list) {
              if (!stores.has(n)) stores.set(n, new Map());
            }
            const tx = /** @type {any} */ ({
              objectStore(n) {
                return {
                  clear() {
                    stores.get(n)?.clear();
                    return {};
                  },
                };
              },
            });
            Promise.resolve().then(() => tx.oncomplete?.());
            return tx;
          },
        },
      });
      Promise.resolve().then(() => {
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
}

function makeMockStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return /** @type {any} */ ({
    get length() {
      return map.size;
    },
    key(index) {
      return [...map.keys()][index] ?? null;
    },
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(String(k), String(v));
    },
    removeItem(k) {
      map.delete(String(k));
    },
    clear() {
      map.clear();
    },
  });
}

describe('Ponte Tauri, exportação nativa, mídia isolada e limpeza total (AUD-04 / AUD-15 / BUG-06)', () => {
  const origWindow = globalThis.window;
  const origIndexedDB = globalThis.indexedDB;
  const origLocalStorage = globalThis.localStorage;
  const origFetch = globalThis.fetch;

  beforeEach(() => {
    resetTauriBridgeStateForTests();
  });

  afterEach(() => {
    resetTauriBridgeStateForTests();
    globalThis.window = origWindow;
    globalThis.indexedDB = origIndexedDB;
    globalThis.localStorage = origLocalStorage;
    globalThis.fetch = origFetch;
  });

  it('createFileAdapter propaga cancelamento, erro e sucesso no diálogo nativo Tauri e falha Android saveToDownloads', async () => {
    /** @type {{ cmd: string, args: any }[]} */
    const invoked = [];
    let nextExportResult = /** @type {any} */ ({ ok: false, cancelled: true });
    globalThis.window = /** @type {any} */ ({
      __TAURI__: {
        core: {
          invoke: async (cmd, args) => {
            invoked.push({ cmd, args });
            return nextExportResult;
          },
        },
      },
    });

    const files = createFileAdapter();
    let session = createSession();
    session = recordTripleMeasure(session, 'wall_1_length', 3100, 3100, 3100).session;

    const cancelled = await files.downloadSessionFile(session);
    assert.deepEqual(cancelled, { ok: false, cancelled: true });
    assert.equal(invoked.at(-1)?.cmd, 'asbuildo_export_file');

    nextExportResult = { ok: false, error: 'Permissão negada no disco.' };
    const failed = await files.downloadLibraryBackup([session]);
    assert.deepEqual(failed, { ok: false, error: 'Permissão negada no disco.' });

    nextExportResult = { ok: true, path: 'D:/Exports/sala.asbuildo.json' };
    const okRes = await files.downloadSessionFile(session);
    assert.equal(okRes.ok, true);

    globalThis.window = /** @type {any} */ ({
      __TAURI__: { core: { invoke: async () => ({ ok: true }) } },
      __ASBUILDO_ANDROID__: {
        saveToDownloads: () => JSON.stringify({ ok: false, error: 'MediaStore retornou null' }),
      },
    });
    const androidFail = await files.downloadSessionFile(session);
    assert.deepEqual(androidFail, { ok: false, error: 'MediaStore retornou null' });

    /** @type {{ fileName: string, mimeType: string, share: boolean }[]} */
    const androidCalls = [];
    globalThis.window = /** @type {any} */ ({
      __TAURI__: { core: { invoke: async () => ({ ok: true }) } },
      __ASBUILDO_ANDROID__: {
        saveToDownloads: (fileName, mimeType, _b64, share) => {
          androidCalls.push({ fileName, mimeType, share });
          return JSON.stringify({ ok: true, path: `Download/Asbuildo/${fileName}` });
        },
      },
    });
    const packRes = await tauriExportBlob(
      new Blob(['pacote'], { type: 'text/plain;charset=utf-8' }),
      'asbuildo-levantamento-Suite-v1.txt',
      { share: true }
    );
    assert.equal(packRes.ok, true);
    assert.deepEqual(androidCalls, [
      { fileName: 'asbuildo-levantamento-Suite-v1.txt', mimeType: 'text/plain', share: true },
    ]);

    // AUD-09: Android API 26-28 SAF ACTION_CREATE_DOCUMENT (pending -> export-result event)
    // Distinguishes user cancel vs confirmed persistent URI, never claiming Download/Asbuildo on cache
    resetTauriBridgeStateForTests();
    let safMode = /** @type {'cancel'|'ok'|'err'} */ ('cancel');
    /** @type {Map<string, Uint8Array>} */
    const persistentUserStorage = new Map();
    globalThis.window = /** @type {any} */ ({
      __TAURI__: { core: { invoke: async () => ({ ok: true }) } },
      __ASBUILDO_ANDROID__: {
        saveToDownloads: (fileName, _mimeType, b64) => {
          const requestId = `exp_api28_${safMode}`;
          setTimeout(() => {
            if (safMode === 'cancel') {
              /** @type {any} */ (globalThis.window).__ASBUILDO_ON_ANDROID_EVENT__(
                'export-result',
                { requestId, ok: false, cancelled: true }
              );
            } else if (safMode === 'err') {
              /** @type {any} */ (globalThis.window).__ASBUILDO_ON_ANDROID_EVENT__(
                'export-result',
                { requestId, ok: false, error: 'Falha ao gravar no destino selecionado' }
              );
            } else {
              const uri = `content://com.android.externalstorage.documents/document/primary%3ABackups%2F${fileName}`;
              persistentUserStorage.set(uri, Uint8Array.from(Buffer.from(b64, 'base64')));
              /** @type {any} */ (globalThis.window).__ASBUILDO_ON_ANDROID_EVENT__(
                'export-result',
                { requestId, ok: true, path: fileName, uri }
              );
            }
          }, 5);
          return JSON.stringify({ pending: true, requestId });
        },
        clearPrivateCaches: () => JSON.stringify({ ok: true }),
      },
    });

    const api28Cancelled = await files.downloadLibraryBackup([session]);
    assert.equal(api28Cancelled.ok, false);
    assert.equal(api28Cancelled.cancelled, true);

    safMode = 'err';
    const api28Err = await files.downloadLibraryBackup([session]);
    assert.equal(api28Err.ok, false);
    assert.match(String(api28Err.error), /destino selecionado/);

    safMode = 'ok';
    const api28Ok = await files.downloadLibraryBackup([session]);
    assert.equal(api28Ok.ok, true);
    assert.equal(persistentUserStorage.size, 1);
    const [[savedUri, savedBytes]] = [...persistentUserStorage.entries()];
    // Wipe private cache: persistent SAF document remains intact and readable via Files provider!
    const cacheWiped = JSON.parse(
      /** @type {any} */ (globalThis.window).__ASBUILDO_ANDROID__.clearPrivateCaches()
    );
    assert.equal(cacheWiped.ok, true);
    const reopenedBackup = files.parseLibraryBackup(Buffer.from(savedBytes).toString('utf8'));
    assert.equal(reopenedBackup.ok, true);
    assert.equal(reopenedBackup.sessions.length, 1);
    assert.ok(savedUri.startsWith('content://'));
  });

  it('measurementMediaAdapter.clear() invoca asbuildo_media_clear_all sem tocar em asbuildo_storage_clear (BUG-06)', async () => {
    /** @type {string[]} */
    const commands = [];
    const fakeIdb = makeFakeIndexedDb();
    globalThis.indexedDB = /** @type {any} */ (fakeIdb);
    globalThis.localStorage = makeMockStorage();
    globalThis.window = /** @type {any} */ ({
      __TAURI__: {
        core: {
          invoke: async (cmd) => {
            commands.push(cmd);
            return { ok: true };
          },
        },
      },
    });

    const adapter = createMeasurementMediaAdapter(globalThis.indexedDB);
    await adapter.clear();

    assert.deepEqual(commands, ['asbuildo_media_clear_all']);
    assert.equal(commands.includes('asbuildo_storage_clear'), false);
  });

  it('clearAllAsbuildoData aciona wipe nativo, reporta falha nativa/IDB e preserva SW de terceiros', async () => {
    const local = makeMockStorage({
      asbuildo_session_v1: '{"id":"s1"}',
      unrelated_key: 'keep',
    });
    const session = makeMockStorage({
      asbuildo_sync_token_v1: 'tok',
    });
    let swUnregistered = 0;
    const serviceWorker = /** @type {any} */ ({
      getRegistration: async () => ({
        scope: 'https://example.test/other/',
        active: { scriptURL: 'https://example.test/other/foreign-sw.js' },
        unregister: async () => {
          swUnregistered += 1;
          return true;
        },
      }),
    });
    const deletedCaches = /** @type {string[]} */ ([]);
    const cacheStorage = {
      keys: async () =>
        deletedCaches.length ? ['foreign-cache'] : ['asbuildo-shell-v1', 'foreign-cache'],
      delete: async (name) => {
        deletedCaches.push(name);
        return true;
      },
    };

    let nativeWipeCalls = 0;
    globalThis.indexedDB = undefined;
    globalThis.window = /** @type {any} */ ({
      __ASBUILDO_TAURI_WIPE_ALL__: async () => {
        nativeWipeCalls += 1;
        return { ok: true };
      },
    });

    const cleanOk = await clearAllAsbuildoData({
      local,
      session,
      cacheStorage,
      serviceWorker,
    });
    assert.equal(cleanOk.ok, true);
    assert.equal(cleanOk.nativeCleared, true);
    assert.equal(nativeWipeCalls, 1);
    assert.equal(swUnregistered, 0);
    assert.deepEqual(deletedCaches, ['asbuildo-shell-v1']);
    assert.equal(local.getItem('unrelated_key'), 'keep');
    assert.equal(local.getItem('asbuildo_session_v1'), null);

    globalThis.indexedDB = /** @type {any} */ ({
      deleteDatabase() {
        const req = /** @type {any} */ ({});
        Promise.resolve().then(() => req.onblocked?.());
        return req;
      },
    });
    const cleanFail = await clearAllAsbuildoData({
      local: makeMockStorage(),
      session: makeMockStorage(),
      cacheStorage: null,
      serviceWorker: null,
      nativeWipe: async () => ({ ok: false }),
    });
    assert.equal(cleanFail.ok, false);
    assert.equal(cleanFail.indexedDbCleared, false);
    assert.equal(cleanFail.nativeCleared, false);
    assert.ok(cleanFail.errors.includes('indexedDB:measurement-media-not-cleared'));
    assert.ok(cleanFail.errors.includes('nativeStore:wipe-failed'));
  });

  it('tauriNativeFetch roteia /asbuildo.apk e /asbuildo.exe, honra AbortSignal e 204 sem corpo', async () => {
    /** @type {any[]} */
    const requests = [];
    globalThis.window = /** @type {any} */ ({
      __TAURI__: {
        core: {
          invoke: async (cmd, args) => {
            if (cmd === 'asbuildo_http_request') {
              requests.push(args.request);
              if (args.request.url === '/api/no-content') {
                return { status: 204, headers: { 'x-request-id': 'r204' }, bodyBase64: '' };
              }
              if (args.request.url === '/api/slow') {
                return new Promise(() => {});
              }
              return {
                status: 200,
                headers: { 'content-type': 'application/octet-stream' },
                bodyBase64: Buffer.from('MZ-BIN').toString('base64'),
              };
            }
            throw new Error(`unexpected ${cmd}`);
          },
        },
      },
    });

    const apkRes = await tauriNativeFetch('/asbuildo.apk', { method: 'HEAD' });
    assert.equal(apkRes.status, 200);
    const exeRes = await tauriNativeFetch('/asbuildo.exe');
    assert.equal(await exeRes.text(), 'MZ-BIN');
    assert.deepEqual(
      requests.map((r) => r.url),
      ['/asbuildo.apk', '/asbuildo.exe']
    );

    const r204 = await tauriNativeFetch('/api/no-content');
    assert.equal(r204.status, 204);
    assert.equal(await r204.text(), '');

    const preAborted = new AbortController();
    preAborted.abort();
    await assert.rejects(() => tauriNativeFetch('/api/health', { signal: preAborted.signal }), {
      name: 'AbortError',
    });

    const midFlight = new AbortController();
    const pending = tauriNativeFetch('/api/slow', { signal: midFlight.signal });
    setTimeout(() => midFlight.abort(), 10);
    await assert.rejects(pending, { name: 'AbortError' });
  });

  it('tauriCheckOtaUpdate, tauriDownloadAndInstallOtaApk, tauriPresentIllustratedReport e BLE Android cobrem rotas nativas e fallback', async () => {
    globalThis.window = undefined;
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          version_name: '99.0.0',
          version_code: 990000,
          size_bytes: 4096,
          sha256: 'a'.repeat(64),
          signer_sha256: 'b'.repeat(64),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    const webOta = await tauriCheckOtaUpdate();
    assert.equal(webOta.ok, true);
    assert.equal(webOta.updateAvailable, true);
    assert.equal(webOta.remoteVersionCode, 990000);

    /** @type {string[]} */
    const bleInvokes = [];
    globalThis.window = /** @type {any} */ ({
      __TAURI__: {
        core: {
          invoke: async (cmd, args) => {
            bleInvokes.push(cmd);
            if (cmd === 'asbuildo_ota_stage_apk') {
              return {
                fileName: 'ota.apk',
                sha256: args.expectedSha256,
                signerSha256: 'c'.repeat(64),
                versionCode: args.expectedVersionCode,
              };
            }
            if (cmd === 'asbuildo_open_report_window') return { ok: true };
            if (cmd === 'asbuildo_ble_get_state') return { connected: false };
            return { ok: true };
          },
        },
        event: {
          listen: async () => () => {},
        },
      },
      __ASBUILDO_ANDROID__: {
        installStagedOtaApk: (fileName, sha256, signerSha256, versionCode) =>
          JSON.stringify({ ok: true, launched: true, fileName, sha256, signerSha256, versionCode }),
        printHtmlReport: (title) => JSON.stringify({ ok: true, printed: title }),
        connectD9Ble: (callbackId) => {
          Promise.resolve().then(() => {
            /** @type {any} */ (globalThis.window).__ASBUILDO_ON_ANDROID_EVENT__(
              'ble-connect-result',
              { callbackId, ok: false, error: 'GATT status 133' }
            );
          });
        },
        disconnectBle: () => {},
      },
    });

    const installed = await tauriDownloadAndInstallOtaApk({
      sha256: 'd'.repeat(64),
      versionCode: 20103,
    });
    assert.equal(installed.ok, true);
    assert.equal(installed.launched, true);

    const printed = await tauriPresentIllustratedReport('Sala', '<html></html>');
    assert.deepEqual(printed, { ok: true, printed: 'Sala' });

    const laser = createTauriNativeLaserAdapter({ localStorage: makeMockStorage() });
    await assert.rejects(
      () =>
        laser.connect({
          uuid: 'u123456',
          localKey: '0123456789abcdef',
          deviceId: 'dev_1',
        }),
      /GATT status 133/
    );
    /** @type {any} */ (globalThis.window).__ASBUILDO_ON_ANDROID_EVENT__('ble-notify', {
      base64: 'AAEC',
    });
    /** @type {any} */ (globalThis.window).__ASBUILDO_ON_ANDROID_EVENT__('ble-disconnected', {});
    await new Promise((r) => setTimeout(r, 15));
    assert.ok(bleInvokes.includes('asbuildo_ble_feed_raw_notify'));
    assert.ok(bleInvokes.includes('asbuildo_ble_notify_raw_disconnected'));
  });
});
