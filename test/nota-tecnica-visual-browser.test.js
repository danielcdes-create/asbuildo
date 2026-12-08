// @ts-check
/**
 * Validação visual e E2E em navegador real (Playwright Chromium) das evoluções da Nota Técnica (§20–§30, §34.3):
 *  - Painel de Diagnóstico Técnico e Portão de Fabricação com navegação 1-clique para a etapa
 *  - Elevação frontal cotada + Perfil lateral esquemático Y×Z (sem planta falsa 2420×12 mm)
 *  - Transparência de cálculo ("Como calculamos") e orientação contextual em 5 pontos com SVG no Guia
 *  - Responsividade mobile (390 px) e renderização do Relatório Executivo HTML/PDF
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { hydrateSession } from '../js/domain/session.js';
import { saveSessionToLibrary } from '../js/domain/sessionLibrary.js';
import { projectSteps } from '../js/domain/surveyProjects.js';
import {
  buildIllustratedReportHtml,
  exportCadBimJson,
  exportHumanReport,
  exportMeasuresCsv,
} from '../js/domain/export.js';
import { testScreenshotPath } from './helpers/screenshotPath.js';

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

test('E2E & Visual: Revisão orientada à ação, elevação cotada, tooltip 5-pontos e PDF executivo (Painel TV Suíte)', async () => {
  const server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
  const browser = await chromium.launch({ headless: true });

  try {
    const hydrated = hydrateSession(PAINEL_FIXTURE);
    const seedEntries = buildSeededStorageEntries(hydrated);
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

    await page.addInitScript((entries) => {
      localStorage.setItem(
        'asbuildo_ai_photo_consent_v1',
        JSON.stringify({ granted: true, version: 1, grantedAt: '2026-12-08T00:00:00.000Z' })
      );
      for (const [k, v] of entries) {
        localStorage.setItem(k, v);
      }
    }, seedEntries);

    await page.goto(
      `http://127.0.0.1:${port}/#/room/${encodeURIComponent(hydrated.id)}/review/check`,
      { waitUntil: 'domcontentloaded' }
    );
    await page.waitForFunction(() => !document.body.hasAttribute('data-app-loading'));

    // 1. Painel de Diagnóstico Técnico e Portão de Fabricação visível na aba Conferência
    let synthesisCount = 0;
    await page.route('**/api/ai/diagnostics', (route) =>
      route.fulfill({
        json: { ok: true, executiveSummary: `Síntese de teste ${++synthesisCount}.` },
      })
    );
    const diagPanel = page.locator('#technical-diagnostics-review');
    await diagPanel.waitFor({ state: 'visible', timeout: 10000 });
    const findingsDetails = diagPanel.locator('details.diag-findings-details');
    assert.equal(await findingsDetails.evaluate((el) => el.open), false);
    await findingsDetails.locator('> summary').click();
    assert.equal(await findingsDetails.evaluate((el) => el.open), true);
    const diagText = await diagPanel.innerText();
    assert.match(diagText, /NÃO APTO PARA FABRICAÇÃO/i);
    assert.match(diagText, /Desaprumo acentuado/i);
    assert.match(diagText, /26 mm/);
    await diagPanel.screenshot({
      path: testScreenshotPath('artifacts/nota-tecnica-2026-11-27/review-diagnostics-panel.png'),
    });

    assert.match(
      await page.locator('#trade-completeness-summary').innerText(),
      /coleta (de campo|básica) completa/i
    );
    const measureRows = page.locator('#review-body tr');
    const optionalRow = measureRows.filter({ hasText: 'Planicidade — linha 1, coluna 1' });
    const recommendedRow = measureRows.filter({ hasText: 'Regularidade da área' });
    const dispensedRow = measureRows.filter({
      hasText: 'Profundidade no fundo — inferior esquerda',
    });
    for (const row of [optionalRow, recommendedRow, dispensedRow]) {
      assert.equal(await row.getAttribute('data-row-bucket'), 'reference');
    }

    const synthesisButton = diagPanel.locator('[data-action="synthesize-ai-diagnostics"]');
    await synthesisButton.click();
    await diagPanel.getByText('Síntese de teste 1.').waitFor();
    assert.match(await synthesisButton.innerText(), /Atualizar/);
    await synthesisButton.click();
    await diagPanel.getByText('Síntese de teste 2.').waitFor();

    // 2. Aba Desenhos: planta dispensada, elevação frontal cotada e perfil esquemático.
    await page.locator('#review-tab-drawings').click();
    await page.locator('#pro-elevations-panel svg[data-catalog-front="1"]').waitFor({
      state: 'visible',
      timeout: 5000,
    });
    const planHtml = await page.locator('#floor-plan-panel').innerHTML();
    assert.match(planHtml, /data-wall-plan-dispensed="1"/);

    const frontBox = await page
      .locator('#pro-elevations-panel svg[data-catalog-front="1"]')
      .boundingBox();
    assert.ok(frontBox && frontBox.width > 200 && frontBox.height > 120);

    const profileBox = await page
      .locator('#review-profile-elevations svg[data-schematic-z-profile="1"]')
      .boundingBox();
    assert.ok(profileBox && profileBox.width > 200 && profileBox.height > 120);

    await page.locator('#review-group-drawings').screenshot({
      path: testScreenshotPath('artifacts/nota-tecnica-2026-11-27/review-elevations-painel-tv.png'),
    });

    // 3. Aba Medidas: KPI considera apenas medidas aplicáveis.
    await page.locator('#review-tab-measures').click();
    const kpiText = await page.locator('#review-kpi-strip').innerText();
    assert.match(kpiText, /20\/33/);
    const measuresDetails = page.locator(
      '#review-measures-section > details.review-collapsible-details'
    );
    assert.equal(await measuresDetails.evaluate((el) => el.open), false);
    await measuresDetails.locator('> summary').click();
    assert.equal(await measuresDetails.evaluate((el) => el.open), true);
    const widthRow = measureRows.filter({ hasText: 'Largura disponível — baixo' });
    await widthRow.locator('.review-design-input').fill('2400');
    await widthRow.locator('.review-design-input').press('Enter');
    assert.equal(await widthRow.locator('.review-design-input').inputValue(), '2400');
    assert.match(await widthRow.locator('td').nth(3).innerText(), /\+20 mm/);
    assert.equal(await diagPanel.getByText('Síntese de teste 2.').count(), 0);
    await page.locator('#btn-review-synthesis').click();
    await diagPanel.getByText('Síntese de teste 3.').waitFor();
    await page.locator('#review-tab-measures').click();
    const calcDetailsCount = await page.locator('#review-body details.calc-explain').count();
    assert.ok(calcDetailsCount >= 10, 'linhas numéricas devem exibir Como calculamos');

    // 4. Responsividade mobile (390 px) sem overflow horizontal do documento
    await page.setViewportSize({ width: 390, height: 844 });
    const noOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 2
    );
    assert.equal(noOverflow, true, 'layout mobile 390px não deve vazar horizontalmente');

    // 5. Navegação 1-clique do Diagnóstico direto para a etapa do Guia + campos de prumo + tooltip 5 pontos
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.locator('#review-tab-check').click();
    const refreshedFindings = diagPanel.locator('details.diag-findings-details');
    if (!(await refreshedFindings.evaluate((el) => el.open))) {
      await refreshedFindings.locator('> summary').click();
    }
    const plumbJumpBtn = page
      .locator('#technical-diagnostics-review button[data-step-id*="::plumb"]')
      .first();
    await plumbJumpBtn.click();

    await page.locator('#guide-step-view').waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await page.locator('#plumb-direction').isVisible(), true);
    assert.equal(await page.locator('#plumb-base-height').isVisible(), true);
    assert.equal(await page.locator('#plumb-position-x').isVisible(), true);

    await page.locator('#btn-step-info').click();
    await page.locator('#info-step-didactic .guidance-five-points').waitFor({
      state: 'visible',
      timeout: 5000,
    });
    const tipText = await page.locator('#info-step-didactic').innerText();
    assert.match(tipText, /O que medir:/);
    assert.match(tipText, /De onde até onde:/);
    assert.match(tipText, /Sinal \/ direção:/);
    await page.locator('#guide-step-view').screenshot({
      path: testScreenshotPath(
        'artifacts/nota-tecnica-2026-11-27/guide-plumb-contextual-tooltip.png'
      ),
    });

    // 6. Renderização do Relatório Executivo Ilustrado (PDF HTML)
    const reportHtml = buildIllustratedReportHtml(hydrated, projectSteps(hydrated), {
      includeFloorPlan: true,
      includeCutList: true,
      includeInstallSheets: true,
    });
    const reportPage = await browser.newPage({ viewport: { width: 960, height: 1200 } });
    await reportPage.setContent(reportHtml, { waitUntil: 'load' });
    const reportBodyText = await reportPage.locator('body').innerText();
    assert.match(reportBodyText, /Coleta básica completa/);
    assert.match(reportBodyText, /NÃO APTA PARA FABRICAÇÃO/);
    assert.match(reportBodyText, /Encaixe retangular ainda não verificado/);
    assert.doesNotMatch(reportBodyText, /Planta à escala/);
    assert.match(reportBodyText, /71 mm \(máx\. obs\.\)/);
    assert.match(reportBodyText, /26 mm \(maior mag\.\)/);
    assert.match(reportBodyText, /Anexo metrológico e incerteza/);
    assert.match(reportBodyText, /Diagnóstico técnico/);
    await reportPage.screenshot({
      path: testScreenshotPath('artifacts/nota-tecnica-2026-11-27/report-pdf-preview.png'),
      fullPage: false,
    });
    if (process.env.ASBUILDO_UPDATE_SCREENSHOTS === '1') {
      const outDir = join(__dirname, '..', 'artifacts', 'nota-tecnica-2026-11-27');
      mkdirSync(outDir, { recursive: true });
      const steps = projectSteps(hydrated);
      writeFileSync(join(outDir, 'after-measures.csv'), exportMeasuresCsv(hydrated, steps), 'utf8');
      writeFileSync(join(outDir, 'after-report.html'), reportHtml, 'utf8');
      writeFileSync(
        join(outDir, 'after-human-report.txt'),
        exportHumanReport(hydrated, steps),
        'utf8'
      );
      writeFileSync(
        join(outDir, 'after-cad.json'),
        JSON.stringify(exportCadBimJson(hydrated, steps), null, 2),
        'utf8'
      );
      await reportPage.pdf({
        path: join(outDir, 'after-report.pdf'),
        format: 'A4',
        printBackground: true,
      });
    }
    await reportPage.close();
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
