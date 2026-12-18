// @ts-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createAsbuildoServer } from '../scripts/dev-server.mjs';
import { hydrateSession, patchMeasureMeta } from '../js/domain/session.js';
import {
  activeSurveyProject,
  projectMeasureId,
  projectSteps,
} from '../js/domain/surveyProjects.js';
import { saveSessionToLibrary } from '../js/domain/sessionLibrary.js';
import { buildIllustratedReportHtml } from '../js/domain/export.js';
import { approveSessionForFabrication } from '../js/domain/geometricIntelligence.js';
import {
  attachAiDiagnosticsToSession,
  buildTechnicalDiagnostics,
} from '../js/domain/technicalDiagnostics.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RAW_FIXTURE = JSON.parse(
  readFileSync(join(__dirname, 'fixtures/painel-tv-suite-2304.json'), 'utf8')
);
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const TINY_PNG_2 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mNk+M9QzwAEjDAGACCDAv8cI77BAAAAAElFTkSuQmCC';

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
  const res = saveSessionToLibrary(session, fakeStore);
  if (!res.ok) {
    throw new Error(`saveSessionToLibrary falhou no seed: ${res.error}`);
  }
  return Array.from(map.entries());
}

test('v2.2.2 E2E browser: PDF (croqui sem corte em Teto, datas locais, anexo sem U95 vazia, Ponto elétrico 1, coerência de aprovação e ai_synthesis pt-BR)', async () => {
  const cloned = globalThis.structuredClone(RAW_FIXTURE);
  let session = hydrateSession(cloned);
  session.datum = {
    originNote: 'Canto inferior esquerdo no piso acabado',
    originPhotoId: null,
    levelMarkMm: 0,
    levelMarkLabel: 'NPA',
  };
  const steps = projectSteps(session) || [];
  const diagBefore = buildTechnicalDiagnostics(session, steps);
  session = attachAiDiagnosticsToSession(session, diagBefore, {
    executiveSummary:
      'O levantamento (Survey preliminar) apresenta fabricationReadiness.status "apt" sem blockers, mas guaranteesRectangularFit false e geometria underdetermined com fabricationClearanceMm 0, installationClearanceMm 0, minCavityDepthMm nulo e forro not_yet_collected.',
    fieldActionItems: ['Conferir etapas not_yet_collected do Survey preliminar'],
    fabricationGuidance:
      'Definir installationClearanceMm antes do corte pois guaranteesRectangularFit false.',
    limitationsNote: 'Reconstrução underdetermined sem diagonais.',
  });
  const approved = approveSessionForFabrication(session, {
    responsible: 'Eng. Daniel',
    justification: 'Liberação do envelope as-built para detalhamento.',
  });
  assert.equal(approved.ok, true);

  const html = buildIllustratedReportHtml(approved.session, projectSteps(approved.session), {
    includeFloorPlan: true,
    includePhoto: false,
  });

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1100, height: 1400 } });
    await page.setContent(html, { waitUntil: 'load' });
    const bodyText = await page.evaluate(() => document.body.innerText);

    // 1) Datas locais padronizadas + rótulos Início da coleta vs Emissão da revisão
    assert.match(
      bodyText,
      /Início da coleta:\s*\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}\s+\(UTC[+\-−]\d{2}:\d{2}\)/
    );
    assert.match(
      bodyText,
      /Emissão da revisão:\s*\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}\s+\(UTC[+\-−]\d{2}:\d{2}\)/
    );
    assert.doesNotMatch(bodyText, /\d{2}:\d{2}\s+UTC(?!\s*[+\-−])/);

    // 2) Rótulo padronizado Ponto elétrico 1
    assert.match(bodyText, /Ponto elétrico 1 —/);
    assert.doesNotMatch(bodyText, /Ponto elétrico —/);

    // 3) Anexo metrológico omite coluna U95 100% vazia e exibe nota explicativa
    assert.doesNotMatch(bodyText, /Incerteza est\. \(U95\)/);
    assert.match(bodyText, /Incerteza expandida \(U95\): não avaliada nesta revisão/);

    // 4) Coerência de APROVADA PARA FABRICAÇÃO com ressalvas explícitas
    assert.match(bodyText, /APROVAÇÃO LIMITADA AO ENVELOPE AS-BUILT/);
    assert.doesNotMatch(bodyText, /Sem bloqueios ativos de liberação\./);
    assert.match(bodyText, /Condição de forro ainda não conferida/);
    assert.match(bodyText, /Lista de corte não elaborada nesta revisão/);
    assert.match(bodyText, /Folga global configurada em 0 mm/);

    // 5) Síntese executiva 100% em português limpo sem chaves internas
    for (const forbidden of [
      'fabricationReadiness',
      'guaranteesRectangularFit',
      'underdetermined',
      'fabricationClearanceMm',
      'installationClearanceMm',
      'minCavityDepthMm',
      'not_yet_collected',
      'Survey preliminar',
      'blockers',
    ]) {
      assert.equal(
        bodyText.includes(forbidden),
        false,
        `PDF não pode vazar termo interno "${forbidden}"`
      );
    }

    // 6) Rótulo "Teto" no croqui frontal não sofre corte superior na caixa do SVG
    const tetoCheck = await page.evaluate(() => {
      const texts = Array.from(document.querySelectorAll('svg text'));
      const teto = texts.find((el) => (el.textContent || '').trim() === 'Teto');
      if (!teto) return { found: false, clippedTop: true, topDeltaPx: -999 };
      const svg = teto.closest('svg');
      if (!svg) return { found: true, clippedTop: true, topDeltaPx: -999 };
      const tBox = teto.getBoundingClientRect();
      const sBox = svg.getBoundingClientRect();
      return {
        found: true,
        clippedTop: tBox.top < sBox.top,
        topDeltaPx: tBox.top - sBox.top,
      };
    });
    assert.equal(tetoCheck.found, true, 'Rótulo "Teto" deve existir no croqui frontal');
    assert.equal(
      tetoCheck.clippedTop,
      false,
      `Rótulo "Teto" não pode cortar no topo do SVG (delta=${tetoCheck.topDeltaPx}px)`
    );
    assert.ok(
      tetoCheck.topDeltaPx >= 4,
      `Folga superior suficiente para "Teto" (${tetoCheck.topDeltaPx}px)`
    );
  } finally {
    await browser.close();
  }
});

test('v2.2.2 E2E browser: Avançar -> Voltar -> editar -> Avançar em 2 · Medir (notes, station_mm, prumo, instrumento, Refazer e vínculo de fotos)', async () => {
  const server = createAsbuildoServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = /** @type {import('node:net').AddressInfo} */ (server.address()).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const pngBuffer = Buffer.from(TINY_PNG.split(',')[1], 'base64');
  const pngBuffer2 = Buffer.from(TINY_PNG_2.split(',')[1], 'base64');
  /** @type {import('playwright').Browser | null} */
  let browser = null;
  try {
    const cloned = globalThis.structuredClone(RAW_FIXTURE);
    cloned.widePhotoDataUrl = null;
    cloned.widePhotos = [];
    cloned.clarifiedPhotos = [];
    cloned.photoOverlays = {};
    let session = hydrateSession(cloned);
    const proj = activeSurveyProject(session);
    const plumbId = projectMeasureId(proj, 'plumb');
    const bbHeightId = projectMeasureId(proj, 'baseboard_height');
    const w3Id = projectMeasureId(proj, 'width_3');
    const h1Id = projectMeasureId(proj, 'height_1');
    const h2Id = projectMeasureId(proj, 'height_2');
    const e1PosId = projectMeasureId(proj, 'electrical_position');
    const e1FnId = projectMeasureId(proj, 'electrical_function');
    const e1PlateId = projectMeasureId(proj, 'electrical_plate');
    const diagAId = projectMeasureId(proj, 'diagonal_a');

    delete session.measures[bbHeightId];
    session = patchMeasureMeta(session, plumbId, {
      plumbBaseHeightMm: null,
      plumbPositionXMm: null,
      plumbStartHeightMm: null,
      plumbEndHeightMm: null,
    });
    session.measures[plumbId] = { ...session.measures[plumbId], notes: '' };
    delete session.measures[e1PlateId];
    delete session.measures[h2Id];
    session = patchMeasureMeta(session, h1Id, { stationMm: null });
    session = patchMeasureMeta(session, w3Id, { stationMm: null });

    const storageEntries = buildSeededStorageEntries(session);
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.addInitScript(
      ({ items, sessionId }) => {
        if (window.sessionStorage.getItem('__v222_seeded') === '1') return;
        window.sessionStorage.setItem('__v222_seeded', '1');
        window.localStorage.clear();
        for (const [k, v] of items) {
          window.localStorage.setItem(k, v);
        }
        window.localStorage.setItem('asbuildo_current_id', sessionId);
        window.localStorage.setItem('asbuildo_onboarding_done_v1', '1');
      },
      { items: storageEntries, sessionId: session.id }
    );
    const page = await context.newPage();
    await page.goto(`${baseUrl}/#review`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(document.body.dataset.view));
    await page.click('#badge-guide');
    await page.waitForSelector('#pro-focused-wall', { timeout: 10000 });

    const backToListIfNeeded = async () => {
      const btnBack = page.locator('#btn-back-to-list');
      if (await btnBack.isVisible()) {
        await btnBack.click();
      }
      await page.waitForSelector('#pro-focused-wall');
    };

    const openStep = async (/** @type {string} */ stepId) => {
      await backToListIfNeeded();
      await page.evaluate((mid) => {
        const btn = document.querySelector(`[data-focused-wall-measure="${mid}"]`);
        if (btn instanceof HTMLElement) {
          let node = btn.parentElement;
          while (node) {
            if (node.tagName === 'DETAILS') /** @type {HTMLDetailsElement} */ (node).open = true;
            node = node.parentElement;
          }
          btn.click();
        }
      }, stepId);
      await page.waitForSelector('#guide-step-view:not(.hidden)');
      await page.waitForFunction(
        (mid) => document.getElementById('guide-step-view')?.dataset?.measureId === mid,
        stepId
      );
    };

    // 1) Em plumb: anexa foto geral pelo novo botão #btn-step-wide-photo, preenche leituras, instrumento, direção, campos opcionais e nota; avança para baseboard_height e volta
    await openStep(plumbId);
    assert.equal(await page.locator('#btn-step-wide-photo').isVisible(), true);
    const wpChooser1 = page.waitForEvent('filechooser');
    await page.click('#btn-step-wide-photo');
    await (
      await wpChooser1
    ).setFiles({ name: 'vista-prumo.png', mimeType: 'image/png', buffer: pngBuffer });
    await page.waitForFunction(
      (sid) =>
        (JSON.parse(window.localStorage.getItem(`asbuildo_sess_${sid}`) || '{}').widePhotos || [])
          .length === 1,
      session.id
    );
    await page.click('#inst-tape');
    await page.fill('#r1', '11');
    await page.fill('#r2', '11');
    await page.fill('#r3', '11');
    await page.selectOption('#plumb-direction', 'in');
    await page.fill('#plumb-position-x', '1210');
    await page.fill('#plumb-start-height', '100');
    await page.fill('#plumb-end-height', '2500');
    await page.fill('#measure-notes', 'Parede tem uma leve torção');
    // Mantém #measure-notes focado ao clicar em Confirmar e avançar (caso real de vazamento IME/nota)
    await page.focus('#measure-notes');
    await page.click('#btn-field-confirm');

    await page.waitForFunction(
      (mid) => document.getElementById('guide-step-view')?.dataset?.measureId === mid,
      bbHeightId,
      { timeout: 8000 }
    );
    assert.equal(
      await page.inputValue('#measure-notes'),
      '',
      'Nota de plumb NÃO pode vazar para baseboard_height'
    );
    assert.equal(await page.getAttribute('#measure-notes', 'data-measure-id'), bbHeightId);
    await page.fill('#r1', '70');
    await page.fill('#r2', '72');
    await page.fill('#r3', '71');
    await page.click('#btn-field-confirm');

    // Reabre plumb, edita plumb-base-height sem alterar r1..r3 e sai via Voltar à parede
    await openStep(plumbId);
    assert.equal(await page.inputValue('#measure-notes'), 'Parede tem uma leve torção');
    assert.equal(await page.inputValue('#plumb-position-x'), '1210');
    assert.equal(await page.inputValue('#plumb-start-height'), '100');
    assert.equal(await page.inputValue('#plumb-end-height'), '2500');
    await page.fill('#plumb-base-height', '2420');
    await backToListIfNeeded();

    // 2) Alerta imediato em station_mm para width_3 (2619 > 2617) e isolamento entre height_1 e height_2
    await openStep(w3Id);
    await page.fill('#station-mm', '2619');
    assert.equal(await page.locator('#station-mm-warning').isVisible(), true);
    assert.match((await page.textContent('#station-mm-warning')) || '', /2619/);
    await page.fill('#station-mm', '2450');
    assert.equal(await page.locator('#station-mm-warning').isVisible(), false);
    await backToListIfNeeded();

    await openStep(h1Id);
    const wpChooser2 = page.waitForEvent('filechooser');
    await page.click('#btn-step-wide-photo');
    await (
      await wpChooser2
    ).setFiles({ name: 'vista-altura-esq.png', mimeType: 'image/png', buffer: pngBuffer2 });
    await page.waitForFunction(
      (sid) =>
        (JSON.parse(window.localStorage.getItem(`asbuildo_sess_${sid}`) || '{}').widePhotos || [])
          .length === 2,
      session.id,
      { timeout: 8000 }
    );
    await page.fill('#station-mm', '70');
    await page.click('#btn-advance-sequence');
    await page.waitForFunction(
      (mid) => document.getElementById('guide-step-view')?.dataset?.measureId === mid,
      h2Id,
      { timeout: 8000 }
    );
    assert.equal(
      await page.inputValue('#station-mm'),
      '',
      'station_mm=70 de height_1 não pode vazar para height_2'
    );
    await page.fill('#station-mm', '70');
    assert.equal(await page.locator('#station-mm-warning').isVisible(), true);
    assert.match((await page.textContent('#station-mm-warning')) || '', /faixa central/i);
    await page.fill('#station-mm', '1210');
    assert.equal(await page.locator('#station-mm-warning').isVisible(), false);
    await page.fill('#r1', '2630');
    await page.fill('#r2', '2630');
    await page.fill('#r3', '2630');
    await page.click('#btn-field-confirm');
    await backToListIfNeeded();

    // Lightbox de fotos gerais: foto geral capturada em plumb nasce desvinculada (stepId=null) e sincroniza seletor ao avançar slides
    const firstWideBtn = page.locator('#guide-wide-gallery .wide-photo-open').first();
    if (await firstWideBtn.isVisible()) {
      await firstWideBtn.click();
      await page.waitForSelector('#photo-lightbox:not([hidden])', { timeout: 8000 });
      assert.equal(await page.locator('#photo-lightbox-bind-wrap').isVisible(), true);
      assert.equal(await page.inputValue('#photo-lightbox-bind'), '');
      await page.selectOption('#photo-lightbox-bind', w3Id);
      assert.equal(await page.inputValue('#photo-lightbox-bind'), w3Id);
      await page.click('#photo-lightbox-next');
      assert.equal(
        await page.inputValue('#photo-lightbox-bind'),
        '',
        'Avançar slide no lightbox não pode carregar vínculo da foto anterior'
      );
      await page.selectOption('#photo-lightbox-bind', h1Id);
      assert.equal(await page.inputValue('#photo-lightbox-bind'), h1Id);
      await page.click('#photo-lightbox-prev');
      assert.equal(await page.inputValue('#photo-lightbox-bind'), w3Id);
      await page.click('#photo-lightbox button[data-lightbox-close]');
      await page.waitForSelector('#photo-lightbox', { state: 'hidden', timeout: 8000 });
    }

    // 3) Instrumento aderente após passar por electrical_function (etapa qualitativa sem chips)
    await openStep(e1PosId);
    await page.click('#inst-d9');
    await backToListIfNeeded();
    await openStep(e1FnId);
    await page.click('[data-point-fn-preset="Tomada elétrica"]');
    await page.click('#btn-field-confirm');
    await openStep(e1PlateId);
    assert.equal(
      await page.getAttribute('#inst-d9', 'aria-pressed'),
      'true',
      'Instrumento d9 permanece aderente em etapa elétrica inédita mesmo após electrical_function'
    );
    await page.fill('#r1', '80');
    await page.fill('#r2', '80');
    await page.fill('#r3', '80');
    await page.click('#btn-field-confirm');

    // 4) Refazer em diagonal_a limpa metadados derivados sem deixar adoptionMethod fantasma
    await openStep(diagAId);
    await page.click('#inst-d9');
    await page.fill('#r1', '3560');
    await page.fill('#r2', '3560');
    await page.fill('#r3', '3564');
    await page.click('#btn-field-confirm');
    await openStep(diagAId);
    await page.click('#btn-measure-redo');

    const stored = await page.evaluate((sid) => {
      const raw = window.localStorage.getItem(`asbuildo_sess_${sid}`);
      return raw ? JSON.parse(raw) : null;
    }, session.id);

    assert.ok(stored);
    assert.equal(stored.measures[plumbId].notes, 'Parede tem uma leve torção');
    assert.equal(stored.measures[bbHeightId].notes, '');
    assert.equal(stored.measures[plumbId].plumbBaseHeightMm, 2420);
    assert.equal(stored.measures[plumbId].plumbPositionXMm, 1210);
    assert.equal(stored.measures[plumbId].plumbStartHeightMm, 100);
    assert.equal(stored.measures[plumbId].plumbEndHeightMm, 2500);
    assert.equal(stored.measures[h1Id].stationMm, 70);
    assert.equal(stored.measures[h2Id].stationMm, 1210);
    assert.equal(stored.measures[w3Id].stationMm, 2450);
    assert.equal(stored.measures[e1PlateId].instrument, 'd9');
    assert.equal(stored.measures[diagAId].adoptionMethod, null);
    assert.equal(stored.measures[diagAId].adoptionReason, null);
    assert.equal(stored.measures[diagAId].adoptedValueMm, null);
  } finally {
    if (browser) await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
