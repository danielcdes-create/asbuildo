import { test } from 'node:test';
import { testScreenshotPath } from './helpers/screenshotPath.js';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

test('editor reaberto volta ao nível zero e mantém todo texto legível no celular', async () => {
  const server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.evaluate(async () => {
      const { createSession, hydrateSession } = await import('/js/domain/session.js');
      const { createPhotoOverlay, addOverlayAnnotation } =
        await import('/js/domain/photoOverlay.js');
      const { openPhotoOverlayEditor } = await import('/js/ui/photoOverlayEditor.js');
      const canvas = document.createElement('canvas');
      canvas.width = 800;
      canvas.height = 600;
      canvas.getContext('2d').fillRect(0, 0, 800, 600);
      const src = canvas.toDataURL('image/png');
      let session = createSession();
      let overlay = createPhotoOverlay('reset_photo', 800, 600, 'device');
      overlay = addOverlayAnnotation(
        overlay,
        'box',
        [
          { u: 0.1, v: 0.1 },
          { u: 0.9, v: 0.9 },
        ],
        'Parede existente',
        'device'
      );
      overlay = {
        ...overlay,
        wallId: 'wall_1',
        view: { rotation: 1, flip: true, crop: { u: 0.1, v: 0.1, w: 0.8, h: 0.8 } },
        lens: { model: 'radial-v1', k1: 0.2, k2: 0.05 },
        tone: { exposure: 0.4, shadows: 0.5, highlights: 0.2 },
        referenceAccepted: true,
        library: { favorite: true, cover: false, syncExcluded: true },
      };
      session.photoOverlays = { reset_photo: overlay };
      const options = {
        imageId: 'reset_photo',
        src,
        getSession: () => session,
        saveSession: (next) => {
          session = hydrateSession(next);
          return { ok: true };
        },
        writerId: 'device',
      };
      window.resetEditor = {
        get: () => session,
        open: () => openPhotoOverlayEditor(options),
        openWithCompare: () =>
          openPhotoOverlayEditor({
            ...options,
            originalSrc: src,
            originalImageId: 'orig_photo',
            isAi: true,
          }),
      };
      await window.resetEditor.open();
    });

    const editor = page.locator('.photo-overlay-editor');
    await editor.getByRole('button', { name: 'Voltar ao original', exact: true }).click();
    await page.locator('dialog.app-modal[open] [data-modal-action="confirm"]').click();
    await page.waitForFunction(() => {
      const o = window.resetEditor.get().photoOverlays.reset_photo;
      return o.view.rotation === 0 && !o.lens && !o.tone;
    });
    let reset = await page.evaluate(() => window.resetEditor.get().photoOverlays.reset_photo);
    assert.deepEqual(reset.view, { rotation: 0, flip: false, crop: { u: 0, v: 0, w: 1, h: 1 } });
    assert.equal(reset.wallId, null);
    assert.equal(reset.calibration, null);
    assert.equal(reset.comparison, undefined);
    assert.equal(reset.referenceAccepted, false);
    assert.equal(
      Object.values(reset.annotations).every((annotation) => annotation.deleted),
      true
    );
    await editor.screenshot({ path: testScreenshotPath('artifacts/editor-nivel-zero-mobile.png') });
    assert.equal(reset.library.favorite, true);
    assert.equal(reset.library.syncExcluded, true);

    await editor.getByRole('button', { name: 'Desfazer', exact: true }).click();
    assert.equal(
      await page.evaluate(() => window.resetEditor.get().photoOverlays.reset_photo.view.rotation),
      1
    );
    await editor.getByRole('button', { name: 'Refazer', exact: true }).click();
    await editor.getByRole('button', { name: 'Concluir', exact: true }).click();
    await page.evaluate(() => window.resetEditor.openWithCompare());
    reset = await page.evaluate(() => window.resetEditor.get().photoOverlays.reset_photo);
    assert.equal(reset.view.rotation, 0);
    assert.equal(
      Object.values(reset.annotations).every((annotation) => annotation.deleted),
      true
    );

    const alignBtn = editor.getByRole('button', { name: 'Alinhar por 4 pares', exact: true });
    assert.equal(await alignBtn.count(), 1);
    await alignBtn.click();
    await page.waitForFunction(() =>
      document.querySelector('.po-status')?.textContent?.includes('Par 1 de 4')
    );
    const layout = await page.evaluate(() => {
      const dialog = document.querySelector('.photo-overlay-editor');
      const status = dialog.querySelector('.po-status');
      const stage = dialog.querySelector('.po-stage');
      const toolButtons = [...dialog.querySelectorAll('.po-tools button')];
      return {
        noPageOverflow: dialog.scrollWidth <= window.innerWidth + 1,
        statusFullHeight: status.scrollHeight <= status.clientHeight + 1,
        statusBeforeStage:
          status.getBoundingClientRect().bottom <= stage.getBoundingClientRect().top,
        toolsReadable: toolButtons.every(
          (button) => button.scrollWidth <= button.clientWidth + 1 && button.clientHeight >= 42
        ),
        clippedTools: toolButtons
          .filter(
            (button) => button.scrollWidth > button.clientWidth + 1 || button.clientHeight < 42
          )
          .map((button) => ({
            text: button.textContent,
            scrollWidth: button.scrollWidth,
            clientWidth: button.clientWidth,
            clientHeight: button.clientHeight,
          })),
      };
    });
    assert.deepEqual(layout, {
      noPageOverflow: true,
      statusFullHeight: true,
      statusBeforeStage: true,
      toolsReadable: true,
      clippedTools: [],
    });
  } finally {
    await browser?.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
