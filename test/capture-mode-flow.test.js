/**
 * F1 (PLANO-EVOLUCAO-PLANEJAMENTO.md): modo de captura escolhido no
 * intake, ANTES do escopo, e "+ Adicionar elemento" na Lista livre — só se
 * comprovam com um DOM real. Mesmo padrão de test/guide-flow-fluidity.test.js.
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
 * Preenche foto + descrição SEM tocar em "Continuar" — os testes deste
 * arquivo precisam interagir com o seletor de modo antes de iniciar o guia.
 * @param {import('playwright').Page} page
 * @param {{ description?: string }} [opts]
 */
async function fillIntake(page, opts = {}) {
  const name = opts.description || 'E2E capture mode';
  // Nome do cômodo (identidade); notas opcionais — hierarquia UX 2026-08-07.
  const room = page.locator('#room-name');
  if (await room.count()) await room.fill(name);
  else await page.fill('#description', name);
  await page.setInputFiles('#photo-input', {
    name: 'room.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await page.waitForFunction(() =>
    document.querySelector('#wide-photo-count')?.textContent?.includes('1')
  );
}

describe('F1.a — modo de captura escolhido no intake, antes do escopo (Playwright)', () => {
  let browser;
  let server;
  let origin;

  before(async () => {
    browser = await chromium.launch({ headless: true });
    server = createAsbuildoServer({ sessionToken: 'capture-mode-secret' });
    origin = await listen(server);
  });

  after(async () => {
    await browser?.close();
    await closeServer(server);
  });

  it('escolher "Guiado" no intake recolhe módulos/quantidades e abre o guia em modo Guiado', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntake(page);
      await page.click('#btn-capture-mode-wizard');
      const detailsOpen = await page.evaluate(
        () => /** @type {HTMLDetailsElement} */ (document.getElementById('scope-advanced')).open
      );
      assert.equal(detailsOpen, false);
      const pressed = await page.getAttribute('#btn-capture-mode-wizard', 'aria-pressed');
      assert.equal(pressed, 'true');

      await page.click('#btn-start');
      await page.waitForSelector('#panel-guide:not(.hidden)', { timeout: 10000 });
      const listHidden = await page.evaluate(() =>
        document.getElementById('free-guide-list')?.classList.contains('hidden')
      );
      assert.equal(listHidden, true);
      const wizardPressed = await page.getAttribute('#btn-guide-mode-wizard', 'aria-pressed');
      assert.equal(wizardPressed, 'true');
    } finally {
      await page.close();
    }
  });

  it('escolher "Lista livre" no intake mantém módulos/quantidades abertos e abre o guia na lista', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntake(page);
      await page.click('#btn-capture-mode-list');
      const detailsOpen = await page.evaluate(
        () => /** @type {HTMLDetailsElement} */ (document.getElementById('scope-advanced')).open
      );
      assert.equal(detailsOpen, true);

      await page.click('#btn-start');
      await page.waitForSelector('#panel-guide:not(.hidden)', { timeout: 10000 });
      const listHidden = await page.evaluate(() =>
        document.getElementById('free-guide-list')?.classList.contains('hidden')
      );
      assert.equal(listHidden, false);
    } finally {
      await page.close();
    }
  });

  it('escolher "Profissional" no intake esconde paredes/larguras/aberturas hospedáveis, mantém pilar/MEP', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntake(page);
      await page.click('#btn-capture-mode-pro');
      const pressed = await page.getAttribute('#btn-capture-mode-pro', 'aria-pressed');
      assert.equal(pressed, 'true');
      const wizardPressed = await page.getAttribute('#btn-capture-mode-wizard', 'aria-pressed');
      assert.equal(wizardPressed, 'false');
      const detailsOpen = await page.evaluate(
        () => /** @type {HTMLDetailsElement} */ (document.getElementById('scope-advanced')).open
      );
      assert.equal(detailsOpen, false);

      // Núcleo continua visível, mas sem os seletores de qtd de parede/largura.
      const coreQtySelects = await page.$$eval(
        '[data-module-id="core"] select',
        (els) => els.length
      );
      assert.equal(coreQtySelects, 0);
      // door/window/niche/curtains somem inteiramente (moduleId da cortina é
      // "curtains", plural — countKey/componentId é "curtain", singular).
      for (const moduleId of ['door', 'window', 'niche', 'curtains']) {
        const row = await page.$(`[data-module-id="${moduleId}"]`);
        assert.equal(row, null, `${moduleId} deveria estar escondido em modo pro`);
      }
      // Pilar/MEP continuam disponíveis normalmente (não gerenciados pela sequência).
      const pillarRow = await page.$('[data-module-id="pillar"]');
      assert.ok(pillarRow);
      const noteText = await page.textContent('#info-modules');
      assert.match(noteText || '', /Modo Profissional/);
    } finally {
      await page.close();
    }
  });

  it('reabrir o intake depois de trocar para Guiado no guia reflete o modo atual no seletor do intake', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntake(page);
      await page.click('#btn-start');
      await page.waitForSelector('#panel-guide:not(.hidden)', { timeout: 10000 });
      // Alterna para Guiado DENTRO do guia (o toggle reversível já existente).
      await page.click('#btn-guide-mode-wizard');
      await page.click('#btn-back-intake');
      await page.waitForSelector('#panel-intake:not(.hidden)');
      const pressed = await page.getAttribute('#btn-capture-mode-wizard', 'aria-pressed');
      assert.equal(pressed, 'true');
      const detailsOpen = await page.evaluate(
        () => /** @type {HTMLDetailsElement} */ (document.getElementById('scope-advanced')).open
      );
      assert.equal(detailsOpen, false);
    } finally {
      await page.close();
    }
  });
});

describe('F1.b — "+ Adicionar elemento" na Lista livre (Playwright)', () => {
  let browser;
  let server;
  let origin;

  before(async () => {
    browser = await chromium.launch({ headless: true });
    server = createAsbuildoServer({ sessionToken: 'add-element-secret' });
    origin = await listen(server);
  });

  after(async () => {
    await browser?.close();
    await closeServer(server);
  });

  it('adicionar "Pilares" (módulo desligado no perfil essencial) liga o módulo e abre Pilar 1', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      // Perfil padrão (essential) não tem o módulo "pillar" ligado.
      await fillIntake(page);
      await page.click('#btn-capture-mode-list');
      await page.click('#btn-start');
      await page.waitForSelector('#free-guide-list:not(.hidden)', { timeout: 10000 });

      await page.click('.free-guide-add summary');
      const pillarRow = page.locator('.free-guide-add-row[data-count-key="pillar"]');
      await assert.doesNotReject(pillarRow.waitFor({ state: 'visible' }));
      const statusBefore = await pillarRow.locator('.free-guide-add-row-status').textContent();
      assert.match(statusBefore || '', /disponível/i);

      await pillarRow.click();
      await page.waitForSelector('#guide-step-view:not(.hidden)', { timeout: 5000 });
      const title = await page.textContent('#step-title');
      assert.match(title || '', /Pilar 1/);

      // Volta à lista e adiciona uma segunda instância — deve ir para Pilar 2.
      await page.click('#btn-back-to-list');
      await page.waitForSelector('#free-guide-list:not(.hidden)');
      await page.click('.free-guide-add summary');
      await page.click('.free-guide-add-row[data-count-key="pillar"]');
      await page.waitForSelector('#guide-step-view:not(.hidden)', { timeout: 5000 });
      const title2 = await page.textContent('#step-title');
      assert.match(title2 || '', /Pilar 2/);
    } finally {
      await page.close();
    }
  });

  it('tipo no teto aparece desabilitado com o motivo no rótulo', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.selectOption('#cfg-profile', 'kitchen_service'); // fridge já ligado, qty 1 (max 2)
      await fillIntake(page);
      await page.click('#btn-capture-mode-list');
      await page.click('#btn-start');
      await page.waitForSelector('#free-guide-list:not(.hidden)', { timeout: 10000 });

      await page.click('.free-guide-add summary');
      const fridgeRow = page.locator('.free-guide-add-row[data-count-key="fridge"]');
      await fridgeRow.click(); // Adesão explícita: perfil sugerido não conta como coleta.
      await page.click('#btn-back-to-list');
      await page.click('.free-guide-add summary');
      await fridgeRow.click(); // 1 -> 2 (teto)
      await page.waitForSelector('#guide-step-view:not(.hidden)', { timeout: 5000 });

      await page.click('#btn-back-to-list');
      await page.waitForSelector('#free-guide-list:not(.hidden)');
      await page.click('.free-guide-add summary');
      const fridgeRowAgain = page.locator('.free-guide-add-row[data-count-key="fridge"]');
      const disabled = await fridgeRowAgain.isDisabled();
      assert.equal(disabled, true);
      const status = await fridgeRowAgain.locator('.free-guide-add-row-status').textContent();
      assert.match(status || '', /máximo/i);
    } finally {
      await page.close();
    }
  });
});

// F1 (2026-08-06 — PLANO-PERFIS-MODOS-ELEMENTOS.md): gating de perfil ×
// Modo Profissional na UI real. Origem: o dono do produto, olhando o intake
// em Profissional, perguntou "devo ou não selecionar algo aqui?" — o perfil
// default ("essential") rendia 0 pontos fora da sequência livre nesse modo,
// sem nenhum sinal disso na tela. A parte pura (sem DOM) está em
// test/mode-profile-gating.test.js.
describe('F1 — gating de perfil × Modo Profissional (Playwright)', () => {
  let browser;
  let server;
  let origin;

  before(async () => {
    browser = await chromium.launch({ headless: true });
    server = createAsbuildoServer({ sessionToken: 'pro-profile-gating-secret' });
    origin = await listen(server);
  });

  after(async () => {
    await browser?.close();
    await closeServer(server);
  });

  it('entrar em Profissional com perfil inerte (essential, default) troca sozinho pra "Ambiente genérico" com toast desfazível', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntake(page);
      const before = await page.$eval('#cfg-profile', (el) => el.value);
      assert.equal(before, 'essential');

      await page.click('#btn-capture-mode-pro');
      await page.waitForSelector('#toast-host .app-toast', { timeout: 5000 });
      const toastMsg = await page.textContent('#toast-host .app-toast-msg');
      assert.match(toastMsg || '', /Essencial/);
      assert.match(toastMsg || '', /Ambiente genérico/);

      const afterValue = await page.$eval('#cfg-profile', (el) => el.value);
      assert.equal(afterValue, 'generic');

      // A option "essential" continua no <select>, mas desabilitada com o
      // motivo no próprio texto — não só o valor selecionado mudou.
      const essentialOpt = await page.$eval('#cfg-profile option[value="essential"]', (el) => ({
        disabled: el.disabled,
        text: el.textContent,
      }));
      assert.equal(essentialOpt.disabled, true);
      assert.match(essentialOpt.text || '', /não se aplica no Profissional/);

      // Desfazer no toast restaura o perfil original.
      await page.click('#toast-host .app-toast-undo');
      const restored = await page.$eval('#cfg-profile', (el) => el.value);
      assert.equal(restored, 'essential');
    } finally {
      await page.close();
    }
  });

  it('ajuda do checklist em Profissional mora no “i” (#info-lbl-cfg-profile), não num hint solto', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntake(page);
      assert.equal(await page.$('#cfg-profile-pro-note'), null);

      await page.click('#btn-capture-mode-pro');
      await page.waitForSelector('#toast-host .app-toast', { timeout: 5000 });
      await page.click('[aria-controls="info-lbl-cfg-profile"]');
      await page.waitForSelector('#info-lbl-cfg-profile:not(.hidden)', { timeout: 5000 });
      const text = await page.textContent('#info-lbl-cfg-profile');
      assert.match(text || '', /Modo Profissional/i);
      assert.match(text || '', /itens|verifica[çc][õo]es complementares/i);
    } finally {
      await page.close();
    }
  });

  it('em Profissional, "Prumo de parede" some da lista mas "Rebaixamento de teto" continua (só o seletor de rebaixo some, sanca fica)', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntake(page);
      await page.click('#btn-capture-mode-pro');
      await page.waitForSelector('#toast-host .app-toast', { timeout: 5000 });

      const wallPlumbRow = await page.$('[data-module-id="wall_plumb"]');
      assert.equal(wallPlumbRow, null, 'wall_plumb deveria estar escondido em modo pro');

      const ceilingDropRow = await page.$('[data-module-id="ceiling_drop"]');
      assert.ok(ceilingDropRow, 'ceiling_drop deveria continuar visível em modo pro');
      const deadQtySelect = await page.$('#qty-ceiling_drop-ceiling_drop');
      assert.equal(deadQtySelect, null, 'seletor de quantidade "Rebaixos" deveria ter sumido');
      const corniceQtySelect = await page.$('#qty-ceiling_drop-cornice');
      assert.ok(corniceQtySelect, 'seletor de quantidade "Sancas" deveria continuar');
    } finally {
      await page.close();
    }
  });

  it('sugestão de perfil relacionado: cozinha isolada → oferece unir com área de serviço, e vice-versa', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntake(page);

      const relatedHiddenDefault = await page.$eval('#cfg-profile-related', (el) => el.hidden);
      assert.equal(relatedHiddenDefault, true);

      await page.selectOption('#cfg-profile', 'kitchen');
      await page.waitForSelector('#cfg-profile-related:not(.hidden)', { timeout: 5000 });
      const promptText = await page.textContent('#cfg-profile-related');
      assert.match(promptText || '', /área de serviço/i);

      await page.click('#cfg-profile-related button');
      await page.waitForFunction(
        () =>
          /** @type {HTMLSelectElement} */ (document.getElementById('cfg-profile')).value ===
          'kitchen_service'
      );

      // Depois de unir, a sugestão vira a reversa (separar de novo).
      await page.waitForSelector('#cfg-profile-related:not(.hidden)', { timeout: 5000 });
      const reverseText = await page.textContent('#cfg-profile-related');
      assert.match(reverseText || '', /cômodo separado/i);
    } finally {
      await page.close();
    }
  });
});
