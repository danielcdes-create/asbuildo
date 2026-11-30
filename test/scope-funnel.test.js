/**
 * Funil do Escopo: regras puras e a etapa real “1 · Escopo”.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { getResponsibleName, setResponsibleName } from '../js/domain/fieldPrefs.js';
import {
  keepRoomChecklist,
  scopeStrategyPatch,
  showsFinishedFloorThickness,
  strategyOptionsForExtent,
  strategySetForExtent,
} from '../js/domain/scopeFunnel.js';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

function memoryStore() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

describe('scopeFunnel — regras puras', () => {
  it('abrangência troca o conjunto de estratégia e esconde o outro', () => {
    assert.equal(strategySetForExtent('room'), 'focus');
    assert.deepEqual(strategyOptionsForExtent('room'), ['wall', 'perimeter', 'niche']);
    assert.equal(strategySetForExtent('work'), 'grouping');
    assert.deepEqual(strategyOptionsForExtent('work'), ['room_queue', 'continuous_plan']);
    assert.equal(strategySetForExtent(''), 'none');
    assert.deepEqual(strategyOptionsForExtent(null), []);
  });

  it('estratégia mapeia kind e percurso sem milímetro', () => {
    const wall = scopeStrategyPatch('room', 'wall');
    const niche = scopeStrategyPatch('room', 'niche');
    const perimeter = scopeStrategyPatch('room', 'perimeter');
    const queue = scopeStrategyPatch('work', 'room_queue');
    const plan = scopeStrategyPatch('work', 'continuous_plan');
    assert.equal(wall.projectKind, 'wall');
    assert.equal(wall.locationKind, 'room');
    assert.equal(wall.guideViewMode, null);
    assert.equal(niche.projectKind, 'niche');
    assert.equal(perimeter.projectKind, 'room');
    assert.equal(queue.checklist, true);
    assert.equal(queue.guideViewMode, 'pro');
    assert.equal(queue.locationKind, 'work');
    assert.equal(plan.guideViewMode, 'pro');
    assert.equal(plan.checklist, false);
    assert.equal(scopeStrategyPatch('room', 'room_queue'), null);
    assert.equal(scopeStrategyPatch('work', 'wall'), null);
    for (const patch of [wall, niche, perimeter, queue, plan]) {
      assert.equal(Object.hasOwn(patch, 'asBuiltMm'), false);
      assert.equal(Object.hasOwn(patch, 'safeMm'), false);
    }
  });

  it('espessura só depois de contrapiso', () => {
    assert.equal(showsFinishedFloorThickness(''), false);
    assert.equal(showsFinishedFloorThickness('finished'), false);
    assert.equal(showsFinishedFloorThickness('mixed'), false);
    assert.equal(showsFinishedFloorThickness('subfloor'), true);
  });

  it('fila de cômodos conserva os ids e não mescla', () => {
    const kept = keepRoomChecklist(
      [
        { id: 'room-a', title: 'Cozinha' },
        { id: 'room-b', title: 'Suíte' },
      ],
      { id: 'room-c', roomName: 'Fachada' }
    );
    assert.deepEqual(
      kept.rooms.map((room) => room.id),
      ['room-a', 'room-b', 'room-c']
    );
    assert.equal(kept.rooms[2].title, 'Fachada');
    assert.deepEqual(kept.removedIds, []);
    assert.equal(kept.merged, false);
    const again = keepRoomChecklist(kept.rooms, { id: 'room-a', title: 'Cozinha' });
    assert.equal(again.rooms.length, 3);
  });

  it('nome do responsável fica no cache do aparelho', () => {
    const store = memoryStore();
    assert.equal(getResponsibleName(store), '');
    assert.equal(setResponsibleName('  Ada Campo  ', store), true);
    assert.equal(getResponsibleName(store), 'Ada Campo');
    assert.equal(setResponsibleName('', store), true);
    assert.equal(getResponsibleName(store), '');
  });
});

describe('Escopo — funil na etapa real', () => {
  it('duas aberturas no celular: autoria, criação de registros, fila, piso e barra fixa', async () => {
    const browser = await chromium.launch({ headless: true });
    const server = createAsbuildoServer();
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const origin = `http://127.0.0.1:${server.address().port}`;
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.addInitScript(() => {
      localStorage.setItem('asbuildo_onboarding_done_v1', '1');
      localStorage.setItem('asbuildo_responsible_name_v1', 'Ada Campo');
    });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(String(error)));
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await assertFunnelPaint(page);

      await page.click('#btn-start');
      assert.equal(await page.locator('#panel-intake').isVisible(), true);
      assert.match(await page.locator('#intake-error').textContent(), /\S/);

      await page.click('[data-place-tag="Suíte"]');
      assert.equal(await page.inputValue('#room-name'), 'Suíte');
      await page.locator('#room-name').press('Tab');
      await page.click('#btn-start');
      assert.equal(await page.locator('#panel-guide').isVisible(), false);

      await page.waitForFunction(() => {
        const raw = localStorage.getItem('asbuildo_library_v1');
        return Boolean(raw && JSON.parse(raw).entries?.length);
      });
      await page.click('#btn-intake-new-project');
      await page.fill('#new-project-name', '2304');
      await page.click('#btn-new-project-with-room');
      await page.waitForSelector('#new-env-name');
      // Confirmar o cômodo conserva a obra e deixa o nome na barra.
      await page.fill('#new-env-name', 'Suíte da obra');
      await page.click('#btn-new-env-confirm');
      await page.waitForFunction(() =>
        document.getElementById('topbar-project-name')?.textContent?.includes('2304')
      );

      const beforeIds = await libraryIds(page);
      assert.deepEqual((await currentProjects(page)).projects, []);
      await page.click('#scope-extent-work');
      assert.equal(await page.locator('#scope-strategy-focus').isHidden(), true);
      assert.equal(await page.locator('#scope-strategy-grouping').isVisible(), true);
      assert.equal(await page.locator('#scope-place-tags').isHidden(), true);
      const grouping = await page.locator('#scope-strategy-grouping button').allTextContents();
      assert.equal(grouping.length, 2);
      assert.doesNotMatch(grouping.join(' '), /marcenaria/i);
      await page.click('#scope-group-queue');
      assert.equal(await page.locator('#survey-project-create').evaluate((el) => el.open), true);
      assert.equal(await page.inputValue('#survey-project-kind'), 'room');
      assert.deepEqual((await currentProjects(page)).projects, []);
      // Strategy prompts explicit creation; choosing it does not invent a project.
      await page.fill('#survey-project-new-name', 'Levantamento geral 2304');
      await page.click('#survey-project-add');
      assert.equal((await currentProjects(page)).projects.length, 1);
      // Com projeto existente aberto, expandir edição de local para testar abrangência e criar segundo projeto pela hierarquia
      await page.click('#btn-scope-edit-context');
      await page.click('#scope-group-queue');
      await page.waitForSelector('#scope-room-checklist:not([hidden])');
      const afterIds = await libraryIds(page);
      for (const id of beforeIds) assert.ok(afterIds.includes(id), id);
      assert.match(await page.locator('#scope-room-checklist').textContent(), /separado/i);

      await page.click('#scope-extent-room');
      assert.equal(await page.locator('#scope-strategy-focus').isHidden(), true);
      assert.equal(await page.locator('#scope-level-strategy').isHidden(), true);
      assert.equal(await page.locator('#scope-strategy-grouping').isHidden(), true);

      await page.click('#btn-scope-manage-projects');
      await page.waitForSelector('#panel-home:not(.hidden)');
      await page.click('#btn-new-survey-project-here');
      await page.waitForSelector('dialog.app-modal[open]');
      await page.selectOption('dialog.app-modal[open] select[name="kind"]', 'niche');
      await page.fill('dialog.app-modal[open] input[name="name"]', 'Guarda-roupa da suíte');
      await page.click('dialog.app-modal[open] .app-modal-confirm');
      await page.waitForSelector('#panel-intake:not(.hidden)');
      const niche = await currentProjects(page);
      assert.equal(niche.projects.length, 2);
      assert.equal(niche.projects.find((p) => p.id === niche.activeProjectId).kind, 'niche');
      const plus = page.locator(
        '[data-count-target="survey-project-obstacles"][data-count-delta="1"]'
      );
      await plus.click();
      const focused = await page.evaluate(() => document.activeElement?.tagName || '');
      assert.notEqual(focused, 'INPUT');
      assert.equal(await page.inputValue('#survey-project-obstacles'), '1');

      await page.locator('#intake-adjust-later').evaluate((el) => {
        el.open = true;
      });
      await page.locator('#survey-document-panel').evaluate((el) => {
        el.open = true;
      });
      assert.equal(await page.locator('#finished-floor-thickness-field').isHidden(), true);
      await page.selectOption('#work-floor', 'subfloor');
      assert.equal(await page.locator('#finished-floor-thickness').isVisible(), true);

      const floorChip = page.locator('label[for="pending-finish-floor_finish"]');
      const stoneChip = page.locator('label[for="pending-finish-stone"]');
      await floorChip.click();
      await stoneChip.click();
      assert.equal(await page.locator('#pending-finish-floor_finish').isChecked(), true);
      assert.equal(await page.locator('#pending-finish-stone').isChecked(), true);
      assert.equal(await page.locator('#pending-finish-paint').isChecked(), false);

      if (await page.locator('#scope-context-setup').isHidden()) {
        await page.click('#btn-scope-edit-context');
      }
      await page.click('#scope-extent-work');
      const beforePlan = await currentProjects(page);
      await page.click('#scope-group-plan');
      assert.deepEqual(await currentProjects(page), beforePlan);
      assert.equal(await page.locator('#btn-capture-mode-pro').count(), 0);
      assert.equal(await page.locator('#btn-capture-mode-list').count(), 0);
      // Open the existing complete survey via the room project manager, then choose its collection strategy.
      await page.click('#btn-scope-manage-projects');
      await page.locator('.library-open-survey[data-project-id="whole"]').click();
      if (await page.locator('#scope-context-setup').isHidden()) {
        await page.click('#btn-scope-edit-context');
      }
      await page.click('#scope-group-plan');
      assert.equal(
        await page.evaluate(async () => {
          const { loadLibrary, loadSessionById } = await import('/js/domain/sessionLibrary.js');
          const library = loadLibrary();
          const session = library.activeId ? loadSessionById(library.activeId) : null;
          return session?.guideViewMode;
        }),
        'pro'
      );
      assert.equal(await page.locator('#panel-intake').isVisible(), true);
      const stillThere = await libraryIds(page);
      for (const id of beforeIds) assert.ok(stillThere.includes(id), id);

      const cameraClass = await page.getAttribute('#btn-photo-camera', 'class');
      assert.match(cameraClass || '', /scope-camera-btn/);
      assert.doesNotMatch(cameraClass || '', /secondary/);
      assert.match((await page.getAttribute('#btn-photo-gallery', 'class')) || '', /secondary/);
      assert.deepEqual(errors, []);
      await page.close();

      const second = await browser.newContext({ viewport: { width: 390, height: 844 } });
      await second.addInitScript(() => {
        localStorage.setItem('asbuildo_onboarding_done_v1', '1');
        localStorage.setItem('asbuildo_responsible_name_v1', 'Ada Campo');
      });
      const again = await second.newPage();
      const secondErrors = [];
      again.on('pageerror', (error) => secondErrors.push(String(error)));
      await again.goto(origin, { waitUntil: 'domcontentloaded' });
      await assertFunnelPaint(again);
      await again.click('[data-place-tag="Cozinha"]');
      await again.setInputFiles('#photo-input', {
        name: 'room.png',
        mimeType: 'image/png',
        buffer: PNG,
      });
      await again.waitForFunction(() =>
        document.querySelector('#wide-photo-count')?.textContent?.includes('1')
      );
      await again.click('#btn-start');
      await again.waitForSelector('#panel-guide:not(.hidden)');
      assert.equal(await again.locator('#panel-guide').isVisible(), true);
      assert.deepEqual(secondErrors, []);
      await second.close();
    } finally {
      await context.close();
      await browser.close();
      await new Promise((resolve) => server.close(resolve));
    }
  });
});

/**
 * @param {import('playwright').Page} page
 */
async function assertFunnelPaint(page) {
  await page.waitForSelector('#scope-author-name');
  assert.equal((await page.locator('#scope-author-name').textContent())?.trim(), 'Ada Campo');
  assert.equal(await page.locator('#scope-level-author input').count(), 0);
  assert.equal(await page.inputValue('#surveyor'), 'Ada Campo');
  const tops = await page.evaluate(() =>
    ['scope-level-author', 'scope-level-work', 'scope-level-extent'].map(
      (id) => document.getElementById(id).getBoundingClientRect().top
    )
  );
  assert.ok(tops[0] < tops[1] && tops[1] < tops[2]);
  assert.equal(await page.locator('#scope-level-strategy').isHidden(), true);
  assert.equal(await page.locator('#scope-strategy-focus').isHidden(), true);
  assert.equal(await page.locator('#scope-strategy-grouping').isHidden(), true);
  assert.equal(await page.locator('#survey-project-create').evaluate((el) => el.open), true);
  assert.equal(await page.locator('form form').count(), 0);
  assert.equal(await page.getAttribute('#survey-project-add', 'type'), 'button');
  assert.deepEqual((await currentProjects(page)).projects, []);

  const stuck = await page.locator('#btn-start').boundingBox();
  assert.ok(stuck);
  assert.ok(stuck.y > 640, `Continuar y=${stuck.y}`);
  const firstPaint = await page.evaluate(() => {
    const strategy = document.getElementById('scope-level-extent').getBoundingClientRect();
    const bar = document.getElementById('scope-sticky-footer').getBoundingClientRect();
    const panel = document.getElementById('panel-intake');
    const start = document.getElementById('btn-start');
    const startBox = start.getBoundingClientRect();
    const intersects = !(
      strategy.bottom <= bar.top + 0.5 ||
      strategy.top >= bar.bottom - 0.5 ||
      strategy.right <= bar.left ||
      strategy.left >= bar.right
    );
    return {
      intersects,
      scrollY: window.scrollY,
      pad: parseFloat(window.getComputedStyle(panel).paddingBottom),
      position: window.getComputedStyle(start).position,
      startHeight: startBox.height,
      strategyTop: strategy.top,
      strategyBottom: strategy.bottom,
      barTop: bar.top,
      barHeight: bar.height,
    };
  });
  assert.equal(firstPaint.scrollY, 0);
  assert.equal(firstPaint.intersects, false, JSON.stringify(firstPaint));
  assert.ok(firstPaint.pad > 110, JSON.stringify(firstPaint));
  assert.ok(firstPaint.pad >= firstPaint.barHeight, JSON.stringify(firstPaint));
  assert.equal(firstPaint.position, 'fixed');
  assert.ok(firstPaint.startHeight >= 48);
  await page.locator('#room-name').evaluate((el) => el.scrollIntoView());
  const stuckAgain = await page.locator('#btn-start').boundingBox();
  assert.ok(Math.abs(stuck.y - stuckAgain.y) < 2);
  const clearance = await page.evaluate(() => {
    const panel = document.getElementById('panel-intake');
    const bar = document.getElementById('scope-sticky-footer');
    return {
      pad: parseFloat(window.getComputedStyle(panel).paddingBottom),
      bar: bar.getBoundingClientRect().height,
    };
  });
  assert.ok(clearance.pad + 1 >= clearance.bar);

  const startBg = await page
    .locator('#btn-start')
    .evaluate((el) => window.getComputedStyle(el).backgroundColor);
  const ghostBg = await page
    .locator('#btn-scope-adjust')
    .evaluate((el) => window.getComputedStyle(el).backgroundColor);
  assert.match((await page.getAttribute('#btn-scope-adjust', 'class')) || '', /btn-ghost/);
  assert.notEqual(startBg, ghostBg);
}

/**
 * @param {import('playwright').Page} page
 */
function libraryIds(page) {
  return page.evaluate(() => {
    const raw = localStorage.getItem('asbuildo_library_v1');
    if (!raw) return [];
    const data = JSON.parse(raw);
    return (data.entries || []).map((entry) => entry.id);
  });
}

/** Read the actual active body, rather than treating available types as projects. */
function currentProjects(page) {
  return page.evaluate(async () => {
    const { loadLibrary, loadSessionById } = await import('/js/domain/sessionLibrary.js');
    const { listSurveyProjects } = await import('/js/domain/surveyProjects.js');
    const library = loadLibrary();
    const session = library.activeId ? loadSessionById(library.activeId) : null;
    return {
      activeProjectId: session?.activeProjectId || 'whole',
      projects: listSurveyProjects(session || {}).map((p) => ({
        id: p.id,
        name: p.name,
        kind: p.kind,
        status: p.status,
      })),
    };
  });
}
