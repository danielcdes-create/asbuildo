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
        const card = page.locator('.library-card.active');
        assert.equal(
          await card.locator('.library-card-profile').textContent(),
          'Essencial (campo rápido)'
        );
        const resume = card.getByRole('button', { name: 'Continuar: Cozinha', exact: true });
        assert.equal(await resume.count(), 1);
        await resume.click();
        await page.locator('#panel-home').waitFor({ state: 'hidden' });
        assert.equal(await page.locator('#panel-intake').isVisible(), true);
        assert.equal(
          await page.evaluate(() => {
            return JSON.parse(localStorage.getItem('asbuildo_library_v1')).activeId;
          }),
          activeId
        );
        await page.click('#btn-open-home');

        const toggle = card.getByRole('button', { name: 'Mais ações para Cozinha', exact: true });
        const menu = card.getByRole('menu');
        const rename = menu.getByRole('menuitem', { name: 'Renomear na lista', exact: true });
        const move = menu.getByRole('menuitem', {
          name: 'Mover ambiente para um projeto',
          exact: true,
        });
        const remove = menu.getByRole('menuitem', {
          name: 'Apagar ambiente da biblioteca',
          exact: true,
        });
        await toggle.focus();
        await page.keyboard.press('Enter');
        assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
        assert.equal(await menu.getAttribute('id'), await toggle.getAttribute('aria-controls'));
        assert.equal(await rename.evaluate((el) => el === document.activeElement), true);
        await page.keyboard.press('ArrowDown');
        assert.equal(await move.evaluate((el) => el === document.activeElement), true);
        await page.keyboard.press('End');
        assert.equal(await remove.evaluate((el) => el === document.activeElement), true);
        await page.keyboard.press('ArrowDown');
        assert.equal(await rename.evaluate((el) => el === document.activeElement), true);
        await page.keyboard.press('ArrowUp');
        assert.equal(await remove.evaluate((el) => el === document.activeElement), true);
        await page.keyboard.press('Home');
        assert.equal(await rename.evaluate((el) => el === document.activeElement), true);
        await page.keyboard.press('Escape');
        assert.equal(await menu.isVisible(), false);
        assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
        assert.equal(await toggle.evaluate((el) => el === document.activeElement), true);

        await toggle.click();
        await page.keyboard.press('Enter');
        await page.locator('dialog.app-modal[open] .app-modal-input').fill('Cozinha revisada');
        await page.locator('dialog.app-modal[open] [data-modal-action="confirm"]').click();
        const renamedToggle = card.getByRole('button', {
          name: 'Mais ações para Cozinha revisada',
          exact: true,
        });
        assert.equal(await renamedToggle.evaluate((el) => el === document.activeElement), true);

        await page.keyboard.press('ArrowUp');
        assert.equal(await remove.evaluate((el) => el === document.activeElement), true);
        await page.keyboard.press('Tab');
        assert.equal(await menu.isVisible(), false);
        assert.equal(await renamedToggle.evaluate((el) => el === document.activeElement), false);
        assert.equal(
          await page.evaluate(() => {
            return document.activeElement?.closest('.library-card-menu-list') != null;
          }),
          false
        );

        await renamedToggle.click();
        await page.getByRole('button', { name: 'Mais ações para Escritório', exact: true }).click();
        assert.equal(await menu.isVisible(), false);
        assert.equal(await page.getByRole('menu').count(), 1);
        await page.locator('#home-heading').click();
        assert.equal(await page.getByRole('menu').count(), 0);
      } finally {
        await context.close();
      }
    });
  }
});
