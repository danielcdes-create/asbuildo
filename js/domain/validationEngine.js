// @ts-check
// @ts-nocheck
/**
 * NT-ASB-VALIDACAO-001 — motor de validação e estados de publicação.
 * Avaliadores puros. Relatório/JSON/UI consomem o mesmo evaluateSession.
 * JSDoc de Session ainda não cobre todos os campos do motor; checkJs fica
 * neste arquivo até a typedef ser a fonte única (baseline NT-ASB).
 */

import {
  DEFAULT_TOLERANCE_MM,
  computeSampleStdDev,
  computeTripleStats,
  resolveSpreadToleranceMm,
  roundMm,
} from './consensus.js';
import { computeDesignDelta } from './designCompare.js';
import { quantizeConservativeMm } from './units.js';
import { DEFAULT_MATERIAL_THICKNESS_MM } from './settings.js';
import {
  WALL_PLUMB_LIMIT_ABS_MM,
  WALL_PLUMB_LIMIT_MM_PER_M,
  computeWallPlumb,
  evaluatePlumbPublication,
  isPlumbDeviationMeasureId,
  resolveEffectivePlumbSpanMm,
} from './plumb.js';
import { OPENING_DIAGONAL_SPREAD_MM, listOpeningSquareProofs } from './openingSquare.js';
import { computeFabricationContentSignature } from './documentState.js';
import { parseCountableStep, normalizeSurveyScope } from './profiles.js';
import { activeSurveyProject, projectSteps } from './surveyProjects.js';
import { synthesizeProjectAxes, applyFieldControls } from './openingControl.js';
import { mergeMeasureRevisions } from './measureConflicts.js';
import { sinkAssemblyMeasureRole } from './sinkAssembly.js';
import {
  measureConflictFor,
  publishableMeasure,
  withPublicationMeasures,
} from './measureAvailability.js';
import {
  isAlwaysOptionalRefinementId,
  resolveApplicabilityClass,
} from './interventionChecklist.js';
import { isSurveyDebtStep } from './sessionMeasures.js';
import { sampleModeForMeasureId } from './sampleStrategy.js';

export const VALIDATION_RULESET_ID = 'NT-ASB-VALIDACAO-001';
export const VALIDATION_RULESET_VERSION = '2.0';
export const CANONICAL_MEASUREMENT_RULE_VERSION = 'NT-ASB-GEO-2.0';
export const LEGACY_REPEAT_CRITERION_MM = DEFAULT_TOLERANCE_MM;

/** @typedef {'clearance'|'obstacle_extent'|'geometric_deviation'|'position'|'qualitative'|'other'} GeometricRole */
/** @typedef {'pass'|'fail'|'warn'|'insufficient_data'|'not_applicable'|'geometric_mismatch'} RuleStatus */
/** @typedef {'in_progress'|'closed'} CollectionState */
/** @typedef {'draft'|'frozen'|'superseded'} DocumentState */
/** @typedef {'not_run'|'incomplete'|'inconsistencies'|'consistent_on_executed'|'ok_with_advisories'|'ok'} VerificationState */
/** @typedef {'not_done'|'reviewed_with_restrictions'|'approved_for_declared_purpose'} TechnicalReviewState */
/** @typedef {'mean'|'median'|'justified_selection'|'unknown'|'summary_only'} AdoptionMethod */
/** @typedef {'not_evaluated'|'evaluated'} UncertaintyStatus */

export const GEOMETRIC_ROLES = /** @type {const} */ ([
  'clearance',
  'obstacle_extent',
  'geometric_deviation',
  'position',
  'qualitative',
  'other',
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
  // Informação qualitativa semântica (§5.2): função de ponto elétrico / nota categórica.
  if (/(?:^|::|_)electrical_(?:\d+_)?function$/.test(id)) return 'qualitative';
  // Desvios geométricos (§5.2): prumo, planicidade em malha, regularidade local e nível.
  if (
    isPlumbDeviationMeasureId(id) ||
    /(?:^|::|_)plumb$/.test(id) ||
    /delta_x$/.test(id) ||
    /(?:^|::|_)flatness_\d+(?:_\d+)?$/.test(id) ||
    /(?:^|::|_)(?:surface_regularity|support_level)$/.test(id) ||
    /^level_/.test(id) ||
    /ceiling_slope/.test(id)
  ) {
    return 'geometric_deviation';
  }
  // Distância à parede de referência: o vão livre é o mínimo, não a ocupação.
  if (/beam_.*_to_wall$/.test(id)) return 'clearance';
  // Vão sob o rebaixo e cantos da face inferior, antes de /ceiling_drop/.
  if (/height_useful$/.test(id) || /underside_corner_[1-4]$/.test(id)) return 'clearance';
  // Início do trecho: posição. O extremo conservador desse id é o mínimo.
  if (/ceiling_drop_start$/.test(id)) return 'position';
  if (/pillar_.*_to_wall(?:_[a-z])?$/.test(id) || /shaft_.*_to_corner$/.test(id))
    return 'clearance';
  // Coordenadas X/Y de aberturas, obstáculos e pontos de tubulação/pia são posições (§5.2).
  if (
    /(?:^|::|_)(?:opening|obstacle)_\d+_(?:x|y|bottom|sill)$/.test(id) ||
    /pipe_pt_\d+_(?:x|y|z)$/.test(id) ||
    /(?:^|::|_)(?:bowl|trap|pipe|support)_(?:x|y)$/.test(id)
  ) {
    return 'position';
  }
  if (
    /(?:^|::|_)retraction_(?:left|right)$/.test(id) ||
    /^(?:pro_)?curtain_\d+_side_(?:left|right)$/.test(id)
  ) {
    return 'clearance';
  }
  // Posicionamento 3D explícito e offsets ao longo da parede prevalecem antes de prefixos de obstáculo.
  if (
    /_position_[xyz]$/.test(id) ||
    /(?:door|window)_\d+_to_corner$/.test(id) ||
    /^rug_\d+_to_wall$/.test(id) ||
    /^pro_.*_(?:offset|end_offset)$/.test(id)
  ) {
    return 'position';
  }
  // Ocupação que o teste genérico de vão classificaria pelo mínimo.
  if (
    /ac_unit_.*_(?:width|depth|height)$/.test(id) ||
    /shaft_.*_(?:width|depth|height)$/.test(id) ||
    /threshold_.*_(?:height|depth)$/.test(id) ||
    /^table_\d+_(?:width|depth|height|length)$/.test(id) ||
    /^rug_\d+_thickness$/.test(id) ||
    /^pro_pillar_\d+_(?:width|depth|height)$/.test(id) ||
    /baseboard_(?:\d+_)?height$/.test(id) ||
    /cornice_.*_(?:drop|projection)$/.test(id) ||
    /(?:^|::|_)opening_\d+_projection$/.test(id)
  )
    return 'obstacle_extent';
  if (
    /baseboard_.*(?:depth|thickness|projection)/.test(id) ||
    /_baseboard_depth$/.test(id) ||
    /obstacle_.*(?:width|height|depth|projection)/.test(id) ||
    /electrical_(?:\d+_)?plate(?:_width|_height|_depth|_projection)?$/.test(id) ||
    /(?:outlet|switch)_\d+_plate_(?:width|height|depth)$/.test(id) ||
    /pipe_pt_\d+_(?:width|depth|diameter)$/.test(id) ||
    /(?:pipe|trap|bowl|support)_(?:width|depth|diameter)$/.test(id) ||
    /pillar_.*(?:width|depth)/.test(id) ||
    /beam_/.test(id) ||
    /ceiling_drop/.test(id)
  )
    return 'obstacle_extent';
  if (
    /pro_ceiling_panel_\d+_(?:length|width|height)$/.test(id) ||
    /(?:^|::|_)stone_underside(?:_\d+)?$/.test(id) ||
    /pro_sink_\d+_stone_.*_underside$/.test(id) ||
    /basin_.*_(?:inner|cutout)_/.test(id) ||
    /^ceiling_(?:center|corner|wall_mid|height)/.test(id)
  )
    return 'clearance';
  // Corpo, projeção, largura externa e espessura de arremate: o extremo
  // conservador é o máximo. O vão do fogão/lavadora e o comprimento/altura do
  // guarda-corpo continuam no teste de vão, mais abaixo.
  if (
    /hood_\d+_(?:width|depth)$/.test(id) ||
    /fridge_\d+_(?:width|depth|height)$/.test(id) ||
    /panel_\d+_(?:width|height|depth)$/.test(id) ||
    /pro_electrical_panel_\d+_(?:width|height|depth)$/.test(id) ||
    /pro_(?:outlet|switch|water_point|gas_point|drain_point|drain|gas_valve|water_valve|water_tap|other)_\d+_(?:width|height|depth|diameter)$/.test(
      id
    ) ||
    /(?:drain|gas_valve|water_valve|water_tap|other)_\d+_(?:width|depth|diameter)$/.test(id) ||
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
 * Referência conservadora pelo papel geométrico (§5.2 / R05).
 * @param {{ id?: string, reading1?: number|null, reading2?: number|null, reading3?: number|null, minMm?: number|null, maxMm?: number|null, asBuiltMm?: number|null, safeMm?: number|null, plumbDirection?: string|null, pointFunction?: string|null }} entry
 * @param {GeometricRole} [role]
 * @returns {{
 *   kind: 'min_observed'|'max_observed'|'max_magnitude'|'semantic'|'none',
 *   valueMm: number|null,
 *   signedExtremeMm?: number|null,
 *   minObservedMm?: number|null,
 *   maxObservedMm?: number|null,
 *   direction?: string|null,
 *   qualitativeValue?: string|null,
 *   quantizedIntMm?: number|null,
 *   label: string,
 * }}
 */
export function conservativeReferenceMm(entry, role) {
  const resolvedRole = role || geometricRoleForMeasureId(entry?.id);
  const readings = [entry?.reading1, entry?.reading2, entry?.reading3].filter(
    (v) => typeof v === 'number' && Number.isFinite(v)
  );
  const minMm = readings.length ? Math.min(...readings) : finiteMm(entry?.minMm);
  const maxMm = readings.length ? Math.max(...readings) : finiteMm(entry?.maxMm);
  const asBuilt = finiteMm(entry?.asBuiltMm);

  if (resolvedRole === 'qualitative') {
    const fn =
      typeof entry?.pointFunction === 'string' && entry.pointFunction.trim()
        ? entry.pointFunction.trim()
        : null;
    return {
      kind: 'semantic',
      valueMm: null,
      qualitativeValue: fn,
      quantizedIntMm: null,
      label: fn
        ? fn === 'unidentified'
          ? 'função não identificada (pendente de confirmação)'
          : `função registrada: ${fn}`
        : 'informação qualitativa ausente',
    };
  }

  if (resolvedRole === 'geometric_deviation') {
    const candidates = readings.length
      ? readings
      : [minMm, maxMm, asBuilt].filter((v) => v != null);
    if (!candidates.length) {
      return {
        kind: 'max_magnitude',
        valueMm: null,
        signedExtremeMm: null,
        minObservedMm: null,
        maxObservedMm: null,
        direction: entry?.plumbDirection || 'unknown',
        quantizedIntMm: null,
        label: 'maior magnitude observada (não coletada)',
      };
    }
    let worst = candidates[0];
    for (const val of candidates) {
      if (Math.abs(val) > Math.abs(worst)) worst = val;
    }
    const maxMag = Math.abs(worst);
    const dir =
      entry?.plumbDirection && entry.plumbDirection !== 'unknown'
        ? entry.plumbDirection
        : worst < 0
          ? 'in'
          : 'unknown';
    return {
      kind: 'max_magnitude',
      valueMm: maxMag,
      signedExtremeMm: worst,
      minObservedMm: minMm,
      maxObservedMm: maxMm,
      direction: dir,
      quantizedIntMm: quantizeConservativeMm(maxMag, 'geometric_deviation', 1),
      label: 'maior magnitude observada',
    };
  }

  if (resolvedRole === 'obstacle_extent') {
    const val = maxMm ?? asBuilt;
    return {
      kind: 'max_observed',
      valueMm: val,
      minObservedMm: minMm,
      maxObservedMm: maxMm,
      quantizedIntMm: val != null ? quantizeConservativeMm(val, 'obstacle_extent', 1) : null,
      label: 'máximo observado',
    };
  }
  if (
    resolvedRole === 'clearance' ||
    (resolvedRole === 'position' && /ceiling_drop_start$/.test(String(entry?.id || '')))
  ) {
    const val = minMm ?? asBuilt;
    return {
      kind: 'min_observed',
      valueMm: val,
      minObservedMm: minMm,
      maxObservedMm: maxMm,
      quantizedIntMm: val != null ? quantizeConservativeMm(val, 'clearance', 1) : null,
      label: 'mínimo observado',
    };
  }
  return {
    kind: 'none',
    valueMm: null,
    minObservedMm: minMm,
    maxObservedMm: maxMm,
    quantizedIntMm: asBuilt != null ? quantizeConservativeMm(asBuilt, resolvedRole, 1) : null,
    label:
      resolvedRole === 'position'
        ? 'posição — valor representativo e faixa de variação (sem extremo unilateral)'
        : 'medição não classificada — nenhuma referência automática sem justificativa',
  };
}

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
  const hasAllThreeReadings = [entry.reading1, entry.reading2, entry.reading3].every(
    (v) => typeof v === 'number' && Number.isFinite(v)
  );
  if ((entry.needsRecollect || entry.status === 'recollect') && !hasAllThreeReadings) {
    return null;
  }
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
  const r1 = entry?.reading1;
  const r2 = /** @type {{ reading2?: unknown }} */ (entry)?.reading2;
  const r3 = /** @type {{ reading3?: unknown }} */ (entry)?.reading3;
  const hasAnyReading =
    (typeof r1 === 'number' && Number.isFinite(r1)) ||
    (typeof r2 === 'number' && Number.isFinite(r2)) ||
    (typeof r3 === 'number' && Number.isFinite(r3));
  const hasSummaryValue =
    (typeof entry?.meanMm === 'number' && Number.isFinite(entry.meanMm)) ||
    (typeof entry?.asBuiltMm === 'number' && Number.isFinite(entry.asBuiltMm));
  const hasPointFn = Boolean(
    typeof (/** @type {{ pointFunction?: unknown }} */ (entry)?.pointFunction) === 'string' &&
    String(/** @type {{ pointFunction?: string }} */ (entry).pointFunction).trim()
  );
  if (!hasAnyReading && !hasSummaryValue && !hasPointFn) {
    return 'unknown';
  }
  const explicit = normalizeAdoptionMethod(entry?.adoptionMethod);
  if (explicit !== 'unknown') return explicit;
  if (entry?.observationLimitation === 'summary_only') return 'summary_only';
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
  const sampleMode =
    entry?.sampleMode === 'spatial' || sampleModeForMeasureId(id) === 'spatial'
      ? 'spatial'
      : 'repeat';
  const amp = observedStats?.spreadMm ?? finiteMm(entry?.spreadMm) ?? amplitudeOf(r1, r2, r3);
  const stdDevMm = observedCount >= 2 ? computeSampleStdDev(observations) : null;
  const stats = {
    n: observedCount,
    meanMm: observedStats?.meanMm ?? finiteMm(entry?.meanMm),
    medianMm: observedStats?.medianMm ?? finiteMm(entry?.medianMm),
    minMm: observedStats?.minMm ?? finiteMm(entry?.minMm),
    maxMm: observedStats?.maxMm ?? finiteMm(entry?.maxMm),
    amplitudeMm: amp,
    stdDevMm,
    stdDevSampleMm: stdDevMm,
    repeatabilityMm: sampleMode === 'repeat' && observedCount >= 2 ? amp : null,
    spatialVariationMm: sampleMode === 'spatial' && observedCount >= 2 ? amp : null,
  };
  const adoptionMethod = adoptionMethodOf(entry);
  const role = entry?.geometricRole
    ? GEOMETRIC_ROLES.includes(entry.geometricRole)
      ? entry.geometricRole
      : geometricRoleForMeasureId(id)
    : geometricRoleForMeasureId(id);
  const pointFunction =
    typeof entry?.pointFunction === 'string' && entry.pointFunction.trim()
      ? entry.pointFunction.trim()
      : null;
  const isUncollectedNumeric =
    observedCount === 0 && limitation === 'missing' && !(role === 'qualitative' && pointFunction);
  const adoptedValueMm = isUncollectedNumeric
    ? null
    : (finiteMm(entry?.adoptedValueMm) ?? finiteMm(entry?.asBuiltMm));
  const effectiveMethod = isUncollectedNumeric
    ? 'unknown'
    : role === 'qualitative' && pointFunction
      ? 'justified_selection'
      : adoptionMethod;
  const adoptionReason = isUncollectedNumeric
    ? null
    : typeof entry?.adoptionReason === 'string' && entry.adoptionReason.trim()
      ? entry.adoptionReason
      : role === 'qualitative' && pointFunction
        ? 'informação qualitativa registrada em campo'
        : effectiveMethod === 'median'
          ? entry?.usedMedianForOutlier
            ? 'mediana robusta adotada por proteção contra leitura atípica isolada na tripla; referência conservadora de vão/folga usa o mínimo observado'
            : 'mediana adotada conforme regra de consenso'
          : effectiveMethod === 'mean'
            ? 'média aritmética da tripla homogênea (amplitude dentro do critério); referência conservadora segue o papel geométrico'
            : effectiveMethod === 'summary_only'
              ? 'valor resumo importado sem leituras individuais'
              : effectiveMethod === 'justified_selection'
                ? 'seleção técnica justificada'
                : null;
  return {
    measurementId: id,
    observations,
    observedCount,
    sampleMode,
    limitation: role === 'qualitative' && pointFunction ? null : limitation,
    missingReason: role === 'qualitative' && pointFunction ? null : missingReason,
    stats,
    adoptedValueMm,
    qualitativeValue: pointFunction,
    adoptionMethod: effectiveMethod,
    adoptionReason,
    geometricRole: role,
    conservative: conservativeReferenceMm({ ...(entry || {}), id }, role),
    legacySafeMm: finiteMm(entry?.safeMm),
    uncertaintyStatus: uncertaintyStatusOf(entry),
    spreadException: normalizeSpreadException(entry?.spreadException, entry),
    projectDerivation:
      entry?.projectDerivation && typeof entry.projectDerivation === 'object'
        ? entry.projectDerivation
        : null,
    ruleVersion: CANONICAL_MEASUREMENT_RULE_VERSION,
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
  if (named && instrument != null && repeat != null && reference != null) {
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
  const declaredAcc = finiteMm(entry?.instrumentDeclaredAccuracyMm);
  if (declaredAcc != null && declaredAcc > 0 && layers.observedCount >= 1) {
    const resMm = finiteMm(entry?.instrumentResolutionMm) ?? 0;
    const uAcc = declaredAcc / Math.sqrt(3);
    const uRes = resMm > 0 ? resMm / (2 * Math.sqrt(3)) : 0;
    const uInst = Math.sqrt(uAcc * uAcc + uRes * uRes);
    const uRep =
      entry?.sampleMode !== 'spatial' &&
      layers.observedCount >= 2 &&
      typeof layers.stats.stdDevMm === 'number'
        ? layers.stats.stdDevMm / Math.sqrt(layers.observedCount)
        : 0;
    const combinedUncertaintyMm = roundMm(Math.sqrt(uInst * uInst + uRep * uRep));
    return {
      amplitudeMm: amplitude,
      uncertaintyStatus: 'evaluated',
      combinedUncertaintyMm,
      instrumentUncertaintyMm: roundMm(uInst),
      repeatUncertaintyMm: roundMm(uRep),
      referenceUncertaintyMm: 0,
      grade: precisionGrade(combinedUncertaintyMm),
      label: `±${combinedUncertaintyMm} mm`,
      note: 'Incerteza combinada estimada a partir da exatidão/resolução declarada do instrumento (GUM Tipo B) e repetibilidade amostral (Tipo A).',
    };
  }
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
  if (layers.sampleMode === 'spatial') status = 'not_applicable';
  else if (layers.limitation === 'summary_only' || layers.observedCount < 3)
    status = 'insufficient_data';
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
    resolveEffectivePlumbSpanMm(measure, {
      measureId: idStr,
      session: opts.session,
      baseHeightMm: opts.baseHeightMm,
    }) ?? (publication.applies && !/^target_/.test(idStr) ? finiteMm(publication.heightMm) : null);
  const baseHeightMm = ownPlumbHeight;
  const rejectedForRecollect = Boolean(
    measure?.needsRecollect ||
    measure?.status === 'recollect' ||
    measure?.notApplicable ||
    measure?.status === 'absent' ||
    measure?.measureLater ||
    measure?.status === 'later' ||
    measure?.status === 'unmeasured'
  );
  const recordedMm = rejectedForRecollect
    ? null
    : (finiteMm(measure?.asBuiltMm) ?? finiteMm(measure?.reading1));
  const cons = rejectedForRecollect
    ? { valueMm: null }
    : conservativeReferenceMm({ ...(measure || {}), id: idStr }, 'geometric_deviation');
  const maxMagnitudeMm = cons.valueMm ?? (recordedMm != null ? Math.abs(recordedMm) : null);
  const directionKnown = Boolean(direction && direction !== 'unknown');
  const missingContext = [];
  if (!directionKnown) missingContext.push('direção');
  if (!(baseHeightMm > 0)) missingContext.push('altura-base');
  const hasGeometry = missingContext.length === 0;
  /** @type {RuleStatus} */
  const status =
    recordedMm == null ? 'insufficient_data' : hasGeometry ? 'pass' : 'insufficient_data';
  const plumbCalc =
    hasGeometry && maxMagnitudeMm != null ? computeWallPlumb(maxMagnitudeMm, baseHeightMm) : null;
  const contextMessage = hasGeometry
    ? 'Contexto de prumo suficiente para derivar Δz/H.'
    : directionKnown
      ? 'Desaprumo: falta registrar altura-base opcional do vão medido para cálculo angular (Δz/H). O valor medido e a direção permanecem registrados.'
      : `Desaprumo: falta registrar ${missingContext.join(' e ')} para calcular a inclinação. O valor medido permanece registrado.`;
  return {
    ...ruleResult({
      ruleId: 'plumb_context',
      inputIds: [id || 'plumb'],
      assumptions: ['desaprumo_exige_direcao_e_altura_base'],
      status,
      severity: 'info',
      criterion: 'elemento, eixo, sinal/direção, pontos e H',
      criterionSource: 'NT-ASB-VALIDACAO-001 R08',
      message: contextMessage,
      nextAction: hasGeometry
        ? null
        : directionKnown
          ? 'registrar_altura_base_opcional'
          : 'registrar_direcao_e_altura_base',
    }),
    applicabilityClass: 'optional',
    recordedMm,
    maxMagnitudeMm,
    direction: direction || 'unknown',
    positionXMm: finiteMm(measure?.plumbPositionXMm),
    startHeightMm: finiteMm(measure?.plumbStartHeightMm),
    endHeightMm: finiteMm(measure?.plumbEndHeightMm),
    baseHeightMm,
    dependentsPending: !hasGeometry,
    subtractedFromWidthMm: null,
    mmPerM: plumbCalc?.mmPerMPrecise ?? plumbCalc?.mmPerM ?? null,
    percent: plumbCalc?.percentPrecise ?? plumbCalc?.percent ?? null,
    degrees: plumbCalc?.degreesPrecise ?? plumbCalc?.degrees ?? null,
    publicationText:
      hasGeometry && recordedMm != null && plumbCalc
        ? `Desvio representativo ${recordedMm} mm (máx. ${maxMagnitudeMm} mm) · ${plumbCalc.mmPerMPrecise ?? plumbCalc.mmPerM} mm/m (${plumbCalc.percentPrecise ?? plumbCalc.percent}% · ${plumbCalc.degreesPrecise ?? plumbCalc.degrees}°)`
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
  const projectsById = new Map(
    (Array.isArray(session?.surveyProjects) ? session.surveyProjects : []).map((p) => [p.id, p])
  );
  const activeProj = activeSurveyProject(session);
  if (activeProj?.id && !projectsById.has(activeProj.id)) {
    projectsById.set(activeProj.id, activeProj);
  }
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

    const targetMatch = /^target_([A-Za-z0-9_-]+)(?:::|_)(.+)$/.exec(id);
    if (targetMatch) {
      const projId = targetMatch[1];
      const field = targetMatch[2];
      const proj = projectsById.get(projId) || activeProj;
      const projKind = proj?.kind || '';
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
  const measures =
    session?.measures && typeof session.measures === 'object' ? session.measures : {};
  const scope = normalizeSurveyScope(session?.surveyScope);
  const hasRecordedSignal = (m) =>
    Boolean(
      m &&
      !m.notApplicable &&
      !['absent', 'later'].includes(m.status) &&
      (m.asBuiltMm != null || m.reading1 != null || m.reading2 != null || m.reading3 != null)
    );
  const diagonals = Object.entries(measures).filter(
    ([id, m]) => /diagonal/.test(id) && hasRecordedSignal(m)
  );
  const plumbs = Object.entries(measures).filter(
    ([id, m]) => (/plumb/.test(id) || /delta_x$/.test(id)) && hasRecordedSignal(m)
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
 * Avaliação rastreável da conformidade com identificação da referência (§7.4).
 * Nunca atribui caráter normativo a limites arbitrários.
 * @param {object|null|undefined} entry
 * @param {string} measureId
 * @param {object|null|undefined} session
 */
export function evaluateConformityReference(entry, measureId, session) {
  const id = String(measureId || entry?.id || '');
  const asBuilt = finiteMm(entry?.asBuiltMm);
  const designMm = finiteMm(entry?.designMm);
  const settings =
    session?.settings && typeof session.settings === 'object' ? session.settings : {};
  const designTol = finiteMm(settings.designToleranceMm) ?? 5;
  const uncertainty = evaluateUncertainty(entry || {});
  const uConsidered = uncertainty.uncertaintyStatus === 'evaluated';

  // 1. Requisito explícito de projeto (cota nominal designMm informada).
  if (designMm != null) {
    const designCmp = computeDesignDelta(entry, designTol);
    if (!designCmp.comparable) {
      if (designCmp.faceMismatch) {
        return {
          status: 'not_evaluated',
          limitMm: designTol,
          nominalMm: designMm,
          deltaMm: null,
          faceMismatch: true,
          source: 'Requisito nominal de projeto informado pelo usuário',
          sourceKind: 'project_requirement',
          applicability: 'Comparação bloqueada por incompatibilidade de face (Lint vs Lext)',
          method: 'Faces medidas e de projeto devem coincidir (Int vs Ext)',
          uncertaintyConsidered: uConsidered,
          labelPtBr: 'Conformidade não avaliada (faces Lint/Lext incompatíveis)',
        };
      }
      return {
        status: 'not_evaluated',
        limitMm: designTol,
        nominalMm: designMm,
        deltaMm: null,
        source: 'Requisito nominal de projeto informado pelo usuário',
        sourceKind: 'project_requirement',
        applicability:
          'Comparação direta entre cota nominal de projeto e valor representativo medido',
        method: `|asBuilt − design| ≤ ${designTol} mm`,
        uncertaintyConsidered: uConsidered,
        labelPtBr: 'Conformidade não avaliada (sem medição concluída)',
      };
    }
    const deltaMm = designCmp.deltaMm ?? roundMm((asBuilt ?? 0) - designMm);
    const within = !designCmp.exceedsTolerance;
    return {
      status: within ? 'conformant' : 'out_of_reference',
      limitMm: designTol,
      nominalMm: designMm,
      deltaMm,
      source: 'Requisito nominal de projeto informado pelo usuário',
      sourceKind: 'project_requirement',
      applicability: 'Tolerância de projeto configurada na sessão',
      method: `|${asBuilt} − ${designMm}| = ${Math.abs(deltaMm)} mm vs ±${designTol} mm`,
      uncertaintyConsidered: uConsidered,
      labelPtBr: within
        ? `Conforme ao projeto (Δ ${deltaMm >= 0 ? '+' : ''}${deltaMm} mm)`
        : `Fora da tolerância de projeto (Δ ${deltaMm >= 0 ? '+' : ''}${deltaMm} mm; ref. ±${designTol} mm)`,
    };
  }

  // 2. Desvio de prumo: referência prática as-built para marcenaria/interiores (≤ 5 mm/m e ≤ 15 mm).
  if (isPlumbDeviationMeasureId(id) || /(?:^|::|_)plumb$/.test(id) || /delta_x$/.test(id)) {
    const cons = conservativeReferenceMm({ ...(entry || {}), id }, 'geometric_deviation');
    const maxMag = cons.valueMm ?? (asBuilt != null ? Math.abs(asBuilt) : null);
    if (maxMag == null) {
      return {
        status: 'not_evaluated',
        limitMm: WALL_PLUMB_LIMIT_ABS_MM,
        limitRateMmPerM: WALL_PLUMB_LIMIT_MM_PER_M,
        source:
          'Referência prática de as-built para marcenaria/interiores (não constitui reprovação de medição)',
        sourceKind: 'practice_reference',
        applicability: 'Verticalidade da face / parede existente',
        method: `Magnitude ≤ ${WALL_PLUMB_LIMIT_ABS_MM} mm e inclinação ≤ ${WALL_PLUMB_LIMIT_MM_PER_M} mm/m (quando H conhecido)`,
        uncertaintyConsidered: uConsidered,
        labelPtBr: 'Conformidade não avaliada',
      };
    }
    const pub = evaluatePlumbPublication(entry, { measureId: id, session });
    const exceedsAbs = maxMag > WALL_PLUMB_LIMIT_ABS_MM;
    const exceedsRate = Boolean(pub.result?.exceedsMmPerM);
    const out = exceedsAbs || exceedsRate;
    const observedRate = pub.result?.mmPerMPrecise ?? pub.result?.mmPerM ?? null;
    return {
      status: out ? 'out_of_reference' : 'conformant',
      limitMm: WALL_PLUMB_LIMIT_ABS_MM,
      limitRateMmPerM: WALL_PLUMB_LIMIT_MM_PER_M,
      observedMaxMm: maxMag,
      observedRateMmPerM: observedRate,
      source: `Referência prática as-built para marcenaria (≤ ${WALL_PLUMB_LIMIT_MM_PER_M} mm/m e ≤ ${WALL_PLUMB_LIMIT_ABS_MM} mm por pano)`,
      sourceKind: 'practice_reference',
      applicability: 'Diagnóstico geométrico de desaprumo para compensação na marcenaria',
      method:
        pub.heightMm != null
          ? `Magnitude máx. ${maxMag} mm e taxa ${observedRate} mm/m vs ref. ${WALL_PLUMB_LIMIT_ABS_MM} mm / ${WALL_PLUMB_LIMIT_MM_PER_M} mm/m`
          : `Magnitude máx. ${maxMag} mm vs referência prática de ${WALL_PLUMB_LIMIT_ABS_MM} mm (taxa mm/m pendente de H efetivo)`,
      uncertaintyConsidered: uConsidered,
      labelPtBr: out
        ? exceedsAbs
          ? `Fora da referência prática (${maxMag} mm > ${WALL_PLUMB_LIMIT_ABS_MM} mm)`
          : `Fora da referência prática (${observedRate} mm/m > ${WALL_PLUMB_LIMIT_MM_PER_M} mm/m)`
        : `Dentro da referência prática (≤ ${WALL_PLUMB_LIMIT_ABS_MM} mm / ≤ ${WALL_PLUMB_LIMIT_MM_PER_M} mm/m)`,
    };
  }

  // 3. Sem referência dimensional aplicável (§6.3: no_reference).
  // Portas residenciais existentes (600/700/800 mm) são dimensões as-built descritivas e
  // não devem ser sinalizadas como erro de conformidade sem cota de projeto explícita.
  return {
    status: 'no_reference',
    limitMm: null,
    source: null,
    sourceKind: null,
    applicability: 'Medição as-built descritiva sem limite nominal externo cadastrado',
    method: null,
    uncertaintyConsidered: false,
    labelPtBr: 'Sem referência externa',
  };
}

/**
 * Gera explicação determinística transparente dos cálculos (§29).
 * Derivada exclusivamente da regra executada, sem uso de IA.
 * @param {object} resolved
 */
export function buildCalculationExplanation(resolved) {
  const roleLabels = {
    clearance: 'Espaço / vão disponível',
    obstacle_extent: 'Dimensão / projeção de obstáculo',
    geometric_deviation: 'Desvio geométrico',
    position: 'Coordenada de posição',
    qualitative: 'Informação qualitativa',
    other: 'Medição não classificada',
  };
  const roleLabel = roleLabels[resolved.geometricRole] || resolved.geometricRole;
  const rawList = (resolved.observations?.rawReadingsMm || []).filter((v) => v != null);
  const obsText = rawList.length
    ? `${rawList.join(', ')} mm`
    : resolved.representative?.qualitativeValue
      ? resolved.representative.qualitativeValue === 'unidentified'
        ? 'Não identificada (registrada em campo)'
        : resolved.representative.qualitativeValue
      : 'Nenhuma observação numérica registrada';

  let ruleText = 'Sem referência conservadora automática aplicável.';
  if (resolved.geometricRole === 'clearance') {
    ruleText =
      'Esta medida representa um espaço disponível. Foi adotado o menor valor observado como referência conservadora para evitar interferência na montagem.';
  } else if (resolved.geometricRole === 'obstacle_extent') {
    ruleText =
      'Esta medida representa a dimensão ou projeção de um obstáculo. Foi adotado o maior valor observado como referência conservadora de ocupação.';
  } else if (resolved.geometricRole === 'geometric_deviation') {
    ruleText =
      'Esta medida representa um desvio geométrico. Foi adotada a maior magnitude observada, preservando extremos e direção quando registrados.';
  } else if (resolved.geometricRole === 'position') {
    ruleText =
      'Esta medida representa uma coordenada de posição. Utiliza-se o valor representativo acompanhado da faixa de variação observada.';
  } else if (resolved.geometricRole === 'qualitative') {
    ruleText =
      'Esta medida registra uma informação qualitativa submetida a validação semântica (campos vazios permanecem pendentes).';
  }

  const methodMap = {
    mean: 'Média aritmética das observações',
    median: 'Mediana (proteção contra leitura discrepante / outlier)',
    justified_selection: 'Seleção / registro justificado',
    summary_only: 'Valor resumido importado (leituras brutas ausentes)',
    unknown: 'Critério não aplicável / pendente',
  };

  return {
    roleLabel,
    ruleApplied: ruleText,
    observationsText: obsText,
    representativeMethodText:
      methodMap[resolved.representative?.method || 'unknown'] || 'Não avaliado',
    conservativeValueMm: resolved.conservative?.valueMm ?? null,
    conservativeLabel: resolved.conservative?.label || '—',
    uncertaintyText: resolved.uncertainty?.label || 'incerteza não avaliada',
    limitations: resolved.limitations || [],
  };
}

/**
 * Fonte Canônica Única de Interpretação de Medições (§4, §5, §6, §7, §8, §29).
 * Todos os consumidores (UI de coleta, UI de revisão, diagnóstico, CSV, PDF,
 * desenhos, zonas/lista de corte e CAD JSON) devem consumir esta resolução.
 *
 * @param {object|null|undefined} session
 * @param {string} measureId
 * @param {{ id?: string, title?: string, required?: boolean, dispensed?: boolean, resolvedRequirement?: string|null, collectionTier?: string|null, reason?: string|null, stale?: boolean, blocksNa?: boolean }|null} [step]
 */
export function resolveCanonicalMeasurement(session, measureId, step = null) {
  const pubSession = session ? withPublicationMeasures(session) : null;
  const id = String(measureId || step?.id || '');
  const rawEntry = session?.measures?.[id] || null;
  const entry = pubSession?.measures?.[id] || null;
  const conflict = session ? measureConflictFor(session, id) : null;
  const layers = measureLayerView(entry, id);
  const uncertainty = evaluateUncertainty(entry || {});
  const conformity = evaluateConformityReference(entry, id, pubSession || session);
  const role = layers.geometricRole;
  const stepTitle =
    (rawEntry && typeof rawEntry.customLabel === 'string' && rawEntry.customLabel.trim()) ||
    step?.title ||
    id;

  const applicabilityRaw = step?.resolvedRequirement || step?.collectionTier || null;
  const applicabilityClass = isAlwaysOptionalRefinementId(id)
    ? 'optional'
    : !step
      ? isSurveyDebtStep(session, id)
        ? 'mandatory'
        : 'optional'
      : applicabilityRaw || step.required !== undefined
        ? resolveApplicabilityClass(step).classification
        : isSurveyDebtStep(session, id)
          ? 'mandatory'
          : 'recommended';
  const dispensed = applicabilityClass === 'not_applicable';
  const stale = step?.stale === true;
  const blocksNa = step?.blocksNa === true;

  // 1. Dimensão Coleta (§6.2).
  /** @type {'pending'|'not_collected'|'collected'|'partially_collected'|'not_applicable'|'unmeasured'|'deferred'} */
  let collectionStatus = 'pending';
  /** @type {string|null} */
  let missingStateDetail = 'not_yet_collected';

  if (dispensed) {
    collectionStatus = 'not_applicable';
    missingStateDetail = 'not_applicable';
  } else if (conflict) {
    collectionStatus = 'partially_collected';
    missingStateDetail = 'invalid_measurement';
  } else if (rawEntry?.status === 'unmeasured') {
    collectionStatus = 'unmeasured';
    const reasonText = String(rawEntry.unmeasuredReason || '').toLowerCase();
    missingStateDetail = /inacess|bloquead|móvel|movel|fechad/.test(reasonText)
      ? 'temporarily_inaccessible'
      : 'impossible_to_measure';
  } else if (rawEntry?.measureLater || rawEntry?.status === 'later') {
    collectionStatus = 'deferred';
    missingStateDetail = 'not_yet_collected';
  } else if (rawEntry?.notApplicable || rawEntry?.status === 'absent') {
    if (blocksNa) {
      collectionStatus = 'pending';
      missingStateDetail = 'invalid_measurement';
    } else {
      collectionStatus = 'not_applicable';
      missingStateDetail = 'not_applicable';
    }
  } else if (rawEntry?.needsRecollect || rawEntry?.status === 'recollect') {
    collectionStatus = 'partially_collected';
    missingStateDetail = 'recollection_needed';
  } else if (role === 'qualitative') {
    const fn = layers.qualitativeValue;
    if (!fn) {
      missingStateDetail = 'unknown_information';
    } else if (fn === 'unidentified') {
      collectionStatus = 'partially_collected';
      missingStateDetail = 'unknown_information';
    } else {
      collectionStatus = 'collected';
      missingStateDetail = null;
    }
  } else if (layers.adoptedValueMm != null && !stale) {
    collectionStatus = 'collected';
    missingStateDetail = null;
  } else if (layers.adoptedValueMm != null && stale) {
    collectionStatus = 'partially_collected';
    missingStateDetail = 'recollection_needed';
  } else if (layers.observedCount > 0) {
    collectionStatus = 'partially_collected';
    missingStateDetail = 'not_yet_collected';
  }
  if (
    collectionStatus === 'pending' &&
    !blocksNa &&
    (applicabilityClass === 'recommended' || applicabilityClass === 'optional') &&
    (step || isAlwaysOptionalRefinementId(id))
  ) {
    collectionStatus = 'not_collected';
  }

  // 2. Dimensão Qualidade Metrológica (§6.2): not_evaluated | acceptable | inconsistent | requires_recollection | not_applicable
  /** @type {'not_evaluated'|'acceptable'|'inconsistent'|'requires_recollection'|'not_applicable'} */
  let metrologicalStatus;
  if (collectionStatus === 'not_applicable' || role === 'qualitative') {
    metrologicalStatus = role === 'qualitative' ? 'not_applicable' : 'not_evaluated';
  } else if (conflict || rawEntry?.evidenceIssues?.length) {
    metrologicalStatus = 'inconsistent';
  } else if (
    rawEntry?.needsRecollect ||
    rawEntry?.status === 'recollect' ||
    (stale && collectionStatus === 'partially_collected')
  ) {
    metrologicalStatus = 'requires_recollection';
  } else if (rawEntry?.spreadAccepted || rawEntry?.repeatRuleStatus === 'fail') {
    metrologicalStatus = 'inconsistent';
  } else if (
    collectionStatus === 'collected' &&
    layers.sampleMode === 'repeat' &&
    layers.observedCount === 3 &&
    Boolean(entry?.instrument) &&
    Boolean(entry?.acquisitionCriterion?.instrument)
  ) {
    const repeatEval = evaluateRepeatRule(entry, {
      criterionMm: resolveSpreadToleranceMm(
        session?.toleranceMm ?? LEGACY_REPEAT_CRITERION_MM,
        entry?.instrument
      ),
    });
    metrologicalStatus = repeatEval.status === 'pass' ? 'acceptable' : 'inconsistent';
  } else {
    metrologicalStatus = 'not_evaluated';
  }

  // 3. Dimensão Conformidade (§6.2): not_evaluated | no_reference | conformant | out_of_reference
  const conformityStatus =
    collectionStatus === 'collected' || collectionStatus === 'partially_collected'
      ? conformity.status
      : 'not_evaluated';

  // 4. Dimensão Revisão Técnica (§6.2 / HF-03): pending | reviewed | approved | rejected | advisory
  /** @type {'pending'|'reviewed'|'approved'|'rejected'|'advisory'} */
  let technicalReviewStatus = 'pending';
  if (conflict) {
    technicalReviewStatus = 'rejected';
  } else if (metrologicalStatus === 'requires_recollection') {
    technicalReviewStatus = applicabilityClass === 'optional' ? 'advisory' : 'rejected';
  } else if (session?.technicalReviewStatus === 'approved_for_declared_purpose') {
    technicalReviewStatus = 'approved';
  } else if (session?.technicalReviewStatus === 'reviewed_with_restrictions') {
    technicalReviewStatus = 'reviewed';
  }

  // 5. Dimensão Aptidão para Finalidade (§6.2): not_evaluated | insufficient | conditional | apt
  /** @type {'not_evaluated'|'insufficient'|'conditional'|'apt'} */
  let purposeAptitudeStatus = 'not_evaluated';
  if (collectionStatus === 'not_applicable') {
    purposeAptitudeStatus = 'apt';
  } else if (
    collectionStatus === 'pending' ||
    collectionStatus === 'unmeasured' ||
    collectionStatus === 'deferred' ||
    metrologicalStatus === 'requires_recollection' ||
    conflict
  ) {
    purposeAptitudeStatus =
      applicabilityClass === 'optional' ||
      applicabilityClass === 'recommended' ||
      (step?.required === false && !dispensed)
        ? 'not_evaluated'
        : 'insufficient';
  } else if (
    collectionStatus === 'partially_collected' ||
    metrologicalStatus === 'inconsistent' ||
    conformityStatus === 'out_of_reference' ||
    (role === 'geometric_deviation' &&
      (isPlumbDeviationMeasureId(id) || /(?:^|::|_)plumb$/.test(id)) &&
      evaluatePlumbContext(entry || {}, { session, measureId: id }).dependentsPending)
  ) {
    purposeAptitudeStatus = 'conditional';
  } else if (collectionStatus === 'collected') {
    purposeAptitudeStatus = 'apt';
  }

  // Alertas e limitações explícitas
  /** @type {string[]} */
  const alerts = [];
  /** @type {string[]} */
  const limitations = [];
  if (conflict) alerts.push('Conflito de sincronização pendente de resolução.');
  if (rawEntry?.evidenceIssues?.length)
    alerts.push(`Inconsistência metrológica: ${rawEntry.evidenceIssues.join('; ')}.`);
  if (stale) alerts.push('Medição desatualizada após alteração de datum ou método de instalação.');
  if (rawEntry?.spreadAccepted)
    alerts.push(
      'Dispersão acima do critério aceita com restrição; regra de repetição permanece fail.'
    );
  if (conformityStatus === 'out_of_reference' && conformity.labelPtBr) {
    alerts.push(conformity.labelPtBr);
  }
  if (layers.observedCount === 1) {
    limitations.push('Medição única: não permite avaliar repetibilidade.');
  }
  if (layers.stats.amplitudeMm === 0 && layers.observedCount === 3) {
    limitations.push(
      'Amplitude zero isolada descreve repetibilidade nula, sem comprovar exatidão.'
    );
  }
  if (!entry?.instrument && collectionStatus === 'collected' && role !== 'qualitative') {
    limitations.push('Instrumento de medição não declarado.');
  }
  if (
    (isPlumbDeviationMeasureId(id) || /(?:^|::|_)plumb$/.test(id)) &&
    collectionStatus === 'collected'
  ) {
    const plumbCtx = evaluatePlumbContext(entry || {}, { session, measureId: id });
    if (!entry?.plumbDirection || entry.plumbDirection === 'unknown') {
      limitations.push('Direção do desaprumo não registrada.');
    }
    if (plumbCtx.baseHeightMm == null) {
      limitations.push('Comprimento vertical efetivo da referência de prumo não registrado.');
    }
  }
  if (uncertainty.uncertaintyStatus === 'not_evaluated' && role !== 'qualitative') {
    limitations.push('Incerteza de medição não avaliada.');
  }

  // Status consolidado determinístico (§6.4) — compartilhado entre UI, CSV e PDF!
  let consolidatedCode = 'pending';
  let consolidatedLabelPtBr = 'Pendente';
  let technicalEvalLabelPtBr = 'Aguardando coleta';
  /** @type {'ok'|'warn'|'err'|'muted'} */
  let tone = 'muted';

  if (collectionStatus === 'not_collected') {
    consolidatedCode = 'not_collected';
    consolidatedLabelPtBr =
      applicabilityClass === 'optional' ? 'Opcional · não coletada' : 'Recomendada · não coletada';
    technicalEvalLabelPtBr = 'Medição complementar à coleta básica';
  } else if (conflict && !dispensed) {
    consolidatedCode = 'conflict';
    consolidatedLabelPtBr = 'Conflito';
    technicalEvalLabelPtBr = 'Divergência entre revisões — requer decisão';
    tone = 'err';
  } else if (collectionStatus === 'unmeasured') {
    consolidatedCode = 'unmeasured';
    consolidatedLabelPtBr = 'Não medido';
    technicalEvalLabelPtBr = rawEntry?.unmeasuredReason
      ? `Impedido: ${rawEntry.unmeasuredReason}`
      : 'Impossível / inacessível em campo';
    tone = 'warn';
  } else if (collectionStatus === 'not_applicable') {
    consolidatedCode = 'absent';
    consolidatedLabelPtBr =
      dispensed && !rawEntry?.notApplicable ? 'Não aplicável' : 'Ausente / N/A';
    technicalEvalLabelPtBr = step?.reason || 'Não aplicável ao escopo desta intervenção';
    tone = 'muted';
  } else if (collectionStatus === 'deferred') {
    consolidatedCode = 'later';
    consolidatedLabelPtBr = 'Medir depois';
    technicalEvalLabelPtBr = 'Coleta postergada pelo operador';
    tone = 'warn';
  } else if (metrologicalStatus === 'requires_recollection') {
    consolidatedCode = 'recollect';
    if (applicabilityClass === 'optional' && !stale) {
      consolidatedLabelPtBr = 'Opcional · retida (dispersão)';
      technicalEvalLabelPtBr = 'Medida opcional retida por dispersão (informativa, não bloqueante)';
      tone = 'warn';
    } else {
      consolidatedLabelPtBr = stale ? 'Desatualizada (recoletar)' : 'Recoleta necessária';
      technicalEvalLabelPtBr = stale
        ? 'Referência alterada após a medição'
        : 'Dispersão acima da tolerância ou evidência inválida';
      tone = 'err';
    }
  } else if (role === 'qualitative') {
    if (collectionStatus === 'collected') {
      consolidatedCode = 'ok';
      consolidatedLabelPtBr = 'Coletada';
      technicalEvalLabelPtBr = `Confirmada: ${layers.qualitativeValue}`;
      tone = 'ok';
    } else if (collectionStatus === 'partially_collected') {
      consolidatedCode = 'pending_confirmation';
      consolidatedLabelPtBr = 'Pendente de confirmação';
      technicalEvalLabelPtBr = 'Função registrada como não identificada em campo';
      tone = 'warn';
    } else {
      consolidatedCode = 'pending';
      consolidatedLabelPtBr = 'Pendente';
      technicalEvalLabelPtBr = 'Informação ausente ou pendente de confirmação';
      tone = 'muted';
    }
  } else if (collectionStatus === 'collected') {
    consolidatedCode = 'ok';
    if (metrologicalStatus === 'inconsistent') {
      consolidatedLabelPtBr = 'Coletada com ressalva';
      technicalEvalLabelPtBr = rawEntry?.spreadAccepted
        ? 'Spread aceito com restrição metrológica'
        : 'Dispersão acima do critério do instrumento';
      tone = 'warn';
    } else if (conformityStatus === 'out_of_reference') {
      consolidatedLabelPtBr = 'Coletada · Fora da ref.';
      technicalEvalLabelPtBr = conformity.labelPtBr || 'Fora da referência aplicável';
      tone = 'warn';
    } else if (purposeAptitudeStatus === 'conditional') {
      consolidatedLabelPtBr = 'Coletada · Condicional';
      technicalEvalLabelPtBr = limitations[0] || 'Contexto geométrico complementar pendente';
      tone = 'warn';
    } else {
      consolidatedLabelPtBr = 'Coletada';
      technicalEvalLabelPtBr =
        conformityStatus === 'conformant'
          ? conformity.labelPtBr || 'Conforme referência'
          : 'Medição válida (sem limite nominal externo)';
      tone = 'ok';
    }
  } else if (collectionStatus === 'partially_collected') {
    consolidatedCode = 'partial';
    consolidatedLabelPtBr = 'Parcial';
    technicalEvalLabelPtBr = 'Leituras incompletas';
    tone = 'warn';
  }

  const evidenceIds = [
    ...(rawEntry?.attachments || []).map((a) => a?.measurementPhotoId || a?.id).filter(Boolean),
    ...(rawEntry?.evidencePhotoIds || []).filter(Boolean),
    ...(rawEntry?.evidenceLinks || []).map((l) => l?.photoId).filter(Boolean),
    ...(session?.widePhotos || []).filter((p) => p && p.stepId === id && p.id).map((p) => p.id),
  ];
  const uniqueEvidenceIds = [...new Set(evidenceIds)];

  const partialResolved = {
    measurementId: id,
    title: stepTitle,
    geometricRole: role,
    observations: {
      rawReadingsMm: layers.observations,
      observedCount: layers.observedCount,
      sampleMode: layers.sampleMode,
      limitation: layers.limitation,
      missingReason: layers.missingReason,
      instrument: entry?.instrument || rawEntry?.instrument || null,
      instrumentResolutionMm:
        finiteMm(entry?.instrumentResolutionMm) ??
        (entry?.instrument === 'd9' ? 1 : entry?.instrument === 'tape' ? 1 : null),
      instrumentDeclaredAccuracyMm: finiteMm(entry?.instrumentDeclaredAccuracyMm),
      measuredAt: entry?.updatedAt || rawEntry?.updatedAt || null,
      stationMm: finiteMm(entry?.stationMm),
      plumbDirection: entry?.plumbDirection || null,
      plumbBaseHeightMm: resolveEffectivePlumbSpanMm(entry, { measureId: id, session }),
      plumbStartHeightMm: finiteMm(entry?.plumbStartHeightMm),
      plumbEndHeightMm: finiteMm(entry?.plumbEndHeightMm),
      plumbPositionXMm: finiteMm(entry?.plumbPositionXMm),
    },
    statistics: layers.stats,
    representative: {
      valueMm: layers.adoptedValueMm,
      qualitativeValue: layers.qualitativeValue,
      method: layers.adoptionMethod,
      reason: layers.adoptionReason,
    },
    conservative: layers.conservative,
    legacySafeMm: layers.legacySafeMm,
    uncertainty,
    statuses: {
      collection_status: collectionStatus,
      metrological_status: metrologicalStatus,
      conformity_status: conformityStatus,
      technical_review_status: technicalReviewStatus,
      purpose_aptitude_status: purposeAptitudeStatus,
      missing_state: missingStateDetail,
    },
    conformityReference: conformity,
    consolidatedStatus: {
      code: consolidatedCode,
      csvStatus:
        consolidatedCode === 'pending_confirmation'
          ? 'pending_confirmation'
          : consolidatedCode === 'partial'
            ? 'pending'
            : consolidatedCode,
      labelPtBr: consolidatedLabelPtBr,
      technicalEvaluationPtBr: technicalEvalLabelPtBr,
      tone,
    },
    applicability: {
      classification: applicabilityClass,
      rawTier: applicabilityRaw,
      dispensed,
      stale,
      blocksNa,
      justification: step?.reason || null,
    },
    alerts,
    limitations,
    evidenceIds: uniqueEvidenceIds,
    provenance: {
      adoptionMethod: layers.adoptionMethod,
      adoptionReason: layers.adoptionReason,
      ruleVersion: CANONICAL_MEASUREMENT_RULE_VERSION,
      evaluatedRevision:
        session?.frozenRevisionId ||
        session?.evaluationRevisionId ||
        `rev_${session?.surveyRevision || 1}`,
    },
    ruleVersion: CANONICAL_MEASUREMENT_RULE_VERSION,
  };

  return {
    ...partialResolved,
    explanation: buildCalculationExplanation(partialResolved),
  };
}

/**
 * Resolve todas as medições de uma lista de etapas usando a fonte canônica única.
 * @param {object|null|undefined} session
 * @param {Array<object>} [steps]
 */
export function resolveAllCanonicalMeasurements(session, steps = []) {
  const effectiveSteps =
    Array.isArray(steps) && steps.length
      ? steps.filter((s) => !s.kind || s.kind === 'measure')
      : projectSteps(session) ||
        Object.keys(session?.measures || {}).map((id) => ({ id, kind: 'measure', title: id }));
  return effectiveSteps.map((step) => resolveCanonicalMeasurement(session, step.id, step));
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
