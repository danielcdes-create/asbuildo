import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {
  createAsbuildoServer,
  isSameOriginRequest,
  isTailscaleHost,
} from '../scripts/dev-server.mjs';
import { createSyncStore } from '../scripts/sync-store.mjs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/**
 * @param {import('node:http').Server} server
 */
async function listenRandomLoopback(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return `http://127.0.0.1:${address.port}`;
}

/**
 * @param {import('node:http').Server} server
 */
async function closeServer(server) {
  if (!server.listening) return;
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

/**
 * @param {string} origin
 * @param {string} reqPath
 * @param {{ method?: string, headers?: Record<string, string>, body?: string }} [opts]
 */
function rawRequest(origin, reqPath, opts = {}) {
  const url = new URL(reqPath, origin);
  return new Promise((resolve, reject) => {
    const req = http.request(
      url,
      { method: opts.method || 'GET', headers: opts.headers || {} },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          })
        );
      }
    );
    req.on('error', reject);
    if (opts.body) req.write(opts.body);
    req.end();
  });
}

describe('Adversarial Audit 2026-12-04 — Commit 1 (Security, Tailscale & Rate Limit)', () => {
  it('AUDIT-03: bloqueia DNS rebinding Host e POST cross-site Sec-Fetch-Mode: navigate', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'asbuildo-audit03-'));
    const syncStore = createSyncStore(tmp);
    const server = createAsbuildoServer({
      lanMode: true,
      syncToken: '0123456789abcdef0123456789abcdef',
      syncStore,
    });
    const origin = await listenRandomLoopback(server);
    try {
      const rebind = await rawRequest(origin, '/api/session', {
        headers: {
          Host: 'evil-rebind.attacker.example:5173',
          Origin: 'http://evil-rebind.attacker.example:5173',
        },
      });
      assert.equal(rebind.status, 403, 'DNS rebinding Host deve retornar 403');

      assert.equal(
        isSameOriginRequest({
          method: 'POST',
          headers: {
            host: '127.0.0.1:5173',
            'sec-fetch-site': 'cross-site',
            'sec-fetch-mode': 'navigate',
          },
        }),
        false,
        'POST cross-site navigate deve ser bloqueado'
      );

      assert.equal(
        isSameOriginRequest({
          method: 'GET',
          headers: {
            host: '127.0.0.1:5173',
            'sec-fetch-site': 'cross-site',
            'sec-fetch-mode': 'navigate',
          },
        }),
        true,
        'GET cross-site navigate (WebAPK launch) permanece permitido'
      );
    } finally {
      await closeServer(server);
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('AUDIT-04: endurece isTailscaleHost, X-Forwarded-For externo e allowlist de usuários Tailscale', async () => {
    assert.equal(isTailscaleHost('.ts.net'), false);
    assert.equal(isTailscaleHost('..ts.net'), false);
    assert.equal(isTailscaleHost('singlelabel.ts.net'), false);
    assert.equal(isTailscaleHost('vps.tailnet.ts.net'), true);
    assert.equal(isTailscaleHost('vps.tailnet.ts.net:443'), true);

    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'asbuildo-audit04-'));
    const syncStore = createSyncStore(tmp);
    const server = createAsbuildoServer({
      lanMode: false,
      syncToken: '0123456789abcdef0123456789abcdef',
      syncStore,
      tailscaleAllowedUsers: ['daniel@example.com'],
    });
    const origin = await listenRandomLoopback(server);
    try {
      const xffSpoof = await rawRequest(origin, '/api/sync/status', {
        headers: {
          Host: 'vps.tailnet.ts.net',
          Origin: 'https://vps.tailnet.ts.net',
          'Tailscale-User-Login': 'daniel@example.com',
          'X-Forwarded-For': '203.0.113.99',
        },
      });
      assert.equal(xffSpoof.status, 401);

      const deniedUser = await rawRequest(origin, '/api/sync/status', {
        headers: {
          Host: 'vps.tailnet.ts.net',
          Origin: 'https://vps.tailnet.ts.net',
          'Tailscale-User-Login': 'intruder@other.org',
        },
      });
      assert.equal(deniedUser.status, 401);

      const allowedUser = await rawRequest(origin, '/api/sync/status', {
        headers: {
          Host: 'vps.tailnet.ts.net',
          Origin: 'https://vps.tailnet.ts.net',
          'Tailscale-User-Login': 'daniel@example.com',
        },
      });
      assert.equal(allowedUser.status, 200);
    } finally {
      await closeServer(server);
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });

  it('AUDIT-11: limita tentativas 401 repetidas em /api/sync/* com 429', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'asbuildo-audit11-'));
    const syncStore = createSyncStore(tmp);
    const server = createAsbuildoServer({
      lanMode: false,
      syncToken: '0123456789abcdef0123456789abcdef',
      syncStore,
      rateLimit: 5,
    });
    const origin = await listenRandomLoopback(server);
    try {
      let saw429 = false;
      for (let i = 0; i < 40; i += 1) {
        const res = await fetch(`${origin}/api/sync/library`, {
          headers: { Authorization: 'Bearer wrong-token-attempt-12345' },
        });
        if (res.status === 429) {
          saw429 = true;
          break;
        }
      }
      assert.equal(saw429, true, 'Força bruta 401 em /api/sync/* deve retornar 429');
    } finally {
      await closeServer(server);
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });
});
