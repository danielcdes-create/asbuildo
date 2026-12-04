import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { awaitAppReady } from './helpers/uiActions.js';
import { openIntakeAdjustLater } from './helpers/intakeAdjustLater.js';

test(
  'A02/A04/A05/A06/A08/A12 real browser regressions: conflicts, tabs, quota, drafts, keyboard and language',
  { timeout: 120000 },
  async () => {
    const server = createAsbuildoServer();
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    let browser;
    try {
      browser = await chromium.launch({ headless: true });
      const ctx = await browser.newContext({
        serviceWorkers: 'block',
        viewport: { width: 390, height: 844 },
      });
      ctx.setDefaultNavigationTimeout(60000);
      ctx.setDefaultTimeout(60000);
      await ctx.route('**/js/app.js', (route) =>
        route.fulfill({
          contentType: 'application/javascript',
          body: "import {createAppContext} from '/js/app/createAppContext.js';import {createDomShell} from '/js/app/shell/domShell.js';const ctx=createAppContext(),ui=createDomShell(ctx);window.audit={ctx,ui};ui.wire();",
        })
      );
      const page = await ctx.newPage(),
        errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const url = `http://127.0.0.1:${server.address().port}`;
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await awaitAppReady(page, { auditGlobal: 'audit' });
      await page.evaluate(async () => {
        const { createSession, recordTripleMeasure } = await import('/js/domain/session.js');
        const { mergeMeasureRevisions } = await import('/js/domain/measureConflicts.js');
        let s = createSession();
        s.roomName = 'Auditoria';
        const c = document.createElement('canvas');
        c.width = c.height = 40;
        s.widePhotos = [
          {
            id: 'photo_a',
            dataUrl: c.toDataURL(),
            fileName: 'synthetic.png',
            addedAt: s.createdAt,
          },
        ];
        const a = recordTripleMeasure(s, 'wall_1_length', 3000, 3000, 3000).session,
          b = recordTripleMeasure(s, 'wall_1_length', 3100, 3100, 3100).session;
        s = { ...s, ...mergeMeasureRevisions(s, a, b) };
        const { ctx, ui } = window.audit;
        ctx.store.setState({ session: s });
        ui.persist();
        ui.renderIntake();
        ui.setStageVisibility();
        document.getElementById('onboarding-dialog')?.close?.();
      });
      await page.click('#badge-review');
      await page.waitForSelector('#panel-review:not(.hidden)');
      await page.waitForSelector('#measure-conflicts button');
      assert.equal(await page.locator('#measure-conflicts button').count(), 2);
      await page.locator('#measure-conflicts button').first().click();
      assert.equal(
        await page.evaluate(
          () => Object.keys(window.audit.ctx.store.getState().session.measureConflicts).length
        ),
        0
      );
      for (const key of ['Enter', 'Space']) {
        await page.click('#badge-review');
        await page.click('#trade-completeness > details > summary');
        const link = page.locator('#trade-completeness-list [data-step-id="setup_datum"]');
        await link.focus();
        await page.keyboard.press(key);
        await page.waitForFunction(
          () => window.audit.ctx.store.getState().session.stage === 'guided_measure'
        );
      }
      await page.click('#badge-intake');
      await page.click('#btn-scope-manage-projects');
      await page.waitForSelector('#panel-home:not(.hidden)');
      await page.click('#btn-new-survey-project-here');
      await page.waitForSelector('dialog.app-modal[open]');
      await page.selectOption('dialog.app-modal[open] select[name="kind"]', 'curtain');
      await page.fill('dialog.app-modal[open] input[name="name"]', 'Projeto adversarial');
      await page.click('dialog.app-modal[open] .app-modal-confirm');
      await page.waitForSelector('#panel-intake:not(.hidden)');
      await page.fill('#survey-project-notes', 'Anotação antes de recarregar');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await awaitAppReady(page, { auditGlobal: 'audit' });
      assert.equal(
        await page.locator('#survey-project-notes').inputValue(),
        'Anotação antes de recarregar'
      );
      await page.evaluate(() => {
        const { ctx, ui } = window.audit,
          s = ctx.store.getState().session;
        ctx.store.setState({ session: { ...s, settings: { ...s.settings, locale: 'en-US' } } });
        ui.persist();
        ui.renderIntake();
      });
      const panel = await page.locator('#survey-project-panel').innerText();
      for (const expected of [
        'Project technical configuration',
        'Open project',
        'Project boundaries, references and decisions',
        'Ceiling lining and curtain recess',
        'I checked the shared location measurements',
        'Archive this project',
      ])
        assert.ok(panel.includes(expected), expected);
      assert.ok(!/Forro|cortineiro|Conferir|Objetivo|Criar projeto/.test(panel));
      await page.click('#btn-scope-manage-projects');
      await page.locator('.library-open-survey[data-project-id="whole"]').click();
      await page.click('#btn-scope-edit-context');
      const page2 = await ctx.newPage();
      await page2.goto(url, { waitUntil: 'domcontentloaded' });
      await awaitAppReady(page2, { auditGlobal: 'audit' });
      await page.fill('#room-name', 'Nome novo na aba A');
      await page2.waitForFunction(
        () => document.getElementById('room-name').value === 'Nome novo na aba A'
      );
      await openIntakeAdjustLater(page2);
      await page2.fill('#description', 'Outra edição na aba B');
      await page2.waitForFunction(async () => {
        const { loadSessionById } = await import('/js/domain/sessionLibrary.js');
        return (
          loadSessionById(window.audit.ctx.store.getState().session.id)?.basicDescription ===
          'Outra edição na aba B'
        );
      });
      assert.equal(
        await page2.evaluate(async () => {
          const { loadSessionById } = await import('/js/domain/sessionLibrary.js');
          return loadSessionById(window.audit.ctx.store.getState().session.id).roomName;
        }),
        'Nome novo na aba A'
      );
      await page2.close();
      // Simulate a suspended tab that misses every storage event.
      const suspended = await ctx.newPage();
      await suspended.addInitScript(() =>
        window.addEventListener('storage', (event) => event.stopImmediatePropagation())
      );
      await suspended.goto(url, { waitUntil: 'domcontentloaded' });
      await awaitAppReady(suspended, { auditGlobal: 'audit' });
      await suspended.waitForFunction(
        () => window.audit?.ctx.store.getState().session.roomName === 'Nome novo na aba A'
      );
      await page.fill('#room-name', 'Renomeado durante suspensão');
      await page.waitForFunction(async () => {
        const { loadSessionById } = await import('/js/domain/sessionLibrary.js');
        return (
          loadSessionById(window.audit.ctx.store.getState().session.id).roomName ===
          'Renomeado durante suspensão'
        );
      });
      await page.evaluate(() => {
        const { ctx, ui } = window.audit,
          s = ctx.store.getState().session;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 20;
        const paint = canvas.getContext('2d');
        paint.fillStyle = 'red';
        paint.fillRect(0, 0, 20, 20);
        ctx.store.setState({
          session: {
            ...s,
            widePhotos: [
              ...s.widePhotos,
              {
                id: 'photo_after_suspend',
                dataUrl: canvas.toDataURL(),
                fileName: 'new.png',
                addedAt: s.createdAt,
              },
            ],
          },
        });
        ui.persist();
      });
      await page.waitForFunction(async () => {
        const { loadSessionById } = await import('/js/domain/sessionLibrary.js');
        return (
          loadSessionById(window.audit.ctx.store.getState().session.id)?.widePhotos?.length === 2
        );
      });
      await openIntakeAdjustLater(suspended);
      await suspended.fill('#description', 'Notas da aba suspensa');
      await suspended.evaluate(async () => {
        const id = window.audit.ctx.store.getState().session.id;
        window.audit.ctx.intakeDraft.syncIntakeFormToSession('description');
        let result = window.audit.ctx.intakeDraft.persistIntakeDraftNow();
        if (result?.ok === false) {
          await window.audit.ctx.storage.prepareSessionMedia?.(id);
          window.audit.ctx.intakeDraft.syncIntakeFormToSession('description');
          result = window.audit.ctx.intakeDraft.persistIntakeDraftNow();
        }
        if (result?.ok === false) throw new Error(result.error || 'persist failed');
      });
      await suspended.waitForFunction(async () => {
        const { loadSessionById } = await import('/js/domain/sessionLibrary.js');
        return (
          loadSessionById(window.audit.ctx.store.getState().session.id)?.basicDescription ===
          'Notas da aba suspensa'
        );
      });
      const retained = await suspended.evaluate(async () => {
        const { loadSessionById } = await import('/js/domain/sessionLibrary.js');
        const s = loadSessionById(window.audit.ctx.store.getState().session.id);
        return {
          name: s?.roomName,
          photos: s?.widePhotos?.length,
          notes: s?.basicDescription,
        };
      });
      assert.deepEqual(retained, {
        name: 'Renomeado durante suspensão',
        photos: 2,
        notes: 'Notas da aba suspensa',
      });
      await suspended.close();

      await page.evaluate(() => window.audit.ui.openGuideAtStepId('wall_1_length'));
      for (const id of ['r1', 'r2', 'r3']) await page.fill('#' + id, '4200');
      await page.evaluate(() => {
        window.auditOldSet = window.Storage.prototype.setItem;
        window.Storage.prototype.setItem = function (k, v) {
          if (k.startsWith('asbuildo_'))
            throw new window.DOMException('Test quota', 'QuotaExceededError');
          return window.auditOldSet.call(this, k, v);
        };
      });
      await page.click('#btn-field-confirm');
      assert.equal(
        await page.evaluate(() => window.audit.ctx.store.getState().session.currentStepId),
        'wall_1_length'
      );
      assert.equal(await page.locator('#r1').inputValue(), '4200');
      assert.match(await page.locator('#measure-msg').innerText(), /gravar/);
      await page.evaluate(() => (window.Storage.prototype.setItem = window.auditOldSet));
      await page.click('#btn-field-confirm');
      await page.waitForFunction(
        () => window.audit.ctx.store.getState().session.currentStepId !== 'wall_1_length'
      );
      assert.deepEqual(errors, []);
    } finally {
      await browser?.close();
      await new Promise((r) => server.close(r));
    }
  }
);
