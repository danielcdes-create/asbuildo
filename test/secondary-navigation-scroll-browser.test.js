import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

for (const width of [390, 1280])
  test('telas secundárias reabrem no topo sem mover a página de origem — ' + width, async () => {
    const server = createAsbuildoServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage({
        serviceWorkers: 'block',
        viewport: { width, height: 400 },
      });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.route('**/js/app.js', (route) =>
        route.fulfill({
          contentType: 'application/javascript',
          body: "import {createAppContext} from '/js/app/createAppContext.js';import {createDomShell} from '/js/app/shell/domShell.js';const ui=createDomShell(createAppContext());ui.wire();",
        })
      );
      await page.goto('http://127.0.0.1:' + server.address().port);
      await page.evaluate(async () => {
        const { createDialogController } = await import('/js/ui/dialogController.js');
        window.secondaryScroll = { dialogs: createDialogController(document) };
      });
      // Each real dialog has an inner scroll container, distinct from the overlay.
      for (const id of ['new-project-dialog', 'new-env-dialog', 'onboarding-dialog']) {
        const result = await page.evaluate((id) => {
          const box = document.getElementById(id),
            panel = box.querySelector('.app-dialog-panel');
          const { dialogs } = window.secondaryScroll;
          dialogs.show(box);
          panel.scrollTop = panel.scrollHeight;
          const scrolled = panel.scrollTop;
          dialogs.close(box);
          dialogs.show(box);
          const reopened = panel.scrollTop;
          dialogs.close(box);
          return { scrolled, reopened };
        }, id);
        if (id !== 'new-project-dialog')
          assert.ok(result.scrolled > 0, id + ' tem conteúdo rolável');
        assert.equal(result.reopened, 0, id + ' reabre no topo');
      }
      await page.locator('#btn-open-help').click();
      await page.locator('.help-drawer-panel').evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      await page.keyboard.press('Escape');
      await page.locator('#btn-open-help').click();
      assert.equal(await page.locator('.help-drawer-panel').evaluate((el) => el.scrollTop), 0);
      await page.keyboard.press('Escape');

      await page.evaluate(async () => {
        const { openPhotoLightbox, closePhotoLightbox, wirePhotoLightbox } =
          await import('/js/ui/lightboxController.js');
        const { openPhotoOverlayEditor, closePhotoOverlayEditors } =
          await import('/js/ui/photoOverlayEditor.js');
        const { createSession } = await import('/js/domain/session.js');
        let session = createSession();
        const canvas = document.createElement('canvas');
        canvas.width = 700;
        canvas.height = 1000;
        const src = canvas.toDataURL();
        wirePhotoLightbox();
        window.secondaryScroll.openPhoto = () =>
          openPhotoLightbox([
            { src, caption: 'Foto 1. '.repeat(300) },
            { src, caption: 'Foto 2. '.repeat(300) },
          ]);
        window.secondaryScroll.closePhoto = closePhotoLightbox;
        window.secondaryScroll.openAnnotator = () =>
          openPhotoOverlayEditor({
            imageId: 'scroll_photo',
            src,
            writerId: 'scroll_test',
            getSession: () => session,
            saveSession: (next) => {
              session = next;
            },
          });
        window.secondaryScroll.closeAnnotator = closePhotoOverlayEditors;
        window.scrollTo(0, 200);
      });
      const originScroll = await page.evaluate(() => window.scrollY);
      for (const [open, close, selector] of [
        ['openPhoto', 'closePhoto', '#photo-lightbox .photo-lightbox-panel'],
        ['openAnnotator', 'closeAnnotator', '.photo-overlay-editor'],
      ]) {
        await page.evaluate((open) => window.secondaryScroll[open](), open);
        const panel = page.locator(selector);
        assert.ok(
          (await panel.evaluate((el) => {
            el.scrollTop = el.scrollHeight;
            return el.scrollTop;
          })) > 0
        );
        if (open === 'openPhoto') {
          await page.keyboard.press('ArrowRight');
          assert.equal(
            await panel.evaluate((el) => el.scrollTop),
            0,
            'a próxima foto começa no topo'
          );
          await panel.evaluate((el) => {
            el.scrollTop = el.scrollHeight;
          });
        }
        await page.evaluate((close) => window.secondaryScroll[close](), close);
        await page.evaluate((open) => window.secondaryScroll[open](), open);
        assert.equal(await panel.evaluate((el) => el.scrollTop), 0, selector + ' reabre no topo');
        await page.evaluate((close) => window.secondaryScroll[close](), close);
        assert.equal(
          await page.evaluate(() => window.scrollY),
          originScroll,
          'a página de origem mantém posição'
        );
      }
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await new Promise((resolve) => server.close(resolve));
    }
  });
