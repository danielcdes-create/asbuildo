// @ts-check
// @ts-nocheck
import { resolveSpreadToleranceMm, roundMm } from './consensus.js';
import { computeDesignDelta } from './designCompare.js';
import {
  WALL_PLUMB_LIMIT_ABS_MM,
  WALL_PLUMB_LIMIT_MM_PER_M,
  evaluatePlumbPublication,
  isPlumbDeviationMeasureId,
  resolveEffectivePlumbSpanMm,
} from './plumb.js';
import { projectSteps } from './surveyProjects.js';
import { measureConflictFor, withPublicationMeasures } from './measureAvailability.js';
import {
  isAlwaysOptionalRefinementId,
  resolveApplicabilityClass,
} from './interventionChecklist.js';
import { isSurveyDebtStep } from './sessionMeasures.js';
import {
  CANONICAL_MEASUREMENT_RULE_VERSION,
  LEGACY_REPEAT_CRITERION_MM,
  finiteMm,
  conservativeReferenceMm,
  measureLayerView,
  evaluateUncertainty,
  evaluateRepeatRule,
  evaluatePlumbContext,
} from './measurementEvaluation.js';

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
