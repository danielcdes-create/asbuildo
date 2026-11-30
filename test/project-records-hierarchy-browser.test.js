import assert from 'node:assert/strict';
import { testScreenshotDir } from './helpers/screenshotPath.js';
import { mkdir } from 'node:fs/promises';
import { after, before, describe, it } from 'node:test';
import { chromium } from 'playwright';
import { startRecoveryUiServer } from './helpers/recoveryUi20261006.js';

const ARTIFACTS = testScreenshotDir('artifacts/project-records-2026-10-06');
const PHOTO = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

describe('real project records in the work-room hierarchy', { timeout: 180000 }, () => {
  let browser, server;
  before(async () => {
    server = await startRecoveryUiServer();
    browser = await chromium.launch({ headless: true });
    await mkdir(ARTIFACTS, { recursive: true });
  });
  after(async () => {
    try {
      await browser?.close();
    } finally {
      await server?.close();
    }
  });
  for (const width of [360, 1440]) {
    it(`creates records explicitly and keeps lifecycle/identity at ${width}px`, async () => {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        serviceWorkers: 'block',
      });
      try {
        await context.route('**/*', (route) => {
          if (
            route
              .request()
              .url()
              .startsWith(server.origin + '/')
          )
            return route.continue();
          return route.abort();
        });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.addInitScript(() => localStorage.setItem('asbuildo_onboarding_done_v1', '1'));
        await page.route('**/js/app.js', (route) =>
          route.fulfill({
            contentType: 'application/javascript',
            body: "import {createAppContext} from '/js/app/createAppContext.js'; import {createDomShell} from '/js/app/shell/domShell.js'; const ctx=createAppContext(),ui=createDomShell(ctx); window.projectRecords={ctx,ui};ui.wire();",
          })
        );
        await page.goto(server.origin, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => window.projectRecords);
        await page.click('#btn-open-home');
        await page.click('#btn-new-project');
        await page.fill('#new-project-name', '2304');
        await page.click('#btn-new-project-with-room');
        await page.waitForSelector('#new-env-dialog:not(.hidden)');
        assert.equal(await page.locator('#new-env-kind').inputValue(), '');
        await page.fill('#new-env-name', 'Suíte');
        await page.click('#btn-new-env-confirm');
        await page.waitForSelector('#panel-intake:not(.hidden)');
        const roomId = await page.evaluate(
          () => window.projectRecords.ctx.store.getState().session.id
        );
        assert.deepEqual((await recordState(page)).projects, []);
        assert.equal(await page.locator('.survey-project-roster-row').count(), 0);
        assert.equal(await page.locator('#survey-project-objective').count(), 0);
        await page.click('#btn-open-home');
        await page.locator('.library-card-nav.library-open-work', { hasText: '2304' }).click();
        const card = page.locator(`.library-card[data-id="${roomId}"]`);
        assert.match(await card.locator('.library-card-meta').innerText(), /0 projetos de coleta/);
        assert.equal(await card.locator('.library-open-survey').count(), 0);
        await page.click('#btn-home-back');
        await page.click('#btn-home-back');
        await page.waitForSelector('#panel-intake:not(.hidden)');

        // A general room photo does not silently create the full-survey project.
        await page.setInputFiles('#photo-input', {
          name: 'suite-synthetic.png',
          mimeType: 'image/png',
          buffer: PHOTO,
        });
        await page.waitForFunction(
          () => window.projectRecords.ctx.store.getState().session.widePhotos.length > 0
        );
        assert.deepEqual((await recordState(page)).projects, []);
        const beforeChoice = await recordState(page);
        await page.selectOption('#survey-project-kind', 'wall');
        await page.selectOption('#survey-project-kind', 'curtain');
        await page.selectOption('#survey-project-kind', 'wall');
        assert.deepEqual(
          await recordState(page),
          beforeChoice,
          'choosing a type prepares creation without changing records'
        );
        await page.fill('#survey-project-new-name', 'Parede da cabeceira');
        await page.click('#survey-project-add');
        const first = await recordState(page);
        const firstId = first.activeProjectId;
        assert.equal(first.projects.length, 1);
        assert.equal(first.projects[0].id, firstId);
        assert.equal(first.projects[0].status, 'started');
        assert.equal(first.projects[0].kind, 'wall');
        assert.match(
          await page.locator('.survey-project-editor-bar .survey-project-status').innerText(),
          /Iniciado/
        );
        assert.equal(
          await page.locator('#survey-project-kind-readonly').innerText(),
          'Parede ou trecho'
        );

        await page.click('#btn-scope-manage-projects');
        await page.waitForSelector('#panel-home:not(.hidden)');
        await page.click('#btn-new-survey-project-here');
        await page.waitForSelector('dialog.app-modal[open]');
        const beforeSecondChoice = await recordState(page);
        await page.selectOption('dialog.app-modal[open] select[name="kind"]', 'wall');
        assert.deepEqual(await recordState(page), beforeSecondChoice);
        await page.fill('dialog.app-modal[open] input[name="name"]', 'Parede da janela');
        await page.click('dialog.app-modal[open] .app-modal-confirm');
        await page.waitForSelector('#panel-intake:not(.hidden)');
        const second = await recordState(page);
        const secondId = second.activeProjectId;
        assert.notEqual(firstId, secondId);
        assert.equal(second.projects.length, 2);
        assert.equal(
          second.projects.find((project) => project.id === firstId).name,
          'Parede da cabeceira'
        );
        assert.equal(second.projects.find((project) => project.id === secondId).status, 'started');
        await page.click('#btn-scope-manage-projects');
        await page.locator(`.library-open-survey[data-project-id="${firstId}"]`).click();
        const firstMeasureId = await page.evaluate(async () => {
          const { projectSteps } = await import('/js/domain/surveyProjects.js');
          const { ctx, ui } = window.projectRecords;
          const step = projectSteps(ctx.store.getState().session)[0];
          ui.openGuideAtStepId(step.id);
          return step.id;
        });
        await page.fill('#r1', '2500');
        await page.fill('#r2', '2501');
        await page.fill('#r3', '2500');
        await page.click('#btn-field-confirm');
        await page.waitForFunction(
          (id) =>
            window.projectRecords.ctx.store.getState().session.measures[id]?.asBuiltMm != null,
          firstMeasureId
        );
        await page.click('#badge-intake');
        const measured = await recordState(page);
        assert.equal(
          measured.projects.find((project) => project.id === firstId).status,
          'in_progress'
        );
        assert.equal(
          measured.projects.find((project) => project.id === secondId).status,
          'started'
        );
        assert.equal(
          measured.projects.some((project) => project.id === 'whole'),
          false
        );
        const evidence = measured.measures[firstMeasureId];

        await page.click('#btn-open-home-context');
        assert.match(await page.locator('#library-meta').innerText(), /2 projetos de coleta/);
        const firstRow = page.locator(`.library-survey-project[data-project-id="${firstId}"]`);
        const secondRow = page.locator(`.library-survey-project[data-project-id="${secondId}"]`);
        assert.match(await firstRow.locator('.library-survey-status').innerText(), /Em andamento/);
        await firstRow.locator('.library-card-menu-btn').click();
        await firstRow.locator('.library-complete-survey').click();
        assert.match(await firstRow.locator('.library-survey-status').innerText(), /Concluído/);
        assert.match(await secondRow.locator('.library-survey-status').innerText(), /Iniciado/);
        await firstRow.locator('.library-card-menu-btn').click();
        await firstRow.locator('.library-reopen-survey').click();
        assert.match(await firstRow.locator('.library-survey-status').innerText(), /Em andamento/);
        await firstRow.locator('.library-card-menu-btn').click();
        await firstRow.locator('.library-complete-survey').click();
        await secondRow.locator('.library-open-survey').click();
        assert.equal((await recordState(page)).activeProjectId, secondId);
        await page.locator(`.survey-project-complete[data-project-id="${secondId}"]`).click();
        assert.equal(
          (await recordState(page)).projects.find((project) => project.id === secondId).status,
          'completed'
        );
        await page.evaluate(() => {
          window.projectRecords.notesNode = document.getElementById('survey-project-notes');
        });
        await page.fill('#survey-project-notes', 'Limite entre janela e pilar.');
        assert.equal(
          await page.evaluate(() => {
            const node = document.getElementById('survey-project-notes');
            return node === window.projectRecords.notesNode && document.activeElement === node;
          }),
          true,
          'editing notes keeps the same focused textarea while updating lifecycle'
        );
        assert.equal(
          await page.locator('#survey-project-notes').inputValue(),
          'Limite entre janela e pilar.'
        );
        assert.match(
          await page.locator('.survey-project-editor-bar .survey-project-status').innerText(),
          /Em andamento/
        );
        assert.equal(
          await page.locator(`.survey-project-complete[data-project-id="${secondId}"]`).innerText(),
          'Concluir'
        );
        assert.equal(
          await page.locator(`.survey-project-reopen[data-project-id="${secondId}"]`).count(),
          0
        );
        await page.locator(`.survey-project-complete[data-project-id="${secondId}"]`).click();
        assert.equal(
          (await recordState(page)).projects.find((project) => project.id === secondId).status,
          'completed',
          'the existing lifecycle button uses the current status when clicked'
        );
        await page.locator(`.survey-project-reopen[data-project-id="${secondId}"]`).click();
        assert.equal(
          (await recordState(page)).projects.find((project) => project.id === secondId).status,
          'in_progress'
        );

        // Exercise both lifecycle surfaces against a real persistence failure.
        const beforeFailure = await recordState(page, true);
        await failPersistence(page, true);
        await page.locator(`.survey-project-complete[data-project-id="${secondId}"]`).click();
        assert.deepEqual(await recordState(page, true), beforeFailure);
        assert.match(
          await page.locator('#survey-project-message').innerText(),
          /Não foi possível salvar/
        );
        await failPersistence(page, false);
        await page.click('#btn-open-home-context');
        const beforeHomeFailure = await recordState(page, true);
        await failPersistence(page, true);
        await secondRow.locator('.library-card-menu-btn').click();
        await secondRow.locator('.library-complete-survey').click();
        assert.deepEqual(await recordState(page, true), beforeHomeFailure);
        assert.match(await secondRow.locator('.library-survey-status').innerText(), /Em andamento/);
        await failPersistence(page, false);

        // Failed navigation cannot activate a different project in the same room.
        const beforeOpeningFailure = await recordState(page, true);
        await failPersistence(page, true);
        await firstRow.locator('.library-open-survey').click();
        assert.deepEqual(await recordState(page, true), beforeOpeningFailure);
        assert.equal(await page.locator('#panel-home').isVisible(), true);

        // Failed save of the current room prevents creation and keeps the dialog retryable.
        await page.click('#btn-home-back');
        await page.click('#btn-new-environment');
        await page.fill('#new-env-name', 'Não deve ser criado');
        assert.equal(await page.locator('#new-env-kind').inputValue(), '');
        const beforeCreationFailure = await savedLocations(page);
        await page.click('#btn-new-env-confirm');
        assert.deepEqual(await recordState(page, true), beforeOpeningFailure);
        assert.deepEqual(await savedLocations(page), beforeCreationFailure);
        assert.equal(await page.locator('#panel-home').isVisible(), true);
        assert.equal(await page.locator('#new-env-dialog').isVisible(), true);
        await failPersistence(page, false);
        await page.locator('#new-env-dialog button[data-new-env-cancel]').first().click();

        await page.reload();
        await page.waitForFunction(() => window.projectRecords);
        await page.evaluate(() => {
          window.projectRecords.ui.renderIntake();
          window.projectRecords.ui.setStageVisibility();
        });
        const reopened = await recordState(page);
        assert.equal(reopened.id, roomId);
        assert.equal(reopened.activeProjectId, secondId);
        assert.equal(
          reopened.projects.find((project) => project.id === firstId).status,
          'completed'
        );
        assert.equal(
          reopened.projects.find((project) => project.id === secondId).status,
          'in_progress'
        );
        assert.deepEqual(reopened.measures[firstMeasureId], evidence);
        assert.equal(await page.locator('#survey-project-objective').count(), 0);
        await page.click('#btn-open-home-context');
        await firstRow.locator('.library-open-survey').click();
        assert.equal((await recordState(page)).activeProjectId, firstId);
        assert.equal((await recordState(page)).projects.length, 2);
        await page.click('#btn-open-home-context');
        const beforeArchive = await recordState(page);
        const completedProject = beforeArchive.projects.find((project) => project.id === firstId);
        await firstRow.locator('.library-card-menu-btn').click();
        await firstRow.locator('.library-archive-survey').click();
        await page.locator('dialog.app-modal[open] [data-modal-action="confirm"]').click();
        const archived = await recordState(page);
        assert.equal(archived.projects.find((project) => project.id === firstId).archived, true);
        assert.equal(
          archived.projects.find((project) => project.id === firstId).status,
          'completed'
        );
        assert.equal(
          archived.projects.find((project) => project.id === firstId).completionSignature,
          completedProject.completionSignature
        );
        assert.deepEqual(archived.measures, beforeArchive.measures);
        assert.deepEqual(
          archived.projects.find((project) => project.id === secondId),
          beforeArchive.projects.find((project) => project.id === secondId)
        );
        assert.equal(
          archived.projects.some((project) => project.id === 'whole'),
          false
        );
        assert.match(await page.locator('#library-meta').innerText(), /1 projeto de coleta/);
        await page.selectOption('#library-status-filter', 'archived');
        assert.equal(
          await firstRow.locator('.library-complete-survey, .library-reopen-survey').count(),
          0
        );
        await firstRow.locator('.library-card-menu-btn').click();
        await firstRow.locator('.library-restore-survey').click();
        await page.selectOption('#library-status-filter', 'all');
        const restored = await recordState(page);
        assert.equal(restored.projects.find((project) => project.id === firstId).archived, false);
        assert.equal(
          restored.projects.find((project) => project.id === firstId).status,
          'completed'
        );
        assert.equal(
          restored.projects.find((project) => project.id === firstId).completionSignature,
          completedProject.completionSignature
        );
        assert.deepEqual(restored.measures, beforeArchive.measures);
        assert.match(await page.locator('#library-meta').innerText(), /2 projetos de coleta/);
        await firstRow.locator('.library-open-survey').click();
        assert.equal((await recordState(page)).activeProjectId, firstId);
        await page.click('#btn-open-home-context');
        await assertNoOverflow(page);
        await assertLifecycleButtons(page);
        await page.locator('#library-list').screenshot({
          path: `${ARTIFACTS}/${width === 360 ? 'mobile' : 'desktop'}.png`,
        });

        const beforeLanguage = await recordState(page);
        await page.evaluate(() => {
          const { ctx, ui } = window.projectRecords;
          const session = ctx.store.getState().session;
          ctx.store.setState({
            session: { ...session, settings: { ...session.settings, locale: 'en-US' } },
          });
          ui.renderIntake();
          ui.renderLibraryPanel();
        });
        assert.deepEqual(await recordState(page), beforeLanguage);
        assert.match(await firstRow.locator('.library-survey-status').innerText(), /Completed/);
        assert.match(await secondRow.locator('.library-survey-status').innerText(), /In progress/);
        assert.match(await page.locator('#library-meta').innerText(), /2 survey projects/);
        assert.equal(
          (await firstRow.locator('.library-survey-title').innerText()).trim(),
          'Parede da cabeceira'
        );
        assert.equal(
          (await secondRow.locator('.library-survey-title').innerText()).trim(),
          'Parede da janela'
        );
        await assertNoOverflow(page);
        await assertLifecycleButtons(page);

        // Open projects across real room identities after saving the requested selection.
        await page.click('#btn-home-back');
        await page.click('#btn-new-environment');
        await page.fill('#new-env-name', 'Sala');
        await page.selectOption('#new-env-kind', 'wall');
        await page.fill('#new-env-project-name', 'Parede da sala');
        await page.click('#btn-new-env-confirm');
        await page.waitForSelector('#new-env-dialog', { state: 'hidden' });
        const otherRoom = await recordState(page);
        assert.notEqual(otherRoom.id, roomId);
        assert.equal(otherRoom.projects.length, 1);
        const otherProjectId = otherRoom.activeProjectId;
        assert.equal(otherRoom.projects[0].id, otherProjectId);
        assert.equal(otherRoom.projects[0].name, 'Parede da sala');
        assert.equal(await captureMode(page), 'pro');
        await page.click('#btn-open-home');
        await page.locator('.library-card-nav.library-open-work', { hasText: '2304' }).click();
        await page.locator(`.library-card[data-id="${roomId}"] .library-card-nav`).click();
        await secondRow.locator('.library-open-survey').click();
        const firstRoomOpened = await recordState(page);
        assert.equal(firstRoomOpened.id, roomId);
        assert.equal(firstRoomOpened.activeProjectId, secondId);
        assert.deepEqual(firstRoomOpened.measures[firstMeasureId], evidence);
        assert.equal(firstRoomOpened.projects.length, 2);
        assert.equal(await captureMode(page), 'pro');
        await page.click('#btn-open-home');
        await page.locator('.library-card-nav.library-open-work', { hasText: '2304' }).click();
        await page.locator(`.library-card[data-id="${otherRoom.id}"] .library-card-nav`).click();
        await page.locator(`.library-open-survey[data-project-id="${otherProjectId}"]`).click();
        const otherOpened = await recordState(page);
        assert.equal(otherOpened.id, otherRoom.id);
        assert.equal(otherOpened.activeProjectId, otherProjectId);
        assert.equal(otherOpened.projects.length, 1);
        assert.equal(await captureMode(page), 'pro');
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    });
  }
});

async function recordState(page, includeSaved = false) {
  return page.evaluate(async (saved) => {
    const { listSurveyProjects } = await import('/js/domain/surveyProjects.js');
    const { sessionStorageKey } = await import('/js/domain/sessionLibrary.js');
    const session = window.projectRecords.ctx.store.getState().session;
    return {
      id: session.id,
      activeProjectId: session.activeProjectId,
      projects: listSurveyProjects(session, { includeArchived: true }),
      measures: session.measures,
      ...(saved ? { saved: localStorage.getItem(sessionStorageKey(session.id)) } : {}),
    };
  }, includeSaved);
}

async function failPersistence(page, enabled) {
  await page.evaluate((fail) => {
    const { ctx } = window.projectRecords;
    if (fail) {
      window.projectRecords.originalSave = ctx.storage.saveSessionToLibrary;
      ctx.storage.saveSessionToLibrary = () => ({
        ok: false,
        error: 'Falha sintética de persistência.',
      });
    } else {
      ctx.storage.saveSessionToLibrary = window.projectRecords.originalSave;
    }
  }, enabled);
}

async function savedLocations(page) {
  return page.evaluate(async () => {
    const { SESSION_PREFIX, LIBRARY_KEY } = await import('/js/domain/sessionLibrary.js');
    return {
      currentId: window.projectRecords.ctx.store.getState().session.id,
      library: localStorage.getItem(LIBRARY_KEY),
      sessions: Object.keys(localStorage)
        .filter((key) => key.startsWith(SESSION_PREFIX))
        .sort()
        .map((key) => [key, localStorage.getItem(key)]),
    };
  });
}

async function captureMode(page) {
  return page.evaluate(() => window.projectRecords.ctx.store.getState().session.guideViewMode);
}

async function assertNoOverflow(page) {
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
  );
  const clipped = await page
    .locator('#library-list')
    .evaluate((list) =>
      [...list.querySelectorAll('button, .library-survey-status, .library-survey-kind')]
        .filter((element) => element.scrollWidth > element.clientWidth + 2)
        .map((element) => element.textContent.trim())
    );
  assert.deepEqual(clipped, []);
}

async function assertLifecycleButtons(page) {
  const failures = await page.locator('.library-survey-project').evaluateAll((rows) => {
    const invalid = [];
    for (const row of rows) {
      const buttons = [...row.querySelectorAll('button')].filter(
        (button) => button.getBoundingClientRect().height > 0
      );
      for (let index = 0; index < buttons.length; index++) {
        const button = buttons[index];
        const box = button.getBoundingClientRect();
        if (box.height < 40) invalid.push(`small: ${button.textContent.trim()}`);
        for (const other of buttons.slice(index + 1)) {
          const next = other.getBoundingClientRect();
          if (
            Math.min(box.right, next.right) - Math.max(box.left, next.left) > 1 &&
            Math.min(box.bottom, next.bottom) - Math.max(box.top, next.top) > 1
          )
            invalid.push(`overlap: ${button.textContent.trim()}/${other.textContent.trim()}`);
        }
      }
    }
    return invalid;
  });
  assert.deepEqual(failures, []);
}
