import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, setWidePhoto, hydrateSession } from '../js/domain/session.js';
import { createPhotoOverlay } from '../js/domain/photoOverlay.js';
import {
  deleteOriginalWithChildren,
  setPhotoLibraryFlag,
  sessionForPhotoSync,
  addAssistedReplacement,
} from '../js/domain/photoManagement.js';
import { correctLensPoint, uncorrectLensPoint } from '../js/domain/photoGeometry.js';
const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
function fixture() {
  const s = setWidePhoto(createSession(), png);
  const id = s.widePhotos[0].id;
  s.clarifiedPhotos = [
    {
      id: 'child',
      sourceImageId: id,
      sourceIndex: 0,
      dataUrl: png,
      fileName: 'croqui.png',
      addedAt: s.createdAt,
    },
  ];
  s.photoOverlays = {
    [id]: createPhotoOverlay(id, 100, 100, 'device'),
    child: createPhotoOverlay('child', 100, 100, 'device'),
  };
  return { s, id };
}
test('one deletion choice preserves or deletes every child with explicit tombstones', () => {
  const { s, id } = fixture();
  const keep = deleteOriginalWithChildren(s, id, 'keep'),
    del = deleteOriginalWithChildren(s, id, 'delete');
  assert.equal(keep.clarifiedPhotos.length, 1);
  assert.equal(del.clarifiedPhotos.length, 0);
  assert.equal(del.widePhotos.length, 0);
  assert.ok(del.mediaTombstones.some((x) => x.id === 'child'));
  assert.equal(s.clarifiedPhotos.length, 1);
  assert.equal(del.measures, s.measures);
});
test('favorite and cover persist; per-photo sync exclusion also removes child bytes and leaves the local backup intact', () => {
  const fixtureValue = fixture();
  let s = fixtureValue.s;
  const id = fixtureValue.id;
  s = setPhotoLibraryFlag(s, id, 'favorite', true, 'device');
  s = setPhotoLibraryFlag(s, id, 'cover', true, 'device');
  s = setPhotoLibraryFlag(s, id, 'syncExcluded', true, 'device');
  const reloaded = hydrateSession(s),
    wire = sessionForPhotoSync(reloaded);
  assert.equal(reloaded.photoOverlays[id].library.favorite, true);
  assert.equal(reloaded.photoOverlays[id].library.cover, true);
  assert.equal(wire.widePhotoDataUrl, null);
  assert.equal(wire.widePhotos.length, 0);
  assert.equal(wire.clarifiedPhotos.length, 0);
  assert.equal(JSON.stringify(wire).includes(png), false);
  assert.equal(s.widePhotos[0].dataUrl, png);
  assert.equal(s.clarifiedPhotos.length, 1);
});
test('substitution rejects reusing the identical original identity', () => {
  const { s, id } = fixture();
  assert.throws(() => addAssistedReplacement(s, id, { dataUrl: png }), /idêntica/);
  assert.equal(s.widePhotos.length, 1);
});
test('manual radial correction is invertible across aspect ratios and coefficient bounds', () => {
  for (const [width, height] of [
    [4000, 3000],
    [1000, 4000],
    [4000, 500],
  ])
    for (const k1 of [-0.4, 0, 0.4])
      for (const k2 of [-0.15, 0.15])
        for (const p of [
          { u: 0, v: 0 },
          { u: 0.2, v: 0.8 },
          { u: 0.5, v: 0.5 },
          { u: 1, v: 1 },
        ]) {
          const lens = { model: 'radial-v1', k1, k2 },
            q = uncorrectLensPoint(correctLensPoint(p, lens, width, height), lens, width, height);
          assert.ok(Math.hypot(p.u - q.u, p.v - q.v) < 1e-9);
        }
});

test('sync exclusion removes measurement originals, children and conflict references without removing readings', () => {
  let s = createSession();
  const p = {
    id: 'photo',
    originalAssetId: 'original',
    activeBaseId: 'sketch',
    baseIds: ['original', 'sketch'],
  };
  const d = { id: 'dimension', photoId: 'photo', placementsByBaseId: { original: {}, sketch: {} } };
  s.measurementPhotos = { photo: p };
  s.measurementPhotoAssets = {
    original: { id: 'original', photoId: 'photo' },
    sketch: { id: 'sketch', photoId: 'photo', parentOriginalAssetId: 'original' },
  };
  s.photoDimensions = { dimension: d };
  s.photoDimensionConflicts = {
    conflict: { id: 'conflict', entityId: 'dimension', variants: [d, d] },
  };
  const m = {
    readings: [100, 101, 102],
    attachments: [{ id: 'attachment', measurementPhotoId: 'photo', dataUrl: png }],
  };
  s.measures = { wall_1_length: m };
  s.measureConflicts = { values: { measureId: 'wall_1_length', variants: [m, m] } };
  s.photoOverlays = { original: createPhotoOverlay('original', 100, 100, 'device') };
  s = setPhotoLibraryFlag(s, 'original', 'syncExcluded', true, 'device');
  const wire = sessionForPhotoSync(s);
  assert.deepEqual(wire.measurementPhotos, {});
  assert.deepEqual(wire.measurementPhotoAssets, {});
  assert.deepEqual(wire.photoDimensions, {});
  assert.deepEqual(wire.photoDimensionConflicts, {});
  assert.deepEqual(wire.measures.wall_1_length.readings, [100, 101, 102]);
  assert.deepEqual(wire.measureConflicts.values.variants[0].readings, [100, 101, 102]);
  assert.equal(JSON.stringify(wire).includes(png), false);
  assert.equal(s.measures.wall_1_length.attachments[0].dataUrl, png);
});

test('AUD-01: putSyncSession e sync em segundo plano com includePhoto=false fazem zero PUTs de assets e preservam referências pendentes', async () => {
  const { createNetworkAdapter } = await import('../js/app/adapters/networkAdapter.js');
  const { buildSessionFile } = await import('../js/domain/sessionFile.js');
  const { sha256Bytes, dataUrlToBlob } =
    await import('../js/app/adapters/measurementMediaAdapter.js');
  const blob = dataUrlToBlob(png);
  const sha256 = await sha256Bytes(await blob.arrayBuffer());
  const session = createSession();
  const aid = 'ma_aud01_orig';
  const pid = 'mp_aud01_photo';
  session.measurementPhotoAssets = {
    [aid]: {
      id: aid,
      photoId: pid,
      kind: 'original',
      mime: 'image/png',
      width: 1,
      height: 1,
      byteLength: blob.size,
      sha256,
      createdAt: session.createdAt,
    },
  };
  session.measurementPhotos = {
    [pid]: {
      id: pid,
      ownerStepId: 'wall_1_length',
      originalAssetId: aid,
      activeBaseId: aid,
      baseIds: [aid],
      caption: '',
      createdAt: session.createdAt,
      version: { vector: { dev: 1 }, writerId: 'dev', opId: 'op_1' },
      deleted: false,
    },
  };
  const assetRequests = [];
  let publishedEnvelope = null;
  const adapter = createNetworkAdapter({
    fetch: async (url, init = {}) => {
      if (String(url).includes('/measurement-assets/')) {
        assetRequests.push({ url, method: init.method || 'GET' });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      publishedEnvelope = JSON.parse(String(init.body || '{}'));
      return new Response(
        JSON.stringify({
          ok: true,
          id: session.id,
          serverRevision: 1,
          measurementMediaAvailability: { [aid]: 'pending' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
  });
  const envelope = buildSessionFile(session, { includePhoto: false, keepPhotoMeta: true });
  const res = await adapter.putSyncSession(session.id, envelope, {
    token: 'tok_aud01',
    includePhoto: false,
  });
  const body = await res.json();
  assert.equal(res.ok, true);
  assert.equal(
    assetRequests.length,
    0,
    'Deve haver zero PUTs/GETs de assets com includePhoto=false'
  );
  assert.ok(
    publishedEnvelope.session.measurementPhotoAssets[aid],
    'Referência do asset preservada'
  );
  assert.equal(body.partial, true);
  assert.deepEqual(body.missingAssets, [aid]);
});

test('AUD-02: retryMeasurementTransfers respeita syncExcluded (incluindo derivadas) e adia envio se sessão estiver ilegível', async () => {
  const { createMeasurementPhotoTransfer } =
    await import('../js/app/adapters/measurementPhotoTransfer.js');
  const { sha256Bytes, dataUrlToBlob } =
    await import('../js/app/adapters/measurementMediaAdapter.js');
  const { saveSessionToLibrary, sessionStorageKey } =
    await import('../js/domain/sessionLibrary.js');
  const prevIdb = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  const prevLs = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const storeMap = new Map();
  let throwOnRead = false;
  const mockLocal = {
    getItem(k) {
      if (throwOnRead && k === sessionStorageKey(s.id)) throw new Error('storage unreadable');
      return storeMap.has(k) ? storeMap.get(k) : null;
    },
    setItem: (k, v) => void storeMap.set(k, String(v)),
    removeItem: (k) => void storeMap.delete(k),
    key: (i) => [...storeMap.keys()][i] ?? null,
    get length() {
      return storeMap.size;
    },
  };
  const blob = dataUrlToBlob(png);
  const sha256 = await sha256Bytes(await blob.arrayBuffer());
  let s = createSession();
  const origId = 'ma_aud02_orig';
  const sketchId = 'ma_aud02_sketch';
  const pid = 'mp_aud02_photo';
  const origMeta = {
    id: origId,
    photoId: pid,
    kind: 'original',
    mime: 'image/png',
    width: 1,
    height: 1,
    byteLength: blob.size,
    sha256,
    createdAt: s.createdAt,
  };
  const sketchMeta = {
    id: sketchId,
    photoId: pid,
    kind: 'imagine',
    generation: {
      requestId: 'req_aud02',
      sourceAssetId: origId,
      sourceSha256: sha256,
      provider: 'xai',
      modelRequested: 'grok-2-image',
      modelReturned: 'grok-2-image',
      promptVersion: 'measurement-line-drawing-v1',
    },
    mime: 'image/png',
    width: 1,
    height: 1,
    byteLength: blob.size,
    sha256,
    createdAt: s.createdAt,
  };
  s.measurementPhotoAssets = { [origId]: origMeta, [sketchId]: sketchMeta };
  s.measurementPhotos = {
    [pid]: {
      id: pid,
      ownerStepId: 'wall_1_length',
      originalAssetId: origId,
      activeBaseId: sketchId,
      baseIds: [origId, sketchId],
      caption: '',
      createdAt: s.createdAt,
      version: { vector: { dev: 1 }, writerId: 'dev', opId: 'op_1' },
      deleted: false,
    },
  };
  s.photoOverlays = { [origId]: createPhotoOverlay(origId, 1, 1, 'dev') };
  assert.equal(saveSessionToLibrary(s, mockLocal).ok, true);

  const journals = new Map();
  const assets = new Map([
    [`${s.id}:${origId}`, { ...origMeta, blob }],
    [`${s.id}:${sketchId}`, { ...sketchMeta, blob }],
  ]);
  const mockMedia = {
    getAsset: async (sid, aid) => assets.get(`${sid}:${aid}`) || null,
    putAsset: async (sid, meta, b) => void assets.set(`${sid}:${meta.id}`, { ...meta, blob: b }),
    getJournal: async (sid, id) => journals.get(`${sid}:${id}`) || null,
    putJournal: async (j) =>
      void journals.set(`${j.sessionId}:${j.id}`, globalThis.structuredClone(j)),
    listJournals: async () => [...journals.values()],
  };

  const sentRequests = [];
  try {
    Object.defineProperty(globalThis, 'indexedDB', { value: {}, configurable: true });
    Object.defineProperty(globalThis, 'localStorage', { value: mockLocal, configurable: true });
    const transfer = createMeasurementPhotoTransfer({
      fetchFn: async (url, init = {}) => {
        sentRequests.push({ url, method: init.method || 'GET' });
        return new Response('offline', { status: 503 });
      },
      headers: () => ({}),
      media: mockMedia,
      localStorage: mockLocal,
    });
    // 1. Authorized push fails on network after staging journal in IndexedDB
    await assert.rejects(() => transfer.push(s, 'tok'));
    assert.equal(sentRequests.length, 1);
    assert.equal((await mockMedia.getJournal(s.id, 'sync_upload')).state, 'pending');

    // 2. If session preference is temporarily unreadable, retry defers without sending bytes
    sentRequests.length = 0;
    throwOnRead = true;
    const deferred = await transfer.retry('tok');
    assert.equal(sentRequests.length, 0);
    assert.deepEqual(deferred.missing.sort(), [origId, sketchId].sort());
    assert.equal((await mockMedia.getJournal(s.id, 'sync_upload')).state, 'pending');
    throwOnRead = false;

    // Also test corrupt JSON in session slot -> defers without sending bytes
    const validRaw = storeMap.get(sessionStorageKey(s.id));
    storeMap.set(sessionStorageKey(s.id), '{corrupt');
    const deferredCorrupt = await transfer.retry('tok');
    assert.equal(sentRequests.length, 0);
    assert.deepEqual(deferredCorrupt.missing.sort(), [origId, sketchId].sort());
    storeMap.set(sessionStorageKey(s.id), validRaw);

    // 3. Operator marks photo syncExcluded=true; reconnect retry sends ZERO PUTs and clears revoked pendencies
    s = setPhotoLibraryFlag(s, origId, 'syncExcluded', true, 'dev');
    assert.equal(saveSessionToLibrary(s, mockLocal).ok, true);
    const retried = await transfer.retry('tok');
    assert.equal(sentRequests.length, 0, 'Zero requisições para foto revogada');
    assert.deepEqual(retried.missing, []);
    const finalJournal = await mockMedia.getJournal(s.id, 'sync_upload');
    assert.equal(finalJournal.state, 'committed');
    assert.deepEqual(finalJournal.assets, {});
  } finally {
    if (prevIdb) Object.defineProperty(globalThis, 'indexedDB', prevIdb);
    else delete globalThis.indexedDB;
    if (prevLs) Object.defineProperty(globalThis, 'localStorage', prevLs);
    else delete globalThis.localStorage;
  }
});
