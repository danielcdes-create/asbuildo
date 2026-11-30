import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { createNewEnvironment, openSettings, closeSettings } from './helpers/uiActions.js';
import { openIntakeAdjustLater } from './helpers/intakeAdjustLater.js';

describe('UX — navegação, cabeçalho e legibilidade', () => {
  let browser;
  let server;
  let origin;

  before(async () => {
    browser = await chromium.launch({ headless: true });
    server = createAsbuildoServer({ sessionToken: 'ux-navigation-test' });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await browser?.close();
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
  });

  it('os dois atalhos de projetos saem de Ajustes e mantêm a unidade escolhida', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin);
      await createNewEnvironment(page, 'Cozinha');
      for (const id of ['btn-open-home', 'btn-open-home-context']) {
        await openSettings(page);
        await page.selectOption('#cfg-unit', 'cm');
        await page.click(`#${id}`);
        assert.equal(await page.locator('#panel-home').isVisible(), true);
        assert.equal(await page.locator('#panel-settings').isVisible(), false);
        await openSettings(page);
        assert.equal(await page.inputValue('#cfg-unit'), 'cm');
        await closeSettings(page);
        await page.click('#btn-home-back');
      }
      await page.reload();
      await openSettings(page);
      assert.equal(await page.inputValue('#cfg-unit'), 'cm');
    } finally {
      await page.close();
    }
  });

  it('setas, Home e End percorrem as abas sem navegar antes da confirmação', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin);
      await page.focus('#badge-intake');
      for (const [key, expected] of [
        ['ArrowRight', 'badge-guide'],
        ['End', 'badge-review'],
        ['ArrowRight', 'badge-intake'],
        ['ArrowLeft', 'badge-review'],
        ['Home', 'badge-intake'],
      ]) {
        await page.keyboard.press(key);
        assert.equal(await page.evaluate(() => document.activeElement.id), expected);
        assert.equal(await page.locator('#app-stage-tabs [tabindex="0"]').count(), 1);
        assert.equal(await page.getAttribute('#badge-intake', 'aria-selected'), 'true');
        assert.equal(await page.locator('#panel-intake').isVisible(), true);
      }
    } finally {
      await page.close();
    }
  });

  it('notas são identificadas como opcionais em português e inglês', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin);
      await openIntakeAdjustLater(page);
      assert.match(await page.locator('label[for="description"]').innerText(), /opcional/);
      await openSettings(page);
      await page.selectOption('#cfg-locale', 'en-US');
      await closeSettings(page);
      assert.match(await page.locator('label[for="description"]').innerText(), /optional/);
    } finally {
      await page.close();
    }
  });

  for (const width of [320, 390, 1280]) {
    it(`biblioteca cabe em ${width}px com nome longo e alvos de toque no cabeçalho`, async () => {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      try {
        await page.goto(origin);
        await createNewEnvironment(
          page,
          'Cozinha e área de serviço — apartamento da família Silva'
        );
        await page.click('#btn-open-home');
        const layout = await page.evaluate(() => ({
          width: window.innerWidth,
          contentWidth: document.documentElement.scrollWidth,
          syncBadgeVisible: Boolean(
            document.getElementById('home-sync-indicator')?.getBoundingClientRect().height
          ),
          actions: ['btn-open-settings', 'btn-open-help'].map((id) => {
            const rect = document.getElementById(id).getBoundingClientRect();
            return { width: rect.width, height: rect.height };
          }),
        }));
        assert.ok(layout.contentWidth <= layout.width + 1, JSON.stringify(layout));
        assert.equal(layout.syncBadgeVisible, true);
        assert.ok(layout.actions.every((rect) => rect.width >= 44 && rect.height >= 44));
        await openSettings(page);
        const syncTokenHeight = await page.evaluate(
          () => document.getElementById('sync-token')?.getBoundingClientRect().height || 0
        );
        assert.ok(syncTokenHeight >= 44, 'Campo de sincronização deve ter altura de toque');
        await page.check('#cfg-sun-mode');
        const colors = await page.evaluate(() => ({
          brand: window.getComputedStyle(document.getElementById('btn-open-home')).color,
          body: window.getComputedStyle(document.body).color,
        }));
        assert.equal(colors.brand, colors.body, 'Marca precisa continuar legível no modo sol');
      } finally {
        await page.close();
      }
    });
  }
});
