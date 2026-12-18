// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { hydrateSession } from '../js/domain/session.js';
import { saveSessionToLibrary } from '../js/domain/sessionLibrary.js';
import { focusedProWallHtml } from '../js/ui/focusedProWallView.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PAINEL_FIXTURE = JSON.parse(
  readFileSync(join(__dirname, 'fixtures/painel-tv-suite-2304.json'), 'utf8')
);

function buildSeededStorageEntries(session) {
  /** @type {Map<string, string>} */
  const map = new Map();
  const fakeStore = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, String(v));
    },
    removeItem: (k) => {
      map.delete(k);
    },
    get length() {
      return map.size;
    },
    key: (idx) => Array.from(map.keys())[idx] ?? null,
  };
  saveSessionToLibrary(session, fakeStore);
  return Array.from(map.entries());
}

test('parede focada reserva o vermelho para coleta obrigatória ou pendência registrada', () => {
  const session = hydrateSession(PAINEL_FIXTURE);
  const render = () =>
    focusedProWallHtml({
      session,
      $: () => null,
      escapeHtml: (s) => String(s ?? ''),
      fmt: (mm) => `${mm} mm`,
      onOpenMeasure() {},
      onReview() {},
    });
  const html = render();
  assert.doesNotMatch(html, /<details[^>]*\bopen\b/);
  assert.doesNotMatch(html, /\b(?:has-pendency|measure-pending|measure-issue-pending)\b/);
  assert.match(html, /data-focused-wall-measure="setup_datum"/);

  const prefix = 'target_p_27fa3119dec34ecaa2570d86f34b709b::';
  const plumb = session.measures[prefix + 'plumb'];
  session.measures[prefix + 'diagonal_a'] = { ...plumb, status: 'pending', asBuiltMm: null };
  session.measures[prefix + 'flatness_1'] = { ...plumb, status: 'pending', asBuiltMm: null };
  assert.doesNotMatch(render(), /\b(?:has-pendency|measure-pending|measure-issue-pending)\b/);

  session.measureConflicts = {
    plumb: { measureId: prefix + 'plumb', variants: [plumb, { ...plumb, asBuiltMm: 30 }] },
  };
  assert.match(
    render(),
    /class="pro-chip-edit measure-issue-pending"[^>]*data-focused-wall-measure="[^"]+::plumb"/
  );
  delete session.measureConflicts.plumb;

  delete session.measures[prefix + 'baseboard_height'];
  const missingRequired = render();
  assert.match(
    missingRequired,
    /class="pro-chip-edit measure-pending"[^>]*data-focused-wall-measure="[^"]+::baseboard_height"/
  );
  assert.match(
    missingRequired,
    /class="free-guide-section context-help has-pendency"[^>]*data-focused-wall-group="Condições e apoios do trecho"/
  );

  session.measures[prefix + 'plumb'] = { ...plumb, status: 'recollect', needsRecollect: true };
  assert.match(
    render(),
    /class="pro-chip-edit measure-pending"[^>]*data-focused-wall-measure="[^"]+::plumb"/
  );
});

test('parede focada mantém o aviso técnico na revisão e permite voltar ao datum e exportar', async () => {
  const server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
  const browser = await chromium.launch({ headless: true });

  try {
    const hydrated = hydrateSession(PAINEL_FIXTURE);
    const seedEntries = buildSeededStorageEntries(hydrated);
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });

    await page.addInitScript((entries) => {
      for (const [k, v] of entries) {
        localStorage.setItem(k, v);
      }
      /** @type {any} */ (window).__ANDROID_CALLS__ = [];
      /** @type {any} */ (window).__TAURI__ = {
        core: { invoke: async () => ({ ok: true }) },
      };
      /** @type {any} */ (window).__ASBUILDO_ANDROID__ = {
        saveToDownloads: (fileName, mimeType, base64Data, share) => {
          /** @type {any} */ (window).__ANDROID_CALLS__.push({
            fileName,
            mimeType,
            base64Data,
            share,
          });
          return JSON.stringify({
            ok: true,
            path: `Download/Asbuildo/${fileName}`,
          });
        },
      };
    }, seedEntries);

    await page.goto(`http://127.0.0.1:${port}/#/room/${encodeURIComponent(hydrated.id)}/measure`, {
      waitUntil: 'domcontentloaded',
    });
    await page.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));
    await page.waitForSelector('#pro-focused-wall');

    // Todos os grupos do painel recolhidos por padrão
    const openGroups = await page.locator('#pro-focused-wall details[open]').count();
    assert.equal(openGroups, 0);

    // O desaprumo registrado e os extras sem coleta não deixam a seção vermelha.
    const condGroup = page.locator('[data-focused-wall-group="Condições e apoios do trecho"]');
    assert.notEqual(
      await condGroup.evaluate((el) => window.getComputedStyle(el).borderTopColor),
      'rgb(240, 113, 120)'
    );
    await condGroup.locator('> summary').click();
    const plumbBtn = page.locator(
      '[data-focused-wall-measure="target_p_27fa3119dec34ecaa2570d86f34b709b::plumb"]'
    );
    assert.notEqual(
      await plumbBtn.evaluate((el) => window.getComputedStyle(el).borderTopColor),
      'rgb(240, 113, 120)'
    );
    assert.equal(await page.locator('#pro-focused-wall .pro-chip-edit.measure-pending').count(), 0);

    // Ir para Revisar -> Conferência -> testar clique em "Ir à medida ->" do datum
    await page.locator('[data-focused-wall-review]').click();
    await page.waitForSelector('#technical-diagnostics-review');
    const diagReviewText = await page.locator('#technical-diagnostics-review').innerText();
    assert.match(
      diagReviewText,
      /Referência geométrica \(datum físico de origem e nível\) não estabelecida/
    );
    assert.doesNotMatch(diagReviewText, /Comprimento vertical efetivo do desaprumo/);
    const datumBtn = page.locator(
      '#technical-diagnostics-review [role="status"] button[data-step-id="setup_datum"]'
    );
    assert.equal(await datumBtn.isVisible(), true);
    await datumBtn.click();

    await page.waitForSelector('#guide-step-view:not(.hidden)');
    await page.waitForSelector('#setup-datum-fields:not(.hidden)');
    assert.equal(await page.locator('#datum-origin-note').isVisible(), true);
    await page.fill('#datum-origin-note', 'Canto esquerdo sobre piso acabado');
    await page.locator('#datum-origin-note').dispatchEvent('change');

    // Voltar à revisão e validar que bloqueio datum_undefined desapareceu
    await page.locator('#btn-to-review').click();
    await page.waitForSelector('#technical-diagnostics-review');
    assert.equal(
      await page
        .locator('#technical-diagnostics-review button[data-step-id="setup_datum"]')
        .count(),
      0
    );

    // Exportar -> Baixar pacote do levantamento via bridge Android
    await page.locator('#review-tab-export').click();
    await page.locator('#review-export-advanced-section > details > summary').click();
    await page.locator('#btn-survey-pack').click();
    await page.waitForFunction(() => /** @type {any} */ (window).__ANDROID_CALLS__.length === 1);
    const calls = await page.evaluate(() => /** @type {any} */ (window).__ANDROID_CALLS__);
    assert.equal(calls[0].mimeType, 'application/zip');
    assert.equal(calls[0].share, true);
    assert.match(calls[0].fileName, /^asbuildo-levantamento-Suite-Painel_TV_Suite-v\d+\.zip$/);
    const zip = Buffer.from(calls[0].base64Data, 'base64');
    const files = new Map();
    for (let offset = 0; zip.readUInt32LE(offset) === 0x04034b50;) {
      const size = zip.readUInt32LE(offset + 18);
      const nameSize = zip.readUInt16LE(offset + 26);
      const start = offset + 30 + nameSize + zip.readUInt16LE(offset + 28);
      files.set(
        zip.toString('utf8', offset + 30, offset + 30 + nameSize),
        zip.toString('utf8', start, start + size)
      );
      offset = start + size;
    }
    assert.deepEqual(
      [...files.keys()],
      [
        'relatorio.txt',
        'medidas.csv',
        'cad-bim.txt',
        'cad-bim.json',
        'lista-de-corte.txt',
        'fichas-de-instalacao.txt',
        'conferencia-do-levantamento.txt',
      ]
    );
    assert.match(files.get('relatorio.txt'), /Coleta básica completa/);
    assert.doesNotMatch(
      files.get('conferencia-do-levantamento.txt'),
      /\(nenhuma interferência registrada\)/
    );
    assert.equal(
      await page
        .locator('#export-mode option[value="dxf"]')
        .evaluate((el) => /** @type {HTMLOptionElement} */ (el).disabled),
      true
    );
    assert.match(
      await page.locator('#copy-msg').innerText(),
      /Arquivo salvo em Download\/Asbuildo\//
    );

    await page.locator('#export-mode').selectOption('csv');
    await page.locator('#btn-download-export').click();
    await page.waitForFunction(() => /** @type {any} */ (window).__ANDROID_CALLS__.length === 2);
    const individual = await page.evaluate(() => /** @type {any} */ (window).__ANDROID_CALLS__[1]);
    assert.equal(individual.mimeType, 'text/csv');
    assert.match(individual.fileName, /-medidas\.csv$/);
    assert.equal(
      Buffer.from(individual.base64Data, 'base64').toString('utf8'),
      files.get('medidas.csv')
    );
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('NT-ASB-ENG-2026-12-01 FIX-C1: Revisão sincroniza PENDENTES=0 com Pendências=0 e exibe Alertas (3) com ações rápidas sem quebrar badge', async () => {
  const server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
  const browser = await chromium.launch({ headless: true });

  try {
    let session = hydrateSession(PAINEL_FIXTURE);
    const pid = session.activeProjectId;
    const { recordTripleMeasure } = await import('../js/domain/session.js');
    session = recordTripleMeasure(
      session,
      `target_${pid}::diagonal_a`,
      3482,
      3482,
      3476,
      '',
      undefined,
      { instrument: 'd9' }
    ).session;
    session = recordTripleMeasure(
      session,
      `target_${pid}::diagonal_b`,
      3473,
      3470,
      3482,
      '',
      undefined,
      { instrument: 'd9' }
    ).session;
    const seedEntries = buildSeededStorageEntries(session);
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.addInitScript((entries) => {
      for (const [k, v] of entries) {
        localStorage.setItem(k, v);
      }
    }, seedEntries);

    await page.goto(
      `http://127.0.0.1:${port}/#/room/${encodeURIComponent(session.id)}/review/check`,
      { waitUntil: 'domcontentloaded' }
    );
    await page.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));

    // Pendências obrigatórias = 0; Alertas = 3 (diagonal_a, diagonal_b, plumb)
    assert.equal(await page.locator('#review-pendencies-list li').count(), 0);
    await page.waitForSelector('#review-alerts:not([hidden])');
    assert.match(await page.locator('#review-alerts-heading').innerText(), /Alertas \(3\)/);
    const alertsDetails = page.locator('#review-alerts > details.review-collapsible-details');
    assert.equal(await alertsDetails.evaluate((el) => el.open), false);
    await alertsDetails.locator('> summary').click();
    assert.equal(await alertsDetails.evaluate((el) => el.open), true);
    assert.equal(await page.locator('#review-alerts-list .review-alert-item').count(), 3);

    // Cobertura fotográfica explica foto geral da sessão quando 0 etapas individuais têm foto vinculada
    assert.match(
      await page.locator('#photo-evidence-summary').innerText(),
      /foto geral registrada/i
    );

    // Badge nunca quebra linha ("white-space: nowrap")
    const badgeNoWrap = await page
      .locator('#review-alerts-list .review-alert-badge')
      .first()
      .evaluate((el) => window.getComputedStyle(el).whiteSpace);
    assert.equal(badgeNoWrap, 'nowrap');

    // Aba Medidas -> KPI PENDENTES = 0 e COM ALERTA = 3 batendo 1:1 com Conferência
    await page.locator('#review-tab-measures').click();
    assert.equal(
      await page.locator('.review-kpi-card[data-kpi="pending"] .review-kpi-value').innerText(),
      '0'
    );
    assert.equal(
      await page.locator('.review-kpi-card[data-kpi="alert"] .review-kpi-value').innerText(),
      '3'
    );

    // Ação rápida "Descartar leitura" reduz Alertas de 3 para 2 preservando a seção aberta
    await page.locator('#review-tab-check').click();
    await page
      .locator(
        `#review-alerts-list button[data-alert-action="discard"][data-step-id="target_${pid}::diagonal_a"]`
      )
      .click();
    assert.match(await page.locator('#review-alerts-heading').innerText(), /Alertas \(2\)/);
    assert.equal(
      await page
        .locator('#review-alerts > details.review-collapsible-details')
        .evaluate((el) => el.open),
      true
    );
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
