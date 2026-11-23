import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAndroidSafeInsets,
  base64ToUint8,
  bootstrapTauriNativeRuntime,
  createTauriNativeLaserAdapter,
  flushNativeStorageQueue,
  isAndroidNativeApk,
  isTauriNativeRuntime,
  resetTauriBridgeStateForTests,
  syncAndroidSafeInsets,
  tauriDownloadAndInstallOtaApk,
  tauriNativeFetch,
  tauriToggleFullscreen,
  tauriWipeAllLocalData,
  uint8ToBase64,
} from '../js/app/adapters/tauriNativeBridge.js';
import { normalizeAcquisition } from '../js/domain/measurementAcquisition.js';

function makeMockStorage() {
  /** @type {Record<string, string>} */
  const data = {};
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
    removeItem: (k) => {
      delete data[k];
    },
    clear: () => {
      for (const k of Object.keys(data)) delete data[k];
    },
    key: (i) => Object.keys(data)[i] ?? null,
    get length() {
      return Object.keys(data).length;
    },
  };
}

describe('Ponte Nativa Tauri v2 (Windows .exe + Android .apk)', () => {
  const prevWindow = globalThis.window;

  afterEach(() => {
    if (prevWindow === undefined) {
      delete (/** @type {any} */ (globalThis).window);
    } else {
      globalThis.window = prevWindow;
    }
  });

  it('codifica e decodifica payloads binários base64 de forma exata', () => {
    const sample = new Uint8Array([0, 1, 2, 118, 127, 128, 254, 255]);
    const encoded = uint8ToBase64(sample);
    const decoded = base64ToUint8(encoded);
    assert.deepEqual(Array.from(decoded), Array.from(sample));
  });

  it('tauriNativeFetch roteia /api/* via comando Rust sem enviar cabeçalhos CORS de navegador', async () => {
    /** @type {any[]} */
    const invoked = [];
    globalThis.window = /** @type {any} */ ({
      __TAURI__: {
        core: {
          invoke: async (cmd, args) => {
            invoked.push({ cmd, args });
            const jsonBytes = new TextEncoder().encode(
              JSON.stringify({ ok: true, app: 'asbuildo', version: '2.1.0' })
            );
            return {
              status: 200,
              ok: true,
              headers: { 'content-type': 'application/json; charset=utf-8' },
              bodyBase64: uint8ToBase64(jsonBytes),
            };
          },
        },
      },
    });

    assert.equal(isTauriNativeRuntime(), true);
    assert.equal(isAndroidNativeApk(), false);

    const res = await tauriNativeFetch('/api/sync/status', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Asbuildo-Sync-Token': 'secret_sync_token_1234',
      },
      body: JSON.stringify({ probe: 1 }),
    });
    assert.equal(res.status, 200);
    const parsed = await res.json();
    assert.equal(parsed.ok, true);
    assert.equal(invoked.length, 1);
    assert.equal(invoked[0].cmd, 'asbuildo_http_request');
    assert.equal(invoked[0].args.request.url, '/api/sync/status');
    assert.equal(invoked[0].args.request.method, 'POST');
  });

  it('createTauriNativeLaserAdapter preserva o contrato de BLE da trena D9 Pro via eventos Rust', async () => {
    /** @type {Record<string, Function>} */
    const listeners = {};
    /** @type {string[]} */
    const calls = [];

    globalThis.window = /** @type {any} */ ({
      __TAURI__: {
        core: {
          invoke: async (cmd, args) => {
            calls.push(cmd);
            if (cmd === 'asbuildo_ble_resolve_credentials') {
              return {
                uuid: 'd9-uuid-01',
                localKey: 'key1234567890abc',
                deviceId: 'dev_d9_pro_01',
                address: 'AA:BB:CC:11:22:33',
                configured: true,
              };
            }
            if (cmd === 'asbuildo_ble_connect') {
              return {
                connected: true,
                observedLaserState: 'unknown',
                unitRaw: 118,
                firmware: '4.2',
                protocol: '3.3',
                hardware: '1.0',
                connectionEpoch: 'epoch_rust_01',
                requiresReconnect: false,
                acquisitionPhase: 'idle',
                capabilities: {
                  receiveDistance: 'verified',
                  setLaserEmission: 'unverified',
                  triggerSingleMeasure: 'verified',
                  remoteReference: 'unverified',
                  protocolProfileId: 'd9-tuya-4.2-3.3-1.0',
                  evidenceId: 'd9-field-2026-09-13-ten-cycles',
                },
              };
            }
            if (cmd === 'asbuildo_ble_trigger_single_measure') {
              return {
                ok: true,
                mm: 3450,
                eventId: 'epoch_rust_01:12:32769',
                connectionEpoch: 'epoch_rust_01',
                frameSeq: 12,
                receivedAt: '2026-11-22T18:00:01.250Z',
                unitEvidence: {
                  dpId: 9,
                  rawValue: 3450,
                  dp8Raw: 0,
                  canonicalUnit: 'mm',
                },
                operationId: args.operationId,
                trigger: 'app',
                correlation: 'verified-cycle',
                protocolProfileId: 'd9-tuya-4.2-3.3-1.0',
                capabilityEvidenceId: 'd9-field-2026-09-13-ten-cycles',
                firmware: '4.2',
                instrumentModel: 'Mileseey D9 Pro',
              };
            }
            return { ok: true };
          },
        },
        event: {
          listen: async (eventName, fn) => {
            listeners[eventName] = fn;
            return () => {
              delete listeners[eventName];
            };
          },
        },
      },
    });

    const storage = makeMockStorage();
    const laser = createTauriNativeLaserAdapter({ localStorage: /** @type {any} */ (storage) });
    assert.equal(laser.isAvailable(), true);
    assert.equal(laser.isConnected(), false);

    const creds = await laser.resolveCredentials();
    assert.ok(creds);
    assert.equal(creds.uuid, 'd9-uuid-01');

    await laser.connect(creds);
    assert.equal(laser.isConnected(), true);
    assert.equal(laser.getCapabilities().triggerSingleMeasure, 'verified');

    /** @type {any[]} */
    const measures = [];
    const unsub = laser.subscribeMeasures((r) => measures.push(r));
    listeners['asbuildo://ble-reading']?.({
      payload: {
        ok: true,
        mm: 2785,
        eventId: 'epoch_rust_01:4:32769',
        connectionEpoch: 'epoch_rust_01',
        frameSeq: 4,
        trigger: 'unknown',
        classification: 'measurement',
        receivedAt: '2026-11-22T18:00:00.125Z',
        unitEvidence: {
          dpId: 9,
          rawValue: 2785,
          dp8Raw: 0,
          canonicalUnit: 'mm',
        },
      },
    });
    assert.equal(measures.length, 1);
    assert.equal(measures[0].mm, 2785);
    const passiveAcq = normalizeAcquisition(
      {
        schemaVersion: 1,
        collectionRevisionId: 'rev_passive_01',
        sampleMode: 'repeat',
        samples: [
          {
            slot: 'reading1',
            mm: measures[0].mm,
            transport: 'tuya-ble',
            trigger: measures[0].trigger,
            appliedAt: '2026-11-22T18:00:00.200Z',
            eventId: measures[0].eventId,
            receivedAt: measures[0].receivedAt,
            frameSeq: measures[0].frameSeq,
            connectionEpoch: measures[0].connectionEpoch,
            unitEvidence: measures[0].unitEvidence,
            reference: { mode: 'rear', source: 'userConfirmed', confirmedAt: null },
          },
        ],
      },
      { reading1: 2785 }
    );
    assert.equal(passiveAcq?.samples[0].mm, 2785);
    unsub();

    const remote = await laser.triggerSingleMeasure({ operationId: 'op_wall_1' });
    assert.equal(remote.mm, 3450);
    assert.equal(remote.correlation, 'verified-cycle');
    const remoteAcq = normalizeAcquisition(
      {
        schemaVersion: 1,
        collectionRevisionId: 'rev_remote_01',
        sampleMode: 'repeat',
        samples: [
          {
            slot: 'reading1',
            mm: remote.mm,
            transport: 'tuya-ble',
            trigger: remote.trigger,
            appliedAt: '2026-11-22T18:00:01.300Z',
            eventId: remote.eventId,
            receivedAt: remote.receivedAt,
            frameSeq: remote.frameSeq,
            connectionEpoch: remote.connectionEpoch,
            unitEvidence: remote.unitEvidence,
            operationId: remote.operationId,
            correlation: remote.correlation,
            protocolProfileId: remote.protocolProfileId,
            capabilityEvidenceId: remote.capabilityEvidenceId,
            firmware: remote.firmware,
            instrumentModel: remote.instrumentModel,
            reference: { mode: 'rear', source: 'userConfirmed', confirmedAt: null },
          },
        ],
      },
      { reading1: 3450 }
    );
    assert.equal(remoteAcq?.samples[0].correlation, 'verified-cycle');

    await laser.disconnect();
    assert.equal(laser.isConnected(), false);
    assert.ok(calls.includes('asbuildo_ble_disconnect'));
  });

  it('sincroniza insets do recorte da câmera (S23 Ultra) e alterna fullscreen nativo', async () => {
    /** @type {Record<string, string>} */
    const cssProps = {};
    const prevDocument = globalThis.document;
    globalThis.document = /** @type {any} */ ({
      documentElement: {
        dataset: {},
        style: {
          setProperty: (k, v) => {
            cssProps[k] = v;
          },
        },
      },
    });

    try {
      let enforcedCount = 0;
      globalThis.window = /** @type {any} */ ({
        devicePixelRatio: 3.375,
        __TAURI__: {
          core: {
            invoke: async (cmd, args) => {
              if (cmd === 'asbuildo_toggle_fullscreen') {
                return args.force ?? true;
              }
              return { ok: true };
            },
          },
        },
        __ASBUILDO_ANDROID__: {
          enforceFullscreen: () => {
            enforcedCount += 1;
          },
          getSafeInsetsJson: () =>
            JSON.stringify({
              topPx: 98,
              bottomPx: 0,
              leftPx: 0,
              rightPx: 0,
              density: 3.375,
            }),
        },
      });

      const applied = syncAndroidSafeInsets();
      assert.deepEqual(applied, { top: 30, bottom: 0, left: 0, right: 0 });
      assert.equal(cssProps['--native-safe-top'], '30px');
      assert.equal(cssProps['--native-safe-bottom'], '0px');
      assert.equal(enforcedCount, 1);

      const landscape = applyAndroidSafeInsets({
        topPx: 0,
        bottomPx: 0,
        leftPx: 98,
        rightPx: 0,
        density: 3.375,
      });
      assert.deepEqual(landscape, { top: 0, bottom: 0, left: 30, right: 0 });
      assert.equal(cssProps['--native-safe-left'], '30px');

      const androidFull = await tauriToggleFullscreen();
      assert.equal(androidFull, true);
      assert.equal(enforcedCount, 2);

      delete (/** @type {any} */ (globalThis.window).__ASBUILDO_ANDROID__);
      const winFull = await tauriToggleFullscreen(false);
      assert.equal(winFull, false);
    } finally {
      if (prevDocument === undefined) {
        delete (/** @type {any} */ (globalThis).document);
      } else {
        globalThis.document = prevDocument;
      }
    }
  });

  it('serializa mutações NativeLocalStore em fila FIFO e trata kv_store.json como fonte de verdade', async () => {
    resetTauriBridgeStateForTests();
    const prevLocalStorage = globalThis.localStorage;
    /** @type {string[]} */
    const order = [];

    class FakeStorage {
      constructor() {
        /** @type {Record<string, string>} */
        this._m = {
          asbuildo_stale: 'stale_browser_value',
          asbuildo_only_web: 'migrate_me',
        };
      }
      getItem(k) {
        return Object.prototype.hasOwnProperty.call(this._m, k) ? this._m[k] : null;
      }
      setItem(k, v) {
        this._m[String(k)] = String(v);
      }
      removeItem(k) {
        delete this._m[String(k)];
      }
      clear() {
        this._m = {};
      }
      key(i) {
        return Object.keys(this._m)[i] ?? null;
      }
      get length() {
        return Object.keys(this._m).length;
      }
    }

    const fakeLs = new FakeStorage();
    globalThis.localStorage = /** @type {any} */ (fakeLs);
    globalThis.window = /** @type {any} */ ({
      localStorage: fakeLs,
      addEventListener: () => {},
      __TAURI__: {
        core: {
          invoke: async (cmd, args) => {
            if (cmd === 'asbuildo_storage_bootstrap') {
              return { asbuildo_stale: 'authoritative_rust_value' };
            }
            if (cmd === 'asbuildo_get_native_config') {
              return {
                server_url: 'https://seu-servidor.tailnet.ts.net',
                sync_token: 'tok_from_rust_123456',
              };
            }
            if (cmd === 'asbuildo_storage_set' && args.value === 'v1') {
              await new Promise((r) => setTimeout(r, 25));
            }
            order.push(`${cmd}:${args?.key || ''}:${args?.value || ''}`);
            return { ok: true };
          },
        },
      },
    });

    try {
      await bootstrapTauriNativeRuntime();
      assert.equal(fakeLs.getItem('asbuildo_stale'), 'authoritative_rust_value');
      assert.equal(fakeLs.getItem('asbuildo_sync_token_v1'), 'tok_from_rust_123456');

      fakeLs.setItem('asbuildo_sess_1', 'v1');
      fakeLs.setItem('asbuildo_sess_1', 'v2');
      fakeLs.removeItem('asbuildo_sess_1');
      await tauriWipeAllLocalData();
      await flushNativeStorageQueue();

      const tail = order.slice(-4);
      assert.deepEqual(tail, [
        'asbuildo_storage_set:asbuildo_sess_1:v1',
        'asbuildo_storage_set:asbuildo_sess_1:v2',
        'asbuildo_storage_remove:asbuildo_sess_1:',
        'asbuildo_privacy_wipe_all::',
      ]);
    } finally {
      resetTauriBridgeStateForTests();
      if (prevLocalStorage === undefined) {
        delete (/** @type {any} */ (globalThis).localStorage);
      } else {
        globalThis.localStorage = prevLocalStorage;
      }
    }
  });

  it('tauriNativeFetch respeita cancelamento imediato via AbortSignal em voo', async () => {
    globalThis.window = /** @type {any} */ ({
      __TAURI__: {
        core: {
          invoke: () => new Promise(() => {}),
        },
      },
    });
    const ac = new AbortController();
    const p = tauriNativeFetch('/api/sync/status', { signal: ac.signal });
    setTimeout(() => ac.abort(), 15);
    await assert.rejects(p, (err) => err?.name === 'AbortError');
  });

  it('tauriDownloadAndInstallOtaApk fixa hash/versionCode contra TOCTOU e envia assinante ao Android', async () => {
    /** @type {any[]} */
    const calls = [];
    globalThis.window = /** @type {any} */ ({
      __TAURI__: {
        core: {
          invoke: async (cmd, args) => {
            calls.push({ cmd, args });
            return {
              fileName: 'asbuildo-2.2.0.apk',
              fullPath: '/cache/ota/asbuildo-2.2.0.apk',
              versionName: '2.2.0',
              versionCode: 20200,
              sizeBytes: 1024,
              sha256: 'a'.repeat(64),
              signerSha256: 'BB'.repeat(32),
            };
          },
        },
      },
      __ASBUILDO_ANDROID__: {
        installStagedOtaApk: (fileName, sha256, signerSha256, versionCode) => {
          calls.push({ androidInstall: { fileName, sha256, signerSha256, versionCode } });
          return JSON.stringify({ ok: true });
        },
      },
    });

    const out = await tauriDownloadAndInstallOtaApk({
      sha256: 'a'.repeat(64),
      versionCode: 20200,
    });
    assert.equal(out.ok, true);
    assert.deepEqual(calls[0], {
      cmd: 'asbuildo_ota_stage_apk',
      args: { expectedSha256: 'a'.repeat(64), expectedVersionCode: 20200 },
    });
    assert.deepEqual(calls[1], {
      androidInstall: {
        fileName: 'asbuildo-2.2.0.apk',
        sha256: 'a'.repeat(64),
        signerSha256: 'BB'.repeat(32),
        versionCode: 20200,
      },
    });
  });
});
