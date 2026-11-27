import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, rename, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createSyncStore } from '../scripts/sync-store.mjs';
import { buildSessionFile } from '../js/domain/sessionFile.js';
import { createSession } from '../js/domain/session.js';
import { clarifyMeasurementPhotoToLineDrawing } from '../js/domain/xaiClient.js';
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j3ioAAAAASUVORK5CYII=';
test('fallback: IDs terminados em .meta coexistem com metadados de outra imagem', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'asbuildo-sidecars-'));
  try {
    const store = createSyncStore(dir);
    const sessionId = 'room_001';
    const originalId = 'asset_001';
    const adjacentId = `${originalId}.meta`;
    const bytes = Buffer.from(PNG.split(',')[1], 'base64');
    const body = (id) => ({
      id,
      sessionId,
      photoId: 'photo_001',
      kind: 'original',
      mime: 'image/png',
      dataUrl: PNG,
      byteLength: bytes.length,
      width: 1,
      height: 1,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      createdAt: '2026-11-27T12:00:00.000Z',
    });
    assert.equal(
      (await store.putMeasurementAsset(sessionId, originalId, body(originalId))).ok,
      true
    );
    const assetDir = path.join(dir, 'measurement-assets', sessionId);
    await rename(
      path.join(assetDir, `${originalId}.meta`),
      path.join(assetDir, `${adjacentId}.json`)
    );
    assert.equal(
      (await store.putMeasurementAsset(sessionId, adjacentId, body(adjacentId))).ok,
      true
    );
    for (const id of [originalId, adjacentId]) {
      const result = await store.getMeasurementAsset(sessionId, id);
      assert.equal(result.asset.id, id);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test('fallback: revisão concorrente recusada e tombstone bloqueia PUT antigo', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'asbuildo-photo-'));
  try {
    const store = createSyncStore(dir),
      session = createSession(),
      body = buildSessionFile(session);
    const a = await store.putSession({ ...body, expectedServerRevision: 0 });
    assert.equal(a.serverRevision, 1);
    const b = await store.putSession({ ...body, expectedServerRevision: 0 });
    assert.equal(b.status, 409);
    const got = await store.getSession(session.id);
    assert.equal(got.envelope.serverRevision, 1);
    await store.deleteSession(session.id);
    assert.equal((await store.putSession({ ...body, expectedServerRevision: 1 })).status, 410);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test('Imagine: uma edição JSON, sem medidas e sem fallback criativo', async () => {
  const requests = [];
  const config = {
    apiKey: 'fake',
    configured: true,
    baseUrl: 'https://api.x.ai/v1',
    imageModel: 'test-edit',
    customBaseUrl: false,
  };
  const out = await clarifyMeasurementPhotoToLineDrawing(PNG, {
    config,
    fetchImpl: async (url, init) => {
      requests.push({ url, body: JSON.parse(init.body) });
      return new Response(JSON.stringify({ data: [{ b64_json: PNG.split(',')[1] }] }));
    },
  });
  assert.equal(requests.length, 1);
  assert.match(requests[0].url, /images\/edits$/);
  assert.equal(requests[0].body.image.url, PNG);
  assert.equal(out.modelRequested, 'test-edit');
  requests.length = 0;
  await assert.rejects(() =>
    clarifyMeasurementPhotoToLineDrawing(PNG, {
      config,
      fetchImpl: async (url) => {
        requests.push(url);
        return new Response('', { status: 500 });
      },
    })
  );
  assert.equal(requests.length, 1);

  // BUG-03 / AUD-07 regression: >1.1 MiB measurement photo succeeds up to 16 MiB without stubbing provider
  const rawPng = Buffer.from(PNG.split(',')[1], 'base64');
  const iendPos = rawPng.length - 12;
  const padLen = 1_150_000;
  const padHeader = Buffer.alloc(8);
  padHeader.writeUInt32BE(padLen, 0);
  padHeader.write('caSH', 4, 'ascii');
  const largePngBuf = Buffer.concat([
    rawPng.subarray(0, iendPos),
    padHeader,
    Buffer.alloc(padLen, 0x41),
    Buffer.alloc(4, 0),
    rawPng.subarray(iendPos),
  ]);
  const largeDataUrl = `data:image/png;base64,${largePngBuf.toString('base64')}`;
  let largeReceivedBytes = 0;
  const largeOut = await clarifyMeasurementPhotoToLineDrawing(largeDataUrl, {
    config,
    fetchImpl: async (_url, init) => {
      largeReceivedBytes = String(init.body).length;
      return new Response(JSON.stringify({ data: [{ b64_json: PNG.split(',')[1] }] }));
    },
  });
  assert.ok(largeReceivedBytes > 1_500_000);
  assert.equal(largeOut.modelRequested, 'test-edit');
});

test('jobs: idempotência, exclusão e reinício não reenviam imagem', async () => {
  const { createMeasurementPhotoJobs } = await import('../scripts/measurement-photo-jobs.mjs');
  const { createHash } = await import('node:crypto');
  const { readFile, writeFile } = await import('node:fs/promises');
  const dir = await mkdtemp(path.join(os.tmpdir(), 'asbuildo-jobs-'));
  let calls = 0,
    deleted = false;
  const body = {
    sessionId: 'sess_jobs_test',
    photoId: 'mp_test_photo',
    sourceAssetId: 'ma_test_photo',
    requestId: 'req_test_photo',
    sourceDataUrl: PNG,
    sourceSha256: createHash('sha256')
      .update(Buffer.from(PNG.split(',')[1], 'base64'))
      .digest('hex'),
  };
  try {
    const jobs = createMeasurementPhotoJobs(dir, {
      isDeleted: async () => deleted,
      provider: async () => {
        calls++;
        return { dataUrl: PNG, modelRequested: 'mock-edit', modelReturned: 'mock-edit' };
      },
    });
    await Promise.all([jobs.create(body), jobs.create(body)]);
    let status;
    for (let i = 0; i < 100; i++) {
      status = await jobs.get(body.sessionId, body.requestId);
      if (status.state === 'ready') break;
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.equal(status.state, 'ready');
    assert.equal(calls, 1);
    await jobs.create(body);
    assert.equal(calls, 1);
    await assert.rejects(
      () => jobs.create({ ...body, photoId: 'mp_another_photo' }),
      (e) => e.status === 409
    );
    assert.ok((await jobs.result(body.sessionId, body.requestId)).bytes.length > 0);
    const file = path.join(dir, body.sessionId + '.' + body.requestId + '.json');
    const journal = JSON.parse(await readFile(file, 'utf8'));
    journal.state = 'sending';
    await writeFile(file, JSON.stringify(journal));
    const restarted = createMeasurementPhotoJobs(dir, {
      provider: async () => {
        calls++;
        throw new Error('Must not resend');
      },
    });
    assert.equal((await restarted.get(body.sessionId, body.requestId)).state, 'outcome_unknown');
    assert.equal(calls, 1);
    deleted = true;
    await assert.rejects(
      () => jobs.result(body.sessionId, body.requestId),
      (e) => e.status === 410
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('sync: 409 faz pull, reconcilia agregados e reenvia com a revisão recebida', async () => {
  const { createNetworkAdapter } = await import('../js/app/adapters/networkAdapter.js');
  const { recordTripleMeasure } = await import('../js/domain/session.js');
  const base = recordTripleMeasure(createSession(), 'wall_1_length', 2000, 2000, 2000).session;
  const local = recordTripleMeasure(base, 'wall_1_length', 2100, 2100, 2100).session;
  const remote = recordTripleMeasure(base, 'wall_1_length', 2200, 2200, 2200).session;
  const revisions = [];
  let sent = 0;
  const adapter = createNetworkAdapter({
    fetch: async (_url, init) => {
      if (init.method === 'PUT') {
        const body = JSON.parse(init.body);
        revisions.push(body.expectedServerRevision);
        sent++;
        return new Response(
          JSON.stringify(
            sent === 2
              ? { code: 'VERSION_CONFLICT', serverRevision: 2 }
              : {
                  ok: true,
                  id: base.id,
                  serverRevision: sent,
                  entry: { id: base.id, serverRevision: sent },
                  measurementMediaAvailability: {},
                }
          ),
          { status: sent === 2 ? 409 : 200 }
        );
      }
      return new Response(JSON.stringify({ ...buildSessionFile(remote), serverRevision: 2 }));
    },
  });
  assert.equal(
    (await adapter.putSyncSession(base.id, buildSessionFile(base), { token: 'fixture' })).ok,
    true
  );
  const response = await adapter.putSyncSession(base.id, buildSessionFile(local), {
      token: 'fixture',
    }),
    result = await response.json();
  assert.deepEqual(revisions, [0, 1, 2]);
  assert.equal(Object.keys(result.reconciledSession.measureConflicts).length, 1);
  assert.deepEqual(
    Object.values(result.reconciledSession.measureConflicts)[0]
      .variants.map((v) => v.reading1)
      .sort(),
    [2100, 2200]
  );
});

test('fallback: reinício desfaz publicação incompleta usando o journal', async () => {
  const { readFile, writeFile } = await import('node:fs/promises');
  const dir = await mkdtemp(path.join(os.tmpdir(), 'asbuildo-recover-'));
  try {
    const session = createSession(),
      store = createSyncStore(dir);
    await store.putSession({ ...buildSessionFile(session), expectedServerRevision: 0 });
    const file = path.join(dir, 'sessions', session.id + '.json'),
      previous = await readFile(file, 'utf8'),
      library = await readFile(path.join(dir, 'library.json'), 'utf8');
    await writeFile(
      path.join(dir, 'session-commit-journal.json'),
      JSON.stringify({ id: session.id, previous, library })
    );
    await writeFile(
      file,
      JSON.stringify({
        ...buildSessionFile({ ...session, roomName: 'Escrita interrompida' }),
        serverRevision: 2,
      })
    );
    const restarted = createSyncStore(dir),
      read = await restarted.getSession(session.id);
    assert.equal(read.envelope.serverRevision, 1);
    assert.equal(read.envelope.session.roomName, session.roomName);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
