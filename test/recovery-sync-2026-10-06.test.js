/**
 * Recovery contracts for SP01-SP08. Assertions describe repaired behavior;
 * unresolved product defects fail normally, without skip/todo or inverted checks.
 * localStorage/network fixtures are synthetic. Photo scenarios use real Chromium
 * IndexedDB and PNGs captured by the shipped photo controller. No .env, Atlas,
 * AI provider, installed browser profile or historical audit file is read.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createSession, setRoomName } from '../js/domain/session.js';
import { buildSessionFile } from '../js/domain/sessionFile.js';
import { createStorageAdapter } from '../js/app/adapters/storageAdapter.js';
import { createLibraryController } from '../js/app/controllers/libraryController.js';
import { createAppStore } from '../js/app/store.js';
import { createNetworkAdapter } from '../js/app/adapters/networkAdapter.js';
import {
  pushSessionSnapshot,
  listSessionSnapshots,
  SNAPSHOTS_KEY,
} from '../js/domain/sessionHistory.js';
import { LIBRARY_KEY, sessionStorageKey, writeSessionBody } from '../js/domain/sessionLibrary.js';
import {
  loadDeletedSessionIds,
  saveSyncToken,
  markSessionDeleted,
  SYNC_DELETED_SESSIONS_KEY,
  SYNC_PENDING_DELETIONS_KEY,
  SYNC_DELETED_MEDIA_KEY,
} from '../js/domain/sessionSync.js';
import { createSyncStore } from '../scripts/sync-store.mjs';
import { createMongoStore } from '../scripts/mongo-store.mjs';

const TOKEN = 'synthetic-recovery-sync-token-2026';
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const nextTurn = () => new Promise((resolve) => setTimeout(resolve, 0));
function memory() {
  const values = new Map();
  return {
    rejectRemoval: false,
    rejectIndex: false,
    getItem: (key) => values.get(key) ?? null,
    setItem(key, value) {
      if (this.rejectIndex && key === LIBRARY_KEY) throw new Error('SYNTHETIC_INDEX_FAILURE');
      values.set(key, String(value));
    },
    removeItem(key) {
      if (this.rejectRemoval && key.startsWith('asbuildo_sess_'))
        throw new Error('SYNTHETIC_REMOVE_FAILURE');
      values.delete(key);
    },
    key: (index) => [...values.keys()][index] ?? null,
    get length() {
      return values.size;
    },
  };
}
function client(session = setRoomName(createSession(), 'Recovery fixture'), opts = {}) {
  const local = opts.local || memory(),
    tokenStore = opts.tokenStore || memory();
  saveSyncToken(TOKEN, tokenStore);
  const storage = createStorageAdapter({ local });
  const saved =
    storage.loadSessionById(session.id) || storage.saveSessionToLibrary(session).session;
  const store = createAppStore({ session: saved, library: storage.loadLibrary() });
  const controller = createLibraryController(store, {
    storage,
    files: {},
    sessionStorage: tokenStore,
    network: {
      fetchSyncStatus: async () => json({ ok: true, syncEnabled: true, entryCount: 0 }),
      fetchSyncLibrary: async () => json({ ok: true, library: { entries: [] } }),
      putSyncSession: async (id) => json({ ok: true, id, serverRevision: 1, entry: { id } }),
      deleteSyncSession: async (id) => json({ ok: true, id }),
      ...opts.network,
    },
    ensureSession: (value) => value,
    restoreStepIndex() {},
    confirm: () => true,
    onlineSyncDelayMs: -1,
  });
  return { local, tokenStore, storage, store, controller };
}
async function diskFixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'asbuildo-recovery-sync-'));
  t.after(async () => {
    const resolved = path.resolve(root),
      parent = path.resolve(os.tmpdir()) + path.sep;
    assert.ok(resolved.startsWith(parent), 'Cleanup must stay in its isolated temporary directory');
    await fs.rm(resolved, { recursive: true, force: true });
  });
  return { root, disk: createSyncStore(root) };
}
function photoMetadataFixture() {
  const session = setRoomName(createSession(), 'Metadata intentionally without bytes');
  const createdAt = '2026-10-06T12:00:00.000Z',
    aid = 'ma_recovery_original',
    pid = 'mp_recovery_photo';
  session.measurementPhotoAssets[aid] = {
    id: aid,
    photoId: pid,
    kind: 'original',
    mime: 'image/png',
    width: 2,
    height: 2,
    byteLength: 64,
    sha256: 'a'.repeat(64),
    createdAt,
  };
  session.measurementPhotos[pid] = {
    id: pid,
    ownerStepId: 'wall_1_length',
    relatedElementId: null,
    relatedWallId: null,
    originalAssetId: aid,
    activeBaseId: aid,
    baseIds: [aid],
    caption: '',
    createdAt,
    version: { vector: { fixture: 1 }, writerId: 'fixture', opId: 'op_fixture' },
    deleted: false,
  };
  return { session, aid };
}

// Static-only server: it serves production JS imports, never starts dev-server,
// initializes a Mongo client, loads credentials or exposes real stored sessions.
const workspace = fileURLToPath(new URL('../', import.meta.url));
let browser, staticServer, baseUrl;
before(async () => {
  staticServer = http.createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url, 'http://localhost').pathname;
      if (pathname === '/') {
        res.setHeader('Content-Type', 'text/html');
        res.end('<!doctype html><html><body>Isolated recovery fixture</body></html>');
        return;
      }
      const target = path.resolve(workspace, '.' + pathname);
      if (
        !pathname.startsWith('/js/') ||
        !target.startsWith(path.join(workspace, 'js') + path.sep)
      ) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.setHeader('Content-Type', 'text/javascript');
      res.end(await fs.readFile(target));
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((resolve, reject) => {
    staticServer.once('error', reject);
    staticServer.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${staticServer.address().port}`;
  browser = await chromium.launch({ headless: true });
});
after(async () => {
  try {
    await browser?.close();
  } finally {
    if (staticServer) {
      staticServer.closeAllConnections();
      await new Promise((resolve) => staticServer.close(resolve));
    }
  }
});
async function photoPage(t) {
  const context = await browser.newContext();
  t.after(() => context.close());
  const page = await context.newPage();
  await page.goto(baseUrl);
  await page.evaluate(async (token) => {
    const { createSession, setRoomName } = await import('/js/domain/session.js');
    const { createStorageAdapter } = await import('/js/app/adapters/storageAdapter.js');
    const { createMeasurementPhotoController } =
      await import('/js/app/controllers/measurementPhotoController.js');
    const { saveSyncToken } = await import('/js/domain/sessionSync.js');
    const storage = createStorageAdapter({ local: localStorage });
    let session = setRoomName(createSession(), 'Real IndexedDB photo');
    const photos = createMeasurementPhotoController({
      getSession: () => session,
      saveSession(next) {
        const saved = storage.saveSessionToLibrary(next);
        if (saved.ok) session = saved.session;
        return saved;
      },
    });
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 4;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#1742a1';
    ctx.fillRect(0, 0, 4, 4);
    const photoId = await photos.capture({
      sessionId: session.id,
      measureId: 'wall_1_length',
      fileName: 'synthetic-4x4.png',
      dataUrl: canvas.toDataURL('image/png'),
    });
    saveSyncToken(token, localStorage);
    globalThis.recoveryFixture = {
      session,
      storage,
      photos,
      photoId,
      aid: session.measurementPhotos[photoId].originalAssetId,
    };
  }, TOKEN);
  return page;
}

test('SP01 first edit after accepted pull survives automatic 409 reconciliation', async () => {
  const remote = setRoomName(createSession(), 'Remote original');
  let puts = 0,
    published;
  const network = createNetworkAdapter({
    fetch: async (url, opts) => {
      if (opts?.method === 'PUT') {
        published = JSON.parse(opts.body);
        puts++;
        return puts === 1
          ? json({ ok: false, code: 'VERSION_CONFLICT', serverRevision: 5 }, 409)
          : json({ ok: true, id: remote.id, serverRevision: 6 });
      }
      if (url === '/api/sync/library')
        return json({ ok: true, library: { entries: [{ id: remote.id }] } });
      return json({ ...buildSessionFile(remote), serverRevision: 5 });
    },
  });
  const c = client(undefined, { network });
  assert.equal((await c.controller.pullMissingFromSync()).ok, true);
  assert.equal(c.controller.openLibrarySession(remote.id).ok, true);
  c.store.setState({ session: setRoomName(c.store.getState().session, 'Independent local edit') });
  assert.equal(c.controller.persist({ online: false }).ok, true);
  const result = await c.controller.pushActiveToSync();
  assert.equal(result.ok, true);
  assert.equal(
    published.session.roomName,
    'Independent local edit',
    '409 must preserve the first independent edit'
  );
  assert.equal(c.store.getState().session.roomName, 'Independent local edit');
});

test('SP01 control acknowledged ancestor preserves independent scalar edits', async () => {
  const base = setRoomName(createSession(), 'Original');
  const remote = { ...base, basicDescription: 'Independent remote description' };
  let puts = 0,
    published;
  const network = createNetworkAdapter({
    fetch: async (_url, opts) => {
      if (opts?.method === 'PUT') {
        published = JSON.parse(opts.body);
        puts++;
        return puts === 2
          ? json({ code: 'VERSION_CONFLICT', serverRevision: 2 }, 409)
          : json({ ok: true, id: base.id, serverRevision: puts });
      }
      return json({ ...buildSessionFile(remote), serverRevision: 2 });
    },
  });
  assert.equal(
    (await network.putSyncSession(base.id, buildSessionFile(base), { token: TOKEN })).ok,
    true
  );
  assert.equal(
    (
      await network.putSyncSession(base.id, buildSessionFile(setRoomName(base, 'Local name')), {
        token: TOKEN,
      })
    ).ok,
    true
  );
  assert.equal(published.session.roomName, 'Local name');
  assert.equal(published.session.basicDescription, 'Independent remote description');
});

test('SP02 snapshot as new copies verified IndexedDB bytes and preserves original', async (t) => {
  const page = await photoPage(t);
  const result = await page.evaluate(async () => {
    const { createLibraryController } = await import('/js/app/controllers/libraryController.js');
    const { createAppStore } = await import('/js/app/store.js');
    const { pushSessionSnapshot } = await import('/js/domain/sessionHistory.js');
    const { sha256Bytes } = await import('/js/app/adapters/measurementMediaAdapter.js');
    const f = globalThis.recoveryFixture,
      store = createAppStore({ session: f.session, library: f.storage.loadLibrary() });
    const snap = pushSessionSnapshot(f.session, { store: localStorage });
    const controller = createLibraryController(store, {
      storage: f.storage,
      files: {},
      confirm: () => true,
      ensureSession: (s) => s,
      restoreStepIndex() {},
      onlineSyncDelayMs: -1,
    });
    const restored = await controller.onRestoreSnapshotAsNew(snap.snapshot.id);
    const copied = await f.photos.media.getAsset(store.getState().session.id, f.aid);
    const original = await f.photos.media.getAsset(f.session.id, f.aid);
    return {
      ok: restored.ok,
      newId: store.getState().session.id,
      oldId: f.session.id,
      copiedHash: copied ? await sha256Bytes(await copied.blob.arrayBuffer()) : null,
      originalHash: await sha256Bytes(await original.blob.arrayBuffer()),
      expectedHash: f.session.measurementPhotoAssets[f.aid].sha256,
    };
  });
  assert.equal(result.ok, true);
  assert.notEqual(result.newId, result.oldId);
  assert.equal(
    result.copiedHash,
    result.expectedHash,
    'Restored identity needs its own verified bytes'
  );
  assert.equal(result.originalHash, result.expectedHash, 'Clone must preserve original bytes');
});

test('SP02 pull as new makes verified assets accessible under the new ID', async (t) => {
  const page = await photoPage(t);
  const result = await page.evaluate(async () => {
    const { createLibraryController } = await import('/js/app/controllers/libraryController.js');
    const { createAppStore } = await import('/js/app/store.js');
    const { createNetworkAdapter } = await import('/js/app/adapters/networkAdapter.js');
    const { buildSessionFile } = await import('/js/domain/sessionFile.js');
    const { sha256Bytes } = await import('/js/app/adapters/measurementMediaAdapter.js');
    const f = globalThis.recoveryFixture,
      store = createAppStore({ session: f.session, library: f.storage.loadLibrary() });
    const network = createNetworkAdapter({
      fetch: async () =>
        new Response(JSON.stringify({ ...buildSessionFile(f.session), serverRevision: 4 })),
    });
    const controller = createLibraryController(store, {
      storage: f.storage,
      files: {},
      network,
      sessionStorage: localStorage,
      ensureSession: (s) => s,
      restoreStepIndex() {},
      onlineSyncDelayMs: -1,
    });
    const pulled = await controller.pullFromSync({ mode: 'new', remoteId: f.session.id });
    const copied = await f.photos.media.getAsset(store.getState().session.id, f.aid);
    const original = await f.photos.media.getAsset(f.session.id, f.aid);
    return {
      ok: pulled.ok,
      newId: store.getState().session.id,
      oldId: f.session.id,
      copiedHash: copied ? await sha256Bytes(await copied.blob.arrayBuffer()) : null,
      originalHash: await sha256Bytes(await original.blob.arrayBuffer()),
      expectedHash: f.session.measurementPhotoAssets[f.aid].sha256,
    };
  });
  assert.equal(result.ok, true);
  assert.notEqual(result.newId, result.oldId);
  assert.equal(result.copiedHash, result.expectedHash);
  assert.equal(result.originalHash, result.expectedHash);
});

test('SP03 metadata-only commit explicitly acknowledges pending image instead of full success', async (t) => {
  const { disk } = await diskFixture(t),
    { session, aid } = photoMetadataFixture();
  const result = await disk.putSession(
    { ...buildSessionFile(session), expectedServerRevision: 0 },
    { mediaSyncMode: 'merge' }
  );
  // Rejecting incomplete metadata is valid. An accepted response may use its
  // envelope, availability, state or missing/pending list to report incomplete
  // bytes; this test does not prescribe the ACK's wire shape.
  if (result.ok === false) return;
  assert.equal(result.ok, true, 'Commit must be accepted or explicitly rejected');
  const incompleteStates = new Set(['pending', 'missing']);
  const identifiesAsset = (value) =>
    value === true ||
    (Array.isArray(value) &&
      value.some((item) => item === aid || item?.id === aid || item?.assetId === aid)) ||
    value?.[aid] === true ||
    incompleteStates.has(value?.[aid]);
  const acknowledgements = [result, result.envelope, result.result, result.state].filter(
    (ack) => ack && typeof ack === 'object'
  );
  const explicitlyIncomplete = acknowledgements.some(
    (ack) =>
      incompleteStates.has(ack.measurementMediaAvailability?.[aid]) ||
      incompleteStates.has(ack.mediaAvailability?.[aid]) ||
      incompleteStates.has(ack.availability?.[aid]) ||
      incompleteStates.has(ack.state) ||
      identifiesAsset(ack.pending) ||
      identifiesAsset(ack.missing) ||
      identifiesAsset(ack.pendingAssets) ||
      identifiesAsset(ack.missingAssets)
  );
  assert.ok(explicitlyIncomplete, 'Accepted metadata is not an ACK of image bytes');
  const stored = await disk.getSession(session.id);
  assert.equal(stored.envelope.measurementMediaAvailability[aid], 'pending');
  assert.ok(stored.envelope.session.measurementPhotoAssets[aid]);
});

test('SP03 asset GET404 becomes explicit pending or an error in the returned session', async (t) => {
  const page = await photoPage(t);
  const result = await page.evaluate(async () => {
    const { createNetworkAdapter } = await import('/js/app/adapters/networkAdapter.js');
    const { buildSessionFile } = await import('/js/domain/sessionFile.js');
    const f = globalThis.recoveryFixture;
    await f.photos.media.clear();
    let assetReads = 0;
    const network = createNetworkAdapter({
      fetch: async (url) => {
        if (url.includes('/measurement-assets/')) {
          assetReads++;
          return new Response('{}', { status: 404 });
        }
        return new Response(
          JSON.stringify({
            ...buildSessionFile(f.session),
            serverRevision: 1,
            measurementMediaAvailability: { [f.aid]: 'committed' },
          })
        );
      },
    });
    const response = await network.fetchSyncSession(f.session.id, { token: 'fixture' });
    const body = await response.json(),
      envelope = body.envelope || body;
    return {
      ok: response.ok,
      availability: envelope.measurementMediaAvailability?.[f.aid],
      referencePreserved: Boolean(envelope.session?.measurementPhotoAssets[f.aid]),
      hasBytes: Boolean(await f.photos.media.getAsset(f.session.id, f.aid)),
      assetReads,
    };
  });
  assert.ok(result.assetReads >= 1, 'Missing image must be fetched; retries are valid');
  assert.equal(result.hasBytes, false);
  assert.ok(
    !result.ok || result.availability === 'pending' || result.availability === 'missing',
    'GET404 cannot retain a committed image claim'
  );
  if (result.ok) assert.equal(result.referencePreserved, true);
});

test('SP03 control staged real PNG bytes become committed with matching hash', async (t) => {
  const page = await photoPage(t),
    { disk } = await diskFixture(t);
  const fixture = await page.evaluate(async () => {
    const { blobToDataUrl } = await import('/js/app/adapters/measurementMediaAdapter.js');
    const f = globalThis.recoveryFixture,
      stored = await f.photos.media.getAsset(f.session.id, f.aid);
    return { session: f.session, aid: f.aid, dataUrl: await blobToDataUrl(stored.blob) };
  });
  const asset = fixture.session.measurementPhotoAssets[fixture.aid];
  assert.equal(
    (
      await disk.putMeasurementAsset(fixture.session.id, fixture.aid, {
        ...asset,
        dataUrl: fixture.dataUrl,
      })
    ).ok,
    true
  );
  assert.equal(
    (await disk.putSession({ ...buildSessionFile(fixture.session), expectedServerRevision: 0 })).ok,
    true
  );
  assert.equal(
    (await disk.getSession(fixture.session.id)).envelope.measurementMediaAvailability[fixture.aid],
    'committed'
  );
  assert.equal(
    (await disk.getMeasurementAsset(fixture.session.id, fixture.aid)).asset.sha256,
    asset.sha256
  );
});

for (const failure of ['rejectRemoval', 'rejectIndex']) {
  test(`SP04 ${failure} does not confirm deletion or start an incoherent remote delete`, async () => {
    let remoteDeletes = 0;
    const c = client(undefined, {
      network: {
        deleteSyncSession: async (id) => {
          remoteDeletes++;
          return json({ ok: true, id });
        },
      },
    });
    const id = c.store.getState().session.id;
    c.local[failure] = true;
    const result = await c.controller.deleteLibraryEntry(id);
    await nextTurn();
    assert.equal(
      result.ok,
      false,
      'Failed local persistence must not be reported as deletion complete'
    );
    assert.equal(
      remoteDeletes,
      0,
      'A failed local operation must not delete the surviving remote copy'
    );
  });
}
test('SP04 control successful deletion removes body/index and retains durable tombstone', async () => {
  const c = client(),
    id = c.store.getState().session.id;
  assert.equal((await c.controller.deleteLibraryEntry(id)).ok, true);
  await nextTurn();
  assert.equal(c.local.getItem(sessionStorageKey(id)), null);
  assert.equal(
    c.storage.loadLibrary().entries.some((e) => e.id === id),
    false
  );
  assert.ok(loadDeletedSessionIds(c.tokenStore).includes(id));
});
test('SP05 suspended tab cannot recreate a deleted session ID on persist', async () => {
  const session = setRoomName(createSession(), 'Shared room'),
    a = client(session);
  const b = client(session, { local: a.local, tokenStore: a.tokenStore });
  await a.controller.deleteLibraryEntry(session.id);
  await nextTurn();
  b.store.setState({
    session: { ...b.store.getState().session, basicDescription: 'Suspended draft' },
  });
  await b.controller.persist({ online: false });
  assert.equal(
    a.local.getItem(sessionStorageKey(session.id)),
    null,
    'A tombstoned ID must remain deleted'
  );
  assert.equal(
    a.storage.loadLibrary().entries.some((e) => e.id === session.id),
    false
  );
  assert.ok(loadDeletedSessionIds(a.tokenStore).includes(session.id));
});
test('SP05 control independent edits from two tabs converge without deletion', () => {
  const session = setRoomName(createSession(), 'Initial'),
    a = client(session);
  const b = client(session, { local: a.local, tokenStore: a.tokenStore });
  a.store.setState({ session: setRoomName(a.store.getState().session, 'Name from A') });
  assert.equal(a.controller.persist({ online: false }).ok, true);
  b.store.setState({
    session: { ...b.store.getState().session, basicDescription: 'Description from B' },
  });
  assert.equal(b.controller.persist({ online: false }).ok, true);
  const merged = a.storage.loadSessionById(session.id);
  assert.equal(merged.roomName, 'Name from A');
  assert.equal(merged.basicDescription, 'Description from B');
});
test('SP06 201 offline deletion intentions preserve oldest retry and prevent resurrection', async () => {
  const old = setRoomName(createSession(), 'Oldest offline deletion');
  let online = false,
    oldDeletes = 0,
    remoteOldPresent = true;
  const c = client(old, {
    network: {
      deleteSyncSession: async (id) => {
        if (id === old.id) oldDeletes++;
        if (!online) return json({ ok: false, error: 'offline' }, 503);
        if (id === old.id) remoteOldPresent = false;
        return json({ ok: true, id });
      },
      fetchSyncLibrary: async () =>
        json({ ok: true, library: { entries: remoteOldPresent ? [{ id: old.id }] : [] } }),
      fetchSyncSession: async () =>
        json({
          ...buildSessionFile(old),
          serverRevision: 1,
          measurementMediaAvailability: {},
          entry: { id: old.id },
        }),
    },
  });
  await c.controller.deleteLibraryEntry(old.id);
  await nextTurn();
  for (let n = 0; n < 200; n++) markSessionDeleted(`sess_offline_delete_${n}`, c.tokenStore);
  online = true;
  await c.controller.syncOnlineNow();
  assert.equal(
    c.storage.loadLibrary().entries.some((e) => e.id === old.id),
    false,
    'The oldest unacknowledged delete cannot be compacted away'
  );
  assert.ok(oldDeletes >= 2, 'The oldest failed remote deletion needs an identified retry');
  assert.equal(remoteOldPresent, false);
});

function snapshotsClient() {
  let remote = [],
    online = false;
  const c = client(undefined, {
    network: {
      fetchSyncSnapshots: async () => json({ ok: true, items: remote }),
      putSyncSnapshot: async (id, snap) => {
        remote = [snap, ...remote.filter((s) => s.id !== id)];
        return json({ ok: true, id });
      },
      deleteSyncSnapshot: async (id) => {
        if (!online) return json({ ok: false, error: 'offline' }, 503);
        remote = remote.filter((s) => s.id !== id);
        return json({ ok: true, id });
      },
    },
  });
  const pushed = pushSessionSnapshot(c.store.getState().session, { store: c.local });
  remote = [pushed.snapshot];
  return {
    ...c,
    snapshot: pushed.snapshot,
    connect() {
      online = true;
    },
    remote: () => remote,
  };
}
test('SP07 snapshot deletion retries after offline failure without restoring deleted ID', async () => {
  const c = snapshotsClient();
  await c.controller.deleteRecoverySnapshot(c.snapshot.id);
  await nextTurn();
  c.connect();
  await c.controller.syncOnlineNow();
  assert.equal(
    listSessionSnapshots(c.local).some((s) => s.id === c.snapshot.id),
    false
  );
  assert.equal(
    c.remote().some((s) => s.id === c.snapshot.id),
    false,
    'The remote snapshot deletion needs a durable retry'
  );
});
test('SP07 stale client cannot re-create a centrally deleted snapshot', async (t) => {
  const { disk } = await diskFixture(t),
    c = snapshotsClient();
  assert.equal((await disk.putSnapshot(c.snapshot)).ok, true);
  assert.equal((await disk.deleteSnapshot(c.snapshot.id)).ok, true);
  const stale = await disk.putSnapshot(c.snapshot);
  assert.equal(stale.ok, false, 'Central snapshot deletion is authoritative over stale uploads');
  assert.equal(
    (await disk.listSnapshots()).some((s) => s.id === c.snapshot.id),
    false
  );
});
test('SP07 control acknowledged snapshot deletion stays absent after sync', async () => {
  const c = snapshotsClient();
  c.connect();
  await c.controller.deleteRecoverySnapshot(c.snapshot.id);
  await nextTurn();
  assert.equal((await c.controller.syncOnlineNow()).ok, true);
  assert.equal(
    listSessionSnapshots(c.local).some((s) => s.id === c.snapshot.id),
    false
  );
  assert.equal(
    c.remote().some((s) => s.id === c.snapshot.id),
    false
  );
});

test('SP08 corrupt disk index blocks write or recovers existing room without hiding it', async (t) => {
  const { disk, root } = await diskFixture(t),
    a = setRoomName(createSession(), 'Room A'),
    b = setRoomName(createSession(), 'Room B');
  assert.equal(
    (await disk.putSession({ ...buildSessionFile(a), expectedServerRevision: 0 })).ok,
    true
  );
  const bodyPath = path.join(root, 'sessions', a.id + '.json'),
    before = await fs.readFile(bodyPath, 'utf8');
  await fs.writeFile(path.join(root, 'library.json'), '{synthetically truncated index');
  const result = await disk.putSession({ ...buildSessionFile(b), expectedServerRevision: 0 });
  assert.equal(
    await fs.readFile(bodyPath, 'utf8'),
    before,
    'Recovery must preserve the existing body exactly'
  );
  if (result.ok)
    assert.ok(
      (await disk.readLibrary()).entries.some((e) => e.id === a.id),
      'An accepted write cannot silently hide the existing room'
    );
  else assert.ok(result.error, 'Fail-closed write requires an actionable error');
});
test('SP08 control valid index keeps both independent rooms discoverable', async (t) => {
  const { disk } = await diskFixture(t),
    a = setRoomName(createSession(), 'A'),
    b = setRoomName(createSession(), 'B');
  for (const s of [a, b])
    assert.equal(
      (await disk.putSession({ ...buildSessionFile(s), expectedServerRevision: 0 })).ok,
      true
    );
  assert.deepEqual((await disk.readLibrary()).entries.map((e) => e.id).sort(), [a.id, b.id].sort());
  assert.equal((await disk.getSession(a.id)).ok, true);
  assert.equal((await disk.getSession(b.id)).ok, true);
});

test('SP01 failed local acceptance never advances the remote ancestor', async () => {
  const incoming = setRoomName(createSession(), 'Remote not accepted');
  const local = memory();
  let accepted = 0;
  const c = client(undefined, {
    local,
    network: {
      fetchSyncLibrary: async () => json({ ok: true, library: { entries: [{ id: incoming.id }] } }),
      fetchSyncSession: async () => json({ ...buildSessionFile(incoming), serverRevision: 7 }),
      acceptSyncBase: async () => {
        accepted++;
        return { ok: true };
      },
    },
  });
  local.rejectIndex = true;
  assert.equal((await c.controller.pullMissingFromSync()).ok, false);
  assert.equal(accepted, 0);
  assert.equal(c.storage.loadSessionById(incoming.id), null);
});

test('SP02 missing original bytes produce a partial clone with recoverable references', async (t) => {
  const page = await photoPage(t);
  const result = await page.evaluate(async () => {
    const f = globalThis.recoveryFixture;
    await f.photos.media.clear();
    const cloned = await f.storage.importSessionAsNew(f.session);
    return {
      ok: cloned.ok,
      partial: cloned.partial,
      missing: cloned.missingAssets,
      warning: cloned.warning,
      originalId: f.session.id,
      clonedId: cloned.session?.id,
      referenced: Boolean(cloned.session?.measurementPhotoAssets[f.aid]),
      aid: f.aid,
    };
  });
  assert.equal(result.ok, true);
  assert.equal(result.partial, true);
  assert.notEqual(result.clonedId, result.originalId);
  assert.deepEqual(result.missing, [result.aid]);
  assert.equal(result.referenced, true);
  assert.ok(result.warning);
});

test('SP03 missing download retries durably after a new network adapter is created', async (t) => {
  const page = await photoPage(t);
  const result = await page.evaluate(async () => {
    const { createNetworkAdapter } = await import('/js/app/adapters/networkAdapter.js');
    const { buildSessionFile } = await import('/js/domain/sessionFile.js');
    const { blobToDataUrl, sha256Bytes } =
      await import('/js/app/adapters/measurementMediaAdapter.js');
    const f = globalThis.recoveryFixture,
      metadata = f.session.measurementPhotoAssets[f.aid];
    const original = await f.photos.media.getAsset(f.session.id, f.aid);
    const dataUrl = await blobToDataUrl(original.blob);
    await f.photos.media.clear();
    let available = false,
      reads = 0;
    const fetch = async (url) => {
      if (url.includes('/measurement-assets/')) {
        reads++;
        return available
          ? new Response(JSON.stringify({ asset: { ...metadata, dataUrl } }))
          : new Response('{}', { status: 404 });
      }
      return new Response(
        JSON.stringify({
          ...buildSessionFile(f.session),
          serverRevision: 1,
          measurementMediaAvailability: { [f.aid]: 'committed' },
        })
      );
    };
    const first = createNetworkAdapter({ fetch });
    const response = await first.fetchSyncSession(f.session.id, { token: 'fixture' });
    const pending = await response.json();
    const before = await f.photos.media.getJournal(f.session.id, 'sync_download');
    available = true;
    const restarted = createNetworkAdapter({ fetch });
    const retry = await restarted.retryMeasurementTransfers('fixture');
    const stored = await f.photos.media.getAsset(f.session.id, f.aid);
    const after = await f.photos.media.getJournal(f.session.id, 'sync_download');
    return {
      pending: pending.measurementMediaAvailability[f.aid],
      before: before.state,
      after: after.state,
      remaining: retry.missing,
      hash: await sha256Bytes(await stored.blob.arrayBuffer()),
      expected: metadata.sha256,
      reads,
    };
  });
  assert.equal(result.pending, 'pending');
  assert.equal(result.before, 'pending');
  assert.equal(result.after, 'committed');
  assert.deepEqual(result.remaining, []);
  assert.equal(result.hash, result.expected);
  assert.ok(result.reads >= 2);
});

test('SP04 failed index commit restores the previous body instead of leaking a draft', () => {
  const c = client();
  const before = c.storage.readSessionRaw(c.store.getState().session.id);
  const setItem = c.local.setItem;
  c.local.setItem = (key, value) => {
    if (key === LIBRARY_KEY) throw new Error('index fault');
    setItem(key, value);
  };
  const saved = c.storage.saveSessionToLibrary(
    setRoomName(c.store.getState().session, 'Rejected draft')
  );
  assert.equal(saved.ok, false);
  assert.equal(c.storage.readSessionRaw(c.store.getState().session.id), before);
});

// Minimal injected Mongo semantics for the real store. No driver/client, URI,
// environment loading or external database; each fixture owns fresh maps.
function syntheticMongoDb() {
  const maps = new Map();
  const matches = (filter, doc) =>
    Object.entries(filter).every(([key, wanted]) => {
      if (wanted && typeof wanted === 'object' && !Array.isArray(wanted)) {
        if ('$exists' in wanted)
          return wanted.$exists ? doc[key] !== undefined : doc[key] === undefined;
        if ('$in' in wanted) return wanted.$in.includes(doc[key]);
        if ('$nin' in wanted) return !wanted.$nin.includes(doc[key]);
      }
      return doc[key] === wanted;
    });
  return {
    databaseName: 'asbuildo_it_recovery_sync',
    maps,
    collection(name) {
      if (!maps.has(name)) maps.set(name, new Map());
      const rows = maps.get(name);
      return {
        find(filter = {}) {
          let found = [...rows.values()].filter((row) => matches(filter, row));
          const cursor = {
            sort(spec) {
              const [key, direction] = Object.entries(spec)[0];
              found.sort((a, b) => direction * (Number(a[key]) - Number(b[key])));
              return cursor;
            },
            limit(n) {
              found = found.slice(0, n);
              return cursor;
            },
            async toArray() {
              return globalThis.structuredClone(found);
            },
          };
          return cursor;
        },
        async findOne(filter) {
          const row = [...rows.values()].find((row) => matches(filter, row));
          return row ? globalThis.structuredClone(row) : null;
        },
        async replaceOne(filter, doc, opts = {}) {
          const row = [...rows.values()].find((row) => matches(filter, row));
          if (row || opts.upsert) rows.set(doc._id, globalThis.structuredClone(doc));
          return { matchedCount: row ? 1 : 0, upsertedCount: !row && opts.upsert ? 1 : 0 };
        },
        async insertOne(doc) {
          assert.equal(rows.has(doc._id), false);
          rows.set(doc._id, globalThis.structuredClone(doc));
          return { insertedId: doc._id };
        },
        async updateOne(filter, update) {
          const row = [...rows.values()].find((row) => matches(filter, row));
          if (row) rows.set(row._id, { ...row, ...globalThis.structuredClone(update.$set || {}) });
          return { matchedCount: row ? 1 : 0 };
        },
        async deleteMany(filter) {
          let count = 0;
          for (const [id, row] of rows)
            if (matches(filter, row)) {
              rows.delete(id);
              count++;
            }
          return { deletedCount: count };
        },
      };
    },
  };
}

test('SP03 Mongo metadata ACK explicitly preserves pending availability', async () => {
  const db = syntheticMongoDb(),
    mongo = await createMongoStore({ db });
  const { session, aid } = photoMetadataFixture();
  const result = await mongo.putSession(
    { ...buildSessionFile(session), expectedServerRevision: 0 },
    { mediaSyncMode: 'merge' }
  );
  assert.equal(result.ok, true);
  assert.equal(result.measurementMediaAvailability[aid], 'pending');
  assert.equal(
    (await mongo.getSession(session.id)).envelope.measurementMediaAvailability[aid],
    'pending'
  );
});

test('SP07 Mongo deletion rejects stale upload while retaining the retired snapshot body', async () => {
  const db = syntheticMongoDb(),
    mongo = await createMongoStore({ db });
  const session = setRoomName(createSession(), 'Retained historical snapshot');
  const snapshot = {
    id: 'snap_recovery_mongo_history',
    sessionId: session.id,
    session,
    savedAt: new Date().toISOString(),
  };
  assert.equal((await mongo.putSnapshot(snapshot)).ok, true);
  const before = globalThis.structuredClone(db.maps.get('snapshots').get(snapshot.id).session);
  assert.equal((await mongo.deleteSnapshot(snapshot.id)).ok, true);
  const stale = await mongo.putSnapshot(snapshot);
  assert.equal(stale.ok, false);
  assert.equal(stale.code, 'SNAPSHOT_DELETED');
  assert.equal((await mongo.listSnapshots()).length, 0);
  const retired = db.maps.get('snapshots').get(snapshot.id);
  assert.equal(retired.deletedSnapshot.version, 1);
  assert.deepEqual(retired.session, before);
});

test('SP07 Mongo absent snapshot DELETE retains an authoritative deletion intention', async () => {
  const mongo = await createMongoStore({ db: syntheticMongoDb() });
  const session = createSession(),
    id = 'snap_recovery_mongo_absent';
  const deleted = await mongo.deleteSnapshot(id);
  assert.equal(deleted.status, 404);
  assert.equal((await mongo.putSnapshot({ id, sessionId: session.id, session })).ok, false);
  assert.deepEqual(await mongo.listSnapshots(), []);
});

test('SP01 invalid HTTP 200 ACK cannot advance the accepted revision', async () => {
  const session = createSession(),
    expected = [];
  const network = createNetworkAdapter({
    fetch: async (url, opts) => {
      expected.push(JSON.parse(opts.body).expectedServerRevision);
      return json({ ok: false, id: 'sess_other_recovery_20261006', serverRevision: 99 });
    },
  });
  await network.putSyncSession(session.id, buildSessionFile(session), { token: TOKEN });
  await network.putSyncSession(session.id, buildSessionFile(session), { token: TOKEN });
  assert.deepEqual(expected, [0, 0]);
});

test('SP05 SP06 corrupt or unreadable deletion authority blocks every local writer', () => {
  for (const key of [
    SYNC_DELETED_SESSIONS_KEY,
    SYNC_PENDING_DELETIONS_KEY,
    SYNC_DELETED_MEDIA_KEY,
  ]) {
    const c = client(),
      session = c.store.getState().session;
    const bodyBefore = c.local.getItem(sessionStorageKey(session.id));
    const indexBefore = c.local.getItem(LIBRARY_KEY);
    c.local.setItem(key, '{corrupt deletion evidence');
    assert.equal(
      c.storage.saveSessionToLibrary(setRoomName(session, 'Rejected stale draft')).ok,
      false,
      key
    );
    assert.equal(c.storage.reindexOrphanSessionBodies().ok, false, key);
    assert.equal(c.storage.deleteSessionFromLibrary(session.id).ok, false, key);
    assert.equal(c.local.getItem(key), '{corrupt deletion evidence', key);
    assert.equal(c.local.getItem(sessionStorageKey(session.id)), bodyBefore, key);
    assert.equal(c.local.getItem(LIBRARY_KEY), indexBefore, key);
    c.local.removeItem(key);
    const read = c.local.getItem;
    c.local.getItem = (wanted) => {
      if (wanted === key) throw new Error('synthetic read fault');
      return read(wanted);
    };
    assert.equal(c.storage.saveSessionToLibrary(session).ok, false, key + ' read failure');
    assert.equal(c.storage.reindexOrphanSessionBodies().ok, false, key + ' read failure');
    assert.equal(read(sessionStorageKey(session.id)), bodyBefore, key);
    assert.equal(read(LIBRARY_KEY), indexBefore, key);
  }
});

test('SP07 corrupt snapshot history is preserved and blocks replacement, push and delete', () => {
  const local = memory(),
    storage = createStorageAdapter({ local });
  local.setItem(SNAPSHOTS_KEY, '{broken historical snapshots');
  assert.equal(storage.pushSessionSnapshot(createSession()).ok, false);
  assert.equal(storage.replaceSessionSnapshots([]).ok, false);
  assert.equal(storage.deleteSessionSnapshot('snap_recovery_absent').ok, false);
  assert.equal(local.getItem(SNAPSHOTS_KEY), '{broken historical snapshots');
});

test('SP05 write-only sink consults ambient deletion authority without swallowing read failures', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const authority = memory(),
    session = createSession();
  let writes = 0;
  const sink = {
    setItem() {
      writes++;
    },
  };
  try {
    Object.defineProperty(globalThis, 'localStorage', { value: authority, configurable: true });
    assert.equal(markSessionDeleted(session.id, authority).ok, true);
    assert.equal(writeSessionBody(sink, sessionStorageKey(session.id), session).ok, false);
    authority.setItem(SYNC_DELETED_SESSIONS_KEY, '{corrupt authority');
    assert.equal(writeSessionBody(sink, sessionStorageKey(session.id), session).ok, false);
    authority.getItem = () => {
      throw new Error('unreadable authority');
    };
    assert.equal(writeSessionBody(sink, sessionStorageKey(session.id), session).ok, false);
    assert.equal(writes, 0);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  }
});

test('SP03 restarted upload commits verified bytes without replaying metadata PUT', async (t) => {
  const page = await photoPage(t),
    { disk } = await diskFixture(t);
  const session = await page.evaluate(() => globalThis.recoveryFixture.session);
  const ack = await disk.putSession({ ...buildSessionFile(session), expectedServerRevision: 0 });
  const aid = Object.keys(session.measurementPhotoAssets)[0];
  assert.equal(ack.measurementMediaAvailability[aid], 'pending');
  let assetWrites = 0,
    sessionWrites = 0;
  await page.exposeFunction('recoveryStoreFetch', async (url, opts = {}) => {
    const segments = url.split('/');
    let body;
    if (url.includes('/measurement-assets/')) {
      if (opts.method === 'PUT') {
        assetWrites++;
        body =
          assetWrites === 1
            ? { ok: false, status: 503 }
            : await disk.putMeasurementAsset(segments[4], segments[6], JSON.parse(opts.body));
      } else body = await disk.getMeasurementAsset(segments[4], segments[6]);
    } else {
      sessionWrites++;
      body = { ok: false, status: 409, error: 'Metadata replay is forbidden by this fixture' };
    }
    return { body, status: body.ok ? 200 : body.status || 500 };
  });
  const result = await page.evaluate(async (token) => {
    const { createNetworkAdapter } = await import('/js/app/adapters/networkAdapter.js');
    const { buildSessionFile } = await import('/js/domain/sessionFile.js');
    const { sha256Bytes } = await import('/js/app/adapters/measurementMediaAdapter.js');
    const f = globalThis.recoveryFixture;
    const fetch = async (url, opts) => {
      const response = await globalThis.recoveryStoreFetch(url, opts);
      return new Response(JSON.stringify(response.body), { status: response.status });
    };
    let rejected = false;
    try {
      await createNetworkAdapter({ fetch }).putSyncSession(
        f.session.id,
        buildSessionFile(f.session, { includePhoto: true }),
        { token, includePhoto: true }
      );
    } catch {
      rejected = true;
    }
    const before = await f.photos.media.getJournal(f.session.id, 'sync_upload');
    const retry = await createNetworkAdapter({ fetch }).retryMeasurementTransfers(token);
    const after = await f.photos.media.getJournal(f.session.id, 'sync_upload');
    const stored = await f.photos.media.getAsset(f.session.id, f.aid);
    return {
      rejected,
      before: before.state,
      after: after.state,
      missing: retry.missing,
      hash: await sha256Bytes(await stored.blob.arrayBuffer()),
      expected: f.session.measurementPhotoAssets[f.aid].sha256,
    };
  }, TOKEN);
  assert.equal(result.rejected, true);
  assert.equal(result.before, 'pending');
  assert.equal(result.after, 'committed');
  assert.deepEqual(result.missing, []);
  assert.equal(result.hash, result.expected);
  assert.equal(assetWrites, 2);
  assert.equal(sessionWrites, 0);
  assert.equal(
    (await disk.getSession(session.id)).envelope.measurementMediaAvailability[aid],
    'committed'
  );
});
