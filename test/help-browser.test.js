import { after, before, describe, it } from 'node:test';
import { testScreenshotPath } from './helpers/screenshotPath.js';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

describe('Ajuda de medição — conteúdo, busca e acessibilidade', () => {
  let browser;
  let server;
  let origin;

  before(async () => {
    server = createAsbuildoServer({ sessionToken: 'help-browser' });
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    origin = `http://127.0.0.1:${address.port}`;
    browser = await chromium.launch({ headless: true });
    await mkdir('artifacts', { recursive: true });
  });

  after(async () => {
    await browser?.close();
    if (server?.listening) {
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });

  for (const viewport of [
    { width: 1280, height: 900 },
    { width: 390, height: 844 },
  ]) {
    it(`consulta tópicos, filtra sem acento e fecha com foco restaurado em ${viewport.width}px`, async () => {
      const context = await browser.newContext({ serviceWorkers: 'block', viewport });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      try {
        await page.goto(origin, { waitUntil: 'domcontentloaded' });
        const opener = page.locator('#btn-open-help');
        await opener.click();
        const drawer = page.locator('#help-drawer');
        await drawer.waitFor({ state: 'visible' });
        assert.equal(await drawer.getAttribute('aria-modal'), 'true');
        assert.equal(
          await page
            .locator('#help-drawer-heading')
            .evaluate((el) => el === document.activeElement),
          true
        );
        const topics = drawer.locator('.help-topic');
        assert.equal(await topics.count(), 25);
        assert.equal(await topics.filter({ visible: true }).count(), 25);
        assert.match(await page.locator('#help-search-status').textContent(), /25 tópicos/);
        assert.match(await page.locator('#help-topic-overview').textContent(), /três telas/);
        assert.match(await page.locator('#help-topic-library').textContent(), /Nova obra/);
        assert.match(await page.locator('#help-topic-scope').textContent(), /roteiro inicial/i);
        assert.match(
          await page.locator('#help-topic-modes').textContent(),
          /Primeira parede[\s\S]*Parede avulsa/
        );
        assert.doesNotMatch(
          await page.locator('#help-topic-modes').textContent(),
          /Como você vai medir|Sair do Profissional/
        );
        assert.match(await page.locator('#help-topic-ai').textContent(), /consentimento/);
        const captureHelp = await page.locator('#help-topic-capture-tools').textContent();
        assert.match(captureHelp, /D9 Pro/);
        assert.match(captureHelp, /Foto recomendada/);
        assert.match(captureHelp, /vinculada automaticamente/);
        assert.match(await page.locator('#help-topic-axes').textContent(), /X.*Y.*Z/s);
        assert.match(await page.locator('#help-topic-sink').textContent(), /243 mm/);
        assert.match(
          await page.locator('#help-topic-stone').textContent(),
          /Frontão.*Guarnição.*Saia/s
        );
        assert.match(await page.locator('#help-topic-pending').textContent(), /NÃO MEDIDO/);
        const photosHelp = await page.locator('#help-topic-photos').textContent();
        assert.match(photosHelp, /Baixar imagem/);
        assert.match(photosHelp, /←.*→.*posição/s);
        const photoEditorHelp = await page.locator('#help-topic-photo-editor').textContent();
        assert.match(photoEditorHelp, /Voltar ao original/);
        assert.match(photoEditorHelp, /quatro cantos/);
        assert.match(photoEditorHelp, /três leituras de campo/);
        assert.match(photoEditorHelp, /Lado a lado/);
        assert.match(photoEditorHelp, /lente ultra-wide/i);
        assert.match(photoEditorHelp, /Mão.*dois dedos/s);
        assert.match(photoEditorHelp, /Pino de ponto.*um toque/s);
        assert.match(photoEditorHelp, /Seta.*Cota.*Caixa de vão/s);
        assert.match(photoEditorHelp, /Texto.*Traço de parede.*Recortar/s);
        assert.match(
          photoEditorHelp,
          /Rotacionar 90°.*Inverter horizontal.*Restaurar enquadramento/s
        );
        assert.match(photoEditorHelp, /Organizar esta foto.*Favorita.*Usar como capa/s);
        assert.match(photoEditorHelp, /Anotações e vínculos.*Referência geométrica/s);
        assert.match(await page.locator('#help-topic-review').textContent(), /auditoria/i);
        assert.match(await page.locator('#help-topic-drawings').textContent(), /lista de corte/i);
        assert.match(await page.locator('#help-topic-exports').textContent(), /PDF/);
        assert.match(await page.locator('#help-topic-data').textContent(), /Sync Atlas/);
        assert.match(await page.locator('#help-topic-settings').textContent(), /Modo sol/);
        assert.doesNotMatch(await drawer.textContent(), /\[object Object\]|undefined/);

        const assertFits = async () => {
          const dimensions = await drawer.evaluate((el) => {
            const panel = el.querySelector('.help-drawer-panel');
            return {
              documentWidth: document.documentElement.scrollWidth,
              viewportWidth: window.innerWidth,
              panelWidth: panel.clientWidth,
              panelScrollWidth: panel.scrollWidth,
              panelLeft: panel.getBoundingClientRect().left,
              panelRight: panel.getBoundingClientRect().right,
            };
          });
          assert.ok(
            dimensions.documentWidth <= dimensions.viewportWidth + 1,
            JSON.stringify(dimensions)
          );
          assert.ok(
            dimensions.panelScrollWidth <= dimensions.panelWidth + 1,
            JSON.stringify(dimensions)
          );
          assert.ok(
            dimensions.panelLeft >= 0 && dimensions.panelRight <= dimensions.viewportWidth + 1,
            JSON.stringify(dimensions)
          );
        };
        await assertFits();
        await page.screenshot({
          path: testScreenshotPath(
            viewport.width === 390
              ? 'artifacts/ajuda-medidas-celular.png'
              : 'artifacts/ajuda-medidas-desktop.png'
          ),
        });

        if (viewport.width === 390) {
          const photoEditorTopic = page.locator('#help-topic-photo-editor');
          await photoEditorTopic.locator('summary').click();
          await photoEditorTopic.scrollIntoViewIfNeeded();
          await page.screenshot({
            path: testScreenshotPath('artifacts/ajuda-editor-fotos-celular.png'),
          });
          await photoEditorTopic.locator('summary').click();
        }

        await page.locator('#help-topic-walls summary').click();
        const beforeSearch = await topics.evaluateAll((elements) => elements.map((el) => el.open));
        const search = page.locator('#help-search');
        await search.fill('sifao');
        const matches = await topics.evaluateAll((elements) =>
          elements.filter((el) => !el.hidden).map((el) => ({ id: el.id, open: el.open }))
        );
        assert.ok(matches.some((entry) => entry.id === 'help-topic-sink'));
        assert.ok(matches.some((entry) => entry.id === 'help-topic-stone'));
        assert.ok(matches.length < 25 && matches.every((entry) => entry.open));
        assert.match(
          await page.locator('#help-search-status').textContent(),
          /tópicos encontrados/
        );
        await assertFits();
        await search.fill('zzzinexistentezz');
        assert.equal(await topics.filter({ visible: true }).count(), 0);
        assert.match(
          await page.locator('#help-search-status').textContent(),
          /Nenhum tópico encontrado/
        );
        await page.locator('#help-search-clear').click();
        assert.equal(await search.inputValue(), '');
        assert.equal(await search.evaluate((el) => el === document.activeElement), true);
        assert.equal(await topics.filter({ visible: true }).count(), 25);
        assert.deepEqual(
          await topics.evaluateAll((elements) => elements.map((el) => el.open)),
          beforeSearch
        );

        const close = drawer.locator('.help-close');
        const closeBottom = drawer.locator('.help-close-bottom');
        await closeBottom.focus();
        await page.keyboard.press('Tab');
        assert.equal(await close.evaluate((el) => el === document.activeElement), true);
        await page.keyboard.press('Shift+Tab');
        assert.equal(await closeBottom.evaluate((el) => el === document.activeElement), true);
        await page.keyboard.press('Escape');
        await drawer.waitFor({ state: 'hidden' });
        assert.equal(await opener.evaluate((el) => el === document.activeElement), true);
        assert.equal(await page.evaluate(() => document.body.style.overflow), '');
        await opener.click();
        await drawer.waitFor({ state: 'visible' });
        await close.click();
        await drawer.waitFor({ state: 'hidden' });
        assert.equal(await opener.evaluate((el) => el === document.activeElement), true);
        assert.equal(await page.evaluate(() => document.body.style.overflow), '');
        assert.deepEqual(errors, []);
      } finally {
        await context.close();
      }
    });
  }
});
