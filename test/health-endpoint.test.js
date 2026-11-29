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
import {
  APP_VERSION as CLIENT_APP_VERSION,
  formatAppVersionBadge,
} from '../js/domain/appVersion.js';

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
      assert.deepEqual(
        body,
        buildHealthPayload(APP_VERSION, { syncAuthRequired: Boolean(body.syncAuthRequired) })
      );
      assert.equal(CLIENT_APP_VERSION, APP_VERSION);

      const htmlRes = await fetch(`${origin}/index.html`);
      assert.equal(htmlRes.status, 200);
      assert.equal(htmlRes.headers.get('cache-control'), 'no-cache');
      const html = await htmlRes.text();
      assert.ok(
        html.includes(`id="topbar-app-version"`) &&
          html.includes(formatAppVersionBadge(APP_VERSION)),
        'index.html deve exibir a versão atual na barra de topo'
      );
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

  it('AUD-17 & AUD-18: falha fechada sem ASBUILDO_ALLOW_DISK_FALLBACK, indicador de fallback e 503 para disco inválido', async () => {
    const fs = await import('node:fs/promises');
    const os = await import('node:os');
    const path = await import('node:path');
    const { startAsbuildoServer } = await import('../scripts/dev-server.mjs');
    const { createSyncStore } = await import('../scripts/sync-store.mjs');

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'asbuildo-aud17-18-'));
    const prevTailscale = process.env.ASBUILDO_TAILSCALE_SERVE;
    process.env.ASBUILDO_TAILSCALE_SERVE = '0';
    try {
      // 1. AUD-18: caminho de disco apontando para arquivo comum -> 503 + x-asbuildo-store-healthy: false
      const regularFile = path.join(tmpDir, 'not-a-dir.txt');
      await fs.writeFile(regularFile, 'x', 'utf8');
      const unhealthySrv = createAsbuildoServer({
        syncStore: createSyncStore(regularFile),
      });
      const unhealthyOrigin = await listenRandomLoopback(unhealthySrv);
      try {
        const res = await fetch(`${unhealthyOrigin}/api/health`);
        assert.equal(res.status, 503);
        assert.equal(res.headers.get('x-asbuildo-store'), 'disk');
        assert.equal(res.headers.get('x-asbuildo-store-healthy'), 'false');
      } finally {
        await closeServer(unhealthySrv);
      }

      // 2. AUD-17: MONGO_URI configurada e inacessível + fallback desativado -> falha antes de escutar
      await assert.rejects(
        () =>
          startAsbuildoServer({
            port: 0,
            host: '127.0.0.1',
            mongoUri: 'mongodb://127.0.0.1:1/?serverSelectionTimeoutMS=250&connectTimeoutMS=250',
            allowDiskFallback: false,
            syncDir: path.join(tmpDir, 'never-used'),
          }),
        (err) => err?.code === 'MONGO_STARTUP_FAILED'
      );

      // 3. AUD-17: Com allowDiskFallback: true explícito, expõe contingência no health e sync/status
      const token = 'fallback_sync_token_123456';
      const fallbackSrv = await startAsbuildoServer({
        port: 0,
        host: '127.0.0.1',
        syncToken: token,
        mongoUri: 'mongodb://127.0.0.1:1/?serverSelectionTimeoutMS=250&connectTimeoutMS=250',
        allowDiskFallback: true,
        syncDir: path.join(tmpDir, 'fallback-data'),
      });
      try {
        if (!fallbackSrv.listening) {
          await new Promise((resolve) => fallbackSrv.once('listening', resolve));
        }
        const addr = fallbackSrv.address();
        assert.ok(addr && typeof addr === 'object');
        const fbOrigin = `http://127.0.0.1:${addr.port}`;
        const hRes = await fetch(`${fbOrigin}/api/health`);
        assert.equal(hRes.status, 200);
        assert.equal(hRes.headers.get('x-asbuildo-store'), 'disk');
        assert.equal(hRes.headers.get('x-asbuildo-disk-fallback'), 'true');

        const sRes = await fetch(`${fbOrigin}/api/sync/status`, {
          headers: { 'X-Asbuildo-Sync-Token': token },
        });
        assert.equal(sRes.status, 200);
        const sBody = await sRes.json();
        assert.equal(sBody.storeKind, 'disk');
        assert.equal(sBody.diskFallbackActive, true);
      } finally {
        await closeServer(fallbackSrv);
      }
    } finally {
      if (prevTailscale === undefined) delete process.env.ASBUILDO_TAILSCALE_SERVE;
      else process.env.ASBUILDO_TAILSCALE_SERVE = prevTailscale;
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
