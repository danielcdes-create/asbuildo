import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bootstrapTauriNativeRuntime,
  flushNativeStorageQueue,
  resetTauriBridgeStateForTests,
} from '../js/app/adapters/tauriNativeBridge.js';
import {
  clearAllAsbuildoData,
  grantAiPhotoConsent,
  hasAiPhotoConsent,
} from '../js/domain/privacy.js';
import { loadSessionById, loadLibrary, saveSessionToLibrary } from '../js/domain/sessionLibrary.js';
import { createSession } from '../js/domain/session.js';
test('ASB-26: limpeza do cache da WebView com e sem quota', async () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    for (const quota of [false, true]) {
      resetTauriBridgeStateForTests();
      class FakeStorage {
        data = new Map();
        getItem(key) {
          return this.data.get(key) ?? null;
        }
        setItem(key, value) {
          if (quota)
            throw new globalThis.DOMException('Simulated full WebView', 'QuotaExceededError');
          this.data.set(key, String(value));
        }
        removeItem(key) {
          this.data.delete(key);
        }
        clear() {
          this.data.clear();
        }
        key(i) {
          return [...this.data.keys()][i] ?? null;
        }
        get length() {
          return this.data.size;
        }
      }
      let wipes = 0;
      const native = new Map();
      const invoke = async (cmd, args) => {
        if (cmd === 'asbuildo_storage_bootstrap') return Object.fromEntries(native);
        if (cmd === 'asbuildo_get_native_config') return { hasSyncToken: false };
        if (cmd === 'asbuildo_storage_set') native.set(args.key, args.value);
        else if (cmd === 'asbuildo_storage_remove') native.delete(args.key);
        else if (cmd === 'asbuildo_privacy_wipe_all') {
          native.clear();
          wipes++;
        } else throw Error('unexpected command ' + cmd);
        return { ok: true };
      };
      const local = new FakeStorage();
      globalThis.localStorage = local;
      globalThis.window = {
        localStorage: local,
        addEventListener() {},
        __TAURI__: { core: { invoke } },
      };
      await bootstrapTauriNativeRuntime();
      const session = { ...createSession(), roomName: 'Comodo sintetico 421' };
      const saved = saveSessionToLibrary(session, local);
      assert.equal(saved.ok, true);
      assert.equal(grantAiPhotoConsent(local).ok, true);
      await flushNativeStorageQueue();
      const read = () => ({
        nativeKeys: native.size,
        webKeys: local.length,
        hasConsent: hasAiPhotoConsent(local),
        libraryEntries: loadLibrary(local).entries.length,
        room: loadSessionById(session.id, local)?.roomName ?? null,
      });
      const before = read();
      assert.equal(before.room, session.roomName);
      assert.equal(before.hasConsent, true);
      assert.ok(before.nativeKeys > 0);
      const result = await clearAllAsbuildoData({
        local,
        session: null,
        cacheStorage: null,
        serviceWorker: null,
      });
      await flushNativeStorageQueue();
      const after = read();
      assert.equal(wipes, 1);
      assert.equal(result.complete, true);
      assert.equal(after.nativeKeys, 0);
      assert.equal(after.webKeys, 0);
      assert.equal(after.hasConsent, false);
      assert.equal(after.room, null);
    }
  } finally {
    resetTauriBridgeStateForTests();
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});
