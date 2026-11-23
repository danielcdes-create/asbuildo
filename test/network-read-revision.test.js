import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNetworkAdapter } from '../js/app/adapters/networkAdapter.js';
import { createSession, recordTripleMeasure } from '../js/domain/session.js';
import { buildSessionFile } from '../js/domain/sessionFile.js';
test('viewing or pulling a remote copy does not accept its revision for an older local document', async () => {
  const local = recordTripleMeasure(createSession(), 'wall_1_length', 3000, 3000, 3000).session;
  const remote = recordTripleMeasure(local, 'wall_1_length', 3100, 3100, 3100).session;
  const sent = [];
  let rejected = false;
  const network = createNetworkAdapter({
    fetch: async (_url, opts) => {
      if (opts.method === 'PUT') {
        const body = JSON.parse(opts.body);
        sent.push(body);
        if (!rejected) {
          rejected = true;
          return new Response(JSON.stringify({ code: 'VERSION_CONFLICT' }), { status: 409 });
        }
        return new Response(
          JSON.stringify({
            ok: true,
            id: local.id,
            serverRevision: 6,
            entry: { id: local.id, serverRevision: 6 },
            measurementMediaAvailability: {},
          })
        );
      }
      return new Response(JSON.stringify({ ...buildSessionFile(remote), serverRevision: 5 }));
    },
  });
  await network.fetchSyncSession(local.id, { token: 'valid-token-123456' });
  const response = await network.putSyncSession(local.id, buildSessionFile(local), {
    token: 'valid-token-123456',
  });
  assert.equal(response.ok, true);
  assert.equal(sent[0].expectedServerRevision, 0);
  assert.equal(sent[1].expectedServerRevision, 5);
  const conflicts = Object.values(sent[1].session.measureConflicts);
  assert.equal(conflicts.length, 1);
  assert.deepEqual(conflicts[0].variants.map((v) => v.asBuiltMm).sort(), [3000, 3100]);
});
