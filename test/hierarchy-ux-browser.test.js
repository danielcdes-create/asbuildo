import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

async function startServer() {
  const server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return { server, origin: `http://127.0.0.1:${port}` };
}

describe('Hierarquia Obra -> Cômodo -> Projeto: UX/UI, responsividade e modais (§13.3)', () => {
  it('navega progressivamente, gerencia todas as entidades, preserva medidas e não gera overflow horizontal (360..1440px)', async () => {
    const { server, origin } = await startServer();
    const browser = await chromium.launch({ headless: true });
    try {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        serviceWorkers: 'block',
      });
      const page = await context.newPage();
      const pageErrors = [];
      page.on('pageerror', (err) => pageErrors.push(err.message));

      await page.addInitScript(() => localStorage.setItem('asbuildo_onboarding_done_v1', '1'));
      await page.route('**/js/app.js', (route) =>
        route.fulfill({
          contentType: 'application/javascript',
          body: "import {createAppContext} from '/js/app/createAppContext.js'; import {createDomShell} from '/js/app/shell/domShell.js'; const ctx=createAppContext(),ui=createDomShell(ctx); window.uxApp={ctx,ui};ui.wire();",
        })
      );
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean(window.uxApp));

      // 1. Abrir Tela de Obras vazia e criar Obra vazia sem exigir cômodo simultâneo
      await page.click('#btn-open-home');
      await page.waitForSelector('#panel-home:not(.hidden)');
      assert.equal(await page.locator('#panel-home #sync-lan-panel').count(), 0);
      assert.equal(await page.locator('#panel-settings #sync-lan-panel').count(), 1);

      await page.click('#btn-new-project');
      await page.fill('#new-project-name', 'Obra 1502 Vazia');
      await page.click('#btn-new-project-confirm');
      // Permanece na hierarquia (Tela de Cômodos da Obra vazia), sem abrir #new-env-dialog
      assert.equal(await page.locator('#new-env-dialog').isVisible(), false);
      assert.match(await page.locator('#home-heading').innerText(), /Obra 1502 Vazia/);
      assert.match(await page.locator('#library-list').innerText(), /Nenhum cômodo cadastrado/);

      // Voltar para Obras via breadcrumb
      await page.locator('#home-breadcrumb [data-nav-level="works"]').click();
      assert.equal((await page.locator('#home-heading').innerText()).trim(), 'Obras');
      assert.match(await page.locator('#library-list').innerText(), /Obra 1502 Vazia/);
      assert.match(await page.locator('#library-list').innerText(), /0 cômodos/);

      // 2. Criar segunda Obra ("2304") e adicionar cômodo "Suíte Master" sem projetos
      await page.click('#btn-new-project');
      await page.fill('#new-project-name', '2304');
      await page.click('#btn-new-project-with-room');
      await page.waitForSelector('#new-env-dialog:not(.hidden)');
      await page.fill('#new-env-name', 'Suíte Master');
      await page.click('#btn-new-env-confirm');
      await page.waitForSelector('#panel-intake:not(.hidden)');

      // Cômodo sem projeto exibe estado vazio claro
      assert.match(
        await page.locator('#survey-project-panel .survey-project-empty').innerText(),
        /Nenhum projeto de coleta iniciado neste cômodo/
      );

      // Criar primeiro projeto ("Painel TV Suíte") com portas/janelas = 1 e registrar medida
      await page.selectOption('#survey-project-kind', 'wall');
      await page.fill('#survey-project-new-name', 'Painel TV Suíte');
      await page.click('#survey-project-add');

      // Contexto compacto ativo em 1 · Escopo e listagem de projetos removida de Escopo
      assert.equal(await page.locator('#scope-context-summary').isVisible(), true);
      assert.equal(await page.locator('#scope-context-setup').isHidden(), true);
      assert.equal(await page.locator('#survey-project-panel .survey-project-roster').count(), 0);
      const summaryText = await page.locator('#scope-context-summary').innerText();
      assert.match(summaryText, /2304/);
      assert.match(summaryText, /Suíte Master/);
      assert.match(summaryText, /Painel TV Suíte/);
      assert.match(
        await page.locator('#survey-project-point-summary').innerText(),
        /pontos previstos.*pontos coletados.*pendentes/
      );

      // Configurar 1 porta/janela no trecho e gravar leitura nesse ponto para testar §8.4
      await page
        .locator('[data-count-target="survey-project-openings"][data-count-delta="1"]')
        .click();
      await page.evaluate(async () => {
        const { ctx, ui } = window.uxApp;
        const { recordTripleMeasure } = await import('/js/domain/session.js');
        const { activeSurveyProject, projectMeasureId } =
          await import('/js/domain/surveyProjects.js');
        let s = ctx.store.getState().session;
        const pid = activeSurveyProject(s).id;
        s = recordTripleMeasure(s, projectMeasureId(pid, 'opening_1_width'), 820, 820, 821).session;
        ctx.store.setState({ session: s });
        ui.persist();
        ui.renderIntake();
      });

      // Reduzir portas/janelas de 1 para 0 exige confirmação e preserva a leitura gravada
      await page
        .locator('[data-count-target="survey-project-openings"][data-count-delta="-1"]')
        .click();
      await page.waitForSelector('dialog.app-modal[open]');
      assert.match(
        await page.locator('dialog.app-modal[open]').innerText(),
        /Reduzir escopo deste projeto/
      );
      await page.click('dialog.app-modal[open] .app-modal-confirm');
      const preservedOpeningMm = await page.evaluate(() => {
        const s = window.uxApp.ctx.store.getState().session;
        const key = Object.keys(s.measures).find((k) => k.endsWith('::opening_1_width'));
        return key ? s.measures[key]?.asBuiltMm : null;
      });
      assert.equal(preservedOpeningMm, 820.3);

      // 3. Abrir Projetos do Cômodo diretamente a partir do resumo de contexto
      await page.click('#btn-scope-manage-projects');
      await page.waitForSelector('#panel-home:not(.hidden)');
      assert.equal((await page.locator('#home-heading').innerText()).trim(), 'Suíte Master');
      assert.match(
        await page.locator('#home-breadcrumb').innerText(),
        /Obras[\s\S]*2304[\s\S]*Suíte Master/
      );

      // Nenhuma contagem agregada de "pontos", "início" ou "editado agora" nas telas de gerenciamento
      const projectsListText = await page.locator('#library-list').innerText();
      assert.doesNotMatch(projectsListText, /\bpontos?\b|\binício\b|editado agora/i);

      // Duplicar projeto (apenas escopo) via menu contextual
      await page.locator('.library-survey-project .library-card-menu-btn').first().click();
      await page.click('.library-duplicate-survey');
      await page.waitForSelector('dialog.app-modal[open]');
      await page.fill('dialog.app-modal[open] input[name="name"]', 'Guarda-roupa com nome extenso');
      await page.selectOption('dialog.app-modal[open] select[name="copyMode"]', 'config_only');
      await page.click('dialog.app-modal[open] .app-modal-confirm');
      assert.equal(await page.locator('.library-survey-project').count(), 2);

      // Criar segundo cômodo ("Quarto Hóspedes") na mesma obra e mover projeto com medida
      await page.click('#btn-home-back');
      assert.equal((await page.locator('#home-heading').innerText()).trim(), '2304');
      const roomsListText = await page.locator('#library-list').innerText();
      assert.doesNotMatch(roomsListText, /\bpontos?\b|\binício\b|editado agora/i);

      await page.click('#btn-new-environment');
      await page.waitForSelector('#new-env-dialog:not(.hidden)');
      await page.fill('#new-env-name', 'Quarto Hóspedes');
      await page.click('#btn-new-env-confirm');
      await page.click('#btn-open-home');
      await page.locator('.library-card-nav.library-open-work', { hasText: '2304' }).click();
      await page
        .locator('.library-card', { hasText: 'Suíte Master' })
        .locator('.library-card-nav')
        .click();

      // Mover "Painel TV Suíte" (que tem leitura) exige marcar o checkbox de ciência geométrica
      const tvCard = page.locator('.library-survey-project', { hasText: 'Painel TV Suíte' });
      await tvCard.locator('.library-card-menu-btn').click();
      await tvCard.locator('.library-move-survey').click();
      await page.waitForSelector('dialog.app-modal[open]');
      assert.match(
        await page.locator('dialog.app-modal[open]').innerText(),
        /medidas coletadas no cômodo original podem não representar geometricamente/i
      );
      await page.check('dialog.app-modal[open] input[name="confirmMeasures"]');
      await page.click('dialog.app-modal[open] .app-modal-confirm');
      assert.equal(await page.locator('.library-survey-project').count(), 1);

      // Verificar proveniência no cômodo de destino ("Quarto Hóspedes") e exclusão persistente de "Levantamento completo"
      await page.click('#btn-home-back');
      await page
        .locator('.library-card', { hasText: 'Quarto Hóspedes' })
        .locator('.library-card-nav')
        .click();
      assert.match(await page.locator('#library-list').innerText(), /Movido de Suíte Master/);
      await page.click('#btn-new-survey-project-here');
      await page.waitForSelector('dialog.app-modal[open]');
      await page.selectOption('dialog.app-modal[open] select[name="kind"]', 'room');
      await page.uncheck('dialog.app-modal[open] input[name="openNow"]');
      await page.click('dialog.app-modal[open] .app-modal-confirm');
      await page.waitForFunction(() => !document.querySelector('dialog.app-modal[open]'));
      assert.equal(await page.locator('.library-survey-project').count(), 2);

      const guestWholeCard = page.locator('.library-survey-project', {
        hasText: 'Levantamento completo',
      });
      await guestWholeCard.locator('.library-card-menu-btn').click();
      await guestWholeCard.locator('.library-delete-survey').click();
      await page.waitForSelector('dialog.app-modal[open]');
      await page.click('dialog.app-modal[open] .app-modal-confirm');
      await page.waitForFunction(() => !document.querySelector('dialog.app-modal[open]'));
      assert.equal(await page.locator('.library-survey-project').count(), 1);
      assert.equal(
        await page.locator('.library-survey-project', { hasText: 'Levantamento completo' }).count(),
        0
      );

      // Recarregar a página confirma que "Levantamento completo" não ressuscita após persistência/hidratação
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));
      await page.click('#btn-open-home');
      await page.locator('.library-card-nav.library-open-work', { hasText: '2304' }).click();
      await page
        .locator('.library-card', { hasText: 'Quarto Hóspedes' })
        .locator('.library-card-nav')
        .click();
      assert.equal(await page.locator('.library-survey-project').count(), 1);
      assert.equal(
        await page.locator('.library-survey-project', { hasText: 'Levantamento completo' }).count(),
        0
      );

      // 4. Testar todas as resoluções representativas (360, 390, 412, 768, 1280, 1440 px) sem scroll horizontal
      for (const width of [360, 390, 412, 768, 1280, 1440]) {
        const height = width < 768 ? 844 : 900;
        await page.setViewportSize({ width, height });
        for (const checkFn of [
          async () => {
            await page.locator('#home-breadcrumb [data-nav-level="works"]').click();
          },
          async () => {
            await page.locator('.library-card-nav.library-open-work', { hasText: '2304' }).click();
          },
          async () => {
            await page.locator('.library-card-nav').first().click();
          },
        ]) {
          await checkFn();
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth
          );
          assert.ok(overflow <= 1, `Horizontal overflow (${overflow}px) em ${width}px`);
        }
      }

      // 5. Indicador discreto de sincronização e navegação para Ajustes -> Sincronização
      await page.setViewportSize({ width: 390, height: 844 });
      await page.click('#btn-home-open-sync-settings');
      await page.waitForSelector('#panel-settings:not(.hidden)');
      assert.equal(await page.locator('#panel-settings #sync-lan-panel').isVisible(), true);

      // 6. Confirmação proporcional ao excluir Obra com cômodos e projetos (§5.1)
      await page.click('#btn-settings-back');
      await page.click('#btn-open-home');
      const work2304 = page.locator('.library-project-group', { hasText: '2304' });
      await work2304.locator('.library-card-menu-btn').click();
      await work2304.locator('.library-delete-project').click();
      await page.waitForSelector('dialog.app-modal[open]');
      const delModalText = await page.locator('dialog.app-modal[open]').innerText();
      assert.match(delModalText, /2 cômodo\(s\) e 2 projeto\(s\) de coleta/);
      await page.click('dialog.app-modal[open] .app-modal-confirm');
      assert.equal(await page.locator('.library-project-group', { hasText: '2304' }).count(), 0);

      assert.deepEqual(pageErrors, []);
      await context.close();
    } finally {
      await browser.close();
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
