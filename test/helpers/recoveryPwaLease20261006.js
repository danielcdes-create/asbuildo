import http from 'node:http';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { buildHealthPayload } from '../../scripts/dev-server.mjs';
import { seedRecoveryUiSession } from './recoveryUi20261006.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const MIME = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webmanifest': 'application/manifest+json',
};

/** Real immutable app graph and real worker; all persistence is in an ephemeral context. */
export async function openRecoveryPwaLease(browser, locale = 'pt-BR') {
  const manifestContext = { self: {} };
  vm.runInNewContext(await readFile(path.join(ROOT, 'sw-precache.js'), 'utf8'), manifestContext);
  const assets = [...manifestContext.self.__ASBUILDO_PRECACHE.assets];
  const contents = new Map(
    await Promise.all(
      assets.map(async (asset) => [asset.slice(1), await readFile(path.join(ROOT, asset.slice(2)))])
    )
  );
  const worker = await readFile(path.join(ROOT, 'sw.js'));
  let version = 1;
  function bytes(name, build) {
    if (name === '/js/app.js')
      return Buffer.concat([
        contents.get(name),
        Buffer.from(
          `\nwindow.recoveryUi={ctx,ui}; document.body.dataset.recoveryBuild='v${build}';\n`
        ),
      ]);
    return contents.get(name);
  }
  const server = http.createServer((req, res) => {
    const name = new URL(req.url, 'http://127.0.0.1').pathname;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Type',
      MIME[path.extname(name === '/' ? '/index.html' : name)] || 'text/plain'
    );
    if (name === '/api/health') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(buildHealthPayload(undefined, { syncAuthRequired: false })));
    } else if (name.startsWith('/api/')) {
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          ok: true,
          syncEnabled: false,
          configured: false,
          enabled: false,
          available: false,
        })
      );
    } else if (name === '/sw.js') res.end(worker);
    else if (name === '/lease-shell.html') {
      res.setHeader('Content-Type', 'text/html');
      res.end(
        '<!doctype html><html><body><input id="draft"><div id="pwa-update-banner" class="hidden"></div><button id="pwa-update-apply">Update</button></body></html>'
      );
    } else if (name === '/sw-precache.js') {
      const integrity = Object.fromEntries(
        assets.map((asset) => [
          asset,
          createHash('sha256')
            .update(bytes(asset.slice(1), version))
            .digest('hex'),
        ])
      );
      res.end(
        `self.__ASBUILDO_PRECACHE=${JSON.stringify({ version: `recovery-lease-v${version}`, assets, integrity })};`
      );
    } else {
      const body = bytes(name === '/' ? '/index.html' : name, version);
      if (!body) res.writeHead(404);
      res.end(body || 'not found');
    }
  });
  let context;
  const errors = [];
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const origin = `http://127.0.0.1:${server.address().port}`;
    context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    context.setDefaultTimeout(30000);
    await context.route('**/*', (route) =>
      route
        .request()
        .url()
        .startsWith(origin + '/')
        ? route.continue()
        : route.abort()
    );
    async function openPage(hold = false) {
      const target = await context.newPage();
      target.on('pageerror', (error) => errors.push(error.message));
      await target.addInitScript(
        ({ holdAck }) => {
          localStorage.setItem('asbuildo_onboarding_done_v1', '1');
          window.recoveryHoldAck = holdAck;
          window.recoveryReceived = [];
          window.recoveryPosted = [];
          navigator.serviceWorker.addEventListener(
            'message',
            (event) => {
              window.recoveryReceived.push({
                ...event.data,
                controllerIsSource: event.source === navigator.serviceWorker.controller,
              });
              if (event.data?.type === 'PREPARE_UPDATE')
                window.recoveryControllerBeforeUpdate = navigator.serviceWorker.controller;
              if (event.data?.type === 'RELOAD_AFTER_UPDATE' && window.recoveryHoldReload) {
                event.stopImmediatePropagation();
                window.recoveryHeldReloadSource = event.source;
                window.recoveryReleaseReload = () => {
                  window.recoveryHoldReload = false;
                  navigator.serviceWorker.dispatchEvent(
                    new window.MessageEvent('message', { data: event.data, source: event.source })
                  );
                };
              }
            },
            true
          );
          navigator.serviceWorker.addEventListener('controllerchange', () =>
            window.recoveryReceived.push({ type: 'CONTROLLER_CHANGED' })
          );
          const send = window.ServiceWorker.prototype.postMessage;
          window.ServiceWorker.prototype.postMessage = function (data, ...args) {
            window.recoveryPosted.push(data);
            if (data?.type === 'UPDATE_READY') {
              window.recoveryAck = data;
              if (window.recoveryHoldAck) {
                window.recoveryReleaseAck = () => send.call(this, data, ...args);
                return;
              }
            }
            return send.call(this, data, ...args);
          };
        },
        { holdAck: hold }
      );
      await target.goto(origin, { waitUntil: 'domcontentloaded', timeout: 45000 });
      await target.waitForFunction(
        () => window.recoveryUi && !document.body.hasAttribute('data-app-loading'),
        null,
        { timeout: 45000 }
      );
      return target;
    }
    const page = await openPage();
    await page.waitForFunction(
      async () => Boolean((await navigator.serviceWorker.getRegistration())?.active),
      null,
      { timeout: 45000 }
    );
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(
      () =>
        window.recoveryUi &&
        navigator.serviceWorker.controller &&
        !document.body.hasAttribute('data-app-loading'),
      null,
      { timeout: 45000 }
    );
    const id = await seedRecoveryUiSession(page);
    if (locale === 'en-US') {
      await page.click('#btn-open-settings');
      await page.selectOption('#cfg-locale', locale);
      await page.click('#btn-settings-back');
    }
    await page.evaluate(() => window.recoveryUi.ui.openGuideAtStepId('pro_ceiling_height_default'));
    await page.locator('#r1').waitFor({ state: 'visible' });
    return {
      page,
      errors,
      id,
      async other(hold = false) {
        const target = await openPage(hold);
        await target.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
        await target.evaluate(() =>
          window.recoveryUi.ui.openGuideAtStepId('pro_ceiling_height_default')
        );
        await target.locator('#r1').waitFor({ state: 'visible' });
        return target;
      },
      async shell() {
        const target = await context.newPage();
        target.on('pageerror', (error) => errors.push(error.message));
        await target.goto(origin + '/lease-shell.html', { waitUntil: 'domcontentloaded' });
        return target;
      },
      async deploy() {
        version++;
        await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
        await page.waitForFunction(async () =>
          Boolean((await navigator.serviceWorker.getRegistration()).waiting)
        );
        await page.locator('#pwa-update-apply').waitFor({ state: 'visible' });
      },
      async close() {
        try {
          await context.close();
        } finally {
          server.closeAllConnections();
          await new Promise((resolve) => server.close(resolve));
        }
      },
    };
  } catch (error) {
    try {
      await context?.close();
    } finally {
      server.closeAllConnections();
      if (server.listening) await new Promise((resolve) => server.close(resolve));
    }
    throw error;
  }
}
