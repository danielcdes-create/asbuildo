import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

import { createAsbuildoServer } from '../scripts/dev-server.mjs';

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

describe('Central de recuperação (DATA-04) no browser', () => {
  let browser;

  before(async () => {
    browser = await chromium.launch({ headless: true });
  });

  after(async () => {
    await browser?.close();
  });

  it('lista snapshot após Novo ambiente e restaura como novo', async () => {
    const server = createAsbuildoServer({ sessionToken: 'recovery-e2e' });
    const base = await listen(server);
    const page = await browser.newPage();
    try {
      await page.goto(base, { waitUntil: 'networkidle' });
      await page.waitForSelector('#room-name');

      await page.fill('#room-name', 'Ambiente recovery E2E');
      const { openIntakeAdjustLater } = await import('./helpers/intakeAdjustLater.js');
      await openIntakeAdjustLater(page);
      await page.fill('#surveyor', 'Auditor');
      // Dispara persistência debounced do intake
      await page.locator('#room-name').press('Tab');
      await page.waitForTimeout(450);

      const { createNewEnvironment, openSettings } = await import('./helpers/uiActions.js');
      await createNewEnvironment(page, 'Ambiente recovery novo');
      await openSettings(page);
      await page.waitForSelector('#recovery-center');
      await page.waitForFunction(
        () => document.querySelectorAll('#recovery-list .recovery-item').length >= 1
      );

      const title = await page.textContent('#recovery-list .recovery-item strong');
      assert.match(String(title || ''), /Ambiente recovery E2E|recovery/i);

      await page.click('#recovery-list .recovery-restore');
      await page.locator('dialog.app-modal[open] [data-modal-action="confirm"]').click();
      await page.waitForFunction(() =>
        document.querySelector('#intake-session-msg')?.textContent?.includes('Snapshot restaurado')
      );
      const msg = await page.textContent('#intake-session-msg');
      assert.match(String(msg || ''), /Snapshot restaurado/i);
    } finally {
      await page.close();
      await closeServer(server);
    }
  });
});
