import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { validateHealthPayload } from '../scripts/dev-server.mjs';
import { APP_VERSION } from '../js/domain/appVersion.js';

const root = join(import.meta.dirname, '..');
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

function resolveRustBinary() {
  const envBin = process.env.ASBUILDO_SERVER_BIN?.trim();
  if (envBin && existsSync(envBin)) return envBin;
  const exe = process.platform === 'win32' ? 'asbuildo-server.exe' : 'asbuildo-server';
  const releasePath = join(root, 'target', 'release', exe);
  const muslPath = join(root, 'target', 'x86_64-unknown-linux-musl', 'release', 'asbuildo-server');
  const debugPath = join(root, 'target', 'debug', exe);
  if (existsSync(releasePath)) return releasePath;
  if (process.platform === 'linux' && existsSync(muslPath)) return muslPath;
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
    assert.equal(res.headers.get('x-asbuildo-store'), 'disk');
    assert.equal(res.headers.get('x-asbuildo-store-healthy'), 'true');
    assert.ok(res.headers.get('x-request-id'));
    const health = await res.json();
    assert.equal(health.ok, true);
    assert.equal(health.app, 'asbuildo');
    assert.equal(health.version, APP_VERSION);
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
    assert.ok(unauth.headers.get('x-request-id'));

    const authStatus = await fetch(`${origin}/api/sync/status`, {
      headers: { 'X-Asbuildo-Sync-Token': SYNC_TOKEN },
    });
    assert.equal(authStatus.status, 200);
    assert.ok(authStatus.headers.get('x-request-id'));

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

      // Tooltip de Obras e cômodos abre imediatamente abaixo do título #home-heading
      await desktop.click('#panel-home .settings-header .info-tip-btn');
      const homeTipGap = await desktop.evaluate(() => {
        const h = document.getElementById('home-heading')?.getBoundingClientRect();
        const p = document.getElementById('info-library')?.getBoundingClientRect();
        return h && p && p.height > 0 ? p.top - h.bottom : 999;
      });
      assert.ok(
        homeTipGap >= -2 && homeTipGap < 36,
        `gap inválido em #info-library: ${homeTipGap}`
      );
      await desktop.click('#panel-home .settings-header .info-tip-btn');

      await desktop.click('#btn-open-settings');
      await desktop.waitForSelector('#panel-settings:not(.hidden)');
      assert.equal(await desktop.evaluate(() => window.location.hash), '#/settings');

      await desktop.goBack();
      await desktop.waitForSelector('#panel-home:not(.hidden)');

      // F-14 + AUD-10 (FP-06): modal unificado <dialog class="app-modal"> bloqueia mutação em Cancel e executa em Confirm
      await desktop.evaluate(async () => {
        const { createSession, setRoomName } = await import('/js/domain/session.js');
        const orphan = setRoomName(
          { ...createSession(), id: 'sess_orphan_cancel_e2e' },
          'Órfão Cancelado'
        );
        localStorage.setItem('asbuildo_sess_sess_orphan_cancel_e2e', JSON.stringify(orphan));
      });
      await desktop.click('#btn-open-settings');
      await desktop.click('#btn-reindex-library');
      assert.equal(await desktop.locator('dialog.app-modal[open]').count(), 1);
      const modalPaddingOk = await desktop.evaluate(() => {
        const panel = document.querySelector('dialog.app-modal[open] .app-modal-panel');
        return panel ? parseFloat(globalThis.getComputedStyle(panel).paddingTop) >= 12 : false;
      });
      assert.equal(modalPaddingOk, true);
      await desktop.locator('dialog.app-modal[open] [data-modal-action="cancel"]').click();
      assert.equal(await desktop.locator('dialog.app-modal[open]').count(), 0);
      const orphanIndexedAfterCancel = await desktop.evaluate(() => {
        const lib = JSON.parse(localStorage.getItem('asbuildo_library_v1') || '{"entries":[]}');
        return (lib.entries || []).some((e) => e.id === 'sess_orphan_cancel_e2e');
      });
      assert.equal(orphanIndexedAfterCancel, false);

      await desktop.click('#btn-reindex-library');
      await desktop.locator('dialog.app-modal[open] [data-modal-action="confirm"]').click();
      await desktop.waitForFunction(() => {
        const lib = JSON.parse(localStorage.getItem('asbuildo_library_v1') || '{"entries":[]}');
        return (lib.entries || []).some((e) => e.id === 'sess_orphan_cancel_e2e');
      });

      // F-17: Modo Sol sem botões fantasma branco-sobre-branco + botão “i” ativo legível
      await desktop.check('#cfg-sun-mode');
      await desktop.locator('#panel-settings .info-tip-btn').first().click();
      const sunContrastOk = await desktop.evaluate(() => {
        const btn = document.getElementById('btn-reindex-library');
        const activeTipBtn = document.querySelector(
          '#panel-settings .info-tip-btn[aria-expanded="true"]'
        );
        if (!btn || !activeTipBtn) return false;
        const st = globalThis.getComputedStyle(btn);
        const tipSt = globalThis.getComputedStyle(activeTipBtn);
        return (
          document.body.classList.contains('sun-mode') &&
          st.color !== 'rgb(255, 255, 255)' &&
          tipSt.color !== tipSt.backgroundColor
        );
      });
      assert.equal(sunContrastOk, true);
      await desktop.locator('#panel-settings .info-tip-btn').first().click();
      if (screenshotDir) {
        await desktop.screenshot({ path: join(screenshotDir, 'desktop-sunmode-1440.png') });
      }
      await desktop.uncheck('#cfg-sun-mode');

      // Split-pane Desktop 2 · Medir: Percurso (i) abre #info-pro-path colado ao título na coluna 2
      await desktop.click('#btn-settings-back');
      await desktop.click('#btn-home-back');
      await desktop.click('#badge-guide');
      await desktop.waitForSelector('#pro-guide-view:not(.hidden)');
      await desktop.click('#pro-guide-view [aria-controls="info-pro-path"]');
      const proPathTipGap = await desktop.evaluate(() => {
        const btn = document
          .querySelector('#pro-guide-view [aria-controls="info-pro-path"]')
          ?.getBoundingClientRect();
        const panel = document.getElementById('info-pro-path')?.getBoundingClientRect();
        return btn && panel && panel.height > 0 ? panel.top - btn.bottom : 999;
      });
      assert.ok(
        proPathTipGap >= 0 && proPathTipGap < 36,
        `#info-pro-path deslocado no grid desktop: ${proPathTipGap}`
      );
      if (screenshotDir) {
        await desktop.screenshot({ path: join(screenshotDir, 'desktop-pro-guide-1440.png') });
      }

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

      // Projeto focado "Painel TV" (kind=wall) em mobile 390x844: valida os 2 cenários reportados em campo
      await mobile.click('#btn-open-home');
      await mobile.click('#btn-new-environment');
      await mobile.fill('#new-env-name', 'Suíte');
      await mobile.selectOption('#new-env-kind', 'wall');
      await mobile.fill('#new-env-project-name', 'Painel TV');
      await mobile.click('#btn-new-env-confirm');
      await mobile.waitForSelector('#panel-intake:not(.hidden)');
      await mobile.setInputFiles('#photo-input', {
        name: 'painel-tv.png',
        mimeType: 'image/png',
        buffer: PNG_1X1,
      });
      await mobile.waitForFunction(() =>
        document.querySelector('#wide-photo-count')?.textContent?.includes('1')
      );
      await mobile.click('#btn-start');
      await mobile.waitForSelector('#pro-focused-wall');
      await mobile.click('#pro-focused-wall [data-focused-wall-measure]');
      await mobile.waitForSelector('#panel-guide.is-collecting #step-title');

      // 1) Botão “i” de "2 · Medir" abre #info-guide-mode logo abaixo do título na viewport mobile
      await mobile.click('#panel-guide > .heading-with-info .info-tip-btn');
      const guideModeTip = await mobile.evaluate(() => {
        const btn = document
          .querySelector('#panel-guide > .heading-with-info .info-tip-btn')
          ?.getBoundingClientRect();
        const panel = document.getElementById('info-guide-mode')?.getBoundingClientRect();
        return btn && panel
          ? {
              height: panel.height,
              gap: panel.top - btn.bottom,
              inViewport: panel.top >= 0 && panel.bottom <= window.innerHeight,
            }
          : null;
      });
      assert.ok(guideModeTip && guideModeTip.height > 20);
      assert.ok(
        guideModeTip.gap >= 0 && guideModeTip.gap < 36,
        `#info-guide-mode fora de ordem no flex mobile: gap=${guideModeTip.gap}`
      );
      assert.equal(guideModeTip.inViewport, true);
      if (screenshotDir) {
        await mobile.screenshot({ path: join(screenshotDir, 'mobile-painel-tv-guide-tip.png') });
      }

      // 2) Botão “i” da etapa (#btn-step-info) abre #info-step-didactic colado ao título, sem duplicar referência nem legenda sem desenho
      await mobile.click('#btn-step-info');
      const stepTipCheck = await mobile.evaluate(() => {
        const btn = document.getElementById('btn-step-info')?.getBoundingClientRect();
        const panel = document.getElementById('info-step-didactic')?.getBoundingClientRect();
        const refEl = document.getElementById('measure-origin-reference');
        const legendEl = document.getElementById('guide-drawing-legend');
        const r1Rect = document.getElementById('r1')?.getBoundingClientRect();
        const stationInput = document.getElementById('station-mm');
        const stationRect = stationInput?.getBoundingClientRect();
        const stationLabel = document.querySelector('label[for="station-mm"]')?.textContent || '';
        const stationBg = stationInput
          ? globalThis.getComputedStyle(stationInput).backgroundColor
          : '';
        return {
          gap: btn && panel ? panel.top - btn.bottom : 999,
          panelVisible: Boolean(panel && panel.height > 20),
          duplicateRefHidden: Boolean(refEl?.classList.contains('hidden')),
          legendHiddenWithoutArt: Boolean(legendEl?.classList.contains('hidden')),
          stationThemed: Boolean(stationInput && stationBg !== 'rgb(255, 255, 255)'),
          stationBelowReadings: Boolean(r1Rect && stationRect && stationRect.top > r1Rect.bottom),
          stationMarkedOptional: /opcional/i.test(stationLabel),
        };
      });
      assert.equal(stepTipCheck.panelVisible, true);
      assert.ok(
        stepTipCheck.gap >= 0 && stepTipCheck.gap < 36,
        `#info-step-didactic destacado do título: gap=${stepTipCheck.gap}`
      );
      assert.equal(stepTipCheck.duplicateRefHidden, true);
      assert.equal(stepTipCheck.legendHiddenWithoutArt, true);
      assert.equal(stepTipCheck.stationThemed, true);
      assert.equal(stepTipCheck.stationBelowReadings, true);
      assert.equal(stepTipCheck.stationMarkedOptional, true);

      // 3) Botão “i” da estação abre #info-station-mm logo abaixo do rótulo
      await mobile.click('.info-tip-btn[aria-controls="info-station-mm"]');
      const stationTipCheck = await mobile.evaluate(() => {
        const btn = document
          .querySelector('.info-tip-btn[aria-controls="info-station-mm"]')
          ?.getBoundingClientRect();
        const panel = document.getElementById('info-station-mm')?.getBoundingClientRect();
        return btn && panel
          ? {
              visible: panel.height > 20,
              gap: panel.top - btn.bottom,
            }
          : null;
      });
      assert.ok(stationTipCheck && stationTipCheck.visible);
      assert.ok(
        stationTipCheck.gap >= 0 && stationTipCheck.gap < 36,
        `#info-station-mm fora de posição: gap=${stationTipCheck.gap}`
      );

      // 4) Simetria e contenção do rodapé de navegação (.guide-nav) e da faixa "Fotos do ambiente" (Originais + Croquis Imagine)
      const tinyPngDataUrl = 'data:image/png;base64,' + PNG_1X1.toString('base64');
      await mobile.route('**/api/ai/pipeline', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            clarified: [
              {
                id: 'clar_test_1',
                sourceIndex: 0,
                fileName: 'croqui-painel.png',
                dataUrl: tinyPngDataUrl,
              },
            ],
            analysis: {
              summary: 'Painel de TV com nicho central.',
              confidence: 0.88,
              elements: {},
              omitModules: [],
            },
            suggestedScope: {
              profileId: 'living',
              modules: ['tv_panel'],
            },
          }),
        });
      });
      await mobile.evaluate(async () => {
        const { grantAiPhotoConsent } = await import('/js/domain/privacy.js');
        grantAiPhotoConsent();
        document.getElementById('btn-ai-pipeline')?.click();
      });
      await mobile.waitForSelector('#guide-clarified-gallery .wide-photo-thumb');

      const footerCheck = await mobile.evaluate(() => {
        const backBtn = document.getElementById('btn-back-to-list');
        const advBtn = document.getElementById('btn-advance-sequence');
        const exitBtn = document.getElementById('btn-back-intake');
        const revBtn = document.getElementById('btn-to-review');
        const strip = document.getElementById('session-photos-strip-guide');
        const regenBtn = document.getElementById('btn-guide-regenerate-imagine');
        const thumb = document.querySelector('#guide-wide-gallery .wide-photo-thumb');
        const rem = document.querySelector('#guide-wide-gallery .wide-photo-remove');
        const clarThumb = document.querySelector('#guide-clarified-gallery .wide-photo-thumb');
        if (
          !backBtn ||
          !advBtn ||
          !exitBtn ||
          !revBtn ||
          !strip ||
          !regenBtn ||
          !thumb ||
          !rem ||
          !clarThumb
        )
          return null;
        const bRect = backBtn.getBoundingClientRect();
        const aRect = advBtn.getBoundingClientRect();
        const eRect = exitBtn.getBoundingClientRect();
        const rRect = revBtn.getBoundingClientRect();
        const sRect = strip.getBoundingClientRect();
        const rgRect = regenBtn.getBoundingClientRect();
        const tRect = thumb.getBoundingClientRect();
        const ctRect = clarThumb.getBoundingClientRect();
        const rmRect = rem.getBoundingClientRect();
        return {
          backText: (backBtn.textContent || '').trim(),
          advText: (advBtn.textContent || '').trim(),
          row1SameTop: Math.abs(bRect.top - aRect.top) <= 1,
          row1SameHeight: Math.abs(bRect.height - aRect.height) <= 1,
          row1SymWidth: Math.abs(bRect.width - aRect.width) <= 2,
          row2SameTop: Math.abs(eRect.top - rRect.top) <= 1,
          row2SameHeight: Math.abs(eRect.height - rRect.height) <= 1,
          row2SymWidth: Math.abs(eRect.width - rRect.width) <= 2,
          exitLeftOfReview: eRect.left < rRect.left,
          thumbsAlignedLeft: Math.abs(tRect.left - ctRect.left) <= 2,
          regenInsideStrip:
            rgRect.width > 40 && rgRect.right <= sRect.right + 1 && rgRect.left >= sRect.left - 1,
          removeInsideThumb:
            rmRect.top >= tRect.top - 1 &&
            rmRect.right <= tRect.right + 1 &&
            rmRect.width >= 44 &&
            rmRect.height >= 44,
          noPageOverflow: document.documentElement.scrollWidth <= window.innerWidth,
        };
      });
      assert.ok(footerCheck, 'rodapé e miniaturas presentes no guia mobile');
      assert.doesNotMatch(footerCheck.backText, /[◀▶]|avulsa/i);
      assert.doesNotMatch(footerCheck.advText, /[◀▶]/);
      assert.equal(footerCheck.row1SameTop, true);
      assert.equal(footerCheck.row1SameHeight, true);
      assert.equal(footerCheck.row1SymWidth, true);
      assert.equal(footerCheck.row2SameTop, true);
      assert.equal(footerCheck.row2SameHeight, true);
      assert.equal(footerCheck.row2SymWidth, true);
      assert.equal(footerCheck.exitLeftOfReview, true);
      assert.equal(footerCheck.thumbsAlignedLeft, true);
      assert.equal(footerCheck.regenInsideStrip, true);
      assert.equal(footerCheck.removeInsideThumb, true);
      assert.equal(footerCheck.noPageOverflow, true);

      if (screenshotDir) {
        await mobile.screenshot({ path: join(screenshotDir, 'mobile-painel-tv-step-tip.png') });
        await mobile.evaluate(() => {
          const el = document.getElementById('step-attachments-wrap');
          if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 76);
        });
        await mobile.screenshot({ path: join(screenshotDir, 'mobile-painel-tv-photos-strip.png') });
        await mobile.evaluate(() => {
          const el = document.getElementById('session-photos-strip-guide');
          if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 76);
        });
        await mobile.screenshot({ path: join(screenshotDir, 'mobile-painel-tv-footer.png') });
      }

      assert.deepEqual(mobileErrors, []);
    } finally {
      await mobile.close();
    }
  });

  it('E2E-P0-05: valida upload de asset com ":" no ID, disponibilidade multi-dispositivo (AUD-09), /api/exe/info e bypass de /apk e /exe no SW', async () => {
    const { createHash } = await import('node:crypto');
    const png2x2 = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8AARAwMjDAGACwBA/9/8/9OAAAAAElFTkSuQmCC',
      'base64'
    );
    const pngDataUrl = 'data:image/png;base64,' + png2x2.toString('base64');
    const sha256 = createHash('sha256').update(png2x2).digest('hex');
    const sessionId = 'sess_rust_multidevice_1';
    const assetId = 'ma_cam:2026.11';

    const assetPut = await fetch(
      `${origin}/api/sync/sessions/${sessionId}/measurement-assets/${encodeURIComponent(assetId)}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-Asbuildo-Sync-Token': SYNC_TOKEN,
        },
        body: JSON.stringify({
          id: assetId,
          photoId: 'mp_1',
          sessionId,
          kind: 'original',
          mime: 'image/png',
          width: 2,
          height: 2,
          byteLength: png2x2.byteLength,
          sha256,
          createdAt: '2026-11-22T12:00:00.000Z',
          dataUrl: pngDataUrl,
        }),
      }
    );
    assert.equal(assetPut.status, 200);

    const { createSession, setRoomName } = await import('../js/domain/session.js');
    const { buildSessionFile } = await import('../js/domain/sessionFile.js');
    let sess = setRoomName({ ...createSession(), id: sessionId }, 'Sala Multi-Device');
    sess = {
      ...sess,
      measurementPhotoAssets: {
        [assetId]: {
          id: assetId,
          photoId: 'mp_1',
          kind: 'original',
          mime: 'image/png',
          width: 2,
          height: 2,
          byteLength: png2x2.byteLength,
          sha256,
          createdAt: '2026-11-22T12:00:00.000Z',
        },
      },
      measurementPhotos: {
        mp_1: {
          id: 'mp_1',
          measureId: 'wall_1_length',
          originalAssetId: assetId,
          activeBaseId: assetId,
          baseIds: [assetId],
          deleted: false,
          createdAt: '2026-11-22T12:00:00.000Z',
          version: { vector: { devA: 1 }, writerId: 'devA', opId: 'op_1' },
        },
      },
    };
    const putSess = await fetch(`${origin}/api/sync/sessions/${sessionId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Asbuildo-Sync-Token': SYNC_TOKEN,
      },
      body: JSON.stringify({
        ...buildSessionFile(sess),
        expectedServerRevision: 0,
      }),
    });
    assert.equal(putSess.status, 200);
    const putJson = await putSess.json();
    assert.equal(putJson.measurementMediaAvailability?.[assetId], 'committed');

    const getSess = await fetch(`${origin}/api/sync/sessions/${sessionId}`, {
      headers: { 'X-Asbuildo-Sync-Token': SYNC_TOKEN },
    });
    assert.equal(getSess.status, 200);
    const getJson = await getSess.json();
    const envAvail =
      getJson.envelope?.measurementMediaAvailability || getJson.measurementMediaAvailability;
    assert.equal(envAvail?.[assetId], 'committed');

    const exeInfo = await fetch(`${origin}/api/exe/info`);
    assert.ok(exeInfo.status === 200 || exeInfo.status === 404);
    assert.ok(exeInfo.headers.get('x-request-id'));

    const swRes = await fetch(`${origin}/sw.js`);
    assert.equal(swRes.status, 200);
    const swText = await swRes.text();
    assert.match(swText, /\/apk|asbuildo\.apk/);
    assert.match(swText, /\/exe|asbuildo\.exe/);
  });
});
