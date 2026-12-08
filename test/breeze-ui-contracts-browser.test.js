import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { testScreenshotPath } from './helpers/screenshotPath.js';

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

let server = null;
let browser = null;
let origin = '';

before(async () => {
  server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  origin = `http://127.0.0.1:${port}`;
  browser = await chromium.launch({ headless: true });
});

after(async () => {
  if (browser) await browser.close();
  if (server?.listening) await new Promise((resolve) => server.close(resolve));
});

test('Breeze Design System: Figtree offline, zero CDN/CSP errors, 4 modos de tema e Fullscreen S23 Ultra (412x915)', async () => {
  const context = await browser.newContext({
    viewport: { width: 412, height: 915 },
    colorScheme: 'dark',
  });
  try {
    const page = await context.newPage();
    const cspErrors = [];
    const externalRequests = [];
    page.on('pageerror', (err) => cspErrors.push(String(err)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') cspErrors.push(msg.text());
    });
    page.on('request', (req) => {
      const url = req.url();
      if (
        !url.startsWith(origin) &&
        !url.startsWith('data:') &&
        !url.startsWith('blob:') &&
        !url.startsWith('about:')
      ) {
        externalRequests.push(url);
      }
    });

    const fontResp = await page.request.get(`${origin}/assets/fonts/figtree-latin.woff2`);
    assert.equal(fontResp.status(), 200);
    const fontExtResp = await page.request.get(`${origin}/assets/fonts/figtree-latin-ext.woff2`);
    assert.equal(fontExtResp.status(), 200);

    await page.goto(`${origin}/`);
    await page.evaluate(() => {
      const dlg = document.getElementById('onboarding-dialog');
      dlg?.classList.add('hidden');
      dlg?.setAttribute('hidden', '');
      document.body?.removeAttribute('inert');
    });

    // 1. Cards visuais 2x3 de objetivo do levantamento sincronizados com #survey-project-kind
    const goalSync = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.breeze-goal-card')];
      const nicheCard = document.querySelector('.breeze-goal-card[data-goal-kind="niche"]');
      if (nicheCard instanceof HTMLElement) nicheCard.click();
      const selectVal = /** @type {HTMLSelectElement|null} */ (
        document.getElementById('survey-project-kind')
      )?.value;
      const pressed = nicheCard?.getAttribute('aria-pressed');
      // Volta para room para seguir fluxo padrão
      const fullCard = document.querySelector('.breeze-goal-card[data-goal-kind="room"]');
      if (fullCard instanceof HTMLElement) fullCard.click();
      return { count: cards.length, selectVal, pressed };
    });
    assert.equal(goalSync.count, 6);
    assert.equal(goalSync.selectVal, 'niche');
    assert.equal(goalSync.pressed, 'true');

    await page.fill('#room-name', 'Cozinha S23 Ultra');
    await page.setInputFiles('#photo-input', {
      name: 'room.png',
      mimeType: 'image/png',
      buffer: TINY_PNG,
    });
    await page.waitForFunction(() =>
      document.querySelector('#wide-photo-count')?.textContent?.includes('1')
    );

    await page.screenshot({
      path: testScreenshotPath('artifacts/breeze-s23u-escopo-dark.png'),
    });

    // 2. Vai para 2 · Medir via #btn-start, abre a Parede 1 e valida slot ativo (data-next-slot) + pílulas BLE D9 Pro
    await page.click('#btn-start');
    await page.waitForSelector('#panel-guide:not(.hidden)');
    const addWallBtn = page.locator('#pro-btn-add-wall');
    if (await addWallBtn.isVisible()) {
      await addWallBtn.click();
    }
    await page.waitForSelector('#guide-step-view:not(.hidden)');

    const guideContracts = await page.evaluate(() => {
      const r1 = /** @type {HTMLInputElement|null} */ (document.getElementById('r1'));
      const r2 = /** @type {HTMLInputElement|null} */ (document.getElementById('r2'));
      const r3 = /** @type {HTMLInputElement|null} */ (document.getElementById('r3'));
      const initialNext = r1?.getAttribute('data-next-slot');
      if (r1) {
        r1.value = '2418';
        r1.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const afterR1Next = r2?.getAttribute('data-next-slot');
      if (r2) {
        r2.value = '2416';
        r2.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (r3) {
        r3.value = '2419';
        r3.dispatchEvent(new Event('input', { bubbles: true }));
      }

      const laserDetails = document.querySelector('details.laser-remote-capabilities');
      if (laserDetails) laserDetails.setAttribute('open', '');
      const frontPill = document.querySelector('.laser-ref-pill[data-laser-ref="front"]');
      if (frontPill instanceof HTMLElement) frontPill.click();
      const laserRefVal = /** @type {HTMLSelectElement|null} */ (
        document.getElementById('laser-reference')
      )?.value;
      const frontPressed = frontPill?.getAttribute('aria-pressed');
      const previewState = document
        .getElementById('live-measure-preview')
        ?.getAttribute('data-preview-state');
      return {
        initialNext,
        afterR1Next,
        laserRefVal,
        frontPressed,
        previewState,
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      };
    });
    assert.equal(guideContracts.initialNext, 'true');
    assert.equal(guideContracts.afterR1Next, 'true');
    assert.equal(guideContracts.laserRefVal, 'front');
    assert.equal(guideContracts.frontPressed, 'true');
    assert.equal(guideContracts.previewState, 'ok');
    assert.equal(guideContracts.overflow, false);

    await page.screenshot({
      path: testScreenshotPath('artifacts/breeze-s23u-medir-dark.png'),
    });
    await page.click('#btn-field-confirm');

    // 3. Testa os 4 modos de aparência em ⚙ Ajustes (Escuro, Claro, Modo Sol AAA, Sistema)
    await page.click('#btn-open-settings');
    const themeStates = await page.evaluate(() => {
      const clickTheme = (opt) => {
        const btn = document.querySelector(`[data-theme-option="${opt}"]`);
        if (btn instanceof HTMLElement) btn.click();
      };
      clickTheme('dark');
      const darkBg = window.getComputedStyle(document.body).backgroundColor;

      clickTheme('light');
      const lightBg = window.getComputedStyle(document.body).backgroundColor;

      const sunCb = /** @type {HTMLInputElement|null} */ (document.getElementById('cfg-sun-mode'));
      if (sunCb && !sunCb.checked) sunCb.click();
      const sunBg = window.getComputedStyle(document.documentElement).backgroundColor;
      const sunActiveTabFg = window.getComputedStyle(
        /** @type {Element} */ (
          document.querySelector('#cfg-theme-mode .theme-mode-btn[aria-checked="true"]')
        )
      ).color;
      if (sunCb && sunCb.checked) sunCb.click();

      clickTheme('system');
      const systemChecked = document
        .querySelector('[data-theme-option="system"]')
        ?.getAttribute('aria-checked');
      clickTheme('dark');

      const fullscreenVisible = !document
        .getElementById('btn-native-fullscreen')
        ?.classList.contains('hidden');
      return { darkBg, lightBg, sunBg, sunActiveTabFg, systemChecked, fullscreenVisible };
    });
    assert.equal(themeStates.darkBg, 'rgb(15, 20, 25)');
    assert.equal(themeStates.lightBg, 'rgb(248, 250, 252)');
    assert.equal(themeStates.sunBg, 'rgb(255, 255, 255)');
    assert.equal(themeStates.sunActiveTabFg, 'rgb(255, 255, 255)');
    assert.equal(themeStates.systemChecked, 'true');

    await page.screenshot({
      path: testScreenshotPath('artifacts/breeze-s23u-ajustes-dark.png'),
    });
    await page.click('#btn-settings-back');

    // 4. Vai para 3 · Revisar: valida cards mobile (< 768px) e modal de Preview A4 PDF
    await page.click('#badge-review');
    await page.click('[data-review-group-tab="measures"]');
    const mobileTableLayout = await page.evaluate(() => {
      const details = document.querySelector(
        '#review-measures-section > details.review-collapsible-details'
      );
      if (details) details.setAttribute('open', '');
      const firstRow = document.querySelector('#review-body tr');
      const rowDisplay = firstRow ? window.getComputedStyle(firstRow).display : '';
      const hasColMeta = Boolean(document.querySelector('#review-body td[data-col="asBuilt"]'));
      const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
      return { rowDisplay, hasColMeta, overflow };
    });
    assert.equal(mobileTableLayout.rowDisplay, 'grid');
    assert.equal(mobileTableLayout.hasColMeta, true);
    assert.equal(mobileTableLayout.overflow, false);

    await page.screenshot({
      path: testScreenshotPath('artifacts/breeze-s23u-revisar-cards.png'),
    });

    // Em tablet/desktop (>= 768px), #review-measures-table volta a ser tabela de 10 colunas
    await page.setViewportSize({ width: 1024, height: 768 });
    const desktopRowDisplay = await page.evaluate(() => {
      const firstRow = document.querySelector('#review-body tr');
      return firstRow ? window.getComputedStyle(firstRow).display : '';
    });
    assert.equal(desktopRowDisplay, 'table-row');

    // Volta para viewport S23 Ultra (412x915) e abre o Preview A4 do Relatório Ilustrado
    await page.setViewportSize({ width: 412, height: 915 });
    await page.click('[data-review-group-tab="export"]');
    await page.evaluate(() => {
      const details = document.querySelector(
        '#review-export-pdf-section > details.review-collapsible-details'
      );
      if (details) details.setAttribute('open', '');
    });
    await page.click('#btn-preview-report-pdf');
    await page.waitForSelector('#report-preview-dialog[open] iframe.report-preview-frame');

    const previewAudit = await page.evaluate(() => {
      const frame = /** @type {HTMLIFrameElement|null} */ (
        document.querySelector('#report-preview-dialog iframe.report-preview-frame')
      );
      const titlesCount = document.querySelectorAll('[title]').length;
      return {
        open: Boolean(document.querySelector('#report-preview-dialog[open]')),
        sandbox: frame?.getAttribute('sandbox'),
        hasReportHtml: Boolean(frame?.srcdoc && frame.srcdoc.includes('<!doctype html>')),
        hasDeadPrintButton: Boolean(frame?.srcdoc && frame.srcdoc.includes('class="no-print"')),
        titlesCount,
      };
    });
    assert.equal(previewAudit.open, true);
    assert.equal(previewAudit.sandbox, '');
    assert.equal(previewAudit.hasReportHtml, true);
    assert.equal(previewAudit.hasDeadPrintButton, false);
    assert.equal(previewAudit.titlesCount, 0);

    await page.screenshot({
      path: testScreenshotPath('artifacts/breeze-s23u-preview-pdf-a4.png'),
    });

    await page.click('#btn-report-preview-close');
    assert.equal(await page.locator('#report-preview-dialog').count(), 0);
    const focusRestoredId = await page.evaluate(() => document.activeElement?.id || '');
    assert.equal(focusRestoredId, 'btn-preview-report-pdf');

    // 5. Regressões v2.3.1: saída de Modo Sol via Claro (POC-07), preservação de rascunho em 2 · Medir ao alternar tema (BPOC-01) e especificidade safe-area S23 Ultra (R2-11)
    const safeAreaCheck = await page.evaluate(() => {
      document.documentElement.style.setProperty('--native-safe-top', '36px');
      const dlg = document.createElement('dialog');
      dlg.className = 'measurement-photo-editor';
      dlg.setAttribute('open', '');
      document.body.appendChild(dlg);
      const padTop = parseFloat(window.getComputedStyle(dlg).paddingTop) || 0;
      dlg.remove();
      document.documentElement.style.removeProperty('--native-safe-top');
      return padTop;
    });
    assert.ok(
      safeAreaCheck >= 36,
      `expected .measurement-photo-editor[open] paddingTop >= 36, got ${safeAreaCheck}`
    );

    await page.click('#badge-guide');
    await page.waitForSelector('#panel-guide:not(.hidden)');
    const stepItems = page.locator('[data-open-step-id]');
    if ((await stepItems.count()) > 0) {
      await stepItems.first().click();
    }
    if (await page.locator('#r1').isVisible()) {
      await page.fill('#r1', '1987');
      await page.click('#btn-theme-toggle');
      assert.equal(await page.inputValue('#r1'), '1987');
      await page.click('#btn-theme-toggle');
      assert.equal(await page.inputValue('#r1'), '1987');
    }

    assert.deepEqual(externalRequests, []);
    assert.deepEqual(cspErrors, []);
  } finally {
    await context.close();
  }
});
