import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { BSON } from 'mongodb';
import {
  splitMeasurementMedia,
  joinMeasurementMedia,
} from '../scripts/measurement-media-chunks.mjs';
test('16 MiB image uses bounded BSON chunks and checks exact reconstruction', () => {
  const bytes = Buffer.alloc(16 * 1024 * 1024, 73);
  const row = {
    _id: 'room:asset',
    sessionId: 'room',
    assetId: 'asset',
    contentType: 'image/jpeg',
    byteLength: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    dataUrl: `data:image/jpeg;base64,${bytes.toString('base64')}`,
  };
  const { metadata, chunks } = splitMeasurementMedia(row);
  assert.equal(chunks.length, 4);
  for (const part of [metadata, ...chunks])
    assert.ok(BSON.calculateObjectSize(part) < 5 * 1024 * 1024);
  assert.equal(joinMeasurementMedia(metadata, chunks.toReversed()), row.dataUrl);
  assert.throws(() => joinMeasurementMedia(metadata, chunks.slice(1)), /incompleta/);
  assert.throws(
    () =>
      joinMeasurementMedia(
        metadata,
        chunks.map((c, i) => (i ? c : { ...c, sessionId: 'other' }))
      ),
    /incompleta/
  );
  assert.throws(
    () => joinMeasurementMedia({ ...metadata, sha256: 'f'.repeat(64) }, chunks),
    /corrompida/
  );
});
