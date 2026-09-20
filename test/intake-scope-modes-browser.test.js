import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { openIntakeAdjustLater } from './helpers/intakeAdjustLater.js';

test('roteiro e sugestões refletem o modo; IA não altera o percurso profissional', async () => {
  const browser = await chromium.launch({ headless: true });
  const server = createAsbuildoServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/js/app.js', (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: "import {createAppContext} from '/js/app/createAppContext.js'; import {createDomShell} from '/js/app/shell/domShell.js'; const ctx=createAppContext(),ui=createDomShell(ctx); window.scopeTest={ctx,ui};ui.wire();",
      })
    );
    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.waitForFunction(() => window.scopeTest);
    assert.equal(await page.locator('#ai-scope-panel').evaluate((e) => e.open), false);
    assert.equal(await page.locator('#btn-ai-apply').isVisible(), false);
    assert.equal(await page.locator('#btn-save-custom-profile').isVisible(), false);
    assert.equal(
      await page.evaluate(() =>
        Boolean(
          document
            .getElementById('cfg-profile')
            .compareDocumentPosition(document.getElementById('ai-scope-panel')) &
          window.Node.DOCUMENT_POSITION_FOLLOWING
        )
      ),
      true
    );
    for (const mode of ['list', 'pro']) {
      await openIntakeAdjustLater(page);
      await page.click('#btn-capture-mode-' + mode);
      assert.equal(await page.locator('#scope-advanced').isVisible(), true);
      assert.match(
        await page.textContent('#scope-profile-label'),
        mode === 'pro' ? /Itens complementares/ : /O que medir/
      );
      const before = await page.evaluate(() => {
        const { ctx } = window.scopeTest;
        const before = ctx.store.getState().session.surveyScope;
        const after = window.structuredClone(before);
        after.modules.door = !before.modules.door;
        after.quantities.wall = before.quantities.wall + 1;
        after.quantities.pillar = before.quantities.pillar + 1;
        after.profileId = 'kitchen';
        ctx.privacyAi.onAiPipeline = async () => {
          ctx.store.setState({ lastAiSuggestedScope: after, lastAiAnalysis: null });
          return { ok: true, canApply: true };
        };
        return before;
      });
      if (!(await page.locator('#ai-scope-panel').evaluate((e) => e.open)))
        await page.click('#ai-scope-panel > summary');
      await page.click('#btn-ai-pipeline');
      await page.click('#btn-ai-apply');
      const keys = await page
        .locator('[data-diff-key]')
        .evaluateAll((els) => els.map((e) => e.dataset.diffKey));
      assert.equal(keys.includes('profile'), false);
      assert.equal(keys.includes('qty:wall'), mode !== 'pro');
      assert.equal(keys.includes('module:door'), mode !== 'pro');
      assert.equal(keys.includes('qty:pillar'), true);
      await page.click('#btn-ai-diff-apply');
      const after = await page.evaluate(
        () => window.scopeTest.ctx.store.getState().session.surveyScope
      );
      assert.equal(after.profileId, before.profileId);
      assert.equal(after.quantities.wall, before.quantities.wall + (mode === 'pro' ? 0 : 1));
      assert.equal(after.modules.door, mode === 'pro' ? before.modules.door : !before.modules.door);
      assert.equal(after.quantities.pillar, before.quantities.pillar + 1);
      assert.equal(await page.locator('#btn-ai-apply').isVisible(), false);
    }
    await page.click('#ai-scope-panel > summary');
    await page.locator('#scope-profile-label').scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'artifacts/roteiro-inicial-modos.png' });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
});
