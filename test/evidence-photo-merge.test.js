import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeEvidencePhotos } from '../js/domain/evidencePhotoMerge.js';
import { saveSyncToken, loadSyncToken, SYNC_TOKEN_STORAGE_KEY } from '../js/domain/sessionSync.js';
test('sync unions concurrent scope photos, preserves explicit removals and refuses overflow', () => {
  const a = { id: 'a', dataUrl: 'bytes-a' },
    b = { id: 'b', dataUrl: 'bytes-b' },
    c = { id: 'c', dataUrl: 'bytes-c' };
  const base = { widePhotos: [a] },
    local = { widePhotos: [a, b] },
    remote = { widePhotos: [a, c] };
  assert.deepEqual(
    mergeEvidencePhotos(base, local, remote).widePhotos.map((p) => p.id),
    ['a', 'b', 'c']
  );
  assert.deepEqual(
    mergeEvidencePhotos(
      { widePhotos: [a, b] },
      { widePhotos: [b, a] },
      { widePhotos: [a, b] }
    ).widePhotos.map((p) => p.id),
    ['b', 'a']
  );
  assert.deepEqual(
    mergeEvidencePhotos(null, { widePhotos: [a, b] }, { widePhotos: [b, a] }).widePhotos.map(
      (p) => p.id
    ),
    ['b', 'a']
  );
  assert.deepEqual(
    mergeEvidencePhotos(
      base,
      { widePhotos: [b], mediaTombstones: [{ kind: 'wide', id: 'a' }] },
      remote
    ).widePhotos.map((p) => p.id),
    ['b', 'c']
  );
  assert.equal(
    mergeEvidencePhotos(null, { widePhotos: [a] }, { widePhotos: [{ ...a, id: 'copy' }] })
      .widePhotos.length,
    1
  );
  assert.throws(
    () =>
      mergeEvidencePhotos(
        null,
        {
          widePhotos: Array.from({ length: 5 }, (_, i) => ({ id: String(i), dataUrl: String(i) })),
        },
        { widePhotos: [a] }
      ),
    /excede 5/
  );
});
test('invalid sync token is rejected in the client before sending', () => {
  const rows = new Map(),
    store = {
      setItem: (k, v) => rows.set(k, v),
      getItem: (k) => rows.get(k) || null,
      removeItem: (k) => rows.delete(k),
    };
  assert.equal(saveSyncToken('short', store).ok, false);
  assert.equal(loadSyncToken(store), '');
  rows.set(SYNC_TOKEN_STORAGE_KEY, 'short');
  assert.equal(loadSyncToken(store), '');
  assert.equal(saveSyncToken('valid-token-123456789', store).ok, true);
  assert.equal(loadSyncToken(store), 'valid-token-123456789');
});

test('same photo id with different rasters keeps one copy and still unions extras', () => {
  const a = { id: 'a', dataUrl: 'data:image/png;base64,aaa' },
    other = { id: 'a', dataUrl: 'data:image/png;base64,bbb' },
    extra = { id: 'c', dataUrl: 'data:image/png;base64,ccc' };
  const merged = mergeEvidencePhotos(null, { widePhotos: [a] }, { widePhotos: [other, extra] });
  assert.equal(merged.widePhotos.length, 2);
  assert.equal(merged.widePhotos[0].id, 'a');
  assert.equal(merged.widePhotos[1].id, 'c');
});

test('unresolved local media refs merge with hydrated bytes of the same id', () => {
  const a = { id: 'a', dataUrl: 'data:image/png;base64,aaa' },
    ref = { id: 'a', dataUrl: 'asbuildo-media-v1:sha_aaa' },
    extra = { id: 'b', dataUrl: 'asbuildo-media-v1:sha_bbb' };
  const merged = mergeEvidencePhotos(
    { widePhotos: [a] },
    { widePhotos: [a] },
    { widePhotos: [ref, extra] }
  );
  assert.deepEqual(
    merged.widePhotos.map((p) => p.id),
    ['a', 'b']
  );
  assert.equal(merged.widePhotos[0].dataUrl, a.dataUrl);
  assert.equal(merged.widePhotos[1].dataUrl, extra.dataUrl);
});

test('deduplicating identical originals preserves the child sketch source reference', () => {
  const local = { widePhotos: [{ id: 'original_a', dataUrl: 'same-raster' }] };
  const remote = {
    widePhotos: [{ id: 'original_b', dataUrl: 'same-raster' }],
    clarifiedPhotos: [{ id: 'sketch_b', dataUrl: 'sketch-raster', sourceImageId: 'original_b' }],
  };
  const merged = mergeEvidencePhotos(null, local, remote);
  assert.equal(merged.widePhotos.length, 1);
  assert.equal(merged.clarifiedPhotos[0].sourceImageId, merged.widePhotos[0].id);
});
