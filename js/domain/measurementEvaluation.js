// @ts-check
// @ts-nocheck
import {
  DEFAULT_TOLERANCE_MM,
  computeSampleStdDev,
  computeTripleStats,
  roundMm,
} from './consensus.js';
import { quantizeConservativeMm } from './units.js';
import {
  computeWallPlumb,
  evaluatePlumbPublication,
  isPlumbDeviationMeasureId,
  resolveEffectivePlumbSpanMm,
} from './plumb.js';
import { sinkAssemblyMeasureRole } from './sinkAssembly.js';
import { sampleModeForMeasureId } from './sampleStrategy.js';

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
export function finiteMm(n) {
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
