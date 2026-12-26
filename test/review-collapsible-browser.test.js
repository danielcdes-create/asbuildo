// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { hydrateSession, recordTripleMeasure } from '../js/domain/session.js';
import { saveSessionToLibrary } from '../js/domain/sessionLibrary.js';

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

test('3 · Revisar: todas as seções iniciam recolhidas, expandem/recolhem, isolam ícone i e preservam estado em ações (mobile e desktop)', async () => {
  const server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
  const browser = await chromium.launch({ headless: true });

  try {
    let session = hydrateSession(PAINEL_FIXTURE);
    const pid = session.activeProjectId;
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
    // Adiciona uma etapa inacessível e uma porta medida para popular subgrupos de Cobertura fotográfica
    session.measures[`target_${pid}::electrical_1_x`] = {
      status: 'unmeasured',
      unmeasuredReason: 'Móvel na frente',
      attachments: [],
    };
    const seedEntries = buildSeededStorageEntries(session);

    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.route('**/api/ai/diagnostics', (route) =>
      route.fulfill({
        json: { ok: true, executiveSummary: 'Síntese IA determinística de validação.' },
      })
    );
    await page.addInitScript((entries) => {
      localStorage.setItem('asbuildo_onboarding_done_v1', '1');
      localStorage.setItem(
        'asbuildo_ai_photo_consent_v1',
        JSON.stringify({ granted: true, version: 1, grantedAt: '2026-12-08T00:00:00.000Z' })
      );
      for (const [k, v] of entries) {
        localStorage.setItem(k, v);
      }
    }, seedEntries);

    await page.goto(
      `http://127.0.0.1:${port}/#/room/${encodeURIComponent(session.id)}/review/check`,
      { waitUntil: 'domcontentloaded' }
    );
    await page.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));
    await page.waitForSelector('#panel-review:not(.hidden)');

    // 1. Todas as seções recolhíveis iniciam recolhidas por padrão nas 4 sub-abas
    for (const tabId of ['check', 'drawings', 'measures', 'export', 'check']) {
      await page.click(`#review-tab-${tabId}`);
      assert.equal(
        await page.locator('#panel-review details[open]').count(),
        0,
        `Sub-aba ${tabId} não pode ter nenhum <details> aberto ao carregar`
      );
    }

    // Sem botão global de expandir/recolher tudo
    assert.equal(
      await page
        .locator('#panel-review button', { hasText: /expandir tudo|recolher tudo/i })
        .count(),
      0
    );

    // Cabeçalhos informativos visíveis mesmo recolhidos + barras laterais preservadas em Pendências e Alertas
    assert.match(
      await page.locator('#review-pendencies > details > summary').innerText(),
      /Pendências \(\d+\)/
    );
    assert.match(
      await page.locator('#review-alerts > details > summary').innerText(),
      /Alertas \(3\)/
    );
    assert.match(
      await page.locator('#photo-evidence-coverage > details > summary').innerText(),
      /Cobertura fotográfica \(\d+\)/
    );
    assert.match(
      await page.locator('#missing-checklist > details > summary').innerText(),
      /O que falta \(checklist\)/
    );
    assert.match(
      await page.locator('#trade-completeness > details > summary').innerText(),
      /O que falta para planejar \(ofício\)/
    );
    assert.match(
      await page.locator('details[data-review-section="diag-findings"] > summary').innerText(),
      /Achados e recomendações técnicas \(\d+\)/
    );

    const accentBorders = await page.evaluate(() => {
      const pend = document.getElementById('review-pendencies');
      const alerts = document.getElementById('review-alerts');
      return {
        pendBorderLeft: pend ? window.getComputedStyle(pend).borderLeftWidth : '0px',
        alertsBorderLeft: alerts ? window.getComputedStyle(alerts).borderLeftWidth : '0px',
      };
    });
    assert.equal(accentBorders.pendBorderLeft, '3px');
    assert.equal(accentBorders.alertsBorderLeft, '3px');

    // 2. Isolamento do botão de informação (i): não dispara expandir/recolher quando fechado nem quando aberto
    for (const [secSel, tipId] of [
      ['#photo-evidence-coverage', '#info-photo-evidence'],
      ['#missing-checklist', '#info-missing'],
      ['#trade-completeness', '#info-trade-completeness'],
    ]) {
      const details = page.locator(`${secSel} > details.review-collapsible-details`);
      const infoBtn = page.locator(`${secSel} > button.review-collapsible-info-btn`);
      const tipPanel = page.locator(tipId);

      assert.equal(await details.evaluate((el) => el.open), false);
      await infoBtn.click();
      assert.equal(
        await details.evaluate((el) => el.open),
        false,
        `${secSel}: clicar no botão i recolhido não pode expandir a seção`
      );
      assert.equal(
        await tipPanel.isVisible(),
        true,
        `${tipId} deve ficar visível mesmo com seção recolhida`
      );

      await infoBtn.click();
      assert.equal(await tipPanel.isVisible(), false);
      assert.equal(await details.evaluate((el) => el.open), false);

      // Agora com a seção aberta: clicar em i exibe ajuda acima da lista sem recolher a seção
      await details.locator('> summary').click();
      assert.equal(await details.evaluate((el) => el.open), true);
      await infoBtn.click();
      assert.equal(
        await details.evaluate((el) => el.open),
        true,
        `${secSel}: clicar no botão i com seção aberta não pode recolhê-la`
      );
      assert.equal(await tipPanel.isVisible(), true);
      await infoBtn.click();
      await details.locator('> summary').click();
      assert.equal(await details.evaluate((el) => el.open), false);
    }

    // 3. Expandir/recolher por clique e por teclado (Enter / Space), inclusive Cobertura fotográfica + subgrupos
    const photoOuter = page.locator(
      '#photo-evidence-coverage > details.review-collapsible-details'
    );
    await photoOuter.locator('> summary').focus();
    await page.keyboard.press('Enter');
    assert.equal(await photoOuter.evaluate((el) => el.open), true);
    const firstSubgroup = page
      .locator('#photo-evidence-groups details[data-evidence-group]')
      .first();
    assert.equal(await firstSubgroup.evaluate((el) => el.open), false);
    await firstSubgroup.locator('> summary').click();
    assert.equal(await firstSubgroup.evaluate((el) => el.open), true);
    await firstSubgroup.locator('> summary').click();
    assert.equal(await firstSubgroup.evaluate((el) => el.open), false);
    await photoOuter.locator('> summary').focus();
    await page.keyboard.press('Space');
    assert.equal(await photoOuter.evaluate((el) => el.open), false);

    // 4. Preservação de estado durante interações internas
    const alertsDetails = page.locator('#review-alerts > details.review-collapsible-details');
    await alertsDetails.locator('> summary').click();
    assert.equal(await alertsDetails.evaluate((el) => el.open), true);

    // Ação "Manter referência" reduz Alertas de 3 para 2 e preserva Alertas aberto
    await page
      .locator(
        `#review-alerts-list button[data-alert-action="keep"][data-step-id="target_${pid}::diagonal_b"]`
      )
      .click();
    assert.match(await page.locator('#review-alerts-heading').innerText(), /Alertas \(2\)/);
    assert.equal(
      await alertsDetails.evaluate((el) => el.open),
      true,
      'Manter referência não deve recolher Alertas'
    );

    // Ação "Descartar leitura" atualiza contador (2 -> 1) e preserva Alertas aberto
    await page
      .locator(
        `#review-alerts-list button[data-alert-action="discard"][data-step-id="target_${pid}::diagonal_a"]`
      )
      .click();
    assert.match(await page.locator('#review-alerts-heading').innerText(), /Alertas \(1\)/);
    assert.equal(
      await alertsDetails.evaluate((el) => el.open),
      true,
      'Descartar leitura não deve recolher Alertas'
    );

    // Ação "Nova versão do levantamento" preserva O que falta para planejar (ofício) aberto
    const tradeDetails = page.locator('#trade-completeness > details.review-collapsible-details');
    await tradeDetails.locator('> summary').click();
    assert.equal(await tradeDetails.evaluate((el) => el.open), true);
    await page.click('#btn-survey-revision');
    assert.equal(
      await tradeDetails.evaluate((el) => el.open),
      true,
      'Nova versão do levantamento não deve recolher O que falta para planejar'
    );

    // Ação "Gerar síntese executiva (IA)" preserva Achados e recomendações técnicas aberto
    const findingsDetails = page.locator('details[data-review-section="diag-findings"]');
    await findingsDetails.locator('> summary').click();
    assert.equal(await findingsDetails.evaluate((el) => el.open), true);
    await page.click('[data-action="synthesize-ai-diagnostics"]');
    await page.getByText('Síntese IA determinística de validação.').waitFor();
    assert.equal(
      await page.locator('details[data-review-section="diag-findings"]').evaluate((el) => el.open),
      true,
      'Gerar síntese IA não deve recolher Achados e recomendações técnicas'
    );

    await page.click('#review-tab-measures');
    assert.equal(await page.locator('#review-body .review-design-input').count(), 0);
    await page.click('#review-tab-check');
    await page.click('#technical-diagnostics-review [data-action="reopen-survey-revision"]');

    // Aba Medidas: editar cota de projeto preserva Tabela de medidas aberta + testar botão i
    await page.click('#review-tab-measures');
    const measuresDetails = page.locator(
      '#review-measures-section > details.review-collapsible-details'
    );
    assert.equal(await measuresDetails.evaluate((el) => el.open), false);
    await page.click('#review-measures-section > button.review-collapsible-info-btn');
    assert.equal(await measuresDetails.evaluate((el) => el.open), false);
    assert.equal(await page.locator('#info-review-table').isVisible(), true);
    await page.click('#review-measures-section > button.review-collapsible-info-btn');

    await measuresDetails.locator('> summary').click();
    assert.equal(await measuresDetails.evaluate((el) => el.open), true);
    const firstDesignInput = page.locator('#review-body .review-design-input').first();
    await firstDesignInput.fill('2300');
    await firstDesignInput.press('Enter');
    assert.equal(
      await measuresDetails.evaluate((el) => el.open),
      true,
      'Salvar cota de projeto não deve recolher Tabela de medidas'
    );

    // Sem overflow horizontal em mobile (390px) e desktop (1280px)
    const mobileNoOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 2
    );
    assert.equal(mobileNoOverflow, true, 'Mobile 390px sem overflow horizontal');

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.click('#review-tab-check');
    const desktopNoOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 2
    );
    assert.equal(desktopNoOverflow, true, 'Desktop 1280px sem overflow horizontal');

    // 5. Navegar para 2 · Medir via "Abrir etapa →" e reentrar em 3 · Revisar:
    // reentrar na aba 3 · Revisar volta a iniciar todas as seções recolhidas por padrão
    const plumbBtn = page
      .locator('details[data-review-section="diag-findings"] button[data-step-id*="::plumb"]')
      .first();
    await plumbBtn.click();
    await page.waitForSelector('#panel-guide:not(.hidden)');
    await page.click('#badge-review');
    await page.waitForSelector('#panel-review:not(.hidden)');
    assert.equal(
      await page.locator('#panel-review details[open]').count(),
      0,
      'Reentrar na aba 3 · Revisar deve iniciar todas as seções recolhidas por padrão'
    );
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
