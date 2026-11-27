/**
 * D-S5 S2/S3: token localStorage (migra sessionStorage legado), merge pull,
 * roundtrip adapter+controller.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  loadSyncToken,
  saveSyncToken,
  applyPulledSession,
  markSessionDeleted,
  loadDeletedSessionIds,
  unmarkSessionDeleted,
  SYNC_TOKEN_STORAGE_KEY,
} from '../js/domain/sessionSync.js';
import {
  createSession,
  recordTripleMeasure,
  setDesignMeasure,
  setBasicDescription,
} from '../js/domain/session.js';
import { createAppStore } from '../js/app/store.js';
import { createStorageAdapter } from '../js/app/adapters/storageAdapter.js';
import { createNetworkAdapter } from '../js/app/adapters/networkAdapter.js';
import { createLibraryController } from '../js/app/controllers/libraryController.js';
import { createAppContext } from '../js/app/createAppContext.js';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { createSyncStore } from '../scripts/sync-store.mjs';
import { ensureScope, ensureSettings } from '../js/app/sessionHelpers.js';
import { pushSessionSnapshot } from '../js/domain/sessionHistory.js';
import { createCustomProfilesAdapter } from '../js/app/adapters/customProfilesAdapter.js';

const TOKEN = 'asbuildo-sync-test-token';

function mockStorage() {
  /** @type {Record<string, string>} */
  const map = {};
  return {
    getItem: (k) => (k in map ? map[k] : null),
    setItem: (k, v) => {
      map[k] = String(v);
    },
    removeItem: (k) => {
      delete map[k];
    },
    clear: () => {
      for (const k of Object.keys(map)) delete map[k];
    },
    key: (i) => Object.keys(map)[i] ?? null,
    get length() {
      return Object.keys(map).length;
    },
  };
}

describe('sessionSync token helpers', () => {
  it('lápides de cômodo apagado persistem e o pull não deve reusar o id', () => {
    const store = mockStorage();
    assert.deepEqual(loadDeletedSessionIds(store), []);
    assert.equal(markSessionDeleted('sess_dead_1', store).ok, true);
    assert.deepEqual(loadDeletedSessionIds(store), ['sess_dead_1']);
    markSessionDeleted('sess_dead_2', store);
    assert.ok(loadDeletedSessionIds(store).includes('sess_dead_1'));
    assert.ok(loadDeletedSessionIds(store).includes('sess_dead_2'));
    unmarkSessionDeleted('sess_dead_1', store);
    assert.deepEqual(loadDeletedSessionIds(store), ['sess_dead_2']);
  });

  it('grava e lê o token no storage persistente; vazio remove a chave', () => {
    const store = mockStorage();
    assert.equal(loadSyncToken(store), '');
    assert.equal(saveSyncToken(TOKEN, store).ok, true);
    assert.equal(store.getItem(SYNC_TOKEN_STORAGE_KEY), TOKEN);
    assert.equal(loadSyncToken(store), TOKEN);
    assert.equal(saveSyncToken('', store).ok, true);
    assert.equal(store.getItem(SYNC_TOKEN_STORAGE_KEY), null);
  });

  it('migra token legado de sessionStorage para localStorage (WebAPK da oficina)', () => {
    const local = mockStorage();
    const session = mockStorage();
    session.setItem(SYNC_TOKEN_STORAGE_KEY, TOKEN);
    const prevL = globalThis.localStorage;
    const prevS = globalThis.sessionStorage;
    Object.defineProperty(globalThis, 'localStorage', { value: local, configurable: true });
    Object.defineProperty(globalThis, 'sessionStorage', { value: session, configurable: true });
    try {
      const setItem = local.setItem;
      local.setItem = () => {
        throw new Error('quota');
      };
      assert.equal(loadSyncToken(), TOKEN);
      assert.equal(local.getItem(SYNC_TOKEN_STORAGE_KEY), null);
      assert.equal(session.getItem(SYNC_TOKEN_STORAGE_KEY), TOKEN);

      local.setItem = setItem;
      assert.equal(loadSyncToken(), TOKEN);
      assert.equal(local.getItem(SYNC_TOKEN_STORAGE_KEY), TOKEN);
      assert.equal(session.getItem(SYNC_TOKEN_STORAGE_KEY), null);
    } finally {
      if (prevL === undefined) delete globalThis.localStorage;
      else Object.defineProperty(globalThis, 'localStorage', { value: prevL, configurable: true });
      if (prevS === undefined) delete globalThis.sessionStorage;
      else
        Object.defineProperty(globalThis, 'sessionStorage', { value: prevS, configurable: true });
    }
  });

  it('createAppContext grava o token no localStorage injetado (PC e WebAPK)', () => {
    const local = mockStorage();
    const ctx = createAppContext({ localStorage: local });
    assert.equal(ctx.library.saveSyncToken(TOKEN).ok, true);
    assert.equal(local.getItem(SYNC_TOKEN_STORAGE_KEY), TOKEN);
    assert.equal(ctx.library.loadSyncToken(), TOKEN);
  });
});

describe('applyPulledSession', () => {
  it('mode new devolve a sessão remota; merge une medidas e preserva designMm', () => {
    let local = setBasicDescription(createSession(), 'Local');
    local = recordTripleMeasure(local, 'wall_1_length', 3000, 3000, 3000).session;
    local = setDesignMeasure(local, 'wall_1_length', 2950);

    let remote = setBasicDescription(createSession(), 'Remoto');
    remote = recordTripleMeasure(remote, 'door_1_width', 800, 801, 800).session;
    remote = setDesignMeasure(remote, 'door_1_width', 810);

    const asNew = applyPulledSession(local, remote, 'new');
    assert.equal(asNew.session.id, remote.id);
    assert.equal(asNew.merge, null);

    const merged = applyPulledSession(local, remote, 'merge');
    assert.equal(merged.session.id, local.id);
    assert.equal(merged.session.measures.wall_1_length.asBuiltMm, 3000);
    assert.equal(merged.session.measures.wall_1_length.designMm, 2950);
    assert.equal(
      merged.session.measures.door_1_width.asBuiltMm,
      remote.measures.door_1_width.asBuiltMm
    );
    assert.equal(merged.session.measures.door_1_width.designMm, 810);
  });
});

describe('libraryController push/pull contra /api/sync', () => {
  /** @type {string} */
  let tmpRoot;
  /** @type {import('node:http').Server} */
  let server;
  /** @type {string} */
  let origin;

  before(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'asbuildo-sync-ctl-'));
    const syncStore = createSyncStore(tmpRoot);
    server = createAsbuildoServer({
      lanMode: false,
      syncToken: TOKEN,
      syncStore,
    });
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    origin = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    if (server?.listening) {
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  function makeController() {
    const local = mockStorage();
    const tokenStore = mockStorage();
    saveSyncToken(TOKEN, tokenStore);
    const storage = createStorageAdapter({ local });
    const store = createAppStore();
    const network = createNetworkAdapter({
      fetch: (url, init) => fetch(new URL(String(url), origin), init),
    });
    const customProfiles = createCustomProfilesAdapter({ local });
    const library = createLibraryController(store, {
      storage,
      files: {
        downloadSessionFile: async () => ({ ok: true }),
        readTextFile: async () => ({ ok: false }),
        parseSessionFile: () => ({ ok: false }),
      },
      network,
      customProfiles,
      sessionStorage: tokenStore,
      ensureSession: (s) => ensureScope(ensureSettings(s)),
      restoreStepIndex: () => {},
      confirm: async () => true,
      onlineSyncDelayMs: -1,
    });
    return { library, store, storage, local, customProfiles };
  }

  it('push sem mídia + pull como novo + pull merge preserva medidas', async () => {
    const a = makeController();
    let session = setBasicDescription(createSession(), 'PC A');
    session = recordTripleMeasure(session, 'wall_1_length', 3100, 3100, 3100).session;
    session = setDesignMeasure(session, 'wall_1_length', 3000);
    a.storage.saveSessionToLibrary(session);
    a.store.setState({ session, library: a.storage.loadLibrary() });

    const pushed = await a.library.pushActiveToSync({ includePhoto: false });
    assert.equal(pushed.ok, true, pushed.error);
    assert.equal(pushed.id, session.id);

    const status = await a.library.fetchSyncStatus();
    assert.equal(status.ok, true);
    assert.equal(status.syncEnabled, true);
    assert.equal(status.entryCount, 1);

    const b = makeController();
    let localB = setBasicDescription(createSession(), 'Tablet B');
    localB = recordTripleMeasure(localB, 'door_1_width', 900, 900, 900).session;
    b.storage.saveSessionToLibrary(localB);
    b.store.setState({ session: localB, library: b.storage.loadLibrary() });

    const asNew = await b.library.pullFromSync({ mode: 'new', remoteId: session.id });
    assert.equal(asNew.ok, true, asNew.error);
    assert.notEqual(asNew.id, session.id);
    assert.equal(b.store.getState().session.measures.wall_1_length.asBuiltMm, 3100);
    assert.equal(b.store.getState().session.measures.wall_1_length.designMm, 3000);

    const c = makeController();
    let localC = setBasicDescription(createSession(), 'Tablet C');
    localC = recordTripleMeasure(localC, 'door_1_width', 900, 900, 900).session;
    c.storage.saveSessionToLibrary(localC);
    c.store.setState({ session: localC, library: c.storage.loadLibrary() });
    const merged = await c.library.pullFromSync({ mode: 'merge', remoteId: session.id });
    assert.equal(merged.ok, true, merged.error);
    const after = c.store.getState().session;
    assert.equal(after.id, localC.id);
    assert.equal(after.measures.door_1_width.asBuiltMm, 900);
    assert.equal(after.measures.wall_1_length.asBuiltMm, 3100);
    assert.equal(after.measures.wall_1_length.designMm, 3000);
  });

  it('sem token o controller recusa push', async () => {
    const local = mockStorage();
    const storage = createStorageAdapter({ local });
    const store = createAppStore({ session: createSession() });
    const library = createLibraryController(store, {
      storage,
      files: { downloadSessionFile: async () => ({ ok: true }) },
      network: createNetworkAdapter({ fetch: async () => new Response('{}') }),
      sessionStorage: mockStorage(),
      ensureSession: (s) => s,
      restoreStepIndex: () => {},
    });
    const r = await library.pushActiveToSync();
    assert.equal(r.ok, false);
    assert.match(r.error, /token/i);
  });

  it('sincroniza sem token manual quando autenticado pela sessão (lanMode + renovação de cookie)', async () => {
    const subRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'asbuildo-sync-sess-'));
    const subStore = createSyncStore(subRoot);
    const subServer = createAsbuildoServer({
      lanMode: true,
      sessionToken: 'vps-session-cookie-secret',
      syncToken: TOKEN,
      syncStore: subStore,
    });
    await new Promise((resolve, reject) => {
      subServer.once('error', reject);
      subServer.listen(0, '127.0.0.1', resolve);
    });
    const subOrigin = `http://127.0.0.1:${subServer.address().port}`;
    let cookieJar = '';
    try {
      const local = mockStorage();
      const emptyTokenStore = mockStorage();
      const storage = createStorageAdapter({ local });
      const store = createAppStore();
      const network = createNetworkAdapter({
        fetch: async (url, init = {}) => {
          const headers = new Headers(init.headers || {});
          if (cookieJar && !headers.has('Cookie')) headers.set('Cookie', cookieJar);
          const res = await fetch(new URL(String(url), subOrigin), { ...init, headers });
          const setCookie = res.headers.get('set-cookie');
          if (setCookie) cookieJar = setCookie.split(';')[0];
          return res;
        },
      });
      const library = createLibraryController(store, {
        storage,
        files: {
          downloadSessionFile: async () => ({ ok: true }),
          readTextFile: async () => ({ ok: false }),
          parseSessionFile: () => ({ ok: false }),
        },
        network,
        sessionStorage: emptyTokenStore,
        ensureSession: (s) => ensureScope(ensureSettings(s)),
        restoreStepIndex: () => {},
        confirm: async () => true,
        onlineSyncDelayMs: -1,
      });
      let session = setBasicDescription(createSession(), 'Celular Tailscale');
      session = recordTripleMeasure(session, 'wall_1_length', 2650, 2650, 2650).session;
      storage.saveSessionToLibrary(session);
      store.setState({ session, library: storage.loadLibrary() });

      const pushed = await library.pushActiveToSync({ includePhoto: false });
      assert.equal(pushed.ok, true, pushed.error);
      const status = await library.fetchSyncStatus();
      assert.equal(status.ok, true);
      assert.equal(status.sessionAuth, true);
      assert.equal(status.entryCount, 1);
    } finally {
      await new Promise((resolve) => subServer.close(() => resolve()));
      await fs.rm(subRoot, { recursive: true, force: true });
    }
  });

  it('syncOnlineNow envia o ativo e puxa cômodos ausentes com o mesmo id', async () => {
    const a = makeController();
    let session = setBasicDescription(createSession(), 'Obra Atlas');
    session = recordTripleMeasure(session, 'wall_1_length', 2800, 2800, 2800).session;
    a.storage.saveSessionToLibrary(session);
    a.store.setState({ session, library: a.storage.loadLibrary() });
    const pushed = await a.library.syncOnlineNow();
    assert.equal(pushed.ok, true, pushed.error);
    assert.ok(pushed.pushed >= 1);

    const b = makeController();
    const empty = createSession();
    b.storage.saveSessionToLibrary(empty);
    b.store.setState({ session: empty, library: b.storage.loadLibrary() });
    const pulled = await b.library.syncOnlineNow();
    assert.equal(pulled.ok, true, pulled.error);
    assert.ok(pulled.pulled >= 1);
    const lib = b.storage.loadLibrary();
    assert.ok(lib.entries.some((e) => e.id === session.id));
    const remote = b.storage.loadSessionById(session.id);
    assert.equal(remote.measures.wall_1_length.asBuiltMm, 2800);
    assert.equal(b.store.getState().session.id, empty.id);
    assert.equal(lib.activeId, empty.id);
  });

  it('excluir cômodo apaga no store remoto e o syncOnlineNow não ressuscita', async () => {
    const a = makeController();
    let session = setBasicDescription(createSession(), 'Vai sumir');
    session = recordTripleMeasure(session, 'wall_1_length', 1111, 1111, 1111).session;
    a.storage.saveSessionToLibrary(session);
    a.store.setState({ session, library: a.storage.loadLibrary() });
    const pushed = await a.library.syncOnlineNow();
    assert.equal(pushed.ok, true, pushed.error);

    const listed = await a.library.fetchSyncLibrary();
    assert.ok(listed.library.entries.some((e) => e.id === session.id));

    a.library.deleteLibraryEntry(session.id);
    assert.equal(
      a.storage.loadLibrary().entries.some((e) => e.id === session.id),
      false
    );

    const afterDelete = await a.library.syncOnlineNow();
    assert.equal(afterDelete.ok, true, afterDelete.error);
    assert.equal(
      a.storage.loadLibrary().entries.some((e) => e.id === session.id),
      false,
      'pull não pode devolver o cômodo apagado'
    );
    const remoteLib = await a.library.fetchSyncLibrary();
    assert.equal(
      remoteLib.library.entries.some((e) => e.id === session.id),
      false,
      'Atlas/disco deve ter DELETE do cômodo'
    );
  });

  it('syncOnlineNow sobe snapshot de recuperação e perfil custom', async () => {
    const a = makeController();
    let session = setBasicDescription(createSession(), 'Snap sync');
    session = recordTripleMeasure(session, 'wall_1_length', 2500, 2500, 2500).session;
    a.storage.saveSessionToLibrary(session);
    a.store.setState({ session, library: a.storage.loadLibrary() });
    const snap = pushSessionSnapshot(session, { reason: 'manual', store: a.local });
    assert.equal(snap.ok, true);
    a.customProfiles.save({
      id: 'sync_office',
      label: 'Escritório sync',
      modules: ['core', 'door'],
    });
    const pushed = await a.library.syncOnlineNow();
    assert.equal(pushed.ok, true, pushed.error);

    const b = makeController();
    const empty = createSession();
    b.storage.saveSessionToLibrary(empty);
    b.store.setState({ session: empty, library: b.storage.loadLibrary() });
    const pulled = await b.library.syncOnlineNow();
    assert.equal(pulled.ok, true, pulled.error);
    const snaps = b.storage.listSessionSnapshots();
    assert.ok(snaps.some((s) => s.id === snap.snapshot.id));
    const profiles = b.customProfiles.list();
    assert.ok(profiles.some((p) => p.id === 'custom:sync_office'));
  });
});
