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
  exportCutListText,
  exportDxfR12,
  buildIllustratedReportHtml,
  buildSurveyPackText,
  isHorizontalFloorPlanDispensed,
  formatReportDateDisplay,
} from '../js/domain/export.js';
import {
  buildTechnicalDiagnostics,
  buildAiDiagnosticsPromptPayload,
  attachAiDiagnosticsToSession,
  deterministicHashHex,
  TECHNICAL_DIAGNOSTICS_RULE_VERSION,
} from '../js/domain/technicalDiagnostics.js';
import {
  approveSessionForFabrication,
  buildGeometricIntelligenceReport,
} from '../js/domain/geometricIntelligence.js';
import { CANONICAL_MEASUREMENT_RULE_VERSION } from '../js/domain/validationEngine.js';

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
    const expectedStartPt = formatReportDateDisplay(session.createdAt, 'pt-BR').replace(
      /[.*+?^${}()|[\]\\]/g,
      '\\$&'
    );
    assert.match(html, new RegExp(`Início da coleta:</strong> ${expectedStartPt}`));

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

describe('NT-ASB-HOTFIX-2026-12-02 — Critérios de Aceite A1 a A6 na sessão sess_1795354942748_twvtc4v', () => {
  it('A1 (Sem "(undefined)"): JSON, TXT, CSV e HTML/PDF não contêm "(undefined)" nem "undefined", e stationWarnings exibem nome/campo', () => {
    const session = buildReferenceSessionWithDiagonals();
    const steps = projectSteps(session);
    const cadJson = exportCadBimJson(session, steps);
    const csv = exportMeasuresCsv(session, steps);
    const humanTxt = exportHumanReport(session, steps);
    const html = buildIllustratedReportHtml(session, steps, {
      includeFloorPlan: true,
      includePhoto: false,
    });

    const jsonStr = JSON.stringify(cadJson);
    for (const artifact of [jsonStr, csv, humanTxt, html]) {
      assert.ok(!artifact.includes('(undefined)'), 'Não pode conter "(undefined)"');
      assert.ok(!artifact.includes('undefined'), 'Não pode conter literal "undefined"');
    }

    const warnings = cadJson.geometric_intelligence.correlation.stationWarnings;
    const hWarn = warnings.find((w) => w.code === 'height_center_station_out_of_band');
    const wWarn = warnings.find((w) => w.code === 'width_station_exceeds_height');
    assert.ok(hWarn);
    assert.ok(wWarn);
    assert.match(hWarn.messagePtBr, /Estação central de altura \(centro \/ height_2\)/);
    assert.match(hWarn.messagePtBr, /605–1824,8 mm/);
    assert.match(
      wWarn.messagePtBr,
      /Estação de largura \(alto \/ width_3\) com altura de referência 2619 mm superior à altura mínima medida \(2617 mm\)\./
    );
  });

  it('A2 (Status Coerente Capa ↔ JSON ↔ Diagnósticos): readiness = "pending_approval", publication limpa, fab_gate_pending_signature info e sem contradição na capa', () => {
    const session = buildReferenceSessionWithDiagonals();
    const steps = projectSteps(session);
    const cadJson = exportCadBimJson(session, steps);
    const diag = buildTechnicalDiagnostics(session, steps);
    const aiPayload = buildAiDiagnosticsPromptPayload(diag, session);
    const html = buildIllustratedReportHtml(session, steps, {
      includeFloorPlan: true,
      includePhoto: false,
    });

    assert.equal(cadJson.geometric_intelligence.readiness.status, 'pending_approval');
    assert.equal(cadJson.geometric_intelligence.readiness.aptForFabrication, false);
    assert.equal(
      cadJson.geometric_intelligence.readiness.labelPtBr,
      'APTA TECNICAMENTE (aguardando assinatura)'
    );
    assert.deepEqual(cadJson.validation.publication.labels, [
      'coleta obrigatória concluída',
      'aguardando assinatura técnica',
    ]);

    assert.ok(
      !cadJson.technical_diagnostics.findings.some((f) => f.finding_id === 'fab_gate_blocked'),
      'Não deve emitir fab_gate_blocked quando restar apenas assinatura técnica'
    );
    const pendingSig = cadJson.technical_diagnostics.findings.find(
      (f) => f.finding_id === 'fab_gate_pending_signature'
    );
    assert.ok(pendingSig);
    assert.equal(pendingSig.severity, 'info');
    assert.equal(
      pendingSig.title,
      'Aguardando assinatura técnica para liberação formal de fabricação'
    );

    assert.equal(aiPayload.fabricationReadiness.status, 'pending_approval');
    assert.equal(
      aiPayload.fabricationReadiness.labelPtBr,
      'APTA TECNICAMENTE (aguardando assinatura)'
    );

    assert.match(
      html,
      /Aptidão para fabricação: APTA PARA FABRICAÇÃO \(aguardando assinatura técnica\)/
    );
    assert.doesNotMatch(html, /Não apto para liberação de fabricação/);
  });

  it('A3 (Pendências Limpas): validation.pendencies = [], withPendencies = false, recollection_needed = 0 e rótulos opcionais retidos suavizados', () => {
    const session = buildReferenceSessionWithDiagonals();
    const steps = projectSteps(session);
    const p = activeSurveyProject(session);
    const cadJson = exportCadBimJson(session, steps);
    const csv = exportMeasuresCsv(session, steps);
    const humanTxt = exportHumanReport(session, steps);
    const html = buildIllustratedReportHtml(session, steps, {
      includeFloorPlan: true,
      includePhoto: false,
    });

    assert.equal(cadJson.validation.pendencies.length, 0);
    assert.equal(cadJson.validation.publication.withPendencies, false);
    assert.equal(cadJson.validation.process.verification, 'ok_with_advisories');
    assert.ok(Array.isArray(cadJson.validation.advisories));
    assert.ok(cadJson.validation.advisories.length >= 3);

    const comp = cadJson.geometric_intelligence.completeness;
    assert.equal(comp.recollectionPendenciesCount, 0);
    assert.equal(comp.missingBreakdown.recollection_needed, 0);
    assert.equal(comp.missingBreakdown.optional_advisory_recollect, 2);

    assert.match(humanTxt, /Pendências obrigatórias de verificação: nenhuma/);
    assert.match(humanTxt, /Alertas informativos \(opcionais\):/);

    for (const field of ['diagonal_a', 'diagonal_b']) {
      const id = projectMeasureId(p, field);
      assert.equal(cadJson.measures[id].technical_review_status, 'advisory');
      assert.equal(cadJson.measures[id].consolidated_label, 'Opcional · retida (dispersão)');
      assert.match(
        csv,
        new RegExp(
          `${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}.*,advisory,not_evaluated,"?Opcional · retida \\(dispersão\\)"?`
        )
      );
    }

    assert.match(html, /<td>Retida \(opcional\)<\/td>/);
    assert.doesNotMatch(html, /<td>Recoleta<\/td>/);
  });

  it('A4 (Regras de Sanidade Coerentes): nenhum item em validation.rules com severity === "warn" possui status === "pass"', () => {
    const session = buildReferenceSessionWithDiagonals();
    const steps = projectSteps(session);
    const cadJson = exportCadBimJson(session, steps);

    const sanityRules = cadJson.validation.rules.filter((r) => r.ruleId === 'station_coord_sanity');
    assert.equal(sanityRules.length, 2);
    for (const sr of sanityRules) {
      assert.equal(sr.status, 'warn');
      assert.equal(sr.severity, 'warn');
    }
    for (const r of cadJson.validation.rules) {
      if (r.severity === 'warn') {
        assert.notEqual(
          r.status,
          'pass',
          `Regra ${r.ruleId} com severity === "warn" não pode ter status === "pass"`
        );
      }
    }
  });

  it('A5 (Higiene pt-BR e Ciclo de Vida): hierarchy.status !== "in_progress" (mesmo sem collectionStatus explícito quando stage=review/completedAt) e interferences usa "11,5 mm"', () => {
    const sessionClosed = buildReferenceSessionWithDiagonals();
    const rawStageReviewOnly = globalThis.structuredClone(RAW_FIXTURE);
    delete rawStageReviewOnly.collectionStatus;
    rawStageReviewOnly.surveyProjects = rawStageReviewOnly.surveyProjects.map((sp) =>
      sp.id === rawStageReviewOnly.activeProjectId
        ? { ...sp, status: 'in_progress', completedAt: '2026-11-30T08:54:53.591Z' }
        : sp
    );
    const sessionStageReview = hydrateSession(rawStageReviewOnly);

    for (const s of [sessionClosed, sessionStageReview]) {
      const json = exportCadBimJson(s, projectSteps(s));
      assert.equal(json.validation.process.collection, 'closed');
      assert.notEqual(json.hierarchy.status, 'in_progress');
      assert.equal(json.hierarchy.status, 'completed');

      const interferences = json.geometric_intelligence.electricalAndObstacles.interferences;
      assert.ok(interferences.length >= 1);
      assert.match(interferences[0].descriptionPtBr, /11,5 mm/);
      assert.doesNotMatch(interferences[0].descriptionPtBr, /11\.5 mm/);
    }
  });

  it('A6 (Integridade Visual PDF): viewBox do SVG lateral comporta "(H efetivo não informado)" com folga >= 16px, sem glifos ↓/↑ invisíveis e coluna Instrumento nowrap >= 118px', () => {
    const session = buildReferenceSessionWithDiagonals();
    const steps = projectSteps(session);
    const html = buildIllustratedReportHtml(session, steps, {
      includeFloorPlan: true,
      includePhoto: false,
    });

    // 1. SVG lateral Y×Z: viewBox >= 480 e nota esquemática cabe com folga >= 16px na borda direita
    const profileSvgMatch = html.match(
      /<svg[^>]*data-schematic-z-profile="1"[^>]*viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"[^>]*>([\s\S]*?)<\/svg>/
    );
    assert.ok(profileSvgMatch, 'SVG lateral esquemático deve estar presente');
    const viewBoxW = Number(profileSvgMatch[1]);
    const svgInner = profileSvgMatch[3];
    const noteTagMatch = svgInner.match(
      /<text x="(\d+(?:\.\d+)?)"[^>]*font-size="(\d+(?:\.\d+)?)"[^>]*>(Representação esquemática sem escala vertical de vão \(H efetivo não informado\))<\/text>/
    );
    assert.ok(noteTagMatch, 'Frase "(H efetivo não informado)" deve estar íntegra no SVG');
    const noteX = Number(noteTagMatch[1]);
    const fontSize = Number(noteTagMatch[2]);
    const noteText = noteTagMatch[3];
    const estimatedTextWidthPx = noteText.length * fontSize * 0.52;
    assert.ok(
      viewBoxW - (noteX + estimatedTextWidthPx) >= 16,
      `Margem direita do SVG (${(viewBoxW - (noteX + estimatedTextWidthPx)).toFixed(1)}px) deve ser >= 16px`
    );

    // 2. Sem setas ↓ / ↑ na legenda de quantização nem nas células da tabela (evita parênteses vazios na fonte PDF)
    assert.match(html, /arredondam para baixo \(piso inteiro\)/);
    assert.match(html, /obstáculos\/desvios para cima \(teto inteiro\)/);
    assert.match(html, /11,5 mm \(teto 12 mm\)/);
    assert.doesNotMatch(html, /\(\s*\)/);
    assert.doesNotMatch(html, /12 mm\s+\)/);
    assert.doesNotMatch(html, /[↓↑⌈⌊]/);

    // 3. Coluna Instrumento no Anexo Metrológico com largura dedicada e white-space: nowrap
    assert.match(html, /class="metrological-annex-table"/);
    assert.match(
      html,
      /\.metrological-annex-table th:nth-child\(6\),\s*\.metrological-annex-table td:nth-child\(6\)\s*\{[^}]*min-width:\s*118px;\s*white-space:\s*nowrap/
    );
    assert.match(html, /<td>D9 Pro \(laser\)<\/td>/);
  });
});

describe('NT-ASB-ENG-2026-12-03 — Consistência Transversal do Pacote Aprovado (#1–#6)', () => {
  const SAMPLE_TINY_PNG =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  function buildApprovedPackageSession() {
    let preSession = buildReferenceSessionWithDiagonals();
    preSession = {
      ...preSession,
      settings: {
        ...(preSession.settings || {}),
        edgeBandMm: 0.4,
        materialThicknessMm: 18,
      },
    };
    const steps = projectSteps(preSession);
    const preDiag = buildTechnicalDiagnostics(preSession, steps);
    preSession = attachAiDiagnosticsToSession(preSession, preDiag, {
      executiveSummary:
        'Painel TV Suíte com envelope conservador de 2420 × 2617 mm e desaprumo de 26 mm tratado por tarugo regulável.',
      fieldActionItems: ['Confirmar função dos pontos elétricos antes da usinagem final'],
      fabricationGuidance: 'Adotar cota conservadora 2420 × 2617 mm e fita de borda 0,4 mm.',
      limitationsNote: 'Diagonais opcionais retidas apenas para consulta.',
      model: 'grok-4.7',
    });
    const approval = approveSessionForFabrication(preSession, {
      responsible: 'Eng. Daniel',
      justification:
        'Levantamento executivo conferido; desaprumo e rodapé absorvidos no detalhamento.',
    });
    assert.equal(approval.ok, true);
    return { preSession, approvedSession: approval.session, steps };
  }

  it('#1 — Propagação integral da aprovação técnica em cad-bim.json, relatorio.txt, conferencia e PDF (preservando 2420 × 2617 mm e invalidação ao editar)', () => {
    const { approvedSession, steps } = buildApprovedPackageSession();
    const cadJson = exportCadBimJson(approvedSession, steps);
    const humanTxt = exportHumanReport(approvedSession, steps);
    const packTxt = buildSurveyPackText(approvedSession, steps);
    const html = buildIllustratedReportHtml(approvedSession, steps, {
      includeFloorPlan: true,
      includePhoto: true,
      includeCutList: true,
      includeInstallSheets: true,
      signature: {
        dataUrl: SAMPLE_TINY_PNG,
        signerName: 'Cliente Obra 2304',
      },
    });

    // Envelope conservador permanece intacto (2420 × 2617 mm)
    assert.equal(
      cadJson.geometric_intelligence.envelopes.conservativeDesign.suggestedWidthMm,
      2420
    );
    assert.equal(
      cadJson.geometric_intelligence.envelopes.conservativeDesign.suggestedHeightMm,
      2617
    );

    // Flags sincronizadas em cad-bim.json
    assert.equal(cadJson.technically_verified, true);
    assert.equal(cadJson.fabrication_ready, true);
    assert.equal(cadJson.validation.process.technicallyVerified, true);
    assert.equal(cadJson.validation.process.fabricationReady, true);
    assert.equal(cadJson.validation.process.document, 'frozen');
    assert.equal(cadJson.validation.publication.verified, true);
    assert.equal(cadJson.validation.publication.fabricationReady, true);
    assert.deepEqual(cadJson.validation.publication.labels, [
      'revisão técnica aprovada',
      'aprovada para fabricação',
    ]);
    assert.equal(cadJson.geometric_intelligence.completeness.technicalReviewPendenciesCount, 0);

    // relatorio.txt e conferencia-do-levantamento.txt sem "documento rascunho" nem "Isto não libera fabricação"
    for (const txt of [humanTxt, packTxt]) {
      assert.match(txt, /documento congelado \(revisão técnica aprovada\)/);
      assert.doesNotMatch(txt, /documento rascunho/);
      assert.doesNotMatch(txt, /Isto não libera fabricação/);
    }
    assert.match(humanTxt, /Publicação: revisão técnica aprovada · aprovada para fabricação/);
    assert.match(humanTxt, /liberação formal para fabricação emitida nesta revisão/);

    // PDF Confirmação do cliente sincronizado
    assert.match(
      html,
      /Revisão técnica interna \(concluída\) e liberação para fabricação \(APROVADA PARA FABRICAÇÃO\)/
    );
    assert.doesNotMatch(html, /Revisão técnica interna \(pendente\)/);

    // Invalidação automática ao alterar qualquer leitura
    const p = activeSurveyProject(approvedSession);
    const edited = recordTripleMeasure(
      approvedSession,
      projectMeasureId(p, 'width_1'),
      2428,
      2428,
      2428
    ).session;
    const editedJson = exportCadBimJson(edited, steps);
    assert.equal(editedJson.technically_verified, false);
    assert.equal(editedJson.validation.process.technicallyVerified, false);
    assert.equal(editedJson.validation.process.document, 'draft');
    assert.equal(editedJson.geometric_intelligence.completeness.technicalReviewPendenciesCount, 1);
    assert.equal(editedJson.technical_diagnostics.ai_synthesis, null);
  });

  it('#2 — Preservação de sub-milímetro (0,4 mm) na lista de corte textual e no PDF', () => {
    const { approvedSession, steps } = buildApprovedPackageSession();
    const cutTxt = exportCutListText(approvedSession);
    const humanTxt = exportHumanReport(approvedSession, steps);

    assert.match(humanTxt, /fita de borda: 0,4 mm/i);
    assert.match(cutTxt, /Fita de borda \(ref\.\): 0,4 mm/);
    assert.doesNotMatch(cutTxt, /Fita de borda \(ref\.\): 0 mm/);
    assert.match(cutTxt, /Espessura de chapa: 18 mm/);
  });

  it('#3 — Interferências estruturadas presentes e etiqueta [opcional] uniforme em conferencia-do-levantamento.txt', () => {
    const { approvedSession, steps } = buildApprovedPackageSession();
    const cadJson = exportCadBimJson(approvedSession, steps);
    const packTxt = buildSurveyPackText(approvedSession, steps);

    const jsonInterferences =
      cadJson.geometric_intelligence.electricalAndObstacles.interferences || [];
    assert.equal(jsonInterferences.length, 3);
    assert.doesNotMatch(packTxt, /\(nenhuma interferência registrada\)/);
    for (const inter of jsonInterferences) {
      assert.ok(
        packTxt.includes(inter.descriptionPtBr),
        `Esperava interferência "${inter.descriptionPtBr}" em conferencia-do-levantamento.txt`
      );
    }

    const tradeBlock = packTxt
      .split('— Conferência de ofício —')[1]
      ?.split('— Interferências —')[0];
    assert.ok(tradeBlock);
    assert.match(tradeBlock, /- \[opcional\]/);
    assert.doesNotMatch(tradeBlock, /\[Opcional\]/);
  });

  it('#4 — Síntese executiva assistida (ai_synthesis) preservada após aprovação formal e recuperada de hash legado v2.1.18', () => {
    const { preSession, approvedSession, steps } = buildApprovedPackageSession();
    const cadJson = exportCadBimJson(approvedSession, steps);
    const html = buildIllustratedReportHtml(approvedSession, steps, {
      includeFloorPlan: true,
      includePhoto: false,
    });

    assert.ok(cadJson.technical_diagnostics.ai_synthesis);
    assert.equal(
      cadJson.technical_diagnostics.ai_synthesis.inputHash,
      cadJson.technical_diagnostics.input_hash
    );
    assert.match(
      cadJson.technical_diagnostics.ai_synthesis.executiveSummary,
      /envelope conservador de 2420 × 2617 mm/
    );
    assert.match(html, /<h3>Síntese executiva assistida<\/h3>/);
    assert.match(html, /Adotar cota conservadora 2420 × 2617 mm e fita de borda 0,4 mm\./);

    // Simula sessão salva em v2.1.18 cujo inputHash de aiDiagnostics foi gerado com o payload pré-aprovação legado
    const preGeo = buildGeometricIntelligenceReport(preSession, steps);
    const preResolved = resolveAllCanonicalMeasurements(preSession, steps);
    const preDiagCurrent = buildTechnicalDiagnostics(preSession, steps);
    const legacyPreHash = deterministicHashHex(
      JSON.stringify({
        ruleVersion: TECHNICAL_DIAGNOSTICS_RULE_VERSION,
        interpVersion: CANONICAL_MEASUREMENT_RULE_VERSION,
        surveyRevision: preSession.surveyRevision ?? 1,
        surveyType: preSession.surveyType || null,
        projectId: activeSurveyProject(preSession)?.id || 'whole',
        completeness: preGeo.completeness,
        readinessStatus: preGeo.readiness.status,
        envelopes: preGeo.envelopes,
        measures: preResolved.map((m) => [
          m.measurementId,
          m.observations,
          m.representative,
          m.statuses,
          m.conformityReference.nominalMm,
        ]),
        findings: preDiagCurrent.findings.map((f) => ({
          id: f.finding_id,
          sev: f.severity,
          desc: f.description,
          action: f.recommended_action,
          src: f.source_measurements,
        })),
      })
    );
    const approvedWithLegacyCache = {
      ...approvedSession,
      aiDiagnostics: {
        ...approvedSession.aiDiagnostics,
        inputHash: legacyPreHash,
      },
    };
    const recoveredJson = exportCadBimJson(approvedWithLegacyCache, steps);
    assert.ok(
      recoveredJson.technical_diagnostics.ai_synthesis,
      'Deve recuperar ai_synthesis de sessão aprovada cujo hash veio do formato pré-aprovação v2.1.18'
    );
    assert.equal(
      recoveredJson.technical_diagnostics.ai_synthesis.inputHash,
      recoveredJson.technical_diagnostics.input_hash
    );
  });

  it('#5 — Sufixo OPTIONAL_RETAINED em cad-bim.txt para diagonais opcionais e dispensa coerente de planta.dxf em escopo sobreposto', () => {
    const { approvedSession, steps } = buildApprovedPackageSession();
    const cadTxt = exportCadBimText(approvedSession, steps);

    assert.match(cadTxt, /diagonal_a[^\n]*OPTIONAL_RETAINED/);
    assert.match(cadTxt, /diagonal_b[^\n]*OPTIONAL_RETAINED/);
    assert.doesNotMatch(cadTxt, /diagonal_a[^\n]*RECOLLECT/);
    assert.doesNotMatch(cadTxt, /diagonal_b[^\n]*RECOLLECT/);

    // Em escopo sobreposto sem profundidade de cavidade, a planta horizontal 2D é dispensada
    assert.equal(isHorizontalFloorPlanDispensed(approvedSession), true);

    // Quando exportDxfR12 é invocado diretamente em escopos aplicáveis, declara codepage explícito
    const dxf = exportDxfR12(approvedSession, steps);
    assert.match(dxf, /\$DWGCODEPAGE\n3\nANSI_1252/);
  });

  it('#6 — Tipografia PDF "(Delta) corresponde", "<span class=\\"nowrap\\">(coord.)</span>" e descrição honesta de fotos sem amarração vs vinculadas', () => {
    const { approvedSession, steps } = buildApprovedPackageSession();
    // Garante que apenas foto ampla sem stepId está presente (como na sessão real)
    const unboundSession = {
      ...approvedSession,
      clarifiedPhotos: [],
      widePhotos: [
        {
          id: 'ph_wide_1',
          dataUrl: SAMPLE_TINY_PNG,
          fileName: 'vista_geral.png',
          addedAt: '2026-11-30T08:50:00.000Z',
        },
      ],
    };
    const htmlUnbound = buildIllustratedReportHtml(unboundSession, steps, {
      includeFloorPlan: true,
      includePhoto: true,
    });

    assert.match(
      htmlUnbound,
      /O desvio \(Delta\) corresponde à medida coletada menos a cota de projeto/
    );
    assert.doesNotMatch(htmlUnbound, /O desvio \(\s*\)/);
    assert.doesNotMatch(htmlUnbound, /[\u0394\u2206]/);
    assert.doesNotMatch(htmlUnbound, /Δ\s*é a medida coletada/);
    assert.match(htmlUnbound, /510 mm <span class="nowrap">\(coord\.\)<\/span>/);
    assert.doesNotMatch(htmlUnbound, /\(coord\)\./);
    assert.match(
      htmlUnbound,
      /Evidências visuais deduplicadas de vista geral do escopo \(sem vínculo individual por etapa\)/
    );
    assert.doesNotMatch(htmlUnbound, /Evidências visuais deduplicadas e vinculadas às etapas/);

    // Quando a foto está vinculada a uma etapa específica, declara vínculo às etapas
    const p = activeSurveyProject(approvedSession);
    const boundSession = {
      ...unboundSession,
      widePhotos: [
        {
          ...unboundSession.widePhotos[0],
          stepId: projectMeasureId(p, 'width_1'),
        },
      ],
    };
    const htmlBound = buildIllustratedReportHtml(boundSession, steps, {
      includeFloorPlan: true,
      includePhoto: true,
    });
    assert.match(htmlBound, /Evidências visuais deduplicadas e vinculadas às etapas/);
  });
});
