import { test } from 'node:test';
import { testScreenshotPath } from './helpers/screenshotPath.js';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

test('Professional single wall: collect, switch siblings, reload and review on mobile', async () => {
  const server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({
      serviceWorkers: 'block',
      viewport: { width: 390, height: 844 },
    });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/js/app.js', (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: "import {createAppContext} from '/js/app/createAppContext.js'; import {createDomShell} from '/js/app/shell/domShell.js'; const ctx=createAppContext(),ui=createDomShell(ctx); window.wallTest={ctx,ui};ui.wire();",
      })
    );
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.waitForFunction(() => window.wallTest);
    const initial = await page.evaluate(async () => {
      const { createSession, recordTripleMeasure, setGuideViewMode } =
        await import('/js/domain/session.js');
      const { addSurveyProject, beginSurveyProject } = await import('/js/domain/surveyProjects.js');
      const { addProWall } = await import('/js/domain/proSequence.js');
      let session = beginSurveyProject(createSession(), 'room');
      session = setGuideViewMode(session, 'pro');
      const roomWall = addProWall(session);
      session = recordTripleMeasure(
        roomWall.session,
        roomWall.item.lengthMeasureId,
        9000,
        9000,
        9000
      ).session;
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 40;
      session = {
        ...session,
        roomName: 'Suíte',
        widePhotos: [
          {
            id: 'field',
            dataUrl: canvas.toDataURL(),
            fileName: 'field.png',
            addedAt: session.createdAt,
          },
        ],
      };
      session = addSurveyProject(session, { kind: 'wall', name: 'Parede da cama' });
      const { ctx, ui } = window.wallTest;
      ctx.store.setState({ session, guideListSubview: 'menu' });
      ui.persist();
      ui.renderIntake();
      ui.setStageVisibility();
      document.getElementById('onboarding-dialog')?.close?.();
      return {
        projectId: session.activeProjectId,
        roomWallId: roomWall.item.lengthMeasureId,
        sequence: session.proSequence,
      };
    });
    assert.equal(await page.locator('#btn-capture-mode-pro').count(), 0);
    assert.equal(await page.locator('[data-focused-wall-mode]').count(), 0);
    await page.click('#btn-start');
    await page.waitForSelector('#pro-focused-wall');
    assert.equal(
      await page.locator('#progress-label').textContent(),
      'Escopo de medidas ainda a definir.'
    );
    assert.equal(await page.locator('#progress-bar-wrap').getAttribute('aria-valuenow'), null);
    assert.equal(await page.locator('#topbar-progress-text').textContent(), '—');
    assert.equal(await page.locator('#pro-action-bar').isVisible(), false);
    assert.equal(await page.locator('#free-guide-list').isVisible(), false);
    const widthId = `target_${initial.projectId}::width_1`;
    assert.equal(
      await page
        .locator('[data-focused-wall-group="Dimensões do trecho"]')
        .evaluate((el) => el.open),
      false
    );
    assert.equal(
      await page
        .locator('[data-focused-wall-group="Condições e apoios do trecho"]')
        .evaluate((el) => el.open),
      false
    );
    await page.locator('[data-focused-wall-group="Dimensões do trecho"] > summary').click();
    await page.locator(`[data-focused-wall-measure="${widthId}"]`).last().click();
    await page.fill('#r1', '3000');
    await page.fill('#r2', '3000');
    await page.reload();
    await page.waitForFunction(() => window.wallTest);
    await page.waitForSelector('#guide-step-view:not(.hidden)');
    assert.equal(await page.locator('#r1').inputValue(), '3000');
    assert.equal(await page.locator('#r2').inputValue(), '3000');
    assert.equal(await page.locator('#r3').inputValue(), '');
    await page.fill('#r3', '3000');
    await page.click('#btn-field-confirm');
    await page.waitForFunction(
      (id) => window.wallTest.ctx.store.getState().session.measures[id]?.asBuiltMm === 3000,
      widthId
    );
    await page.click('#btn-back-to-list');
    await page.waitForSelector('#pro-focused-wall');
    assert.equal(await page.locator('#pro-action-bar').isVisible(), false);
    assert.equal(await page.locator('#free-guide-list').isVisible(), false);
    assert.equal(await page.locator('[data-focused-wall-mode]').count(), 0);
    const siblingId = await page.evaluate(async () => {
      const { addSurveyProject } = await import('/js/domain/surveyProjects.js');
      const { setGuideViewMode } = await import('/js/domain/session.js');
      const { ctx, ui } = window.wallTest;
      const session = setGuideViewMode(
        addSurveyProject(ctx.store.getState().session, { kind: 'wall', name: 'Parede da TV' }),
        'pro'
      );
      ctx.store.setState({
        session,
        guideListSubview: 'menu',
        proPendingAction: null,
        proActiveCreationQueue: null,
      });
      ui.persist();
      ui.renderIntake();
      ui.setStageVisibility();
      return session.activeProjectId;
    });
    await page.click('#btn-start');
    await page.waitForSelector('#pro-focused-wall');
    assert.equal(
      await page
        .locator('[data-focused-wall-group="Dimensões do trecho"]')
        .evaluate((el) => el.open),
      false
    );
    await page.locator('[data-focused-wall-group="Dimensões do trecho"] > summary').click();
    assert.doesNotMatch(await page.locator('#pro-focused-wall').innerText(), /3000|9000/);
    const siblingWidthId = `target_${siblingId}::width_1`;
    await page.locator(`[data-focused-wall-measure="${siblingWidthId}"]`).last().click();
    for (const id of ['r1', 'r2', 'r3']) await page.fill(`#${id}`, '1500');
    await page.click('#btn-field-confirm');
    await page.waitForFunction(
      (id) => window.wallTest.ctx.store.getState().session.measures[id]?.asBuiltMm === 1500,
      siblingWidthId
    );
    await page.evaluate(async (projectId) => {
      const { selectSurveyProject } = await import('/js/domain/surveyProjects.js');
      const { ctx, ui } = window.wallTest;
      ctx.store.setState({
        session: selectSurveyProject(ctx.store.getState().session, projectId),
        guideListSubview: 'menu',
        proPendingAction: null,
        proActiveCreationQueue: null,
      });
      ui.persist();
      ui.renderIntake();
      ui.setStageVisibility();
    }, initial.projectId);
    await page.reload();
    await page.waitForFunction(() => window.wallTest);
    await page.evaluate(() => {
      window.wallTest.ui.renderIntake();
      window.wallTest.ui.setStageVisibility();
    });
    await page.click('#btn-start');
    await page.waitForSelector('#pro-focused-wall');
    assert.equal(
      await page
        .locator('#pro-focused-wall details[data-focused-wall-group="Dimensões do trecho"]')
        .evaluate((el) => el.open),
      false
    );
    await page
      .locator('#pro-focused-wall details[data-focused-wall-group="Dimensões do trecho"] > summary')
      .click();
    assert.match(await page.locator('#pro-focused-wall').innerText(), /3[.,]?000/);
    assert.equal(
      await page.locator('#progress-label').textContent(),
      'Escopo de medidas ainda a definir.'
    );
    assert.doesNotMatch(await page.locator('#pro-focused-wall').innerText(), /1[.,]?500|9[.,]?000/);
    const saved = await page.evaluate(() => window.wallTest.ctx.store.getState().session);
    assert.equal(saved.guideViewMode, 'pro');
    assert.equal(saved.measures[widthId].asBuiltMm, 3000);
    assert.equal(saved.measures[siblingWidthId].asBuiltMm, 1500);
    assert.equal(saved.measures[initial.roomWallId].asBuiltMm, 9000);
    assert.deepEqual(saved.proSequence, initial.sequence);
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
    );
    assert.equal(await page.locator('#info-focused-wall').isVisible(), false);
    await page.locator('#pro-focused-wall .info-tip-btn').click();
    assert.equal(await page.locator('#info-focused-wall').isVisible(), true);
    await page.locator('#pro-focused-wall .info-tip-btn').click();
    assert.equal(await page.locator('#info-focused-wall').isVisible(), false);
    assert.deepEqual(
      await page
        .locator('#pro-focused-wall')
        .evaluate((wall) =>
          [...wall.querySelectorAll('button:not(.info-tip-btn), summary, strong, span')]
            .filter((element) => element.scrollWidth > element.clientWidth + 2)
            .map((element) => element.textContent)
        ),
      []
    );
    await page.screenshot({
      path: testScreenshotPath('artifacts/pro-single-wall-mobile.png'),
      fullPage: true,
    });
    await page.locator('[data-focused-wall-review]').click();
    await page.waitForSelector('#panel-review:not(.hidden)');
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
    );
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
