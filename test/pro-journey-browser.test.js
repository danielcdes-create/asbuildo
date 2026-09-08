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

describe('Jornada profissional — particularidades até a revisão', () => {
  let browser, server, origin;
  before(async () => {
    browser = await chromium.launch({ headless: true });
    server = createAsbuildoServer({ sessionToken: 'journey-test-local' });
    origin = await listen(server);
  });
  after(async () => {
    await browser?.close();
    if (server) await closeServer(server);
  });
  it('mede rebaixo e rodapé parcial, corrige uma cota e abre a entrega no celular', async () => {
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
      await page.waitForSelector('[data-pro-coach-add-wall]');
      await page.click('[data-pro-coach-add-wall]');
      await fillAndConfirm(page, 4000);
      await page.click('[data-wall-detail="ceilingDrop"]');
      for (const value of [100, 3900, 200]) await fillAndConfirm(page, value);
      await page.waitForSelector('.pro-turn-picker');
      await page.click('[data-wall-detail="baseboard"]');
      for (const value of [0, 3500, 100, 15]) await fillAndConfirm(page, value);
      await page.waitForSelector('.pro-turn-picker');
      await page.click('[data-detail-card="ceilingDrop"] > summary');
      await page.click('[data-edit-id="pro_wall_1_ceiling_drop_end"]');
      await fillAndConfirm(page, 3800);
      await page.waitForSelector('.pro-turn-picker');
      assert.ok(await page.locator('.pev-baseboard').count());
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        true
      );
      await page.screenshot({ path: 'ux-profissional-celular.png', fullPage: true });
      await continueAfterOpening(page);
      await page.click('[data-pro-review]');
      await page.waitForSelector('#panel-review:not(.hidden)');
      assert.ok(await page.locator('#panel-review .pev-baseboard').count());
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });
});
