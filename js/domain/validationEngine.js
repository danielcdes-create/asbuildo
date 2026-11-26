// @ts-nocheck
/**
 * NT-ASB-VALIDACAO-001 — motor de validação e estados de publicação.
 * Avaliadores puros. Relatório/JSON/UI consomem o mesmo evaluateSession.
 * JSDoc de Session ainda não cobre todos os campos do motor; checkJs fica
 * neste arquivo até a typedef ser a fonte única (baseline NT-ASB).
 */

import { DEFAULT_TOLERANCE_MM, computeTripleStats, roundMm } from './consensus.js';
import { parseUserLinear } from './units.js';
import { DEFAULT_MATERIAL_THICKNESS_MM } from './settings.js';
import { computeWallPlumb, evaluatePlumbPublication, isPlumbDeviationMeasureId } from './plumb.js';
import { OPENING_DIAGONAL_SPREAD_MM, listOpeningSquareProofs } from './audit.js';
import { parseCountableStep } from './profiles.js';
import { normalizeSurveyScope } from './profiles.js';
import { activeSurveyProject, projectSteps } from './surveyProjects.js';
import { synthesizeProjectAxes, applyFieldControls } from './openingControl.js';
import { mergeMeasureRevisions } from './measureConflicts.js';
import { sinkAssemblyMeasureRole } from './sinkAssembly.js';
import { publishableMeasure, withPublicationMeasures } from './measureAvailability.js';

export const VALIDATION_RULESET_ID = 'NT-ASB-VALIDACAO-001';
export const VALIDATION_RULESET_VERSION = '1.0';
export const LEGACY_REPEAT_CRITERION_MM = DEFAULT_TOLERANCE_MM;

/** @typedef {'clearance'|'obstacle_extent'|'position'|'other'} GeometricRole */
/** @typedef {'pass'|'fail'|'insufficient_data'|'not_applicable'} RuleStatus */
/** @typedef {'in_progress'|'closed'} CollectionState */
/** @typedef {'draft'|'frozen'|'superseded'} DocumentState */
/** @typedef {'not_run'|'incomplete'|'inconsistencies'|'consistent_on_executed'} VerificationState */
/** @typedef {'not_done'|'reviewed_with_restrictions'|'approved_for_declared_purpose'} TechnicalReviewState */
/** @typedef {'mean'|'median'|'justified_selection'|'unknown'|'summary_only'} AdoptionMethod */
/** @typedef {'not_evaluated'|'evaluated'} UncertaintyStatus */

export const GEOMETRIC_ROLES = /** @type {const} */ ([
  'clearance',
  'obstacle_extent',
  'position',
  'other',
]);

export const PROCESS_COLLECTION = /** @type {const} */ (['in_progress', 'closed']);
export const PROCESS_DOCUMENT = /** @type {const} */ (['draft', 'frozen', 'superseded']);
export const PROCESS_VERIFICATION = /** @type {const} */ ([
  'not_run',
  'incomplete',
  'inconsistencies',
  'consistent_on_executed',
]);
export const PROCESS_REVIEW = /** @type {const} */ ([
  'not_done',
  'reviewed_with_restrictions',
  'approved_for_declared_purpose',
]);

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
 * @param {string|null|undefined} measureId
 * @returns {GeometricRole}
 */
export function geometricRoleForMeasureId(measureId) {
  const id = String(measureId || '');
  const sink = sinkAssemblyMeasureRole(id);
  if (sink) return sink.geometricRole;
  // Distância à parede de referência: o vão livre é o mínimo, não a ocupação.
  if (/beam_.*_to_wall$/.test(id)) return 'clearance';
  // Vão sob o rebaixo e cantos da face inferior, antes de /ceiling_drop/.
  if (/height_useful$/.test(id) || /underside_corner_[1-4]$/.test(id)) return 'clearance';
  // Início do trecho: posição. O extremo conservador desse id é o mínimo.
  if (/ceiling_drop_start$/.test(id)) return 'position';
  if (/pillar_.*_to_wall(?:_[a-z])?$/.test(id) || /shaft_.*_to_corner$/.test(id))
    return 'clearance';
  // Ocupação que o teste genérico de vão classificaria pelo mínimo.
  if (
    /ac_unit_.*_(?:width|depth)$/.test(id) ||
    /shaft_.*_(?:width|depth)$/.test(id) ||
    /threshold_.*_(?:height|depth)$/.test(id) ||
    /baseboard_(?:\d+_)?height$/.test(id) ||
    /cornice_.*_(?:drop|projection)$/.test(id)
  )
    return 'obstacle_extent';
  if (
    /baseboard_.*(?:depth|thickness|projection)/.test(id) ||
    /_baseboard_depth$/.test(id) ||
    /obstacle_.*(?:width|height|depth|projection|x|y)/.test(id) ||
    /electrical_(?:\d+_)?plate(?:_height)?$/.test(id) ||
    /pipe_pt_[1-3]_(?:width|depth)$/.test(id) ||
    /(?:pipe|trap|bowl|support)_(?:width|depth)$/.test(id) ||
    /pillar_.*(?:width|depth)/.test(id) ||
    /beam_/.test(id) ||
    /ceiling_drop/.test(id)
  )
    return 'obstacle_extent';
  // Corpo, projeção, largura externa e espessura de arremate: o extremo
  // conservador é o máximo. O vão do fogão e o comprimento/altura do
  // guarda-corpo continuam no teste de vão, mais abaixo.
  if (
    /hood_\d+_(?:width|depth)$/.test(id) ||
    /fridge_\d+_(?:width|depth|height)$/.test(id) ||
    /washer_\d+_(?:width|depth|height)$/.test(id) ||
    /panel_\d+_(?:width|height|depth)$/.test(id) ||
    /pro_electrical_panel_\d+_(?:width|height|depth)$/.test(id) ||
    /pro_(?:outlet|switch|water_point|gas_point|drain_point)_\d+_(?:width|height|depth)$/.test(
      id
    ) ||
    /pro_sink_\d+_body_(?:height|depth)$/.test(id) ||
    /pro_counter_\d+_slab_thickness$/.test(id) ||
    /pro_ceiling_panel_\d+_drop$/.test(id) ||
    /sink_\d+_outer$/.test(id) ||
    /(?:door|window)_\d+_thickness$/.test(id) ||
    /railing_\d+_thickness$/.test(id)
  )
    return 'obstacle_extent';
  if (
    /(?:outlet|switch)_.*height/.test(id) ||
    /electrical_(?:\d+_)?(?:position|height)$/.test(id) ||
    /_plumb/.test(id) ||
    /delta_x$/.test(id) ||
    /hostWall/.test(id)
  )
    return 'position';
  if (
    /(?:width|height|length|depth|clearance|diagonal)/.test(id) ||
    /ceiling_height/.test(id) ||
    /opening/.test(id)
  )
    return 'clearance';
  return 'other';
}

/**
 * @param {number|null|undefined} n
 * @returns {number|null}
 */
function finiteMm(n) {
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

/**
 * Referência conservadora pelo papel geométrico (R05).
 * @param {{ minMm?: number|null, maxMm?: number|null, asBuiltMm?: number|null, safeMm?: number|null }} entry
 * @param {GeometricRole} [role]
 * @returns {{ kind: 'min_observed'|'max_observed'|'none', valueMm: number|null, label: string }}
 */
export function conservativeReferenceMm(entry, role) {
  const readings = [entry?.reading1, entry?.reading2, entry?.reading3].filter(
    (v) => typeof v === 'number' && Number.isFinite(v)
  );
  const minMm = readings.length ? Math.min(...readings) : finiteMm(entry?.minMm);
  const maxMm = readings.length ? Math.max(...readings) : finiteMm(entry?.maxMm);
  if (role === 'obstacle_extent') {
    return {
      kind: 'max_observed',
      valueMm: maxMm,
      label: 'máximo observado',
    };
  }
  if (
    role === 'clearance' ||
    (role === 'position' && /ceiling_drop_start$/.test(String(entry?.id || '')))
  ) {
    return {
      kind: 'min_observed',
      valueMm: minMm,
      label: 'mínimo observado',
    };
  }
  return {
    kind: 'none',
    valueMm: null,
    label: 'posição — mínimo isolado não define ocupação',
  };
}

/**
 * @param {unknown} raw
 * @returns {AdoptionMethod}
 */
export function normalizeAdoptionMethod(raw) {
  if (raw === 'mean' || raw === 'median' || raw === 'justified_selection' || raw === 'summary_only')
    return raw;
  return 'unknown';
}

/**
 * @param {{ usedMedianForOutlier?: boolean, adoptionMethod?: unknown, observationLimitation?: unknown, reading1?: unknown, meanMm?: unknown, asBuiltMm?: unknown }} entry
 * @returns {AdoptionMethod}
 */
export function adoptionMethodOf(entry) {
  const explicit = normalizeAdoptionMethod(entry?.adoptionMethod);
  if (explicit !== 'unknown') return explicit;
  if (entry?.observationLimitation === 'summary_only') return 'summary_only';
  const r1 = entry?.reading1;
  const r2 = /** @type {{ reading2?: unknown }} */ (entry)?.reading2;
  const r3 = /** @type {{ reading3?: unknown }} */ (entry)?.reading3;
  if (r1 == null && r2 == null && r3 == null && (entry?.meanMm != null || entry?.asBuiltMm != null))
    return 'summary_only';
  if (entry?.usedMedianForOutlier) return 'median';
  if (entry?.asBuiltMm != null && entry?.meanMm != null) return 'mean';
  return 'unknown';
}

/**
 * Camadas R01: observação / estatística / adotado / derivação.
 * Não reconstrói leituras a partir de média/mín/máx.
 * @param {object|null|undefined} entry
 * @param {string} [measureId]
 */
export function measureLayerView(entry, measureId) {
  const id = measureId || entry?.id || '';
  const r1 = finiteMm(entry?.reading1);
  const r2 = finiteMm(entry?.reading2);
  const r3 = finiteMm(entry?.reading3);
  const observations = [r1, r2, r3];
  const observedCount = observations.filter((v) => v != null).length;
  const limitation =
    entry?.observationLimitation === 'summary_only' ||
    (observedCount === 0 && (entry?.meanMm != null || entry?.asBuiltMm != null))
      ? 'summary_only'
      : observedCount === 1
        ? 'single_reading'
        : observedCount === 0
          ? 'missing'
          : null;
  const missingReason =
    typeof entry?.missingReason === 'string'
      ? entry.missingReason
      : limitation === 'missing'
        ? 'dado_ausente'
        : limitation === 'summary_only'
          ? 'importacao_somente_resumo'
          : null;
  const observedStats = observedCount === 3 ? computeTripleStats(r1, r2, r3) : null;
  const stats = {
    n: observedCount,
    meanMm: observedStats?.meanMm ?? finiteMm(entry?.meanMm),
    medianMm: observedStats?.medianMm ?? finiteMm(entry?.medianMm),
    minMm: observedStats?.minMm ?? finiteMm(entry?.minMm),
    maxMm: observedStats?.maxMm ?? finiteMm(entry?.maxMm),
    amplitudeMm: observedStats?.spreadMm ?? finiteMm(entry?.spreadMm) ?? amplitudeOf(r1, r2, r3),
  };
  const adoptionMethod = adoptionMethodOf(entry);
  const adoptedValueMm = finiteMm(entry?.adoptedValueMm) ?? finiteMm(entry?.asBuiltMm);
  const role = entry?.geometricRole
    ? GEOMETRIC_ROLES.includes(entry.geometricRole)
      ? entry.geometricRole
      : geometricRoleForMeasureId(id)
    : geometricRoleForMeasureId(id);
  return {
    measurementId: id,
    observations,
    observedCount,
    limitation,
    missingReason,
    stats,
    adoptedValueMm,
    adoptionMethod,
    adoptionReason: typeof entry?.adoptionReason === 'string' ? entry.adoptionReason : null,
    geometricRole: role,
    conservative: conservativeReferenceMm(entry || {}, role),
    uncertaintyStatus: uncertaintyStatusOf(entry),
    spreadException: normalizeSpreadException(entry?.spreadException, entry),
    projectDerivation:
      entry?.projectDerivation && typeof entry.projectDerivation === 'object'
        ? entry.projectDerivation
        : null,
  };
}

/**
 * @param {number|null} a
 * @param {number|null} b
 * @param {number|null} c
 * @returns {number|null}
 */
export function amplitudeOf(a, b, c) {
  const vals = [a, b, c].filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (!vals.length) return null;
  return roundMm(Math.max(...vals) - Math.min(...vals));
}

/**
 * @param {object|null|undefined} entry
 * @returns {UncertaintyStatus}
 */
export function uncertaintyStatusOf(entry) {
  if (entry?.uncertaintyStatus === 'evaluated' && entry?.uncertaintyModelId) return 'evaluated';
  return 'not_evaluated';
}

/**
 * Amplitude 0 não avalia incerteza (T16 / R04).
 * @param {object|null|undefined} entry
 */
export function evaluateUncertainty(entry) {
  const layers = measureLayerView(entry);
  const amplitude = layers.stats.amplitudeMm;
  const instrument = finiteMm(entry?.instrumentUncertaintyMm);
  const repeat = finiteMm(entry?.repeatUncertaintyMm);
  const reference = finiteMm(entry?.referenceUncertaintyMm);
  const named = uncertaintyStatusOf(entry) === 'evaluated';
  if (!named || instrument == null || repeat == null || reference == null) {
    return {
      amplitudeMm: amplitude,
      uncertaintyStatus: 'not_evaluated',
      combinedUncertaintyMm: null,
      grade: null,
      label: 'incerteza não avaliada',
      note:
        amplitude === 0
          ? 'Três leituras iguais descrevem repetibilidade observada nula neste grupo; não constituem avaliação de incerteza.'
          : 'Ausência de dados de instrumento/procedimento: incerteza não avaliada.',
    };
  }
  const combinedUncertaintyMm = roundMm(
    Math.sqrt(instrument * instrument + repeat * repeat + reference * reference)
  );
  return {
    amplitudeMm: amplitude,
    uncertaintyStatus: 'evaluated',
    combinedUncertaintyMm,
    instrumentUncertaintyMm: instrument,
    repeatUncertaintyMm: repeat,
    referenceUncertaintyMm: reference,
    grade: precisionGrade(combinedUncertaintyMm),
    label: `±${combinedUncertaintyMm} mm`,
    note: 'Incerteza combinada do modelo nomeado. A amplitude da repetição não entra como ±.',
  };
}

/**
 * Grau da incerteza combinada já calculada. Sem modelo, devolve null.
 * ≤ 3 mm A, ≤ 5 mm B, ≤ 10 mm C, acima disso D.
 * @param {number|null|undefined} combinedUncertaintyMm
 * @returns {'A'|'B'|'C'|'D'|null}
 */
export function precisionGrade(combinedUncertaintyMm) {
  if (typeof combinedUncertaintyMm !== 'number' || !Number.isFinite(combinedUncertaintyMm))
    return null;
  if (combinedUncertaintyMm <= 3) return 'A';
  if (combinedUncertaintyMm <= 5) return 'B';
  if (combinedUncertaintyMm <= 10) return 'C';
  return 'D';
}

/**
 * 5 mm é critério legado identificado, não tolerância universal (R03).
 * @param {object} entry
 * @param {{ criterionMm?: number }} [opts]
 */
export function evaluateRepeatRule(entry, opts = {}) {
  const criterion =
    typeof opts.criterionMm === 'number' &&
    Number.isFinite(opts.criterionMm) &&
    opts.criterionMm >= 0
      ? opts.criterionMm
      : LEGACY_REPEAT_CRITERION_MM;
  const layers = measureLayerView(entry);
  const amplitude = layers.stats.amplitudeMm;
  /** @type {RuleStatus} */
  let status = 'insufficient_data';
  if (layers.limitation === 'summary_only') status = 'insufficient_data';
  else if (layers.observedCount < 3) status = 'insufficient_data';
  else if (entry?.sampleMode === 'spatial') status = 'not_applicable';
  else if (amplitude != null && amplitude > criterion) status = 'fail';
  else if (amplitude != null) status = 'pass';
  const exception = layers.spreadException;
  return ruleResult({
    ruleId: 'repeat_amplitude',
    inputIds: [layers.measurementId],
    assumptions: ['grupo_de_repeticao_mesma_posicao', `criterio_legado_${criterion}_mm`],
    status,
    severity: status === 'fail' ? 'warn' : 'info',
    criterion: `${criterion} mm (critério legado identificado; não é tolerância universal)`,
    criterionSource: 'legacy_product_repeat_5mm',
    message:
      status === 'fail'
        ? `A repetição variou ${amplitude} mm. Confira a referência do instrumento e repita entre os mesmos pontos.`
        : status === 'insufficient_data'
          ? 'Dados insuficientes para a regra de repetição.'
          : `Amplitude ${amplitude ?? 0} mm dentro do critério legado de ${criterion} mm.`,
    nextAction: status === 'fail' ? 'recoleta_ou_excecao_com_restricao' : null,
    exception,
  });
}

/**
 * Exceção não converte fail em pass (T02).
 * @param {unknown} raw
 * @param {object} [entry]
 */
export function normalizeSpreadException(raw, entry) {
  const src = raw && typeof raw === 'object' ? /** @type {Record<string, unknown>} */ (raw) : null;
  if (!src && !entry?.spreadAccepted) return null;
  const reason = typeof src?.reason === 'string' && src.reason.trim() ? src.reason.trim() : null;
  const responsible =
    typeof src?.responsible === 'string' && src.responsible.trim() ? src.responsible.trim() : null;
  const purpose =
    typeof src?.purpose === 'string' && src.purpose.trim() ? src.purpose.trim() : null;
  const remainingRestriction =
    typeof src?.remainingRestriction === 'string' && src.remainingRestriction.trim()
      ? src.remainingRestriction.trim()
      : 'A regra de repetição permanece fail; o aceite não aprova o ponto nem libera fabricação.';
  return {
    recorded: Boolean(entry?.spreadAccepted) || Boolean(src),
    complete: Boolean(reason && responsible && purpose),
    reason,
    responsible,
    purpose,
    remainingRestriction,
    ruleStatus: /** @type {RuleStatus} */ ('fail'),
  };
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
  const d1Mm = positiveFiniteInput(safeInput.d1Mm);
  const d2Mm = positiveFiniteInput(safeInput.d2Mm);
  const hasDimensions =
    Number.isFinite(widthMm) &&
    Number.isFinite(heightMm) &&
    Number.isFinite(d1Mm) &&
    Number.isFinite(d2Mm);
  const hyp = hasDimensions ? Math.sqrt(widthMm * widthMm + heightMm * heightMm) : NaN;
  const worst = hasDimensions ? Math.max(Math.abs(d1Mm - hyp), Math.abs(d2Mm - hyp)) : NaN;
  const pointsConfirmed = safeInput.pointsConfirmed === true;
  const planeConfirmed = safeInput.planeConfirmed === true;
  const residualFails = Number.isFinite(worst) && worst > OPENING_DIAGONAL_SPREAD_MM;
  /** @type {RuleStatus} */
  const status =
    hasDimensions && pointsConfirmed && planeConfirmed
      ? residualFails
        ? 'fail'
        : 'pass'
      : 'insufficient_data';
  const deltas = {
    d1MinusHypMm: roundMm(d1Mm - hyp),
    d2MinusHypMm: roundMm(d2Mm - hyp),
    diagonalSpreadMm: roundMm(Math.abs(d1Mm - d2Mm)),
    rectangleHypotenuseMm: hyp,
    maxAbsResidualMm: roundMm(worst),
  };
  return {
    ...ruleResult({
      ruleId: 'rectangle_diagonal_hypothesis',
      inputIds: ['width', 'height', 'diagonal_a', 'diagonal_b'],
      assumptions: ['modelo_retangular_de_referencia', 'estacoes_medidas'],
      status,
      severity: status === 'fail' ? 'warn' : 'info',
      criterion: `residual contra √(W²+H²) acima de ${OPENING_DIAGONAL_SPREAD_MM} mm falha a verificação; diagonal igual não prova esquadro`,
      criterionSource: 'NT-ASB-VALIDACAO-001 R07',
      message: rectangleDiagonalMessage(status),
      nextAction:
        status === 'fail'
          ? 'rever_diagonais_e_estacoes'
          : status === 'insufficient_data'
            ? 'confirmar_pontos_e_plano'
            : null,
    }),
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
 * Prumo sem direção/altura-base: valor preservado, dependentes pendentes (T08).
 * @param {object} measure
 * @param {{ session?: object, measureId?: string, direction?: string|null, baseHeightMm?: number|null }} [opts]
 */
export function evaluatePlumbContext(measure, opts = {}) {
  const id = opts.measureId || measure?.id;
  const publication = evaluatePlumbPublication(measure, {
    measureId: id,
    session: opts.session,
  });
  const direction = opts.direction ?? measure?.plumbDirection ?? null;
  const idStr = String(id || '');
  const ownPlumbHeight =
    finiteMm(opts.baseHeightMm) ??
    finiteMm(measure?.plumbBaseHeightMm) ??
    (publication.applies && !/^target_/.test(idStr) ? finiteMm(publication.heightMm) : null);
  const baseHeightMm = ownPlumbHeight;
  const recordedMm = finiteMm(measure?.asBuiltMm) ?? finiteMm(measure?.reading1);
  const hasGeometry = Boolean(
    direction && direction !== 'unknown' && baseHeightMm != null && baseHeightMm > 0
  );
  /** @type {RuleStatus} */
  const status =
    recordedMm == null ? 'insufficient_data' : hasGeometry ? 'pass' : 'insufficient_data';
  return {
    ...ruleResult({
      ruleId: 'plumb_context',
      inputIds: [id || 'plumb'],
      assumptions: ['desaprumo_exige_direcao_e_altura_base'],
      status,
      severity: 'info',
      criterion: 'elemento, eixo, sinal/direção, pontos e H',
      criterionSource: 'NT-ASB-VALIDACAO-001 R08',
      message: hasGeometry
        ? 'Contexto de prumo suficiente para derivar Δ/H.'
        : 'Desaprumo registrado sem direção ou altura-base — cálculos dependentes pendentes. Valor preservado; não descontar automaticamente largura ou profundidade.',
      nextAction: hasGeometry ? null : 'registrar_direcao_e_altura_base',
    }),
    recordedMm,
    direction: direction || null,
    baseHeightMm,
    dependentsPending: !hasGeometry,
    subtractedFromWidthMm: null,
    publicationText:
      hasGeometry && recordedMm != null
        ? `Desvio ${recordedMm} mm · ${computeWallPlumb(Math.abs(recordedMm), baseHeightMm).mmPerM} mm/m`
        : null,
    subtractedFromDepthMm: null,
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
  for (const [id, m] of Object.entries(session?.measures || {})) {
    if (!/pipe|obstacle|shaft/.test(id)) continue;
    if (!m || m.notApplicable || m.status === 'absent') continue;
    const field = id.match(/_(x|y|z|width|height|depth)$/)?.[1];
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
    if (['width', 'height', 'depth'].includes(field)) {
      entity.inputIds = [...(entity.inputIds || []), id];
      if (active) {
        entity[`${field}Mm`] =
          conservativeReferenceMm(active, 'obstacle_extent').valueMm ?? finiteMm(active.asBuiltMm);
      } else if (['unmeasured', 'recollect'].includes(m.status)) {
        entity.missingDimensionIds = [...(entity.missingDimensionIds || []), id];
      }
    }
  }
  for (const run of Array.isArray(session?.pipeRuns) ? session.pipeRuns : []) {
    if (!run?.points || run.points.length < 2) continue;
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
  for (const kind of QTY_KINDS) {
    const formDefault = q[kind] ?? 1;
    let measured = 0;
    let confirmed = 0;
    for (const [id, m] of Object.entries(session?.measures || {})) {
      const parsed = parseCountableStep(id);
      const matches =
        (parsed && parsed.kind === kind) ||
        (kind === 'fridge' && /fridge/.test(id)) ||
        (kind === 'stove' && /stove/.test(id)) ||
        (kind === 'sink' && /(?:sink|bowl)/.test(id));
      if (!matches) continue;
      if (!m) continue;
      if (m.notApplicable || m.status === 'absent') continue;
      confirmed += 1;
      if (m.status === 'ok' || m.asBuiltMm != null) measured += 1;
    }
    out[kind] = {
      suggested: null,
      formDefault,
      confirmed,
      measured,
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
  const clearanceDefined = Object.prototype.hasOwnProperty.call(settings, 'clearanceMm')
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

/**
 * Estados independentes (R11 / T01 / T18).
 * @param {object} session
 * @param {ReturnType<typeof collectRuleResults>} [rules]
 */
export function evaluateProcessStates(session, rules) {
  const evaluated = rules || collectRuleResults(session);
  const fails = evaluated.filter((r) => r.status === 'fail');
  const insuff = evaluated.filter((r) => r.status === 'insufficient_data');
  const collectionClosed = session?.collectionStatus === 'closed' || session?.stage === 'review';
  /** @type {CollectionState} */
  const collection = collectionClosed ? 'closed' : 'in_progress';
  const frozen = session?.documentStatus === 'frozen' || Boolean(session?.frozenRevisionId);
  const superseded = session?.documentStatus === 'superseded';
  /** @type {DocumentState} */
  const document = superseded ? 'superseded' : frozen ? 'frozen' : 'draft';
  /** @type {VerificationState} */
  let verification = 'not_run';
  if (evaluated.length) {
    if (fails.length) verification = 'inconsistencies';
    else if (insuff.length) verification = 'incomplete';
    else verification = 'consistent_on_executed';
  }
  const declaredPurpose =
    typeof session?.technicalReviewPurpose === 'string' ? session.technicalReviewPurpose : null;
  const blocking = blockingPendencies(evaluated);
  /** @type {TechnicalReviewState} */
  let technicalReview = 'not_done';
  if (session?.technicalReviewStatus === 'approved_for_declared_purpose' && !blocking.length)
    technicalReview = 'approved_for_declared_purpose';
  else if (
    session?.technicalReviewStatus === 'reviewed_with_restrictions' ||
    (session?.technicalReviewStatus === 'approved_for_declared_purpose' && blocking.length)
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
    canApprove: blocking.length === 0 && verification === 'consistent_on_executed',
    technicallyVerified: false,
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
  return (rules || []).filter(
    (r) =>
      (r.status === 'fail' || r.status === 'insufficient_data') &&
      (r.severity === 'error' ||
        (r.ruleId === 'repeat_amplitude' && r.status === 'fail') ||
        (r.ruleId === 'interference_geometry' && r.nextAction === 'medir_interferencia') ||
        (r.ruleId === 'plumb_context' && r.status === 'insufficient_data') ||
        r.ruleId === 'critical_approval')
  );
}

/**
 * @param {object} session
 */
export function collectRuleResults(session) {
  /** @type {ReturnType<typeof ruleResult>[]} */
  const rules = [];
  const measures =
    session?.measures && typeof session.measures === 'object' ? session.measures : {};
  for (const [id, entry] of Object.entries(measures)) {
    if (!entry || entry.notApplicable || entry.status === 'absent' || entry.status === 'later')
      continue;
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
    if (entry.sampleMode !== 'spatial') {
      const repeat = evaluateRepeatRule(entry, {
        criterionMm: session?.toleranceMm ?? LEGACY_REPEAT_CRITERION_MM,
      });
      repeat.inputIds = [id];
      rules.push(repeat);
    }
    if (isPlumbDeviationMeasureId(id) || /_plumb$/.test(id)) {
      rules.push(evaluatePlumbContext(entry, { session, measureId: id }));
    }
    const layers = measureLayerView(entry, id);
    if (
      (layers.adoptionMethod === 'unknown' || layers.adoptionMethod === 'summary_only') &&
      layers.adoptedValueMm != null &&
      layers.stats.meanMm != null &&
      layers.adoptedValueMm !== layers.stats.meanMm
    ) {
      rules.push(
        ruleResult({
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
        })
      );
    }
  }
  const project = activeSurveyProject(session);
  if (project?.kind === 'niche' || project?.kind === 'wall') {
    const steps = projectSteps(session) || [];
    const axes = synthesizeProjectAxes(session, project);
    const widthStationsMm = (axes.width?.stations || []).map((row) => row.asBuiltMm);
    const heightStationsMm = (axes.height?.stations || []).map((row) => row.asBuiltMm);
    const diagA = steps.find((s) => /diagonal_a$/.test(s.id));
    const diagB = steps.find((s) => /diagonal_b$/.test(s.id));
    const da = diagA ? measures[diagA.id] : null;
    const db = diagB ? measures[diagB.id] : null;
    const widthMm = widthStationsMm.length ? Math.min(...widthStationsMm) : null;
    const heightMm = heightStationsMm.length ? Math.min(...heightStationsMm) : null;
    const d1 = finiteMm(da?.asBuiltMm);
    const d2 = finiteMm(db?.asBuiltMm);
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
    } else if (da || db) {
      rules.push(
        ruleResult({
          ruleId: 'rectangle_diagonal_hypothesis',
          inputIds: [diagA?.id, diagB?.id].filter(Boolean),
          assumptions: ['modelo_retangular_de_referencia'],
          status: 'insufficient_data',
          severity: 'info',
          criterion: 'pontos e plano confirmados',
          criterionSource: 'NT-ASB-VALIDACAO-001 R07',
          message: rectangleDiagonalMessage('insufficient_data'),
          nextAction: 'confirmar_pontos_e_plano',
        })
      );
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
  const measures =
    session?.measures && typeof session.measures === 'object' ? session.measures : {};
  const scope = normalizeSurveyScope(session?.surveyScope);
  const diagonals = Object.entries(measures).filter(
    ([id, m]) => /diagonal/.test(id) && m && !m.notApplicable
  );
  const plumbs = Object.entries(measures).filter(
    ([id, m]) => (/plumb/.test(id) || /delta_x$/.test(id)) && m && !m.notApplicable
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
  session = applyFieldControls(withPublicationMeasures(session));
  const rules = collectRuleResults(session);
  const process = evaluateProcessStates(session, rules);
  const quantities = reportedQuantities(session);
  const derivation = projectDerivationStatus(session);
  const sections = existingSemanticSections(session);
  const measures = {};
  for (const [id, entry] of Object.entries(session?.measures || {})) {
    measures[id] = measureLayerView(entry, id);
  }
  const revisionId =
    session?.frozenRevisionId ||
    session?.evaluationRevisionId ||
    `eval_${session?.id || 'session'}_${session?.surveyRevision || 1}`;
  const pendencies = rules
    .filter((r) => r.status === 'fail' || r.status === 'insufficient_data')
    .map((r) => ({
      ruleId: r.ruleId,
      status: r.status,
      message: r.message,
      nextAction: r.nextAction,
    }));
  const publicationLabels = [];
  if (pendencies.length) publicationLabels.push('exportação com pendências');
  if (process.surveyType === 'final')
    publicationLabels.push('tipo de visita: final (não implica verificado)');
  publicationLabels.push('não tecnicamente verificada');
  publicationLabels.push('não apta para fabricação');
  return {
    rulesetId: VALIDATION_RULESET_ID,
    rulesetVersion: VALIDATION_RULESET_VERSION,
    revisionId,
    process,
    publication: {
      allowed: true,
      labels: publicationLabels,
      verified: false,
      fabricationReady: false,
      withPendencies: pendencies.length > 0,
    },
    rules,
    quantities,
    derivation,
    sections,
    measures,
    interferences: listInterferencesFromSession(session).map((e) => ({
      ...e,
      evaluation: evaluateInterference(e),
    })),
    pendencies,
    diagnostic: DIAGNOSTIC_MAP,
  };
}

/**
 * Nova revisão após alteração de datum/leitura em documento emitido (T17).
 * @param {object} session
 * @param {{ reason: string, kind?: string }} change
 */
export function applyInvalidatingChange(session, change) {
  const prevFrozen = session?.frozenRevisionId
    ? {
        id: session.frozenRevisionId,
        surveyRevision: session.surveyRevision,
        issuedAt: session.frozenIssuedAt || null,
        snapshot: session.frozenSnapshot || null,
      }
    : null;
  const nextRev = (Number(session?.surveyRevision) || 1) + 1;
  const nextId = `rev_${nextRev}_${Date.now().toString(36)}`;
  const history = Array.isArray(session?.documentRevisions)
    ? session.documentRevisions.slice()
    : [];
  if (prevFrozen) history.push(prevFrozen);
  return {
    session: {
      ...session,
      surveyRevision: nextRev,
      evaluationRevisionId: nextId,
      frozenRevisionId: null,
      documentStatus: 'draft',
      previousFrozenRevision: prevFrozen,
      documentRevisions: history,
      lastInvalidation: {
        reason: change.reason,
        kind: change.kind || 'reading_or_datum',
        at: new Date().toISOString(),
      },
      technicalReviewStatus: 'not_done',
    },
    previousRevision: prevFrozen,
    newRevisionId: nextId,
  };
}

/**
 * Congela revisão documental (não é aprovação técnica).
 * @param {object} session
 */
export function freezeDocumentRevision(session) {
  const evaluation = evaluateSession(session);
  const id = `frozen_${session?.id || 'sess'}_${session?.surveyRevision || 1}`;
  const snapshot = {
    revisionId: id,
    surveyRevision: session?.surveyRevision || 1,
    evaluation: {
      revisionId: id,
      process: evaluation.process,
      pendencies: evaluation.pendencies,
      quantities: evaluation.quantities,
    },
  };
  return {
    session: {
      ...session,
      frozenRevisionId: id,
      frozenIssuedAt: new Date().toISOString(),
      frozenSnapshot: snapshot,
      documentStatus: 'frozen',
      evaluationRevisionId: id,
    },
    revisionId: id,
    evaluation: { ...evaluation, revisionId: id },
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

/**
 * Conversão pt-BR com unidade explícita (T13).
 * @param {unknown} input
 * @param {{ defaultUnit?: string, locale?: string }} [opts]
 */
export function parseLocalizedLinear(input, opts = {}) {
  return parseUserLinear(input, {
    defaultUnit: opts.defaultUnit || 'mm',
    locale: opts.locale || 'pt-BR',
  });
}

/**
 * @param {{
 *   ruleId: string,
 *   inputIds: Array<string|null|undefined>,
 *   assumptions: string[],
 *   status: RuleStatus,
 *   severity: 'info'|'warn'|'error',
 *   criterion: string,
 *   criterionSource: string,
 *   message: string,
 *   nextAction: string|null,
 *   exception?: object|null,
 * }} spec
 */
export function ruleResult(spec) {
  return {
    ruleId: spec.ruleId,
    ruleVersion: VALIDATION_RULESET_VERSION,
    inputIds: (spec.inputIds || []).filter(Boolean),
    assumptions: spec.assumptions || [],
    status: spec.status,
    severity: spec.severity,
    criterion: spec.criterion,
    criterionSource: spec.criterionSource,
    message: spec.message,
    nextAction: spec.nextAction,
    evaluatedRevision: null,
    exception: spec.exception || null,
  };
}
