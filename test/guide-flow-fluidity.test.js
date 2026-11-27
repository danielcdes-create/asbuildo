/**
 * Auditoria de fluidez (2026-07-31): correções de navegação do guia
 * (Guiado/Lista livre) que só se comprovam com um DOM real — Playwright,
 * mesmo padrão de test/i18n-screens.test.js.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { openIntakeAdjustLater } from './helpers/intakeAdjustLater.js';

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
  await page.fill('#room-name', opts.description || 'E2E fluidez');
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

/**
 * Abre uma etapa no painel de coleta (captura única Profissional: paredes pelo
 * percurso #pro-guide-view/#pro-action-bar; diagonais, preparação e extras
 * por #free-guide-list / #free-guide-prerequisites).
 * @param {import('playwright').Page} page
 * @param {string} stepId
 */
async function ensureMenuReady(page) {
  const formVisible = await page.evaluate(
    () => document.getElementById('guide-step-view')?.classList.contains('hidden') === false
  );
  if (formVisible) {
    const back = page.locator('#btn-back-to-list');
    if (await back.isVisible()) await back.click();
    await page.waitForSelector('#guide-step-view', { state: 'hidden' });
  }
  const dismissTurn = page.locator('.pro-turn-continue, .pro-picker-cancel').first();
  if (await dismissTurn.isVisible().catch(() => false)) {
    await dismissTurn.click();
  }
  await page.waitForSelector('#free-guide-list:not(.hidden)');
  await page.evaluate(() => {
    document
      .querySelectorAll(
        '#free-guide-list details, #free-guide-prerequisites details, #pro-guide-view details'
      )
      .forEach((d) => {
        d.open = true;
      });
  });
}

/**
 * @param {import('playwright').Page} page
 * @param {string} stepId
 */
async function openMeasure(page, stepId) {
  await ensureMenuReady(page);

  if (stepId === 'pro_wall_1_length' || stepId === 'pro_wall_2_length') {
    const existingChip = page.locator(`#pro-guide-view [data-edit-id="${stepId}"]`).first();
    if ((await existingChip.count()) > 0) {
      await existingChip.click();
      await page.waitForSelector('#guide-step-view:not(.hidden)');
      return;
    }
    if (stepId === 'pro_wall_2_length') {
      const wall1Chip = page.locator('#pro-guide-view [data-edit-id="pro_wall_1_length"]');
      if ((await wall1Chip.count()) === 0) {
        await page.click('#pro-btn-add-wall');
        await page.waitForSelector('#guide-step-view:not(.hidden)');
        await ensureMenuReady(page);
      }
    }
    await page.click('#pro-btn-add-wall');
    await page.waitForSelector('#guide-step-view:not(.hidden)');
    return;
  }

  const row = page.locator(`.free-guide-row[data-step-id="${stepId}"]`).first();
  if ((await row.count()) === 0) {
    const proChip = page.locator(`#pro-guide-view [data-edit-id="${stepId}"]`).first();
    if ((await proChip.count()) > 0) {
      await proChip.click();
      await page.waitForSelector('#guide-step-view:not(.hidden)');
      return;
    }
    const countKey = stepId.startsWith('custom_')
      ? 'custom'
      : stepId.startsWith('pillar_')
        ? 'pillar'
        : null;
    if (countKey) {
      await page.locator('.free-guide-add').evaluate((el) => {
        el.open = true;
      });
      await page.locator(`.free-guide-add-row[data-count-key="${countKey}"]`).click();
      await page.waitForSelector('#guide-step-view:not(.hidden)');
      return;
    }
  }
  await row.click();
  await page.waitForSelector('#guide-step-view:not(.hidden)');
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
      await openMeasure(page, 'pro_wall_1_length');
      await page.fill('#r1', '1500');
      await page.fill('#r2', '1501');
      await page.fill('#r3', '1499');
      await page.click('#btn-open-home');
      await page.waitForSelector('#btn-home-back, #library-list', { timeout: 5000 });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));
      assert.equal(new URL(page.url()).hash, '#/projects');
      await page.click('#btn-home-back');
      const start = page.locator('#btn-start');
      if (await start.isVisible().catch(() => false)) {
        await start.click();
        await page.waitForSelector('#panel-guide:not(.hidden)', { timeout: 10000 });
      }
      await openMeasure(page, 'pro_wall_1_length');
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
      await openMeasure(page, 'pro_wall_1_length');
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
      await openIntakeAdjustLater(page);
      await page.selectOption('#cfg-profile', 'generic');
      await fillIntakeAndStart(page);
      await openMeasure(page, 'custom_1');
      const stepTitleBefore = await page.textContent('#step-title');
      assert.match(stepTitleBefore || '', /Medida extra 1/);
      await page.fill('#r1', '250');
      await page.fill('#r2', '251');
      await page.fill('#r3', '249');
      // NÃO preenche #custom-label de propósito.
      await page.click('#btn-advance-sequence');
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

  it('Ir à revisão permanece visível na lista e no formulário', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntakeAndStart(page, { description: 'Last-step review path' });
      const reviewOnList = await page.evaluate(() => {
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
      assert.equal(reviewOnList.missing, false);
      assert.equal(reviewOnList.hiddenClass, false);
      await openMeasure(page, 'pro_wall_1_length');
      assert.equal(await page.locator('#btn-to-review').isVisible(), true);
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
      // Repeat (mesmo ponto): pillar_1_width — paredes/pé-direito/aberturas são
      // amostragem espacial e NÃO pedem recoleta por variação de 40 mm.
      await openMeasure(page, 'pillar_1_width');
      await page.waitForSelector('#r1');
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
      await page.click('#btn-advance-sequence');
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
      await page.addInitScript(() => {
        localStorage.setItem('asbuildo_onboarding_done_v1', '1');
      });
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntakeAndStart(page, { description: 'Room A' });
      await openMeasure(page, 'pro_wall_1_length');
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

  it('Guiado: Confirmar e avançar abre a próxima medida no topo', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntakeAndStart(page);
      await openMeasure(page, 'pillar_1_width');
      const titleBefore = await page.textContent('#step-title');
      await page.fill('#r1', '3000');
      await page.fill('#r2', '3000');
      await page.fill('#r3', '3000');
      await page.click('#btn-field-confirm');
      await page.waitForFunction(
        (prev) => {
          const cur = document.getElementById('step-title')?.textContent || '';
          return Boolean(cur) && cur !== prev;
        },
        titleBefore,
        { timeout: 8000 }
      );
      assert.equal(await page.evaluate(() => window.scrollY), 0);
      assert.notEqual(await page.evaluate(() => document.activeElement?.id), 'r1');
      const collecting = await page.evaluate(() =>
        document.getElementById('panel-guide')?.classList.contains('is-collecting')
      );
      assert.equal(collecting, true);
    } finally {
      await page.close();
    }
  });

  it('Lista livre: abrir uma medida começa no topo', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      await page.addInitScript(() => {
        localStorage.setItem('asbuildo_onboarding_done_v1', '1');
      });
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntakeAndStart(page);
      await openMeasure(page, 'pro_wall_1_length');
      await ensureMenuReady(page);
      await page.locator('#pro-guide-view [data-edit-id="pro_wall_1_length"]').first().click();
      await page.waitForSelector('#guide-step-view:not(.hidden)');
      assert.equal(await page.evaluate(() => window.scrollY), 0);
      assert.notEqual(await page.evaluate(() => document.activeElement?.id), 'r1');
    } finally {
      await page.close();
    }
  });

  it('Guiado: parede espacial mostra 3 pontos, banner e croquis/originais visíveis', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntakeAndStart(page);
      await openMeasure(page, 'pro_wall_1_length');
      await page.waitForSelector('#r1');
      assert.match(await page.textContent('#label-r1'), /Base \(NPA|Ponto 1/);
      assert.match(await page.textContent('#label-r2'), /Meio \(bancada\)|Ponto 2/);
      assert.match(await page.textContent('#label-r3'), /Alto \(aéreos\)|Ponto 3/);
      const hint = page.locator('#spatial-sample-hint');
      assert.equal(await page.locator('#info-step-didactic').isVisible(), false);
      assert.match(await hint.textContent(), /móveis planejados|apertado/i);
      assert.match(await page.textContent('#step-how'), /3 alturas|pontos distintos/i);
      await page.click('#btn-step-info');
      assert.equal(await page.locator('#info-step-didactic').isVisible(), true);
      assert.equal(await hint.isVisible(), true);
      const stripDisplay = await page.evaluate(() => {
        const body = document.querySelector(
          '#session-photos-strip-guide .session-photos-strip-body'
        );
        return body ? globalThis.getComputedStyle(body).display : 'missing';
      });
      assert.notEqual(stripDisplay, 'none');
      assert.notEqual(stripDisplay, 'missing');
      const thumbs = await page.locator('#guide-wide-gallery .wide-photo-thumb').count();
      assert.ok(thumbs >= 1, 'original da intake visível no guia');
    } finally {
      await page.close();
    }
  });

  it('Lista livre: 3 pontos + Próxima da lista abre a próxima coleta', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    try {
      await page.addInitScript(() => {
        localStorage.setItem('asbuildo_onboarding_done_v1', '1');
      });
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntakeAndStart(page);
      await openMeasure(page, 'pro_wall_2_length');
      await openMeasure(page, 'pro_wall_1_length');
      const titleBefore = await page.textContent('#step-title');
      assert.match(await page.textContent('#label-r1'), /Base \(NPA|Ponto 1/);
      assert.equal(await page.locator('#info-step-didactic').isVisible(), false);
      assert.match(await page.textContent('#step-how'), /3 alturas|pontos distintos/i);
      await page.click('#btn-step-info');
      assert.equal(await page.locator('#spatial-sample-hint').isVisible(), true);
      const advance = page.locator('#btn-advance-sequence');
      assert.equal(await advance.isVisible(), true);
      assert.match(await advance.textContent(), /Avançar à sequência|Próxima da (sequência|lista)/);
      await advance.click();
      await page.waitForFunction((prev) => {
        const cur = document.getElementById('step-title')?.textContent || '';
        return Boolean(cur) && cur !== prev;
      }, titleBefore);
      const stillForm = await page.evaluate(
        () => document.getElementById('guide-step-view')?.classList.contains('hidden') === false
      );
      assert.equal(stillForm, true);
    } finally {
      await page.close();
    }
  });

  it('lista salva o trio antes de saltar para outra medida', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntakeAndStart(page);
      await openMeasure(page, 'pro_wall_2_length');
      await openMeasure(page, 'pro_wall_1_length');
      await page.fill('#r1', '3000');
      await page.fill('#r2', '3001');
      await page.fill('#r3', '2999');
      await openMeasure(page, 'pro_wall_2_length');
      const saved = await page.evaluate(() =>
        JSON.parse(localStorage.getItem('asbuildo_session_v1'))
      );
      assert.equal(saved.currentStepId, 'pro_wall_2_length');
      assert.equal(saved.measures.pro_wall_1_length.asBuiltMm, 3000);
      await openMeasure(page, 'pro_wall_1_length');
      assert.equal(await page.inputValue('#r2'), '3001');
    } finally {
      await page.close();
    }
  });

  it('lista mantém o formulário aberto quando a medida extra precisa de nome', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await openIntakeAdjustLater(page);
      await page.selectOption('#cfg-profile', 'generic');
      await fillIntakeAndStart(page);
      await openMeasure(page, 'custom_1');
      await page.fill('#r1', '250');
      await page.fill('#r2', '251');
      await page.fill('#r3', '249');
      await page.click('#btn-back-to-list');
      assert.match(await page.textContent('#step-title'), /Medida extra 1/);
      assert.match(await page.textContent('#measure-msg'), /o que está medindo/i);
      assert.equal(await page.inputValue('#r1'), '250');
    } finally {
      await page.close();
    }
  });

  for (const [label, target] of [
    ['Sequência', '#btn-back-to-list'],
    ['Revisão', '#btn-to-review'],
    ['Escopo', '#btn-back-intake'],
    ['Home', '#btn-open-home'],
  ]) {
    it('anotação salva na etapa correta ao sair por ' + label + ' antes do debounce', async () => {
      const page = await browser.newPage();
      try {
        await page.goto(origin, { waitUntil: 'domcontentloaded' });
        await fillIntakeAndStart(page);
        await ensureMenuReady(page);
        await page.locator('#free-guide-prerequisites .free-guide-row').first().click();
        await page.waitForSelector('#guide-step-view:not(.hidden)');
        const before = await page.evaluate(() =>
          JSON.parse(localStorage.getItem('asbuildo_session_v1'))
        );
        const text = 'Conferido antes de sair por ' + label;
        // Digitar e navegar no mesmo ciclo garante que o debounce não executou.
        await page.evaluate(
          ({ target, text }) => {
            const input = document.getElementById('free-notes');
            input.value = text;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            document.querySelector(target).click();
          },
          { target, text }
        );
        const saved = await page.evaluate(() =>
          JSON.parse(localStorage.getItem('asbuildo_session_v1'))
        );
        assert.equal(saved.measures[before.currentStepId]?.notes, text);
        if (saved.currentStepId !== before.currentStepId) {
          assert.notEqual(saved.measures[saved.currentStepId]?.notes, text);
        }
      } finally {
        await page.close();
      }
    });
  }

  it('origem e nível permanecem gravados ao trocar de etapa antes do debounce', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntakeAndStart(page);
      await openMeasure(page, 'setup_datum');
      assert.equal(await page.locator('#datum-origin-note').isVisible(), true);
      await page.evaluate(() => {
        for (const [id, value] of [
          ['free-notes', 'Nível conferido'],
          ['datum-origin-note', 'Batente da entrada'],
          ['datum-level-label', 'Fita azul'],
          ['datum-level-mm', '1200'],
        ]) {
          const input = document.getElementById(id);
          input.value = value;
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
        document.getElementById('btn-back-to-list').click();
      });
      const saved = await page.evaluate(() =>
        JSON.parse(localStorage.getItem('asbuildo_session_v1'))
      );
      assert.equal(saved.measures.setup_datum.notes, 'Nível conferido');
      assert.equal(saved.datum.originNote, 'Batente da entrada');
      assert.equal(saved.datum.levelMarkLabel, 'Fita azul');
      assert.equal(saved.datum.levelMarkMm, 1200);
      await openMeasure(page, 'setup_datum');
      assert.equal(await page.inputValue('#datum-origin-note'), 'Batente da entrada');
    } finally {
      await page.close();
    }
  });

  it('Refazer mantém fotos, notas, nome e cota de projeto ao recolher uma medida', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await openIntakeAdjustLater(page);
      await page.selectOption('#cfg-profile', 'generic');
      await fillIntakeAndStart(page);
      await openMeasure(page, 'custom_1');
      await page.fill('#custom-label', 'Frente da bancada');
      await page.fill('#measure-notes', 'Conferir face acabada');
      await page.fill('#design-mm', '2000');
      await page.click('#inst-tape');
      const chooserPromise = page.waitForEvent('filechooser');
      await page.click('#btn-step-photo-camera');
      const chooser = await chooserPromise;
      await chooser.setFiles({
        name: 'referencia.png',
        mimeType: 'image/png',
        buffer: await page.screenshot(),
      });
      await page.waitForFunction(
        () =>
          JSON.parse(
            localStorage.getItem(
              'asbuildo_sess_' + JSON.parse(localStorage.getItem('asbuildo_session_v1')).id
            )
          ).measures.custom_1?.attachments?.length === 1
      );
      await page.fill('#r1', '1999');
      await page.fill('#r2', '2000');
      await page.fill('#r3', '2001');
      await page.click('#btn-field-confirm');
      await openMeasure(page, 'custom_1');
      const before = await page.evaluate(
        () =>
          JSON.parse(
            localStorage.getItem(
              'asbuildo_sess_' + JSON.parse(localStorage.getItem('asbuildo_session_v1')).id
            )
          ).measures.custom_1
      );
      assert.equal(before.asBuiltMm, 2000);
      await page.fill('#measure-notes', 'Orientação atualizada antes de refazer');
      await page.click('#btn-measure-redo');
      const after = await page.evaluate(
        () =>
          JSON.parse(
            localStorage.getItem(
              'asbuildo_sess_' + JSON.parse(localStorage.getItem('asbuildo_session_v1')).id
            )
          ).measures.custom_1
      );
      for (const field of [
        'customLabel',
        'designMm',
        'designFace',
        'instrument',
        'face',
        'attachments',
      ]) {
        assert.deepEqual(after[field], before[field], field + ' preservado');
      }
      for (const field of [
        'reading1',
        'reading2',
        'reading3',
        'asBuiltMm',
        'safeMm',
        'meanMm',
        'medianMm',
        'minMm',
        'maxMm',
        'spreadMm',
      ]) {
        assert.equal(after[field], null, field + ' limpo');
      }
      assert.equal(after.notes, 'Orientação atualizada antes de refazer');
      assert.equal(after.status, 'pending');
      assert.equal(await page.inputValue('#r1'), '');
      assert.equal(await page.inputValue('#custom-label'), 'Frente da bancada');
      assert.equal(
        await page.inputValue('#measure-notes'),
        'Orientação atualizada antes de refazer'
      );
      assert.equal(await page.inputValue('#design-mm'), '2000');
      assert.equal(await page.locator('#final-box').isVisible(), false);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));
      if (await page.locator('#btn-start').isVisible()) await page.click('#btn-start');
      await page.waitForSelector('#panel-guide:not(.hidden)');
      await openMeasure(page, 'custom_1');
      assert.equal(
        await page.inputValue('#measure-notes'),
        'Orientação atualizada antes de refazer'
      );
      assert.equal(await page.inputValue('#custom-label'), 'Frente da bancada');
      assert.equal(await page.inputValue('#design-mm'), '2000');
      await page.fill('#r1', '2002');
      await page.fill('#r2', '2002');
      await page.fill('#r3', '2002');
      await page.click('#btn-field-confirm');
      const remeasured = await page.evaluate(
        () =>
          JSON.parse(
            localStorage.getItem(
              'asbuildo_sess_' + JSON.parse(localStorage.getItem('asbuildo_session_v1')).id
            )
          ).measures.custom_1
      );
      assert.equal(remeasured.asBuiltMm, 2002);
      assert.deepEqual(remeasured.attachments, before.attachments);
      assert.equal(remeasured.notes, 'Orientação atualizada antes de refazer');
    } finally {
      await page.close();
    }
  });

  it('coleta parcial bloqueia saída, mantém leituras e permite continuar após completar o trio', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntakeAndStart(page);
      await openMeasure(page, 'pro_wall_2_length');
      await openMeasure(page, 'pro_wall_1_length');
      await page.fill('#r1', '3000');
      await page.click('#btn-advance-sequence');
      assert.match(await page.textContent('#step-title'), /Parede 1/);
      assert.equal(await page.inputValue('#r1'), '3000');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'r2');
      assert.equal(await page.getAttribute('#r2', 'aria-invalid'), 'true');
      assert.match(await page.textContent('#measure-msg'), /Complete as 3 leituras.*Limpar última/);
      await page.fill('#r2', '3001');
      assert.equal(await page.getAttribute('#r2', 'aria-invalid'), null);
      await page.click('#btn-back-to-list');
      assert.match(await page.textContent('#step-title'), /Parede 1/);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'r3');
      assert.equal(await page.inputValue('#r2'), '3001');
      await page.fill('#r3', '2999');
      assert.equal(await page.locator('#measure-msg').isVisible(), false);
      assert.equal(await page.getAttribute('#r3', 'aria-invalid'), null);
      await openMeasure(page, 'pro_wall_2_length');
      const saved = await page.evaluate(() =>
        JSON.parse(localStorage.getItem('asbuildo_session_v1'))
      );
      assert.equal(saved.currentStepId, 'pro_wall_2_length');
      assert.equal(saved.measures.pro_wall_1_length.asBuiltMm, 3000);
    } finally {
      await page.close();
    }
  });

  it('edição parcial preserva medida anterior e permite sair após limpar os campos', async () => {
    const page = await browser.newPage();
    try {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await fillIntakeAndStart(page);
      await openMeasure(page, 'pro_wall_1_length');
      await page.click('#inst-tape');
      await page.fill('#r1', '3000');
      await page.fill('#r2', '3000');
      await page.fill('#r3', '3000');
      await page.click('#btn-field-confirm');
      await openMeasure(page, 'pro_wall_1_length');
      const before = await page.evaluate(
        () => JSON.parse(localStorage.getItem('asbuildo_session_v1')).measures.pro_wall_1_length
      );
      await page.fill('#r1', '3100');
      await page.fill('#r2', '');
      await page.click('#btn-to-review');
      assert.equal(await page.locator('#panel-review').isVisible(), false);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'r2');
      assert.equal(await page.inputValue('#r1'), '3100');
      const blocked = await page.evaluate(
        () => JSON.parse(localStorage.getItem('asbuildo_session_v1')).measures.pro_wall_1_length
      );
      assert.deepEqual(blocked, before);
      await page.click('#btn-clear-last-reading');
      await page.click('#btn-clear-last-reading');
      assert.equal(await page.inputValue('#r1'), '');
      assert.equal(await page.inputValue('#r2'), '');
      assert.equal(await page.inputValue('#r3'), '');
      assert.equal(await page.locator('#measure-msg').isVisible(), false);
      await page.click('#btn-to-review');
      assert.equal(await page.locator('#panel-review').isVisible(), true);
      const after = await page.evaluate(
        () => JSON.parse(localStorage.getItem('asbuildo_session_v1')).measures.pro_wall_1_length
      );
      assert.deepEqual(after, before);
    } finally {
      await page.close();
    }
  });
});
