import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
test('assisted replacement previews both files, preserves original and children, and keeps failed saves open', async () => {
  const server = createAsbuildoServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto('http://127.0.0.1:' + server.address().port);
    const replacement = await page.evaluate(async () => {
      const { createSession, setWidePhoto } = await import('/js/domain/session.js');
      const { createPhotoOverlay, addOverlayAnnotation, calibrateBaseline } =
        await import('/js/domain/photoOverlay.js');
      const { openAssistedReplacement, removeOriginalReviewed } =
        await import('/js/ui/photoManagementDialog.js');
      const { prepareLegacyMedia } = await import('/js/app/adapters/legacyMediaAdapter.js');
      const c = document.createElement('canvas');
      c.width = 160;
      c.height = 100;
      const ctx = c.getContext('2d');
      ctx.fillStyle = 'red';
      ctx.fillRect(0, 0, 160, 100);
      const original = c.toDataURL();
      let s = setWidePhoto(createSession(), original, 'original.png');
      const photo = s.widePhotos[0];
      let overlay = calibrateBaseline(
        createPhotoOverlay(photo.id, 160, 100, 'device'),
        { u: 0.1, v: 0.8 },
        { u: 0.9, v: 0.8 },
        'wall_1',
        'wall_1_length',
        4000
      );
      overlay = addOverlayAnnotation(overlay, 'pin', [{ u: 0.3, v: 0.8 }], 'Canto', 'device');
      s.photoOverlays = { [photo.id]: overlay };
      s.clarifiedPhotos = [
        {
          id: 'child',
          sourceImageId: photo.id,
          sourceIndex: 0,
          dataUrl: original,
          fileName: 'croqui.png',
          addedAt: s.createdAt,
        },
      ];
      let fail = true;
      const saveSession = (next) => {
        if (fail) return { ok: false, error: 'Gravação recusada no teste' };
        s = next;
        return { ok: true };
      };
      window.replacementTest = {
        get: () => s,
        original,
        oldId: photo.id,
        allow: () => {
          fail = false;
        },
        remove: () => {
          window.replacementTest.pending = removeOriginalReviewed({
            photo,
            getSession: () => s,
            saveSession,
          });
        },
      };
      window.replacementTest.prepared = 0;
      openAssistedReplacement({
        photo,
        getSession: () => s,
        saveSession,
        writerId: 'device',
        onPrepareLegacy: async (value) => {
          window.replacementTest.prepared += 1;
          return prepareLegacyMedia(value);
        },
      });
      ctx.fillStyle = 'blue';
      ctx.fillRect(0, 0, 160, 100);
      return c.toDataURL().split(',')[1];
    });
    await page.getByLabel('Escolher foto substituta').setInputFiles({
      name: 'substituta.png',
      mimeType: 'image/png',
      buffer: Buffer.from(replacement, 'base64'),
    });
    const confirm = page.getByRole('button', {
      name: 'Confirmar substituta e preservar original',
      exact: true,
    });
    await confirm.waitFor();
    await page.getByRole('checkbox').check();
    await confirm.click();
    await page.waitForFunction(
      () => document.querySelector('.photo-management-dialog')?.dataset.uiPending === 'false'
    );
    assert.equal(
      await page.locator('.photo-management-dialog').isVisible(),
      true,
      'failed save must stay reviewable'
    );
    assert.match(
      await page.locator('.photo-management-dialog [role="status"]').textContent(),
      /recusada/
    );
    await page.evaluate(() => window.replacementTest.allow());
    await confirm.click();
    await page.waitForFunction(() => window.replacementTest.get().widePhotos.length === 2);
    const state = await page.evaluate(() => {
      const t = window.replacementTest,
        s = t.get(),
        added = s.widePhotos.find((p) => p.id !== t.oldId),
        o = s.photoOverlays[added.id];
      return {
        oldUnchanged: s.widePhotos[0].dataUrl === t.original,
        children: s.clarifiedPhotos.length,
        previous: o.library.previousImageId === t.oldId,
        calibration: o.calibration,
        annotations: Object.values(o.annotations).map((a) => ({
          pointId: a.pointId,
          text: a.text,
        })),
        originalScale: s.photoOverlays[t.oldId].calibration.lengthMm,
      };
    });
    assert.ok((await page.evaluate(() => window.replacementTest.prepared)) >= 1);
    assert.equal(state.oldUnchanged, true);
    assert.equal(state.children, 1);
    assert.equal(state.previous, true);
    assert.equal(state.calibration, null);
    assert.equal(state.originalScale, 4000);
    assert.equal(state.annotations[0].pointId, null);
    assert.match(state.annotations[0].text, /REVISAR/);
    await page.evaluate(() => window.replacementTest.remove());
    await page
      .getByRole('button', { name: 'Excluir original e todos os croquis', exact: true })
      .click();
    await page.waitForFunction(() => window.replacementTest.get().clarifiedPhotos.length === 0);
    assert.equal(await page.evaluate(() => window.replacementTest.get().widePhotos.length), 1);
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
});
