import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { validateHealthPayload } from '../scripts/dev-server.mjs';

const root = join(import.meta.dirname, '..');
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

function resolveRustBinary() {
  const exe = process.platform === 'win32' ? 'asbuildo-server.exe' : 'asbuildo-server';
  const releasePath = join(root, 'target', 'release', exe);
  const debugPath = join(root, 'target', 'debug', exe);
  if (existsSync(releasePath)) return releasePath;
  if (existsSync(debugPath)) return debugPath;
  execFileSync('cargo', ['build', '--release', '-p', 'asbuildo-server'], {
    cwd: root,
    stdio: 'inherit',
  });
  return releasePath;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close((err) => (err ? reject(err) : resolve(port)));
    });
  });
}

async function waitForHealth(origin, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = null;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${origin}/api/health`);
      if (res.ok) return await res.json();
    } catch (err) {
      lastErr = err;
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Rust asbuildo-server health timeout: ${lastErr?.message || 'unreachable'}`);
}

describe('Rust asbuildo-server + UX/UI v2.0.0 E2E (Desktop 1440x900 & Mobile 390x844)', () => {
  let child = null;
  let port = 0;
  let origin = '';
  let syncDir = '';
  let binPath = '';
  let browser = null;
  const SYNC_TOKEN = 'rust-e2e-sync-secret';

  before(async () => {
    binPath = resolveRustBinary();
    port = await getFreePort();
    origin = `http://127.0.0.1:${port}`;
    syncDir = mkdtempSync(join(tmpdir(), 'asbuildo-rust-e2e-'));

    child = spawn(binPath, [], {
      cwd: root,
      env: {
        ...process.env,
        ASBUILDO_NO_DOTENV: '1',
        ASBUILDO_ALLOW_LAN: '0',
        HOST: '127.0.0.1',
        PORT: String(port),
        ASBUILDO_ROOT: root,
        ASBUILDO_SYNC_DIR: syncDir,
        ASBUILDO_SYNC_TOKEN: SYNC_TOKEN,
        ASBUILDO_TAILSCALE_SERVE: '0',
        MONGO_URI: '',
        MONGODB_URI: '',
        MONGO_DIRECT_URI: '',
        MONGODB_DIRECT_URI: '',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    await waitForHealth(origin);
    browser = await chromium.launch({ headless: true });
  });

  after(async () => {
    await browser?.close();
    if (child && !child.killed) {
      child.kill();
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 2000);
        child.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    if (syncDir) {
      try {
        rmSync(syncDir, { recursive: true, force: true });
      } catch {
        /* ignore cleanup lock on Windows */
      }
    }
  });

  it('valida /api/health assinado, --health-check CLI, cabeçalhos de segurança e Sync D-S5 em Rust', async () => {
    const res = await fetch(`${origin}/api/health`);
    assert.equal(res.status, 200);
    const health = await res.json();
    assert.equal(health.ok, true);
    assert.equal(health.app, 'asbuildo');
    assert.equal(health.version, '2.0.0');
    assert.equal(health.syncAuthRequired, true);
    assert.equal(validateHealthPayload(health), true);

    execFileSync(binPath, ['--health-check', String(port), '127.0.0.1'], {
      cwd: root,
      stdio: 'pipe',
    });

    const htmlRes = await fetch(`${origin}/`);
    assert.equal(htmlRes.status, 200);
    assert.match(htmlRes.headers.get('content-security-policy') || '', /default-src 'self'/);
    assert.match(htmlRes.headers.get('permissions-policy') || '', /bluetooth=\(self\)/);
    assert.equal(htmlRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(htmlRes.headers.get('x-frame-options'), 'DENY');
    assert.match(htmlRes.headers.get('set-cookie') || '', /asbuildo_ai_session=.*HttpOnly/i);

    const unauth = await fetch(`${origin}/api/sync/status`);
    assert.equal(unauth.status, 401);

    const putRes = await fetch(`${origin}/api/sync/sessions/sess_rust_e2e`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Asbuildo-Sync-Token': SYNC_TOKEN,
      },
      body: JSON.stringify({
        expectedServerRevision: 0,
        format: 'asbuildo-session-v1',
        formatVersion: 1,
        exportedAt: '2026-11-21T12:00:00.000Z',
        libraryMeta: { title: 'Cozinha Rust', projectName: 'Obra Alpha' },
        session: {
          id: 'sess_rust_e2e',
          version: 10,
          sessionSchemaVersion: 10,
          roomName: 'Cozinha Rust',
          workName: 'Obra Alpha',
          stage: 'intake',
          profileId: 'kitchen',
          measures: {},
        },
      }),
    });
    assert.equal(putRes.status, 200);
    const putJson = await putRes.json();
    assert.equal(putJson.ok, true);

    const catRes = await fetch(`${origin}/api/sync/library`, {
      headers: { 'X-Asbuildo-Sync-Token': SYNC_TOKEN },
    });
    assert.equal(catRes.status, 200);
    const catJson = await catRes.json();
    const entries = catJson.library?.entries || catJson.entries || [];
    assert.equal(entries.length, 1);
    assert.equal(entries[0].title, 'Cozinha Rust');

    const delRes = await fetch(`${origin}/api/sync/sessions/sess_rust_e2e`, {
      method: 'DELETE',
      headers: { 'X-Asbuildo-Sync-Token': SYNC_TOKEN },
    });
    assert.equal(delRes.status, 200);
  });

  it('valida UX/UI completa em Desktop (1440x900) e Mobile (390x844) sem erros ou 401 no boot', async () => {
    const screenshotDir = process.env.ASBUILDO_VISUAL_SCREENSHOT_DIR || '';
    if (screenshotDir) mkdirSync(screenshotDir, { recursive: true });

    // --- DESKTOP 1440x900 ---
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const pageErrors = [];
    const status401Urls = [];
    desktop.on('pageerror', (err) => pageErrors.push(err.message));
    desktop.on('response', (res) => {
      if (res.status() === 401) status401Urls.push(res.url());
    });

    try {
      await desktop.goto(origin, { waitUntil: 'networkidle' });
      await desktop.evaluate(() => {
        document.getElementById('onboarding-dialog')?.close?.();
        document.body.removeAttribute('inert');
      });

      // F-20: zero chamadas 401 ruidosas ao abrir sem token de sync
      assert.deepEqual(status401Urls, []);

      // INA01-INA03: elementos mortos removidos do DOM
      const retiredCount = await desktop.evaluate(
        () =>
          [
            'photo-annotator',
            'scope-strategy-focus',
            'guide-mode-badge',
            'guide-mode-toggle-wrap',
          ].filter((id) => document.getElementById(id) !== null).length
      );
      assert.equal(retiredCount, 0);

      // F-01: auto-inferência de perfil por quick tag / nome do cômodo
      await desktop.click('[data-place-tag="Banheiro"]');
      assert.equal(await desktop.inputValue('#room-name'), 'Banheiro');
      assert.equal(await desktop.inputValue('#cfg-profile'), 'bathroom');

      await desktop.click('[data-place-tag="Cozinha"]');
      assert.equal(await desktop.inputValue('#cfg-profile'), 'kitchen');

      // Foto ampla para habilitar navegação
      await desktop.setInputFiles('#photo-input', {
        name: 'kitchen.png',
        mimeType: 'image/png',
        buffer: PNG_1X1,
      });
      await desktop.waitForFunction(() =>
        document.querySelector('#wide-photo-count')?.textContent?.includes('1')
      );

      // F-09: split-pane Desktop (>= 1100px) em 2 colunas sem overflow horizontal
      const intakeLayout = await desktop.evaluate(() => {
        const grid = document.querySelector('#panel-intake .scope-split-grid');
        const cols = grid ? globalThis.getComputedStyle(grid).gridTemplateColumns.split(' ') : [];
        return {
          colCount: cols.length,
          noOverflow: document.documentElement.scrollWidth <= window.innerWidth,
        };
      });
      assert.equal(intakeLayout.colCount, 2);
      assert.equal(intakeLayout.noOverflow, true);

      if (screenshotDir) {
        await desktop.screenshot({ path: join(screenshotDir, 'desktop-intake-1440.png') });
      }

      // F-06 & F-05: clique direto em "3 · Revisar" a partir do Escopo + Hash Router
      await desktop.click('#badge-review');
      await desktop.waitForSelector('#panel-review:not(.hidden)');
      assert.match(await desktop.evaluate(() => window.location.hash), /^#\/room\/[^/]+\/review/);

      // F-09 & F-16: KPI strip (4 cards), barra de filtros da tabela e botão #btn-new não-destrutivo
      assert.equal(await desktop.locator('#review-kpi-strip .review-kpi-card').count(), 4);
      assert.equal(await desktop.locator('#review-table-toolbar [data-review-filter]').count(), 4);
      const btnNewDanger = await desktop.evaluate(() =>
        document.getElementById('btn-new')?.classList.contains('danger')
      );
      assert.equal(btnNewDanger, false);

      if (screenshotDir) {
        await desktop.screenshot({ path: join(screenshotDir, 'desktop-review-1440.png') });
      }

      // F-05: navegação por hash (#/projects -> #/settings -> Voltar)
      await desktop.click('#btn-open-home');
      await desktop.waitForSelector('#panel-home:not(.hidden)');
      assert.equal(await desktop.evaluate(() => window.location.hash), '#/projects');
      assert.equal(await desktop.locator('#library-search').count(), 1);

      await desktop.click('#btn-open-settings');
      await desktop.waitForSelector('#panel-settings:not(.hidden)');
      assert.equal(await desktop.evaluate(() => window.location.hash), '#/settings');

      await desktop.goBack();
      await desktop.waitForSelector('#panel-home:not(.hidden)');

      // F-14: modal unificado <dialog class="app-modal"> (ex.: Reindexar em Ajustes)
      await desktop.click('#btn-open-settings');
      await desktop.click('#btn-reindex-library');
      assert.equal(await desktop.locator('dialog.app-modal[open]').count(), 1);
      await desktop.locator('dialog.app-modal[open] [data-modal-action="cancel"]').click();
      assert.equal(await desktop.locator('dialog.app-modal[open]').count(), 0);

      // F-17: Modo Sol sem botões fantasma branco-sobre-branco
      await desktop.check('#cfg-sun-mode');
      const sunContrastOk = await desktop.evaluate(() => {
        const btn = document.getElementById('btn-reindex-library');
        if (!btn) return false;
        const st = globalThis.getComputedStyle(btn);
        return document.body.classList.contains('sun-mode') && st.color !== 'rgb(255, 255, 255)';
      });
      assert.equal(sunContrastOk, true);
      if (screenshotDir) {
        await desktop.screenshot({ path: join(screenshotDir, 'desktop-sunmode-1440.png') });
      }
      await desktop.uncheck('#cfg-sun-mode');

      assert.deepEqual(pageErrors, []);
    } finally {
      await desktop.close();
    }

    // --- MOBILE 390x844 (Modo Profissional: F-03, F-07, F-08, F-10, F-19) ---
    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const mobileErrors = [];
    mobile.on('pageerror', (err) => mobileErrors.push(err.message));

    try {
      await mobile.goto(origin, { waitUntil: 'networkidle' });
      await mobile.evaluate(() => {
        document.getElementById('onboarding-dialog')?.close?.();
        document.body.removeAttribute('inert');
      });

      // Cria novo ambiente (captura unificada Profissional)
      await mobile.click('#btn-open-home');
      await mobile.click('#btn-new-environment');
      await mobile.fill('#new-env-name', 'Suíte Casal');
      await mobile.click('#btn-new-env-confirm');
      await mobile.waitForSelector('#panel-intake:not(.hidden)');
      assert.equal(await mobile.inputValue('#cfg-profile'), 'living');

      await mobile.setInputFiles('#photo-input', {
        name: 'suite.png',
        mimeType: 'image/png',
        buffer: PNG_1X1,
      });
      await mobile.waitForFunction(() =>
        document.querySelector('#wide-photo-count')?.textContent?.includes('1')
      );

      // F-19: sem overflow horizontal no mobile com barra fixa unificada
      assert.equal(
        await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        true
      );
      if (screenshotDir) {
        await mobile.screenshot({ path: join(screenshotDir, 'mobile-intake-390.png') });
      }

      await mobile.click('#btn-start');
      await mobile.waitForSelector('#panel-guide:not(.hidden)');

      // F-08: barra redundante .pro-journey removida
      assert.equal(await mobile.locator('.pro-journey').count(), 0);
      // F-03: atalho rápido de pé-direito padrão fora de <details>
      assert.equal(
        await mobile.locator('[data-ceiling-quick-id="pro_ceiling_height_default"]').count(),
        1
      );

      // Adiciona Parede 1 e Parede 2 (perpendicular 90°) para inspecionar stepper (F-07) e cotas SVG rotacionadas (F-10)
      await mobile.click('#pro-btn-add-wall');
      await mobile.waitForSelector('#step-title');
      await mobile.fill('#r1', '3450');
      await mobile.fill('#r2', '3450');
      await mobile.fill('#r3', '3450');
      await mobile.click('#btn-field-confirm');
      await mobile.waitForSelector('.pro-turn-picker');
      await mobile.click('.pro-turn-default');
      await mobile.waitForSelector('.pro-wall-stepper');

      await mobile.click('#pro-btn-add-wall');
      await mobile.waitForSelector('#step-title');
      await mobile.fill('#r1', '2400');
      await mobile.fill('#r2', '2400');
      await mobile.fill('#r3', '2400');
      await mobile.click('#btn-field-confirm');
      await mobile.waitForSelector('.pro-turn-picker');
      await mobile.click('.pro-turn-default');
      await mobile.waitForSelector('.pro-wall-stepper');

      assert.equal(await mobile.locator('.pro-wall-stepper .pro-wall-chip').count(), 3);
      const svgRotatedLabel = await mobile.evaluate(() =>
        Boolean(document.querySelector('#pro-plan-preview svg text[transform*="rotate"]'))
      );
      assert.equal(svgRotatedLabel, true);
      assert.equal(
        await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        true
      );

      if (screenshotDir) {
        await mobile.screenshot({ path: join(screenshotDir, 'mobile-pro-guide-390.png') });
      }

      assert.deepEqual(mobileErrors, []);
    } finally {
      await mobile.close();
    }
  });
});
