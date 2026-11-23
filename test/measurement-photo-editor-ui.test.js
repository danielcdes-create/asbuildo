import { after, before, test } from 'node:test';
import { testScreenshotPath } from './helpers/screenshotPath.js';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

let sharedServer = null;
let sharedBrowser = null;
let sharedOrigin = '';

before(async () => {
  sharedServer = createAsbuildoServer();
  await new Promise((resolve) => sharedServer.listen(0, '127.0.0.1', resolve));
  sharedOrigin = `http://127.0.0.1:${sharedServer.address().port}/`;
  sharedBrowser = await chromium.launch({ headless: true });
});

after(async () => {
  if (sharedBrowser) await sharedBrowser.close();
  if (sharedServer?.listening) await new Promise((resolve) => sharedServer.close(resolve));
});

async function fixture(run, options = {}) {
  const context = await sharedBrowser.newContext({
    viewport: options.viewport || { width: 390, height: 844 },
    hasTouch: true,
    serviceWorkers: 'block',
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/js/app.js', (route) =>
      route.fulfill({ contentType: 'application/javascript', body: '' })
    );
    await page.goto(sharedOrigin);
    await page.evaluate(async (opts) => {
      const { createSession, recordTripleMeasure } = await import('/js/domain/session.js');
      const { beginSurveyProject, projectSteps } = await import('/js/domain/surveyProjects.js');
      const { createMeasurementPhotoController } =
        await import('/js/app/controllers/measurementPhotoController.js');
      const { openMeasurementPhotoEditor } = await import('/js/ui/measurementPhotoEditor.js');
      const { composeMeasurementPhoto, downloadMeasurementBlob, buildMeasurementPhotoBackup } =
        await import('/js/app/adapters/measurementPhotoExportAdapter.js');
      window.editorIo = { downloads: 0, lastName: '' };
      let session = createSession({ profileId: 'essential' });
      session.settings.locale = opts.locale || 'pt-BR';
      let captureMeasureId = 'wall_1_length';
      if (opts.projectKind) {
        session = beginSurveyProject(session, opts.projectKind, opts.projectName || 'Nicho teste');
        const steps = projectSteps(session);
        captureMeasureId = steps[0].id;
        for (const step of steps.slice(0, 3))
          session = recordTripleMeasure(session, step.id, 1200, 1200, 1200).session;
      } else if (opts.valid !== false) {
        session = recordTripleMeasure(session, 'wall_1_length', 2383, 2383, 2383).session;
        session = recordTripleMeasure(session, 'wall_2_length', 1979, 1979, 1979).session;
      }
      const controller = createMeasurementPhotoController({
        getSession: () => session,
        saveSession: (next) => {
          session = next;
          return { ok: true };
        },
      });
      const canvas = document.createElement('canvas');
      canvas.width = 1000;
      canvas.height = 700;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#eeeeee';
      ctx.fillRect(0, 0, 1000, 700);
      ctx.strokeRect(80, 60, 820, 560);
      const photoId = await controller.capture({
        sessionId: session.id,
        measureId: captureMeasureId,
        dataUrl: canvas.toDataURL(),
        fileName: 'parede.png',
      });
      const open = () =>
        openMeasurementPhotoEditor({
          photoId,
          getSession: () => session,
          controller,
          onCorrectMeasure: (id) => (window.correctedMeasureId = id),
          onCompose: composeMeasurementPhoto,
          onBuildBackup: buildMeasurementPhotoBackup,
          onDownload: (blob, name) => {
            window.editorIo.downloads += 1;
            window.editorIo.lastName = name;
            return downloadMeasurementBlob(blob, name);
          },
        });
      const editor = await open();
      window.editorTest = { getSession: () => session, controller, photoId, editor, open };
      window.editorTest.addSketch = async () => {
        const { inspectMeasurementBlob } =
          await import('/js/app/adapters/measurementMediaAdapter.js');
        const { nextPhotoVersion } = await import('/js/domain/photoDimensionMerge.js');
        const original =
          session.measurementPhotoAssets[session.measurementPhotos[photoId].originalAssetId];
        ctx.fillStyle = '#bcddee';
        ctx.fillRect(0, 0, 1000, 700);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        const asset = {
          ...(await inspectMeasurementBlob(blob)),
          id: 'ma_sketch_test',
          photoId,
          kind: 'imagine',
          createdAt: new Date().toISOString(),
          generation: {
            requestId: 'req_sketch_test',
            sourceAssetId: original.id,
            sourceSha256: original.sha256,
            provider: 'xai',
            modelRequested: 'grok-imagine-image',
            modelReturned: null,
            promptVersion: 'measurement-line-drawing-v1',
          },
        };
        await controller.media.putAsset(session.id, asset, blob);
        const photo = session.measurementPhotos[photoId];
        await controller.save({
          ...session,
          measurementPhotoAssets: { ...session.measurementPhotoAssets, [asset.id]: asset },
          measurementPhotos: {
            ...session.measurementPhotos,
            [photoId]: {
              ...photo,
              baseIds: [...photo.baseIds, asset.id],
              version: nextPhotoVersion(photo.version, controller.writerId, 'op_sketch_test'),
            },
          },
        });
        editor.refresh();
        return asset.id;
      };
    }, options);
    await run(page);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}
const button = (page, label) =>
  page.locator(`.measurement-photo-editor button[data-action-label="${label}"]`);
async function dimension(page, index = 0) {
  return page.evaluate(
    (i) =>
      Object.values(window.editorTest.getSession().photoDimensions).filter((d) => !d.deleted)[i],
    index
  );
}
async function point(page, u, v) {
  await page.locator('.measurement-photo-stage').scrollIntoViewIfNeeded();
  return page.evaluate(
    ({ u, v }) => {
      const svg = document.querySelector('.measurement-photo-stage svg');
      const p = new window.DOMPoint(u * 1000, v * 700).matrixTransform(svg.getScreenCTM());
      return { x: p.x, y: p.y };
    },
    { u, v }
  );
}
async function drag(page, from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  await page.waitForFunction(
    () => document.querySelector('[data-action-label="Fechar"]').disabled === false
  );
}

test('foto sem leituras: explica bloqueio e oferece coleta; controles visíveis em português e inglês', async () => {
  for (const locale of ['pt-BR', 'en-US'])
    await fixture(
      async (page) => {
        assert.equal(await button(page, 'Fechar').isVisible(), true);
        assert.equal(
          await page.locator('.measurement-photo-chooser select').first().isVisible(),
          true
        );
        assert.equal(await button(page, 'Adicionar cota').isDisabled(), true);
        assert.equal(await button(page, 'Confirmar posição').isVisible(), false);
        assert.match(
          await page.locator('.measurement-photo-guidance').textContent(),
          locale === 'pt-BR' ? /medidas validadas/ : /validated measurements/
        );
        await button(page, 'Coletar/validar medida').click();
        assert.equal(await page.evaluate(() => window.correctedMeasureId), 'wall_1_length');
        assert.equal(await page.locator('dialog[open]').count(), 0);
      },
      { valid: false, locale }
    );
});

test('após confirmar a primeira cota, adiciona outra medida na mesma foto e exclui só a selecionada', async () =>
  fixture(async (page) => {
    await page
      .getByRole('combobox', { name: 'Medida para adicionar', exact: true })
      .selectOption('wall_1_length');
    await button(page, 'Adicionar cota').click();
    await page.waitForFunction(
      () => Object.keys(window.editorTest.getSession().photoDimensions).length === 1
    );
    await button(page, 'Confirmar posição').click();
    await page.getByRole('button', { name: 'Posição confirmada', exact: true }).waitFor();
    assert.equal(await button(page, 'Adicionar cota').isDisabled(), false);
    assert.equal(await button(page, 'Adicionar cota').isVisible(), true);
    assert.match(
      await page.locator('.measurement-photo-guidance').textContent(),
      /adicionar outra cota/i
    );
    await page
      .getByRole('combobox', { name: 'Medida para adicionar', exact: true })
      .selectOption('wall_2_length');
    await button(page, 'Adicionar cota').click();
    await page.waitForFunction(
      () =>
        Object.values(window.editorTest.getSession().photoDimensions).filter((d) => !d.deleted)
          .length === 2
    );
    assert.equal(await page.locator('[data-dimension]').count(), 2);
    const listed = page.locator('.measurement-photo-list button');
    assert.equal(await listed.count(), 2);
    const before = await page.evaluate(() => {
      const s = window.editorTest.getSession();
      const live = Object.values(s.photoDimensions).filter(
        (d) => !d.deleted && d.photoId === window.editorTest.photoId
      );
      const byMeasure = Object.fromEntries(live.map((d) => [d.binding.measureId, d]));
      return {
        order: live.map((d) => d.binding.measureId),
        wall1: s.measures.wall_1_length.asBuiltMm,
        wall2: s.measures.wall_2_length.asBuiltMm,
        bound1:
          s.measures[byMeasure.wall_1_length.binding.measureId][
            byMeasure.wall_1_length.binding.valueKind === 'safe' ? 'safeMm' : 'asBuiltMm'
          ],
        bound2:
          s.measures[byMeasure.wall_2_length.binding.measureId][
            byMeasure.wall_2_length.binding.valueKind === 'safe' ? 'safeMm' : 'asBuiltMm'
          ],
      };
    });
    assert.equal(before.order.includes('wall_1_length'), true);
    assert.equal(before.order.includes('wall_2_length'), true);
    assert.equal(before.bound1, before.wall1);
    assert.equal(before.bound2, before.wall2);
    await listed.nth(before.order.indexOf('wall_1_length')).click();
    await button(page, 'Excluir cota').click();
    await page.waitForFunction(
      () =>
        Object.values(window.editorTest.getSession().photoDimensions).filter((d) => !d.deleted)
          .length === 1
    );
    const after = await page.evaluate(() => {
      const s = window.editorTest.getSession();
      const live = Object.values(s.photoDimensions).filter((d) => !d.deleted);
      return {
        live: live.map((d) => d.binding.measureId),
        wall1: s.measures.wall_1_length.asBuiltMm,
        wall2: s.measures.wall_2_length.asBuiltMm,
        photoDeleted: s.measurementPhotos[window.editorTest.photoId].deleted,
        addDisabled: document.querySelector('[data-action-label="Adicionar cota"]').disabled,
      };
    });
    assert.deepEqual(after.live, ['wall_2_length']);
    assert.equal(after.wall1, before.wall1);
    assert.equal(after.wall2, before.wall2);
    assert.equal(after.photoDeleted, false);
    assert.equal(after.addDisabled, false);
    assert.equal(await page.locator('[data-dimension]').count(), 1);
    assert.equal(await button(page, 'Adicionar cota').isDisabled(), false);
  }));

test('criação por controles, pontas por toque, arraste, teclado, confirmar, excluir e desfazer', async () =>
  fixture(async (page) => {
    await page
      .getByRole('combobox', { name: 'Medida para adicionar', exact: true })
      .selectOption('wall_1_length');
    await button(page, 'Adicionar cota').click();
    await page.waitForFunction(
      () => Object.keys(window.editorTest.getSession().photoDimensions).length === 1
    );
    let d = await dimension(page);
    const baseId = Object.keys(d.placementsByBaseId)[0];
    await drag(page, await point(page, 0.2, 0.5), await point(page, 0.1, 0.25));
    d = await dimension(page);
    assert.ok(Math.abs(d.placementsByBaseId[baseId].a.u - 0.1) < 0.015);
    await button(page, 'Marcar 2 pontos').click();
    let p = await point(page, 0.15, 0.3);
    await page.touchscreen.tap(p.x, p.y);
    p = await point(page, 0.85, 0.7);
    await page.touchscreen.tap(p.x, p.y);
    await button(page, 'Confirmar posição').click();
    d = await dimension(page);
    assert.equal(d.placementsByBaseId[baseId].confirmed, true);
    assert.ok(Math.abs(d.placementsByBaseId[baseId].b.u - 0.85) < 0.015);
    const a = page.locator('[data-dimension] [data-handle="a"]');
    await a.focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(
      () =>
        !Object.values(window.editorTest.getSession().photoDimensions)[0].placementsByBaseId[
          Object.keys(
            Object.values(window.editorTest.getSession().photoDimensions)[0].placementsByBaseId
          )[0]
        ].confirmed
    );
    await button(page, 'Mover texto').click();
    await drag(page, await point(page, 0.5, 0.5), await point(page, 0.5, 0.4));
    d = await dimension(page);
    assert.ok(d.placementsByBaseId[baseId].labelPosition);
    await button(page, 'Confirmar posição').click();
    await button(page, 'Duplicar').click();
    await page.waitForFunction(
      () =>
        Object.values(window.editorTest.getSession().photoDimensions).filter((d) => !d.deleted)
          .length === 2
    );
    const duplicate = await dimension(page, 1);
    assert.notDeepEqual(duplicate.placementsByBaseId[baseId].a, d.placementsByBaseId[baseId].a);
    await button(page, 'Excluir cota').click();
    await button(page, 'Desfazer').click();
    assert.equal(
      await page.evaluate(
        () =>
          Object.values(window.editorTest.getSession().photoDimensions).filter((d) => !d.deleted)
            .length
      ),
      2
    );
    await button(page, 'Refazer').click();
    assert.equal(
      await page.evaluate(
        () =>
          Object.values(window.editorTest.getSession().photoDimensions).filter((d) => !d.deleted)
            .length
      ),
      1
    );
    await page.screenshot({
      path: testScreenshotPath('artifacts/editor-cotas-mobile-revisado.png'),
    });
    await button(page, 'Fechar').click();
    await page.evaluate(() => window.editorTest.open());
    assert.equal((await dimension(page)).id, d.id);
  }));

test('croqui visualizado recebe cotas próprias e exportação usa o fundo que está aberto', async () =>
  fixture(
    async (page) => {
      await button(page, 'Adicionar cota').click();
      const original = await dimension(page);
      const originalBase = Object.keys(original.placementsByBaseId)[0];
      const sketchId = await page.evaluate(() => window.editorTest.addSketch());
      await page.locator('.measurement-photo-options summary').click();
      await page
        .getByRole('combobox', { name: 'Original ou croqui', exact: true })
        .selectOption(sketchId);
      await button(page, 'Posicionar nesta imagem').click();
      await button(page, 'Confirmar posição').click();
      assert.equal(
        await page.evaluate(
          () =>
            window.editorTest.getSession().measurementPhotos[window.editorTest.photoId].activeBaseId
        ),
        originalBase
      );
      await page
        .getByRole('combobox', { name: 'Medida para adicionar', exact: true })
        .selectOption('wall_2_length');
      await button(page, 'Adicionar cota').click();
      await button(page, 'Confirmar posição').click();
      const second = await dimension(page, 1);
      assert.deepEqual(Object.keys(second.placementsByBaseId), [sketchId]);
      const exported = await page.evaluate(async (id) => {
        const { composeMeasurementPhoto } =
          await import('/js/app/adapters/measurementPhotoExportAdapter.js');
        const { getSession, photoId, controller } = window.editorTest;
        const blob = await composeMeasurementPhoto(getSession(), photoId, controller.media, {
          baseId: id,
        });
        const img = await window.createImageBitmap(blob);
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        return { type: blob.type, pixel: [...ctx.getImageData(5, 5, 1, 1).data] };
      }, sketchId);
      assert.equal(exported.type, 'image/png');
      assert.deepEqual(exported.pixel, [188, 221, 238, 255]);
      await page
        .getByRole('combobox', { name: 'Original ou croqui', exact: true })
        .selectOption(originalBase);
      assert.deepEqual(
        (await dimension(page)).placementsByBaseId[originalBase],
        original.placementsByBaseId[originalBase]
      );
    },
    { viewport: { width: 1100, height: 850 } }
  ));

test('confirmar informa sucesso junto ao botão, permite concluir e preserva a confirmação ao reabrir', async () =>
  fixture(async (page) => {
    await button(page, 'Adicionar cota').click();
    await page.evaluate(() => {
      const c = window.editorTest.controller;
      const save = c.save.bind(c);
      c.save = async () => {
        throw new Error('Falha de gravação de teste');
      };
      window.editorTest.restoreSave = () => {
        c.save = save;
      };
    });
    await button(page, 'Confirmar posição').click();
    await page.getByRole('status').filter({ hasText: 'Falha de gravação de teste' }).waitFor();
    assert.equal(Object.values((await dimension(page)).placementsByBaseId)[0].confirmed, false);
    assert.equal(await button(page, 'Confirmar posição').isEnabled(), true);
    await page.evaluate(() => window.editorTest.restoreSave());
    await button(page, 'Confirmar posição').click();
    await page.getByRole('button', { name: 'Posição confirmada', exact: true }).waitFor();
    assert.equal(await button(page, 'Confirmar posição').isDisabled(), true);
    assert.match(
      await page.locator('.measurement-photo-editor [role="status"]').textContent(),
      /confirmada e salva/
    );
    await button(page, 'Concluir edição').click();
    assert.equal(await page.locator('dialog[open]').count(), 0);
    await page.evaluate(() => window.editorTest.open());
    assert.equal(Object.values((await dimension(page)).placementsByBaseId)[0].confirmed, true);
    assert.equal(await button(page, 'Confirmar posição').textContent(), 'Posição confirmada');
  }));

test('nicho confirmado preenche o seletor e permite cotar', async () =>
  fixture(
    async (page) => {
      const selector = page.getByRole('combobox', { name: 'Medida para adicionar', exact: true });
      const ids = await selector
        .locator('option')
        .evaluateAll((opts) => opts.map((o) => o.value).filter(Boolean));
      assert.ok(ids.length >= 3);
      assert.equal(
        ids.every((id) => id.startsWith('target_')),
        true
      );
      assert.equal(await button(page, 'Adicionar cota').isDisabled(), false);
      assert.equal(await button(page, 'Coletar/validar medida').isHidden(), true);
      await selector.selectOption(ids[0]);
      await button(page, 'Adicionar cota').click();
      await page.waitForFunction(
        () => Object.keys(window.editorTest.getSession().photoDimensions).length === 1
      );
      await button(page, 'Confirmar posição').click();
      await page.getByRole('button', { name: 'Posição confirmada', exact: true }).waitFor();
    },
    { projectKind: 'niche' }
  ));

test('painel de arquivos: exclusão pede confirmação e export deixa atalho de guardar', async () =>
  fixture(async (page) => {
    await page.locator('.measurement-photo-options summary').click();
    assert.equal(await button(page, 'Usar este fundo').isDisabled(), true);
    assert.equal(await button(page, 'Excluir versão do croqui').isDisabled(), true);
    assert.equal(await button(page, 'Anotar / recortar / calibrar').isEnabled(), true);
    await button(page, 'Excluir foto do cômodo').click();
    await page.locator('dialog.app-modal[open] [data-modal-action="cancel"]').click();
    assert.equal(await page.locator('dialog.measurement-photo-editor').count(), 1);
    await button(page, 'Adicionar cota').click();
    await page.waitForFunction(
      () => Object.keys(window.editorTest.getSession().photoDimensions).length === 1
    );
    await button(page, 'Confirmar posição').click();
    await page.getByRole('button', { name: 'Posição confirmada', exact: true }).waitFor();
    await button(page, 'Baixar imagem cotada').click();
    const save = page.locator('a.measurement-photo-save');
    await save.waitFor();
    assert.match(await save.getAttribute('download'), /foto_cotada\.png/);
    assert.match(await save.textContent(), /Toque para guardar/);
    assert.equal(await page.evaluate(() => window.editorIo.downloads), 1);
    assert.match(await page.evaluate(() => window.editorIo.lastName), /foto_cotada\.png/);
  }));

test('editor inicia no topo ao abrir ou trocar a imagem e preserva a posição ao atualizar', async () => {
  for (const width of [390, 1280])
    await fixture(
      async (page) => {
        const editor = page.locator('.measurement-photo-editor');
        assert.equal(await editor.evaluate((el) => el.scrollTop), 0);
        const sketchId = await page.evaluate(() => window.editorTest.addSketch());
        await page.locator('.measurement-photo-options summary').click();
        const previous = await editor.evaluate((el) => {
          el.scrollTop = el.scrollHeight;
          return el.scrollTop;
        });
        assert.ok(previous > 0);
        await page.evaluate(() => window.editorTest.editor.refresh());
        assert.equal(
          await editor.evaluate((el) => el.scrollTop),
          previous,
          'atualizar a mesma imagem mantém posição'
        );
        await page
          .getByRole('combobox', { name: 'Original ou croqui', exact: true })
          .selectOption(sketchId);
        await page.waitForFunction(
          () => !document.querySelector('[data-action-label="Fechar"]').disabled
        );
        assert.equal(await editor.evaluate((el) => el.scrollTop), 0, 'outra imagem começa no topo');
        await editor.evaluate((el) => {
          el.scrollTop = el.scrollHeight;
        });
        await page.evaluate(async () => {
          window.editorTest.editor.close();
          window.editorTest.editor = await window.editorTest.open();
        });
        assert.equal(await editor.evaluate((el) => el.scrollTop), 0, 'reabertura começa no topo');
      },
      { viewport: { width, height: 500 } }
    );
});
