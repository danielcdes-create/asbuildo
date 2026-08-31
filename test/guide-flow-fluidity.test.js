/**
 * Auditoria de fluidez (2026-07-31): correções de navegação do guia
 * (Guiado/Lista livre) que só se comprovam com um DOM real — Playwright,
 * mesmo padrão de test/i18n-screens.test.js.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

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

/**
 * @param {import('playwright').Page} page
 * @param {{ description?: string }} [opts]
 */
async function fillIntakeAndStart(page, opts = {}) {
  await page.fill('#description', opts.description || 'E2E fluidez');
  await page.setInputFiles('#photo-input', {
    name: 'room.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await page.waitForFunction(() =>
    document.querySelector('#wide-photo-count')?.textContent?.includes('1')
  );
  await page.click('#btn-start');
  await page.waitForSelector('#panel-guide:not(.hidden)', { timeout: 10000 });
}

describe('Fluidez do guia — correções pós-auditoria 2026-07-31 (Playwright)', () => {
  let browser;
  let server;
  let origin;

  before(async () => {
    browser = await chromium.launch({ headless: true });
    server = createAsbuildoServer({ sessionToken: 'guide-fluidity-secret' });
    origin = await listen(server);
  });

  after(async () => {
    await browser?.close();
    await closeServer(server);
  });

  it('Home autosave: trio não confirmado sobrevive a F5', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntakeAndStart(page);
      await page.click('#btn-guide-mode-wizard');
      await page.click('#step-nav button[aria-label*="Parede 1"]');
      await page.fill('#r1', '1500');
      await page.fill('#r2', '1501');
      await page.fill('#r3', '1499');
      await page.click('#btn-open-home');
      await page.waitForSelector('#btn-home-back, #library-list', { timeout: 5000 });
      await page.reload({ waitUntil: 'domcontentloaded' });
      const start = page.locator('#btn-start');
      if (await start.isVisible().catch(() => false)) {
        await start.click();
        await page.waitForSelector('#panel-guide:not(.hidden)', { timeout: 10000 });
      }
      const wizard = page.locator('#btn-guide-mode-wizard');
      if (await wizard.isVisible().catch(() => false)) {
        await wizard.click();
      }
      await page.click('#step-nav button[aria-label*="Parede 1"]');
      assert.equal(await page.inputValue('#r1'), '1500');
      assert.equal(await page.inputValue('#r2'), '1501');
      assert.equal(await page.inputValue('#r3'), '1499');
    } finally {
      await page.close();
    }
  });

  it('"Ir à revisão" salva sozinho uma leitura digitada mas não confirmada (evita perder a última medida)', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntakeAndStart(page);
      // Sessão nova abre em Lista livre — troca pro Guiado pra navegar por
      // step-nav até uma medida real (não a etapa de segurança inicial).
      await page.click('#btn-guide-mode-wizard');
      await page.click('#step-nav button[aria-label*="Parede 1"]');
      await page.fill('#r1', '1500');
      await page.fill('#r2', '1501');
      await page.fill('#r3', '1499');
      // "Ir à revisão" DIRETO — nunca tocou em "Calcular as-built".
      await page.click('#btn-to-review');
      await page.waitForSelector('#panel-review:not(.hidden)', { timeout: 5000 });
      const summary = await page.textContent('#missing-checklist-summary');
      assert.match(summary || '', /1 OK/);
    } finally {
      await page.close();
    }
  });

  it('medida extra (custom_1) sem nome bloqueia o avanço em vez de perder a leitura em silêncio', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      // "essential" (padrão) não tem o módulo de medidas extras ligado.
      await page.selectOption('#cfg-profile', 'generic');
      await fillIntakeAndStart(page);
      await page.click('#btn-guide-mode-wizard');
      await page.click('#step-nav button[aria-label*="Medida extra 1"]');
      const stepTitleBefore = await page.textContent('#step-title');
      assert.match(stepTitleBefore || '', /Medida extra 1/);
      await page.fill('#r1', '250');
      await page.fill('#r2', '251');
      await page.fill('#r3', '249');
      // NÃO preenche #custom-label de propósito.
      await page.click('#btn-next');
      // Não deve ter avançado: continua na mesma etapa, com o aviso visível
      // e as leituras digitadas ainda no formulário (nada foi perdido).
      const stepTitleAfter = await page.textContent('#step-title');
      assert.match(stepTitleAfter || '', /Medida extra 1/);
      const msg = await page.textContent('#measure-msg');
      assert.match(msg || '', /o que está medindo/i);
      const r1Value = await page.inputValue('#r1');
      assert.equal(r1Value, '250');
    } finally {
      await page.close();
    }
  });

  it('no último passo do Guiado: Próxima desabilitada e "Ir à revisão" visível (caminho para revisão)', async () => {
    // Regressão Fase 1: next deixou de renomear-se para "Ir à revisão" e
    // ficava disabled no fim; o botão #btn-to-review era escondido no
    // último passo (assumia redundância) — usuário sem saída para revisão.
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntakeAndStart(page, { description: 'Last-step review path' });
      await page.click('#btn-guide-mode-wizard');
      await page.waitForSelector('#btn-next:not(.hidden)');

      // Avança até o fim do roteiro (perfil essential = poucos passos).
      for (let i = 0; i < 80; i++) {
        const disabled = await page.isDisabled('#btn-next');
        if (disabled) break;
        await page.click('#btn-next');
        // Se já saiu para revisão por engano, falha explícita abaixo.
        const stillGuide = await page.evaluate(
          () => !document.getElementById('panel-guide')?.classList.contains('hidden')
        );
        if (!stillGuide) break;
      }

      assert.equal(
        await page.isDisabled('#btn-next'),
        true,
        'Próxima deve estar desabilitada no último passo'
      );
      const reviewState = await page.evaluate(() => {
        const btn = document.getElementById('btn-to-review');
        if (!btn) return { missing: true };
        const style = window.getComputedStyle(btn);
        return {
          missing: false,
          hiddenClass: btn.classList.contains('hidden'),
          display: style.display,
          visibility: style.visibility,
          text: (btn.textContent || '').trim(),
        };
      });
      assert.equal(reviewState.missing, false);
      assert.equal(
        reviewState.hiddenClass,
        false,
        '#btn-to-review não pode ter .hidden no último passo'
      );
      assert.notEqual(reviewState.display, 'none');
      assert.notEqual(reviewState.visibility, 'hidden');
      assert.match(reviewState.text || '', /revisão|review/i);

      await page.click('#btn-to-review');
      await page.waitForSelector('#panel-review:not(.hidden)', { timeout: 5000 });
      const guideHidden = await page.evaluate(() =>
        document.getElementById('panel-guide')?.classList.contains('hidden')
      );
      assert.equal(guideHidden, true);
    } finally {
      await page.close();
    }
  });

  it('medida aceita com "Aceitar assim mesmo" sobrevive a navegar (autosave não pode regravar espelho e reverter)', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntakeAndStart(page, { description: 'Aceite de spread' });
      // O guia de primeiro uso nasce no Guiado, cujas primeiras etapas são
      // de preparação/notas — avança até a primeira etapa de medida.
      let guard = 0;
      while (guard++ < 20 && !(await page.isVisible('#r1'))) {
        await page.click('#btn-next');
      }
      assert.equal(await page.isVisible('#r1'), true, 'chegou a uma etapa de medida');
      // Laser + leituras dispersas → recoleta com a válvula de escape.
      await page.click('#inst-d9');
      await page.fill('#r1', '4000');
      await page.fill('#r2', '4040');
      await page.fill('#r3', '4020');
      // #btn-save-measure é sr-only (alias); o botão real de campo é a barra.
      await page.click('#btn-field-confirm');
      await page.waitForSelector('#btn-accept-spread:not(.hidden)', { timeout: 5000 });
      await page.click('#btn-accept-spread');

      const stepId = await page.evaluate(
        () => JSON.parse(localStorage.getItem('asbuildo_session_v1')).currentStepId
      );
      const aceito = await page.evaluate((id) => {
        const e = JSON.parse(localStorage.getItem('asbuildo_session_v1')).measures[id];
        return { status: e.status, asBuiltMm: e.asBuiltMm, spreadAccepted: e.spreadAccepted };
      }, stepId);
      assert.equal(aceito.spreadAccepted, true);
      assert.equal(aceito.asBuiltMm, 4020);

      // Navegar SEM tocar nos campos: eles só espelham a entry, então nada
      // deve ser regravado — antes disto o autosave recalculava o consenso e
      // devolvia o ponto para 'recoleta', apagando o aceite em silêncio.
      await page.click('#btn-next');
      const depois = await page.evaluate((id) => {
        const e = JSON.parse(localStorage.getItem('asbuildo_session_v1')).measures[id];
        return { status: e.status, asBuiltMm: e.asBuiltMm, spreadAccepted: e.spreadAccepted };
      }, stepId);
      assert.deepEqual(depois, aceito);
    } finally {
      await page.close();
    }
  });

  it('trocar de ambiente depois de sair no meio de um formulário da Lista livre abre o novo na lista (não travado num formulário)', async () => {
    const page = await browser.newPage();
    try {
      // Premissa deste spec é o veterano (sessão nova = Lista livre); sem o
      // onboarding concluído, o primeiro uso agora nasce no Guiado (F1.2 do
      // PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE, coberto em intake-first-run).
      await page.addInitScript(() => {
        localStorage.setItem('asbuildo_onboarding_done_v1', '1');
      });
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntakeAndStart(page, { description: 'Room A' });
      // Sessão nova já abre em Lista livre — toca numa linha (subview vira
      // 'form') e sai DIRETO pelo "Voltar ao início", sem passar por
      // "Voltar à lista" antes.
      await page.click('.free-guide-row[data-step-id="wall_1_length"]');
      await page.waitForSelector('#guide-step-view:not(.hidden)');
      await page.click('#btn-back-intake');
      await page.waitForSelector('#panel-intake:not(.hidden)');

      const { createNewEnvironment } = await import('./helpers/uiActions.js');
      await createNewEnvironment(page, 'Room B prep');

      await fillIntakeAndStart(page, { description: 'Room B' });
      // Ambiente novo: deveria abrir na lista (menu), não no formulário da
      // primeira etapa (achado ao revisar a troca de sessão pós-fixes).
      const freeListHidden = await page.evaluate(() =>
        document.getElementById('free-guide-list')?.classList.contains('hidden')
      );
      const stepViewHidden = await page.evaluate(() =>
        document.getElementById('guide-step-view')?.classList.contains('hidden')
      );
      assert.equal(freeListHidden, false);
      assert.equal(stepViewHidden, true);
    } finally {
      await page.close();
    }
  });
});
