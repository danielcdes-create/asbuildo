/**
 * OPS-01: /api/health assinado + detecção de porta ocupada por servidor estrangeiro.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  APP_NAME,
  APP_VERSION,
  buildHealthPayload,
  computeHealthSignature,
  createAsbuildoServer,
  validateHealthPayload,
} from '../scripts/dev-server.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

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

describe('/api/health (OPS-01)', () => {
  it('retorna payload assinado por app/version', async () => {
    const server = createAsbuildoServer();
    const origin = await listenRandomLoopback(server);
    try {
      const response = await fetch(`${origin}/api/health`);
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.app, APP_NAME);
      assert.equal(body.version, APP_VERSION);
      assert.equal(body.ok, true);
      assert.equal(body.signature, computeHealthSignature(APP_NAME, APP_VERSION));
      assert.equal(validateHealthPayload(body), true);
      assert.deepEqual(body, buildHealthPayload());
    } finally {
      await closeServer(server);
    }
  });

  it('rejeita servidor estrangeiro na mesma porta', async () => {
    const foreign = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, service: 'other-app' }));
    });
    const origin = await listenRandomLoopback(foreign);
    try {
      const response = await fetch(`${origin}/api/health`);
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(validateHealthPayload(body), false);
    } finally {
      await closeServer(foreign);
    }
  });

  it('check-health.mjs valida servidor real e falha em estrangeiro', async () => {
    const asbuildo = createAsbuildoServer();
    const asbuildoOrigin = await listenRandomLoopback(asbuildo);

    const foreign = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, app: 'other' }));
    });
    const foreignOrigin = await listenRandomLoopback(foreign);
    const foreignPort = new URL(foreignOrigin).port;

    try {
      const okRes = await fetch(`${asbuildoOrigin}/api/health`);
      assert.equal(okRes.status, 200);
      assert.equal(validateHealthPayload(await okRes.json()), true);

      const badRes = await fetch(`${foreignOrigin}/api/health`);
      assert.equal(validateHealthPayload(await badRes.json()), false);

      const { spawnSync } = await import('node:child_process');
      const bad = spawnSync(process.execPath, ['scripts/check-health.mjs', String(foreignPort)], {
        cwd: root,
        encoding: 'utf8',
        timeout: 30_000,
      });
      assert.notEqual(bad.status, 0);
    } finally {
      await closeServer(asbuildo);
      await closeServer(foreign);
    }
  });
});
