import { after, before, test } from 'node:test';
import { testScreenshotPath } from './helpers/screenshotPath.js';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);
const PNG_2 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

let browser;
let server;
let origin;

before(async () => {
  server = createAsbuildoServer({ sessionToken: 'photo-order-browser' });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ headless: true });
});

after(async () => {
  await browser?.close();
  if (server?.listening) await new Promise((resolve) => server.close(resolve));
});

test('as setas movem fotos amplas no celular', async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.locator('#photo-input-gallery').setInputFiles([
      { name: 'primeira.png', mimeType: 'image/png', buffer: PNG },
      { name: 'segunda.png', mimeType: 'image/png', buffer: PNG_2 },
    ]);
    await page.waitForFunction(
      () => document.querySelectorAll('#wide-photo-gallery .wide-photo-thumb').length === 2
    );
    const gallery = page.locator('#wide-photo-gallery');
    assert.equal(await gallery.locator('.photo-reorder-controls').count(), 2);
    assert.deepEqual(
      await gallery.locator('img').evaluateAll((images) => images.map((i) => i.dataset.fileName)),
      ['primeira.png', 'segunda.png']
    );

    await gallery.getByRole('button', { name: 'Mover foto 1 para a direita' }).click();
    await page.waitForFunction(
      () => document.querySelector('#wide-photo-gallery img')?.dataset.fileName === 'segunda.png'
    );
    assert.deepEqual(
      await gallery.locator('img').evaluateAll((images) => images.map((i) => i.dataset.fileName)),
      ['segunda.png', 'primeira.png']
    );
    assert.equal(
      await gallery
        .getByRole('button', { name: 'Foto 1 já está no limite à esquerda' })
        .isDisabled(),
      true
    );
    assert.equal(
      await gallery
        .getByRole('button', { name: 'Foto 2 já está no limite à direita' })
        .isDisabled(),
      true
    );
    await page.screenshot({ path: testScreenshotPath('artifacts/fotos-ordem-mobile.png') });
  } finally {
    await page.close();
  }
});
