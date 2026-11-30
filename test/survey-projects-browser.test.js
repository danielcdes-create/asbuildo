import { after, before, test } from 'node:test';
import { testScreenshotPath } from './helpers/screenshotPath.js';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

let sharedServer = null;
let sharedBrowser = null;
let sharedOrigin = '';

before(async () => {
  sharedServer = createAsbuildoServer();
  await new Promise((resolve) => sharedServer.listen(0, '127.0.0.1', resolve));
  sharedOrigin = `http://127.0.0.1:${sharedServer.address().port}`;
  sharedBrowser = await chromium.launch({ headless: true });
});

after(async () => {
  if (sharedBrowser) await sharedBrowser.close();
  if (sharedServer?.listening) await new Promise((resolve) => sharedServer.close(resolve));
});

test('mobile hierarchy: create, collect, switch, reopen, archive and restore a project', async () => {
  const context = await sharedBrowser.newContext({
    serviceWorkers: 'block',
    viewport: { width: 360, height: 800 },
  });
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/js/app.js', (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: "import {createAppContext} from '/js/app/createAppContext.js'; import {createDomShell} from '/js/app/shell/domShell.js'; const ctx=createAppContext(),ui=createDomShell(ctx); window.projectTest={ctx,ui};ui.wire();",
      })
    );
    await page.goto(sharedOrigin);
    await page.waitForFunction(() => window.projectTest);
    await page.evaluate(async () => {
      const { ctx, ui } = window.projectTest;
      const { createSession } = await import('/js/domain/session.js');
      const s = createSession();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 40;
      const dataUrl = canvas.toDataURL();
      ctx.store.setState({
        session: {
          ...s,
          roomName: 'Suíte',
          widePhotos: [{ id: 'photo1', dataUrl, fileName: 'campo.png', addedAt: s.createdAt }],
        },
      });
      ui.persist();
      ui.renderIntake();
      ui.setStageVisibility();
      document.getElementById('onboarding-dialog')?.close?.();
    });
    await page.click('#scope-extent-work');
    assert.match(await page.locator('label[for="room-name"]').textContent(), /desta coleta/);
    await page.click('#scope-extent-room');
    assert.equal(await page.locator('#survey-project-objective').count(), 0);
    assert.equal(await page.locator('#survey-project-select').isVisible(), false);
    await page.selectOption('#survey-project-kind', 'curtain');
    await page.click('#survey-project-add');
    assert.equal(await page.locator('#survey-project-name').inputValue(), 'Cortina de tecido');
    await page.fill('#survey-project-name', 'Cortina da suíte');
    await page.selectOption('#survey-project-ceiling', 'recess');
    await page.selectOption('#survey-project-mounting', 'ceiling');
    await page
      .locator('[data-count-target="survey-project-obstacles"][data-count-delta="1"]')
      .click();
    await page
      .locator('[data-count-target="survey-project-obstacles"][data-count-delta="1"]')
      .click();
    const id = await page.locator('#survey-project-select').inputValue();
    assert.notEqual(id, 'whole');
    assert.equal(await page.locator('#whole-room-scope').isVisible(), false);
    assert.equal(await page.locator('#btn-capture-mode-pro').isVisible(), false);
    assert.equal(
      await page.locator('#topbar-survey-project-name').textContent(),
      'Cortina da suíte'
    );
    await page.evaluate(async () => {
      const { ctx, ui } = window.projectTest;
      const { stepsForSession } = await import('/js/app/sessionHelpers.js');
      const s = ctx.store.getState().session;
      const steps = stepsForSession(s);
      window.firstTargetStep = steps[0].id;
      ui.openGuideAtStepId(steps[0].id);
    });
    await page.locator('#r1').fill('3000');
    await page.locator('#r2').fill('3001');
    await page.locator('#r3').fill('3000');
    // Real form collection, including the app's autosave/step boundary.
    await page.click('#btn-field-confirm');
    await page.waitForFunction(
      () =>
        window.projectTest.ctx.store.getState().session.measures?.[window.firstTargetStep]
          ?.asBuiltMm != null
    );
    await page.click('#badge-intake');
    await page.click('#btn-scope-manage-projects');
    await page.waitForSelector('#panel-home:not(.hidden)');
    await page.click('#btn-new-survey-project-here');
    await page.waitForSelector('dialog.app-modal[open]');
    await page.selectOption('dialog.app-modal[open] select[name="kind"]', 'room');
    await page.click('dialog.app-modal[open] .app-modal-confirm');
    await page.waitForSelector('#panel-intake:not(.hidden)');
    await page.click('#btn-scope-manage-projects');
    await page.locator(`.library-open-survey[data-project-id="${id}"]`).click();
    assert.equal(await page.locator('#survey-project-ceiling').inputValue(), 'recess');
    await page.reload();
    await page.waitForFunction(() => window.projectTest);
    await page.evaluate(() => {
      window.projectTest.ui.renderIntake();
      window.projectTest.ui.setStageVisibility();
    });
    assert.equal(await page.locator('#survey-project-select').inputValue(), id);
    assert.equal(await page.locator('#survey-project-obstacles').inputValue(), '2');
    const saved = await page.evaluate(() => window.projectTest.ctx.store.getState().session);
    assert.ok(
      Object.values(saved.measures).some(
        (m) => m.asBuiltMm != null && Math.abs(Number(m.asBuiltMm) - 3000) < 1
      )
    );
    await page.click('#survey-project-archive');
    assert.equal(await page.locator('#survey-project-select').inputValue(), 'whole');
    await page.click('#btn-scope-manage-projects');
    await page.selectOption('#library-status-filter', 'archived');
    await page.locator(`.library-open-survey[data-project-id="${id}"]`).click();
    assert.equal(await page.locator('#survey-project-select').inputValue(), id);
    await page.locator('#survey-project-panel').scrollIntoViewIfNeeded();
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
    );
    const clipped = await page
      .locator('#survey-project-panel')
      .evaluate((el) =>
        [...el.querySelectorAll('p, label, button, summary')]
          .filter((e) => !e.classList.contains('info-tip-btn') && e.scrollWidth > e.clientWidth + 2)
          .map((e) => e.textContent)
      );
    assert.deepEqual(clipped, []);
    await page.screenshot({
      path: testScreenshotPath('artifacts/hierarquia-projeto-celular.png'),
      fullPage: true,
    });
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('Novo cômodo already asks for the survey purpose on the first project', async () => {
  const context = await sharedBrowser.newContext({
    serviceWorkers: 'block',
    viewport: { width: 360, height: 800 },
  });
  try {
    const page = await context.newPage();
    await page.route('**/js/app.js', (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: "import {createAppContext} from '/js/app/createAppContext.js'; import {createDomShell} from '/js/app/shell/domShell.js'; const ctx=createAppContext(),ui=createDomShell(ctx); window.projectTest={ctx,ui};ui.wire();",
      })
    );
    await page.goto(sharedOrigin);
    await page.waitForFunction(() => window.projectTest);
    await page.evaluate(() => document.getElementById('onboarding-dialog')?.close?.());
    await page.click('#btn-open-home');
    await page.waitForSelector('#panel-home:not(.hidden)');
    await page.click('#btn-new-environment');
    await page.waitForSelector('#new-env-dialog:not(.hidden)');
    await page.fill('#new-env-name', 'Suíte');
    await page.selectOption('#new-env-kind', 'niche');
    assert.equal(await page.locator('#new-env-mode-fieldset').count(), 0);
    assert.equal(await page.locator('#new-env-mode-pro').count(), 0);
    assert.equal(await page.locator('#new-env-kind').isVisible(), true);
    await page.click('#btn-new-env-confirm');
    await page.waitForSelector('#panel-intake:not(.hidden)');
    assert.match(await page.locator('#survey-project-kind-readonly').innerText(), /guarda-roupa/i);
    assert.match(await page.locator('#topbar-survey-project-name').innerText(), /guarda-roupa/i);
  } finally {
    await context.close();
  }
});

test('home administers several projects without removing the room or the work', async () => {
  const context = await sharedBrowser.newContext({
    serviceWorkers: 'block',
    viewport: { width: 390, height: 844 },
  });
  try {
    const page = await context.newPage();
    await page.route('**/js/app.js', (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: "import {createAppContext} from '/js/app/createAppContext.js'; import {createDomShell} from '/js/app/shell/domShell.js'; const ctx=createAppContext(),ui=createDomShell(ctx); window.projectTest={ctx,ui};ui.wire();",
      })
    );
    await page.goto(sharedOrigin);
    await page.waitForFunction(() => window.projectTest);
    await page.evaluate(async () => {
      const { ctx, ui } = window.projectTest;
      const { createSession } = await import('/js/domain/session.js');
      const { addSurveyProject } = await import('/js/domain/surveyProjects.js');
      const { saveSessionToLibrary, setLibraryEntryProject } =
        await import('/js/domain/sessionLibrary.js');
      let suite = {
        ...createSession(),
        roomName: 'Suíte',
        workId: 'proj_casa',
        workName: 'Casa Silva',
      };
      suite = addSurveyProject(suite, { name: 'Nicho esquerdo', kind: 'niche' });
      suite = addSurveyProject(suite, { name: 'Nicho direito', kind: 'niche' });
      const kitchen = {
        ...createSession(),
        roomName: 'Cozinha',
        workId: 'proj_casa',
        workName: 'Casa Silva',
      };
      ctx.store.setState({ session: suite });
      ui.persist();
      saveSessionToLibrary(kitchen);
      setLibraryEntryProject(suite.id, 'proj_casa', 'Casa Silva');
      setLibraryEntryProject(kitchen.id, 'proj_casa', 'Casa Silva');
      ui.renderIntake();
      document.getElementById('onboarding-dialog')?.close?.();
    });
    await page.click('#btn-open-home');
    await page.waitForSelector('#panel-home:not(.hidden)');
    const work = page.locator('.library-project-group', { hasText: 'Casa Silva' });
    await work.waitFor();
    await work.locator('.library-card-nav.library-open-work').click();
    const suite = page.locator('.library-card', { hasText: 'Suíte' });
    const kitchen = page.locator('.library-card', { hasText: 'Cozinha' });
    assert.equal(await suite.count(), 1);
    assert.equal(await kitchen.count(), 1);
    await suite.locator('.library-card-nav').click();
    assert.equal(
      await page.locator('.library-survey-project', { hasText: 'Nicho esquerdo' }).count(),
      1
    );
    assert.equal(
      await page.locator('.library-survey-project', { hasText: 'Nicho direito' }).count(),
      1
    );
    const leftProj = page.locator('.library-survey-project', { hasText: 'Nicho esquerdo' });
    await leftProj.locator('.library-card-menu-btn').click();
    await leftProj.locator('.library-archive-survey').click();
    await page.locator('dialog.app-modal[open] [data-modal-action="confirm"]').click();
    await page.selectOption('#library-status-filter', 'archived');
    await leftProj.locator('.library-card-menu-btn').click();
    assert.equal(await leftProj.locator('.library-restore-survey').count(), 1);
    await page.keyboard.press('Escape');
    await page
      .locator('.library-survey-project', { hasText: 'Nicho direito' })
      .locator('.library-open-survey')
      .click();
    await page.waitForSelector('#panel-intake:not(.hidden)');
    assert.match(await page.locator('#survey-project-name').inputValue(), /Nicho direito/);
    await page.click('#btn-scope-manage-projects');
    await page.waitForSelector('#panel-home:not(.hidden)');
    await page.click('#btn-new-survey-project-here');
    await page.waitForSelector('dialog.app-modal[open]');
    assert.equal(await page.locator('dialog.app-modal[open] input[name="name"]').isVisible(), true);
    await page.keyboard.press('Escape');
  } finally {
    await context.close();
  }
});
