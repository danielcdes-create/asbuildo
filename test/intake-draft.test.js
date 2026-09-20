import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { openIntakeAdjustLater } from './helpers/intakeAdjustLater.js';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return `http://127.0.0.1:${address.port}`;
}

async function closeServer(server) {
  if (!server.listening) return;
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

describe('rascunho do intake', () => {
  let browser;

  before(async () => {
    browser = await chromium.launch({ headless: true });
  });

  after(async () => {
    await browser?.close();
  });

  it('sobrevive a storage, perfil e foto antes de iniciar o guia', async () => {
    const server = createAsbuildoServer({ sessionToken: 'intake-e2e-secret' });
    const origin = await listen(server);
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error)));
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.fill('#room-name', 'RASCUNHO-AUDITORIA');
      await openIntakeAdjustLater(page);
      await page.fill('#description', 'Notas do rascunho');
      await page.fill('#surveyor', 'Responsável em edição');
      // Precisão mora em ⚙ Ajustes (Fase 1)
      const { openSettings, closeSettings } = await import('./helpers/uiActions.js');
      await openSettings(page);
      await page.selectOption('#cfg-precision', '5');
      await closeSettings(page);

      // Simula outra aba antes do debounce: o draft local precisa vencer no re-render.
      await page.evaluate(() => {
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: 'asbuildo_library_v1',
            oldValue: null,
            newValue: localStorage.getItem('asbuildo_library_v1'),
          })
        );
      });
      assert.equal(await page.inputValue('#room-name'), 'RASCUNHO-AUDITORIA');
      assert.equal(await page.inputValue('#description'), 'Notas do rascunho');
      assert.equal(await page.inputValue('#surveyor'), 'Responsável em edição');
      await openSettings(page);
      assert.equal(await page.inputValue('#cfg-precision'), '5');
      await closeSettings(page);

      await openIntakeAdjustLater(page);
      await page.selectOption('#cfg-profile', 'generic');
      await page.setInputFiles('#photo-input', {
        name: 'ambiente.png',
        mimeType: 'image/png',
        buffer: PNG,
      });
      await page.waitForFunction(() =>
        document.querySelector('#intake-session-msg')?.textContent?.includes('salva')
      );

      assert.equal(await page.inputValue('#room-name'), 'RASCUNHO-AUDITORIA');
      assert.equal(await page.inputValue('#description'), 'Notas do rascunho');
      assert.equal(await page.inputValue('#surveyor'), 'Responsável em edição');
      await openSettings(page);
      assert.equal(await page.inputValue('#cfg-precision'), '5');
      await closeSettings(page);

      await page.click('#btn-start');
      await page.waitForFunction(
        () => !document.querySelector('#panel-guide')?.classList.contains('hidden')
      );
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
      await closeServer(server);
    }
  });
});
