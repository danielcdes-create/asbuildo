/** Fluxos XYZ e rebaixo no navegador móvel, com medidas reais e conferência das vistas. */
import { after, before, describe, it } from 'node:test';
import { testScreenshotPath } from './helpers/screenshotPath.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSession, optIntoSurveyKind, recordTripleMeasure } from '../js/domain/session.js';
import { addProWall } from '../js/domain/proSequence.js';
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
      await page.locator('.pro-room-summary > summary').click();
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
      await page.screenshot({ path: testScreenshotPath('ux-position-reference-mobile.png') });
      assert.match(
        await page.locator('#btn-open-home-context').getAttribute('aria-label'),
        /Avulso › E2E Modo Profissional › Levantamento completo/
      );
      assert.ok(box.y >= topbar.y + topbar.height - 1, 'referências abaixo do cabeçalho');
      assert.ok(
        box.y + box.height < 744,
        'controles cabem na tela antes das leituras: ' + JSON.stringify({ box, topbar })
      );
      await fillAndConfirm(page, 500);
      assert.match(await reference.textContent(), /Altura \(Y\)/);
      await page.selectOption('#position-reference', 'ceiling');
      await fillAndConfirm(page, 300);
      assert.equal(await page.locator('.pev-point').count(), 1);
      const item = page.locator('[data-item-id="proo_outlet_1"]');
      await item.locator(':scope > summary').click();
      await item.locator('[data-edit-id="pro_outlet_1_position_z"]').click();
      assert.match(await reference.textContent(), /Profundidade \(Z\)/);
      await page.selectOption('#position-reference', 'behind');
      await fillAndConfirm(page, 50);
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
      await item.screenshot({ path: testScreenshotPath('ux-position-element-mobile.png') });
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
      await page.locator('.pro-room-summary > summary').click();
      await page.locator('[data-edit-id="pro_ceiling_height_default"]').first().click();
      await fillAndConfirm(page, 2800);
      await page.click('[data-pro-coach-add-wall]');
      await fillAndConfirm(page, 4000);
      await page.click('[data-wall-detail="ceilingDrop"]');
      assert.match(await page.textContent('#step-counter'), /1 de 8/);
      for (const value of [0, 2000, 200, 600, 2600, 2590, 2580, 2570])
        await fillAndConfirm(page, value);
      await page.waitForSelector('.pro-turn-picker');
      assert.equal(await page.locator('[data-opening-on-wall="window"]').isVisible(), true);
      assert.match(
        await page.locator('[data-opening-on-wall="window"]').textContent(),
        /Janela nesta parede/
      );
      assert.equal(await page.locator('[data-detail-card="ceilingDrop"]').count(), 1);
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
  it('importa o caso da Parede 1 e confirma a leitura pela esquerda sem recolher medidas', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await startProGuide(page, origin);
      const fixture = JSON.parse(
        readFileSync(new URL('./fixtures/panel-wall1.json', import.meta.url), 'utf8')
      );
      const session = {
        ...createSession({ profileId: 'essential' }),
        ...fixture,
        guideViewMode: 'pro',
        stage: 'guided_measure',
        basicDescription: 'Conferência do painel na Parede 1',
        widePhotoDataUrl: 'data:image/png;base64,' + PNG.toString('base64'),
        widePhotoName: 'room.png',
      };
      await page.setInputFiles('#session-file-input', {
        name: 'painel.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify({ format: 'asbuildo-session-v1', session })),
      });
      await page.waitForSelector('#pro-wall-1');
      const openPanel = async () => {
        const wall = page.locator('#pro-wall-1');
        if ((await wall.getAttribute('open')) === null)
          await wall.locator(':scope > summary').click();
        const item = wall.locator('[data-item-id="proo_electrical_panel_1"]');
        if ((await item.getAttribute('open')) === null)
          await item.locator(':scope > summary').click();
        const card = item.locator('.pro-position-card');
        if ((await card.getAttribute('open')) === null)
          await card.locator(':scope > summary').click();
        return item;
      };
      let item = await openPanel();
      assert.match(
        await item.locator('.pro-position-axis').first().textContent(),
        /Canto direito.*Borda direita/s
      );
      await item.locator('[data-adopt-front-left]').click();
      item = await openPanel();
      assert.match(
        await item.locator('.pro-position-axis').first().textContent(),
        /Canto esquerdo.*Borda esquerda.*113 mm/s
      );
      assert.equal(await item.locator('[data-adopt-front-left]').count(), 0);
      await page
        .locator('#pro-wall-1 .pro-elevation-preview > svg')
        .screenshot({ path: testScreenshotPath('artifacts/painel-parede-1-corrigido.png') });
      await item.locator('[data-edit-id="pro_electrical_panel_1_position_x"]').click();
      assert.equal(await page.inputValue('#r1'), '112');
      assert.equal(await page.inputValue('#r2'), '114');
      assert.equal(await page.inputValue('#r3'), '114');
      assert.equal(await page.inputValue('#position-reference'), 'start');
      assert.equal(await page.inputValue('#position-anchor'), 'min');
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  });
  it('mostra a mesma referência do piso com e sem parede no percurso, preservando leituras', async () => {
    for (const withWall of [false, true]) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      try {
        await startProGuide(page, origin);
        let session = optIntoSurveyKind(createSession({ profileId: 'generic' }), 'floor_pair');
        session = recordTripleMeasure(session, 'floor_level_1_L', 1000, 1000, 1000).session;
        if (withWall) {
          session = addProWall(session).session;
          session = recordTripleMeasure(session, 'pro_wall_1_length', 4000, 4000, 4000).session;
        }
        Object.assign(session, {
          guideViewMode: 'pro',
          stage: 'guided_measure',
          currentStepId: 'floor_level_1_L',
          basicDescription: 'Referência comum do piso',
          widePhotoDataUrl: 'data:image/png;base64,' + PNG.toString('base64'),
          widePhotoName: 'room.png',
        });
        await page.setInputFiles('#session-file-input', {
          name: 'origem-' + (withWall ? 'com-parede' : 'sem-parede') + '.json',
          mimeType: 'application/json',
          buffer: Buffer.from(JSON.stringify({ format: 'asbuildo-session-v1', session })),
        });
        const row = page.locator('[data-step-id="floor_level_1_L"]').first();
        await row.waitFor({ state: 'attached' });
        await row.evaluate((el) => {
          for (let p = el.parentElement; p; p = p.parentElement)
            if (p.tagName === 'DETAILS') p.open = true;
        });
        await row.click();
        const ref = page.locator('#measure-origin-reference');
        await ref.waitFor({ state: 'visible' });
        assert.match(await ref.textContent(), /X para a direita e Z para cima/);
        assert.match(await ref.textContent(), /Y continua sendo altura/);
        assert.equal(await page.inputValue('#r1'), '1000');
        const box = await ref.boundingBox(),
          topbar = await page.locator('#app-topbar').boundingBox();
        assert.ok(
          box.y >= topbar.y + topbar.height - 1,
          'referência visível abaixo do cabeçalho em ' + (withWall ? 'com-parede' : 'sem-parede')
        );
        assert.ok(
          box.y + box.height < 700,
          'referência compacta em ' +
            (withWall ? 'com-parede' : 'sem-parede') +
            ': ' +
            JSON.stringify({ box, topbar })
        );
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
        );
        await page.screenshot({
          path:
            testScreenshotPath('artifacts/origem-piso-') +
            (withWall ? 'com-parede' : 'sem-parede') +
            '.png',
        });
        assert.deepEqual(errors, []);
      } finally {
        await page.close();
      }
    }
  });
  it('desenha a origem nas plantas retangular, em L e profissional sem cortar a legenda', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 1100 } });
    try {
      await page.goto(origin);
      await page.evaluate(async () => {
        const { createSession, recordTripleMeasure } = await import('/js/domain/session.js');
        const { setSurveyQuantity } = await import('/js/domain/sessionScope.js');
        const { buildFloorPlanLayout } = await import('/js/domain/floorPlanLayout.js');
        const { generateFloorPlanSvg } = await import('/js/domain/floorPlanView.js');
        const { generateProFloorPlanSvg } = await import('/js/domain/proPlanView.js');
        const { addProWall, walkProSequence } = await import('/js/domain/proSequence.js');
        const plans = [];
        for (const lengths of [
          [4000, 3000, 4000, 3000],
          [4000, 2000, 2000, 1000, 2000, 3000],
        ]) {
          let s = setSurveyQuantity(
            createSession({ profileId: 'generic' }),
            'wall',
            lengths.length
          );
          for (const [i, mm] of lengths.entries())
            s = recordTripleMeasure(s, 'wall_' + (i + 1) + '_length', mm, mm, mm).session;
          plans.push(
            generateFloorPlanSvg(buildFloorPlanLayout(s), [], { width: 370, height: 320 })
          );
        }
        let pro = createSession({ profileId: 'generic' });
        for (const [i, mm] of [4000, 3000, 4000, 3000].entries()) {
          pro = addProWall(pro).session;
          pro = recordTripleMeasure(pro, 'pro_wall_' + (i + 1) + '_length', mm, mm, mm).session;
        }
        plans.push(generateProFloorPlanSvg(walkProSequence(pro), { width: 370, height: 320 }));
        document.body.innerHTML =
          '<main style="display:grid;gap:16px;padding:10px;background:#0e151f">' +
          plans.map((svg) => '<div style="height:320px">' + svg + '</div>').join('') +
          '</main>';
        document.body.style.margin = '0';
      });
      assert.equal(await page.locator('.plan-origin').count(), 3);
      assert.ok(
        await page.evaluate(() =>
          Array.from(document.querySelectorAll('.plan-origin, .fp-label, .pfp-label')).every(
            (el) => {
              const a = el.getBoundingClientRect(),
                b = el.ownerSVGElement.getBoundingClientRect();
              return (
                a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom
              );
            }
          )
        )
      );
      await page.screenshot({ path: testScreenshotPath('artifacts/origens-plantas.png') });
    } finally {
      await page.close();
    }
  });
});
