import { test } from 'node:test';
import { testScreenshotPath } from './helpers/screenshotPath.js';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

test('editor de fotos: captura IndexedDB, cotas independentes, reabertura e backup', async () => {
  const server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const result = await page.evaluate(async () => {
      const { createSession, recordTripleMeasure } = await import('/js/domain/session.js');
      const { createMeasurementPhotoController } =
        await import('/js/app/controllers/measurementPhotoController.js');
      const { addPhotoDimension, setDimensionPlacement } =
        await import('/js/domain/photoDimensions.js');
      const { openMeasurementPhotoEditor } = await import('/js/ui/measurementPhotoEditor.js');
      let session = recordTripleMeasure(
        createSession({ profileId: 'essential' }),
        'wall_1_length',
        2383,
        2383,
        2383
      ).session;
      const controller = createMeasurementPhotoController({
        getSession: () => session,
        saveSession: (next) => {
          session = next;
          localStorage.setItem('photo-test', JSON.stringify(next));
          return { ok: true };
        },
      });
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 800;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, 1200, 800);
      ctx.strokeRect(150, 120, 900, 600);
      const photoId = await controller.capture({
        sessionId: session.id,
        measureId: 'wall_1_length',
        fileName: 'parede.png',
        caption: 'Parede 1 · comprimento',
        dataUrl: canvas.toDataURL('image/png'),
      });
      const created = addPhotoDimension(
        session,
        photoId,
        { measureId: 'wall_1_length', valueKind: 'asBuilt' },
        controller.writerId
      );
      session = created.session;
      const baseId = session.measurementPhotos[photoId].activeBaseId;
      session = setDimensionPlacement(
        session,
        created.dimension.id,
        baseId,
        { ...created.dimension.placementsByBaseId[baseId], confirmed: true },
        controller.writerId
      );
      await openMeasurementPhotoEditor({ photoId, getSession: () => session, controller });
      window.photoTest = { controller, getSession: () => session, photoId };
      return {
        photoId,
        attachments: session.measures.wall_1_length.attachments.length,
        caption: session.measurementPhotos[photoId].caption,
        hasBytes: JSON.stringify(session).includes('data:image/'),
      };
    });
    assert.equal(result.attachments, 1);
    assert.equal(result.caption, 'Parede 1 · comprimento');
    assert.equal(result.hasBytes, false);
    await page.getByRole('button', { name: 'Adicionar cota', exact: true }).click();
    await page.waitForFunction(
      () => Object.keys(window.photoTest.getSession().photoDimensions).length === 2
    );
    await page.screenshot({ path: testScreenshotPath('artifacts/fotos-cotadas-mobile.png') });
    await page.getByRole('button', { name: 'Excluir cota', exact: true }).click();
    await page.getByRole('button', { name: 'Desfazer', exact: true }).click();
    const state = await page.evaluate(() =>
      Object.values(window.photoTest.getSession().photoDimensions).map((d) => ({
        id: d.id,
        deleted: d.deleted,
      }))
    );
    assert.equal(state.filter((d) => d.deleted).length, 1);
    assert.equal(state.filter((d) => !d.deleted).length, 2);
    await page.getByRole('button', { name: 'Fechar', exact: true }).click();
    const backup = await page.evaluate(async () => {
      const { buildMeasurementPhotoBackup } =
        await import('/js/app/adapters/measurementPhotoExportAdapter.js');
      const { prepareMeasurementBackupImport, confirmMeasurementBackupImport } =
        await import('/js/app/adapters/measurementPhotoTransfer.js');
      const { parseSessionFile } = await import('/js/domain/sessionFile.js');
      const { controller, getSession } = window.photoTest;
      const envelope = await buildMeasurementPhotoBackup(getSession(), controller.media);
      const target = 'sess_backup_test';
      await prepareMeasurementBackupImport(envelope, target, controller.media);
      await confirmMeasurementBackupImport(target, controller.media);
      const restored = parseSessionFile(envelope),
        asset = Object.values(restored.session.measurementPhotoAssets)[0];
      const bytes = await controller.media.getAsset(target, asset.id);
      return {
        rows: envelope.measurementMediaAssets.length,
        hash: bytes.sha256 === asset.sha256,
        dimensions: Object.keys(restored.session.photoDimensions).length,
        journal: (await controller.media.getJournal(target, 'backup_import')).state,
      };
    });
    assert.equal(backup.rows, 1);
    assert.equal(backup.hash, true);
    assert.equal(backup.dimensions, 3);
    assert.equal(backup.journal, 'committed');
    const recovery = await page.evaluate(async () => {
      const { createSession } = await import('/js/domain/session.js');
      const { createMeasurementPhotoController } =
        await import('/js/app/controllers/measurementPhotoController.js');
      let session = createSession(),
        fail = true;
      const controller = createMeasurementPhotoController({
        getSession: () => session,
        saveSession: (next) => {
          if (fail) return { ok: false, error: 'Falha simulada de localStorage' };
          session = next;
          return { ok: true };
        },
      });
      const canvas = document.createElement('canvas');
      canvas.width = 100;
      canvas.height = 80;
      let rejected = false;
      try {
        await controller.capture({
          sessionId: session.id,
          measureId: 'wall_1_length',
          fileName: 'recuperar.png',
          dataUrl: canvas.toDataURL(),
        });
      } catch {
        rejected = true;
      }
      const pending = await controller.media.listJournals(session.id);
      fail = false;
      const recovered = await controller.recover(session.id);
      return {
        rejected,
        pending: pending.length,
        recovered,
        photos: Object.keys(session.measurementPhotos).length,
      };
    });
    assert.deepEqual(recovery, { rejected: true, pending: 1, recovered: 1, photos: 1 });
    await page.reload();
    const reopened = await page.evaluate(async () => {
      const { createMeasurementPhotoController } =
        await import('/js/app/controllers/measurementPhotoController.js');
      const { openMeasurementPhotoEditor } = await import('/js/ui/measurementPhotoEditor.js');
      const session = JSON.parse(localStorage.getItem('photo-test'));
      const controller = createMeasurementPhotoController({
        getSession: () => session,
        saveSession: () => ({ ok: true }),
      });
      const photoId = Object.keys(session.measurementPhotos)[0];
      await openMeasurementPhotoEditor({ photoId, getSession: () => session, controller });
      return (
        await controller.media.getAsset(
          session.id,
          session.measurementPhotos[photoId].originalAssetId
        )
      ).blob.size;
    });
    assert.ok(reopened > 0);
    await page.getByRole('dialog', { name: 'Foto cotada' }).waitFor();
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
