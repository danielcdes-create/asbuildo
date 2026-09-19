import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

import { createAsbuildoServer } from '../scripts/dev-server.mjs';

const PHOTO_A =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PHOTO_B =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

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

describe('lightbox acessível — teclado (A11Y-01)', () => {
  let browser;

  before(async () => {
    browser = await chromium.launch({ headless: true });
  });

  after(async () => {
    await browser?.close();
  });

  it('abre, prende foco, navega com setas e devolve foco ao acionador', async () => {
    const server = createAsbuildoServer({ sessionToken: 'a11y-lightbox-e2e' });
    const origin = await listen(server);
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.evaluate(
        async ({ photoA, photoB }) => {
          const { createSession, setBasicDescription, addWidePhoto } =
            await import('/js/domain/session.js');
          const { saveSessionToLibrary } = await import('/js/domain/sessionLibrary.js');
          let session = createSession({ profileId: 'essential' });
          session = setBasicDescription(session, 'Ambiente lightbox E2E');
          session = addWidePhoto(session, {
            dataUrl: photoA,
            fileName: 'foto-a.png',
          }).session;
          session = addWidePhoto(session, {
            dataUrl: photoB,
            fileName: 'foto-b.png',
          }).session;
          session = { ...session, stage: 'guided_measure' };
          saveSessionToLibrary(session);
        },
        { photoA: PHOTO_A, photoB: PHOTO_B }
      );
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('#panel-guide:not(.hidden)');
      await page.waitForSelector('#guide-wide-gallery .wide-photo-thumb');

      const thumb = page.locator('#guide-wide-gallery .wide-photo-open').first();
      await thumb.focus();
      await page.keyboard.press('Enter');

      const box = page.locator('#photo-lightbox');
      await box.waitFor({ state: 'visible' });
      assert.equal(await box.getAttribute('aria-modal'), 'true');

      const focusInside = await page.evaluate(() => {
        const lb = document.getElementById('photo-lightbox');
        return lb?.contains(document.activeElement) === true;
      });
      assert.equal(focusInside, true);

      const captionBefore = await page.textContent('#photo-lightbox-caption');
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(
        (prev) => document.getElementById('photo-lightbox-caption')?.textContent !== prev,
        captionBefore
      );
      const captionAfter = await page.textContent('#photo-lightbox-caption');
      assert.notEqual(captionBefore, captionAfter);

      const trapped = await (async () => {
        for (let i = 0; i < 6; i += 1) {
          await page.keyboard.press('Tab');
          const inside = await page.evaluate(() => {
            const lb = document.getElementById('photo-lightbox');
            return lb?.contains(document.activeElement) === true;
          });
          if (!inside) return false;
        }
        return true;
      })();
      assert.equal(trapped, true);

      await page.keyboard.press('Escape');
      await box.waitFor({ state: 'hidden' });

      const focusReturned = await page.evaluate(() => {
        const t = document.querySelector('#guide-wide-gallery .wide-photo-open');
        return document.activeElement === t;
      });
      assert.equal(focusReturned, true);
    } finally {
      await context.close();
      await closeServer(server);
    }
  });

  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
  ]) {
    it(`fecha fotos e Imagine pelo X e baixa a imagem atual em ${viewport.width}px`, async () => {
      const server = createAsbuildoServer({ sessionToken: 'lightbox-close-download' });
      const origin = await listen(server);
      const context = await browser.newContext({ serviceWorkers: 'block', viewport });
      const page = await context.newPage();
      try {
        await page.goto(origin, { waitUntil: 'domcontentloaded' });
        await page.evaluate(
          async ({ photoA, photoB }) => {
            const { createSession, setBasicDescription, addWidePhoto, addClarifiedPhoto } =
              await import('/js/domain/session.js');
            const { saveSessionToLibrary } = await import('/js/domain/sessionLibrary.js');
            let session = setBasicDescription(
              createSession({ profileId: 'essential' }),
              'Fotos e croqui da pia'
            );
            session = addWidePhoto(session, { dataUrl: photoA, fileName: 'pia.jpg' }).session;
            session = addWidePhoto(session, { dataUrl: photoB, fileName: 'parede-b.webp' }).session;
            session = addClarifiedPhoto(session, {
              dataUrl: photoB,
              fileName: 'croqui-imagine.jpeg',
              sourceIndex: 0,
            }).session;
            saveSessionToLibrary({ ...session, stage: 'guided_measure' });
          },
          { photoA: PHOTO_A, photoB: PHOTO_B }
        );
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForSelector('#panel-guide:not(.hidden)');
        const photo = page.locator('#guide-wide-gallery .wide-photo-open').first();
        const imagine = page.locator('#guide-clarified-gallery .wide-photo-open').first();
        const box = page.locator('#photo-lightbox');
        const close = box.locator('button[data-lightbox-close]');
        const assertDownload = async (name, src) => {
          const payload = await page.evaluate(() => {
            const proto = globalThis.HTMLAnchorElement.prototype;
            const orig = proto.click;
            return new Promise((resolve, reject) => {
              const timer = setTimeout(() => {
                proto.click = orig;
                reject(new Error('download link was not created'));
              }, 5000);
              proto.click = function patchedClick() {
                if (this.download) {
                  clearTimeout(timer);
                  proto.click = orig;
                  resolve({
                    href: this.getAttribute('href') || this.href,
                    name: this.download,
                  });
                  return;
                }
                return orig.apply(this, arguments);
              };
              document.getElementById('photo-lightbox-download')?.click();
            });
          });
          assert.equal(payload.name, name);
          assert.equal(payload.href, src);
          assert.equal(await box.isVisible(), true, 'baixar mantém a imagem aberta');
        };
        await photo.click();
        await box.waitFor({ state: 'visible' });
        await close.click({ timeout: 3000 });
        await box.waitFor({ state: 'hidden' });
        assert.equal(await photo.evaluate((el) => el === document.activeElement), true);
        await photo.click();
        await assertDownload('pia.png', PHOTO_A);
        await page.locator('#photo-lightbox-next').click();
        assert.match(await page.textContent('#photo-lightbox-caption'), /parede-b.webp/);
        await assertDownload('parede-b.png', PHOTO_B);
        await close.click();
        await box.waitFor({ state: 'hidden' });
        await imagine.click();
        await assertDownload('croqui-imagine.png', PHOTO_B);
        assert.equal(await page.locator('#photo-lightbox-bind-wrap').isVisible(), false);
        await close.click();
        await box.waitFor({ state: 'hidden' });
        assert.equal(await imagine.evaluate((el) => el === document.activeElement), true);
        assert.equal(await page.evaluate(() => document.body.style.overflow), '');
        assert.equal(await page.locator('#panel-guide').evaluate((el) => el.inert), false);
      } finally {
        await context.close();
        await closeServer(server);
      }
    });
  }
});
