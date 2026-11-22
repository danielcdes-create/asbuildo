import assert from 'node:assert/strict';
import { testScreenshotDir } from './helpers/screenshotPath.js';
import { mkdir } from 'node:fs/promises';
import { after, before, describe, it } from 'node:test';
import { chromium } from 'playwright';
import { startRecoveryUiServer } from './helpers/recoveryUi20261006.js';

const ARTIFACTS = testScreenshotDir('artifacts/hierarchy-clarity-2026-10-06');

describe('library hierarchy clarity without changing saved evidence', { timeout: 180000 }, () => {
  let server, browser;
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
    it(`shows work, room and collection purposes at ${width}px`, async () => {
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
        await page.route('**/js/app.js', (route) =>
          route.fulfill({
            contentType: 'application/javascript',
            body: "import {createAppContext} from '/js/app/createAppContext.js'; import {createDomShell} from '/js/app/shell/domShell.js'; const ctx=createAppContext(),ui=createDomShell(ctx); window.hierarchyClarity={ctx,ui};ui.wire();",
          })
        );
        await page.goto(server.origin, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => window.hierarchyClarity);
        const fixture = await page.evaluate(async () => {
          const { createSession, recordTripleMeasure } = await import('/js/domain/session.js');
          const { addSurveyProject, archiveSurveyProject, projectMeasureId } =
            await import('/js/domain/surveyProjects.js');
          const { LIBRARY_KEY, saveSessionToLibrary, setActiveSessionId, sessionStorageKey } =
            await import('/js/domain/sessionLibrary.js');
          const { ctx, ui } = window.hierarchyClarity;
          let suite = {
            ...createSession(),
            id: 'sess_hierarchy_clarity_suite',
            roomName: 'Suíte',
            workId: 'obra_hierarchy_clarity',
            workName: '2304',
          };
          suite = addSurveyProject(suite, { name: 'Parede ou trecho', kind: 'wall' });
          const wallId = suite.activeProjectId;
          suite = recordTripleMeasure(suite, 'wall_1_length', 3000, 3001, 3000).session;
          suite = recordTripleMeasure(
            suite,
            projectMeasureId(wallId, 'width_bottom'),
            1234,
            1235,
            1234
          ).session;
          const customName = 'Nicho da suíte — ' + 'referência '.repeat(10);
          let general = {
            ...createSession(),
            id: 'sess_hierarchy_clarity_general',
            roomName: 'Coleta geral 2304',
            locationKind: 'work',
            workId: suite.workId,
            workName: suite.workName,
          };
          general = addSurveyProject(general, { name: customName, kind: 'niche' });
          const customId = general.activeProjectId;
          general = recordTripleMeasure(
            general,
            projectMeasureId(customId, 'width_bottom'),
            987,
            988,
            987
          ).session;
          general = addSurveyProject(general, { name: 'Parede antiga preservada', kind: 'wall' });
          const archivedId = general.activeProjectId;
          general = archiveSurveyProject(general, archivedId);
          ctx.store.setState({ session: suite });
          if (!ui.persist().ok) throw new Error('Could not persist synthetic suite');
          if (!saveSessionToLibrary(general).ok)
            throw new Error('Could not persist synthetic work');
          setActiveSessionId(suite.id);
          ui.renderIntake();
          ui.setStageVisibility();
          document.getElementById('onboarding-dialog')?.close?.();
          const library = JSON.parse(localStorage.getItem(LIBRARY_KEY));
          library.entries.find((entry) => entry.id === suite.id).surveyProjectCount = 99;
          localStorage.setItem(LIBRARY_KEY, JSON.stringify(library));
          const before = {
            suite: localStorage.getItem(sessionStorageKey(suite.id)),
            general: localStorage.getItem(sessionStorageKey(general.id)),
            identity: JSON.stringify({
              id: suite.id,
              roomName: suite.roomName,
              workId: suite.workId,
              workName: suite.workName,
              activeProjectId: suite.activeProjectId,
              projects: suite.surveyProjects,
              measures: suite.measures,
            }),
          };
          return {
            suiteId: suite.id,
            generalId: general.id,
            wallId,
            customId,
            customName,
            archivedId,
            before,
          };
        });
        await page.click('#btn-open-home');
        await page.waitForSelector('#panel-home:not(.hidden)');
        const work = page.locator(
          '.library-project-group[data-project-id="obra_hierarchy_clarity"]'
        );
        const suite = work.locator(`.library-card[data-id="${fixture.suiteId}"]`);
        const general = work.locator(`.library-card[data-id="${fixture.generalId}"]`);
        assert.equal(await page.locator('#home-heading').innerText(), 'Obras e cômodos');
        assert.equal(await page.locator('#library-meta').innerText(), '2 locais · ativo: Suíte');
        assert.equal(
          await work.locator('.library-project-identity .library-entity-label').innerText(),
          'Obra'
        );
        assert.equal(await work.locator('.library-project-name').innerText(), '2304');
        assert.equal(
          await suite.locator('.library-card-identity .library-entity-label').innerText(),
          'Cômodo'
        );
        assert.equal(await suite.locator('.library-card-title').innerText(), 'Suíte');
        assert.match(await suite.locator('.library-card-meta').innerText(), /2 projetos de coleta/);
        assert.equal(
          await suite.locator('.library-survey-heading').innerText(),
          'Projetos de coleta'
        );
        assert.equal(await suite.locator('.library-survey-kind').count(), 0);
        assert.equal(
          await suite.locator('.library-survey-description').innerText(),
          'Medidas gerais do local'
        );
        assert.deepEqual(
          (await suite.locator('.library-open-survey').allTextContents()).map((name) =>
            name.trim()
          ),
          ['Levantamento completo', 'Parede ou trecho']
        );
        assert.equal(
          await general.locator('.library-card-identity .library-entity-label').innerText(),
          'Coleta geral'
        );
        assert.equal(await general.locator('.library-card-title').innerText(), 'Coleta geral 2304');
        assert.match(
          await general.locator('.library-card-meta').innerText(),
          /1 projeto de coleta/
        );
        assert.equal(
          await general.locator('.library-open-survey[data-project-id="whole"]').count(),
          0,
          'an unused general-survey placeholder is not a created project'
        );
        const custom = general.locator(
          `.library-survey-project:has([data-project-id="${fixture.customId}"])`
        );
        assert.equal(
          (await custom.locator('.library-open-survey').innerText()).trim(),
          fixture.customName.trim()
        );
        assert.equal(
          await custom.locator('.library-survey-kind').innerText(),
          'Nicho para guarda-roupa'
        );
        const archived = general.locator(
          `.library-survey-project:has([data-project-id="${fixture.archivedId}"])`
        );
        assert.match(await archived.getAttribute('class'), /is-archived/);
        assert.equal(await archived.locator('.library-restore-survey').innerText(), 'Restaurar');
        assert.equal(
          await archived.locator('.library-open-survey').innerText(),
          'Parede antiga preservada (arquivado)'
        );

        const renderState = await page.evaluate(async ({ suiteId, generalId }) => {
          const { LIBRARY_KEY, sessionStorageKey } = await import('/js/domain/sessionLibrary.js');
          const session = window.hierarchyClarity.ctx.store.getState().session;
          window.hierarchyClarity.ui.renderLibraryPanel();
          return {
            suite: localStorage.getItem(sessionStorageKey(suiteId)),
            general: localStorage.getItem(sessionStorageKey(generalId)),
            identity: JSON.stringify({
              id: session.id,
              roomName: session.roomName,
              workId: session.workId,
              workName: session.workName,
              activeProjectId: session.activeProjectId,
              projects: session.surveyProjects,
              measures: session.measures,
            }),
            indexedCount: JSON.parse(localStorage.getItem(LIBRARY_KEY)).entries.find(
              (entry) => entry.id === suiteId
            ).surveyProjectCount,
          };
        }, fixture);
        assert.deepEqual(
          {
            suite: renderState.suite,
            general: renderState.general,
            identity: renderState.identity,
          },
          fixture.before
        );
        assert.equal(
          renderState.indexedCount,
          99,
          'presentation must derive its count without rewriting the stale index'
        );
        await assertNoOverflow(page);
        await page.screenshot({
          path: `${ARTIFACTS}/${width === 360 ? 'mobile' : 'desktop'}.png`,
          fullPage: true,
        });
        if (width === 360) {
          await suite.screenshot({ path: `${ARTIFACTS}/mobile-room.png` });
        }

        await page.evaluate(() => {
          const { ctx, ui } = window.hierarchyClarity;
          const session = ctx.store.getState().session;
          ctx.store.setState({
            session: { ...session, settings: { ...session.settings, locale: 'en-US' } },
          });
          ui.renderIntake();
          ui.renderLibraryPanel();
        });
        assert.equal(await page.locator('#home-heading').innerText(), 'Properties and rooms');
        assert.equal(
          await page.locator('#library-meta').innerText(),
          '2 locations · active: Suíte'
        );
        assert.equal(
          await work.locator('.library-project-identity .library-entity-label').innerText(),
          'Property'
        );
        assert.equal(
          await suite.locator('.library-card-identity .library-entity-label').innerText(),
          'Room'
        );
        assert.equal(
          await general.locator('.library-card-identity .library-entity-label').innerText(),
          'General survey'
        );
        assert.equal(await suite.locator('.library-survey-heading').innerText(), 'Survey projects');
        assert.match(await suite.locator('.library-card-meta').innerText(), /2 survey projects/);
        assert.equal(
          await suite.locator('.library-survey-description').innerText(),
          'General measurements of this location'
        );
        assert.deepEqual(
          (await suite.locator('.library-survey-kind').allTextContents()).map((kind) =>
            kind.trim()
          ),
          ['Full survey', 'Wall or section']
        );
        assert.equal(
          await suite
            .locator(`[data-project-id="${fixture.wallId}"].library-open-survey`)
            .innerText(),
          'Parede ou trecho'
        );
        assert.equal(await suite.locator('.library-card-title').innerText(), 'Suíte');
        assert.equal(
          (await custom.locator('.library-open-survey').innerText()).trim(),
          fixture.customName.trim()
        );
        assert.equal(await custom.locator('.library-survey-kind').innerText(), 'Wardrobe niche');
        assert.equal(
          await archived.locator('.library-open-survey').innerText(),
          'Parede antiga preservada (archived)'
        );
        await assertNoOverflow(page);
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    });
  }
});

async function assertNoOverflow(page) {
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
  );
  const clipped = await page
    .locator('#library-list')
    .evaluate((list) =>
      [
        ...list.querySelectorAll(
          'button, .library-card-title, .library-survey-kind, .library-survey-description'
        ),
      ]
        .filter((element) => element.scrollWidth > element.clientWidth + 2)
        .map((element) => element.textContent.trim())
    );
  assert.deepEqual(clipped, []);
}
