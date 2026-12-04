// @ts-check
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { openIntakeAdjustLater } from './helpers/intakeAdjustLater.js';

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8AARAwMjDAGACwBA/9/8/9OAAAAAElFTkSuQmCC',
  'base64'
);

describe('Ondas 1–5 (AUD-06, AUD-10, AUD-11, AUD-17, AUD-24) — fluxos críticos E2E Playwright', () => {
  /** @type {import('node:http').Server | null} */
  let server = null;
  /** @type {import('playwright').Browser | null} */
  let browser = null;
  let origin = '';

  before(async () => {
    server = createAsbuildoServer({ sessionToken: 'aud-waves-e2e-secret' });
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => resolve(undefined));
    });
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    origin = `http://127.0.0.1:${addr.port}`;
    browser = await chromium.launch({ headless: true });
  });

  after(async () => {
    await browser?.close();
    if (server?.listening) {
      await new Promise((resolve) => server?.close(() => resolve(undefined)));
    }
  });

  it('AUD-06: relatório ilustrado abre sob CSP estrita sem violação, aciona print via botão .no-print e baixa .html quando pop-up é bloqueado', async () => {
    assert.ok(browser);
    const context = await browser.newContext({
      viewport: { width: 1280, height: 860 },
      serviceWorkers: 'block',
    });
    try {
      const page = await context.newPage();
      await page.addInitScript(() => localStorage.setItem('asbuildo_onboarding_done_v1', '1'));
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));

      await page.fill('#room-name', 'Sala Relatório CSP');
      await page.setInputFiles('#photo-input', {
        name: 'sala.png',
        mimeType: 'image/png',
        buffer: PNG_1X1,
      });
      await page.waitForFunction(() =>
        document.querySelector('#wide-photo-count')?.textContent?.includes('1')
      );
      await page.click('#badge-review');
      await page.waitForSelector('#panel-review:not(.hidden)');
      await page.click('[data-review-group-tab="export"]');
      await page.click('#review-export-pdf-section > details > summary');
      await page.waitForSelector('#btn-download-report-pdf:visible');

      const popupPromise = context.waitForEvent('page');
      await page.click('#btn-download-report-pdf');
      const popup = await popupPromise;
      await popup.waitForSelector('button.no-print');

      const popupAudit = await popup.evaluate(() => {
        let printCalls = 0;
        window.print = () => {
          printCalls += 1;
        };
        const btn = /** @type {HTMLButtonElement | null} */ (
          document.querySelector('button.no-print')
        );
        btn?.click();
        return {
          hasInlineOnclick: Boolean(document.querySelector('[onclick]')),
          scriptTags: document.querySelectorAll('script').length,
          hasButton: Boolean(btn),
          printCalls,
          titleText: document.body.textContent?.includes('Sala Relatório CSP') || false,
        };
      });
      assert.equal(popupAudit.hasInlineOnclick, false);
      assert.equal(popupAudit.scriptTags, 0);
      assert.equal(popupAudit.hasButton, true);
      assert.equal(popupAudit.printCalls, 1);
      assert.equal(popupAudit.titleText, true);
      await popup.close();

      await page.waitForSelector('#btn-download-report-pdf:not([disabled])');
      // Pop-up bloqueado -> fallback de download HTML
      await page.evaluate(() => {
        window.open = () => null;
      });
      const downloadPromise = page.waitForEvent('download');
      await page.click('#btn-download-report-pdf');
      const download = await downloadPromise;
      assert.match(download.suggestedFilename(), /^asbuildo-relatorio-.*\.html$/);
      await page.waitForFunction(() =>
        document.getElementById('report-pdf-msg')?.textContent?.includes('Pop-up bloqueado')
      );
    } finally {
      await context.close();
    }
  });

  it('AUD-10: cancelar o modal assíncrono de consentimento de IA não dispara /api/ai/pipeline nem grava consentimento', async () => {
    assert.ok(browser);
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      serviceWorkers: 'block',
    });
    try {
      const page = await context.newPage();
      let pipelineCalls = 0;
      await page.route('**/api/ai/pipeline', async (route) => {
        pipelineCalls += 1;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, clarified: [], analysis: null, suggestedScope: null }),
        });
      });
      await page.addInitScript(() => localStorage.setItem('asbuildo_onboarding_done_v1', '1'));
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));

      await page.fill('#room-name', 'Cozinha Sem Consentimento');
      await page.setInputFiles('#photo-input', {
        name: 'cozinha.png',
        mimeType: 'image/png',
        buffer: PNG_1X1,
      });
      await page.waitForFunction(() =>
        document.querySelector('#wide-photo-count')?.textContent?.includes('1')
      );
      await openIntakeAdjustLater(page);
      await page.click('#ai-scope-panel > summary');
      await page.click('#btn-ai-pipeline');

      await page.waitForSelector('dialog.app-modal[open]');
      await page.locator('dialog.app-modal[open] [data-modal-action="cancel"]').click();
      await page.waitForFunction(() => !document.querySelector('dialog.app-modal[open]'));

      assert.equal(pipelineCalls, 0);
      const consent = await page.evaluate(() =>
        localStorage.getItem('asbuildo_ai_photo_consent_v1')
      );
      assert.equal(consent, null);
    } finally {
      await context.close();
    }
  });

  it('AUD-11: spreadAccepted=true e anotações sobrevivem a visibilitychange/pagehide e reload sem regredir para recollect', async () => {
    assert.ok(browser);
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      serviceWorkers: 'block',
    });
    try {
      const page = await context.newPage();
      await page.addInitScript(() => localStorage.setItem('asbuildo_onboarding_done_v1', '1'));
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));

      await page.fill('#room-name', 'Quarto Spread Aceito');
      await page.setInputFiles('#photo-input', {
        name: 'quarto.png',
        mimeType: 'image/png',
        buffer: PNG_1X1,
      });
      await page.waitForFunction(() =>
        document.querySelector('#wide-photo-count')?.textContent?.includes('1')
      );
      await page.click('#btn-start');
      await page.waitForSelector('#panel-guide:not(.hidden)');

      await page.click('#pro-btn-add-wall');
      await page.waitForSelector('#measure-form:not(.hidden)');
      await page.fill('#r1', '3000');
      await page.fill('#r2', '4200');
      await page.fill('#r3', '3000');
      await page.click('#btn-field-confirm');

      // Com outlier extremo (1200 mm) em pro_wall_1_length, status='recollect' exibe #btn-accept-spread imediatamente
      await page.waitForSelector('#btn-accept-spread:not(.hidden)');
      await page.click('#btn-accept-spread');
      await page.fill('#measure-notes', 'Parede chanfrada aceita em campo');
      await page.locator('#measure-notes').dispatchEvent('input');

      await page.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', {
          configurable: true,
          get: () => 'hidden',
        });
        document.dispatchEvent(new Event('visibilitychange'));
        window.dispatchEvent(new Event('pagehide'));
      });

      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));

      const persistedEntry = await page.evaluate(() => {
        const activeId = JSON.parse(localStorage.getItem('asbuildo_library_v1') || '{}').activeId;
        const raw = JSON.parse(localStorage.getItem(`asbuildo_sess_${activeId}`) || '{}');
        const session = raw.session || raw;
        return session.measures?.pro_wall_1_length || null;
      });
      assert.ok(persistedEntry);
      assert.equal(persistedEntry.spreadAccepted, true);
      assert.equal(persistedEntry.status, 'ok');
      assert.match(String(persistedEntry.notes || ''), /Parede chanfrada/);
    } finally {
      await context.close();
    }
  });

  it('AUD-17 + AUD-24: filtro de status na Home, renomeação de cômodo inativo sincroniza #room-name e Voltar fecha <dialog open>', async () => {
    assert.ok(browser);
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      serviceWorkers: 'block',
    });
    try {
      const page = await context.newPage();
      await page.addInitScript(() => localStorage.setItem('asbuildo_onboarding_done_v1', '1'));
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));

      // Cômodo 1 permanece em intake
      await page.fill('#room-name', 'Lavabo Entrada');
      await page.locator('#room-name').dispatchEvent('change');

      // Cria Cômodo 2 com foto e avança para review
      await page.click('#btn-open-home');
      await page.waitForSelector('#panel-home:not(.hidden)');
      await page.click('#btn-new-environment');
      await page.fill('#new-env-name', 'Varanda Gourmet');
      await page.click('#btn-new-env-confirm');
      await page.waitForSelector('#panel-intake:not(.hidden)');
      await page.setInputFiles('#photo-input', {
        name: 'varanda.png',
        mimeType: 'image/png',
        buffer: PNG_1X1,
      });
      await page.waitForFunction(() =>
        document.querySelector('#wide-photo-count')?.textContent?.includes('1')
      );
      await page.click('#badge-review');
      await page.waitForSelector('#panel-review:not(.hidden)');

      // AUD-24: abrir Ajuda (<dialog>/overlay modal) e navegar para trás fecha o overlay sem sair da Revisão
      await page.evaluate(() => {
        window.history.pushState({ overlayTest: 1 }, '', window.location.href);
      });
      await page.click('#btn-open-help');
      await page.waitForSelector('#help-drawer:not([hidden])');
      await page.goBack();
      await page.waitForFunction(() => document.getElementById('help-drawer')?.hidden === true);
      assert.equal(await page.locator('#panel-review').isVisible(), true);

      // Home: navegação progressiva Obras -> Cômodos, filtro e renomeação do cômodo INATIVO ("Lavabo Entrada")
      await page.click('#btn-open-home');
      await page.waitForSelector('#panel-home:not(.hidden)');
      await page.locator('.library-card-nav.library-open-work').first().click();

      await page.selectOption('#library-status-filter', 'in_progress');
      assert.equal(await page.locator('#library-list .library-card').count(), 1);
      assert.match(await page.locator('#library-list').innerText(), /Varanda Gourmet/);

      await page.selectOption('#library-status-filter', 'all');
      assert.equal(await page.locator('#library-list .library-card').count(), 2);

      const inactiveCard = page.locator('#library-list .library-card', {
        hasText: 'Lavabo Entrada',
      });
      await inactiveCard.locator('.library-card-menu-btn').click();
      await inactiveCard.locator('.library-rename').click();
      await page.waitForSelector('dialog.app-modal[open]');
      await page.locator('dialog.app-modal[open] input[name="title"]').fill('Lavabo Social Novo');
      await page.locator('dialog.app-modal[open] [data-modal-action="confirm"]').click();
      await page.waitForFunction(() => !document.querySelector('dialog.app-modal[open]'));

      const renamedCard = page.locator('#library-list .library-card', {
        hasText: 'Lavabo Social Novo',
      });
      await renamedCard.locator('.library-open').click();
      assert.equal((await page.locator('#home-heading').innerText()).trim(), 'Lavabo Social Novo');
      await page.click('#btn-new-survey-project-here');
      await page.waitForSelector('dialog.app-modal[open]');
      await page.click('dialog.app-modal[open] .app-modal-confirm');
      await page.waitForSelector('#panel-intake:not(.hidden)');
      assert.equal(await page.inputValue('#room-name'), 'Lavabo Social Novo');
    } finally {
      await context.close();
    }
  });
});
