/**
 * A coleta é só Profissional: sem seletor de modo no Escopo, no cômodo novo
 * ou na parede avulsa. Criar um cômodo grava guideViewMode pro.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

const ABSENT = [
  '#btn-capture-mode-list',
  '#btn-capture-mode-pro',
  '#btn-capture-mode-wizard',
  '#new-env-mode-list',
  '#new-env-mode-pro',
  '#new-env-mode-fieldset',
  '[data-focused-wall-mode]',
];

test('interface não oferece outro modo e um cômodo novo fica profissional', async () => {
  const browser = await chromium.launch({ headless: true });
  const server = createAsbuildoServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => {
      localStorage.setItem('asbuildo_onboarding_done_v1', '1');
    });
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
    await page.locator('#room-name').waitFor({ state: 'visible' });
    for (const selector of ABSENT) assert.equal(await page.locator(selector).count(), 0, selector);
    assert.equal(await page.locator('#scope-level-work').count(), 1);
    assert.equal(await page.locator('#room-name').isVisible(), true);

    await page.click('#btn-open-home');
    await page.click('#btn-new-environment');
    await page.locator('#new-env-dialog').waitFor({ state: 'visible' });
    for (const selector of ABSENT) assert.equal(await page.locator(selector).count(), 0, selector);
    assert.equal(await page.locator('#new-env-name').isVisible(), true);
    assert.equal(await page.locator('#new-env-kind').isVisible(), true);
    assert.equal(await page.locator('#new-env-project').isVisible(), true);
    await page.fill('#new-env-name', 'Suíte só profissional');
    await page.selectOption('#new-env-kind', 'room');
    await page.click('#btn-new-env-confirm');
    await page.locator('#new-env-dialog').waitFor({ state: 'hidden' });
    assert.equal(
      await page.evaluate(async () => {
        const { loadLibrary, loadSessionById } = await import('/js/domain/sessionLibrary.js');
        const library = loadLibrary();
        const session = library.activeId ? loadSessionById(library.activeId) : null;
        return session?.guideViewMode || null;
      }),
      'pro'
    );
    await page.setInputFiles('#photo-input', {
      name: 'room.png',
      mimeType: 'image/png',
      buffer: PNG,
    });
    await page.waitForFunction(() =>
      document.querySelector('#wide-photo-count')?.textContent?.includes('1')
    );
    await page.click('#btn-start');
    await page.locator('#panel-guide:not(.hidden)').waitFor({ state: 'visible' });
    for (const selector of ABSENT) assert.equal(await page.locator(selector).count(), 0, selector);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
