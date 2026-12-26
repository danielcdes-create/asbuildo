// @ts-check
// @ts-nocheck
/** @typedef {import('./measurementEvaluation.js').GeometricRole} GeometricRole */
/** @typedef {import('./measurementEvaluation.js').RuleStatus} RuleStatus */
/** @typedef {import('./measurementEvaluation.js').CollectionState} CollectionState */
/** @typedef {import('./measurementEvaluation.js').DocumentState} DocumentState */
/** @typedef {import('./measurementEvaluation.js').VerificationState} VerificationState */
/** @typedef {import('./measurementEvaluation.js').TechnicalReviewState} TechnicalReviewState */
import { roundMm } from './consensus.js';
import { DEFAULT_MATERIAL_THICKNESS_MM } from './settings.js';
import { isPlumbDeviationMeasureId } from './plumb.js';
import { OPENING_DIAGONAL_SPREAD_MM, listOpeningSquareProofs } from './openingSquare.js';
import {
  computeFabricationContentSignature,
  measureBelongsToActiveExportScope,
} from './documentState.js';
import { parseCountableStep, normalizeSurveyScope } from './profiles.js';
import { activeSurveyProject, projectSteps } from './surveyProjects.js';
import { synthesizeProjectAxes, applyFieldControls } from './openingControl.js';
import { mergeMeasureRevisions } from './measureConflicts.js';
import { publishableMeasure, withPublicationMeasures } from './measureAvailability.js';
import {
  isAlwaysOptionalRefinementId,
  resolveApplicabilityClass,
} from './interventionChecklist.js';
import { isSurveyDebtStep } from './sessionMeasures.js';
import {
  VALIDATION_RULESET_VERSION,
  CANONICAL_MEASUREMENT_RULE_VERSION,
  LEGACY_REPEAT_CRITERION_MM,
  GEOMETRIC_ROLES,
  geometricRoleForMeasureId,
  finiteMm,
  conservativeReferenceMm,
  measureLayerView,
  evaluateRepeatRule,
  evaluatePlumbContext,
  ruleResult,
} from './measurementEvaluation.js';
import { resolveCanonicalMeasurement } from './canonicalMeasurement.js';
// @ts-check
/**
 * NT-ASB-VALIDACAO-001 — motor de validação e estados de publicação.
 * Avaliadores puros. Relatório/JSON/UI consomem o mesmo evaluateSession.
 * JSDoc de Session ainda não cobre todos os campos do motor; checkJs fica
 * neste arquivo até a typedef ser a fonte única (baseline NT-ASB).
 */

export const VALIDATION_RULESET_ID = 'NT-ASB-VALIDACAO-001';

/**
 * Diagnóstico D01–D10 contra o código vigente (causa classificada).
 * @type {Record<string, { id: string, causeClass: string, functions: string[], correction: string }>}
 */
export const DIAGNOSTIC_MAP = {
  D01: {
    id: 'D01',
    causeClass: 'relatório + configuração',
    functions: ['formatSurveyDocumentHeader', 'buildTradeCompleteness', 'evaluateProcessStates'],
    correction:
      'Estados independentes: coleta, documento, verificações, revisão técnica. surveyType final não implica verificado.',
  },
  D02: {
    id: 'D02',
    causeClass: 'cálculo + entrada',
    functions: ['evaluateRectangleDiagonalHypothesis', 'listOpeningSquareProofs'],
    correction:
      'Hipótese retangular nomeada; sem pontos/plano confirmados → insufficient_data. Irregular não é rejeição automática.',
  },
  D03: {
    id: 'D03',
    causeClass: 'cálculo',
    functions: ['acceptSpreadMeasure', 'evaluateRepeatRule'],
    correction:
      'Aceite grava exceção; regra permanece fail; amplitude e leituras intactas. 5 mm é critério legado identificado.',
  },
  D04: {
    id: 'D04',
    causeClass: 'entrada + cálculo',
    functions: ['evaluatePlumbContext', 'evaluatePlumbPublication'],
    correction:
      'Valor de prumo preservado; Δ/H e descontos dependentes ficam pendentes sem direção/altura-base.',
  },
  D05: {
    id: 'D05',
    causeClass: 'cálculo',
    functions: ['conservativeReferenceMm', 'geometricRoleForMeasureId'],
    correction:
      'Referência conservadora pelo papel geométrico: clearance → mínimos; obstacle_extent → máximos. Relatório: mínimo/máximo observados.',
  },
  D06: {
    id: 'D06',
    causeClass: 'armazenamento + relatório',
    functions: ['evaluateInterference', 'normalizeInterferences'],
    correction: 'Interferência confirmada sem geometria vira pendência; mm não saem do sketch.',
  },
  D07: {
    id: 'D07',
    causeClass: 'relatório + configuração',
    functions: ['reportedQuantities', 'exportHumanReport'],
    correction:
      'Quantidades do relatório vêm de entidades confirmadas/medidas, não de padrões do formulário.',
  },
  D08: {
    id: 'D08',
    causeClass: 'relatório',
    functions: ['existingSemanticSections', 'exportHumanReport'],
    correction: 'Módulo visual desligado não esconde nem declara ausentes dados já registrados.',
  },
  D09: {
    id: 'D09',
    causeClass: 'relatório + configuração',
    functions: ['projectDerivationStatus', 'createProjectSettings'],
    correction:
      'Chapa/folga são derivações de projeto. 118 mm não vira 18; folga 0 ≠ folga não definida. Conferência contextual, sem correção silenciosa.',
  },
  D10: {
    id: 'D10',
    causeClass: 'relatório + armazenamento',
    functions: ['measureLayerView', 'formatTripleStats'],
    correction:
      'Método de adoção explícito; média ≠ mediana não é erro. Leituras individuais no detalhe.',
  },
};

/**
 * Valor conservador efetivo (`safe_mm` / `safe`) alinhado ao papel geométrico:
 * - `clearance`: mínimo observado (`<= entry.safeMm`)
 * - `obstacle_extent`: máximo observado (`max_observed`)
 * - `geometric_deviation`: maior magnitude observada (`max_magnitude`)
 * - `position`: mantém `entry.safeMm` (ou `null` quando retido/ausente/conflito)
 * @param {any} entry
 * @param {string} [measureId]
 * @returns {number|null}
 */
export function effectiveSafeMm(entry, measureId) {
  if (
    !entry ||
    entry.notApplicable ||
    entry.measureLater ||
    entry.status === 'absent' ||
    entry.status === 'unmeasured' ||
    entry.status === 'later' ||
    (Array.isArray(entry.evidenceIssues) && entry.evidenceIssues.length > 0) ||
    entry.safeMm == null ||
    !Number.isFinite(Number(entry.safeMm))
  ) {
    return null;
  }
  if ((entry.needsRecollect || entry.status === 'recollect') && !entry.spreadAccepted) return null;
  const id = String(measureId || entry.id || '');
  const role =
    entry.geometricRole && GEOMETRIC_ROLES.includes(entry.geometricRole)
      ? entry.geometricRole
      : /(?:washer|stove)_\d+_(?:width|depth|height)$/.test(id) && entry.face === 'ext'
        ? 'obstacle_extent'
        : geometricRoleForMeasureId(id);
  if (role === 'qualitative') return null;
  const cons = conservativeReferenceMm(entry, role);
  if (cons.kind === 'max_observed' || cons.kind === 'max_magnitude') {
    return cons.valueMm != null && Number.isFinite(cons.valueMm)
      ? cons.valueMm
      : Number(entry.safeMm);
  }
  if (cons.kind === 'min_observed') {
    return cons.valueMm != null && Number.isFinite(cons.valueMm)
      ? Math.min(Number(entry.safeMm), cons.valueMm)
      : Number(entry.safeMm);
  }
  return Number(entry.safeMm);
}

/**
 * @param {{
 *   widthMm: number,
 *   heightMm: number,
 *   d1Mm: number,
 *   d2Mm: number,
 *   pointsConfirmed?: boolean,
 *   planeConfirmed?: boolean,
 * }} input
 */
function positiveStationList(values) {
  return (Array.isArray(values) ? values : []).filter(
    (n) => typeof n === 'number' && Number.isFinite(n) && n > 0
  );
}

function positiveFiniteInput(v) {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : NaN;
}

function rectangleDiagonalMessage(status) {
  if (status === 'fail') {
    return `As diagonais não coincidem com o modelo retangular de referência. Residual contra √(W²+H²) passa de ${OPENING_DIAGONAL_SPREAD_MM} mm. A verificação fica inconsistente; o tipo de visita não muda. Diagonal igual não prova esquadro.`;
  }
  if (status === 'insufficient_data') {
    return 'Confirme os pontos e o plano da medição antes de comparar as diagonais com o modelo retangular. Diagonal igual não prova esquadro.';
  }
  return 'Hipótese retangular dentro do critério de 15 mm. Diagonal igual não prova esquadro.';
}

export function evaluateRectangleDiagonalHypothesis(input) {
  const safeInput = input && typeof input === 'object' ? input : {};
  const widthStations = positiveStationList(safeInput.widthStationsMm);
  const heightStations = positiveStationList(safeInput.heightStationsMm);
  const widthMm = widthStations.length
    ? Math.min(...widthStations)
    : positiveFiniteInput(safeInput.widthMm);
  const heightMm = heightStations.length
    ? Math.min(...heightStations)
    : positiveFiniteInput(safeInput.heightMm);
  const maxWidthMm = widthStations.length ? Math.max(...widthStations) : widthMm;
  const maxHeightMm = heightStations.length ? Math.max(...heightStations) : heightMm;
  const meanWidthMm = widthStations.length
    ? widthStations.reduce((acc, v) => acc + v, 0) / widthStations.length
    : widthMm;
  const meanHeightMm = heightStations.length
    ? heightStations.reduce((acc, v) => acc + v, 0) / heightStations.length
    : heightMm;
  const d1Mm = positiveFiniteInput(safeInput.d1Mm);
  const d2Mm = positiveFiniteInput(safeInput.d2Mm);
  const hasDimensions =
    Number.isFinite(widthMm) &&
    Number.isFinite(heightMm) &&
    Number.isFinite(d1Mm) &&
    Number.isFinite(d2Mm);
  const hyp = hasDimensions ? Math.sqrt(widthMm * widthMm + heightMm * heightMm) : NaN;
  const meanHyp = hasDimensions
    ? Math.sqrt(meanWidthMm * meanWidthMm + meanHeightMm * meanHeightMm)
    : NaN;
  const meanDiag = hasDimensions ? (d1Mm + d2Mm) / 2 : NaN;
  const quadDiagSqObs = hasDimensions ? d1Mm * d1Mm + d2Mm * d2Mm : NaN;
  const quadSidesSqExpected = hasDimensions
    ? widthMm * widthMm + maxWidthMm * maxWidthMm + heightMm * heightMm + maxHeightMm * maxHeightMm
    : NaN;
  const worst = hasDimensions ? Math.max(Math.abs(d1Mm - hyp), Math.abs(d2Mm - hyp)) : NaN;
  const pointsConfirmed = safeInput.pointsConfirmed === true;
  const planeConfirmed = safeInput.planeConfirmed === true;
  const hasQuadStationBounds =
    (widthStations.length >= 2 && heightStations.length >= 2) ||
    safeInput.checkPlausibility === true;
  const sameDirectionMismatch =
    hasDimensions &&
    hasQuadStationBounds &&
    Math.abs(meanDiag - meanHyp) > 35 &&
    ((d1Mm - meanHyp > 35 && d2Mm - meanHyp > 35) ||
      (d1Mm - meanHyp < -35 && d2Mm - meanHyp < -35));
  const residualFails = Number.isFinite(worst) && worst > OPENING_DIAGONAL_SPREAD_MM;
  /** @type {RuleStatus} */
  const status =
    hasDimensions && pointsConfirmed && planeConfirmed
      ? residualFails
        ? 'fail'
        : 'pass'
      : sameDirectionMismatch
        ? 'geometric_mismatch'
        : 'insufficient_data';
  const approxDiffMm = hasDimensions ? Math.round(Math.abs(meanDiag - hyp)) : 0;
  const mismatchMessage = `As diagonais medidas são incompatíveis com os vértices totais L × H (diferença ~${approxDiffMm} mm); verifique se o laser apoiou sobre o rodapé ou se a referência frontal/traseira do instrumento estava invertida.`;
  const deltas = {
    d1MinusHypMm: roundMm(d1Mm - hyp),
    d2MinusHypMm: roundMm(d2Mm - hyp),
    diagonalSpreadMm: roundMm(Math.abs(d1Mm - d2Mm)),
    rectangleHypotenuseMm: hyp,
    expectedMeanHypotenuseMm: Number.isFinite(meanHyp) ? roundMm(meanHyp) : null,
    meanDiagonalMm: Number.isFinite(meanDiag) ? roundMm(meanDiag) : null,
    quadDiagSqObsMm2: Number.isFinite(quadDiagSqObs) ? Math.round(quadDiagSqObs) : null,
    quadSidesSqExpectedMm2: Number.isFinite(quadSidesSqExpected)
      ? Math.round(quadSidesSqExpected)
      : null,
    maxAbsResidualMm: roundMm(worst),
  };
  return {
    ...ruleResult({
      ruleId: 'rectangle_diagonal_hypothesis',
      inputIds: ['width', 'height', 'diagonal_a', 'diagonal_b'],
      assumptions: ['modelo_retangular_de_referencia', 'estacoes_medidas'],
      status,
      severity: status === 'fail' || status === 'geometric_mismatch' ? 'warn' : 'info',
      criterion: `residual contra √(W²+H²) acima de ${OPENING_DIAGONAL_SPREAD_MM} mm falha a verificação; divergência sistemática > 35 mm em ambas as diagonais acusa incompatibilidade de vértices`,
      criterionSource: 'NT-ASB-VALIDACAO-001 R07 / NT-ASB-ENG-2026-12-01 FIX-A2',
      message: status === 'geometric_mismatch' ? mismatchMessage : rectangleDiagonalMessage(status),
      nextAction:
        status === 'geometric_mismatch'
          ? 'conferir_vertices_apoio_rodape_ou_referencia_laser'
          : status === 'fail'
            ? 'rever_diagonais_e_estacoes'
            : status === 'insufficient_data'
              ? 'confirmar_pontos_e_plano'
              : null,
    }),
    applicabilityClass: 'optional',
    hypothesis: 'rectangle',
    squareProved: false,
    deltas,
  };
}

/**
 * Quadrilátero irregular geometricamente consistente não é rejeitado por não ser retângulo (T07).
 * @param {{ sidesMm: number[], diagonalsMm: number[] }} input
 */
export function evaluateQuadrilateralConsistency(input) {
  const sides = (Array.isArray(input?.sidesMm) ? input.sidesMm : []).filter(
    (n) => typeof n === 'number' && Number.isFinite(n) && n > 0
  );
  const diagonals = (Array.isArray(input?.diagonalsMm) ? input.diagonalsMm : []).filter(
    (n) => typeof n === 'number' && Number.isFinite(n) && n > 0
  );
  if (sides.length !== 4 || diagonals.length !== 2) {
    return ruleResult({
      ruleId: 'quadrilateral_consistency',
      inputIds: ['sides', 'diagonals'],
      assumptions: [],
      status: 'insufficient_data',
      severity: 'info',
      criterion: 'quatro lados e duas diagonais',
      criterionSource: 'NT-ASB-VALIDACAO-001 R07',
      message: 'Contorno irregular exige quatro vértices e lados correspondentes.',
      nextAction: 'identificar_vertices',
    });
  }
  const [a, b, c, d] = sides;
  const [p, q] = diagonals;
  // Desigualdade triangular em cada triângulo formado por uma diagonal.
  const trianglesOk =
    a + b > p &&
    a + p > b &&
    b + p > a &&
    c + d > p &&
    c + p > d &&
    d + p > c &&
    a + d > q &&
    a + q > d &&
    d + q > a &&
    b + c > q &&
    b + q > c &&
    c + q > b;
  const isRectangleHyp = Math.abs(a - c) < 1e-6 && Math.abs(b - d) < 1e-6 && Math.abs(p - q) < 1e-6;
  return {
    ...ruleResult({
      ruleId: 'quadrilateral_consistency',
      inputIds: ['sides', 'diagonals'],
      assumptions: ['quadrilatero_simples'],
      status: trianglesOk ? 'pass' : 'fail',
      severity: trianglesOk ? 'info' : 'warn',
      criterion: 'relações de distância; não exige retângulo',
      criterionSource: 'NT-ASB-VALIDACAO-001 R07',
      message: trianglesOk
        ? isRectangleHyp
          ? 'Contorno compatível com retângulo (hipótese, não prova de esquadro).'
          : 'Quadrilátero irregular geometricamente consistente — não rejeitado por não ser retângulo.'
        : 'Relações de distância incompatíveis entre lados e diagonais.',
      nextAction: trianglesOk ? null : 'rever_lados_e_diagonais',
    }),
    isRectangleHypothesis: isRectangleHyp,
  };
}

/**
 * Interseção de intervalos no eixo (T09). Não usa mínimo das larguras como envelope alinhado.
 * @param {Array<[number, number]>} intervals
 * @returns {{ start: number, end: number, widthMm: number } | null}
 */
export function intersectAxisIntervals(intervals) {
  if (!Array.isArray(intervals) || !intervals.length) return null;
  let start = -Infinity;
  let end = Infinity;
  for (const pair of intervals) {
    if (!pair || pair.length < 2) return null;
    if (typeof pair[0] !== 'number' || typeof pair[1] !== 'number') return null;
    const a = Math.min(pair[0], pair[1]);
    const b = Math.max(pair[0], pair[1]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    start = Math.max(start, a);
    end = Math.min(end, b);
  }
  if (!(start <= end)) return null;
  return { start, end, widthMm: end - start };
}

/**
 * Larguras iguais não implicam envelope alinhado (T09).
 * @param {Array<[number, number]>} intervals
 */
export function evaluateAlignedEnvelope(intervals) {
  const widths = (intervals || []).map(([a, b]) => Math.abs(Number(b) - Number(a)));
  const minWidth = widths.length ? Math.min(...widths) : null;
  const intersection = intersectAxisIntervals(intervals);
  const alignedEnvelopeMm = intersection?.widthMm ?? null;
  const misaligned =
    alignedEnvelopeMm != null && minWidth != null && alignedEnvelopeMm < minWidth - 1e-9;
  return {
    minWidthMm: minWidth,
    intersection,
    alignedEnvelopeMm,
    ...ruleResult({
      ruleId: 'section_intersection',
      inputIds: ['sections'],
      assumptions: ['secoes_horizontais_no_mesmo_referencial'],
      status: intersection ? 'pass' : 'insufficient_data',
      severity: 'info',
      criterion: 'interseção dos intervalos, não mínimo das larguras',
      criterionSource: 'NT-ASB-VALIDACAO-001 R08',
      message: misaligned
        ? `Interseção ${alignedEnvelopeMm} mm; mínimo das larguras ${minWidth} mm não representa envelope alinhado.`
        : intersection
          ? `Interseção ${alignedEnvelopeMm} mm.`
          : 'Intervalos insuficientes para interseção.',
      nextAction: null,
    }),
  };
}

/**
 * Interferência confirmada sem dimensões = pendência, sem inventar mm (T10).
 * @param {{ id?: string, confirmed?: boolean, relevant?: boolean, evidence?: string|null, widthMm?: number|null, heightMm?: number|null, depthMm?: number|null, position?: string|null, inputIds?: string[], missingDimensionIds?: string[] }} entity
 */
export function evaluateInterference(entity) {
  const confirmed = entity?.confirmed === true;
  const relevant = entity?.relevant !== false;
  const hasGeometry =
    !entity?.missingDimensionIds?.length &&
    (finiteMm(entity?.widthMm) != null ||
      finiteMm(entity?.heightMm) != null ||
      finiteMm(entity?.depthMm) != null);
  /** @type {RuleStatus} */
  let status = 'not_applicable';
  if (confirmed && relevant && !hasGeometry) status = 'fail';
  else if (confirmed && hasGeometry) status = 'pass';
  else if (!confirmed) status = 'insufficient_data';
  return {
    ...ruleResult({
      ruleId: 'interference_geometry',
      inputIds: entity?.missingDimensionIds?.length
        ? entity.missingDimensionIds
        : entity?.inputIds?.length
          ? entity.inputIds
          : [entity?.id || 'interference'],
      assumptions: ['existencia_confirmada_pelo_usuario'],
      status: status === 'fail' ? 'insufficient_data' : status,
      severity: confirmed && relevant && !hasGeometry ? 'warn' : 'info',
      criterion: 'posição e dimensões suficientes para a finalidade',
      criterionSource: 'NT-ASB-VALIDACAO-001 R09',
      message:
        confirmed && relevant && !hasGeometry
          ? 'Interferência confirmada e relevante sem geometria suficiente — pendência; dimensões não inventadas pela imagem.'
          : confirmed
            ? 'Interferência com geometria registrada.'
            : 'Interferência não confirmada.',
      nextAction: confirmed && relevant && !hasGeometry ? 'medir_interferencia' : null,
    }),
    inventedFromSketch: false,
    pendingFit: confirmed && relevant && !hasGeometry,
  };
}

/**
 * @param {object} session
 * @returns {Array<{ id: string, confirmed: boolean, relevant: boolean, evidence: string|null, widthMm: number|null, heightMm: number|null, depthMm: number|null, position: string|null, source: string, points?: object[], segmentCount?: number }>}
 */
export function listInterferencesFromSession(session) {
  const stored = Array.isArray(session?.interferences) ? session.interferences : [];
  const out = stored.map((raw, i) => ({
    id: typeof raw?.id === 'string' ? raw.id : `intf_${i + 1}`,
    confirmed: raw?.confirmed === true,
    relevant: raw?.relevant !== false,
    evidence: typeof raw?.evidence === 'string' ? raw.evidence : null,
    widthMm: finiteMm(raw?.widthMm),
    heightMm: finiteMm(raw?.heightMm),
    depthMm: finiteMm(raw?.depthMm),
    position: typeof raw?.position === 'string' ? raw.position : null,
    source: typeof raw?.source === 'string' ? raw.source : 'user',
  }));
  const activeProjForInterf = session ? activeSurveyProject(session) : null;
  const isFocusedInterf = Boolean(activeProjForInterf && activeProjForInterf.kind !== 'room');
  const activeTargetPref = isFocusedInterf ? `target_${activeProjForInterf.id}::` : null;
  const activeLegacyPref = isFocusedInterf ? `target_${activeProjForInterf.id}_` : null;
  for (const [id, m] of Object.entries(session?.measures || {})) {
    if (isFocusedInterf) {
      if (!id.startsWith(activeTargetPref) && !id.startsWith(activeLegacyPref)) continue;
    } else if (id.startsWith('target_')) {
      continue;
    }
    if (!/pipe|obstacle|shaft/.test(id)) continue;
    if (!m || m.notApplicable || m.status === 'absent' || m.status === 'later') continue;
    const hasAnyInterferenceSignal =
      m.status === 'ok' ||
      m.status === 'unmeasured' ||
      m.status === 'recollect' ||
      m.asBuiltMm != null ||
      m.reading1 != null ||
      m.reading2 != null ||
      m.reading3 != null ||
      Boolean(typeof m.notes === 'string' && m.notes.trim()) ||
      Boolean(typeof m.evidenceRef === 'string' && m.evidenceRef.trim());
    if (!hasAnyInterferenceSignal) continue;
    const field = id.match(/_(x|y|z|left|bottom|width|height|depth|projection)$/)?.[1];
    const entityId = field ? id.slice(0, -(field.length + 1)) : id;
    let entity = out.find((e) => e.id === entityId);
    if (!entity) {
      entity = {
        id: entityId,
        confirmed: false,
        relevant: true,
        evidence: m.evidenceRef || m.notes || null,
        widthMm: null,
        heightMm: null,
        depthMm: null,
        position: m.notes || null,
        source: 'measure',
        inputIds: [],
        missingDimensionIds: [],
      };
      out.push(entity);
    }
    entity.confirmed ||= ['ok', 'unmeasured', 'recollect'].includes(m.status);
    const active = publishableMeasure(session, id);
    const dimField = field === 'projection' ? 'depth' : field;
    if (dimField && ['width', 'height', 'depth'].includes(dimField)) {
      entity.inputIds = [...(entity.inputIds || []), id];
      if (active) {
        entity[`${dimField}Mm`] =
          conservativeReferenceMm(active, 'obstacle_extent').valueMm ?? finiteMm(active.asBuiltMm);
      } else if (['unmeasured', 'recollect'].includes(m.status)) {
        entity.missingDimensionIds = [...(entity.missingDimensionIds || []), id];
      }
    }
  }
  for (const run of Array.isArray(session?.pipeRuns) ? session.pipeRuns : []) {
    if (!run?.points || run.points.length < 2) continue;
    if (isFocusedInterf) {
      if (run.projectId && run.projectId !== activeProjForInterf.id) continue;
    } else if (run.projectId) {
      continue;
    }
    out.push({
      id: run.id,
      confirmed: true,
      relevant: true,
      evidence: null,
      widthMm: finiteMm(run.occupiedWidthMm),
      heightMm: null,
      depthMm: finiteMm(run.occupiedDepthMm),
      position: `trajetória com ${run.points.length} pontos`,
      source: 'pipe_run',
      points: run.points,
      segmentCount: run.segmentCount,
    });
  }
  return out;
}

const QTY_KINDS = [
  'wall',
  'width',
  'door',
  'window',
  'pillar',
  'ceiling_drop',
  'floor_pair',
  'wall_plumb',
  'curtain',
  'counter',
  'fridge',
  'stove',
  'sink',
  'outlet',
  'switch',
  'baseboard',
  'custom',
];

/**
 * Quantidades reportáveis: entidades confirmadas/medidas, não default do formulário (T11).
 * @param {object} session
 */
export function reportedQuantities(session) {
  /** @type {Record<string, { suggested: number|null, formDefault: number, confirmed: number, measured: number }>} */
  const out = {};
  const scope = normalizeSurveyScope(session?.surveyScope);
  const q = scope.quantities || {};
  const activeProj = activeSurveyProject(session);
  /** @type {Record<string, Set<string>>} */
  const confirmedEntities = Object.fromEntries(QTY_KINDS.map((k) => [k, new Set()]));
  /** @type {Record<string, Set<string>>} */
  const measuredEntities = Object.fromEntries(QTY_KINDS.map((k) => [k, new Set()]));

  const addEntity = (kind, entityKey, isMeasured) => {
    if (!confirmedEntities[kind]) return;
    confirmedEntities[kind].add(entityKey);
    if (isMeasured) measuredEntities[kind].add(entityKey);
  };

  for (const [id, m] of Object.entries(session?.measures || {})) {
    if (!measureBelongsToActiveExportScope(session, id, activeProj)) continue;
    if (!m || m.notApplicable || m.status === 'absent') continue;
    const isCollected =
      !m.needsRecollect &&
      m.status !== 'recollect' &&
      m.status !== 'unmeasured' &&
      m.status !== 'later' &&
      !m.measureLater &&
      (m.status === 'ok' ||
        m.asBuiltMm != null ||
        (typeof m.pointFunction === 'string' &&
          m.pointFunction.trim() &&
          m.pointFunction !== 'unidentified'));
    if (!isCollected) continue;

    const parsed = parseCountableStep(id);
    if (parsed && confirmedEntities[parsed.kind]) {
      addEntity(parsed.kind, `room:${parsed.kind}:${parsed.instance}`, true);
      continue;
    }

    const proMatch =
      /^pro_(wall|door|window|curtain|outlet|switch|sink|counter|baseboard)_(\d+)_/.exec(id);
    if (proMatch && confirmedEntities[proMatch[1]]) {
      addEntity(proMatch[1], `pro:${proMatch[1]}:${proMatch[2]}`, true);
      continue;
    }
    const proPlumbMatch = /^pro_wall_(\d+)_plumb_/.exec(id);
    if (proPlumbMatch) {
      addEntity('wall_plumb', `pro:wall_plumb:${proPlumbMatch[1]}`, true);
      continue;
    }

    if (activeProj.kind !== 'room') {
      const projId = activeProj.id;
      const suffix = id.slice(`target_${projId}`.length);
      const field = suffix.startsWith('::') ? suffix.slice(2) : suffix.slice(1);
      const projKind = activeProj.kind;
      const wMatch = /^width_([123])$/.exec(field);
      if (wMatch) {
        addEntity('width', `target:${projId}:width_${wMatch[1]}`, true);
        if (projKind === 'wall') addEntity('wall', `target:${projId}:wall`, true);
      } else if (/^height_[123]$/.test(field)) {
        if (projKind === 'wall') addEntity('wall', `target:${projId}:wall`, true);
      } else if (field === 'plumb') {
        addEntity('wall_plumb', `target:${projId}:plumb`, true);
      } else if (/^baseboard_(?:height|depth)$/.test(field)) {
        addEntity('baseboard', `target:${projId}:baseboard`, true);
      } else {
        const elecMatch =
          /^electrical(?:_(\d+))?_(?:position|height|function|plate|plate_height)$/.exec(field);
        if (elecMatch) {
          const idx = Number(elecMatch[1] || 1);
          const fnKey = idx === 1 ? 'electrical_function' : `electrical_${idx}_function`;
          const fnEntry =
            session?.measures?.[`target_${projId}::${fnKey}`] ??
            session?.measures?.[`target_${projId}_${fnKey}`];
          const fnStr = String(fnEntry?.pointFunction || '').toLowerCase();
          const elecKind = /interruptor/.test(fnStr) ? 'switch' : 'outlet';
          addEntity(elecKind, `target:${projId}:elec_${idx}`, true);
        } else if (/^opening_(\d+)_/.test(field)) {
          const opIdx = /^opening_(\d+)_/.exec(field)[1];
          addEntity('window', `target:${projId}:opening_${opIdx}`, true);
        } else if (
          (projKind === 'curtain' || projKind === 'blind') &&
          /^(?:recess|lining|rail|retraction)_/.test(field)
        ) {
          addEntity('curtain', `target:${projId}:curtain`, true);
        }
      }
      if (projKind === 'sink' && /^(?:width|height|depth|stone|pipe|support)_/.test(field)) {
        addEntity('sink', `target:${projId}:sink`, true);
      }
      continue;
    }

    if (/fridge/.test(id)) addEntity('fridge', `misc:${id}`, true);
    else if (/stove/.test(id)) addEntity('stove', `misc:${id}`, true);
    else if (/(?:sink|bowl)/.test(id)) addEntity('sink', `misc:${id}`, true);
  }

  for (const kind of QTY_KINDS) {
    const moduleEnabled =
      kind === 'fridge'
        ? Boolean(scope.modules?.fridge)
        : kind === 'stove'
          ? Boolean(scope.modules?.stove)
          : kind === 'sink'
            ? Boolean(scope.modules?.sink_tank)
            : kind === 'counter'
              ? Boolean(scope.modules?.counter)
              : kind === 'curtain'
                ? Boolean(scope.modules?.curtains || scope.modules?.curtain)
                : kind === 'baseboard'
                  ? Boolean(scope.modules?.baseboard)
                  : kind === 'wall_plumb'
                    ? Boolean(scope.modules?.wall_plumb)
                    : kind === 'floor_pair'
                      ? Boolean(scope.modules?.floor_levelness)
                      : true;
    out[kind] = {
      suggested: null,
      formDefault: moduleEnabled ? (q[kind] ?? 1) : 0,
      confirmed: confirmedEntities[kind].size,
      measured: measuredEntities[kind].size,
    };
  }
  return out;
}

/**
 * Chapa/folga: derivação de projeto, sem reescrita silenciosa (T15).
 * @param {object} session
 */
export function projectDerivationStatus(session) {
  const settings =
    session?.settings && typeof session.settings === 'object' ? session.settings : {};
  const thickness = finiteMm(settings.materialThicknessMm);
  const clearanceDefined =
    typeof settings.clearanceSpecified === 'boolean'
      ? settings.clearanceSpecified && settings.clearanceMm != null
      : Object.prototype.hasOwnProperty.call(settings, 'clearanceMm')
        ? settings.clearanceMm != null
        : false;
  const clearanceMm = clearanceDefined ? finiteMm(settings.clearanceMm) : null;
  const unusualThickness =
    thickness != null &&
    thickness !== DEFAULT_MATERIAL_THICKNESS_MM &&
    ![15, 18, 25, 30].includes(thickness);
  return {
    materialThicknessMm: thickness,
    thicknessRewrittenToDefault: false,
    thicknessNeedsReview: Boolean(unusualThickness || (thickness != null && thickness >= 40)),
    clearanceDefined,
    clearanceMm,
    gapUndefinedVsZero: !clearanceDefined,
    layer: 'project_derivation',
  };
}

/**
 * Altura publicada não desconta espessura de piso já medida do acabamento (T14).
 * @param {number|null|undefined} heightMm
 * @param {object} session
 */
export function publishedFinishedHeightMm(heightMm, session) {
  const h = finiteMm(heightMm);
  if (h == null) return null;
  void session?.finishedFloorThicknessMm;
  return h;
}

function isOptionalNonBlockingRule(r) {
  if (!r) return false;
  if (r.applicabilityClass === 'optional' || r.applicabilityClass === 'recommended') return true;
  if (
    r.ruleId === 'plumb_context' ||
    r.ruleId === 'rectangle_diagonal_hypothesis' ||
    r.ruleId === 'opening_square' ||
    r.ruleId === 'station_coord_sanity'
  ) {
    return true;
  }
  return false;
}

/**
 * Estados independentes (R11 / T01 / T18 / NT-ASB-ENG-2026-12-01 RN-02).
 * @param {object} session
 * @param {ReturnType<typeof collectRuleResults>} [rules]
 * @param {object} [rawSession]
 */
export function evaluateProcessStates(session, rules, rawSession = session) {
  const evaluated = rules || collectRuleResults(session);
  const mandatoryFails = evaluated.filter(
    (r) => r.status === 'fail' && !isOptionalNonBlockingRule(r)
  );
  const confirmedDiagonalFail = evaluated.some(
    (r) => r.ruleId === 'rectangle_diagonal_hypothesis' && r.status === 'fail'
  );
  const mandatoryInsuff = evaluated.filter(
    (r) => r.status === 'insufficient_data' && !isOptionalNonBlockingRule(r)
  );
  const hasOptionalAdvisories = evaluated.some(
    (r) => isOptionalNonBlockingRule(r) && r.status !== 'pass'
  );
  const collectionClosed = session?.collectionStatus === 'closed' || session?.stage === 'review';
  /** @type {CollectionState} */
  const collection = collectionClosed ? 'closed' : 'in_progress';
  const blocking = blockingPendencies(evaluated);
  const canApprove =
    evaluated.length > 0 &&
    blocking.length === 0 &&
    mandatoryFails.length === 0 &&
    mandatoryInsuff.length === 0;
  const fabContentSig = rawSession?.fabricationApproval?.contentSignature;
  const hasFabSigMismatch = Boolean(
    typeof fabContentSig === 'string' &&
    fabContentSig.length > 0 &&
    fabContentSig !== computeFabricationContentSignature(rawSession)
  );
  const hasActiveFabricationApproval = Boolean(
    canApprove &&
    session?.fabricationApproval &&
    typeof fabContentSig === 'string' &&
    fabContentSig.length > 0 &&
    !hasFabSigMismatch &&
    session.fabricationApproval.surveyRevision === (session?.surveyRevision || 1) &&
    session?.technicalReviewStatus === 'approved_for_declared_purpose'
  );
  const frozen =
    session?.documentStatus === 'frozen' ||
    Boolean(session?.frozenRevisionId) ||
    hasActiveFabricationApproval;
  const superseded = session?.documentStatus === 'superseded';
  /** @type {DocumentState} */
  const document = superseded ? 'superseded' : frozen ? 'frozen' : 'draft';
  /** @type {VerificationState} */
  let verification = 'not_run';
  if (evaluated.length) {
    if (mandatoryFails.length || confirmedDiagonalFail) verification = 'inconsistencies';
    else if (mandatoryInsuff.length) verification = 'incomplete';
    else if (hasOptionalAdvisories) verification = 'ok_with_advisories';
    else verification = 'ok';
  }
  const declaredPurpose =
    typeof session?.technicalReviewPurpose === 'string' ? session.technicalReviewPurpose : null;
  /** @type {TechnicalReviewState} */
  let technicalReview = 'not_done';
  if (
    session?.technicalReviewStatus === 'approved_for_declared_purpose' &&
    !blocking.length &&
    !hasFabSigMismatch
  )
    technicalReview = 'approved_for_declared_purpose';
  else if (
    session?.technicalReviewStatus === 'reviewed_with_restrictions' ||
    (session?.technicalReviewStatus === 'approved_for_declared_purpose' &&
      (blocking.length > 0 || hasFabSigMismatch))
  )
    technicalReview = 'reviewed_with_restrictions';
  const surveyType = session?.surveyType || '';
  return {
    collection,
    document,
    verification,
    technicalReview,
    surveyType,
    surveyTypeIsNotVerification: true,
    declaredPurpose,
    blockingPendencies: blocking,
    canApprove,
    technicallyVerified: Boolean(canApprove && technicalReview === 'approved_for_declared_purpose'),
    fabricationReady: false,
  };
}

/**
 * Mesma regra na API/domínio e na UI (T18).
 * @param {object} session
 */
export function canApproveTechnicalReview(session) {
  const evaluation = evaluateSession(session);
  return {
    ok: evaluation.process.canApprove === true,
    reason: evaluation.process.canApprove ? null : 'critical_pending',
    blocking: evaluation.process.blockingPendencies,
    process: evaluation.process,
  };
}

/**
 * @param {object} session
 * @param {{ purpose?: string, responsible?: string }} [opts]
 */
export function approveTechnicalReview(session, opts = {}) {
  const gate = canApproveTechnicalReview(session);
  if (!gate.ok) {
    return { ok: false, reason: gate.reason, session, blocking: gate.blocking };
  }
  const purpose =
    typeof opts.purpose === 'string' && opts.purpose.trim() ? opts.purpose.trim() : null;
  if (!purpose) {
    return { ok: false, reason: 'purpose_required', session, blocking: gate.blocking };
  }
  return {
    ok: true,
    session: {
      ...session,
      technicalReviewStatus: 'approved_for_declared_purpose',
      technicalReviewPurpose: purpose,
      technicalReviewResponsible: opts.responsible || session.surveyorName || null,
    },
  };
}

/**
 * @param {ReturnType<typeof ruleResult>[]} rules
 */
export function blockingPendencies(rules) {
  return (rules || []).filter((r) => {
    if (r.severity === 'info' || isOptionalNonBlockingRule(r)) return false;
    return (
      (r.status === 'fail' || r.status === 'insufficient_data') &&
      (r.severity === 'error' ||
        (r.ruleId === 'repeat_amplitude' && r.status === 'fail') ||
        (r.ruleId === 'interference_geometry' && r.nextAction === 'medir_interferencia') ||
        r.ruleId === 'critical_approval')
    );
  });
}

/**
 * Valida em tempo real e na revisão a coordenada auxiliar `station_mm` contra as
 * dimensões já medidas no mesmo alvo/parede e a ordem monotônica das estações (1 < 2 < 3).
 * @param {any} session
 * @param {string} stepId
 * @param {number|null|undefined} stationMm
 * @param {{ hasNote?: boolean, stepTitle?: string }} [opts]
 * @returns {{ ok: boolean, warning: string|null, assumption?: string, criterion?: string, nextAction?: string }}
 */
export function validateStationCoordinate(session, stepId, stationMm, opts = {}) {
  if (stationMm == null || !Number.isFinite(Number(stationMm))) {
    return { ok: true, warning: null };
  }
  const val = Number(stationMm);
  const fmtPt = (n) => String(n).replace('.', ',');
  if (val < 0) {
    return {
      ok: false,
      warning: `Coordenada da estação (${fmtPt(val)} mm) não pode ser negativa.`,
      assumption: 'coordenada_estacao_positiva',
      criterion: 'station_mm >= 0',
      nextAction: 'conferir_coordenada_estacao',
    };
  }
  const id = String(stepId || '');
  const measures =
    session?.measures && typeof session.measures === 'object' ? session.measures : {};
  const match = id.match(/^(.*?(?:^|::|_))(width|height)_([123])$/);
  const elecMatch = !match ? id.match(/^(.*?(?:^|::|_))electrical_(?:\d+_)?position$/) : null;
  if (!match && !elecMatch) return { ok: true, warning: null };

  const prefix = match ? match[1] : elecMatch ? elecMatch[1] : '';
  const collectSpan = (kind) => {
    /** @type {number[]} */
    const vals = [];
    for (const k of [
      `${prefix}${kind}_1`,
      `${prefix}${kind}_2`,
      `${prefix}${kind}_3`,
      `${prefix}${kind}`,
      ...(kind === 'height'
        ? [
            `${prefix}lining_height_1`,
            `${prefix}lining_height_2`,
            `${prefix}lining_height_3`,
            `${prefix}stone_underside_1`,
            `${prefix}stone_underside_2`,
            `${prefix}stone_underside_3`,
          ]
        : []),
    ]) {
      const m = measures[k];
      if (!m || m.notApplicable || m.status === 'absent') continue;
      const v = finiteMm(m.asBuiltMm);
      if (v != null && v > 0) vals.push(v);
    }
    return vals;
  };
  const widthVals = collectSpan('width');
  const heightVals = collectSpan('height');
  const lMin = widthVals.length ? Math.min(...widthVals) : null;
  const lMax = widthVals.length ? Math.max(...widthVals) : null;
  const hMin = heightVals.length ? Math.min(...heightVals) : null;
  const hMax = heightVals.length ? Math.max(...heightVals) : null;

  if (elecMatch) {
    if (hMax != null && val > hMax) {
      return {
        ok: false,
        warning: `Altura vertical do ponto elétrico (${fmtPt(val)} mm) excede a maior altura medida na parede (${fmtPt(hMax)} mm).`,
        assumption: 'estacao_vertical_ponto_eletrico',
        criterion: 'station_mm <= H_max',
        nextAction: 'conferir_coordenada_ponto_eletrico',
      };
    }
    return { ok: true, warning: null };
  }

  const family = match[2];
  const idx = Number(match[3]);
  const title = opts.stepTitle || id;
  const siblingStation = (n) => {
    if (n === idx) return val;
    const sib = measures[`${prefix}${family}_${n}`];
    if (!sib || sib.notApplicable || sib.status === 'absent') return null;
    return finiteMm(sib.stationMm);
  };
  const s1 = siblingStation(1);
  const s2 = siblingStation(2);
  const s3 = siblingStation(3);

  if (family === 'height') {
    if (lMax != null && (val > lMax || (lMin != null && val > lMin && !opts.hasNote))) {
      const bound = val > lMax ? lMax : lMin;
      return {
        ok: false,
        warning: `Coordenada horizontal da estação ${title} (${fmtPt(val)} mm) excede a largura medida (${fmtPt(bound)} mm).`,
        assumption: 'estacao_horizontal_altura',
        criterion: 'station_mm de height_* compatível com as larguras medidas',
        nextAction: 'conferir_coordenada_estacao_altura',
      };
    }
    if (idx === 2 && lMin != null && lMax != null && (val < 0.25 * lMin || val > 0.75 * lMax)) {
      return {
        ok: false,
        warning: `Coordenada horizontal da estação central de altura (${fmtPt(val)} mm) fora da faixa central esperada (${fmtPt(Math.round(0.25 * lMin))}–${fmtPt(Math.round(0.75 * lMax))} mm); verifique se a coordenada da borda esquerda foi digitada na estação central.`,
        assumption: 'estacao_central_altura',
        criterion: 'station_mm de height_2 dentro de [0,25·L_min, 0,75·L_max]',
        nextAction: 'conferir_coordenada_estacao_altura',
      };
    }
    if (
      (s1 != null && s2 != null && s1 >= s2) ||
      (s2 != null && s3 != null && s2 >= s3) ||
      (s1 != null && s3 != null && s1 >= s3)
    ) {
      return {
        ok: false,
        warning: `Ordem das estações horizontais de altura invertida ou duplicada (${[s1, s2, s3].map((v) => (v == null ? '—' : `${fmtPt(v)} mm`)).join(' / ')}); esperado esquerda < centro < direita.`,
        assumption: 'ordem_monotonica_estacoes_altura',
        criterion: 'station_mm(height_1) < station_mm(height_2) < station_mm(height_3)',
        nextAction: 'conferir_coordenada_estacao_altura',
      };
    }
  } else if (family === 'width') {
    if (hMin != null && ((hMax != null && val > hMax) || (val > hMin && !opts.hasNote))) {
      return {
        ok: false,
        warning: `Altura da estação ${title} (${fmtPt(val)} mm) excede a altura mínima medida (${fmtPt(hMin)} mm) sem nota explicativa.`,
        assumption: 'estacao_vertical_largura',
        criterion: 'station_mm de width_* compatível com as alturas medidas',
        nextAction: 'conferir_coordenada_estacao_largura',
      };
    }
    if (
      (s1 != null && s2 != null && s1 >= s2) ||
      (s2 != null && s3 != null && s2 >= s3) ||
      (s1 != null && s3 != null && s1 >= s3)
    ) {
      return {
        ok: false,
        warning: `Ordem das estações verticais de largura invertida ou duplicada (${[s1, s2, s3].map((v) => (v == null ? '—' : `${fmtPt(v)} mm`)).join(' / ')}); esperado baixo < meio < alto.`,
        assumption: 'ordem_monotonica_estacoes_largura',
        criterion: 'station_mm(width_1) < station_mm(width_2) < station_mm(width_3)',
        nextAction: 'conferir_coordenada_estacao_largura',
      };
    }
  }

  return { ok: true, warning: null };
}

/**
 * @param {object} session
 */
export function collectRuleResults(session) {
  /** @type {ReturnType<typeof ruleResult>[]} */
  const rules = [];
  const measures =
    session?.measures && typeof session.measures === 'object' ? session.measures : {};
  const steps = projectSteps(session) || [];
  const projectMeasureSteps = new Map(steps.map((step) => [step.id, step]));
  const activeProjForRules = session ? activeSurveyProject(session) : null;
  const isFocusedRules = Boolean(activeProjForRules && activeProjForRules.kind !== 'room');
  const rulesTargetPref = isFocusedRules ? `target_${activeProjForRules.id}::` : null;
  const rulesLegacyPref = isFocusedRules ? `target_${activeProjForRules.id}_` : null;
  for (const [id, entry] of Object.entries(measures)) {
    if (isFocusedRules) {
      if (!id.startsWith(rulesTargetPref) && !id.startsWith(rulesLegacyPref)) continue;
    } else if (id.startsWith('target_')) {
      continue;
    }
    const step = projectMeasureSteps.get(id);
    if (
      !entry ||
      entry.notApplicable ||
      entry.status === 'absent' ||
      entry.status === 'later' ||
      step?.dispensed
    )
      continue;
    const appClass = isAlwaysOptionalRefinementId(id)
      ? 'optional'
      : step
        ? resolveApplicabilityClass(step).classification
        : isSurveyDebtStep(session, id)
          ? 'mandatory'
          : 'optional';
    if (entry.evidenceIssues?.length) {
      rules.push(
        ruleResult({
          ruleId: 'observation_consistency',
          inputIds: [id],
          assumptions: [],
          status: 'fail',
          severity: 'error',
          criterion: 'estatísticas e adoção correspondem às leituras',
          criterionSource: 'NT-ASB-VALIDACAO-001 R01/R03',
          message: `Evidência inconsistente: ${entry.evidenceIssues.join('; ')}. Leituras preservadas para conferência.`,
          nextAction: 'conferir_observacoes_e_adocao',
        })
      );
    }
    const layers = measureLayerView(entry, id);
    const hasLinearObservation = layers.observedCount > 0 || layers.adoptedValueMm != null;
    if (
      hasLinearObservation &&
      layers.geometricRole !== 'qualitative' &&
      layers.sampleMode !== 'spatial'
    ) {
      const repeat = evaluateRepeatRule(
        { ...entry, id },
        {
          criterionMm: session?.toleranceMm ?? LEGACY_REPEAT_CRITERION_MM,
        }
      );
      repeat.inputIds = [id];
      repeat.applicabilityClass = appClass;
      rules.push(repeat);
    }
    if (hasLinearObservation && (isPlumbDeviationMeasureId(id) || /_plumb$/.test(id))) {
      rules.push(evaluatePlumbContext(entry, { session, measureId: id }));
    }
    if (
      (layers.adoptionMethod === 'unknown' || layers.adoptionMethod === 'summary_only') &&
      layers.adoptedValueMm != null &&
      layers.stats.meanMm != null &&
      layers.adoptedValueMm !== layers.stats.meanMm
    ) {
      rules.push({
        ...ruleResult({
          ruleId: 'adoption_provenance',
          inputIds: [id],
          assumptions: [],
          status: 'insufficient_data',
          severity: 'info',
          criterion: 'método de adoção explícito',
          criterionSource: 'NT-ASB-VALIDACAO-001 R03/R01',
          message:
            'Diferença entre valor adotado e média não é erro; falta procedência do método de adoção.',
          nextAction: 'registrar_metodo_de_adocao',
        }),
        applicabilityClass: appClass,
      });
    }
  }
  const project = activeSurveyProject(session);
  if (project && project.kind !== 'room') {
    const axes = synthesizeProjectAxes(session, project);
    const widthStationsMm = (axes.width?.stations || []).map((row) => row.asBuiltMm);
    const heightStationsMm = (axes.height?.stations || []).map((row) => row.asBuiltMm);
    const diagA = steps.find((s) => /diagonal_a$/.test(s.id));
    const diagB = steps.find((s) => /diagonal_b$/.test(s.id));
    const da = diagA ? measures[diagA.id] : null;
    const db = diagB ? measures[diagB.id] : null;
    const widthMm = widthStationsMm.length ? Math.min(...widthStationsMm) : null;
    const heightMm = heightStationsMm.length ? Math.min(...heightStationsMm) : null;
    const daActive = Boolean(
      da &&
      !da.notApplicable &&
      !['absent', 'later', 'unmeasured'].includes(da.status) &&
      !diagA?.dispensed
    );
    const dbActive = Boolean(
      db &&
      !db.notApplicable &&
      !['absent', 'later', 'unmeasured'].includes(db.status) &&
      !diagB?.dispensed
    );
    const daLayers = daActive ? measureLayerView(da, diagA?.id) : null;
    const dbLayers = dbActive ? measureLayerView(db, diagB?.id) : null;
    const d1 = daActive ? (finiteMm(da?.asBuiltMm) ?? daLayers?.stats.meanMm ?? null) : null;
    const d2 = dbActive ? (finiteMm(db?.asBuiltMm) ?? dbLayers?.stats.meanMm ?? null) : null;
    const hasAnyDiagonalObservation =
      d1 != null ||
      d2 != null ||
      (daLayers?.observedCount ?? 0) > 0 ||
      (dbLayers?.observedCount ?? 0) > 0;
    if (widthMm != null && heightMm != null && d1 != null && d2 != null) {
      rules.push(
        evaluateRectangleDiagonalHypothesis({
          widthMm,
          heightMm,
          widthStationsMm,
          heightStationsMm,
          d1Mm: d1,
          d2Mm: d2,
          pointsConfirmed: Boolean(da?.planeKind && db?.planeKind && da?.hostWallId),
          planeConfirmed: Boolean(da?.planeKind && db?.planeKind),
        })
      );
    } else if (hasAnyDiagonalObservation) {
      rules.push({
        ...ruleResult({
          ruleId: 'rectangle_diagonal_hypothesis',
          inputIds: [diagA?.id, diagB?.id].filter(Boolean),
          assumptions: ['modelo_retangular_de_referencia'],
          status: 'insufficient_data',
          severity: 'info',
          criterion: 'ambas as diagonais e dimensões laterais coletadas',
          criterionSource: 'NT-ASB-VALIDACAO-001 R07',
          message:
            'Apenas parte das diagonais ou dimensões laterais foi coletada; meça ambas as diagonais e larguras/alturas para comparar com o modelo retangular.',
          nextAction: 'coletar_diagonais_completas',
        }),
        applicabilityClass: 'optional',
      });
    }

    // FIX-A4: Sanity check não-bloqueante para station_mm de larguras e alturas
    if (widthStationsMm.length > 0 || heightStationsMm.length > 0) {
      for (const stStep of steps.filter((s) => /(?:^|::|_)(?:width|height)_[123]$/.test(s.id))) {
        const stEntry = measures[stStep.id];
        const stVal = finiteMm(stEntry?.stationMm);
        if (stVal == null) continue;
        const check = validateStationCoordinate(session, stStep.id, stVal, {
          hasNote: Boolean(typeof stEntry?.notes === 'string' && stEntry.notes.trim()),
          stepTitle: stStep.title || stStep.id,
        });
        if (!check.ok && check.warning) {
          rules.push({
            ...ruleResult({
              ruleId: 'station_coord_sanity',
              inputIds: [stStep.id],
              assumptions: [check.assumption || 'coordenada_estacao'],
              status: 'warn',
              severity: 'warn',
              criterion: check.criterion || 'station_mm compatível com as dimensões medidas',
              criterionSource: 'NT-ASB-ENG-2026-12-01 FIX-A4',
              message: check.warning,
              nextAction: check.nextAction || 'conferir_coordenada_estacao',
            }),
            applicabilityClass: 'optional',
          });
        }
      }
    }
  }
  for (const row of listOpeningSquareProofs(session)) {
    const confirmed = Boolean(row.pointsConfirmed && row.planeConfirmed);
    rules.push(
      ruleResult({
        ruleId: 'opening_square',
        inputIds: [row.d1Id, row.d2Id],
        assumptions: ['vao_retangular'],
        status: confirmed
          ? row.squareOk === false
            ? 'fail'
            : row.squareOk === true
              ? 'pass'
              : 'insufficient_data'
          : 'insufficient_data',
        severity: 'info',
        criterion: 'hipótese de vão; pontos/plano',
        criterionSource: 'NT-ASB-VALIDACAO-001 R07',
        message: confirmed
          ? `D1/D2 do vão ${row.title}`
          : `Diagonal de ${row.title} registrada; verificação geométrica incompleta (pontos/plano não confirmados).`,
        nextAction: confirmed ? null : 'confirmar_pontos_e_plano',
      })
    );
  }
  for (const ent of listInterferencesFromSession(session)) {
    rules.push(evaluateInterference(ent));
  }
  const datum = session?.datum;
  const hasDatum = Boolean(
    datum?.originNote?.trim() || datum?.originPhotoId || datum?.levelMarkMm != null
  );
  if (!hasDatum) {
    rules.push(
      ruleResult({
        ruleId: 'datum_recorded',
        inputIds: ['datum'],
        assumptions: [],
        status: 'insufficient_data',
        severity: 'warn',
        criterion: 'referência física reproduzível',
        criterionSource: 'NT-ASB-VALIDACAO-001 R06',
        message: 'Datum não registrado.',
        nextAction: 'registrar_origem',
      })
    );
  }
  return rules.map((r) => ({
    ...r,
    evaluatedRevision: session?.evaluationRevisionId || session?.frozenRevisionId || null,
  }));
}

/**
 * Seções semânticas: dados existentes continuam visíveis com módulo desligado (T12).
 * @param {object} session
 */
export function existingSemanticSections(session) {
  const project = activeSurveyProject(session);
  const measures = Object.entries(session?.measures || {}).filter(([id]) =>
    measureBelongsToActiveExportScope(session, id, project)
  );
  const prefix = `target_${project.id}`;
  const field = (id) =>
    project.kind === 'room' ? id : id.slice(prefix.length).replace(/^(?:::|_)/, '');
  const scope = normalizeSurveyScope(session?.surveyScope);
  const hasRecordedSignal = (m) =>
    Boolean(
      m &&
      !m.notApplicable &&
      !['absent', 'later'].includes(m.status) &&
      (m.asBuiltMm != null || m.reading1 != null || m.reading2 != null || m.reading3 != null)
    );
  const diagonals = measures.filter(
    ([id, m]) => /diagonal/.test(field(id)) && hasRecordedSignal(m)
  );
  const plumbs = measures.filter(
    ([id, m]) => (/plumb/.test(field(id)) || /delta_x$/.test(id)) && hasRecordedSignal(m)
  );
  return {
    diagonals: {
      moduleOn: Boolean(scope.modules?.wall || scope.modules?.core),
      existing: diagonals.map(([id, m]) => ({
        id,
        situation: m.asBuiltMm != null ? 'recorded' : 'incomplete_verification',
        asBuiltMm: finiteMm(m.asBuiltMm),
      })),
      hidden: false,
      declaredAbsent: false,
    },
    plumb: {
      moduleOn: Boolean(scope.modules?.wall_plumb),
      existing: plumbs.map(([id, m]) => ({
        id,
        situation: m.asBuiltMm != null ? 'recorded' : 'incomplete_verification',
        asBuiltMm: finiteMm(m.asBuiltMm),
      })),
      hidden: false,
      declaredAbsent: false,
    },
  };
}

/**
 * Avaliação completa consumida por relatório/JSON/UI.
 * @param {object} session
 */
export function evaluateSession(session) {
  const rawSession = session;
  session = applyFieldControls(withPublicationMeasures(session));
  const rules = collectRuleResults(session);
  const process = evaluateProcessStates(session, rules, rawSession);
  const quantities = reportedQuantities(session);
  const derivation = projectDerivationStatus(session);
  const sections = existingSemanticSections(session);
  const measures = {};
  const resolvedMeasures = {};
  const stepMap = new Map((projectSteps(rawSession) || []).map((s) => [s.id, s]));
  const allMeasureIds = new Set([...stepMap.keys(), ...Object.keys(rawSession?.measures || {})]);
  for (const id of allMeasureIds) {
    if (session?.measures?.[id]) {
      measures[id] = measureLayerView(session.measures[id], id);
    }
    resolvedMeasures[id] = resolveCanonicalMeasurement(rawSession, id, stepMap.get(id) || null);
  }
  const revisionId =
    session?.frozenRevisionId ||
    session?.evaluationRevisionId ||
    `eval_${session?.id || 'session'}_${session?.surveyRevision || 1}`;
  const pendencies = rules
    .filter(
      (r) =>
        !isOptionalNonBlockingRule(r) &&
        (r.status === 'fail' || r.status === 'insufficient_data' || r.status === 'warn')
    )
    .map((r) => ({
      ruleId: r.ruleId,
      status: r.status,
      message: r.message,
      nextAction: r.nextAction,
      inputIds: r.inputIds || [],
    }));
  const advisories = rules
    .filter((r) => isOptionalNonBlockingRule(r) && r.status !== 'pass')
    .map((r) => ({
      ruleId: r.ruleId,
      status: r.status,
      severity: r.severity,
      message: r.message,
      nextAction: r.nextAction,
      inputIds: r.inputIds || [],
    }));
  const projectStepList = (projectSteps(rawSession) || []).filter(
    (st) => !st.kind || st.kind === 'measure'
  );
  const mandatoryStepsComplete =
    projectStepList.length > 0 &&
    projectStepList.every((st) => {
      const rm = resolvedMeasures[st.id];
      if (!rm) return true;
      const cls = rm.applicability.classification;
      if (cls !== 'mandatory' && cls !== 'conditional') return true;
      return (
        (rm.statuses.collection_status === 'collected' ||
          rm.statuses.collection_status === 'not_applicable') &&
        rm.statuses.metrological_status !== 'requires_recollection' &&
        rm.statuses.metrological_status !== 'inconsistent'
      );
    });
  const activeProjForSignoff = rawSession ? activeSurveyProject(rawSession) : null;
  const activeProjIdForSignoff = activeProjForSignoff?.id || 'whole';
  const pendingSiteFinishes = Boolean(
    (Array.isArray(rawSession?.workCondition?.pendingFinishes) &&
      rawSession.workCondition.pendingFinishes.length > 0) ||
    rawSession?.workCondition?.floor === 'subfloor' ||
    activeProjForSignoff?.ceiling === 'planned'
  );
  const fabSig = rawSession?.fabricationApproval?.contentSignature;
  const hasFabSig = typeof fabSig === 'string' && fabSig.length > 0;
  const currentContentSig = rawSession ? computeFabricationContentSignature(rawSession) : '';
  const signatureIntact = hasFabSig && fabSig === currentContentSig;
  const hasFabSignatureTamper = Boolean(hasFabSig && fabSig !== currentContentSig);
  const hasValidFabricationSignoff = Boolean(
    rawSession?.fabricationApproval &&
    rawSession.fabricationApproval.surveyRevision === (rawSession?.surveyRevision || 1) &&
    (!rawSession.fabricationApproval.projectId ||
      rawSession.fabricationApproval.projectId === activeProjIdForSignoff) &&
    signatureIntact &&
    !pendingSiteFinishes &&
    pendencies.length === 0 &&
    (projectStepList.length === 0 || mandatoryStepsComplete) &&
    process.canApprove &&
    rawSession?.technicalReviewStatus === 'approved_for_declared_purpose' &&
    rawSession?.technicalReviewPurpose === 'fabrication'
  );
  process.fabricationReady = hasValidFabricationSignoff;
  if (hasFabSignatureTamper) {
    process.technicallyVerified = false;
  }
  const isPendingSignatureOnly =
    pendencies.length === 0 &&
    process.blockingPendencies.length === 0 &&
    process.canApprove === true &&
    mandatoryStepsComplete &&
    !hasValidFabricationSignoff &&
    process.technicalReview !== 'approved_for_declared_purpose';
  const isVerifiedForDeclaredPurpose =
    !hasFabSignatureTamper &&
    process.canApprove === true &&
    process.technicalReview === 'approved_for_declared_purpose';
  const publicationLabels = [];
  if (hasValidFabricationSignoff && pendencies.length === 0) {
    publicationLabels.push('revisão técnica aprovada', 'aprovada para fabricação');
  } else if (isVerifiedForDeclaredPurpose && pendencies.length === 0) {
    publicationLabels.push(
      `revisão técnica aprovada (${process.declaredPurpose || 'finalidade declarada'})`,
      'não apta para fabricação'
    );
  } else if (isPendingSignatureOnly) {
    publicationLabels.push('coleta obrigatória concluída', 'aguardando assinatura técnica');
    if (process.surveyType === 'final') {
      publicationLabels.push('tipo de visita: final (não implica verificado)');
    }
  } else {
    if (pendencies.length) publicationLabels.push('verificações técnicas em aberto');
    if (process.surveyType === 'final')
      publicationLabels.push('tipo de visita: final (não implica verificado)');
    if (!process.canApprove || process.technicalReview !== 'approved_for_declared_purpose') {
      publicationLabels.push('não tecnicamente verificada');
    }
    if (!hasValidFabricationSignoff) {
      publicationLabels.push('não apta para fabricação');
    }
  }
  return {
    rulesetId: VALIDATION_RULESET_ID,
    rulesetVersion: VALIDATION_RULESET_VERSION,
    ruleVersion: CANONICAL_MEASUREMENT_RULE_VERSION,
    revisionId,
    process,
    publication: {
      allowed: true,
      labels: publicationLabels,
      verified: isVerifiedForDeclaredPurpose,
      fabricationReady: hasValidFabricationSignoff,
      withPendencies: pendencies.length > 0,
    },
    rules,
    quantities,
    derivation,
    sections,
    measures,
    resolvedMeasures,
    interferences: listInterferencesFromSession(session).map((e) => ({
      ...e,
      evaluation: evaluateInterference(e),
    })),
    pendencies,
    advisories,
    diagnostic: DIAGNOSTIC_MAP,
  };
}

/**
 * IA não sobrescreve observações, regras nem aprovações (T20).
 * @param {object} session
 * @param {object} proposal
 */
export function applyAiWithoutTouchingObservations(session, proposal) {
  const measures = session?.measures ? { ...session.measures } : {};
  const next = {
    ...session,
    aiProposal: proposal && typeof proposal === 'object' ? proposal : null,
    measures,
    technicalReviewStatus: session?.technicalReviewStatus || 'not_done',
  };
  if (proposal && proposal.overwriteObservations) {
    return {
      ok: false,
      session,
      reason: 'ai_cannot_overwrite_observations',
    };
  }
  if (proposal && proposal.approveTechnicalReview) {
    return {
      ok: false,
      session,
      reason: 'ai_cannot_create_approvals',
    };
  }
  return { ok: true, session: next, measuresPreserved: true };
}

/**
 * Conflito de edição explícito — sem sobrescrita silenciosa (T20).
 * @param {object} base
 * @param {object} local
 * @param {object} remote
 */
export function mergeEditConflictExplicit(base, local, remote) {
  const merged = mergeMeasureRevisions(base, local, remote);
  const conflicts = merged.measureConflicts || merged.conflicts || {};
  return {
    session: {
      ...local,
      measures: merged.measures,
      measureConflicts: conflicts,
    },
    conflicts,
    explicit: Object.keys(conflicts).length > 0,
  };
}
export {
  evaluateConformityReference,
  buildCalculationExplanation,
  resolveCanonicalMeasurement,
  resolveAllCanonicalMeasurements,
} from './canonicalMeasurement.js';
export {
  VALIDATION_RULESET_VERSION,
  CANONICAL_MEASUREMENT_RULE_VERSION,
  LEGACY_REPEAT_CRITERION_MM,
  GEOMETRIC_ROLES,
  geometricRoleForMeasureId,
  conservativeReferenceMm,
  normalizeAdoptionMethod,
  adoptionMethodOf,
  measureLayerView,
  amplitudeOf,
  uncertaintyStatusOf,
  evaluateUncertainty,
  precisionGrade,
  evaluateRepeatRule,
  normalizeSpreadException,
  evaluatePlumbContext,
  ruleResult,
} from './measurementEvaluation.js';
