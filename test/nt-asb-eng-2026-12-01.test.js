// @ts-check
/**
 * NT-ASB-ENG-2026-12-01 (Rev. 2):
 * Opcionalidade de Prumo/Diagonais/Planicidade e Correção de Incongruências do Motor Asbuildo.
 *
 * Valida deterministicamente os Critérios de Aceite T1–T8 sobre a sessão real de referência
 * `sess_1795354942748_twvtc4v` · Projeto `p_27fa3119dec34ecaa2570d86f34b709b` (Painel TV Suíte, Obra 2304),
 * tanto na variante base quanto na variante com leituras retidas de diagonais ([3482, 3482, 3476] e [3473, 3470, 3482])
 * e coleta encerrada (`completedAt: "2026-11-30T08:54:53.591Z"`, `collectionStatus: "closed"`).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  hydrateSession,
  recordTripleMeasure,
  listReviewPendencies,
  listReviewAlerts,
  discardMeasureReadings,
} from '../js/domain/session.js';
import {
  activeSurveyProject,
  projectMeasureId,
  projectSteps,
} from '../js/domain/surveyProjects.js';
import {
  canApproveTechnicalReview,
  evaluateSession,
  resolveAllCanonicalMeasurements,
} from '../js/domain/validationEngine.js';
import {
  exportMeasuresCsv,
  exportHumanReport,
  exportCadBimJson,
  exportCadBimText,
  buildIllustratedReportHtml,
} from '../js/domain/export.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RAW_FIXTURE = JSON.parse(
  readFileSync(join(__dirname, 'fixtures/painel-tv-suite-2304.json'), 'utf8')
);
const STYLES_CSS = readFileSync(join(__dirname, '../css/styles.css'), 'utf8');

/**
 * Monta o estado completo da sessão `sess_1795354942748_twvtc4v` descrito na NT-ASB-ENG-2026-12-01:
 * - diagonal_a = [3482, 3482, 3476] (spread 6 mm → recollect)
 * - diagonal_b = [3473, 3470, 3482] (spread 12 mm → recollect)
 * - plumb = [26, 24, 23], direction = 'out', sem effectiveHeightMm
 * - collectionStatus = 'closed' e completedAt = '2026-11-30T08:54:53.591Z'
 */
function buildReferenceSessionWithDiagonals() {
  const cloned = globalThis.structuredClone(RAW_FIXTURE);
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
  cloned.surveyProjects = cloned.surveyProjects.map((sp) =>
    sp.id === cloned.activeProjectId
      ? {
          ...sp,
          status: 'in_progress',
          completedAt: '2026-11-30T08:54:53.591Z',
        }
      : sp
  );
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
  return session;
}

describe('NT-ASB-ENG-2026-12-01 (Rev. 2) — Critérios T1 a T8 na fixture sess_1795354942748_twvtc4v', () => {
  it('T1 (Opcionalidade Unificada no Catálogo): plumb, diagonal_a, diagonal_b, flatness_1..9, surface_regularity e support_level possuem applicability_class === "optional"', () => {
    for (const session of [hydrateSession(RAW_FIXTURE), buildReferenceSessionWithDiagonals()]) {
      const p = activeSurveyProject(session);
      const steps = projectSteps(session);
      const resolved = resolveAllCanonicalMeasurements(session, steps);
      const byId = Object.fromEntries(resolved.map((r) => [r.measurementId, r]));
      const cadJson = exportCadBimJson(session, steps);

      const expectedOptionalFields = [
        'plumb',
        'diagonal_a',
        'diagonal_b',
        'surface_regularity',
        'support_level',
        ...Array.from({ length: 9 }, (_, i) => `flatness_${i + 1}`),
      ];

      for (const field of expectedOptionalFields) {
        const id = projectMeasureId(p, field);
        assert.equal(
          byId[id]?.applicability.classification,
          'optional',
          `${field} deve ter applicability_class === "optional"`
        );
        assert.equal(
          cadJson.measures[id]?.applicability_class,
          'optional',
          `JSON measures[${field}].applicability_class deve ser "optional"`
        );
        assert.notEqual(
          cadJson.measures[id]?.requirement,
          'required',
          `${field} nunca pode ter requirement === "required"`
        );
      }

      // Quando não coletados na fixture base, consolidated_label === "Opcional · não coletada"
      const baseJson = exportCadBimJson(
        hydrateSession(RAW_FIXTURE),
        projectSteps(hydrateSession(RAW_FIXTURE))
      );
      for (const uncollected of [
        'diagonal_a',
        'diagonal_b',
        'surface_regularity',
        'support_level',
        'flatness_1',
      ]) {
        const id = projectMeasureId(p, uncollected);
        assert.equal(baseJson.measures[id].collection_status, 'not_collected');
        assert.equal(baseJson.measures[id].consolidated_label, 'Opcional · não coletada');
      }

      // Completude obrigatória 100% cumprida sem depender de opcionais;
      // quando o datum está registrado, verificações críticas também chegam a 100%.
      const comp = cadJson.geometric_intelligence.completeness;
      assert.equal(comp.mandatoryDone, comp.mandatoryTotal);
      assert.equal(comp.mandatoryCompletenessPct, 100);
      if (cadJson.geometric_intelligence.datum.datumRegistered) {
        assert.equal(comp.criticalVerificationsCompletenessPct, 100);
      }
    }
  });

  it('T2 (Zero Bloqueio Geométrico por Opcionais): blockingPendencies === 0, readiness sem bloqueios opcionais e conservativeDesign recomendado', () => {
    const refSession = buildReferenceSessionWithDiagonals();
    assert.equal(canApproveTechnicalReview(refSession).ok, true);

    for (const session of [hydrateSession(RAW_FIXTURE), refSession]) {
      const steps = projectSteps(session);
      const cadJson = exportCadBimJson(session, steps);
      const ev = evaluateSession(session);

      assert.equal(ev.process.blockingPendencies.length, 0);
      assert.equal(cadJson.validation.process.blockingPendencies.length, 0);

      const blockerCodes = cadJson.geometric_intelligence.readiness.blockers.map((b) => b.code);
      assert.ok(!blockerCodes.includes('flatness_not_evaluated'));
      assert.ok(!blockerCodes.includes('plumb_effective_span_unknown'));
      assert.ok(!blockerCodes.includes('plumb_not_measured'));
      assert.ok(!blockerCodes.includes('plumb_direction_unknown'));
      assert.ok(!blockerCodes.includes('metrological_divergences_or_recollect'));
      assert.ok(!blockerCodes.includes('envelope_geometry_insufficient'));

      const env = cadJson.geometric_intelligence.envelopes;
      assert.equal(env.conservativeDesign.status, 'recommended');
      assert.equal(env.conservativeDesign.suggestedWidthMm, 2420);
      assert.equal(env.conservativeDesign.suggestedHeightMm, 2617);
      assert.ok(Array.isArray(env.conservativeDesign.assumptions));
      assert.ok(env.conservativeDesign.assumptions.length >= 1);

      // plumb_context não pede direção novamente quando direction === "out"
      const plumbRule = cadJson.validation.rules.find((r) => r.ruleId === 'plumb_context');
      assert.ok(plumbRule);
      assert.equal(plumbRule.status, 'insufficient_data');
      assert.equal(plumbRule.severity, 'info');
      assert.equal(plumbRule.nextAction, 'registrar_altura_base_opcional');
      assert.doesNotMatch(plumbRule.message, /falta registrar direção/i);
    }
  });

  it('T3 (Alerta Mantido sem Travar): COM ALERTA = 3 (diagonal_a, diagonal_b, plumb), Pendências = 0 e data_missing_flatness_with_high_plumb = info', () => {
    const session = buildReferenceSessionWithDiagonals();
    const steps = projectSteps(session);
    const measureSteps = steps.filter((s) => s.kind === 'measure');

    const pendencies = listReviewPendencies(session, measureSteps);
    const alerts = listReviewAlerts(session, measureSteps);
    assert.equal(pendencies.length, 0, 'Pendências obrigatórias devem ser 0');
    assert.equal(alerts.length, 3, 'Alertas devem ser 3 (diagonal_a, diagonal_b, plumb)');

    const p = activeSurveyProject(session);
    const alertIds = new Set(alerts.map((a) => a.id));
    assert.ok(alertIds.has(projectMeasureId(p, 'diagonal_a')));
    assert.ok(alertIds.has(projectMeasureId(p, 'diagonal_b')));
    assert.ok(alertIds.has(projectMeasureId(p, 'plumb')));

    // Ação rápida "Descartar leitura" remove a diagonal ruidosa sem quebrar estado
    const afterDiscard = discardMeasureReadings(session, projectMeasureId(p, 'diagonal_a'));
    assert.equal(listReviewAlerts(afterDiscard, measureSteps).length, 2);

    const cadJson = exportCadBimJson(session, steps);
    const flatInfo = cadJson.technical_diagnostics.findings.find(
      (f) => f.finding_id === 'data_missing_flatness_with_high_plumb'
    );
    assert.ok(flatInfo);
    assert.equal(flatInfo.severity, 'info');

    // FIX-B1: Textos condicionais de pontos elétricos e simplificação
    const elec1 = cadJson.technical_diagnostics.findings.find(
      (f) => f.finding_id === 'interf_electrical_1'
    );
    assert.ok(elec1);
    assert.match(
      elec1.potential_impact,
      /Dimensões externas do espelho e função confirmadas; validar compatibilidade da caixa embutida/
    );
    const simp = cadJson.technical_diagnostics.findings.find(
      (f) => f.finding_id === 'simp_overlay_wall_depth'
    );
    assert.ok(simp);
    assert.doesNotMatch(simp.recommended_action, /diagonais da face|altura dos espelhos/i);
  });

  it('T4 (Sem Contradição de Diagonal Ausente vs Medida): suprime data_missing_diagonals e emite alerta geométrico (~3480 mm vs ~3564 mm)', () => {
    const session = buildReferenceSessionWithDiagonals();
    const steps = projectSteps(session);
    const cadJson = exportCadBimJson(session, steps);

    const findingIds = cadJson.technical_diagnostics.findings.map((f) => f.finding_id);
    assert.ok(
      !findingIds.includes('data_missing_diagonals'),
      'Nunca deve emitir data_missing_diagonals'
    );
    assert.equal(cadJson.geometric_intelligence.correlation.diagonals.state, 'inconclusive');

    const diagRule = cadJson.validation.rules.find(
      (r) => r.ruleId === 'rectangle_diagonal_hypothesis'
    );
    assert.ok(diagRule);
    assert.equal(diagRule.status, 'geometric_mismatch');
    assert.equal(diagRule.severity, 'warn');
    assert.match(diagRule.message, /incompatíveis com os vértices totais L × H/i);

    const mismatchFinding = cadJson.technical_diagnostics.findings.find(
      (f) => f.finding_id === 'geo_diagonal_mismatch'
    );
    assert.ok(mismatchFinding, 'Deve emitir finding geo_diagonal_mismatch');
    assert.match(mismatchFinding.title, /3478|3480/);
    assert.match(mismatchFinding.title, /3564/);

    // Na variante sem leituras de diagonal, state === "unmeasured" e também sem data_missing_diagonals
    const baseJson = exportCadBimJson(
      hydrateSession(RAW_FIXTURE),
      projectSteps(hydrateSession(RAW_FIXTURE))
    );
    assert.equal(baseJson.geometric_intelligence.correlation.diagonals.state, 'unmeasured');
    assert.ok(
      !baseJson.technical_diagnostics.findings.some(
        (f) => f.finding_id === 'data_missing_diagonals'
      )
    );
  });

  it('T5 (Atribuição Piso/Teto Honesta + FIX-A4/A5): floorVsCeilingAttributionKnown === false, sanity de station_mm e ciclo de vida sincronizado', () => {
    const session = buildReferenceSessionWithDiagonals();
    const steps = projectSteps(session);
    const cadJson = exportCadBimJson(session, steps);

    assert.equal(
      cadJson.geometric_intelligence.correlation.heights.floorVsCeilingAttributionKnown,
      false
    );

    // FIX-A4: stationWarnings detecta height_2 (stationMm = 70) e width_3 (stationMm = 2619 > 2617)
    const swCodes = cadJson.geometric_intelligence.correlation.stationWarnings.map((w) => w.code);
    assert.ok(swCodes.includes('height_center_station_out_of_band'));
    assert.ok(swCodes.includes('width_station_exceeds_height'));

    // FIX-A5: collection === "closed" + completedAt preenchido -> hierarchy.status === "completed" (nunca "in_progress")
    assert.equal(cadJson.validation.process.collection, 'closed');
    assert.equal(cadJson.hierarchy.completedAt, '2026-11-30T08:54:53.591Z');
    assert.notEqual(cadJson.hierarchy.status, 'in_progress');
    assert.equal(cadJson.hierarchy.status, 'completed');
  });

  it('T6 (Quantidades Confirmadas Reais + Escopo Limpo): baseboard >= 1, width/outlet/plumb refletem itens ok e módulos off ficam 0', () => {
    const session = buildReferenceSessionWithDiagonals();
    const steps = projectSteps(session);
    const cadJson = exportCadBimJson(session, steps);

    const qc = cadJson.validation.quantities_confirmed;
    assert.ok(qc.wall >= 1);
    assert.ok(qc.width >= 3);
    assert.equal(qc.wall_plumb, 1);
    assert.equal(qc.outlet, 2);
    assert.ok(qc.baseboard >= 1);
    assert.equal(qc.fridge, 0);
    assert.equal(qc.stove, 0);
    assert.equal(qc.sink, 0);

    // survey_scope.quantities zera módulos desativados
    assert.equal(cadJson.survey_scope.quantities.fridge, 0);
    assert.equal(cadJson.survey_scope.quantities.stove, 0);
    assert.equal(cadJson.survey_scope.quantities.sink, 0);
  });

  it('T7 (Integridade Metrológica e Exportação): instrument em todos os measures, std_dev_mm ≈ 1.53 em plumb, Anexo Metrológico completo e source_measurements sem duplicatas', () => {
    const session = buildReferenceSessionWithDiagonals();
    const steps = projectSteps(session);
    const p = activeSurveyProject(session);
    const cadJson = exportCadBimJson(session, steps);
    const csv = exportMeasuresCsv(session, steps);
    const html = buildIllustratedReportHtml(session, steps, { includePhoto: false });

    const entries = Object.values(cadJson.measures);
    assert.equal(entries.length, 39);
    for (const m of entries) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(m, 'instrument'),
        `Todo item em measures deve conter a chave instrument (${m.title})`
      );
    }

    const plumbId = projectMeasureId(p, 'plumb');
    assert.equal(cadJson.measures[plumbId].instrument, 'd9');
    assert.ok(Math.abs((cadJson.measures[plumbId].std_dev_mm ?? 0) - 1.53) <= 0.02);
    assert.match(csv, new RegExp(`${plumbId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}.*1\\.53`));
    assert.match(html, /1,53 mm/);

    // Medidas com recollect (diagonal_a, diagonal_b) aparecem no Anexo Metrológico do PDF
    assert.match(html, /Diagonal inferior esquerda.*retida \/ dispersão/);
    assert.match(html, /Diagonal inferior direita.*retida \/ dispersão/);

    // FIX-A7: adoption_reason explícito para clearance_front (mediana) e zero duplicatas em source_measurements
    const clearId = projectMeasureId(p, 'clearance_front');
    assert.equal(cadJson.measures[clearId].adoption_method, 'median');
    assert.match(cadJson.measures[clearId].adoption_reason || '', /mediana/i);

    for (const f of cadJson.technical_diagnostics.findings) {
      assert.equal(
        f.source_measurements.length,
        new Set(f.source_measurements).size,
        `source_measurements de ${f.finding_id} não pode ter IDs duplicados`
      );
    }
  });

  it('T8 (Qualidade Visual e Textual pt-BR): sem vazamentos em inglês, sem Δx/H no eixo Z, vírgula decimal consistente, CSS sem quebra Recol/etar e rótulos E1/E2 + nota esquemática nos croquis', () => {
    const session = buildReferenceSessionWithDiagonals();
    const steps = projectSteps(session);
    const humanTxt = exportHumanReport(session, steps);
    const cadTxt = exportCadBimText(session, steps);
    const html = buildIllustratedReportHtml(session, steps, {
      includeFloorPlan: true,
      includePhoto: false,
    });

    for (const doc of [humanTxt, html]) {
      assert.doesNotMatch(doc, /situação recorded/i);
      assert.doesNotMatch(doc, /Δx\/H/);
      assert.doesNotMatch(doc, /cotas em mm só por trena/i);
      assert.doesNotMatch(doc, /\b(?:11\.5|24\.3|0\.4)\s*mm\b/);
      assert.doesNotMatch(doc, /\b6\.33\s*m²/);
      assert.doesNotMatch(doc, /Tipo de levantamento atual:\s*preliminary/i);
    }

    assert.match(humanTxt, /Δz\/H/);
    assert.match(humanTxt, /situação registrada/);
    assert.match(humanTxt, /resolução de 0,1 mm/);
    assert.match(cadTxt, /resolução de 0,1 mm/);
    assert.match(html, /22\/11\/2026 13:42 UTC/);

    // Croqui frontal usa E1 / E2 (nunca P1 / P2 para pontos elétricos) e Perfil Y×Z exibe nota esquemática
    assert.match(html, /Centros E1–E2/);
    assert.doesNotMatch(html, /Centros P1–P2/);
    assert.match(
      html,
      /Representação esquemática sem escala vertical de vão \(H efetivo não informado\)/
    );

    // CSS impede quebra de palavra nas badges da tela 3 · Revisar
    assert.match(
      STYLES_CSS,
      /\.review-pendencies-list\s+\.pend-kind\s*\{[^}]*white-space:\s*nowrap/s
    );
  });
});
