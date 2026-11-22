/**
 * Modo Profissional — fluxo completo no guia real (Playwright), mesmo
 * padrão de test/capture-mode-flow.test.js: inserir paredes com ângulos
 * variados, adicionar uma abertura hospedada, desfazer só o último item,
 * editar reabre o formulário certo, fechar perímetro com gap mostra aviso
 * sem bloquear.
 */
import { after, before, describe, it } from 'node:test';
import { testScreenshotPath } from './helpers/screenshotPath.js';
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
 * Entra no guia já em Modo Profissional.
 * @param {import('playwright').Page} page
 * @param {string} origin
 */
async function startProGuide(page, origin) {
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));
  await page.fill('#room-name', 'E2E Modo Profissional');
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
  await page.waitForSelector('#pro-guide-view:not(.hidden)', { timeout: 10000 });
}

/**
 * Preenche as 3 leituras do campo atualmente aberto e confirma.
 * @param {import('playwright').Page} page
 * @param {number} mm
 */
async function fillAndConfirm(page, mm) {
  await page.fill('#r1', String(mm));
  await page.fill('#r2', String(mm));
  await page.fill('#r3', String(mm));
  await page.click('#btn-field-confirm');
}

/**
 * Adiciona uma parede com o ângulo/sentido padrão (90° esquerda).
 * @param {import('playwright').Page} page
 * @param {number} mm
 */
async function addWallDefault(page, mm) {
  await page.click('#pro-btn-add-wall');
  await page.waitForSelector('#step-title');
  await fillAndConfirm(page, mm);
  await page.waitForSelector('.pro-turn-picker');
  await page.click('.pro-turn-default');
  await page.waitForSelector('#pro-guide-view .pro-timeline');
}

/** Depois de medir uma abertura o coach da parede volta — segue sem regravar o canto. */
async function continueAfterOpening(page) {
  await page.waitForSelector('.pro-turn-continue');
  await page.click('.pro-turn-continue');
  await page.waitForSelector('#pro-guide-view .pro-timeline');
}

describe('Modo Profissional — fluxo completo no guia (Playwright)', () => {
  let browser;
  let server;
  let origin;

  before(async () => {
    browser = await chromium.launch({ headless: true });
    server = createAsbuildoServer({ sessionToken: 'pro-guide-flow-secret' });
    origin = await listen(server);
  });

  after(async () => {
    await browser?.close();
    await closeServer(server);
  });

  it('preparação vem antes da coleta e a cota não encosta na parede única', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      await startProGuide(page, origin);
      assert.equal(
        await page.locator('#free-guide-prerequisites .free-guide-prep').isVisible(),
        true
      );
      const order = await page.evaluate(() => {
        const prep = document.querySelector('.free-guide-prep'),
          required = document.querySelector('.free-guide-required'),
          pro = document.getElementById('pro-guide-view');
        return {
          hasRequired: Boolean(required),
          prepBeforePro: !!(
            prep &&
            pro &&
            prep.compareDocumentPosition(pro) & window.Node.DOCUMENT_POSITION_FOLLOWING
          ),
        };
      });
      assert.equal(order.hasRequired, false);
      assert.equal(order.prepBeforePro, true);
      await page.locator('.free-guide-prep > summary').click();
      assert.equal(
        await page.locator('.free-guide-prep .free-guide-row').first().isVisible(),
        true
      );
      await page.locator('.free-guide-prep > summary').click();
      await addWallDefault(page, 2062);
      const separated = await page.locator('#pro-plan-preview svg').evaluate((svg) => {
        const text = svg.querySelector('.pfp-label').getBBox();
        const wall = svg.querySelector('.pfp-room').getBBox();
        return text.y + text.height < wall.y - 2 || text.y > wall.y + wall.height + 2;
      });
      assert.equal(separated, true);
      await page
        .locator('#pro-plan-preview')
        .screenshot({ path: testScreenshotPath('artifacts/parede-unica-cota-legivel.png') });
      assert.equal(
        await page.locator('#free-guide-prerequisites .free-guide-prep').isVisible(),
        true
      );
    } finally {
      await page.close();
    }
  });

  it('resumo compacto: ajuda recolhida, ações consistentes e sem overflow no celular', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      await startProGuide(page, origin);
      await addWallDefault(page, 2062);
      const summary = page.locator('.pro-room-summary');
      assert.equal(await summary.getAttribute('open'), null);
      assert.equal(await summary.locator('.pro-count-line').isVisible(), false);
      await summary.locator('summary').first().click();
      assert.equal(await summary.locator('.pro-count-line').isVisible(), true);
      await summary.locator('summary').first().focus();
      await page.keyboard.press('Enter');
      assert.equal(await summary.locator('.pro-count-line').isVisible(), false);
      const handoff = page.locator('.pro-handoff');
      assert.equal(await handoff.locator('details').first().getAttribute('open'), null);
      assert.equal(await handoff.locator('[data-pro-review]').getAttribute('class'), 'secondary');
      await page.locator('.pro-item-extras').first().scrollIntoViewIfNeeded();
      await page.screenshot({ path: testScreenshotPath('artifacts/pro-layout-wall-mobile.png') });
      await handoff.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: testScreenshotPath('artifacts/pro-layout-handoff-mobile.png'),
      });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        true
      );
      const buttons = await page
        .locator('.pro-item-extras > .pro-chip-add')
        .evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().height));
      assert.ok(buttons.every((height) => height >= 44));
    } finally {
      await page.close();
    }
  });

  it('atalhos no celular levam ao trecho e abrem uma parede anterior com foco visível', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      await startProGuide(page, origin);
      await addWallDefault(page, 4000);
      await page.click('#pro-btn-add-wall');
      await fillAndConfirm(page, 3000);
      await page.screenshot({
        path: testScreenshotPath('ux-pro-wall-shortcuts-mobile.png'),
        fullPage: false,
      });
      for (const id of ['pro-wall-details', 'pro-wall-elements', 'pro-wall-next']) {
        await page.locator(`[data-pro-jump="${id}"]`).focus();
        await page.keyboard.press('Enter');
        assert.equal(await page.evaluate(() => document.activeElement?.id), id);
        const target = await page.locator(`#${id}`).boundingBox();
        const topbar = await page.locator('#app-topbar').boundingBox();
        assert.ok(target.y >= topbar.y + topbar.height, 'destino abaixo do cabeçalho fixo');
        assert.ok(target.y < 844, 'destino visível no celular');
      }
      await page.click('[data-pro-summary]');
      await page.selectOption('#pro-wall-select', 'pro-wall-1');
      assert.equal(await page.locator('#pro-wall-1').evaluate((el) => el.open), true);
      assert.equal(
        await page.locator('#pro-wall-1 > summary').evaluate((el) => el === document.activeElement),
        true
      );
      await page.locator('#pro-wall-1 .pro-item-edit').click();
      await fillAndConfirm(page, 4100);
      await page.click('[data-pro-summary]');
      assert.equal(await page.locator('#pro-wall-1 .pro-item-value').textContent(), '4.100 mm');
      assert.equal(await page.locator('.pro-item-wall').count(), 2);
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
      );
      await page.selectOption('#pro-wall-select', 'pro-wall-1');
      await page.screenshot({
        path: testScreenshotPath('ux-pro-navigation-mobile.png'),
        fullPage: false,
      });
    } finally {
      await page.close();
    }
  });

  it('insere 4 paredes com ângulos variados: timeline correta, planta gerada', async () => {
    const page = await browser.newPage();
    try {
      await startProGuide(page, origin);

      await addWallDefault(page, 4000);
      // 2ª parede: ângulo custom (não 90°) — testa o picker "Outro ângulo…".
      // Input agora é o ÂNGULO INTERNO do canto (105°), não a deflexão —
      // equivale à mesma geometria (turnDeg=75°, esquerda) que a versão
      // anterior deste teste exercitava com a deflexão direto.
      await page.click('#pro-btn-add-wall');
      await fillAndConfirm(page, 3000);
      await page.waitForSelector('.pro-turn-picker');
      await page.click('[data-turn-other]');
      await page.fill('#pro-turn-custom-deg', '105');
      await page.click('#pro-turn-custom-confirm');
      await page.waitForSelector('#pro-guide-view .pro-timeline');

      await addWallDefault(page, 4000);
      await addWallDefault(page, 3000);

      const titles = await page.$$eval('.pro-item-title', (els) => els.map((e) => e.textContent));
      assert.deepEqual(titles, ['Parede 1', 'Parede 2', 'Parede 3', 'Parede 4']);
      const turnTexts = await page.$$eval('.pro-item-turn', (els) => els.map((e) => e.textContent));
      assert.match(turnTexts[1], /105°/);

      const svg = await page.$eval('#pro-plan-preview', (el) => el.innerHTML);
      assert.match(svg, /class="pfp-room"/);
      assert.match(svg, /4 parede\(s\)/);
    } finally {
      await page.close();
    }
  });

  it('adiciona porta hospedada numa parede: timeline mostra posição + dimensões', async () => {
    const page = await browser.newPage();
    try {
      await startProGuide(page, origin);
      await addWallDefault(page, 4000);
      await addWallDefault(page, 3000);

      await page.click('#pro-btn-add-opening');
      await page.waitForSelector('.pro-picker-chip[data-type]');
      await page.click('[data-type="door"]');
      await page.waitForSelector('.pro-picker-row');
      await page.click('[data-host-wall-id="prow_1"]');
      await page.waitForSelector('#step-title');
      assert.match(await page.textContent('#step-title'), /canto esquerdo da Parede 1/);

      await fillAndConfirm(page, 500); // offset
      await page.waitForSelector('#step-title');
      assert.match(await page.textContent('#step-title'), /canto direito/i);
      await fillAndConfirm(page, 2700); // end offset
      await page.waitForSelector('#step-title');
      assert.match(await page.textContent('#step-title'), /largura/i);
      await fillAndConfirm(page, 800); // width
      await page.waitForSelector('#step-title');
      assert.match(await page.textContent('#step-title'), /altura/i);
      await fillAndConfirm(page, 2100); // height
      await page.waitForSelector('#step-title');
      assert.match(await page.textContent('#step-title'), /espessura/i);
      await fillAndConfirm(page, 150); // thickness
      await page.waitForSelector('#step-title');
      assert.match(await page.textContent('#step-title'), /diagonal 1/i);
      await fillAndConfirm(page, 2247); // opening diagonal 1
      await page.waitForSelector('#step-title');
      assert.match(await page.textContent('#step-title'), /diagonal 2/i);
      await fillAndConfirm(page, 2247); // opening diagonal 2
      await continueAfterOpening(page);

      const openingRow = await page.textContent('.pro-item-opening');
      assert.match(openingRow, /Porta 1/);
      assert.match(openingRow, /na Parede 1, a 500 mm desde o canto esquerdo/);
      assert.match(openingRow, /800 mm.*2\.100 mm/);
      const nested = await page.$('.pro-item-wall .pro-item-opening');
      assert.ok(nested, 'abertura deve ficar dentro da parede anfitriã');
      const sibling = await page.$('.pro-timeline > li > .pro-item-opening');
      assert.equal(sibling, null, 'abertura não compete com Parede N no topo do percurso');
    } finally {
      await page.close();
    }
  });

  it('desfazer remove só o último item; itens anteriores não ganham botão de desfazer', async () => {
    const page = await browser.newPage();
    try {
      await startProGuide(page, origin);
      await addWallDefault(page, 4000);
      await addWallDefault(page, 3000);

      let undoButtons = await page.$$('.pro-item-undo');
      assert.equal(undoButtons.length, 1);
      const beforeCount = await page.$$eval('.pro-item', (els) => els.length);
      await page.click('.pro-item-undo');
      await page.waitForFunction(
        (n) => document.querySelectorAll('.pro-item').length === n,
        beforeCount - 1
      );
      const titles = await page.$$eval('.pro-item-title', (els) => els.map((e) => e.textContent));
      assert.deepEqual(titles, ['Parede 1']);
      undoButtons = await page.$$('.pro-item-undo');
      assert.equal(undoButtons.length, 1); // agora só Parede 1 tem o botão
    } finally {
      await page.close();
    }
  });

  it('"Avançar à sequência" abre a próxima coleta sem voltar ao menu', async () => {
    const page = await browser.newPage();
    try {
      await startProGuide(page, origin);
      await addWallDefault(page, 4000);

      await page.locator('.pro-room-summary > summary').click();
      await page.click('#pro-guide-view [data-edit-id="pro_ceiling_height_default"]');
      await page.waitForSelector('#step-title');
      assert.match(await page.textContent('#step-title'), /Pé-direito padrão/);

      const advance = page.locator('#btn-advance-sequence');
      await assert.equal(await advance.isVisible(), true);
      await assert.equal(await advance.isDisabled(), false);
      await advance.click();

      await page.waitForFunction(
        () =>
          document.getElementById('step-title')?.textContent &&
          !/Pé-direito padrão/.test(document.getElementById('step-title').textContent)
      );
      const stillInForm = await page.evaluate(
        () => document.getElementById('guide-step-view')?.classList.contains('hidden') === false
      );
      assert.equal(stillInForm, true);
      const menuHidden = await page.evaluate(() =>
        document.getElementById('pro-guide-view')?.classList.contains('hidden')
      );
      assert.equal(menuHidden, true);
    } finally {
      await page.close();
    }
  });

  it('"Editar" reabre o formulário do item e Voltar retorna à parede de origem', async () => {
    const page = await browser.newPage();
    try {
      await startProGuide(page, origin);
      await addWallDefault(page, 4000);

      await page.click('.pro-item-wall .pro-item-edit');
      await page.waitForSelector('#step-title');
      assert.match(await page.textContent('#step-title'), /Parede 1 — comprimento/);
      const backText = await page.textContent('#btn-back-to-list');
      assert.match(backText, /Parede 1/i);

      await page.click('#btn-back-to-list');
      await page.waitForSelector('#pro-guide-view:not(.hidden)');
      const proHidden = await page.evaluate(() =>
        document.getElementById('pro-guide-view')?.classList.contains('hidden')
      );
      assert.equal(proHidden, false);
      assert.match(await page.textContent('#pro-picker-heading'), /Parede 1/);
    } finally {
      await page.close();
    }
  });

  it('fechar perímetro com gap intencional mostra aviso no SVG, sem bloquear a ação', async () => {
    const page = await browser.newPage();
    try {
      await startProGuide(page, origin);
      // Retângulo levemente errado de propósito (3500 em vez de 3000) — gap real no fechamento.
      await addWallDefault(page, 4000);
      await addWallDefault(page, 3000);
      await addWallDefault(page, 3500);
      await addWallDefault(page, 3000);

      await page.click('#pro-btn-toggle-close');
      await page.waitForFunction(() =>
        document.getElementById('pro-btn-toggle-close')?.textContent?.includes('Reabrir')
      );
      const svg = await page.$eval('#pro-plan-preview', (el) => el.innerHTML);
      assert.match(svg, /desvio de/i);
      assert.match(svg, /pfp-gap/);
      // Ação não ficou bloqueada — o botão continua clicável (reabre sem travar).
      await page.click('#pro-btn-toggle-close');
      await page.waitForFunction(() =>
        document.getElementById('pro-btn-toggle-close')?.textContent?.includes('Fechar')
      );
    } finally {
      await page.close();
    }
  });

  // Achado de smoke test manual pós-implementação: a linha de contagem
  // passou a mostrar perímetro/área (achado P2-6 da auditoria de UX), mas
  // a primeira versão esqueceu de converter mm² → m² antes de formatar —
  // "área 7.680.000 m²" em vez de "área 7,68 m²". Trava a conversão certa.
  it('retângulo 3200×2400 fechado: linha de contagem mostra perímetro e ÁREA EM M² (não mm²)', async () => {
    const page = await browser.newPage();
    try {
      await startProGuide(page, origin);
      await addWallDefault(page, 3200);
      await addWallDefault(page, 2400);
      await addWallDefault(page, 3200);
      await addWallDefault(page, 2400);
      await page.click('#pro-btn-toggle-close');
      await page.waitForFunction(() =>
        document.getElementById('pro-btn-toggle-close')?.textContent?.includes('Reabrir')
      );
      const countText = await page.textContent('.pro-count-line');
      assert.match(countText, /perímetro 11\.200 mm/);
      assert.match(countText, /área 7,68 m²/);
      assert.doesNotMatch(countText, /7\.680\.000/);
      const closureText = await page.evaluate(
        () => document.querySelector('#pro-guide-view .alert.success')?.textContent
      );
      assert.match(closureText, /desvio 0 mm/);
    } finally {
      await page.close();
    }
  });

  it('não fica troca de modo dentro do guia — segmented-control aposentado do DOM (INA03)', async () => {
    const page = await browser.newPage();
    try {
      await startProGuide(page, origin);
      const removed = await page.evaluate(
        () => document.getElementById('guide-mode-toggle-wrap') === null
      );
      assert.equal(removed, true);
    } finally {
      await page.close();
    }
  });

  // Achado P0-1 da auditoria de UX: #pro-guide-view vinha DEPOIS de
  // #free-guide-list no DOM, então o construtor da sequência ficava a até
  // ~4 telas de rolagem do topo com a timeline cheia. Corrigido: ordem no
  // DOM + barra de ações fixa (#pro-action-bar) que nunca sai da viewport.
  it('layout: #pro-guide-view vem antes de #free-guide-list no DOM; #pro-action-bar continua na viewport mesmo com 8 paredes', async () => {
    const page = await browser.newPage();
    try {
      await startProGuide(page, origin);

      const domOrder = await page.evaluate(() => {
        const html = document.getElementById('panel-guide').innerHTML;
        return html.indexOf('id="pro-guide-view"') < html.indexOf('id="free-guide-list"');
      });
      assert.equal(domOrder, true);

      for (let i = 0; i < 8; i++) await addWallDefault(page, 2000);

      const bar = await page.evaluate(() => {
        const el = document.getElementById('pro-action-bar');
        const r = el.getBoundingClientRect();
        return {
          hidden: el.classList.contains('hidden'),
          top: r.top,
          bottom: r.bottom,
          vh: window.innerHeight,
        };
      });
      assert.equal(bar.hidden, false);
      assert.ok(
        bar.top >= 0 && bar.bottom <= bar.vh,
        `barra fora da viewport: ${JSON.stringify(bar)}`
      );
    } finally {
      await page.close();
    }
  });

  // Achados P0-3/P0-4 da auditoria de UX: os chevrons ‹ › da barra de
  // polegar e a faixa numerada (#step-nav) navegavam/mostravam o catálogo
  // ESTÁTICO inteiro, sem sentido nenhum em modo pro (sem "etapa anterior/
  // próxima" linear). E #pro-action-bar nunca pode aparecer junto de
  // #field-action-bar (teriam ações conflitantes na mesma zona do polegar).
  it('dentro do formulário de uma parede em modo pro: chevrons de campo e #step-nav escondidos; barras fixas nunca visíveis juntas', async () => {
    const page = await browser.newPage();
    try {
      await startProGuide(page, origin);
      await page.click('#pro-btn-add-wall');
      await page.waitForSelector('#step-title');

      const state = await page.evaluate(() => ({
        fieldPrevHidden: document.getElementById('btn-field-prev')?.classList.contains('hidden'),
        fieldNextHidden: document.getElementById('btn-field-next')?.classList.contains('hidden'),
        stepNavHidden: document.getElementById('step-nav')?.classList.contains('hidden'),
        fieldBarHidden: document.getElementById('field-action-bar')?.classList.contains('hidden'),
        proBarHidden: document.getElementById('pro-action-bar')?.classList.contains('hidden'),
      }));
      assert.equal(state.fieldPrevHidden, true);
      assert.equal(state.fieldNextHidden, true);
      assert.equal(state.stepNavHidden, true);
      // Dentro do FORMULÁRIO, quem manda é a barra de polegar normal — a
      // barra do percurso fica escondida (nunca as duas juntas).
      assert.equal(state.fieldBarHidden, false);
      assert.equal(state.proBarHidden, true);

      // De volta à timeline (menu do builder): inverte — barra do percurso
      // aparece, a de polegar some.
      await fillAndConfirm(page, 3000);
      await page.waitForSelector('.pro-turn-picker');
      await page.click('.pro-turn-default');
      await page.waitForSelector('#pro-guide-view .pro-timeline');
      const back = await page.evaluate(() => ({
        fieldBarHidden: document.getElementById('field-action-bar')?.classList.contains('hidden'),
        proBarHidden: document.getElementById('pro-action-bar')?.classList.contains('hidden'),
      }));
      assert.equal(back.fieldBarHidden, true);
      assert.equal(back.proBarHidden, false);
    } finally {
      await page.close();
    }
  });

  // Achado P0-2 da auditoria de UX: ao confirmar o comprimento, o picker de
  // ângulo abria fora da tela (o usuário via só a faixa de fotos e achava
  // que nada tinha acontecido).
  it('picker de ângulo abre a página no topo após confirmar o comprimento', async () => {
    const page = await browser.newPage();
    try {
      await startProGuide(page, origin);
      await page.click('#pro-btn-add-wall');
      await page.waitForSelector('#step-title');
      await fillAndConfirm(page, 3200);
      await page.waitForSelector('.pro-turn-picker');
      assert.equal(await page.evaluate(() => window.scrollY), 0);
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'pro-picker-heading');
    } finally {
      await page.close();
    }
  });

  it('ponta-a-ponta: 6 paredes (com ângulo não-reto) + 2 aberturas em paredes diferentes + fechar → revisão mostra planta E elevações por parede', async () => {
    const page = await browser.newPage();
    try {
      await startProGuide(page, origin);

      // Hexágono irregular: 5 paredes com o giro padrão (90° esquerda) e 1
      // com ângulo interno custom (255°, reentrante — equivale à mesma
      // geometria de "75° direita" no modelo antigo de deflexão) via "Outro
      // ângulo…" — prova que o motor aceita ângulo/sentido livre, não só
      // múltiplos de 90° à esquerda. Não precisa fechar perfeitamente pra
      // este teste (só interessa que as 2 seções da revisão apareçam com
      // conteúdo real).
      for (let i = 0; i < 6; i++) {
        await page.click('#pro-btn-add-wall');
        await page.waitForSelector('#step-title');
        await fillAndConfirm(page, 2500);
        await page.waitForSelector('.pro-turn-picker');
        if (i === 2) {
          await page.click('[data-turn-other]');
          await page.fill('#pro-turn-custom-deg', '255');
          await page.click('#pro-turn-custom-confirm');
        } else {
          await page.click('.pro-turn-default');
        }
        await page.waitForSelector('#pro-guide-view .pro-timeline');
      }

      // Janela na Parede 1.
      await page.click('#pro-btn-add-opening');
      await page.waitForSelector('.pro-picker-chip[data-type]');
      await page.click('[data-type="window"]');
      await page.waitForSelector('.pro-picker-row');
      await page.click('[data-host-wall-id="prow_1"]');
      await fillAndConfirm(page, 300); // offset
      await page.waitForSelector('#step-title');
      await fillAndConfirm(page, 1200); // end offset
      await page.waitForSelector('#step-title');
      await fillAndConfirm(page, 1000); // sill_height
      await page.waitForSelector('#step-title');
      await fillAndConfirm(page, 1200); // opening_height
      await page.waitForSelector('#step-title');
      await fillAndConfirm(page, 1000); // width
      await page.waitForSelector('#step-title');
      await fillAndConfirm(page, 150); // thickness
      await page.waitForSelector('#step-title');
      await fillAndConfirm(page, 1562); // window diagonal 1
      await page.waitForSelector('#step-title');
      await fillAndConfirm(page, 1562); // window diagonal 2
      await continueAfterOpening(page);

      // Nicho na Parede 4.
      await page.click('#pro-btn-add-opening');
      await page.waitForSelector('.pro-picker-chip[data-type]');
      await page.click('[data-type="niche"]');
      await page.waitForSelector('.pro-picker-row');
      await page.click('[data-host-wall-id="prow_4"]');
      await fillAndConfirm(page, 200); // offset
      await page.waitForSelector('#step-title');
      await fillAndConfirm(page, 1700); // end offset
      await page.waitForSelector('#step-title');
      await fillAndConfirm(page, 600); // width
      await page.waitForSelector('#step-title');
      await fillAndConfirm(page, 400); // height
      await page.waitForSelector('#step-title');
      await fillAndConfirm(page, 900); // depth
      await page.waitForSelector('#step-title');
      await fillAndConfirm(page, 800); // floor_height
      await continueAfterOpening(page);

      // Pé-direito padrão agora fica dentro do resumo do ambiente.
      await page.locator('.pro-room-summary > summary').click();
      await page.click('#pro-guide-view [data-edit-id="pro_ceiling_height_default"]');
      await page.waitForSelector('#step-title');
      await fillAndConfirm(page, 2700);
      // Confirmar agora avança à próxima coleta; volta à timeline para fechar o perímetro.
      const backVisible = await page.locator('#btn-back-to-list').isVisible();
      if (backVisible) await page.click('#btn-back-to-list');
      await page.waitForSelector('#pro-guide-view:not(.hidden)');

      await page.click('#pro-btn-toggle-close');
      await page.waitForFunction(() =>
        document.getElementById('pro-btn-toggle-close')?.textContent?.includes('Reabrir')
      );

      const wallCountText = await page.textContent('.pro-count-line');
      assert.match(wallCountText, /6 parede\(s\)/);
      assert.match(wallCountText, /2 elemento\(s\)/);

      // Vai pra revisão — planta + vista frontal + vista de perfil no grupo
      // Desenhos (não um único bloco rolável).
      await page.click('#btn-to-review');
      await page.waitForSelector('#panel-review:not(.hidden)');
      await page.click('#review-tab-drawings');
      await page.waitForSelector('#review-group-drawings:not(.hidden)');

      const floorPlanSvg = await page.$eval('#floor-plan-panel', (el) => el.innerHTML);
      assert.match(floorPlanSvg, /Planta livre/);
      assert.match(floorPlanSvg, /6 parede/);

      const elevationsHidden = await page.evaluate(() =>
        document.getElementById('pro-elevations-panel')?.classList.contains('hidden')
      );
      assert.equal(elevationsHidden, false);
      const elevationCards = await page.$$('.pro-elevation-card');
      assert.equal(elevationCards.length, 6);
      const elevationsHtml = await page.$eval('#pro-elevations-panel', (el) => el.innerHTML);
      assert.match(elevationsHtml, /Janela/);
      assert.match(elevationsHtml, /Nicho/);

      const profileHost = await page.$eval('#review-profile-elevations', (el) => ({
        hidden: el.classList.contains('hidden'),
        html: el.innerHTML,
      }));
      assert.equal(profileHost.hidden, false);
      assert.match(profileHost.html, /perfil|Z →/i);

      const perimeterText = await page.textContent('#perimeter-panel');
      assert.match(perimeterText, /Modo Profissional/);
      assert.match(perimeterText, /fechado/);
    } finally {
      await page.close();
    }
  });

  it('vazio: croqui de partida + coach da Parede 1; extras só depois da primeira parede', async () => {
    const page = await browser.newPage();
    try {
      await startProGuide(page, origin);
      const preview = await page.$eval('#pro-plan-preview', (el) => el.innerHTML);
      assert.match(preview, /Comece pela Parede 1/);
      assert.match(preview, /ENTRADA/);
      const coach = await page.textContent('.pro-coach');
      assert.match(coach, /Parede 1/);
      assert.equal(await page.$('.pro-presence-row'), null);
      assert.equal(await page.locator('[data-wall-detail]').count(), 0);
      const extrasMenu = await page.textContent('#free-guide-list');
      assert.doesNotMatch(extrasMenu, /Obrigatório para planejar/);
      assert.doesNotMatch(extrasMenu, /Adicionar elemento/);
      assert.equal(await page.locator('#free-guide-list .free-guide-section').count(), 0);

      await addWallDefault(page, 3200);
      const wall = page.locator('.pro-item-wall');
      assert.equal(await wall.locator('[data-wall-detail]').count(), 4);
      assert.match(await wall.textContent(), /Rebaixo/);
      assert.match(await wall.textContent(), /Rodapé/);
      await wall.locator('[data-wall-detail="ceilingDrop"]').click();
      assert.match(await page.textContent('#step-title'), /rebaixo/i);
    } finally {
      await page.close();
    }
  });

  it('cozinha em U: Ambiente aberto termina o percurso sem exigir fechar o polígono', async () => {
    const page = await browser.newPage();
    try {
      await startProGuide(page, origin);
      await addWallDefault(page, 4000);
      await addWallDefault(page, 3000);
      await addWallDefault(page, 4000);
      const finishBtn = page.locator('#pro-btn-finish-open');
      assert.equal(await finishBtn.isDisabled(), false);
      await finishBtn.click();
      await page.waitForFunction(() =>
        document.getElementById('pro-btn-toggle-close')?.textContent?.includes('Continuar')
      );
      const svg = await page.$eval('#pro-plan-preview', (el) => el.innerHTML);
      assert.match(svg, /Ambiente aberto/i);
      assert.match(svg, /pfp-open-span/);
      const coach = await page.textContent('.pro-coach');
      assert.match(coach, /Ambiente aberto/);
      const count = await page.textContent('.pro-count-line');
      assert.match(count, /3 parede/);
    } finally {
      await page.close();
    }
  });

  it('depois da parede: coach pergunta esquerda/direita e abertura nesta parede', async () => {
    const page = await browser.newPage();
    try {
      await startProGuide(page, origin);
      await page.click('#pro-btn-add-wall');
      await fillAndConfirm(page, 4000);
      await page.waitForSelector('.pro-turn-picker');
      const body = await page.textContent('.pro-turn-picker');
      assert.match(body, /À esquerda/);
      assert.match(body, /À direita/);
      assert.match(body, /Porta nesta parede/);
      assert.match(body, /ambiente aberto/i);
      await page.click('[data-turn-dir="right"]');
      await page.waitForSelector('#pro-guide-view .pro-timeline');
      const turnText = await page.textContent('.pro-item-turn');
      assert.match(turnText, /direita/);
      const svg = await page.$eval('#pro-plan-preview', (el) => el.innerHTML);
      assert.match(svg, /class="pfp-room"/);
      assert.match(svg, /P1/);
    } finally {
      await page.close();
    }
  });
});
