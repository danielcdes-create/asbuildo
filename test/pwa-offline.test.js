import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

import { readFileSync } from 'node:fs';
import { buildPrecacheManifest } from '../scripts/build-pwa.mjs';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FAKE_PHOTO =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PWA_TIMEOUT_MS = 60_000;

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return `http://127.0.0.1:${address.port}`;
}

async function closeServer(server) {
  if (!server.listening) return;
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

async function waitForController(page, timeoutMs = PWA_TIMEOUT_MS) {
  await page.waitForFunction(
    async () => {
      const ready = await navigator.serviceWorker.ready;
      if (!ready?.active) return false;
      if (navigator.serviceWorker.controller) return true;
      return false;
    },
    { timeout: timeoutMs }
  );
  // controllerchange pode atrasar após ready; garante claim.
  await page.evaluate(async () => {
    if (navigator.serviceWorker.controller) return;
    await new Promise((resolve) => {
      const done = () => resolve();
      navigator.serviceWorker.addEventListener('controllerchange', done, {
        once: true,
      });
      setTimeout(done, 5_000);
    });
  });
}

function mime(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  return (
    {
      '.html': 'text/html; charset=utf-8',
      '.js': 'text/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.json': 'application/json',
      '.webmanifest': 'application/manifest+json',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
    }[ext] || 'application/octet-stream'
  );
}

function createTempStaticServer(directory) {
  const rootReal = path.resolve(directory);
  return http.createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url || '/', 'http://local.test').pathname);
      if (pathname.startsWith('/api/')) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end('{"ok":false}');
        return;
      }
      const relative = pathname === '/' ? 'index.html' : pathname.slice(1);
      const filePath = path.resolve(rootReal, relative);
      if (filePath !== rootReal && !filePath.startsWith(`${rootReal}${path.sep}`)) {
        res.writeHead(404);
        res.end();
        return;
      }
      const data = await fs.readFile(filePath);
      res.writeHead(200, {
        'Content-Type': mime(filePath),
        'Content-Length': data.length,
        'Cache-Control': 'no-store',
      });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
}

describe('PWA cache policy', () => {
  it('o cache da build instalada é imutável fora da instalação', () => {
    const sw = readFileSync(join(root, 'sw.js'), 'utf8');
    assert.match(sw, /cache\.addAll\(PRECACHE\)/);
    assert.match(sw, /cache\.match\(INDEX_URL\)/);
    assert.doesNotMatch(sw.slice(sw.indexOf('async function navigationResponse')), /cache\.put\(/);
  });
});

describe('manifesto PWA gerado', () => {
  it('inclui o grafo ESM e todos os assets de campo', async () => {
    const built = await buildPrecacheManifest({ root });
    assert.match(built.version, /^[a-f0-9]{16}$/);
    for (const required of [
      './index.html',
      './css/styles.css',
      './js/app.js',
      './js/domain/session.js',
      './js/ui/intakeView.js',
      './assets/guide/wall_length.svg',
      './assets/icon-192.png',
      './manifest.webmanifest',
    ]) {
      assert.ok(built.assets.includes(required), required);
      assert.match(built.integrity[required], /^[a-f0-9]{64}$/);
    }
  });
});

describe('PWA offline e atualização', () => {
  let browser;

  before(async () => {
    browser = await chromium.launch({ headless: true });
  });

  after(async () => {
    await browser?.close();
  });

  it(
    'recarrega offline frio e inicia o fluxo sem falha de módulo',
    { timeout: PWA_TIMEOUT_MS * 2 },
    async () => {
      const server = createAsbuildoServer({ sessionToken: 'pwa-e2e-secret' });
      const origin = await listen(server);
      const context = await browser.newContext({ serviceWorkers: 'allow' });
      const page = await context.newPage();
      const pageErrors = [];
      const failed = [];
      page.on('pageerror', (error) => pageErrors.push(String(error)));
      page.on('requestfailed', (request) => {
        if (request.url().startsWith(origin)) failed.push(request.url());
      });
      try {
        await page.goto(origin, {
          waitUntil: 'domcontentloaded',
          timeout: PWA_TIMEOUT_MS,
        });
        await waitForController(page);
        await page.keyboard.press('Escape');
        await page.evaluate(
          async ({ photo }) => {
            const { createSession, setBasicDescription, setWidePhoto } =
              await import('/js/domain/session.js');
            const { saveSessionToLibrary } = await import('/js/domain/sessionLibrary.js');
            const { markOnboardingCompleted } = await import('/js/domain/fieldPrefs.js');
            markOnboardingCompleted();
            let session = createSession({ profileId: 'essential' });
            session = setBasicDescription(session, 'Cozinha offline E2E');
            session = setWidePhoto(session, photo, 'offline.png');
            saveSessionToLibrary(session);
          },
          { photo: FAKE_PHOTO }
        );

        const cdp = await context.newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.clearBrowserCache');
        await context.setOffline(true);
        await page.reload({
          waitUntil: 'domcontentloaded',
          timeout: PWA_TIMEOUT_MS,
        });
        await waitForController(page);
        await page.waitForSelector('#btn-start', { timeout: PWA_TIMEOUT_MS });
        await page.click('#btn-start');
        await page.waitForFunction(
          () => !document.querySelector('#panel-guide')?.classList.contains('hidden'),
          { timeout: PWA_TIMEOUT_MS }
        );
        assert.deepEqual(pageErrors, []);
        assert.deepEqual(failed, []);
      } finally {
        await context.setOffline(false).catch(() => {});
        await context.close();
        await closeServer(server);
      }
    }
  );

  it(
    'instala uma segunda versão, avisa e troca o cache',
    { timeout: PWA_TIMEOUT_MS * 2 },
    async () => {
      const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'asbuildo-pwa-'));
      await Promise.all([
        fs.cp(join(root, 'assets'), join(temp, 'assets'), { recursive: true }),
        fs.cp(join(root, 'css'), join(temp, 'css'), { recursive: true }),
        fs.cp(join(root, 'js'), join(temp, 'js'), { recursive: true }),
        fs.copyFile(join(root, 'index.html'), join(temp, 'index.html')),
        fs.copyFile(join(root, 'manifest.webmanifest'), join(temp, 'manifest.webmanifest')),
        fs.copyFile(join(root, 'sw.js'), join(temp, 'sw.js')),
      ]);
      const firstBuild = await buildPrecacheManifest({ root: temp });
      await fs.writeFile(join(temp, 'sw-precache.js'), firstBuild.source, 'utf8');

      const server = createTempStaticServer(temp);
      const origin = await listen(server);
      const context = await browser.newContext({ serviceWorkers: 'allow' });
      const page = await context.newPage();
      try {
        await page.goto(origin, {
          waitUntil: 'domcontentloaded',
          timeout: PWA_TIMEOUT_MS,
        });
        await waitForController(page);
        assert.ok(
          await page.evaluate(
            (version) => caches.has(`asbuildo-shell-${version}`),
            firstBuild.version
          )
        );

        await fs.appendFile(join(temp, 'css', 'styles.css'), '\n/* versão PWA E2E 2 */\n', 'utf8');
        const secondBuild = await buildPrecacheManifest({ root: temp });
        assert.notEqual(secondBuild.version, firstBuild.version);
        await fs.writeFile(join(temp, 'sw-precache.js'), secondBuild.source, 'utf8');

        await page.evaluate(async () => {
          const registration = await navigator.serviceWorker.ready;
          await registration.update();
        });
        await page.waitForFunction(
          async () => {
            const reg = await navigator.serviceWorker.getRegistration();
            return Boolean(reg?.waiting);
          },
          { timeout: PWA_TIMEOUT_MS }
        );
        await page.waitForSelector('#pwa-update-banner:not(.hidden)', {
          timeout: PWA_TIMEOUT_MS,
        });
        await Promise.all([
          page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: PWA_TIMEOUT_MS }),
          page.click('#pwa-update-apply'),
        ]);
        await waitForController(page);
        await page.waitForFunction(
          async ({ current, previous }) =>
            (await caches.has(`asbuildo-shell-${current}`)) &&
            !(await caches.has(`asbuildo-shell-${previous}`)),
          { current: secondBuild.version, previous: firstBuild.version },
          { timeout: PWA_TIMEOUT_MS }
        );
        const keys = await page.evaluate(() => caches.keys());
        assert.ok(keys.includes(`asbuildo-shell-${secondBuild.version}`));
        assert.ok(!keys.includes(`asbuildo-shell-${firstBuild.version}`));
      } finally {
        await context.close();
        await closeServer(server);
        await fs.rm(temp, { recursive: true, force: true });
      }
    }
  );
});
