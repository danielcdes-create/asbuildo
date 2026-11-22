import { test } from 'node:test';
import { testScreenshotPath } from './helpers/screenshotPath.js';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

test('navegação real isola paredes, mensagens, voz atrasada e foto concluída noutra etapa', async () => {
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
    assert.equal(await page.inputValue('#r1'), '4111');
    await page.evaluate(() => {
      const msg = document.getElementById('measure-msg');
      msg.textContent = 'Resultado da PAREDE ANTERIOR 4111';
      msg.classList.remove('hidden');
      const laser = document.getElementById('laser-reading-msg');
      laser.textContent = 'Leitura antiga 4111';
      laser.classList.remove('hidden');
      window.navigationTest.ctx.store.setState({
        proActiveCreationQueue: ['pro_wall_1_length'],
        proPendingAction: { kind: 'turn', wallItemId: 'prow_1' },
      });
      window.navigationTest.ui.openGuideAtStepId('pro_wall_2_length');
    });
    assert.equal(await page.inputValue('#r1'), '3222');
    assert.match(await page.textContent('#step-counter'), /Parede 2/);
    assert.equal(await page.locator('#measure-msg').isVisible(), false);
    assert.equal(
      await page.evaluate(() => window.navigationTest.ctx.store.getState().proActiveCreationQueue),
      null
    );
    assert.equal(await page.locator('#laser-reading-msg').isVisible(), false);
    await page.click('#btn-back-to-list');
    assert.match(await page.textContent('#pro-picker-heading'), /Parede 2/);
    await page.evaluate(() => window.navigationTest.ui.openGuideAtStepId('pro_wall_1_length'));
    await page.evaluate(async () => {
      const { grantVoiceCloudConsent } = await import('/js/domain/privacy.js');
      grantVoiceCloudConsent();
      window.SpeechRecognition = class {
        start() {
          window.lateRecognition = this;
        }
        abort() {
          this.aborted = true;
        }
      };
      document.getElementById('btn-voice-reading').classList.remove('hidden');
    });
    await page.click('#btn-voice-reading');
    await page.evaluate(() => {
      window.navigationTest.ui.openGuideAtStepId('pro_wall_2_length');
      window.lateRecognition.onresult({ results: [[{ transcript: '9999' }]] });
    });
    assert.equal(await page.locator('#btn-voice-confirm').isVisible(), false);
    assert.equal(await page.locator('#voice-reading-msg').isVisible(), false);
    assert.equal(await page.inputValue('#r1'), '3222');
    // Delay the actual image read while the user opens another measure.
    await page.evaluate(() => {
      window.navigationTest.ui.openGuideAtStepId('pro_wall_1_length');
      const NativeReader = window.FileReader;
      window.FileReader = class extends NativeReader {
        readAsDataURL(file) {
          if (file.name === 'atrasada.png') window.releasePhoto = () => super.readAsDataURL(file);
          else super.readAsDataURL(file);
        }
      };
    });
    const uploadPng = Buffer.from(
      await page.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = 100;
        c.height = 80;
        c.getContext('2d').fillRect(10, 10, 60, 40);
        return c.toDataURL('image/png').split(',')[1];
      }),
      'base64'
    );
    const chooserPromise = page.waitForEvent('filechooser');
    await page.click('#btn-step-photo-gallery');
    const chooser = await chooserPromise;
    await chooser.setFiles({ name: 'atrasada.png', mimeType: 'image/png', buffer: uploadPng });
    await page.waitForFunction(() => window.releasePhoto);
    await page.evaluate(() => {
      window.navigationTest.ui.openGuideAtStepId('pro_wall_2_length');
      window.releasePhoto();
    });
    await page.waitForFunction(
      () =>
        window.navigationTest.ctx.store.getState().session.measures.pro_wall_1_length.attachments
          ?.length === 1
    );
    assert.match(await page.textContent('#step-photo-gallery'), /Nenhuma foto nesta etapa/);
    assert.equal(await page.locator('#measure-msg').isVisible(), false);
    await page.locator('[data-recover-photos]').click();
    await page.waitForFunction(() => !document.querySelector('[data-recover-photos]').disabled);
    assert.match(await page.textContent('#step-photo-gallery'), /Nenhuma foto nesta etapa/);
    // Same canonical measure IDs in another room must not keep A's form/queue/result.
    await page.evaluate(() => {
      const { ctx, ui, fixture } = window.navigationTest;
      document.getElementById('slope-L').value = '8888';
      document.getElementById('slope-dir').value = 'Parede antiga';
      document.getElementById('signature-signer-name').value = 'Pessoa do ambiente A';
      const b = {
        ...fixture,
        id: window.crypto.randomUUID(),
        roomName: 'Ambiente B',
        basicDescription: 'Ambiente B',
        measures: {},
        currentStepId: 'pro_wall_2_length',
        stage: 'guided_measure',
      };
      ctx.store.setState({ session: b });
      ui.setStageVisibility();
      ui.openGuideAtStepId('pro_wall_2_length');
    });
    assert.equal(await page.inputValue('#r1'), '');
    assert.equal(await page.inputValue('#slope-L'), '');
    assert.equal(await page.inputValue('#signature-signer-name'), '');
    assert.equal(await page.locator('#final-box').isVisible(), false);
    assert.equal(await page.locator('#measure-msg').isVisible(), false);
    assert.match(await page.textContent('#step-photo-gallery'), /Nenhuma foto nesta etapa/);
    assert.equal(
      await page.evaluate(() => window.navigationTest.ctx.store.getState().proPendingAction),
      null
    );
    for (const mode of ['pro']) {
      await page.evaluate(async (mode) => {
        const { createSession, setWidePhoto, recordTripleMeasure } =
          await import('/js/domain/session.js');
        let session = setWidePhoto(
          createSession({ profileId: 'generic' }),
          window.navigationTest.fixture.widePhotos[0].dataUrl
        );
        session = recordTripleMeasure(session, 'wall_1_length', 2555, 2555, 2555).session;
        session = { ...session, guideViewMode: 'pro', basicDescription: mode, stage: 'intake' };
        window.navigationTest.ctx.store.setState({ session });
        window.navigationTest.ui.openGuideAtStepId('wall_1_length');
      }, mode);
      assert.equal(await page.inputValue('#r1'), '2555');
      await page.evaluate(() => window.navigationTest.ui.openGuideAtStepId('setup_datum'));
      assert.equal(await page.locator('#measure-form').isVisible(), false);
      assert.equal(await page.locator('#final-box').isVisible(), false);
      await page.fill('#free-notes', 'Nota exclusiva da preparação');
      await page.evaluate(() => window.navigationTest.ui.openGuideAtStepId('pillar_1_width'));
      assert.equal(await page.inputValue('#r1'), '');
      assert.equal(await page.inputValue('#measure-notes'), '');
      assert.equal(
        await page.evaluate(
          () => window.navigationTest.ctx.store.getState().session.measures.setup_datum.notes
        ),
        'Nota exclusiva da preparação'
      );
      assert.match(await page.textContent('#step-title'), /Pilar 1/);
    }
    await page.screenshot({
      path: testScreenshotPath('artifacts/navegacao-contexto-isolado.png'),
      fullPage: true,
    });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
});

test('gravação da foto após journal não restaura rota nem sobrescreve leituras editadas durante o await', async () => {
  const server = createAsbuildoServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.route('**/js/app.js', (r) =>
      r.fulfill({ contentType: 'application/javascript', body: '' })
    );
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    const result = await page.evaluate(async () => {
      const { createSession, recordTripleMeasure } = await import('/js/domain/session.js');
      const { createMeasurementPhotoController } =
        await import('/js/app/controllers/measurementPhotoController.js');
      let session = recordTripleMeasure(createSession(), 'wall_1_length', 3000, 3000, 3000).session;
      session = { ...session, stage: 'guided_measure', currentStepId: 'wall_1_length' };
      let notify, release;
      const blocked = new Promise((r) => {
        notify = r;
      });
      const resume = new Promise((r) => {
        release = r;
      });
      const media = {
        putAsset: async () => {},
        putJournal: async (journal) => {
          if (journal.photo) {
            notify();
            await resume;
          }
        },
      };
      const controller = createMeasurementPhotoController({
        getSession: () => session,
        saveSession: (s) => {
          session = s;
          return { ok: true };
        },
        media,
      });
      const c = document.createElement('canvas');
      c.width = 100;
      c.height = 80;
      const pending = controller.capture({
        sessionId: session.id,
        measureId: 'wall_1_length',
        dataUrl: c.toDataURL('image/png'),
        fileName: 'race.png',
      });
      await blocked;
      session = recordTripleMeasure(
        session,
        'wall_1_length',
        4444,
        4444,
        4444,
        'Edição durante gravação'
      ).session;
      session = { ...session, stage: 'review', currentStepId: 'wall_2_length' };
      release();
      await pending;
      return {
        stage: session.stage,
        step: session.currentStepId,
        mm: session.measures.wall_1_length.asBuiltMm,
        notes: session.measures.wall_1_length.notes,
        photos: session.measures.wall_1_length.attachments.length,
      };
    });
    assert.deepEqual(result, {
      stage: 'review',
      step: 'wall_2_length',
      mm: 4444,
      notes: 'Edição durante gravação',
      photos: 1,
    });
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
});
