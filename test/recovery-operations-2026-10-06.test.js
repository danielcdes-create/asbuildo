import { it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { clearAllAsbuildoData, AI_PHOTO_CONSENT_KEY } from '../js/domain/privacy.js';
import { auditMongo } from '../scripts/audit-mongo.mjs';
import { createSession } from '../js/domain/session.js';
import { splitSessionForMongo, snapshotToMongoDoc } from '../scripts/mongo-documents.mjs';
import { recoveryReadonlyDb } from './helpers/recovery-readonly-mongo.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const workerSource = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const pwaShellSource = readFileSync(new URL('../js/app/shell/pwa.js', import.meta.url), 'utf8');
const privacySource = readFileSync(new URL('../js/domain/privacy.js', import.meta.url), 'utf8');
const mediaCodecSource = readFileSync(
  new URL('../js/domain/localMediaCodec.js', import.meta.url),
  'utf8'
);
const serverFixture = fileURLToPath(
  new URL('./helpers/recovery-server-fixture.js', import.meta.url)
);
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function requestInIsolatedServer(scenario) {
  const child = spawnSync(process.execPath, [serverFixture, scenario], {
    cwd: root,
    encoding: 'utf8',
    timeout: 30_000,
  });
  assert.equal(child.error, undefined, `Fixture failed: ${child.error?.message}`);
  assert.equal(child.signal, null, `Fixture terminated by ${child.signal}`);
  assert.equal(child.status, 0, `OP01: request terminated the server process. ${child.stderr}`);
  const result = JSON.parse(child.stdout.trim());
  assert.equal(result.healthStatus, 200, 'The server must remain available after the request.');
  return result;
}

for (const scenario of ['malformed-session', 'malformed-snapshot']) {
  it(`OP01: ${scenario} returns 400 and keeps health available`, { timeout: 45_000 }, () => {
    const response = requestInIsolatedServer(scenario);
    assert.equal(response.status, 400);
    assert.doesNotMatch(response.body, /URIError|at .*\.m?js|recovery-test-synthetic-token/);
  });
}
it(
  'OP01: store I/O failure returns 5xx without terminating the server',
  { timeout: 45_000 },
  () => {
    const response = requestInIsolatedServer('store-io');
    assert.ok(response.status >= 500 && response.status < 600);
    assert.doesNotMatch(response.body, /SYNTHETIC_STORE_IO_FAILURE|at .*\.m?js/);
  }
);
it('OP01 control: missing valid session returns 404 and preserves availability', () => {
  assert.equal(requestInIsolatedServer('valid-missing').status, 404);
});
it('OP01 control: unauthorized malformed path is rejected before decoding', () => {
  const response = requestInIsolatedServer('unauthorized');
  assert.ok([401, 403].includes(response.status));
});

function memoryStorage(initial, failRemoval = false) {
  const values = new Map(Object.entries(initial));
  return {
    get length() {
      return values.size;
    },
    key: (index) => [...values.keys()][index] ?? null,
    getItem: (key) => values.get(key) ?? null,
    removeItem(key) {
      if (failRemoval) throw new Error('SYNTHETIC_STORAGE_REMOVE_FAILURE');
      values.delete(key);
    },
  };
}
async function clearOutcome(stores) {
  try {
    return { rejected: false, result: await clearAllAsbuildoData(stores) };
  } catch (error) {
    return { rejected: true, error: error.message };
  }
}
function assertExplicitFailure(outcome, message) {
  const result = outcome.result;
  const failures = result?.errors ?? result?.failures;
  const hasFailures = Array.isArray(failures)
    ? failures.length > 0
    : failures && typeof failures === 'object'
      ? Object.keys(failures).length > 0
      : Boolean(failures);
  assert.ok(
    outcome.rejected || result?.ok === false || result?.complete === false || hasFailures,
    `${message}: ${JSON.stringify(outcome)}`
  );
}
it('OP03: failed Storage cleanup reports failure and preserves retryable data', async () => {
  const local = memoryStorage(
    { asbuildo_sensitive: 'draft', [AI_PHOTO_CONSENT_KEY]: 'consent', unrelated: 'keep' },
    true
  );
  const outcome = await clearOutcome({ local, session: null, cacheStorage: null });
  assert.equal(local.getItem('asbuildo_sensitive'), 'draft');
  assert.equal(local.getItem('unrelated'), 'keep');
  assertExplicitFailure(outcome, 'Storage error must not resolve as complete cleanup');
});
for (const mode of ['reject-delete', 'false-delete', 'reject-list']) {
  it(`OP03: ${mode} exposes incomplete cache cleanup after local success`, async () => {
    const local = memoryStorage({ asbuildo_sensitive: 'draft', unrelated: 'keep' });
    const remainingCaches = new Set(['asbuildo-shell-test']);
    const cacheStorage = {
      async keys() {
        if (mode === 'reject-list') throw new Error('SYNTHETIC_CACHE_LIST_FAILURE');
        return [...remainingCaches];
      },
      async delete() {
        if (mode === 'reject-delete') throw new Error('SYNTHETIC_CACHE_DELETE_FAILURE');
        return false;
      },
    };
    const outcome = await clearOutcome({ local, session: null, cacheStorage });
    assert.equal(
      local.getItem('asbuildo_sensitive'),
      null,
      'Confirmed local deletion must not be undone.'
    );
    assert.equal(local.getItem('unrelated'), 'keep');
    assert.equal(
      remainingCaches.has('asbuildo-shell-test'),
      true,
      'The negative fixture represents a cache that is still present, not concurrent successful removal.'
    );
    assertExplicitFailure(outcome, 'Cache error must be explicit and retryable');
  });
}
it('OP03 control: delete=false with a concurrently absent cache permits verified completion', async () => {
  const remaining = new Set(['asbuildo-shell-test']);
  const outcome = await clearOutcome({
    local: null,
    session: null,
    cacheStorage: {
      keys: async () => [...remaining],
      async delete(name) {
        remaining.delete(name);
        return false;
      },
    },
  });
  assert.deepEqual([...remaining], []);
  assert.equal(outcome.rejected, false);
  assert.notEqual(outcome.result?.ok, false);
  assert.notEqual(outcome.result?.complete, false);
});
it('OP03 control: successful cleanup removes owned data and preserves foreign stores', async () => {
  const local = memoryStorage({
    asbuildo_sensitive: 'draft',
    [AI_PHOTO_CONSENT_KEY]: 'consent',
    unrelated: 'keep',
  });
  const session = memoryStorage({ asbuildo_temp: 'temporary', unrelated: 'keep' });
  const names = new Set(['asbuildo-shell-test', 'foreign-cache']);
  const result = await clearAllAsbuildoData({
    local,
    session,
    cacheStorage: { keys: async () => [...names], delete: async (name) => names.delete(name) },
  });
  assert.equal(local.getItem('asbuildo_sensitive'), null);
  assert.equal(local.getItem(AI_PHOTO_CONSENT_KEY), null);
  assert.equal(session.getItem('asbuildo_temp'), null);
  assert.equal(local.getItem('unrelated'), 'keep');
  assert.equal(session.getItem('unrelated'), 'keep');
  assert.deepEqual([...names], ['foreign-cache']);
  assert.equal(result.localKeysRemoved, 2);
});

for (const mode of ['unregister-reject', 'get-registration-reject', 'unregister-no-effect']) {
  it(`OP03: ${mode} retains the immutable cache and reports retryable cleanup`, async () => {
    const caches = new Set(['asbuildo-shell-control', 'foreign-cache']);
    const registration = {
      scope: 'https://fixture.test/',
      active: { scriptURL: 'https://fixture.test/sw.js' },
      unregister: async () => {
        if (mode === 'unregister-reject') throw new Error('synthetic');
        return true;
      },
    };
    const result = await clearAllAsbuildoData({
      local: null,
      session: null,
      serviceWorker: {
        getRegistration: async () => {
          if (mode === 'get-registration-reject') throw new Error('synthetic');
          return registration;
        },
      },
      cacheStorage: { keys: async () => [...caches], delete: async (name) => caches.delete(name) },
    });
    assert.equal(result.complete, false);
    assert.equal(result.serviceWorkerCleared, false);
    assert.ok(result.errors.includes('serviceWorker:registration-not-cleared'));
    assert.deepEqual([...caches], ['asbuildo-shell-control', 'foreign-cache']);
  });
}

it('OP03 control: concurrently absent registration completes; an unrelated worker is preserved', async () => {
  for (const foreign of [false, true]) {
    let reads = 0,
      unregisters = 0;
    const registration = {
      scope: 'https://fixture.test/',
      active: { scriptURL: `https://fixture.test/${foreign ? 'foreign-worker.js' : 'sw.js'}` },
      unregister: async () => {
        unregisters++;
        return false;
      },
    };
    const caches = new Set(['asbuildo-shell-control', 'foreign-cache']);
    const result = await clearAllAsbuildoData({
      local: null,
      session: null,
      serviceWorker: {
        getRegistration: async () => (++reads === 1 || foreign ? registration : undefined),
      },
      cacheStorage: { keys: async () => [...caches], delete: async (name) => caches.delete(name) },
    });
    assert.equal(result.complete, true);
    assert.equal(result.serviceWorkerCleared, true);
    assert.equal(unregisters, foreign ? 0 : 1);
    assert.deepEqual([...caches], ['foreign-cache']);
  }
});

async function pwaFixture(action) {
  let version = 1;
  let failPath = null;
  let corruptPath = null;
  const shell = '<!doctype html><body><script type="module" src="/js/app.js"></script></body>';
  const moduleFor = (pathname, build) =>
    pathname === '/js/dep.js'
      ? build === 1
        ? "export const oldValue='v1';"
        : "export const newValue='v2';"
      : build === 1
        ? "import {oldValue} from './dep.js';document.body.dataset.boot=oldValue;"
        : "import {newValue} from './dep.js';document.body.dataset.boot=newValue;";
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://fixture.test').pathname;
    if (pathname === failPath) {
      req.socket.destroy();
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', pathname.endsWith('.js') ? 'text/javascript' : 'text/html');
    if (pathname === '/sw.js') res.end(workerSource);
    else if (pathname === '/pwa-shell.js') res.end(pwaShellSource);
    else if (pathname === '/privacy.js') res.end(privacySource);
    else if (pathname === '/localMediaCodec.js') res.end(mediaCodecSource);
    else if (pathname === '/sw-precache.js') {
      const assets = ['./index.html', './js/app.js', './js/dep.js'];
      const integrity = Object.fromEntries(
        assets.map((asset) => [
          asset,
          createHash('sha256')
            .update(asset === './index.html' ? shell : moduleFor(asset.slice(1), version))
            .digest('hex'),
        ])
      );
      res.end(
        `self.__ASBUILDO_PRECACHE=${JSON.stringify({ version: `v${version}`, assets, integrity })};`
      );
    } else if (pathname === '/js/dep.js' || pathname === '/js/app.js')
      res.end(moduleFor(pathname, pathname === corruptPath ? 1 : version));
    else res.end(shell);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext();
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}`, { waitUntil: 'networkidle' });
    await page.evaluate(async () => {
      await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
      await navigator.serviceWorker.ready;
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(
      () => navigator.serviceWorker.controller && document.body.dataset.boot === 'v1',
      null,
      { timeout: 10_000 }
    );
    await page.evaluate(() =>
      localStorage.setItem('asbuildo_synthetic_draft', 'preserve-original-draft')
    );
    await action({
      context,
      page,
      errors,
      deploy(failure = null, corruption = null) {
        version = 2;
        failPath = failure;
        corruptPath = corruption;
      },
    });
  } finally {
    try {
      await browser?.close();
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  }
}
it(
  'OP02: a 200 response from another build fails integrity and keeps V1 usable',
  { timeout: 30_000 },
  async () => {
    await pwaFixture(async ({ page, errors, deploy }) => {
      deploy(null, '/js/dep.js');
      const update = await page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        await registration.update();
        const candidate = registration.installing;
        if (candidate && !['installed', 'redundant'].includes(candidate.state))
          await new Promise((resolve) =>
            candidate.addEventListener('statechange', () => {
              if (['installed', 'redundant'].includes(candidate.state)) resolve();
            })
          );
        return { waiting: Boolean(registration.waiting), state: candidate?.state };
      });
      assert.equal(
        update.waiting,
        false,
        'A mixed candidate must not be available for activation.'
      );
      if (update.state) assert.equal(update.state, 'redundant');
      await page.reload({ waitUntil: 'networkidle' });
      assert.equal(await page.evaluate(() => document.body.dataset.boot), 'v1');
      assert.equal(
        await page.evaluate(() => localStorage.getItem('asbuildo_synthetic_draft')),
        'preserve-original-draft'
      );
      assert.deepEqual(errors, []);
    });
  }
);
for (const failedAsset of ['/js/dep.js', '/js/app.js']) {
  it(
    `OP02: interrupted ${failedAsset} update preserves a coherent executable build`,
    { timeout: 30_000 },
    async () => {
      await pwaFixture(async ({ page, errors, deploy }) => {
        deploy(failedAsset);
        await page.reload({ waitUntil: 'networkidle' });
        const state = await page.evaluate(async () => {
          const names = await caches.keys();
          const oldCache = names.includes('asbuildo-shell-v1')
            ? await caches.open('asbuildo-shell-v1')
            : null;
          const app = oldCache ? await oldCache.match('/js/app.js') : null;
          const dep = oldCache ? await oldCache.match('/js/dep.js') : null;
          return {
            boot: document.body.dataset.boot ?? null,
            draft: localStorage.getItem('asbuildo_synthetic_draft'),
            app: app ? await app.text() : null,
            dep: dep ? await dep.text() : null,
          };
        });
        assert.equal(state.draft, 'preserve-original-draft');
        assert.ok(
          ['v1', 'v2'].includes(state.boot),
          `OP02: mixed build failed to boot: ${JSON.stringify({ state, errors })}`
        );
        assert.deepEqual(errors, []);
        if (state.app !== null)
          assert.match(state.app, /oldValue/, 'V1 cache must remain immutable.');
        if (state.dep !== null)
          assert.match(state.dep, /oldValue/, 'V1 dependency must remain immutable.');
      });
    }
  );
}
it(
  'OP02 control: previously installed V1 boots offline and keeps draft',
  { timeout: 30_000 },
  async () => {
    await pwaFixture(async ({ context, page, errors }) => {
      await context.setOffline(true);
      await page.reload({ waitUntil: 'networkidle' });
      assert.equal(await page.evaluate(() => document.body.dataset.boot), 'v1');
      assert.equal(
        await page.evaluate(() => localStorage.getItem('asbuildo_synthetic_draft')),
        'preserve-original-draft'
      );
      assert.deepEqual(errors, []);
    });
  }
);
it(
  'OP02 control: complete V2 deployment boots and preserves draft',
  { timeout: 30_000 },
  async () => {
    await pwaFixture(async ({ page, errors, deploy }) => {
      deploy();
      const activation = await page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        await registration.update();
        const candidate = registration.installing ?? registration.waiting;
        if (!candidate) throw new Error('V2 candidate was not created');
        const waitForState = (state) =>
          new Promise((resolve, reject) => {
            const timeout = setTimeout(
              () => reject(new Error(`Candidate remained ${candidate.state}`)),
              10000
            );
            const check = () => {
              if (candidate.state === 'redundant') {
                clearTimeout(timeout);
                candidate.removeEventListener('statechange', check);
                reject(new Error('V2 candidate became redundant'));
              } else if (candidate.state === state) {
                clearTimeout(timeout);
                candidate.removeEventListener('statechange', check);
                resolve();
              }
            };
            candidate.addEventListener('statechange', check);
            check();
          });
        await waitForState('installed');
        const activated = waitForState('activated');
        candidate.postMessage({ type: 'SKIP_WAITING' });
        await activated;
        return {
          activeIsCandidate: registration.active === candidate,
          caches: await caches.keys(),
          state: candidate.state,
        };
      });
      assert.equal(activation.activeIsCandidate, true, JSON.stringify(activation));
      assert.deepEqual(activation.caches, ['asbuildo-shell-v2'], JSON.stringify(activation));
      await page.reload({ waitUntil: 'networkidle' });
      const observed = await page.evaluate(async () => ({
        boot: document.body.dataset.boot,
        caches: await Promise.all(
          (await caches.keys()).map(async (name) => ({
            name,
            app: await (await (await caches.open(name)).match('/js/app.js'))?.text(),
          }))
        ),
        active: (await navigator.serviceWorker.getRegistration()).active?.state,
        waiting: (await navigator.serviceWorker.getRegistration()).waiting?.state,
      }));
      assert.equal(observed.boot, 'v2', JSON.stringify(observed));
      assert.equal(
        await page.evaluate(() => localStorage.getItem('asbuildo_synthetic_draft')),
        'preserve-original-draft'
      );
      assert.deepEqual(errors, []);
    });
  }
);

it(
  'OP02: update waits for drafts in every tab and reloads all acknowledged tabs',
  { timeout: 30_000 },
  async () => {
    await pwaFixture(async ({ context, page, errors, deploy }) => {
      async function attachShell(target, blocked) {
        await target.evaluate(async (block) => {
          window.recoveryBlockUpdate = block;
          const panel = document.createElement('div');
          panel.innerHTML =
            '<div id="pwa-update-banner" class="hidden"></div><button id="pwa-update-apply">Update</button>';
          document.body.append(panel);
          const { createPwaShell } = await import('/pwa-shell.js');
          await createPwaShell((id) => document.getElementById(id), undefined, {
            beforeUpdate: () => !window.recoveryBlockUpdate,
          }).registerPwa();
          window.recoveryOriginalController = navigator.serviceWorker.controller;
        }, blocked);
      }
      await attachShell(page, false);
      const other = await context.newPage();
      other.on('pageerror', (error) => errors.push(error.message));
      await other.goto(page.url(), { waitUntil: 'networkidle' });
      await attachShell(other, true);
      await other.evaluate(() => {
        window.recoveryPartialReading = '1234';
      });
      deploy();
      await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
      await page.waitForFunction(async () =>
        Boolean((await navigator.serviceWorker.getRegistration()).waiting)
      );
      await page.click('#pwa-update-apply');
      await page.waitForFunction(
        () => document.getElementById('pwa-update-banner').dataset.updateDeferred === 'true'
      );
      assert.equal(
        await page.evaluate(
          () => navigator.serviceWorker.controller === window.recoveryOriginalController
        ),
        true
      );
      assert.equal(await other.evaluate(() => window.recoveryPartialReading), '1234');
      assert.equal(await other.evaluate(() => document.body.dataset.boot), 'v1');
      await other.evaluate(() => {
        localStorage.setItem('asbuildo_saved_reading', window.recoveryPartialReading);
        window.recoveryBlockUpdate = false;
      });
      await Promise.all([
        page.waitForNavigation({ waitUntil: 'networkidle' }),
        other.waitForNavigation({ waitUntil: 'networkidle' }),
        page.click('#pwa-update-apply'),
      ]);
      assert.equal(await page.evaluate(() => document.body.dataset.boot), 'v2');
      assert.equal(await other.evaluate(() => document.body.dataset.boot), 'v2');
      assert.equal(
        await other.evaluate(() => localStorage.getItem('asbuildo_saved_reading')),
        '1234'
      );
      assert.equal(
        await page.evaluate(() => localStorage.getItem('asbuildo_synthetic_draft')),
        'preserve-original-draft'
      );
      assert.deepEqual(errors, []);
    });
  }
);

it(
  'OP03: blocked real IndexedDB cleanup is partial and can be retried after closing its owner',
  { timeout: 30_000 },
  async () => {
    await pwaFixture(async ({ page }) => {
      const result = await page.evaluate(async () => {
        const { clearAllAsbuildoData } = await import('/privacy.js');
        const db = await new Promise((resolve, reject) => {
          const request = globalThis.indexedDB.open('asbuildo_measurement_media_v1', 2);
          request.onupgradeneeded = () => request.result.createObjectStore('synthetic');
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        await new Promise((resolve, reject) => {
          const transaction = db.transaction('synthetic', 'readwrite');
          transaction.objectStore('synthetic').put('original-bytes-placeholder', 'original');
          transaction.oncomplete = resolve;
          transaction.onerror = () => reject(transaction.error);
        });
        localStorage.setItem('asbuildo_sensitive', 'draft');
        localStorage.setItem('foreign', 'keep');
        const partial = await clearAllAsbuildoData({ session: null, cacheStorage: null });
        const afterPartial = {
          sensitive: localStorage.getItem('asbuildo_sensitive'),
          foreign: localStorage.getItem('foreign'),
        };
        const original = await new Promise((resolve, reject) => {
          const read = db.transaction('synthetic').objectStore('synthetic').get('original');
          read.onsuccess = () => resolve(read.result);
          read.onerror = () => reject(read.error);
        });
        db.close();
        const retried = await clearAllAsbuildoData({ session: null, cacheStorage: null });
        return {
          partial,
          afterPartial,
          original,
          retried,
          remaining: await globalThis.indexedDB.databases(),
          foreign: localStorage.getItem('foreign'),
        };
      });
      assert.equal(result.partial.complete, false);
      assert.equal(result.partial.indexedDbCleared, false);
      assert.equal(result.partial.localStorageCleared, true);
      assert.ok(result.partial.errors.some((error) => error.startsWith('indexedDB:')));
      assert.equal(result.afterPartial.sensitive, null);
      assert.equal(result.afterPartial.foreign, 'keep');
      assert.equal(result.original, 'original-bytes-placeholder');
      assert.equal(result.retried.complete, true);
      assert.ok(!result.remaining.some((row) => row.name === 'asbuildo_measurement_media_v1'));
      assert.equal(result.foreign, 'keep');
    });
  }
);

it(
  'OP02/OP03: complete privacy reset can reopen and reinstall the same PWA build offline',
  { timeout: 30000 },
  async () => {
    await pwaFixture(async ({ context, page, errors }) => {
      const cleared = await page.evaluate(async () => {
        const { clearAllAsbuildoData } = await import('/privacy.js');
        localStorage.setItem('foreign-data', 'keep');
        return clearAllAsbuildoData({ session: null });
      });
      assert.equal(cleared.complete, true);
      await page.reload({ waitUntil: 'networkidle' });
      assert.equal(await page.evaluate(() => document.body.dataset.boot), 'v1');
      const data = await page.evaluate(() => ({
        erased: localStorage.getItem('asbuildo_synthetic_draft'),
        foreign: localStorage.getItem('foreign-data'),
      }));
      assert.deepEqual(data, { erased: null, foreign: 'keep' });
      await page.evaluate(async () => {
        await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
        await navigator.serviceWorker.ready;
      });
      await page.waitForFunction(async () => caches.has('asbuildo-shell-v1'));
      await context.setOffline(true);
      await page.reload({ waitUntil: 'networkidle' });
      assert.equal(await page.evaluate(() => document.body.dataset.boot), 'v1');
      assert.deepEqual(errors, []);
    });
  }
);

it('OP04: lockfile excludes compression versions affected by GHSA-vc2v-76pw-4v95', () => {
  const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
  const vulnerable = Object.entries(lock.packages)
    .filter(([key, row]) => {
      if (!/(?:^|\/)node_modules\/compression$/.test(key)) return false;
      const match = /^(\d+)\.(\d+)\.(\d+)/.exec(row.version);
      assert.ok(match, `Unrecognized compression version: ${row.version}`);
      const [major, minor, patch] = match.slice(1).map(Number);
      return major < 1 || (major === 1 && (minor < 8 || (minor === 8 && patch < 2)));
    })
    .map(([key, row]) => ({ path: key, version: row.version }));
  assert.deepEqual(vulnerable, [], 'Known advisory remains in the installed dependency graph.');
});

function clarifiedSession(id, bytes = '') {
  const session = { ...createSession(), id, roomName: 'Synthetic room' };
  session.clarifiedPhotos = [
    {
      id: 'clar_shared',
      dataUrl: bytes,
      fileName: 'croqui-synthetic.png',
      addedAt: '2026-10-06T00:00:00.000Z',
      sourceIndex: 0,
    },
  ];
  return session;
}
async function missingMedia(sessions, media) {
  const data = { sessions, media };
  const before = JSON.stringify(data);
  const db = recoveryReadonlyDb(data);
  const report = await auditMongo(db);
  assert.deepEqual(db.mutations, []);
  assert.equal(JSON.stringify(data), before, 'Read-only audit must preserve source evidence.');
  return report.findings.filter((finding) => finding.kind === 'missing_media');
}
it('OP06 control: metadata-only croqui remains missing even when another session has identical local ID', async () => {
  const missing = splitSessionForMongo(clarifiedSession('sess_recovery_missing'));
  const other = splitSessionForMongo(clarifiedSession('sess_recovery_other', PNG));
  const findings = await missingMedia([missing.sessionDoc, other.sessionDoc], other.media);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].sessionId, missing.sessionDoc._id);
  assert.equal(findings[0].referenceId, 'clar_shared');
});
it('OP06 control: restoring original bytes closes only the matching session reference', async () => {
  const a = splitSessionForMongo(clarifiedSession('sess_recovery_a'));
  const b = splitSessionForMongo(clarifiedSession('sess_recovery_b'));
  const restored = splitSessionForMongo(clarifiedSession('sess_recovery_a', PNG));
  const before = await missingMedia([a.sessionDoc, b.sessionDoc], []);
  const after = await missingMedia([a.sessionDoc, b.sessionDoc], restored.media);
  assert.equal(before.length, 2);
  assert.deepEqual(
    after.map((finding) => finding.sessionId),
    ['sess_recovery_b']
  );
  assert.equal(
    restored.media[0].dataUrl,
    PNG,
    'Synthetic original bytes must not be invented or modified.'
  );
  assert.equal(a.sessionDoc._id, restored.sessionDoc._id);
});

it('SP07/OP05: audit accepts a versioned snapshot tombstone and preserves its historical body', async () => {
  const session = createSession();
  const doc = snapshotToMongoDoc({
    id: 'snap_recovery_retired',
    sessionId: session.id,
    session,
    reason: 'recovery_control',
  });
  doc.deletedSnapshot = {
    version: 1,
    deletedAt: new Date('2026-10-06T00:00:00Z'),
    operationId: 'ca955528-48e1-49b7-938d-802637c14f34',
  };
  const before = JSON.stringify(doc);
  const db = recoveryReadonlyDb({ snapshots: [doc] });
  const report = await auditMongo(db);
  assert.equal(report.ok, true, JSON.stringify(report.findings));
  assert.equal(JSON.stringify(doc), before);
  assert.deepEqual(db.mutations, []);
});

it('SP07/OP05: malformed tombstone or unreadable retired body remains an audit finding', async () => {
  const session = createSession();
  const valid = snapshotToMongoDoc({
    id: 'snap_recovery_malformed',
    sessionId: session.id,
    session,
    reason: 'recovery_control',
  });
  const malformed = {
    ...valid,
    deletedSnapshot: { version: 1, deletedAt: 'invalid', operationId: '' },
  };
  const broken = {
    ...valid,
    _id: 'snap_recovery_broken_body',
    session: null,
    deletedSnapshot: {
      version: 1,
      deletedAt: new Date(),
      operationId: 'ca955528-48e1-49b7-938d-802637c14f34',
    },
  };
  const report = await auditMongo(recoveryReadonlyDb({ snapshots: [malformed, broken] }));
  assert.ok(
    report.findings.some(
      (row) => row.kind === 'malformed_snapshot_tombstone' && row.id === malformed._id
    )
  );
  assert.ok(
    report.findings.some((row) => row.kind === 'unreadable_snapshot' && row.id === broken._id)
  );
});
