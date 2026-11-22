import { before, after, test } from 'node:test';
import { testScreenshotPath } from './helpers/screenshotPath.js';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
let browser, server, origin;
before(async () => {
  server = createAsbuildoServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  origin = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ headless: true });
});
after(async () => {
  await browser?.close();
  await new Promise((r) => server.close(r));
});
test('legacy migration covers inactive rooms and snapshots; quota failure preserves bytes; backups remain portable', async () => {
  const page = await browser.newPage();
  try {
    await page.goto(origin);
    const result = await page.evaluate(async () => {
      const { migrateLegacyMediaStorage } = await import('/js/app/adapters/legacyMediaAdapter.js');
      const { createMeasurementMediaAdapter } =
        await import('/js/app/adapters/measurementMediaAdapter.js');
      const { forgetLocalMedia, restoreLocalMedia } = await import('/js/domain/localMediaCodec.js');
      const { createSession, setWidePhoto, hydrateSession } = await import('/js/domain/session.js');
      const { buildSessionFile } = await import('/js/domain/sessionFile.js');
      const c = document.createElement('canvas');
      c.width = 20;
      c.height = 20;
      c.getContext('2d').fillRect(0, 0, 20, 20);
      const src = c.toDataURL();
      const session = setWidePhoto(createSession(), src, 'original.png');
      const rows = new Map([
        ['asbuildo_sess_inactive', JSON.stringify(session)],
        ['asbuildo_snapshots_v1', JSON.stringify({ items: [{ session }] })],
        ['foreign', JSON.stringify(session)],
      ]);
      const store = {
        get length() {
          return rows.size;
        },
        key: (i) => [...rows.keys()][i],
        getItem: (k) => rows.get(k) || null,
        setItem: (k, v) => rows.set(k, v),
      };
      const before = rows.get('asbuildo_sess_inactive');
      const db = createMeasurementMediaAdapter();
      forgetLocalMedia();
      let error = '';
      try {
        await migrateLegacyMediaStorage(store, {
          ...db,
          putLegacyAsset: () => {
            throw new Error('QuotaExceededError');
          },
        });
      } catch (e) {
        error = e.message;
      }
      const preserved = rows.get('asbuildo_sess_inactive') === before;
      await migrateLegacyMediaStorage(store, db);
      const bytesRemoved =
        !rows.get('asbuildo_sess_inactive').includes('data:image/') &&
        !rows.get('asbuildo_snapshots_v1').includes('data:image/');
      forgetLocalMedia();
      await migrateLegacyMediaStorage(store, db);
      const loaded = hydrateSession(JSON.parse(rows.get('asbuildo_sess_inactive'))),
        backup = buildSessionFile(loaded, { includePhoto: true });
      const snapshot = restoreLocalMedia(JSON.parse(rows.get('asbuildo_snapshots_v1')));
      return {
        error,
        preserved,
        bytesRemoved,
        originalSame: loaded.widePhotos[0].dataUrl === src,
        backupSame: backup.session.widePhotos[0].dataUrl === src,
        snapshotSame: snapshot.items[0].session.widePhotos[0].dataUrl === src,
        foreignSame: rows.get('foreign') === before,
      };
    });
    assert.match(result.error, /Quota/);
    for (const [key, value] of Object.entries(result))
      if (key !== 'error') assert.equal(value, true, key);
  } finally {
    await page.close();
  }
});
test('missing IndexedDB original does not block boot or wipe stored measures', async () => {
  const page = await browser.newPage();
  try {
    await page.goto(origin);
    const result = await page.evaluate(async () => {
      const { migrateLegacyMediaStorage, prepareLegacyMedia } =
        await import('/js/app/adapters/legacyMediaAdapter.js');
      const { createMeasurementMediaAdapter } =
        await import('/js/app/adapters/measurementMediaAdapter.js');
      const { forgetLocalMedia } = await import('/js/domain/localMediaCodec.js');
      const { hydrateSession } = await import('/js/domain/session.js');
      const id = 'sha_' + 'b'.repeat(64);
      const ref = 'asbuildo-media-v1:' + id;
      const body = {
        id: 'sess_missing_photo',
        roomName: 'Suíte',
        measures: { wall_1_length: { asBuiltMm: 3120, status: 'ok' } },
        widePhotos: [{ id: 'wide_1', dataUrl: ref, fileName: 'campo.png' }],
      };
      const rows = new Map([['asbuildo_sess_missing', JSON.stringify(body)]]);
      const store = {
        get length() {
          return rows.size;
        },
        key: (i) => [...rows.keys()][i],
        getItem: (k) => rows.get(k) || null,
        setItem: (k, v) => rows.set(k, v),
      };
      forgetLocalMedia();
      const prepared = await prepareLegacyMedia(JSON.parse(rows.get('asbuildo_sess_missing')), {
        getAsset: async () => null,
      });
      const migrated = await migrateLegacyMediaStorage(store, createMeasurementMediaAdapter());
      const loaded = hydrateSession(JSON.parse(rows.get('asbuildo_sess_missing')));
      return {
        preparedMissing: prepared.missing,
        migratedMissing: migrated.missing,
        stored: rows.get('asbuildo_sess_missing'),
        roomName: loaded.roomName,
        asBuilt: loaded.measures.wall_1_length.asBuiltMm,
        photos: loaded.widePhotos.length,
      };
    });
    assert.deepEqual(result.preparedMissing, ['sha_' + 'b'.repeat(64)]);
    assert.ok(result.migratedMissing.includes('sha_' + 'b'.repeat(64)));
    assert.match(result.stored, /asbuildo-media-v1:/);
    assert.equal(result.roomName, 'Suíte');
    assert.equal(result.asBuilt, 3120);
    assert.equal(result.photos, 1);
  } finally {
    await page.close();
  }
});
test(
  'four wall corners, calibrated height, lens/HDR, comparison and library flags work on a phone',
  { timeout: 60000 },
  async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } }),
      errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.goto(origin);
      await page.evaluate(async () => {
        const { createSession, recordTripleMeasure } = await import('/js/domain/session.js');
        const { createPhotoOverlay, calibrateWallPlane } =
          await import('/js/domain/photoOverlay.js');
        const { openPhotoOverlayEditor } = await import('/js/ui/photoOverlayEditor.js');
        const c = document.createElement('canvas');
        c.width = 800;
        c.height = 600;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#555';
        ctx.fillRect(0, 0, 800, 600);
        ctx.strokeStyle = 'white';
        ctx.strokeRect(80, 60, 640, 480);
        const src = c.toDataURL();
        let s = createSession();
        for (const [id, mm] of [
          ['wall_1_length', 4000],
          ['ceiling_wall_mid_1', 2800],
        ])
          s = recordTripleMeasure(s, id, mm, mm, mm).session;
        s.photoOverlays = {
          original: calibrateWallPlane(
            createPhotoOverlay('original', 800, 600, 'device'),
            [
              { u: 0.1, v: 0.9 },
              { u: 0.9, v: 0.9 },
              { u: 0.9, v: 0.1 },
              { u: 0.1, v: 0.1 },
            ],
            'wall_1',
            'wall_1_length',
            4000,
            'ceiling_wall_mid_1',
            2800
          ),
        };
        const opts = {
          imageId: 'croqui',
          src,
          originalSrc: src,
          originalImageId: 'original',
          writerId: 'device',
          getSession: () => s,
          saveSession: (next) => {
            s = next;
            return { ok: true };
          },
        };
        window.extendedPhoto = { get: () => s, src, open: () => openPhotoOverlayEditor(opts) };
        await window.extendedPhoto.open();
      });
      const editor = page.locator('.photo-overlay-editor');
      await editor.getByRole('combobox', { name: 'Associar parede' }).selectOption('wall_1');
      await editor.getByRole('button', { name: 'Calibrar parede · 4 cantos', exact: true }).click();
      async function tap(u, v) {
        const p = await page.evaluate(
          ({ u, v }) => {
            const svg = document.querySelector('[aria-label="Imagem com anotações vetoriais"]');
            const p = new globalThis.DOMPoint(u * 800, v * 600).matrixTransform(svg.getScreenCTM());
            return { x: p.x, y: p.y };
          },
          { u, v }
        );
        await page.mouse.click(p.x, p.y);
      }
      for (const [u, v] of [
        [0.1, 0.9],
        [0.9, 0.9],
        [0.9, 0.1],
        [0.1, 0.1],
      ])
        await tap(u, v);
      await page.waitForFunction(
        () => window.extendedPhoto.get().photoOverlays.croqui.calibration?.kind === 'wall-plane'
      );
      await editor.getByRole('button', { name: 'Pino de ponto', exact: true }).click();
      await tap(0.5, 0.5);
      await page.waitForFunction(
        () => Object.keys(window.extendedPhoto.get().surveyPoints).length === 1
      );
      const point = await page.evaluate(
        () => Object.values(window.extendedPhoto.get().surveyPoints)[0]
      );
      assert.equal(point.x, 2000);
      assert.equal(point.y, 1400);
      assert.equal(point.accepted, false);
      await editor.getByRole('button', { name: 'Alinhar pelas calibrações', exact: true }).click();
      assert.match(await editor.locator('.po-status').textContent(), /Alinhamento geométrico/);
      await editor
        .getByRole('combobox', { name: 'Comparador Original e Croqui' })
        .selectOption('side');
      assert.equal(
        await editor.locator('[aria-label="Original para comparação"]').isVisible(),
        true
      );
      await page.screenshot({ path: testScreenshotPath('artifacts/parede-comparador-mobile.png') });
      await editor.locator('.po-adjustments > summary').click();
      const lens = editor.getByRole('slider', { name: 'Curvatura da lente', exact: true });
      await lens.fill('0.2');
      await lens.dispatchEvent('change');
      await page.waitForFunction(
        () => window.extendedPhoto.get().photoOverlays.croqui.lens?.k1 === 0.2
      );
      assert.equal(
        await page.evaluate(() => window.extendedPhoto.get().photoOverlays.croqui.calibration),
        null
      );
      const exposure = editor.getByRole('slider', { name: 'Exposição (EV)', exact: true });
      await exposure.fill('0.5');
      await exposure.dispatchEvent('change');
      await page.waitForFunction(
        () => window.extendedPhoto.get().photoOverlays.croqui.tone?.exposure === 0.5
      );
      await editor.locator('.po-manage > summary').click();
      await editor.getByRole('button', { name: 'Favorita', exact: true }).click();
      await editor
        .getByRole('button', { name: 'Excluir dos próximos envios para a nuvem', exact: true })
        .click();
      assert.equal(
        await page.evaluate(
          () => window.extendedPhoto.get().photoOverlays.croqui.library.syncExcluded
        ),
        true
      );
      await editor.getByRole('button', { name: 'Concluir', exact: true }).click();
      await page.evaluate(() => window.extendedPhoto.open());
      assert.equal(
        await page.evaluate(() => window.extendedPhoto.get().photoOverlays.croqui.library.favorite),
        true
      );
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  }
);
test('lens and HDR preview/export agree and do not mutate source pixels', async () => {
  const page = await browser.newPage();
  try {
    await page.goto(origin);
    const result = await page.evaluate(async () => {
      const { adjustPhotoCanvas } = await import('/js/ui/photoAdjustments.js');
      const { composePhotoOverlayCanvas } = await import('/js/ui/photoOverlayExport.js');
      const { createPhotoOverlay } = await import('/js/domain/photoOverlay.js');
      const c = document.createElement('canvas');
      c.width = 120;
      c.height = 80;
      const x = c.getContext('2d');
      x.fillStyle = '#555';
      x.fillRect(0, 0, 120, 80);
      x.fillStyle = 'red';
      x.fillRect(10, 10, 15, 15);
      const before = c.toDataURL();
      const o = {
        ...createPhotoOverlay('pixels', 120, 80, 'device'),
        lens: { model: 'radial-v1', k1: 0.3, k2: 0.05 },
        tone: { exposure: 0.5, shadows: 0.3, highlights: 0.2 },
      };
      const preview = adjustPhotoCanvas(c, o),
        exp = composePhotoOverlayCanvas(c, o);
      return {
        same: preview.toDataURL() === exp.toDataURL(),
        unchanged: before === c.toDataURL(),
        changed: before !== preview.toDataURL(),
      };
    });
    assert.deepEqual(result, { same: true, unchanged: true, changed: true });
  } finally {
    await page.close();
  }
});
