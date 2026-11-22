import assert from 'node:assert/strict';
import { before, after, describe, it } from 'node:test';
import { chromium } from 'playwright';
import { openRecoveryPwaLease } from './helpers/recoveryPwaLease20261006.js';

describe('OP02: lease de atualização no app e worker reais', () => {
  let browser;
  before(async () => {
    browser = await chromium.launch({ headless: true });
  });
  after(async () => {
    await browser?.close();
  });
  async function scenario(locale, run) {
    const fixture = await openRecoveryPwaLease(browser, locale);
    try {
      await run(fixture);
    } finally {
      await fixture.close();
    }
  }
  async function ready(page, value = true) {
    await page.waitForFunction((expected) => window.recoveryAck?.ready === expected, value);
  }
  async function finishUpdate(page, other, trigger) {
    try {
      await Promise.all([
        page.waitForNavigation({ waitUntil: 'domcontentloaded' }),
        other.waitForNavigation({ waitUntil: 'domcontentloaded' }),
        trigger(),
      ]);
    } catch (error) {
      for (const target of [page, other]) {
        console.log(
          'OP02 navigation diagnostic',
          await target.evaluate(async () => ({
            build: document.body.dataset.recoveryBuild,
            readings: ['r1', 'r2', 'r3'].map((id) => document.getElementById(id).value),
            leaseCount: document.querySelectorAll('[data-pwa-update-lease]').length,
            posted: window.recoveryPosted,
            received: window.recoveryReceived,
            waiting: Boolean((await navigator.serviceWorker.getRegistration()).waiting),
            banner: document.getElementById('pwa-update-banner').textContent,
          }))
        );
      }
      throw error;
    }
    for (const target of [page, other]) {
      await target.waitForFunction(
        () => window.recoveryUi && !document.body.hasAttribute('data-app-loading')
      );
      assert.equal(await target.evaluate(() => document.body.dataset.recoveryBuild), 'v2');
      assert.equal(await target.locator('[data-pwa-update-lease]').count(), 0);
    }
  }

  for (const locale of ['pt-BR', 'en-US']) {
    it(
      `OP02 ${locale}: modal visível adia, ocultos permitem atualizar e status é acessível`,
      { timeout: 120000 },
      () =>
        scenario(locale, async ({ page, other: openOther, deploy, errors }) => {
          const other = await openOther();
          await other.click('#btn-open-help');
          await other.locator('#help-drawer').waitFor({ state: 'visible' });
          await deploy();
          await page.click('#pwa-update-apply');
          await page.waitForFunction(
            () => document.getElementById('pwa-update-banner').dataset.updateDeferred === 'true'
          );
          const status = page.locator('#pwa-update-banner');
          assert.equal(await status.getAttribute('role'), 'status');
          assert.match(
            await status.innerText(),
            locale === 'en-US' ? /Update deferred/ : /Atualização adiada/
          );
          assert.equal(await page.evaluate(() => document.body.dataset.recoveryBuild), 'v1');
          assert.equal(await other.evaluate(() => document.body.dataset.recoveryBuild), 'v1');
          assert.equal(await page.locator('[data-pwa-update-lease]').count(), 0);
          await other.keyboard.press('Escape');
          await other.locator('#help-drawer').waitFor({ state: 'hidden' });
          await finishUpdate(page, other, () => page.click('#pwa-update-apply'));
          assert.deepEqual(errors, []);
        })
    );
  }

  it(
    'OP02 READY: primeira aba recusa leitura e gesto novos até a última confirmação',
    { timeout: 120000 },
    () =>
      scenario('pt-BR', async ({ page, other: openOther, deploy, errors, id }) => {
        const other = await openOther(true);
        await deploy();
        await page.click('#pwa-update-apply');
        await Promise.all([ready(page), ready(other)]);
        const notice = page.locator('[data-pwa-update-lease]');
        assert.equal(await notice.getAttribute('role'), 'status');
        assert.match(await notice.innerText(), /Preparando atualização/);
        assert.equal(await page.locator('#r1').inputValue(), '');
        await page.locator('#r1').press('1');
        await page.locator('#btn-open-settings').click({ force: true });
        assert.equal(
          await page.locator('#r1').inputValue(),
          '',
          'Reading must not be accepted after READY.'
        );
        assert.equal(
          await page.evaluate(() => window.recoveryUi.ctx.store.getState().session.stage),
          'guided_measure'
        );
        assert.equal(await page.evaluate(() => document.body.dataset.recoveryBuild), 'v1');
        await page.evaluate(() => {
          window.recoveryHoldReload = true;
        });
        await finishUpdate(page, other, async () => {
          await other.evaluate(() => window.recoveryReleaseAck());
          await page.waitForFunction(
            () =>
              window.recoveryReleaseReload &&
              navigator.serviceWorker.controller !== window.recoveryControllerBeforeUpdate &&
              navigator.serviceWorker.controller === window.recoveryHeldReloadSource
          );
          assert.equal(
            await page.evaluate(() => document.body.dataset.recoveryBuild),
            'v1',
            'Activation must not reload before matching approval is delivered.'
          );
          assert.equal(await page.locator('[data-pwa-update-lease]').count(), 1);
          await page.evaluate(() => window.recoveryReleaseReload());
        });
        const saved = await page.evaluate(async (sessionId) => {
          const { loadSessionById } = await import('/js/domain/sessionLibrary.js');
          return loadSessionById(sessionId);
        }, id);
        assert.equal(saved.id, id);
        assert.equal(saved.measures.pro_ceiling_height_default, undefined);
        assert.equal(saved.measures.wall_1_length, undefined);
        assert.deepEqual(errors, []);
      })
  );

  it(
    'OP02 DEFERRED: libera valores e foco, aceita edição posterior e permite retry',
    { timeout: 120000 },
    () =>
      scenario('en-US', async ({ page, other: openOther, deploy, errors }) => {
        const other = await openOther(true);
        await other.fill('#r1', '777');
        const original = await page.locator('#description').inputValue();
        await deploy();
        await page.click('#pwa-update-apply');
        await Promise.all([ready(page), ready(other, false)]);
        assert.equal(await page.locator('[data-pwa-update-lease]').count(), 1);
        assert.equal(await other.locator('#r1').inputValue(), '777');
        await other.evaluate(() => window.recoveryReleaseAck());
        await page.waitForFunction(
          () => document.getElementById('pwa-update-banner').dataset.updateDeferred === 'true'
        );
        assert.equal(await page.locator('[data-pwa-update-lease]').count(), 0);
        assert.equal(await page.locator('#description').inputValue(), original);
        assert.equal(await other.locator('#r1').inputValue(), '777');
        assert.equal(await page.evaluate(() => document.activeElement.id), 'pwa-update-apply');
        await page.fill('#r1', '1234');
        assert.equal(await page.locator('#r1').inputValue(), '1234');
        await page.fill('#r1', '');
        await other.fill('#r1', '');
        await other.evaluate(() => {
          window.recoveryHoldAck = false;
        });
        await finishUpdate(page, other, () => page.click('#pwa-update-apply'));
        assert.deepEqual(errors, []);
      })
  );

  it(
    'OP02 ownership: Promise expirada não libera nova lease nem autoriza reload externo',
    { timeout: 120000 },
    () =>
      scenario('pt-BR', async ({ shell: openShell, errors }) => {
        const page = await openShell();
        await page.clock.install();
        await page.evaluate(async () => {
          const { createPwaShell } = await import('/js/app/shell/pwa.js');
          window.recoveryResolvers = [];
          window.recoverySent = [];
          window.recoveryDocumentToken = 'same-document';
          const source = new window.MessageChannel().port1;
          source.postMessage = (data) => window.recoverySent.push(data);
          window.recoveryEmit = (type, requestId) =>
            navigator.serviceWorker.dispatchEvent(
              new window.MessageEvent('message', { data: { type, requestId }, source })
            );
          await createPwaShell((id) => document.getElementById(id), undefined, {
            beforeUpdate: () => new Promise((resolve) => window.recoveryResolvers.push(resolve)),
          }).registerPwa();
          window.recoveryEmit('PREPARE_UPDATE', 'expired-lease');
        });
        assert.equal(await page.locator('[data-pwa-update-lease]').count(), 1);
        await page.clock.runFor(15000);
        assert.equal(await page.locator('[data-pwa-update-lease]').count(), 0);
        assert.deepEqual(await page.evaluate(() => window.recoverySent), [
          { type: 'UPDATE_READY', requestId: 'expired-lease', ready: false },
        ]);
        await page.evaluate(() => window.recoveryEmit('PREPARE_UPDATE', 'current-lease'));
        assert.equal(await page.locator('[data-pwa-update-lease]').count(), 1);
        await page.evaluate(async () => {
          window.recoveryResolvers[0](true);
          await Promise.resolve();
        });
        assert.equal(
          await page.locator('[data-pwa-update-lease]').count(),
          1,
          'Old continuation must not release the current lease.'
        );
        assert.equal(
          await page.evaluate(() =>
            window.recoverySent.some((data) => data.requestId === 'current-lease')
          ),
          false
        );
        await page.evaluate(async () => {
          window.recoveryResolvers[1](true);
          await Promise.resolve();
        });
        assert.deepEqual(
          await page.evaluate(() =>
            window.recoverySent.filter((data) => data.requestId === 'current-lease')
          ),
          [{ type: 'UPDATE_READY', requestId: 'current-lease', ready: true }]
        );
        await page.evaluate(async () => {
          window.recoveryEmit('RELOAD_AFTER_UPDATE', 'expired-lease');
          navigator.serviceWorker.dispatchEvent(new Event('controllerchange'));
          await Promise.resolve();
        });
        assert.equal(await page.evaluate(() => window.recoveryDocumentToken), 'same-document');
        assert.equal(await page.locator('[data-pwa-update-lease]').count(), 1);
        await page.evaluate(() => window.recoveryEmit('UPDATE_DEFERRED', 'current-lease'));
        assert.equal(await page.locator('[data-pwa-update-lease]').count(), 0);
        assert.deepEqual(errors, []);
      })
  );

  it(
    'OP02 membership: nova aba antes do último ACK adia e retry atualiza as três abas',
    { timeout: 120000 },
    () =>
      scenario('pt-BR', async ({ page, other: openOther, deploy, errors }) => {
        const other = await openOther(true);
        await deploy();
        await page.click('#pwa-update-apply');
        await Promise.all([ready(page), ready(other)]);
        const third = await openOther();
        assert.equal(await third.evaluate(() => document.body.dataset.recoveryBuild), 'v1');
        assert.equal(await third.evaluate(() => window.recoveryAck), undefined);
        await other.evaluate(() => window.recoveryReleaseAck());
        await page.waitForFunction(
          () => document.getElementById('pwa-update-banner').dataset.updateDeferred === 'true'
        );
        for (const target of [page, other, third]) {
          assert.equal(await target.evaluate(() => document.body.dataset.recoveryBuild), 'v1');
          assert.equal(await target.locator('[data-pwa-update-lease]').count(), 0);
        }
        assert.equal(
          await page.evaluate(async () =>
            Boolean((await navigator.serviceWorker.getRegistration()).waiting)
          ),
          true
        );
        await other.evaluate(() => {
          window.recoveryHoldAck = false;
        });
        await Promise.all([
          ...[page, other, third].map((target) =>
            target.waitForNavigation({ waitUntil: 'domcontentloaded' })
          ),
          page.click('#pwa-update-apply'),
        ]);
        for (const target of [page, other, third]) {
          await target.waitForFunction(
            () => window.recoveryUi && !document.body.hasAttribute('data-app-loading')
          );
          assert.equal(await target.evaluate(() => document.body.dataset.recoveryBuild), 'v2');
          assert.equal(await target.locator('[data-pwa-update-lease]').count(), 0);
        }
        assert.deepEqual(errors, []);
      })
  );
});
