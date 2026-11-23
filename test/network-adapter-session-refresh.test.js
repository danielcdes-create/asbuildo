// @ts-check
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createNetworkAdapter } from '../js/app/adapters/networkAdapter.js';

function jsonRes(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('networkAdapter — renovação de cookie em /api/ai/* com e sem syncToken (BUG-02 / AUD-12)', () => {
  const aiCases = [
    {
      name: 'fetchAiPipeline',
      expectedPath: '/api/ai/pipeline',
      expectedMethod: 'POST',
      invoke: (net, token) =>
        net.fetchAiPipeline({ widePhotoDataUrl: 'data:image/png;base64,AA==' }, { token }),
    },
    {
      name: 'createMeasurementPhotoJob',
      expectedPath: '/api/ai/measurement-photo-jobs',
      expectedMethod: 'POST',
      invoke: (net, token) =>
        net.createMeasurementPhotoJob({ sessionId: 'sess_1', requestId: 'req_1' }, token),
    },
    {
      name: 'getMeasurementPhotoJob',
      expectedPath: '/api/ai/measurement-photo-jobs/req_1?sessionId=sess_1',
      expectedMethod: 'GET',
      invoke: (net, token) => net.getMeasurementPhotoJob('sess_1', 'req_1', token),
    },
    {
      name: 'getMeasurementPhotoJobResult',
      expectedPath: '/api/ai/measurement-photo-jobs/req_1/result?sessionId=sess_1',
      expectedMethod: 'GET',
      invoke: (net, token) => net.getMeasurementPhotoJobResult('sess_1', 'req_1', token),
    },
    {
      name: 'cancelMeasurementPhotoJob',
      expectedPath: '/api/ai/measurement-photo-jobs/req_1?sessionId=sess_1',
      expectedMethod: 'DELETE',
      invoke: (net, token) => net.cancelMeasurementPhotoJob('sess_1', 'req_1', token),
    },
  ];

  for (const tc of aiCases) {
    it(`${tc.name} renova /api/session mesmo com syncToken preenchido e repete 1 vez`, async () => {
      /** @type {{ url: string, method: string, headers: Headers }[]} */
      const calls = [];
      let targetAttempts = 0;
      const net = createNetworkAdapter({
        fetch: async (input, init = {}) => {
          const url = String(input);
          const method = String(init.method || 'GET');
          const headers = new Headers(init.headers || {});
          calls.push({ url, method, headers });
          if (url === '/api/session') {
            return jsonRes(200, { ok: true });
          }
          targetAttempts += 1;
          if (targetAttempts === 1) {
            return jsonRes(401, { ok: false, error: 'Sessão expirada' });
          }
          return jsonRes(200, { ok: true, retried: true });
        },
      });

      const res = await tc.invoke(net, 'tok-manual-secret');
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.retried, true);
      assert.equal(calls.length, 3);
      assert.equal(calls[0].url, tc.expectedPath);
      assert.equal(calls[0].method, tc.expectedMethod);
      assert.equal(calls[0].headers.get('x-asbuildo-sync-token'), 'tok-manual-secret');
      assert.equal(calls[1].url, '/api/session');
      assert.equal(calls[1].headers.get('authorization'), 'Bearer tok-manual-secret');
      assert.equal(calls[1].headers.get('x-asbuildo-sync-token'), 'tok-manual-secret');
      assert.equal(calls[2].url, tc.expectedPath);
      assert.equal(calls[2].method, tc.expectedMethod);
    });

    it(`${tc.name} renova /api/session também sem syncToken (modo cookie Tailscale)`, async () => {
      /** @type {string[]} */
      const urls = [];
      let attempts = 0;
      const net = createNetworkAdapter({
        fetch: async (input) => {
          const url = String(input);
          urls.push(url);
          if (url === '/api/session') return jsonRes(200, { ok: true });
          attempts += 1;
          return attempts === 1 ? jsonRes(401, { ok: false }) : jsonRes(200, { ok: true });
        },
      });
      const res = await tc.invoke(net, '');
      assert.equal(res.status, 200);
      assert.deepEqual(urls, [tc.expectedPath, '/api/session', tc.expectedPath]);
    });
  }

  it('devolve o 401 original sem loop quando /api/session falha ou rejeita', async () => {
    let calls = 0;
    const netFail = createNetworkAdapter({
      fetch: async (input) => {
        calls += 1;
        if (String(input) === '/api/session') return jsonRes(401, { ok: false });
        return jsonRes(401, { ok: false, code: 'COOKIE_REQUIRED' });
      },
    });
    const res1 = await netFail.getMeasurementPhotoJob('sess_1', 'req_1', 'tok-abc');
    assert.equal(res1.status, 401);
    assert.equal(calls, 2);

    let throwCalls = 0;
    const netThrow = createNetworkAdapter({
      fetch: async (input) => {
        throwCalls += 1;
        if (String(input) === '/api/session') throw new Error('offline');
        return jsonRes(401, { ok: false });
      },
    });
    const res2 = await netThrow.cancelMeasurementPhotoJob('sess_1', 'req_1', 'tok-abc');
    assert.equal(res2.status, 401);
    assert.equal(throwCalls, 2);
  });

  it('mantém /api/sync/* sem bootstrap redundante de cookie quando há token manual', async () => {
    /** @type {string[]} */
    const urls = [];
    const net = createNetworkAdapter({
      fetch: async (input) => {
        urls.push(String(input));
        return jsonRes(401, { ok: false });
      },
    });
    const res = await net.fetchSyncStatus('wrong-token');
    assert.equal(res.status, 401);
    assert.deepEqual(urls, ['/api/sync/status']);
  });
});
