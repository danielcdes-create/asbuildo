// @ts-check
/**
 * Suíte abrangente da NOTA TÉCNICA — Evolução da inteligência geométrica, metrológica e documental do Asbuildo (§1–§31).
 * Cobre:
 *  - Reprodução e validação integral do caso real de referência (§3 & §31: Painel TV Suíte · 2304 Suíte)
 *  - Fonte única de verdade CSV == PDF == JSON == UI (§4)
 *  - Medida conservadora por papel geométrico e quantização direcional (§5, §8)
 *  - Status multidimensional independente (§6)
 *  - Estatística amostral (desvio-padrão de Bessel s) e propagação de incerteza u_c (§7)
 *  - Datum espacial, prumo com sinal e altura parcial H, planicidade 3×3 (mínimos quadrados + SVG), correlação e 4 envelopes (§9–§16)
 *  - Plano adaptativo, completude multi-indicador e portão de liberação para fabricação com invalidação automática (§17–§19)
 *  - Seleção inteligente de vistas por tipologia, anotação vinculada em fotos e identificação de croqui IA (§20–§23)
 *  - Diagnóstico técnico determinístico + cache invalidável por hash para síntese IA (§24)
 *  - Transparência dos cálculos e invariantes matemáticos baseados em propriedades (§29–§30.4)
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createSession,
  hydrateSession,
  recordTripleMeasure,
  recordPointFunction,
  patchMeasureMeta,
} from '../js/domain/session.js';
import { computeSampleStdDev, computeTripleStats } from '../js/domain/consensus.js';
import {
  quantizeConservativeMm,
  formatLinear,
  formatConservativeLinear,
  roundingPolicySummary,
} from '../js/domain/units.js';
import { computeWallPlumb, resolveEffectivePlumbSpanMm } from '../js/domain/plumb.js';
import {
  conservativeReferenceMm,
  resolveCanonicalMeasurement,
} from '../js/domain/validationEngine.js';
import {
  analyzeFlatnessGrid,
  generateFlatnessHeatmapSvg,
  evaluateFrontCirculation,
  evaluateFabricationReadiness,
  approveSessionForFabrication,
} from '../js/domain/geometricIntelligence.js';
import {
  resolveApplicabilityClass,
  evaluateSurfaceObservationReuse,
} from '../js/domain/interventionChecklist.js';
import {
  createPhotoOverlay,
  addOverlayAnnotation,
  resolveOverlayAnnotationLabel,
  isIllustrativeAiSketchImage,
} from '../js/domain/photoOverlay.js';
import { selectViewsForSession } from '../js/domain/proElevationView.js';
import { buildFloorPlanLayout } from '../js/domain/floorPlanLayout.js';
import {
  buildTechnicalDiagnostics,
  attachAiDiagnosticsToSession,
  getValidCachedAiDiagnostics,
  buildAiDiagnosticsPromptPayload,
} from '../js/domain/technicalDiagnostics.js';
import {
  exportMeasuresCsv,
  exportHumanReport,
  exportCadBimJson,
  exportCadBimText,
  buildIllustratedReportHtml,
} from '../js/domain/export.js';
import {
  addSurveyProject,
  activeSurveyProject,
  projectMeasureId,
  projectSteps,
} from '../js/domain/surveyProjects.js';
import { patchSurveyDocument } from '../js/domain/surveyDocument.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RAW_PAINEL_FIXTURE = JSON.parse(
  readFileSync(join(__dirname, 'fixtures/painel-tv-suite-2304.json'), 'utf8')
);

function parseCsvRows(csvText) {
  const lines = csvText.split(/\r?\n/).filter((ln) => ln.trim() && !ln.startsWith('#'));
  const headers = lines[0].split(',');
  return lines.slice(1).map((line) => {
    /** @type {string[]} */
    const cols = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        cols.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    cols.push(cur);
    /** @type {Record<string, string>} */
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? '';
    });
    return obj;
  });
}

describe('PARTE I & VIII (§3, §4, §31) — Caso real Painel TV Suíte (2304 — Suíte)', () => {
  it('valida 100% da tabela de aceitação (§31) e paridade semântica CSV == PDF == JSON nos 39 itens', () => {
    const session = hydrateSession(RAW_PAINEL_FIXTURE);
    const p = activeSurveyProject(session);
    assert.equal(p.name, 'Painel TV Suíte');
    assert.equal(p.kind, 'wall');
    assert.equal(session.surveyType, 'preliminary');

    const steps = projectSteps(session);
    const mSteps = steps.filter((s) => s.kind === 'measure');
    assert.equal(mSteps.length, 39);

    const csv = exportMeasuresCsv(session, steps);
    const csvRows = parseCsvRows(csv);
    assert.equal(csvRows.length, 39);
    const byId = Object.fromEntries(csvRows.map((r) => [r.id, r]));

    const html = buildIllustratedReportHtml(session, steps, {
      includeFloorPlan: true,
      includeCutList: true,
      includeInstallSheets: true,
      includePhoto: false,
    });
    const cadJson = exportCadBimJson(session, steps);
    const humanTxt = exportHumanReport(session, steps);
    const cadTxt = exportCadBimText(session, steps);

    // 1. Largura conservadora = 2420 mm & Altura conservadora = 2617 mm
    const geo = cadJson.geometric_intelligence;
    assert.equal(geo.envelopes.observedDimensional.minWidthMm, 2420);
    assert.equal(geo.envelopes.observedDimensional.minHeightMm, 2617);
    assert.equal(byId[projectMeasureId(p, 'width_1')].conservative_reference_mm, '2420');
    assert.equal(byId[projectMeasureId(p, 'width_2')].conservative_reference_mm, '2424');
    assert.equal(byId[projectMeasureId(p, 'width_3')].conservative_reference_mm, '2431');
    assert.equal(byId[projectMeasureId(p, 'height_1')].conservative_reference_mm, '2617');

    // 2. Altura conservadora do rodapé = 71 mm (NUNCA 69 mm!)
    const bbHId = projectMeasureId(p, 'baseboard_height');
    assert.equal(byId[bbHId].geometric_role, 'obstacle_extent');
    assert.equal(byId[bbHId].conservative_reference_kind, 'max_observed');
    assert.equal(byId[bbHId].conservative_reference_mm, '71');
    assert.match(html, /71 mm \(máx\. obs\.\)/);
    assert.doesNotMatch(html, /<td>69 mm<\/td>/);

    // 3. Projeção do rodapé = 11,5 mm exata + 12 mm quantizada para cima
    const bbDId = projectMeasureId(p, 'baseboard_depth');
    assert.equal(byId[bbDId].geometric_role, 'obstacle_extent');
    assert.equal(byId[bbDId].conservative_reference_mm, '11.5');
    assert.match(html, /11,5 mm \(12 mm ↑\)/);

    // 4. Desvio de prumo = maior magnitude observada 26 mm (NUNCA 23 mm!), fora da referência
    const plumbId = projectMeasureId(p, 'plumb');
    assert.equal(byId[plumbId].geometric_role, 'geometric_deviation');
    assert.equal(byId[plumbId].conservative_reference_kind, 'max_magnitude');
    assert.equal(byId[plumbId].conservative_reference_mm, '26');
    assert.equal(byId[plumbId].collection_status, 'collected');
    assert.equal(byId[plumbId].conformity_status, 'out_of_reference');
    assert.match(html, /26 mm \(maior mag\.\)/);
    assert.doesNotMatch(html, /<td>23 mm<\/td>/);
    assert.equal(geo.plumb.primary.maxMagnitudeMm, 26);
    assert.equal(geo.plumb.primary.direction, 'out');
    // Variante sem direção registrada (§5.2 / §31): preserva 26 mm e declara direção desconhecida!
    const noDirSession = patchMeasureMeta(session, plumbId, { plumbDirection: 'unknown' });
    const noDirGeo = exportCadBimJson(noDirSession, steps).geometric_intelligence;
    assert.equal(noDirGeo.plumb.primary.maxMagnitudeMm, 26);
    assert.equal(noDirGeo.plumb.primary.direction, 'unknown');
    // Sem altura efetiva informada para o prumo focado, o motor NÃO assume a altura da parede silenciosamente (§10.3)!
    assert.equal(geo.plumb.primary.effectiveHeightMm, null);
    // E quando a altura efetiva de 2617 mm é explicitamente registrada: 9.94 mm/m, 0.99%, 0.57°
    const explicitCalc = computeWallPlumb(26, 2617);
    assert.equal(explicitCalc.mmPerMPrecise, 9.94);
    assert.equal(explicitCalc.percentPrecise, 0.99);
    assert.equal(explicitCalc.degreesPrecise, 0.57);

    // 5. Espaço frontal conservador = 605 mm e sobra 515 mm para painel de 90 mm
    const clearId = projectMeasureId(p, 'clearance_front');
    assert.equal(byId[clearId].conservative_reference_kind, 'min_observed');
    assert.equal(byId[clearId].conservative_reference_mm, '605');
    assert.equal(geo.circulation.observedConservativeMm, 605);
    const sim90 = evaluateFrontCirculation(session, p, { totalProjectionOverrideMm: 90 });
    assert.equal(sim90.remainingSpaceMm, 515);

    // 6. Pontos elétricos P1 e P2 (§15.2): centros (510; 375) e (805; 375), espelhos 80×120 medidos → X [470..550], [765..845], Y [315..435], ΔX centros 295 mm, folga bordas 215 mm
    assert.equal(geo.electricalAndObstacles.electricalPoints.length, 2);
    const [ep1, ep2] = geo.electricalAndObstacles.electricalPoints;
    assert.equal(ep1.centerXMm, 510);
    assert.equal(ep1.centerYMm, 375);
    assert.equal(ep1.plateWidthMm, 80);
    assert.equal(ep1.plateHeightMm, 120);
    assert.deepEqual(ep1.bounds, {
      xMinMm: 470,
      xMaxMm: 550,
      yMinMm: 315,
      yMaxMm: 435,
      axisAlignedAssumption: true,
    });
    assert.equal(ep2.centerXMm, 805);
    assert.equal(ep2.centerYMm, 375);
    assert.deepEqual(ep2.bounds, {
      xMinMm: 765,
      xMaxMm: 845,
      yMinMm: 315,
      yMaxMm: 435,
      axisAlignedAssumption: true,
    });
    assert.equal(geo.electricalAndObstacles.pairwiseDistances[0].centerDeltaXMm, 295);
    assert.equal(geo.electricalAndObstacles.pairwiseDistances[0].edgeGapXMm, 215);

    // E quando a altura do espelho NÃO foi medida, o motor NUNCA inventa 120 mm!
    const withoutPlateHRaw = globalThis.structuredClone(RAW_PAINEL_FIXTURE);
    delete withoutPlateHRaw.measures[projectMeasureId(p, 'electrical_plate_height')];
    const withoutPlateHGeo = exportCadBimJson(
      hydrateSession(withoutPlateHRaw),
      steps
    ).geometric_intelligence;
    assert.equal(withoutPlateHGeo.electricalAndObstacles.electricalPoints[0].plateHeightMm, null);
    assert.equal(withoutPlateHGeo.electricalAndObstacles.electricalPoints[0].bounds, null);

    // 7. Funções dos pontos elétricos: confirmadas no registro real ("Antena / TV", "Tomada elétrica") → OK em CSV, PDF, Human e CAD (zero Recoleta!)
    const fn1Id = projectMeasureId(p, 'electrical_function');
    const fn2Id = projectMeasureId(p, 'electrical_2_function');
    assert.equal(byId[fn1Id].status, 'ok');
    assert.equal(byId[fn1Id].qualitative_value, 'Antena / TV');
    assert.equal(byId[fn2Id].status, 'ok');
    assert.equal(byId[fn2Id].qualitative_value, 'Tomada elétrica');
    assert.match(html, /Antena \/ TV/);
    assert.match(html, /Tomada elétrica/);
    assert.doesNotMatch(html, />Recoleta</);
    assert.doesNotMatch(humanTxt, /RECOLETA NECESSÁRIA/);
    assert.doesNotMatch(cadTxt, /RECOLLECT/);

    const okCsvCount = csvRows.filter((r) => r.collection_status === 'collected').length;
    const pendCsvCount = csvRows.filter((r) => r.collection_status === 'pending').length;
    const naCsvCount = csvRows.filter((r) => r.collection_status === 'not_applicable').length;
    assert.equal(okCsvCount, 20);
    const complementaryRows = csvRows.filter((r) => r.collection_status === 'not_collected');
    assert.equal(pendCsvCount, 0);
    assert.equal(complementaryRows.length, 13);
    assert.ok(complementaryRows.every((r) => r.status === 'not_collected'));
    assert.equal(naCsvCount, 6);
    assert.equal(okCsvCount + pendCsvCount + naCsvCount + complementaryRows.length, 39);
    const flatnessId = projectMeasureId(p, 'flatness_1');
    const diagonalId = projectMeasureId(p, 'diagonal_a');
    const depthId = projectMeasureId(p, 'back_depth_lower_left');
    assert.equal(byId[flatnessId].consolidated_label, 'Opcional · não coletada');
    assert.equal(byId[diagonalId].consolidated_label, 'Recomendada · não coletada');
    assert.equal(byId[depthId].not_applicable, '1');
    assert.equal(cadJson.measures[flatnessId].collection_status, 'not_collected');
    assert.match(humanTxt, /^Coleta básica completa\./);
    assert.match(humanTxt, /Desvio de prumo — Desaprumo: falta registrar altura-base/);
    assert.doesNotMatch(humanTxt, /Dados insuficientes para a regra de repetição/);
    assert.match(html, /Coleta básica completa\./);
    const withSharedReference = recordTripleMeasure(
      session,
      'wall_1_length',
      2420,
      2420,
      2420
    ).session;
    const sharedReport = exportHumanReport(withSharedReference, projectSteps(withSharedReference));
    assert.match(sharedReport, /^Coleta básica completa/);
    assert.match(sharedReport, /medidas compartilhadas do local a conferir/);
    assert.match(html, /Menor largura medida:.*2\.420 mm/);
    assert.match(html, /Menor altura medida:.*2\.617 mm/);
    assert.match(html, /Encaixe retangular ainda não verificado/);
    assert.match(html, /<td>Não aplicável<\/td><td>Dispensada no escopo<\/td>/);
    assert.match(html, /<td>Não coletada<\/td><td>Opcional<\/td>/);
    assert.match(html, /<td>Não coletada<\/td><td>Recomendada<\/td>/);
    assert.doesNotMatch(html, /Planta à escala|Envelope mínimo livre|1 pendência\(s\)/);
    assert.match(html, /NÃO APTA PARA FABRICAÇÃO/);

    const incompleteRaw = globalThis.structuredClone(RAW_PAINEL_FIXTURE);
    delete incompleteRaw.measures[projectMeasureId(p, 'height_1')];
    const incomplete = hydrateSession(incompleteRaw);
    assert.match(
      exportHumanReport(incomplete, projectSteps(incomplete)),
      /^Coleta de campo com 1 pendência — Altura disponível — esquerda\./
    );

    // 8. Funções elétricas recomendadas e vazias permanecem como coleta complementar.
    const unconfirmedRaw = globalThis.structuredClone(RAW_PAINEL_FIXTURE);
    unconfirmedRaw.measures[fn1Id] = {
      ...unconfirmedRaw.measures[fn1Id],
      pointFunction: null,
      status: 'ok',
    };
    unconfirmedRaw.measures[fn2Id] = {
      ...unconfirmedRaw.measures[fn2Id],
      pointFunction: '',
      status: 'ok',
    };
    const unconfirmedSession = hydrateSession(unconfirmedRaw);
    const unconfirmedCsv = parseCsvRows(exportMeasuresCsv(unconfirmedSession, steps));
    const uncMap = Object.fromEntries(unconfirmedCsv.map((r) => [r.id, r]));
    assert.equal(uncMap[fn1Id].status, 'not_collected');
    assert.equal(uncMap[fn1Id].collection_status, 'not_collected');
    assert.equal(uncMap[fn2Id].status, 'not_collected');
    const unconfirmedHtml = buildIllustratedReportHtml(unconfirmedSession, steps);
    assert.doesNotMatch(unconfirmedHtml, />Recoleta</);

    // 9. Planta 2420 × 12 mm INEXISTENTE; Elevação Frontal e Perfil Esquemático presentes
    const planLayout = buildFloorPlanLayout(session);
    assert.notEqual(planLayout.shape, 'envelope');
    assert.equal(planLayout.ok ? planLayout.boundsMm.height : 0, 0);
    assert.doesNotMatch(html, /2\.?420\s*×\s*12/);
    assert.doesNotMatch(html, /2420\s*×\s*11/);
    assert.match(html, /data-catalog-front="1"/);
    assert.match(html, /CROQUI ESQUEMÁTICO/);
    assert.match(html, /data-schematic-z-profile="1"/);

    // 10. Lista de corte vazia com 0 m² SUPRIMIDA
    assert.match(html, /Lista de corte não elaborada nesta etapa/);
    assert.doesNotMatch(html, /Área de chapa:\s*0\s*m²/);

    // 11. Aptidão para fabricação: NÃO APTA (bloqueios explícitos)
    assert.equal(geo.readiness.status, 'not_apt');
    assert.equal(geo.readiness.aptForFabrication, false);
    assert.equal(cadJson.fabrication_ready, false);
    assert.match(html, /NÃO APTA PARA FABRICAÇÃO/);
  });
});

describe('PARTE II (§7, §8) — Estatística amostral, incerteza e precisão numérica', () => {
  it('calcula desvio-padrão amostral de Bessel (n-1) e retorna null para n < 2', () => {
    assert.equal(computeSampleStdDev([]), null);
    assert.equal(computeSampleStdDev([2420]), null);
    assert.equal(computeSampleStdDev([2420, 2420, 2420]), 0);
    assert.equal(computeSampleStdDev([69, 70, 71]), 1);
    const stats = computeTripleStats(26, 24, 23);
    assert.equal(stats.minMm, 23);
    assert.equal(stats.maxMm, 26);
    assert.equal(stats.spreadMm, 3);
    assert.ok(Math.abs((stats.stdDevMm ?? 0) - 1.53) <= 0.02);
  });

  it('preserva sub-milímetros (11,5 mm) e quantiza direcionalmente conforme papel geométrico', () => {
    assert.equal(quantizeConservativeMm(11.5, 'clearance', 1), 11);
    assert.equal(quantizeConservativeMm(11.5, 'obstacle_extent', 1), 12);
    assert.equal(quantizeConservativeMm(11.5, 'geometric_deviation', 1), 12);
    assert.equal(quantizeConservativeMm(11.5, 'position', 1), 12);

    const exact = formatLinear(11.5, {
      unit: 'mm',
      precisionMm: 1,
      locale: 'pt-BR',
      preserveSubMm: true,
    });
    assert.equal(exact, '11,5 mm');
    const cons = formatConservativeLinear(11.5, 'obstacle_extent', {
      unit: 'mm',
      precisionMm: 1,
      locale: 'pt-BR',
    });
    assert.equal(cons.exactText, '11,5 mm');
    assert.equal(cons.quantizedMm, 12);
    assert.match(
      roundingPolicySummary({ unit: 'mm', precisionMm: 1 }),
      /espaços disponíveis arredondam para baixo/
    );
  });

  it('estima incerteza combinada u_c por instrumento quando modelo metrológico é fornecido', () => {
    let s = createSession({ profileId: 'essential' });
    s = recordTripleMeasure(s, 'wall_1_length', 2424, 2425, 2425, '', undefined, {
      instrument: 'd9',
    }).session;
    s = patchMeasureMeta(s, 'wall_1_length', {
      instrumentDeclaredAccuracyMm: 1.5,
      instrumentResolutionMm: 1,
    });
    const rmLaser = resolveCanonicalMeasurement(s, 'wall_1_length');
    assert.equal(rmLaser.uncertainty.uncertaintyStatus, 'evaluated');
    assert.ok((rmLaser.uncertainty.combinedUncertaintyMm ?? 0) > 0);
  });
});

describe('PARTE III & IV (§9–§19) — Inteligência geométrica, planicidade 3×3 e portão de fabricação', () => {
  it('ajusta plano por mínimos quadrados na malha 3×3 de planicidade, calcula amplitude/resíduos e gera SVG', () => {
    let s = addSurveyProject(createSession({ profileId: 'living' }), {
      name: 'Parede Curva',
      kind: 'wall',
    });
    const p = activeSurveyProject(s);
    s = recordTripleMeasure(s, projectMeasureId(p, 'width_1'), 2400, 2400, 2400).session;
    s = recordTripleMeasure(s, projectMeasureId(p, 'height_1'), 2600, 2600, 2600).session;
    const gridVals = [0, 1, 0, 2, 6, 2, 0, 1, 0];
    for (let i = 0; i < 9; i++) {
      const v = gridVals[i];
      s = recordTripleMeasure(s, projectMeasureId(p, `flatness_${i + 1}`), v, v, v).session;
    }
    const flat = analyzeFlatnessGrid(s);
    assert.equal(flat.applicable, true);
    assert.equal(flat.status, 'complete_grid');
    assert.equal(flat.measuredCount, 9);
    assert.equal(flat.referencePlaneMethod?.amplitudeMm, 6);
    assert.ok((flat.referencePlaneMethod?.planeFit?.residualAmplitudeMm ?? 0) >= 4);
    const svg = generateFlatnessHeatmapSvg(flat);
    assert.match(svg, /data-flatness-map="grid"/);
    assert.match(svg, /\+6 mm/);
  });

  it('calcula prumo com sinal e vão vertical parcial H sem assumir altura total indevida (§10)', () => {
    const effH = resolveEffectivePlumbSpanMm({
      plumbStartHeightMm: 100,
      plumbEndHeightMm: 1900,
    });
    assert.equal(effH, 1800);

    const res = computeWallPlumb(-18, 1800);
    assert.equal(res.ok, true);
    assert.equal(res.signedDeltaXMm, -18);
    assert.equal(res.deltaXMm, 18);
    assert.equal(res.mmPerMPrecise, 10);
  });

  it('bloqueia fabricação em preliminar e aprova formalmente em executivo completo, invalidando ao editar medida (§19)', () => {
    let s = addSurveyProject(createSession({ profileId: 'living' }), {
      name: 'Painel Executivo',
      kind: 'wall',
    });
    const initialProj = activeSurveyProject(s);
    s = hydrateSession({
      ...s,
      surveyType: 'executive',
      surveyorName: 'Eng. Responsável',
      surveyProjects: s.surveyProjects.map((sp) =>
        sp.id === initialProj.id
          ? {
              ...sp,
              intervention: {
                placement: 'overlay',
                installMethod: 'adjustable',
                electrical: 'no',
                depthMeaning: null,
                baseboard: { present: 'yes', action: 'keep', interference: 'yes' },
                components: [
                  {
                    id: 'main',
                    role: 'panel',
                    support: 'wall',
                    label: 'Painel',
                    edges: { left: 'fit', right: 'fit', top: 'fit', base: 'fit' },
                  },
                ],
              },
            }
          : sp
      ),
      settings: {
        ...s.settings,
        clearanceMm: 10,
        clearanceSpecified: true,
      },
    });
    s = patchSurveyDocument(s, {
      datum: {
        originNote: 'Canto inferior esquerdo sobre piso acabado',
        levelMarkLabel: 'NPA',
        levelMarkMm: 0,
      },
    });
    const p = activeSurveyProject(s);
    for (const f of ['width_1', 'width_2', 'width_3']) {
      s = recordTripleMeasure(s, projectMeasureId(p, f), 2400, 2400, 2400, '', undefined, {
        instrument: 'd9',
      }).session;
    }
    for (const f of ['height_1', 'height_2', 'height_3']) {
      s = recordTripleMeasure(s, projectMeasureId(p, f), 2600, 2600, 2600, '', undefined, {
        instrument: 'd9',
      }).session;
    }
    s = recordTripleMeasure(s, projectMeasureId(p, 'diagonal_a'), 3538, 3538, 3539, '', undefined, {
      instrument: 'd9',
    }).session;
    s = recordTripleMeasure(s, projectMeasureId(p, 'diagonal_b'), 3538, 3539, 3538, '', undefined, {
      instrument: 'd9',
    }).session;
    s = recordTripleMeasure(s, projectMeasureId(p, 'plumb'), 2, 2, 2, '', undefined, {
      instrument: 'd9',
    }).session;
    s = patchMeasureMeta(s, projectMeasureId(p, 'plumb'), {
      plumbDirection: 'out',
      plumbBaseHeightMm: 2600,
    });
    s = recordTripleMeasure(s, projectMeasureId(p, 'surface_regularity'), 2, 2, 2, '', undefined, {
      instrument: 'd9',
    }).session;
    s = recordTripleMeasure(s, projectMeasureId(p, 'support_level'), 1, 1, 1, '', undefined, {
      instrument: 'd9',
    }).session;
    s = recordTripleMeasure(s, projectMeasureId(p, 'baseboard_height'), 70, 70, 70, '', undefined, {
      instrument: 'd9',
    }).session;
    s = recordTripleMeasure(s, projectMeasureId(p, 'baseboard_depth'), 12, 12, 12, '', undefined, {
      instrument: 'd9',
    }).session;
    s = recordTripleMeasure(
      s,
      projectMeasureId(p, 'clearance_front'),
      850,
      850,
      850,
      '',
      undefined,
      { instrument: 'd9' }
    ).session;

    for (const st of projectSteps(s)) {
      if (st.kind !== 'measure') continue;
      if (st.dispensed || st.resolvedRequirement === 'not_applicable') continue;
      if (s.measures[st.id]?.status === 'ok') continue;
      if (/function$/.test(st.id)) {
        s = recordPointFunction(s, st.id, 'Tomada 10A', '').session;
      } else if (st.resolvedRequirement === 'required' || st.resolvedRequirement === 'confirm') {
        const val = /(?:flatness_|level|regularity|plumb)/.test(st.id) ? 1 : 400;
        s = recordTripleMeasure(s, st.id, val, val, val, '', undefined, {
          instrument: 'd9',
        }).session;
      }
    }

    const preApprove = evaluateFabricationReadiness(s, projectSteps(s));
    const nonApprovalBlockers = preApprove.blockers.filter(
      (b) => b.code !== 'technical_review_approval_missing'
    );
    assert.equal(
      nonApprovalBlockers.length,
      0,
      `Sem bloqueadores técnicos antes da assinatura: ${JSON.stringify(nonApprovalBlockers)}`
    );

    const approved = approveSessionForFabrication(s, {
      responsible: 'Eng. Responsável',
      justification: 'Geometria completa conferida para corte.',
    });
    assert.equal(approved.ok, true);
    assert.equal(approved.readiness?.aptForFabrication, true);

    // §19.3: Editar qualquer medição invalida automaticamente a revisão/aprovação de fabricação!
    const edited = recordTripleMeasure(
      approved.session,
      projectMeasureId(p, 'width_1'),
      2395,
      2395,
      2395
    ).session;
    const afterEditGate = evaluateFabricationReadiness(edited, projectSteps(edited));
    assert.equal(afterEditGate.aptForFabrication, false);
  });

  it('avalia reutilização de superfície entre métodos e classes de aplicabilidade (§17)', () => {
    assert.equal(resolveApplicabilityClass({ dispensed: true }).classification, 'not_applicable');
    assert.equal(
      resolveApplicabilityClass({ resolvedRequirement: 'required' }).classification,
      'mandatory'
    );
    assert.equal(
      resolveApplicabilityClass({ resolvedRequirement: 'bonus' }).classification,
      'optional'
    );

    const p = activeSurveyProject(hydrateSession(RAW_PAINEL_FIXTURE));
    const reuseEmpty = evaluateSurfaceObservationReuse(p, RAW_PAINEL_FIXTURE.measures);
    assert.equal(reuseEmpty.canReuse, false);
  });
});

describe('PARTE V–VII (§21, §23, §24) — Seleção de vistas, fotos vinculadas e diagnóstico híbrido com cache', () => {
  it('seleciona vistas adequadas por tipologia (wall vs niche)', () => {
    const wallSession = hydrateSession(RAW_PAINEL_FIXTURE);
    const wallViews = selectViewsForSession(wallSession);
    assert.equal(wallViews.typology, 'wall');
    assert.equal(wallViews.views.find((v) => v.id === 'front_elevation')?.applicable, true);
    assert.equal(wallViews.views.find((v) => v.id === 'floor_plan')?.applicable, false);
    assert.equal(wallViews.views.find((v) => v.id === 'profile_elevation')?.applicable, true);

    let nicheSession = addSurveyProject(createSession({ profileId: 'living' }), {
      name: 'Nicho Rouparia',
      kind: 'niche',
    });
    const np = activeSurveyProject(nicheSession);
    nicheSession = recordTripleMeasure(
      nicheSession,
      projectMeasureId(np, 'width_1'),
      1200,
      1200,
      1200
    ).session;
    nicheSession = recordTripleMeasure(
      nicheSession,
      projectMeasureId(np, 'height_1'),
      2200,
      2200,
      2200
    ).session;
    nicheSession = recordTripleMeasure(
      nicheSession,
      projectMeasureId(np, 'depth_1'),
      580,
      580,
      580
    ).session;
    const nicheViews = selectViewsForSession(nicheSession);
    assert.equal(nicheViews.typology, 'niche');
    assert.equal(nicheViews.views.find((v) => v.id === 'front_elevation')?.applicable, true);
    assert.equal(nicheViews.views.find((v) => v.id === 'floor_plan')?.applicable, true);
    assert.equal(nicheViews.views.find((v) => v.id === 'profile_elevation')?.applicable, true);
  });

  it('vincula cota visual de foto ao measureId canônico e identifica croqui ilustrativo de IA (§23)', () => {
    const session = hydrateSession(RAW_PAINEL_FIXTURE);
    const p = activeSurveyProject(session);
    const bbId = projectMeasureId(p, 'baseboard_height');
    let ov = createPhotoOverlay('ph_test01', 1200, 900, 'dev_test01');
    ov = addOverlayAnnotation(
      ov,
      'dimension',
      [
        { u: 0.1, v: 0.8 },
        { u: 0.1, v: 0.9 },
      ],
      'Rodapé',
      'dev_test01',
      { measureId: bbId, valueKind: 'conservative' }
    );
    const ann = Object.values(ov.annotations)[0];
    const label = resolveOverlayAnnotationLabel(session, ann);
    assert.match(label, /71 mm/);
    assert.equal(isIllustrativeAiSketchImage(session, session.clarifiedPhotos[0].id), true);
    assert.equal(isIllustrativeAiSketchImage(session, session.widePhotos[0].id), false);
  });

  it('mantém cache determinístico por inputHash na síntese IA e invalida ao alterar medição (§24.4)', () => {
    let session = hydrateSession(RAW_PAINEL_FIXTURE);
    const steps = projectSteps(session);
    const diag1 = buildTechnicalDiagnostics(session, steps);
    assert.ok(diag1.findings.length >= 6);
    assert.equal(diag1.aiSynthesis, null);

    const payload = buildAiDiagnosticsPromptPayload(diag1, session);
    assert.equal(payload.inputHash, diag1.inputHash);

    session = attachAiDiagnosticsToSession(session, diag1, {
      executiveSummary: 'Parede sobreposta com desaprumo de 26 mm; prever tarugo regulável.',
      fieldActionItems: ['Medir diagonais D1/D2', 'Confirmar direção do desaprumo'],
      fabricationGuidance: 'Bloquear corte CNC até visita executiva.',
      limitationsNote: 'Esquadro não determinado.',
      model: 'grok-4.7',
    });

    const diagCached = buildTechnicalDiagnostics(session, steps);
    assert.ok(diagCached.aiSynthesis);
    assert.equal(diagCached.aiSynthesis.inputHash, diag1.inputHash);

    const p = activeSurveyProject(session);
    const mutated = recordTripleMeasure(
      session,
      projectMeasureId(p, 'width_1'),
      2418,
      2418,
      2418
    ).session;
    const diagAfter = buildTechnicalDiagnostics(mutated, steps);
    assert.notEqual(diagAfter.inputHash, diag1.inputHash);
    assert.equal(getValidCachedAiDiagnostics(mutated, diagAfter.inputHash), null);
    assert.equal(diagAfter.aiSynthesis, null);
  });
});

describe('PARTE VIII (§30.4) — Testes baseados em propriedades e invariantes matemáticos', () => {
  it('satisfaz min <= mean <= max, spread = max - min e regras conservadoras em 150 vetores pseudo-aleatórios', () => {
    let seed = 0x20261127;
    const rand = () => {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    for (let i = 0; i < 150; i++) {
      const signed = i % 3 === 0;
      const base = signed ? (rand() - 0.5) * 60 : 50 + rand() * 4000;
      const r1 = Math.round((base + (rand() - 0.5) * 8) * 10) / 10;
      const r2 = Math.round((base + (rand() - 0.5) * 8) * 10) / 10;
      const r3 = Math.round((base + (rand() - 0.5) * 8) * 10) / 10;

      const stats = computeTripleStats(r1, r2, r3);
      assert.ok(stats.minMm <= stats.meanMm + 1e-9);
      assert.ok(stats.meanMm <= stats.maxMm + 1e-9);
      assert.ok(stats.minMm <= stats.medianMm + 1e-9);
      assert.ok(stats.medianMm <= stats.maxMm + 1e-9);
      assert.ok(Math.abs(stats.spreadMm - (stats.maxMm - stats.minMm)) < 1e-6);
      assert.ok((stats.stdDevMm ?? 0) >= 0);

      const entry = {
        reading1: r1,
        reading2: r2,
        reading3: r3,
        minMm: stats.minMm,
        maxMm: stats.maxMm,
        asBuiltMm: stats.meanMm,
        status: 'ok',
        needsRecollect: false,
      };
      if (!signed) {
        assert.equal(conservativeReferenceMm(entry, 'clearance').valueMm, stats.minMm);
        assert.equal(conservativeReferenceMm(entry, 'obstacle_extent').valueMm, stats.maxMm);
      }
      const expectedMaxAbs = Math.max(Math.abs(r1), Math.abs(r2), Math.abs(r3));
      assert.equal(conservativeReferenceMm(entry, 'geometric_deviation').valueMm, expectedMaxAbs);
    }
  });
});
