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

test('v2.2.3 browser: Manter referência resolve Alertas (1 -> 0) com Desfazer, botão Descartar não fica azul primário e prumo de 11 mm não alerta', async () => {
  const server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
  const browser = await chromium.launch({ headless: true });

  try {
    // 1. Com desaprumo severo (26 mm no fixture), há exatamente 1 alerta e podemos testar "Manter referência" + estilo de botões + Desfazer
    const session = hydrateSession(PAINEL_FIXTURE);
    const pid = session.activeProjectId;
    const plumbId = `target_${pid}::plumb`;
    const seedEntries = buildSeededStorageEntries(session);

    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.route('**/api/ai/diagnostics', (route) =>
      route.fulfill({
        json: { ok: true, executiveSummary: 'Síntese técnica determinística.' },
      })
    );
    await page.addInitScript((entries) => {
      if (sessionStorage.getItem('__v223_seeded') === '1') return;
      sessionStorage.setItem('__v223_seeded', '1');
      localStorage.setItem('asbuildo_onboarding_done_v1', '1');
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

    const alertsSection = page.locator('#review-alerts');
    assert.equal(await alertsSection.evaluate((el) => el.classList.contains('hidden')), false);
    assert.match(await page.locator('#review-alerts-heading').innerText(), /Alertas \(1\)/);

    // Expande Alertas (1)
    await page.locator('#review-alerts > details.review-collapsible-details > summary').click();

    // Verifica que "Descartar leitura" usa ghost-danger (fundo transparente, NUNCA azul sólido primário)
    const discardBtn = page.locator(
      `#review-alerts-list button[data-alert-action="discard"][data-step-id="${plumbId}"]`
    );
    const discardBg = await discardBtn.evaluate(
      (el) => window.getComputedStyle(el).backgroundColor
    );
    assert.equal(
      discardBg === 'rgba(0, 0, 0, 0)' || discardBg === 'transparent',
      true,
      `Descartar leitura não pode ter fundo azul primário; obteve: ${discardBg}`
    );

    // Clica em "Manter referência" -> seção Alertas fecha/oculta (0 alertas), mostra toast com Desfazer e zera KPI COM ALERTA
    await page
      .locator(`#review-alerts-list button[data-alert-action="keep"][data-step-id="${plumbId}"]`)
      .click();
    assert.equal(
      await alertsSection.evaluate((el) => el.classList.contains('hidden')),
      true,
      'Após Manter referência no único alerta, #review-alerts deve ficar oculto (0 alertas)'
    );
    assert.match(
      await page.locator('#toast-host .app-toast-msg').innerText(),
      /Referência mantida/i
    );

    await page.locator('#review-tab-measures').click();
    assert.equal(
      await page.locator('.review-kpi-card[data-kpi="alert"] .review-kpi-value').innerText(),
      '0'
    );

    // Recarrega a página e confirma que o aceite persistiu no localStorage
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));
    await page.locator('#review-tab-check').click();
    assert.equal(await alertsSection.evaluate((el) => el.classList.contains('hidden')), true);

    // 2. Cenário exato da captura de tela do usuário: Desvio de prumo = 11 mm não gera nenhum alerta nem sequer antes de clicar em Manter!
    let session11 = hydrateSession(PAINEL_FIXTURE);
    session11 = recordTripleMeasure(session11, plumbId, 11, 11, 11, '', undefined, {
      instrument: 'tape',
      plumbDirection: 'in',
    }).session;
    const seed11 = buildSeededStorageEntries(session11);
    const page2 = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page2.addInitScript((entries) => {
      localStorage.setItem('asbuildo_onboarding_done_v1', '1');
      for (const [k, v] of entries) {
        localStorage.setItem(k, v);
      }
    }, seed11);
    await page2.goto(
      `http://127.0.0.1:${port}/#/room/${encodeURIComponent(session11.id)}/review/check`,
      { waitUntil: 'domcontentloaded' }
    );
    await page2.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));
    assert.equal(
      await page2.locator('#review-alerts').evaluate((el) => el.classList.contains('hidden')),
      true,
      'Prumo de 11 mm deve entrar direto sem alerta em 3 · Revisar'
    );
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
