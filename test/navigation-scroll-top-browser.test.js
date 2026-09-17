import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

for (const width of [390, 1280])
  test('navegação começa no topo sem saltar ao atualizar a mesma tela — ' + width, async () => {
    const browser = await chromium.launch({ headless: true });
    const server = createAsbuildoServer();
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    try {
      const page = await browser.newPage({
        serviceWorkers: 'block',
        viewport: { width, height: 844 },
      });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/js/app.js', (route) =>
        route.fulfill({
          contentType: 'application/javascript',
          body: "import {createAppContext} from '/js/app/createAppContext.js';import {createDomShell} from '/js/app/shell/domShell.js';const ctx=createAppContext(),ui=createDomShell(ctx);window.scrollTest={ctx,ui};ui.wire();",
        })
      );
      await page.goto('http://127.0.0.1:' + server.address().port);
      await page.waitForFunction(() => window.scrollTest);
      const top = async () => assert.equal(await page.evaluate(() => window.scrollY), 0);
      const down = async () =>
        page.evaluate(() => {
          window.scrollTo(0, document.body.scrollHeight);
          return window.scrollY;
        });
      for (const mode of ['wizard', 'list', 'pro']) {
        await page.evaluate(async (mode) => {
          const { createSession, setWidePhoto } = await import('/js/domain/session.js');
          const { addProWall } = await import('/js/domain/proSequence.js');
          let s = setWidePhoto(
            createSession({ profileId: 'generic' }),
            'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
          );
          s = { ...s, guideViewMode: mode, basicDescription: 'Sala', stage: 'intake' };
          if (mode === 'pro') s = addProWall(addProWall(s).session).session;
          window.scrollTest.ctx.store.setState({ session: s });
          window.scrollTest.ui.openGuideAtStepId(
            mode === 'pro' ? 'pro_wall_1_length' : 'wall_1_length'
          );
        }, mode);
        await top();
        assert.notEqual(await page.evaluate(() => document.activeElement.id), 'r1');
        const before = await down();
        assert.ok(before > 0);
        await page.evaluate(() => window.scrollTest.ui.renderGuideStep());
        assert.ok(
          Math.abs((await page.evaluate(() => window.scrollY)) - before) < 2,
          'mesma coleta conserva posição'
        );
        await page.evaluate(
          (mode) =>
            window.scrollTest.ui.openGuideAtStepId(
              mode === 'pro' ? 'pro_wall_2_length' : 'wall_2_length'
            ),
          mode
        );
        await top();
        if (mode !== 'wizard') {
          await page.click('#btn-back-to-list');
          await top();
        }
        await down();
        await page.click('#badge-review');
        await top();
        await down();
        await page.click('#badge-guide');
        await top();
        await down();
        await page.click('#btn-open-settings');
        await top();
        await page.click('#btn-settings-back');
        await top();
        await down();
        await page.evaluate(() => {
          const { ctx, ui } = window.scrollTest;
          const session = ctx.store.getState().session;
          ctx.store.setState({
            session: {
              ...session,
              id: window.crypto.randomUUID(),
              basicDescription: 'Outro ambiente',
            },
          });
          ui.renderGuideStep();
          ui.setStageVisibility();
        });
        await top();
        await down();
        await page.click('#badge-intake');
        await top();
        const same = await down();
        await page.evaluate(() => window.scrollTest.ui.setStageVisibility());
        assert.ok(
          Math.abs((await page.evaluate(() => window.scrollY)) - same) < 2,
          'mesmo estágio conserva posição'
        );
        await page.click('#btn-open-settings');
        await top();
        await down();
        await page.click('#btn-settings-back');
        await top();
        await down();
        await page.click('#btn-open-home');
        await top();
        await page.click('#btn-home-back');
        await top();
      }
      await down();
      await page.reload();
      await page.waitForFunction(() => window.scrollTest);
      await top();
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await new Promise((r) => server.close(r));
    }
  });
