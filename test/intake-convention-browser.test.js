import { test } from 'node:test';
import { testScreenshotPath } from './helpers/screenshotPath.js';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { openIntakeAdjustLater } from './helpers/intakeAdjustLater.js';

test('escopo inicial: checklist acessível e croqui presente em Medir e Profissional', async () => {
  const browser = await chromium.launch({ headless: true });
  const server = createAsbuildoServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto('http://127.0.0.1:' + server.address().port);
    await openIntakeAdjustLater(page);
    assert.equal(await page.locator('#btn-capture-mode-list').count(), 0);
    assert.equal(await page.locator('#btn-capture-mode-pro').count(), 0);
    assert.equal(await page.locator('#scope-advanced').isVisible(), true);
    assert.equal(await page.locator('#scope-advanced').evaluate((e) => e.open), false);
    assert.equal(await page.locator('#survey-sketch svg').count(), 1);
    assert.match(await page.locator('#survey-sketch').textContent(), /P1/);
    assert.equal(await page.locator('#survey-sketch svg').isVisible(), true);
    await page
      .locator('#survey-sketch')
      .screenshot({ path: testScreenshotPath('artifacts/croqui-convencao-inicial.png') });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await new Promise((r) => server.close(r));
  }
});
