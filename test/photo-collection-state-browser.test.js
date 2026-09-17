import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

test('foto sincroniza leituras completas e preserva coleta parcial', async () => {
  const server = createAsbuildoServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/js/app.js', (route) =>
      route.fulfill({
        contentType: 'application/javascript',
        body: `
      import {createAppContext} from '/js/app/createAppContext.js';
      import {createDomShell} from '/js/app/shell/domShell.js';
      const ctx=createAppContext(),ui=createDomShell(ctx);
      window.navigationTest={ctx,ui};ui.wire();`,
      })
    );
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.waitForFunction(() => window.navigationTest);
    await page.evaluate(async () => {
      const { createSession, setWidePhoto, recordTripleMeasure } =
        await import('/js/domain/session.js');
      const { addProWall, addProOpening } = await import('/js/domain/proSequence.js');
      let s = setWidePhoto(
        createSession({ profileId: 'generic' }),
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
      );
      s = {
        ...s,
        basicDescription: 'Ambiente A',
        roomName: 'Ambiente A',
        guideViewMode: 'pro',
        stage: 'intake',
      };
      s = addProWall(addProWall(s).session).session;
      s = addProOpening(s, 'window', 'prow_1').session;
      s = recordTripleMeasure(s, 'pro_wall_1_length', 4111, 4111, 4111).session;
      s = recordTripleMeasure(s, 'pro_wall_2_length', 3222, 3222, 3222).session;
      window.navigationTest.fixture = s;
      window.navigationTest.ctx.store.setState({ session: s });
      window.navigationTest.ui.openGuideAtStepId('pro_wall_1_length');
    });
    await page.waitForSelector('#measure-form:not(.hidden)');

    await page.fill('#r1', '2599');
    await page.fill('#r2', '2600');
    await page.fill('#r3', '2601');
    assert.match(await page.textContent('#live-registered'), /Valor calculado/);
    // Simulate a slow phone/storage write exceeding transient user activation.
    // The gallery must open on the tap, while readings still commit before upload.
    await page.evaluate(() => {
      const storage = window.navigationTest.ctx.storage;
      const save = storage.saveSessionToLibrary;
      let delayed = false;
      storage.saveSessionToLibrary = (...args) => {
        if (!delayed) {
          delayed = true;
          const start = window.performance.now();
          while (window.performance.now() - start < 5500) {
            /* deliberate synchronous storage stall */
          }
        }
        return save(...args);
      };
    });
    const chooserPromise = page.waitForEvent('filechooser');
    await page.click('#btn-step-photo-gallery');
    const chooser = await chooserPromise;
    assert.equal(
      await page.evaluate(
        () =>
          window.navigationTest.ctx.store.getState().session.measures.pro_wall_1_length.asBuiltMm
      ),
      2600
    );
    await chooser.setFiles({
      name: 'parede.png',
      mimeType: 'image/png',
      buffer: await page.screenshot(),
    });
    await page.waitForFunction(
      () =>
        document.getElementById('measure-msg').textContent ===
        'Foto salva. Abra para editar e adicionar cotas.'
    );
    assert.equal(
      await page.evaluate(
        () =>
          Object.values(window.navigationTest.ctx.store.getState().session.photoDimensions || {})
            .length
      ),
      1
    );
    await page.fill('#r1', '2700');
    await page.fill('#r3', '');
    const partialChooser = page.waitForEvent('filechooser');
    await page.click('#btn-step-photo-gallery');
    await partialChooser;
    assert.equal(await page.inputValue('#r1'), '2700');
    assert.equal(await page.inputValue('#r3'), '');
    assert.equal(
      await page.evaluate(
        () =>
          window.navigationTest.ctx.store.getState().session.measures.pro_wall_1_length.asBuiltMm
      ),
      2600
    );
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
});
