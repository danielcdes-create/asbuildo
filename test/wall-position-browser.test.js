/** Fluxos XYZ e rebaixo no navegador móvel, com medidas reais e conferência das vistas. */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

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
  await page.fill('#description', 'E2E Modo Profissional');
  await page.setInputFiles('#photo-input', {
    name: 'room.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await page.waitForFunction(() =>
    document.querySelector('#wide-photo-count')?.textContent?.includes('1')
  );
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

describe('Posição por referências — celular', () => {
  let browser, server, origin;
  before(async () => {
    browser = await chromium.launch({ headless: true });
    server = createAsbuildoServer({ sessionToken: 'position-browser-test' });
    origin = await listen(server);
  });
  after(async () => {
    await browser?.close();
    if (server) await closeServer(server);
  });
  it('posiciona tomada por canto final/teto, mede seu tamanho e troca referência sem reutilizar a leitura', async () => {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await startProGuide(page, origin);
      await page.locator('[data-edit-id="pro_ceiling_height_default"]').first().click();
      await fillAndConfirm(page, 2800);
      await page.click('[data-pro-coach-add-wall]');
      await fillAndConfirm(page, 4000);
      await page.click('.pro-turn-picker .pro-technical-elements > summary');
      await page.click('[data-opening-on-wall="outlet"]');
      await page.selectOption('#position-reference', 'end');
      assert.equal(await page.inputValue('#position-anchor'), 'center');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'position-reference');
      const reference = page.locator('#pro-drop-reference');
      const box = await reference.boundingBox();
      const topbar = await page.locator('#app-topbar').boundingBox();
      assert.ok(box.y >= topbar.y + topbar.height - 1, 'referências abaixo do cabeçalho');
      assert.ok(box.y + box.height < 744, 'controles cabem na tela antes das leituras');
      await page.screenshot({ path: 'ux-position-reference-mobile.png' });
      await fillAndConfirm(page, 500);
      assert.match(await reference.textContent(), /Altura \(Y\)/);
      await page.selectOption('#position-reference', 'ceiling');
      await fillAndConfirm(page, 300);
      assert.match(await reference.textContent(), /Profundidade \(Z\)/);
      await page.selectOption('#position-reference', 'behind');
      await fillAndConfirm(page, 50);
      assert.equal(await page.locator('.pev-point').count(), 1);
      const item = page.locator('[data-item-id="proo_outlet_1"]');
      await item.locator(':scope > summary').click();
      await item.locator('.pro-position-card > summary').click();
      assert.match(
        await item.locator('.pro-position-distances').textContent(),
        /3.500 mm.*2.500 mm.*-50 mm/s
      );
      await item.locator('[data-element-size]').click();
      for (const value of [80, 120, 20]) await fillAndConfirm(page, value);
      assert.equal(await page.locator('.pev-point').count(), 0);
      assert.equal(await page.locator('[data-elevation-element="proo_outlet_1"] rect').count(), 1);
      await item.locator(':scope > summary').click();
      await item.locator('.pro-position-card > summary').click();
      await item.screenshot({ path: 'ux-position-element-mobile.png' });
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
      );
      await item.locator('[data-edit-id="pro_outlet_1_position_x"]').click();
      assert.equal(await page.inputValue('#r1'), '500');
      await page.selectOption('#position-reference', 'start');
      for (const id of ['r1', 'r2', 'r3']) assert.equal(await page.inputValue('#' + id), '');
      assert.equal(await page.locator('#final-box').isVisible(), false);
      await fillAndConfirm(page, 600);
      await page.click('.pro-turn-continue');
      assert.equal(await page.locator('.pfp-element-footprint').count(), 1);
      await page.click('[data-pro-review]');
      await page.waitForSelector('#panel-review:not(.hidden)');
      assert.ok(
        await page.locator('#panel-review [data-elevation-element="proo_outlet_1"]').count()
      );
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });
  it('rebaixo existente ganha posição pelo teto e volta à parede após a coleta XYZ', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      await startProGuide(page, origin);
      await page.locator('[data-edit-id="pro_ceiling_height_default"]').first().click();
      await fillAndConfirm(page, 2800);
      await page.click('[data-pro-coach-add-wall]');
      await fillAndConfirm(page, 4000);
      await page.click('[data-wall-detail="ceilingDrop"]');
      for (const value of [0, 2000, 200, 600]) await fillAndConfirm(page, value);
      await page.locator('[data-detail-card="ceilingDrop"] > summary').click();
      await page.click('[data-start-position][data-position-detail="ceilingDrop"]');
      await fillAndConfirm(page, 300);
      assert.equal(await page.inputValue('#position-reference'), 'ceiling');
      assert.equal(await page.inputValue('#position-anchor'), 'max');
      await fillAndConfirm(page, 0);
      await fillAndConfirm(page, 50);
      await page.waitForSelector('.pro-turn-picker');
      assert.equal(await page.locator('.pev-drop').count(), 1);
      assert.match(await page.locator('.pro-drop-summary').textContent(), /2.600 mm/);
      await page.click('.pro-turn-continue');
      assert.equal(await page.locator('.pfp-element-footprint').count(), 1);
    } finally {
      await page.close();
    }
  });
});
