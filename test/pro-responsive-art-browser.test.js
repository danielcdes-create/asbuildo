import { it } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

it('desenhos ocupam o quadro com proporcao preservada no celular e desktop', async () => {
  const server = createAsbuildoServer({ sessionToken: 'responsive-art-test' });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    for (const width of [390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      await page.goto(`http://127.0.0.1:${server.address().port}`);
      const result = await page.evaluate(async () => {
        const host = document.createElement('section');
        host.id = 'panel-guide';
        host.className = 'is-collecting';
        document.querySelector('#panel-guide')?.remove();
        host.innerHTML = `<figure class="step-image-wrap"><img class="step-image" src="/assets/guide/window_width.svg"></figure><div class="pro-turn-picker"><div class="pro-plan-preview"><svg viewBox="0 0 640 360" width="100%" height="100%"><rect width="640" height="360" fill="teal"/></svg></div></div>`;
        document.body.append(host);
        const img = host.querySelector('img');
        await img.decode();
        return [...host.querySelectorAll('img, svg')].map((el) => {
          const box = el.getBoundingClientRect();
          const parent = el.parentElement.getBoundingClientRect();
          return {
            width: box.width,
            height: box.height,
            parentWidth: parent.width,
            center: (box.left + box.right - parent.left - parent.right) / 2,
          };
        });
      });
      for (const box of result) {
        assert.ok(Math.abs(box.width - box.parentWidth) <= 2.1, JSON.stringify(box));
        assert.ok(Math.abs(box.height - (box.width * 360) / 640) < 1, JSON.stringify(box));
        assert.ok(Math.abs(box.center) < 1);
      }
      await page.close();
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
