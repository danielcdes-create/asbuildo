import { test } from 'node:test';
import { testScreenshotPath } from './helpers/screenshotPath.js';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

test('editor vetorial: toque, parede, desfazer, recorte e reabertura sem alterar JPEG', async () => {
  const server = createAsbuildoServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.evaluate(async () => {
      const { createSession, recordTripleMeasure, hydrateSession } =
        await import('/js/domain/session.js');
      const { openPhotoOverlayEditor } = await import('/js/ui/photoOverlayEditor.js');
      let session = recordTripleMeasure(
        createSession({ profileId: 'essential' }),
        'wall_1_length',
        3120,
        3120,
        3120
      ).session;
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 800;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ece7dc';
      ctx.fillRect(0, 0, 1200, 800);
      ctx.strokeRect(120, 100, 960, 540);
      const src = canvas.toDataURL('image/jpeg');
      const options = {
        imageId: 'audit_image',
        src,
        getSession: () => session,
        writerId: 'browser_device',
        saveSession: (next) => {
          localStorage.setItem('audit_photo', JSON.stringify(next));
          session = hydrateSession(next);
          return { ok: true };
        },
      };
      window.overlayTest = { get: () => session, src, open: () => openPhotoOverlayEditor(options) };
      await window.overlayTest.open();
    });
    await page.getByRole('combobox', { name: 'Associar parede' }).selectOption('wall_1');
    await page.getByRole('button', { name: 'Pino de ponto', exact: true }).click();
    const svg = page.locator('.po-stage svg');
    const box = await svg.boundingBox();
    await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.6);
    await page.waitForFunction(
      () =>
        Object.values(window.overlayTest.get().photoOverlays.audit_image.annotations).length === 1
    );
    await page.getByRole('button', { name: 'Desfazer', exact: true }).click();
    assert.equal(await page.locator('[data-annotation-id]').count(), 0);
    await page.getByRole('button', { name: 'Refazer', exact: true }).click();
    assert.equal(await page.locator('[data-annotation-id]').count(), 1);
    const before = await page.evaluate(() => window.overlayTest.get().photoOverlays.audit_image);
    await page.getByRole('button', { name: 'Rotacionar 90°', exact: true }).click();
    assert.equal(
      await page.evaluate(() => window.overlayTest.get().photoOverlays.audit_image.view.rotation),
      1,
      await page.locator('.po-status').textContent()
    );
    await page.getByRole('button', { name: 'Concluir', exact: true }).click();
    await page.evaluate(() => window.overlayTest.open());
    const after = await page.evaluate(() => window.overlayTest.get().photoOverlays.audit_image);
    assert.deepEqual(after.annotations, before.annotations);
    assert.equal(after.wallId, 'wall_1');
    assert.equal(after.view.rotation, 1);
    assert.equal(await page.locator('[data-annotation-id]').count(), 1);
    await page.screenshot({
      path: testScreenshotPath('artifacts/auditoria-editor-vetorial-mobile.png'),
    });
    const overflow = await page.evaluate(
      () => document.querySelector('.photo-overlay-editor').scrollWidth > window.innerWidth + 1
    );
    assert.equal(overflow, false);
  } finally {
    await browser?.close();
    await new Promise((r) => server.close(r));
  }
});
