import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

describe('biblioteca — retomada e menus acessíveis', () => {
  let browser;
  let server;
  let origin;

  before(async () => {
    server = createAsbuildoServer({ sessionToken: 'library-accessibility-test' });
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

  for (const width of [390, 1280]) {
    it(`permite continuar e operar os menus pelo teclado em ${width}px`, async () => {
      const context = await browser.newContext({
        serviceWorkers: 'block',
        viewport: { width, height: 844 },
      });
      const page = await context.newPage();
      try {
        await page.goto(origin, { waitUntil: 'domcontentloaded' });
        const activeId = await page.evaluate(async () => {
          const { createSession, setRoomName } = await import('/js/domain/session.js');
          const { saveSessionToLibrary } = await import('/js/domain/sessionLibrary.js');
          const { markOnboardingCompleted } = await import('/js/domain/fieldPrefs.js');
          markOnboardingCompleted();
          saveSessionToLibrary(
            setRoomName(createSession({ profileId: 'essential' }), 'Escritório')
          );
          const active = setRoomName(createSession({ profileId: 'essential' }), 'Cozinha');
          saveSessionToLibrary(active);
          return active.id;
        });
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.click('#btn-open-home');
        await page.locator('.library-card-nav.library-open-work').first().click();
        const card = page.locator('.library-card.active');
        assert.equal(
          await card.locator('.library-card-profile').textContent(),
          'Essencial (campo rápido)'
        );
        const resume = card.locator('.library-open-room.library-open');
        assert.equal(await resume.count(), 1);
        await resume.click();
        assert.equal((await page.locator('#home-heading').textContent())?.trim(), 'Cozinha');
        await page.click('#btn-home-back');
        await page.click('#btn-home-back');
        await page.click('#btn-home-back');
        await page.locator('#panel-home').waitFor({ state: 'hidden' });
        assert.equal(await page.locator('#panel-intake').isVisible(), true);
        assert.equal(
          await page.evaluate(() => {
            return JSON.parse(localStorage.getItem('asbuildo_library_v1')).activeId;
          }),
          activeId
        );
        await page.click('#btn-open-home');
        await page.locator('.library-card-nav.library-open-work').first().click();

        const toggle = card.getByRole('button', { name: 'Mais ações para Cozinha', exact: true });
        const menu = card.getByRole('menu');
        const firstItem = menu.getByRole('menuitem', {
          name: 'Abrir projetos do cômodo',
          exact: true,
        });
        const rename = menu.getByRole('menuitem', {
          name: /Editar nome e tipologia/,
        });
        const remove = menu.getByRole('menuitem', {
          name: /Excluir cômodo/,
        });
        await toggle.focus();
        await page.keyboard.press('Enter');
        assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
        assert.equal(await menu.getAttribute('id'), await toggle.getAttribute('aria-controls'));
        assert.equal(await firstItem.evaluate((el) => el === document.activeElement), true);
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('ArrowDown');
        assert.equal(await rename.evaluate((el) => el === document.activeElement), true);
        await page.keyboard.press('End');
        assert.equal(await remove.evaluate((el) => el === document.activeElement), true);
        await page.keyboard.press('ArrowDown');
        assert.equal(await firstItem.evaluate((el) => el === document.activeElement), true);
        await page.keyboard.press('ArrowUp');
        assert.equal(await remove.evaluate((el) => el === document.activeElement), true);
        await page.keyboard.press('Home');
        assert.equal(await firstItem.evaluate((el) => el === document.activeElement), true);
        await page.keyboard.press('Escape');
        assert.equal(await menu.isVisible(), false);
        assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
        assert.equal(await toggle.evaluate((el) => el === document.activeElement), true);

        await toggle.click();
        await rename.click();
        await page.locator('dialog.app-modal[open] input[name="title"]').fill('Cozinha revisada');
        await page.locator('dialog.app-modal[open] [data-modal-action="confirm"]').click();
        const renamedToggle = card.getByRole('button', {
          name: 'Mais ações para Cozinha revisada',
          exact: true,
        });
        await renamedToggle.focus();

        await page.keyboard.press('ArrowUp');
        assert.equal(await remove.evaluate((el) => el === document.activeElement), true);
        await page.keyboard.press('Tab');
        assert.equal(await menu.isVisible(), false);
        assert.equal(
          await page.evaluate(() => {
            return document.activeElement?.closest('.library-card-menu-list') != null;
          }),
          false
        );

        await renamedToggle.click();
        if (width < 600) {
          // Em mobile (<600px), o menu abre como bottom-sheet sobreposto; tocar fora fecha-o.
          await page.locator('#library-meta').click();
          assert.equal(await menu.isVisible(), false);
        }
        await page.getByRole('button', { name: 'Mais ações para Escritório', exact: true }).click();
        assert.equal(await menu.isVisible(), false);
        assert.equal(await page.getByRole('menu').count(), 1);
        await page.locator('#library-meta').click({ position: { x: 16, y: 8 } });
        assert.equal(await page.getByRole('menu').count(), 0);
      } finally {
        await context.close();
      }
    });
  }
});
