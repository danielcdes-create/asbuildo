import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { writeGuidanceGallery } from '../scripts/build-measurement-guidance-gallery.mjs';
import { guidanceInventory } from '../scripts/measurement-guidance-inventory.mjs';
import { guidanceDiagram } from '../js/ui/measurementIllustration.js';
import { testScreenshotDir } from './helpers/screenshotPath.js';

const rows = guidanceInventory();

test('o inventário usa os produtores reais e cobre toda variante enumerada', () => {
  assert.ok(rows.some((r) => r.step.id === 'target_inventario_wall::electrical_12_plate_height'));
  assert.ok(rows.some((r) => r.step.id === 'imported_corner_4' && r.guidance?.station === 4));
  assert.ok(rows.some((r) => r.guidance?.reference === 'behind' && r.guidance?.anchor === 'max'));
  assert.ok(
    rows.some(
      (r) => r.step.id.startsWith('pro_ceiling_panel_') && r.guidance?.geometry === 'wall-back'
    )
  );
  for (const { step, guidance } of rows) {
    assert.ok(guidance, step.id);
    const diagram = guidanceDiagram(guidance);
    assert.ok(diagram.instruction && diagram.caution && diagram.name, step.id);
    assert.doesNotMatch(diagram.markup, /NaN|Infinity|undefined/, step.id);
    assert.match(diagram.markup, /guide-dimension|Outro ponto/, step.id);
  }
  const byId = (id) => rows.find((r) => r.step.id === id)?.guidance;
  const height = guidanceDiagram(byId('outlet_1_height'));
  assert.match(height.instruction, /piso acabado.*centro/i);
  assert.match(height.markup, /x1="151" y1="179" x2="151" y2="103"/);
  const plumb = guidanceDiagram(byId('wall_plumb_1_delta_x'));
  assert.match(plumb.markup, /Para dentro.*Para fora/);
  assert.equal((plumb.markup.match(/guide-dimension/g) || []).length, 2);
  const inner = guidanceDiagram(byId('niche_1_depth'));
  assert.match(inner.instruction, /Plano da abertura.*Fundo do vão/);
  for (const [id, x1, x2] of [
    ['diagonal_1', 76, 279],
    ['diagonal_2', 279, 76],
  ]) {
    assert.ok(
      guidanceDiagram(byId(id)).markup.includes(
        `class="guide-dimension" x1="${x1}" y1="170" x2="${x2}" y2="47"`
      )
    );
  }
});

test('galeria renderiza toda a matriz em temas escuro e sol e permite filtrar', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'asbuildo-visual-'));
  const browser = await chromium.launch();
  try {
    const file = join(temp, 'galeria.html');
    await writeGuidanceGallery(file, rows);
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(pathToFileURL(file).href);
    const svg = page.locator('article .measurement-diagram');
    assert.equal(await svg.count(), rows.length);
    const errors = await svg.evaluateAll((elements) => {
      const unique = new Map(elements.map((art) => [art.innerHTML, art]));
      const stage = document.createElement('div');
      stage.style.cssText = 'position:absolute; left:-400px; top:0; width:360px; visibility:hidden';
      stage.append(...[...unique.values()].map((art) => art.cloneNode(true)));
      document.body.append(stage);
      const invalid = [];
      for (const art of stage.querySelectorAll('svg')) {
        for (const text of art.querySelectorAll('text')) {
          const b = text.getBBox();
          if (b.x < -1 || b.x + b.width > 361 || b.y < -1 || b.y + b.height > 235)
            invalid.push([art.dataset.geometry, text.textContent]);
        }
      }
      stage.remove();
      return invalid;
    });
    assert.deepEqual(errors, []);
    await page.locator('#source').selectOption('Catálogo');
    await page.locator('#search').fill('outlet_1_height');
    assert.equal(await page.locator('article:visible').count(), 1);
    const current = page.locator('article:visible .guide-dimension').first();
    const before = await current.evaluate((el) => window.getComputedStyle(el).stroke);
    await page.locator('#theme').selectOption('sun');
    const after = await current.evaluate((el) => window.getComputedStyle(el).stroke);
    assert.notEqual(after, before);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true
    );
  } finally {
    await browser.close();
    await rm(temp, { recursive: true, force: true });
  }
});

test('o ícone do título mostra o SVG no primeiro toque offline, preserva o rascunho e recolhe ao avançar', async () => {
  const server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/js/app.js', (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: `
        import { createAppContext } from '/js/app/createAppContext.js';
        import { createDomShell } from '/js/app/shell/domShell.js';
        const ctx = createAppContext(), ui = createDomShell(ctx);
        window.guidanceTest = { ctx, ui }; ui.wire();
      `,
      })
    );
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.waitForFunction(() => window.guidanceTest);
    await page.evaluate(async () => {
      const { createSession, setWidePhoto } = await import('/js/domain/session.js');
      const { addProWall, addProOpening } = await import('/js/domain/proSequence.js');
      const img =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZ1kAAAAASUVORK5CYII=';
      let session = setWidePhoto(createSession({ profileId: 'generic' }), img);
      session = addProWall({
        ...session,
        roomName: 'Cozinha',
        basicDescription: 'Cozinha',
        guideViewMode: 'pro',
      }).session;
      session = addProOpening(session, 'outlet', 'prow_1').session;
      window.guidanceTest.ctx.store.setState({ session });
      window.guidanceTest.ui.openGuideAtStepId('pro_outlet_1_position_y');
    });
    const dir = testScreenshotDir('artifacts/measurement-guidance');
    const trigger = page.locator('#btn-step-info');
    const panel = page.locator('#info-step-didactic');
    const svg = panel.locator('.measurement-diagram');
    await page.locator('#r1').fill('450');
    await page.locator('#r2').fill('450');
    await page.locator('#r3').fill('450');
    await trigger.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: join(dir, 'coleta-recolhida.png') });
    assert.equal(await svg.count(), 0);
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
    await context.setOffline(true);
    await trigger.focus();
    await trigger.press('Enter');
    assert.equal(await trigger.getAttribute('aria-expanded'), 'true');
    assert.equal(await svg.isVisible(), true);
    assert.match(await svg.getAttribute('aria-label'), /piso acabado.*centro/i);
    assert.equal(await panel.locator('#step-didactic-extra').isVisible(), false);
    assert.equal(await panel.evaluate((el) => window.getComputedStyle(el).animationName), 'none');
    await page.screenshot({ path: join(dir, 'coleta-expandida.png') });
    await page.evaluate(() => document.body.classList.add('sun-mode'));
    await page.screenshot({ path: join(dir, 'coleta-expandida-sol.png') });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      true
    );
    await trigger.press('Enter');
    assert.equal(await svg.count(), 0);
    assert.equal(await page.inputValue('#r1'), '450');
    assert.equal(await page.inputValue('#r2'), '450');
    assert.equal(await page.inputValue('#r3'), '450');
    await trigger.click();
    assert.equal(await svg.isVisible(), true);
    await page.click('#btn-field-confirm');
    await page.waitForFunction(
      () =>
        document.getElementById('guide-step-view').dataset.measureId !== 'pro_outlet_1_position_y'
    );
    assert.equal(await svg.count(), 0);
    assert.equal(await trigger.getAttribute('aria-expanded'), 'false');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    server.close();
  }
});
