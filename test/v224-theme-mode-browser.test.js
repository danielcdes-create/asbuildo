// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

test('v2.2.4 browser: seletor Escuro/Claro/Sistema no topo e em Ajustes, reação ao vivo ao SO e abertura sem flash escuro->claro', async () => {
  const server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
  const origin = `http://127.0.0.1:${port}/`;
  const browser = await chromium.launch({ headless: true });

  try {
    // 1. Abertura pré-pintura sem flash: com tema claro (ou legado Modo sol) salvo, html já nasce light antes do boot assíncrono
    const page1 = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page1.addInitScript(() => {
      if (sessionStorage.getItem('__v224_seeded') === '1') return;
      sessionStorage.setItem('__v224_seeded', '1');
      localStorage.setItem('asbuildo_onboarding_done_v1', '1');
      localStorage.setItem('asbuildo_sun_mode_v1', '1');
    });
    await page1.goto(origin, { waitUntil: 'domcontentloaded' });
    const earlyBoot = await page1.evaluate(() => ({
      theme: document.documentElement.dataset.theme,
      themeMode: document.documentElement.dataset.themeMode,
      rootHasSun: document.documentElement.classList.contains('sun-mode'),
      metaColor: document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
      htmlBg: window.getComputedStyle(document.documentElement).backgroundColor,
    }));
    assert.equal(earlyBoot.theme, 'light', 'Boot precoce deve nascer em tema claro sem flash');
    assert.equal(earlyBoot.themeMode, 'light');
    assert.equal(earlyBoot.rootHasSun, true);
    assert.equal(earlyBoot.metaColor, '#ffffff');
    assert.equal(earlyBoot.htmlBg, 'rgb(255, 255, 255)');

    await page1.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));

    // 2. Clicar no botão rápido do topo saindo de Claro (com Modo sol legado) vai para Escuro e limpa Modo sol
    await page1.click('#btn-theme-toggle');
    const afterDark = await page1.evaluate(() => ({
      theme: document.documentElement.dataset.theme,
      themeMode: document.documentElement.dataset.themeMode,
      bodyHasSun: document.body.classList.contains('sun-mode'),
      sunKey: localStorage.getItem('asbuildo_sun_mode_v1'),
      modeKey: localStorage.getItem('asbuildo_theme_mode_v1'),
      metaColor: document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
    }));
    assert.equal(afterDark.theme, 'dark');
    assert.equal(afterDark.themeMode, 'dark');
    assert.equal(afterDark.bodyHasSun, false);
    assert.equal(afterDark.sunKey, null);
    assert.equal(afterDark.modeKey, 'dark');
    assert.equal(afterDark.metaColor, '#0f1419');

    // 3. Abrir Ajustes e selecionar "Sistema" no seletor explícito de 3 opções; reage ao vivo à preferência do SO
    await page1.click('#btn-open-settings');
    await page1.waitForSelector('#panel-settings:not(.hidden)');
    await page1.emulateMedia({ colorScheme: 'light' });
    await page1.click('#cfg-theme-mode [data-theme-option="system"]');
    const sysLight = await page1.evaluate(() => ({
      theme: document.documentElement.dataset.theme,
      themeMode: document.documentElement.dataset.themeMode,
      checked: document
        .querySelector('#cfg-theme-mode [data-theme-option="system"]')
        ?.getAttribute('aria-checked'),
      bodyBg: window.getComputedStyle(document.body).backgroundColor,
    }));
    assert.equal(sysLight.theme, 'light');
    assert.equal(sysLight.themeMode, 'system');
    assert.equal(sysLight.checked, 'true');
    assert.equal(sysLight.bodyBg, 'rgb(248, 250, 252)');

    // Troca do sistema operacional para escuro reflete ao vivo sem recarregar
    await page1.emulateMedia({ colorScheme: 'dark' });
    await page1.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    assert.equal(
      await page1.evaluate(() => window.getComputedStyle(document.body).backgroundColor),
      'rgb(15, 20, 25)'
    );

    // Selecionar "Claro" persiste após reload mesmo com sistema em modo escuro
    await page1.click('#cfg-theme-mode [data-theme-option="light"]');
    await page1.reload({ waitUntil: 'domcontentloaded' });
    await page1.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));
    const afterReloadLight = await page1.evaluate(() => ({
      theme: document.documentElement.dataset.theme,
      themeMode: document.documentElement.dataset.themeMode,
      metaColor: document.querySelector('meta[name="theme-color"]')?.getAttribute('content'),
    }));
    assert.equal(afterReloadLight.theme, 'light');
    assert.equal(afterReloadLight.themeMode, 'light');
    assert.equal(afterReloadLight.metaColor, '#f8fafc');

    // 4. Layout responsivo em 320px: os 3 botões do topo cabem com toque >= 44px e sem overflow horizontal
    await page1.setViewportSize({ width: 320, height: 844 });
    const mobile320 = await page1.evaluate(() => ({
      width: window.innerWidth,
      contentWidth: document.documentElement.scrollWidth,
      buttons: ['btn-theme-toggle', 'btn-open-settings', 'btn-open-help'].map((id) => {
        const r = document.getElementById(id)?.getBoundingClientRect();
        return { id, width: r?.width || 0, height: r?.height || 0 };
      }),
    }));
    assert.ok(mobile320.contentWidth <= mobile320.width + 1, JSON.stringify(mobile320));
    assert.ok(
      mobile320.buttons.every((b) => b.width >= 44 && b.height >= 44),
      JSON.stringify(mobile320.buttons)
    );
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
