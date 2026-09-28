/**
 * Modo Profissional — fluxo completo no guia real (Playwright), mesmo
 * padrão de test/capture-mode-flow.test.js: inserir paredes com ângulos
 * variados, adicionar uma abertura hospedada, desfazer só o último item,
 * editar reabre o formulário certo, fechar perímetro com gap mostra aviso
 * sem bloquear.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { openIntakeAdjustLater } from './helpers/intakeAdjustLater.js';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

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
 * Entra no guia já em Modo Profissional.
 * @param {import('playwright').Page} page
 * @param {string} origin
 */
async function startProGuide(page, origin) {
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.fill('#room-name', 'E2E Modo Profissional');
  await page.setInputFiles('#photo-input', {
    name: 'room.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await page.waitForFunction(() =>
    document.querySelector('#wide-photo-count')?.textContent?.includes('1')
  );
  await openIntakeAdjustLater(page);
  await page.click('#btn-capture-mode-pro');
  await page.click('#btn-start');
  await page.waitForSelector('#panel-guide:not(.hidden)', { timeout: 10000 });
  await page.waitForSelector('#pro-guide-view:not(.hidden)', { timeout: 10000 });
}

/**
 * Preenche as 3 leituras do campo atualmente aberto e confirma.
 * @param {import('playwright').Page} page
 * @param {number} mm
 */
async function fillAndConfirm(page, mm) {
  await page.fill('#r1', String(mm));
  await page.fill('#r2', String(mm));
  await page.fill('#r3', String(mm));
  await page.click('#btn-field-confirm');
}

/**
 * Adiciona uma parede com o ângulo/sentido padrão (90° esquerda).
 * @param {import('playwright').Page} page
 * @param {number} mm
 */
async function _addWallDefault(page, mm) {
  await page.click('#pro-btn-add-wall');
  await page.waitForSelector('#step-title');
  await fillAndConfirm(page, mm);
  await page.waitForSelector('.pro-turn-picker');
  await page.click('.pro-turn-default');
  await page.waitForSelector('#pro-guide-view .pro-timeline');
}

/** Depois de medir uma abertura o coach da parede volta — segue sem regravar o canto. */
async function continueAfterOpening(page) {
  await page.waitForSelector('.pro-turn-continue');
  await page.click('.pro-turn-continue');
  await page.waitForSelector('#pro-guide-view .pro-timeline');
}

describe('Elevação — janela, gesso, pia e bancada no celular', () => {
  let browser, server, origin;
  before(async () => {
    browser = await chromium.launch({ headless: true });
    server = createAsbuildoServer({ sessionToken: 'elevation-feedback-local' });
    origin = await listen(server);
  });
  after(async () => {
    await browser?.close();
    if (server) await closeServer(server);
  });
  it('coleta os elementos, confere distância superior e mantém o desenho na revisão', async () => {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await startProGuide(page, origin);
      assert.equal(await page.locator('#pro-measure-progress').isVisible(), true);
      const confirmedBefore = Number(
        await page.locator('#pro-measure-progress').getAttribute('value')
      );
      await page.locator('.pro-room-summary > summary').click();
      await page.locator('[data-edit-id="pro_ceiling_height_default"]').first().click();
      await fillAndConfirm(page, 2800);
      assert.equal(
        Number(await page.locator('#pro-measure-progress').getAttribute('value')),
        confirmedBefore
      );
      await page.click('[data-pro-coach-add-wall]');
      await fillAndConfirm(page, 5000);
      await page.click('[data-wall-detail="ceilingDrop"]');
      assert.match(await page.locator('#step-counter').textContent(), /1 de 8/);
      for (const value of [500, 2500, 200, 600, 2600, 2590, 2580, 2570])
        await fillAndConfirm(page, value);
      await page.waitForSelector('.pro-turn-picker');
      assert.equal(await page.locator('[data-opening-on-wall="window"]').isVisible(), true);
      assert.match(
        await page.locator('[data-opening-on-wall="window"]').textContent(),
        /Janela nesta parede/
      );
      assert.equal(await page.locator('[data-detail-card="ceilingDrop"]').count(), 1);
      for (const [type, values] of [
        ['window', [1000, 2800, 1000, 1200, 1200, 150, 1697, 1697]],
        ['counter', [500, 2000, 2500, 600, 900, 30]],
      ]) {
        await page.click('[data-opening-on-wall="' + type + '"]');
        assert.match(await page.locator('#step-counter').textContent(), /Parede 1/);
        assert.equal(await page.locator('#pro-next-field').isVisible(), true);
        const nextTitle = (await page.locator('#pro-next-field').textContent()).replace(
          'Após confirmar esta medida: ',
          ''
        );
        await fillAndConfirm(page, values[0]);
        assert.ok((await page.locator('#step-title').textContent()).includes(nextTitle));
        for (const value of values.slice(1, -1)) await fillAndConfirm(page, value);
        assert.equal(await page.locator('#pro-next-field').isVisible(), false);
        await fillAndConfirm(page, values.at(-1));
        await page.waitForSelector('.pro-turn-picker');
      }
      await page.click('[data-opening-on-wall="sink"]');
      for (const [field, value] of Object.entries({
        wall_x: 1200,
        top_left: 900,
        top_center: 900,
        top_right: 900,
        z: 0,
        width: 2000,
        depth: 600,
        thickness: 200,
        underside: 700,
      })) {
        const control = page
          .locator('[data-shared-edit="proo_sink_1_sink_stone_1_' + field + '"]')
          .first();
        await control.evaluate((el) => {
          for (let p = el.parentElement; p; p = p.parentElement)
            if (p.tagName === 'DETAILS') p.open = true;
        });
        await control.click();
        await fillAndConfirm(page, value);
        await page.waitForSelector('.pro-turn-picker');
      }
      const drawing = page.locator('.pro-turn-picker .pro-elevation-preview');
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'pro-picker-heading');
      assert.equal(
        await page.evaluate(
          () =>
            document.querySelector('#pro-picker-heading').getBoundingClientRect().top >=
            document.querySelector('#app-topbar').getBoundingClientRect().bottom
        ),
        true
      );
      const legend = drawing.locator('.pro-elevation-data');
      assert.equal(await legend.getAttribute('open'), null);
      const target = drawing.locator('[data-elevation-element="proo_counter_1"]');
      await target.focus();
      await page.keyboard.press('Enter');
      await page.waitForSelector('#guide-step-view:not(.hidden)');
      assert.match(await page.textContent('#step-title'), /Bancada/);
      await fillAndConfirm(page, 500);
      await page.waitForSelector('.pro-turn-picker');
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'pro-picker-heading');

      assert.equal(
        await drawing
          .locator(
            'svg [data-elevation-element], svg [data-shared-source="proo_sink_1:sink:stone_1"]'
          )
          .count(),
        3
      );
      assert.match(await drawing.textContent(), /400 mm/);
      assert.match(await drawing.textContent(), /calculado/);
      await page.click('[data-item-id="proo_window_1"] > summary');
      await page.click('[data-window-top-gap]');
      await fillAndConfirm(page, 500);
      await page.waitForSelector('.pro-turn-picker');
      assert.match(await drawing.textContent(), /não conferem/);
      await page.click('[data-item-id="proo_window_1"] > summary');
      await page.click('[data-edit-id="pro_window_1_top_gap"]');
      await fillAndConfirm(page, 400);
      await page.waitForSelector('.pro-turn-picker');
      assert.doesNotMatch(await drawing.textContent(), /não conferem/);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        true
      );
      await drawing.evaluate((el) => el.scrollIntoView({ block: 'start' }));
      await drawing.screenshot({ path: 'elevacao-conferencia-celular.png' });
      await continueAfterOpening(page);
      await page.click('[data-pro-review]');
      await page.waitForSelector('#panel-review:not(.hidden)');
      assert.equal(
        await page
          .locator(
            '#pro-elevations-panel svg [data-elevation-element], #pro-elevations-panel svg [data-shared-source="proo_sink_1:sink:stone_1"]'
          )
          .count(),
        3
      );
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });
});
