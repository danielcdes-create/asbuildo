import { test } from 'node:test';
import { testScreenshotPath } from './helpers/screenshotPath.js';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

test('DOM real: conectar, confirmar referência, medir e cancelar pelo botão do app', async () => {
  const server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({
      viewport: { width: 1100, height: 900 },
      serviceWorkers: 'block',
    });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    // Keep the production document, shell and event wiring; replace only its hardware dependency.
    await page.route('**/js/app.js', (route) =>
      route.fulfill({ contentType: 'application/javascript', body: '' })
    );
    await page.route('**/api/**', (route) =>
      route.fulfill({ status: 503, contentType: 'application/json', body: '{"ok":false}' })
    );
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.evaluate(async () => {
      const { createAppContext } = await import('/js/app/createAppContext.js');
      const { createDomShell } = await import('/js/app/shell/domShell.js');
      const { createSession, setWidePhoto } = await import('/js/domain/session.js');
      const { addProWall } = await import('/js/domain/proSequence.js');
      const { stepsForSession } = await import('/js/app/sessionHelpers.js');
      const { markOnboardingCompleted } = await import('/js/domain/fieldPrefs.js');
      markOnboardingCompleted();
      const ctx = createAppContext();
      let connected = false;
      let requiresReconnect = false;
      let epoch = 1;
      let connectCalls = 0;
      const calls = [];
      const stateListeners = new Set();
      const state = () => ({
        connectionEpoch: 'browser-epoch-' + epoch,
        observedLaserState: 'unknown',
        requiresReconnect,
        unitRaw: 118,
      });
      ctx.laser = {
        isAvailable: () => true,
        isConnected: () => connected,
        getDeviceState: state,
        getCapabilities: () => ({
          triggerSingleMeasure: 'verified',
          setLaserEmission: 'unverified',
          evidenceId: 'd9-field-20260913-fw42',
          protocolProfileId: 'd9-tuya-v1',
          firmware: '4.2',
        }),
        resolveCredentials: async () => ({ uuid: 'test', localKey: 'test', deviceId: 'test' }),
        connect: async () => {
          connectCalls += 1;
          connected = true;
          requiresReconnect = false;
        },
        disconnect: async () => {
          connected = false;
          epoch += 1;
        },
        onDisconnected: () => () => {},
        subscribeMeasures: () => () => {},
        subscribeDeviceState: (fn) => {
          stateListeners.add(fn);
          return () => stateListeners.delete(fn);
        },
        cancelAcquisition: () => {
          requiresReconnect = true;
          return { physicalStopConfirmed: false };
        },
        triggerSingleMeasure: (options) =>
          new Promise((resolve, reject) => {
            const call = { options, resolve, reject, epoch };
            calls.push(call);
            options.signal.addEventListener('abort', () => {
              requiresReconnect = true;
              reject(new globalThis.DOMException('Aquisição cancelada.', 'AbortError'));
            });
          }),
      };
      const ui = createDomShell(ctx);
      ui.wire();
      let session = setWidePhoto(
        createSession({ profileId: 'essential' }),
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
      );
      session = addProWall(session).session;
      session = {
        ...session,
        stage: 'guided_measure',
        guideViewMode: 'pro',
        roomName: 'Cômodo de ensaio D9',
        basicDescription: 'Cômodo de ensaio D9',
        currentStepId: 'pro_wall_1_length',
      };
      const stepIndex = stepsForSession(session).findIndex(
        (step) => step.id === 'pro_wall_1_length'
      );
      ctx.store.setState({ session, stepIndex, guideListSubview: 'form' });
      ui.setStageVisibility();
      window.remoteBrowserTest = {
        ctx,
        ui,
        calls,
        connectCount: () => connectCalls,
        resolveLast: () => {
          const call = calls.at(-1);
          call.resolve({
            ok: true,
            mm: 1979,
            operationId: call.options.operationId,
            connectionEpoch: 'browser-epoch-' + call.epoch,
            eventId: 'browser-measure-' + calls.length,
            frameSeq: 20 + calls.length,
            receivedAt: new Date().toISOString(),
            unitEvidence: { dpId: 9, rawValue: 1979, dp8Raw: 118, canonicalUnit: 'mm' },
            classification: 'measurement',
            correlation: 'verified-cycle',
            trigger: 'app',
            capabilityEvidenceId: 'd9-field-20260913-fw42',
            protocolProfileId: 'd9-tuya-v1',
            firmware: '4.2',
          });
        },
      };
    });
    await page.locator('.laser-remote-capabilities > summary').click();
    const measure = page.locator('#btn-laser-measure');
    const cancel = page.locator('#btn-laser-cancel');
    const reference = page.locator('#laser-reference');
    assert.equal(await reference.inputValue(), 'unknown');
    assert.equal(await measure.isDisabled(), true);
    assert.equal(await page.evaluate(() => window.remoteBrowserTest.connectCount()), 0);

    await page.locator('#btn-laser-reading').click();
    await page.waitForFunction(() => window.remoteBrowserTest.connectCount() === 1);
    assert.equal(await measure.isDisabled(), true, 'connection alone does not confirm reference');
    await reference.selectOption('rear');
    await page.waitForFunction(() => !document.getElementById('btn-laser-measure').disabled);
    await measure.click();
    await page.waitForFunction(() => window.remoteBrowserTest.calls.length === 1);
    assert.equal(await measure.isDisabled(), true);
    assert.equal(await cancel.isVisible(), true);
    assert.equal(await page.locator('#r1').inputValue(), '');
    await page.evaluate(() => window.remoteBrowserTest.resolveLast());
    await page.waitForFunction(() => document.getElementById('r1').value === '1979');
    assert.equal(await page.locator('#r2').inputValue(), '');
    assert.equal(await page.locator('#r3').inputValue(), '');
    assert.equal(await cancel.isVisible(), false);
    assert.match(await page.locator('#laser-reading-msg').textContent(), /Medir pelo app/);
    assert.doesNotMatch(await page.locator('#laser-reading-msg').textContent(), /aperte MEASURE/i);
    await page.evaluate(() => {
      const label = document.getElementById('readings-unit-label');
      window.scrollTo({
        top: window.scrollY + label.getBoundingClientRect().top - 150,
        behavior: 'instant',
      });
    });
    const clip = await page.evaluate(() => {
      const top = document.getElementById('readings-unit-label').getBoundingClientRect();
      const control = document.querySelector('.laser-remote-capabilities').getBoundingClientRect();
      return { x: control.x, y: top.y, width: control.width, height: control.bottom - top.y + 4 };
    });
    await page.screenshot({
      path: testScreenshotPath('artifacts/ensaio-d9-xai/controle-remoto-app.png'),
      clip,
    });

    const evidence = await page.evaluate(async () => {
      const { acquisitionForReadingInputs } =
        await import('/js/app/controllers/readingEvidence.js');
      const { stepsForSession } = await import('/js/app/sessionHelpers.js');
      const { session, stepIndex } = window.remoteBrowserTest.ctx.store.getState();
      // Complete the remaining readings as manual entries, preserving the first event evidence.
      document.getElementById('r2').value = '1979';
      document.getElementById('r3').value = '1979';
      const inputs = ['r1', 'r2', 'r3'].map((id) => document.getElementById(id));
      const acquisition = acquisitionForReadingInputs(
        session,
        stepsForSession(session)[stepIndex].id,
        inputs
      );
      document.getElementById('r2').value = '';
      document.getElementById('r3').value = '';
      return acquisition.samples[0];
    });
    assert.equal(evidence.trigger, 'app');
    assert.equal(evidence.reference.mode, 'rear');
    assert.equal(evidence.reference.source, 'userConfirmed');
    assert.equal(evidence.capabilityEvidenceId, 'd9-field-20260913-fw42');

    await measure.click();
    await page.waitForFunction(() => window.remoteBrowserTest.calls.length === 2);
    await cancel.click();
    await page.waitForFunction(() => window.remoteBrowserTest.calls[1].options.signal.aborted);
    await page.waitForFunction(() => document.getElementById('btn-laser-cancel').disabled);
    assert.equal(await page.locator('#r1').inputValue(), '1979');
    assert.equal(await page.locator('#r2').inputValue(), '');
    assert.equal(await measure.isDisabled(), true);
    assert.match(await page.locator('#laser-remote-status').textContent(), /reconect/i);
    assert.deepEqual(errors, []);
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
