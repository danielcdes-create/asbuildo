import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
test(
  'HEIC orientado é decodificado no dispositivo sem eval nem upload',
  { timeout: 60000 },
  async () => {
    const input = await readFile(new URL('./fixtures/orientation-6.heic', import.meta.url));
    const server = createAsbuildoServer();
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    let browser;
    try {
      browser = await chromium.launch({ headless: true });
      const page = await browser.newPage();
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      const result = await page.evaluate(
        async (bytes) => {
          const { decodeHeicFile } = await import('/js/domain/heicPhoto.js');
          const file = await decodeHeicFile(
            new File([new Uint8Array(bytes)], 'orientation.heic', { type: 'image/heic' })
          );
          const bitmap = await globalThis.createImageBitmap(file);
          const canvas = document.createElement('canvas');
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(bitmap, 0, 0);
          return {
            type: file.type,
            width: bitmap.width,
            height: bitmap.height,
            pixel: [...ctx.getImageData(40, 40, 1, 1).data],
          };
        },
        [...input]
      );
      assert.equal(result.type, 'image/jpeg');
      assert.equal(result.width, 320);
      assert.equal(result.height, 200);
      assert.ok(result.pixel[0] > 180 && result.pixel[2] < 80, JSON.stringify(result));
    } finally {
      await browser?.close();
      await new Promise((r) => server.close(r));
    }
  }
);
