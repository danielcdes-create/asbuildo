import { test } from 'node:test';
import { testScreenshotPath } from './helpers/screenshotPath.js';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
test(
  '12 MP export and calibrated pin drag/undo/reload preserve wall-local position',
  { timeout: 60000 },
  async () => {
    const server = createAsbuildoServer();
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    let browser;
    try {
      browser = await chromium.launch({ headless: true });
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      const exported = await page.evaluate(async () => {
        const { createSession, recordTripleMeasure, hydrateSession } =
          await import('/js/domain/session.js');
        const { createPhotoOverlay, calibrateBaseline, addOverlayAnnotation, photoToView } =
          await import('/js/domain/photoOverlay.js');
        const { exportPhotoOverlay } = await import('/js/ui/photoOverlayExport.js');
        const { openPhotoOverlayEditor } = await import('/js/ui/photoOverlayEditor.js');
        const canvas = document.createElement('canvas');
        canvas.width = 4000;
        canvas.height = 3000;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, 4000, 3000);
        const src = canvas.toDataURL('image/jpeg');
        let session = recordTripleMeasure(
          createSession(),
          'wall_1_length',
          3120,
          3120,
          3120
        ).session;
        let o = createPhotoOverlay('image_test', 4000, 3000, 'dev_test');
        o = addOverlayAnnotation(o, 'pin', [{ u: 0.3, v: 0.7 }], '', 'dev_test');
        o.view = { rotation: 1, flip: false, crop: { u: 0.2, v: 0, w: 0.8, h: 1 } };
        const blob = await exportPhotoOverlay(src, o),
          bitmap = await globalThis.createImageBitmap(blob),
          sample = document.createElement('canvas');
        sample.width = bitmap.width;
        sample.height = bitmap.height;
        const c = sample.getContext('2d');
        c.drawImage(bitmap, 0, 0);
        const p = photoToView({ u: 0.3, v: 0.7 }, o.view);
        const pixel = [
          ...c.getImageData(Math.round(p.u * bitmap.width), Math.round(p.v * bitmap.height), 1, 1)
            .data,
        ];
        const overlay = calibrateBaseline(
          createPhotoOverlay('image_test', 4000, 3000, 'dev_test'),
          { u: 0.1, v: 0.8 },
          { u: 0.9, v: 0.8 },
          'wall_1',
          'wall_1_length',
          3120
        );
        session.photoOverlays = { image_test: overlay };
        let failSave = false;
        const options = {
          src,
          imageId: 'image_test',
          writerId: 'dev_test',
          getSession: () => session,
          saveSession: (next) => {
            if (failSave) return { ok: false, error: 'Falha simulada de armazenamento' };
            session = hydrateSession(next);
            return { ok: true };
          },
        };
        window.calibratedTest = {
          fail: (value) => {
            failSave = value;
          },
          get: () => session,
          open: () => openPhotoOverlayEditor(options),
        };
        await window.calibratedTest.open();
        return { width: bitmap.width, height: bitmap.height, pixel };
      });
      assert.equal(exported.width, 3000);
      assert.equal(exported.height, 3200);
      assert.ok(exported.pixel[0] < 80, JSON.stringify(exported));
      const screen = async (u, v) =>
        page.evaluate(
          ({ u, v }) => {
            const svg = document.querySelector('.po-stage svg');
            const p = new globalThis.DOMPoint(u * 4000, v * 3000).matrixTransform(
              svg.getScreenCTM()
            );
            return { x: p.x, y: p.y };
          },
          { u, v }
        );
      await page.getByRole('button', { name: 'Pino de ponto', exact: true }).click();
      const a = await screen(0.3, 0.8);
      await page.mouse.click(a.x, a.y);
      await page.waitForFunction(
        () => Object.keys(window.calibratedTest.get().surveyPoints || {}).length === 1
      );
      assert.equal(
        await page.evaluate(() => Object.values(window.calibratedTest.get().surveyPoints)[0].x),
        780
      );
      await page.getByRole('button', { name: 'Mão', exact: true }).click();
      const aAfterToolChange = await screen(0.3, 0.8);
      assert.ok(
        Math.hypot(a.x - aAfterToolChange.x, a.y - aAfterToolChange.y) < 1,
        JSON.stringify({ a, aAfterToolChange })
      );
      const b = await screen(0.5, 0.8);
      const hit = await page.evaluate(({ x, y }) => {
        const elements = document.elementsFromPoint(x, y);
        const annotation = document.querySelector('[data-annotation-id]');
        return {
          tags: elements.map((el) => `${el.tagName}.${el.getAttribute('class') || ''}`),
          annotationBox: annotation?.getBoundingClientRect().toJSON(),
          circles: [...(annotation?.querySelectorAll('circle') || [])].map((el) =>
            el.getBoundingClientRect().toJSON()
          ),
          found: elements.some((el) => el.closest?.('[data-annotation-id]')),
        };
      }, a);
      assert.equal(hit.found, true, JSON.stringify({ a, b, hit }));
      await page.mouse.move(a.x, a.y);
      await page.mouse.down();
      await page.mouse.move(b.x, b.y);
      await page.mouse.up();
      await page.waitForTimeout(250);
      assert.equal(
        await page.evaluate(() => Object.values(window.calibratedTest.get().surveyPoints)[0].x),
        1560,
        JSON.stringify(hit)
      );
      await page.getByRole('button', { name: 'Desfazer', exact: true }).click();
      assert.equal(
        await page.evaluate(() => Object.values(window.calibratedTest.get().surveyPoints)[0].x),
        780
      );
      await page.getByRole('button', { name: 'Refazer', exact: true }).click();
      assert.equal(
        await page.evaluate(() => Object.values(window.calibratedTest.get().surveyPoints)[0].x),
        1560
      );
      await page.getByRole('button', { name: 'Concluir', exact: true }).click();
      await page.evaluate(() => window.calibratedTest.open());
      assert.equal(
        await page.evaluate(() => Object.values(window.calibratedTest.get().surveyPoints)[0].x),
        1560
      );
      assert.equal(
        await page.getByRole('button', { name: 'Tentar salvar', exact: true }).count(),
        0
      );
      await page.screenshot({
        path: testScreenshotPath('artifacts/auditoria-pino-calibrado-mobile.png'),
      });
      await page.evaluate(() => window.calibratedTest.fail(true));
      await page.getByRole('button', { name: 'Rotacionar 90°', exact: true }).click();
      assert.match(await page.locator('.po-status').textContent(), /Falha simulada/);
      assert.equal(
        await page.evaluate(
          () => window.calibratedTest.get().photoOverlays.image_test.view.rotation
        ),
        0
      );
      await page.evaluate(() => window.calibratedTest.fail(false));
      await page.getByRole('button', { name: 'Tentar salvar', exact: true }).click();
      const stored = await page.evaluate(
        () => window.calibratedTest.get().photoOverlays.image_test
      );
      assert.equal(stored.view.rotation, 1);
      assert.equal(stored.calibration, null);
      assert.ok(Math.abs(Object.values(stored.annotations)[0].points[0].u - 0.5) < 1e-9);
      assert.equal(
        await page.getByRole('button', { name: 'Tentar salvar', exact: true }).count(),
        0
      );
    } finally {
      await browser?.close();
      await new Promise((r) => server.close(r));
    }
  }
);
