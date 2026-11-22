import { drawingColor } from '../js/domain/drawingPalette.js';
import { testScreenshotPath } from './helpers/screenshotPath.js';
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
  await page.fill('#room-name', 'E2E Modo Profissional');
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
      await page.locator('.pro-room-summary > summary').click();
      await page.locator('[data-edit-id="pro_ceiling_height_default"]').first().click();
      await fillAndConfirm(page, 2800);
      await page.waitForSelector('[data-pro-coach-add-wall]');
      await page.click('[data-pro-coach-add-wall]');
      await fillAndConfirm(page, 4000);
      await page.click('[data-wall-detail="ceilingDrop"]');
      const dropValues = [100, 3900, 200, 600, 2600, 2590, 2580, 2570];
      for (const [index, value] of dropValues.entries()) {
        assert.match(await page.textContent('#step-counter'), new RegExp(index + 1 + ' de 8'));
        const reference = page.locator('#pro-drop-reference');
        assert.equal(await reference.isVisible(), true);
        assert.match(await reference.textContent(), new RegExp('etapa ' + (index + 1) + ' de 8'));
        const box = await reference.boundingBox();
        const topbar = await page.locator('#app-topbar').boundingBox();
        if (box.y < topbar.y + topbar.height - 1)
          await page.screenshot({ path: testScreenshotPath('ux-pro-ceiling-reference-debug.png') });
        assert.ok(
          box.y >= topbar.y + topbar.height - 1,
          'referência y=' +
            box.y +
            ', cabeçalho até ' +
            (topbar.y + topbar.height) +
            ', etapa ' +
            index
        );
        assert.ok(box.y + box.height < 844, 'referência inteira visível no celular');
        if (index === 2) {
          assert.match(await reference.textContent(), /VERTICAL.*teto alto.*face inferior/);
          await page.screenshot({ path: testScreenshotPath('ux-pro-ceiling-collect-mobile.png') });
        }
        if (index === 3) assert.match(await reference.textContent(), /HORIZONTAL.*parede.*borda/);
        await fillAndConfirm(page, value);
      }
      const drop = page.locator('.pev-drop').first();
      assert.equal(
        await drop.evaluate((el) => window.getComputedStyle(el).fill),
        'rgb(196, 151, 237)'
      );
      const dropBox = await drop.boundingBox();
      assert.ok(dropBox.height > 5, 'rebaixo ocupa uma faixa visível');
      const dropRatio = await drop.evaluate(
        (el) => Number(el.getAttribute('width')) / Number(el.getAttribute('height'))
      );
      assert.ok(Math.abs(dropRatio - 19) < 0.2, 'largura e queda em escala: ' + dropRatio);
      assert.match(
        await page.locator('.pro-drop-summary').textContent(),
        /3.800 mm.*200 mm.*2.600 mm.*600 mm/s
      );
      assert.equal(await page.locator('.pro-drop-cut').count(), 1);
      const dimensionHeights = await page
        .locator('.pro-drop-dimensions > div')
        .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
      assert.ok(
        dimensionHeights.every((height) => height >= 40),
        'cotas têm altura para rótulo e valor sem sobreposição'
      );
      await page
        .locator('.pro-elevation-preview')
        .first()
        .screenshot({ path: testScreenshotPath('ux-pro-ceiling-drop-mobile.png') });
      await page.waitForSelector('.pro-turn-picker');
      assert.equal(await page.locator('[data-opening-on-wall="window"]').isVisible(), true);
      assert.match(
        await page.locator('[data-opening-on-wall="window"]').textContent(),
        /Janela nesta parede/
      );
      assert.equal(await page.locator('[data-detail-card="ceilingDrop"]').count(), 1);
      await page.click('[data-wall-detail="baseboard"]');
      assert.match(await page.textContent('#step-title'), /rodapé: início/i);
      assert.equal(
        await page.locator('#final-box').evaluate((el) => el.classList.contains('hidden')),
        true
      );
      assert.equal(
        await page.locator('#final-box').getAttribute('data-measure-id'),
        'pro_wall_1_baseboard_start'
      );
      await fillAndConfirm(page, 0);
      assert.match(await page.textContent('#step-title'), /rodapé: fim/i);
      assert.equal(
        await page.locator('#final-box').evaluate((el) => el.classList.contains('hidden')),
        true
      );
      assert.equal(
        await page.locator('#final-box').getAttribute('data-measure-id'),
        'pro_wall_1_baseboard_end'
      );
      for (const value of [3500, 100, 15]) await fillAndConfirm(page, value);
      await page.waitForSelector('.pro-turn-picker');
      const elevationData = page.locator('.pro-elevation-data').first();
      await elevationData.locator('summary').click();
      assert.equal(await elevationData.evaluate((el) => el.open), true);
      assert.match(await elevationData.textContent(), /Rodapé/i);
      await page.click('[data-detail-card="ceilingDrop"] > summary');
      await page.click('[data-edit-id="pro_wall_1_ceiling_drop_end"]');
      await fillAndConfirm(page, 3800);
      await page.waitForSelector('.pro-turn-picker');
      assert.ok(await page.locator('.pev-baseboard').count());
      const baseboard = page.locator('.pev-baseboard').first();
      assert.equal(await baseboard.getAttribute('fill'), drawingColor('baseboard'));
      assert.ok(
        await baseboard.evaluate((el) => el.getBoundingClientRect().height >= 4),
        'o rodapé ocupa uma faixa visível junto ao piso'
      );
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        true
      );
      await page.screenshot({
        path: testScreenshotPath('ux-profissional-celular.png'),
        fullPage: true,
      });
      await continueAfterOpening(page);
      const measureLayout = await page.evaluate(() => {
        const panel = document.getElementById('panel-guide');
        const prerequisites = document.getElementById('free-guide-prerequisites');
        const heading = document.getElementById('pro-other-measures-heading');
        const measures = document.getElementById('free-guide-list');
        if (!panel || !prerequisites || !heading || !measures) return null;
        const html = panel.innerHTML;
        return {
          prerequisitesBeforeHeading:
            html.indexOf('id="free-guide-prerequisites"') <
            html.indexOf('id="pro-other-measures-heading"'),
          headingBeforeMeasures:
            html.indexOf('id="pro-other-measures-heading"') < html.indexOf('id="free-guide-list"'),
          prerequisiteText: prerequisites.textContent,
          measuresText: measures.textContent,
        };
      });
      assert.ok(measureLayout);
      assert.equal(measureLayout.prerequisitesBeforeHeading, true);
      assert.equal(measureLayout.headingBeforeMeasures, true);
      assert.match(measureLayout.prerequisiteText || '', /Preparação e segurança/);
      assert.doesNotMatch(
        measureLayout.measuresText || '',
        /Obrigatório para planejar|Preparação e segurança/
      );
      await page.click('[data-pro-review]');
      await page.waitForSelector('#panel-review:not(.hidden)');
      assert.ok(await page.locator('#panel-review .pev-baseboard').count());
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });
});
