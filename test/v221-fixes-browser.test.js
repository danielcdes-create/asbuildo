// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { hydrateSession, recordTripleMeasure } from '../js/domain/session.js';
import {
  activeSurveyProject,
  projectMeasureId,
  projectSteps,
} from '../js/domain/surveyProjects.js';
import { saveSessionToLibrary } from '../js/domain/sessionLibrary.js';
import { buildIllustratedReportHtml } from '../js/domain/export.js';
import { approveSessionForFabrication } from '../js/domain/geometricIntelligence.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RAW_FIXTURE = JSON.parse(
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

function buildReadySession() {
  const cloned = globalThis.structuredClone(RAW_FIXTURE);
  cloned.surveyType = 'preliminary';
  cloned.collectionStatus = 'closed';
  cloned.datum = {
    originNote: 'Canto inferior esquerdo sobre o piso acabado',
    originPhotoId: null,
    levelMarkMm: 0,
    levelMarkLabel: 'NPA',
  };
  cloned.surveyScope = {
    ...(cloned.surveyScope || {}),
    modules: {
      ...(cloned.surveyScope?.modules || {}),
      fridge: false,
      stove: false,
      sink_tank: false,
      wall_plumb: false,
    },
    quantities: {
      ...(cloned.surveyScope?.quantities || {}),
      fridge: 1,
      stove: 1,
      sink: 1,
    },
  };
  let session = hydrateSession(cloned);
  const p = activeSurveyProject(session);
  session = recordTripleMeasure(
    session,
    projectMeasureId(p, 'diagonal_a'),
    3482,
    3482,
    3476,
    '',
    undefined,
    { instrument: 'd9' }
  ).session;
  session = recordTripleMeasure(
    session,
    projectMeasureId(p, 'diagonal_b'),
    3473,
    3470,
    3482,
    '',
    undefined,
    { instrument: 'd9' }
  ).session;
  // Limpa stationMm nas alturas para testar captura limpa no browser
  for (const field of ['height_1', 'height_2', 'height_3']) {
    const mid = projectMeasureId(p, field);
    if (session.measures[mid]) {
      session.measures[mid] = { ...session.measures[mid], stationMm: null };
    }
  }
  return session;
}

test('v2.2.1 E2E browser: PDF sem ( ), aprovação -> Nova revisão (v2) editável e binding station_mm em height_1..3', async () => {
  const server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
  const browser = await chromium.launch({ headless: true });

  try {
    const session = buildReadySession();
    const p = activeSurveyProject(session);
    const h1Id = projectMeasureId(p, 'height_1');
    const h2Id = projectMeasureId(p, 'height_2');
    const h3Id = projectMeasureId(p, 'height_3');

    // 1. Renderização visual do PDF (HTML) no Chromium — sem "( )" vazio nem Δ órfão
    const approvedForPdf = approveSessionForFabrication(session, {
      responsible: 'Eng. Daniel',
      justification: 'Teste E2E PDF.',
    });
    assert.equal(approvedForPdf.ok, true);
    const pdfHtml = buildIllustratedReportHtml(
      approvedForPdf.session,
      projectSteps(approvedForPdf.session),
      { includeFloorPlan: true, includePhoto: false }
    );
    const pdfPage = await browser.newPage({ viewport: { width: 1024, height: 1200 } });
    await pdfPage.setContent(pdfHtml, { waitUntil: 'load' });
    const bodyText = await pdfPage.evaluate(() => document.body.innerText);
    assert.match(bodyText, /O desvio \(Delta\) corresponde à medida coletada/);
    assert.doesNotMatch(bodyText, /O desvio \(\s*\)/);
    assert.match(
      bodyText,
      /tipo de visita: preliminar \(visita de origem preliminar; aptidão liberada mediante revisão técnica aprovada\)/
    );
    assert.doesNotMatch(bodyText, /não implica verificado nem apto para fabricação/);
    await pdfPage.close();

    // 2. Fluxo interativo: aprovar v1 -> Nova revisão (v2) -> editar metadados e station_mm
    const entries = buildSeededStorageEntries(session);
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.addInitScript(
      ({ items, sessionId }) => {
        if (window.sessionStorage.getItem('__seeded_v221') === '1') return;
        window.sessionStorage.setItem('__seeded_v221', '1');
        window.localStorage.clear();
        for (const [k, v] of items) window.localStorage.setItem(k, v);
        window.localStorage.setItem('asbuildo_current_id', sessionId);
      },
      { items: entries, sessionId: session.id }
    );
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${port}/#review`, { waitUntil: 'networkidle' });
    await page.waitForSelector('#technical-diagnostics-review');

    // Aprovar v1
    await page.click('#technical-diagnostics-review [data-action="approve-fabrication"]');
    const reopenBtn = page.locator(
      '#technical-diagnostics-review [data-action="reopen-survey-revision"]'
    );
    await reopenBtn.waitFor({ state: 'visible' });
    assert.match(await reopenBtn.innerText(), /Nova revisão \(v2\)/);

    // Reabrir como v2 (draft)
    await reopenBtn.click();
    await page.waitForSelector('#technical-diagnostics-review [data-action="approve-fabrication"]');

    const afterReopen = await page.evaluate((sid) => {
      const raw = window.localStorage.getItem(`asbuildo_sess_${sid}`);
      return raw ? JSON.parse(raw) : null;
    }, session.id);
    assert.equal(afterReopen.surveyRevision, 2);
    assert.equal(afterReopen.documentStatus, 'draft');
    assert.equal(afterReopen.fabricationApproval, null);
    assert.equal(afterReopen.documentRevisions.length, 1);
    assert.equal(afterReopen.previousFrozenRevision.surveyRevision, 1);

    // Editar ceiling, datum.physicalOrigin e notes em 1 · Escopo
    await page.click('#badge-intake');
    await page.waitForSelector('#survey-project-ceiling');
    await page.selectOption('#survey-project-ceiling', 'lining');
    await page.fill('#survey-project-datum-origin', 'Canto esquerdo ajustado v2');
    await page.locator('#survey-project-datum-origin').blur();
    await page.fill('#survey-project-notes', 'Notas revisadas na v2.');
    await page.locator('#survey-project-notes').blur();

    // Editar station_mm em height_1, height_2, height_3 em 2 · Medir sem vazamento entre estações
    await page.click('#badge-guide');
    await page.waitForSelector('#pro-focused-wall');

    async function jumpToMeasure(measureId) {
      await page.evaluate((mid) => {
        const btn = document.querySelector(`[data-focused-wall-measure="${mid}"]`);
        if (btn instanceof HTMLElement) {
          const det = btn.closest('details');
          if (det) det.open = true;
          btn.click();
        }
      }, measureId);
      await page.waitForSelector('#guide-step-view:not(.hidden)');
      await page.waitForFunction(
        (mid) => document.getElementById('station-mm')?.dataset?.measureId === mid,
        measureId
      );
    }

    await jumpToMeasure(h1Id);
    assert.equal(await page.locator('#station-mm').getAttribute('data-measure-id'), h1Id);
    await page.fill('#station-mm', '100');
    // Volta à lista imediatamente e abre height_2 (testando flush + binding sem vazar para height_2!)
    await page.click('#btn-back-to-list');
    await page.waitForSelector('#pro-focused-wall');
    await jumpToMeasure(h2Id);
    assert.equal(await page.locator('#station-mm').inputValue(), '');

    await page.fill('#station-mm', '1210');
    await page.click('#btn-back-to-list');
    await page.waitForSelector('#pro-focused-wall');
    await jumpToMeasure(h3Id);
    assert.equal(await page.locator('#station-mm').inputValue(), '');

    await page.fill('#station-mm', '2320');
    await page.click('#btn-back-to-list');
    await page.waitForSelector('#pro-focused-wall');

    const finalSaved = await page.evaluate((sid) => {
      const raw = window.localStorage.getItem(`asbuildo_sess_${sid}`);
      return raw ? JSON.parse(raw) : null;
    }, session.id);

    assert.equal(finalSaved.surveyRevision, 2);
    assert.equal(finalSaved.documentStatus, 'draft');
    assert.equal(finalSaved.measures[h1Id].stationMm, 100);
    assert.equal(finalSaved.measures[h2Id].stationMm, 1210);
    assert.equal(finalSaved.measures[h3Id].stationMm, 2320);
    assert.equal(finalSaved.surveyProjects.find((sp) => sp.id === p.id).ceiling, 'lining');
    assert.equal(finalSaved.datum.originNote, 'Canto esquerdo ajustado v2');
    assert.equal(
      finalSaved.surveyProjects.find((sp) => sp.id === p.id).notes,
      'Notas revisadas na v2.'
    );
    await context.close();
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
