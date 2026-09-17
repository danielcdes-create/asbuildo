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
