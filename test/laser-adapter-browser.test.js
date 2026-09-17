import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

test('adaptador real no Chromium: conexão, aquisição e cancelamento com timers nativos', async () => {
  const server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ serviceWorkers: 'block' });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/js/app.js', (route) =>
      route.fulfill({ contentType: 'application/javascript', body: '' })
    );
    const fixture = await readFile(
      new URL('./fixtures/d9-browser-gatt.js', import.meta.url),
      'utf8'
    );
    await page.route('**/test/fixtures/d9-browser-gatt.js', (route) =>
      route.fulfill({ contentType: 'application/javascript', body: fixture })
    );
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    const result = await page.evaluate(async () => {
      const { createLaserAdapter } = await import('/js/app/adapters/laserAdapter.js');
      const { CREDS, createFakeD9Bluetooth } = await import('/test/fixtures/d9-browser-gatt.js');
      const bluetooth = createFakeD9Bluetooth();
      // Deliberately omit timers: Node's permissive timers hid the native Window receiver error.
      const adapter = createLaserAdapter({ bluetooth });
      await adapter.connect(CREDS);
      const capabilities = adapter.getCapabilities();
      const reading = await adapter.triggerSingleMeasure({ operationId: 'native-timers-1' });
      const commandsAfterReading = [...bluetooth.commands];
      const cancellation = adapter.triggerSingleMeasure({ operationId: 'native-timers-2' }).then(
        () => ({ resolved: true }),
        (error) => ({ error: error.message })
      );
      // Let the encrypted ACK finish and the real preparation timer be installed before cancel.
      await new Promise((resolve) => window.setTimeout(resolve, 100));
      const cancelled = adapter.cancelAcquisition();
      const cancellationResult = await cancellation;
      const requiresReconnect = adapter.getDeviceState().requiresReconnect;
      await adapter.disconnect();
      return {
        capabilities,
        reading,
        commandsAfterReading,
        commands: bluetooth.commands,
        cancelled,
        cancellationResult,
        requiresReconnect,
        connected: adapter.isConnected(),
        listenerCount: bluetooth.listenerCount(),
      };
    });
    assert.equal(result.capabilities.triggerSingleMeasure, 'verified');
    assert.equal(result.capabilities.firmware, '4.2');
    assert.equal(result.reading.mm, 2133);
    assert.equal(result.reading.operationId, 'native-timers-1');
    assert.equal(result.reading.classification, 'measurement');
    assert.equal(result.reading.correlation, 'verified-cycle');
    assert.equal(result.reading.trigger, 'app');
    assert.deepEqual(result.commandsAfterReading, [true, false]);
    assert.deepEqual(result.commands, [true, false, true]);
    assert.match(result.cancellationResult.error, /cancelada/);
    assert.equal(result.cancelled.physicalStopConfirmed, false);
    assert.equal(result.requiresReconnect, true);
    assert.equal(result.connected, false);
    assert.equal(result.listenerCount, 0);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
});
