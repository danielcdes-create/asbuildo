/**
 * I18N-01: asserções estruturais Playwright — intake / guide / review em pt-BR e en-US.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { awaitAppReady } from './helpers/uiActions.js';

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

/**
 * @param {import('playwright').Page} page
 * @param {'pt-BR'|'en-US'} locale
 */
async function setLocale(page, locale) {
  const { setLocaleViaSettings } = await import('./helpers/uiActions.js');
  await setLocaleViaSettings(page, locale);
}

/** @param {import('playwright').Page} page @param {string} origin */
async function gotoApp(page, origin) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('asbuildo_onboarding_done_v1', '1');
    } catch {
      /* ignore */
    }
  });
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await awaitAppReady(page);
}

describe('I18N-01 telas principais (Playwright)', () => {
  let browser;
  let server;
  let origin;

  before(async () => {
    browser = await chromium.launch({ headless: true });
    server = createAsbuildoServer({ sessionToken: 'i18n-screens-secret' });
    origin = await listen(server);
  });

  after(async () => {
    await browser?.close();
    await closeServer(server);
  });

  for (const locale of ['pt-BR', 'en-US']) {
    it(`intake chrome reflete locale ${locale}`, async () => {
      const page = await browser.newPage();
      try {
        await gotoApp(page, origin);
        await setLocale(page, locale);
        const intake = await page.textContent('#intake-heading');
        const badge = await page.textContent('#badge-intake');
        if (locale === 'en-US') {
          assert.match(intake || '', /Scope/i);
          assert.match(badge || '', /Scope/i);
        } else {
          assert.match(intake || '', /Escopo/);
          assert.match(badge || '', /Escopo/);
        }
        // Glossário unificado no drawer de ajuda (Fase 1)
        await page.click('#btn-open-help');
        await page.waitForSelector('#help-drawer:not(.hidden)');
        const glossary = await page.textContent('#glossary-help');
        assert.match(glossary || '', /NPA/);
        await page.locator('#help-drawer .help-close[data-help-close]').click();
      } finally {
        await page.close();
      }
    });
  }

  it('en-US localiza guia após avançar do intake', async () => {
    const page = await browser.newPage();
    const PNG = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    );
    try {
      await gotoApp(page, origin);
      await setLocale(page, 'en-US');
      await page.fill('#room-name', 'E2E i18n room');
      await page.setInputFiles('#photo-input', {
        name: 'room.png',
        mimeType: 'image/png',
        buffer: PNG,
      });
      await page.waitForFunction(() =>
        document.querySelector('#wide-photo-count')?.textContent?.includes('1')
      );
      await page.click('#btn-start');
      await page.waitForSelector('#panel-guide:not(.hidden)', { timeout: 10000 });
      await page.click('#pro-btn-add-wall');
      await page.waitForSelector('#guide-step-view:not(.hidden)', { timeout: 10000 });
      const guideHeading = await page.textContent('#guide-heading');
      assert.match(guideHeading || '', /Measure/i);
      const progress = await page.textContent('#progress-label');
      assert.match(progress || '', /Completed|Concluídos/i);
    } finally {
      await page.close();
    }
  });

  it('review heading localiza com en-US', async () => {
    const page = await browser.newPage();
    try {
      await gotoApp(page, origin);
      await setLocale(page, 'en-US');
      await page.evaluate(() => {
        const btn = document.querySelector('#btn-start');
        if (btn) btn.classList.add('hidden');
        document.querySelector('#panel-intake')?.classList.add('hidden');
        document.querySelector('#panel-review')?.classList.remove('hidden');
      });
      await page.evaluate(async () => {
        const { applyChromeI18n } = await import('/js/domain/i18n.js');
        applyChromeI18n(document, 'en-US');
      });
      const reviewHeading = await page.textContent('#review-heading');
      assert.match(reviewHeading || '', /Review/i);
    } finally {
      await page.close();
    }
  });

  // Achado médio #11 da auditoria 2026-07-25: o E2E de i18n só cobria ~6
  // strings pontuais, então a lacuna real de data-i18n em index.html (e o
  // checklist de perfil/módulos nunca chamando o catálogo — achado #8) não
  // era pega por nenhum gate. Os testes abaixo cobrem o que foi corrigido.

  it('checklist de perfil/módulos (scopeControls) reflete en-US ao trocar o locale, sem precisar de outro re-render (achado médio #8)', async () => {
    const page = await browser.newPage();
    try {
      // D2: módulos começam recolhidos no Medir. Abre o details para ler os rótulos.
      await gotoApp(page, origin);
      const { openIntakeAdjustLater } = await import('./helpers/intakeAdjustLater.js');
      await openIntakeAdjustLater(page);
      await page.locator('#scope-advanced').evaluate((el) => {
        el.open = true;
      });
      await page.waitForSelector('#module-checks .module-check');
      // pt-BR (default) primeiro: confirma baseline antes de trocar.
      const pillarPt = await page.$eval(
        '#module-checks .module-check[data-module-id="pillar"] .mod-label',
        (el) => el.textContent
      );
      assert.match(pillarPt || '', /Pilar/i);

      await setLocale(page, 'en-US');
      // cfg-locale agora re-renderiza scopeControls (fix desta auditoria) —
      // não deveria precisar de nenhuma outra ação do usuário.
      await page.waitForFunction(() => {
        const el = document.querySelector(
          '#module-checks .module-check[data-module-id="pillar"] .mod-label'
        );
        return el && /pillar/i.test(el.textContent || '');
      });
      const pillarEn = await page.$eval(
        '#module-checks .module-check[data-module-id="pillar"] .mod-label',
        (el) => el.textContent
      );
      assert.match(pillarEn || '', /Pillar/i);
      assert.doesNotMatch(pillarEn || '', /Pilares/i);

      const profileOptionText = await page.$eval(
        '#cfg-profile option[value="essential"]',
        (el) => el.textContent
      );
      assert.match(profileOptionText || '', /Essential/i);
      assert.doesNotMatch(profileOptionText || '', /essencial/i);

      const profileDesc = await page.textContent('#profile-desc');
      assert.doesNotMatch(profileDesc || '', /[çãõáéíóúâêôàü]/i);
    } finally {
      await page.close();
    }
  });

  it('cabeçalhos de seção e da tabela de medidas na revisão refletem en-US (achado médio #10)', async () => {
    const page = await browser.newPage();
    try {
      await gotoApp(page, origin);
      await setLocale(page, 'en-US');
      await page.evaluate(() => {
        document.querySelector('#panel-intake')?.classList.add('hidden');
        document.querySelector('#panel-review')?.classList.remove('hidden');
      });
      const theadTexts = await page.$$eval('#review-measures-table thead th', (ths) =>
        ths.map((th) => th.textContent || '')
      );
      assert.deepEqual(theadTexts, [
        'Point / label',
        'Design',
        'As-built',
        'Δ',
        'Readings (1·2·3)',
        'Spread',
        'Safe (min)',
        'Mean · min–max',
        'Instrument',
        'Status',
      ]);
      const tableHeading = await page.evaluate(
        () => document.querySelector('h3[data-i18n="heading.review.table"]')?.textContent
      );
      assert.match(tableHeading || '', /Measurement table/i);
      const exportHeading = await page.evaluate(
        () => document.querySelector('h3[data-i18n="heading.review.export"]')?.textContent
      );
      // Achado #12 da auditoria de fluidez: reordenado pra "exportação
      // avançada" (o PDF ilustrado agora vem primeiro, como export
      // principal) — texto do cabeçalho mudou junto.
      assert.match(exportHeading || '', /Advanced export/i);
    } finally {
      await page.close();
    }
  });
});
