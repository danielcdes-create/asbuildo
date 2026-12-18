// @ts-check
/**
 * Campo de captura (Fase 2–3 UI): preview de spread/valor, estados do mapa,
 * “medir depois”, pendências de revisão — sem alterar finalizeTriple.
 */

import {
  finalizeTriple,
  floorTenthMm,
  DEFAULT_TOLERANCE_MM,
  resolveSpreadToleranceMm,
} from './consensus.js';
import { SAMPLE_SPATIAL, sampleModeForMeasureId } from './sampleStrategy.js';
import { parseUserLinear } from './units.js';
import { createProjectSettings } from './settings.js';
import { resolveCanonicalMeasureId, allowsSignedMeasure } from './measureIds.js';
import {
  isSurveyDebtStep,
  normalizeAttachments,
  acceptSpreadMeasure,
  patchMeasureMeta,
} from './sessionMeasures.js';
import { normalizeDesignMm, computeDesignDelta } from './designCompare.js';
import { MEASURE_NOTES_MAX, clampSurveyText } from './textLimits.js';
import { invalidateFrozenForMeasureId } from './documentState.js';
import { applyFieldControls } from './openingControl.js';
import { isAlwaysOptionalRefinementId } from './interventionChecklist.js';
import { resolveCanonicalMeasurement } from './validationEngine.js';

/** @typedef {'pending'|'current'|'done'|'recollect'|'na'|'later'|'unmeasured'} PointMapState */

/**
 * Motivos de N/A / deferir.
 * @typedef {'absent'|'inaccessible'|'later'} NaReason
 */

/**
 * Preview ao vivo a partir das strings do formulário (unidade de trabalho).
 * Reusa finalizeTriple quando há 3 leituras válidas; com 2, só spread parcial.
 * @param {string|number|null|undefined} r1
 * @param {string|number|null|undefined} r2
 * @param {string|number|null|undefined} r3
 * @param {Partial<import('./settings.js').ProjectSettings>|null|undefined} settingsLike
 * @param {number} [toleranceMm]
 * @param {{ sampleMode?: 'repeat'|'spatial', allowNegative?: boolean }} [previewOpts]
 */
export function previewLiveTriple(r1, r2, r3, settingsLike = {}, toleranceMm, previewOpts = {}) {
  const settings = createProjectSettings(settingsLike || {});
  const tol =
    typeof toleranceMm === 'number' && Number.isFinite(toleranceMm) && toleranceMm >= 0
      ? toleranceMm
      : (settings.toleranceMm ?? DEFAULT_TOLERANCE_MM);
  const sampleMode = previewOpts?.sampleMode === SAMPLE_SPATIAL ? SAMPLE_SPATIAL : 'repeat';
  const opts = {
    unit: settings.unit,
    locale: settings.locale,
    defaultUnit: settings.unit,
    allowNegative: Boolean(previewOpts.allowNegative),
  };
  /** @type {(number|null)[]} */
  const parsed = [r1, r2, r3].map((raw) => {
    const s = raw == null ? '' : String(raw).trim();
    if (!s) return null;
    const p = parseUserLinear(s, opts);
    return p.ok ? p.mm : null;
  });
  const valid = /** @type {number[]} */ (parsed.filter((n) => n != null));
  const filledCount = valid.length;

  if (filledCount === 0) {
    return {
      filledCount: 0,
      readingsMm: /** @type {number[]} */ ([]),
      spreadMm: null,
      withinTolerance: null,
      toleranceMm: tol,
      registeredMm: null,
      method: null,
      needsRecollect: false,
      ok: false,
      suspectIndex: /** @type {number|null} */ (null),
      triple: null,
    };
  }

  if (filledCount < 2) {
    return {
      filledCount: 1,
      readingsMm: valid,
      spreadMm: null,
      withinTolerance: null,
      toleranceMm: tol,
      registeredMm: null,
      method: null,
      needsRecollect: false,
      ok: false,
      suspectIndex: null,
      triple: null,
    };
  }

  if (filledCount === 2) {
    const spreadMm = Math.round(Math.abs(valid[0] - valid[1]) * 10) / 10;
    const within = spreadMm <= tol;
    // destaque na leitura maior (discrepante se for a mais alta)
    /** @type {number|null} */
    let suspectIndex = null;
    if (!within) {
      const i0 = parsed.indexOf(valid[0]);
      const i1 = parsed.indexOf(valid[1]);
      suspectIndex = valid[0] >= valid[1] ? i0 : i1;
    }
    return {
      filledCount: 2,
      readingsMm: valid,
      spreadMm,
      withinTolerance: within,
      toleranceMm: tol,
      registeredMm: null,
      method: null,
      needsRecollect: sampleMode === SAMPLE_SPATIAL ? false : !within,
      ok: false,
      suspectIndex: sampleMode === SAMPLE_SPATIAL ? null : suspectIndex,
      triple: null,
      sampleMode,
    };
  }

  // 3 leituras: path canônico
  const triple = finalizeTriple(parsed[0], parsed[1], parsed[2], tol, undefined, {
    sampleMode,
    allowNegative: previewOpts.allowNegative,
  });
  /** @type {number|null} */
  let suspectIndex = null;
  if (triple.suspectSpread && triple.readingsMm?.length === 3) {
    const mean = (triple.readingsMm[0] + triple.readingsMm[1] + triple.readingsMm[2]) / 3;
    let maxDev = -1;
    triple.readingsMm.forEach((v, i) => {
      const d = Math.abs(v - mean);
      if (d > maxDev) {
        maxDev = d;
        suspectIndex = i;
      }
    });
  }
  const registeredMm =
    triple.ok && triple.asBuiltMm != null
      ? triple.asBuiltMm
      : triple.meanMm != null
        ? triple.meanMm
        : null;
  return {
    filledCount: 3,
    readingsMm: triple.readingsMm || valid,
    spreadMm: triple.spreadMm ?? null,
    withinTolerance: triple.ok ? true : triple.suspectSpread ? false : null,
    toleranceMm: tol,
    registeredMm,
    method: triple.usedMedianForOutlier ? 'median' : 'mean',
    needsRecollect: Boolean(triple.needsRecollect),
    ok: Boolean(triple.ok),
    suspectIndex,
    triple,
    sampleMode,
    variationExpected: Boolean(triple.variationExpected),
  };
}

/**
 * Estado visual do ponto no mapa de calor.
 * @param {import('./session.js').MeasureEntry|null|undefined} entry
 * @param {{ isCurrent?: boolean }} [opts]
 * @returns {PointMapState}
 */
export function classifyPointMapState(entry, opts = {}) {
  if (opts.isCurrent) return 'current';
  if (!entry) return 'pending';
  if (entry.status === 'unmeasured') return 'unmeasured';
  if (entry.status === 'later' || entry.measureLater) return 'later';
  if (entry.notApplicable || entry.status === 'absent') return 'na';
  if (entry.needsRecollect || entry.status === 'recollect') return 'recollect';
  if (entry.asBuiltMm != null) {
    return 'done';
  }
  if (
    typeof entry.pointFunction === 'string' &&
    entry.pointFunction.trim() &&
    entry.status === 'ok'
  ) {
    return 'done';
  }
  return 'pending';
}

/**
 * Classe CSS canônica do mapa (tokens --state-*).
 * @param {PointMapState} state
 */
export function pointMapStateClass(state) {
  switch (state) {
    case 'current':
      return 'point-state-active';
    case 'done':
      return 'point-state-ok';
    case 'recollect':
    case 'unmeasured':
      return 'point-state-warn';
    case 'na':
      return 'point-state-na';
    case 'later':
      return 'point-state-later';
    default:
      return 'point-state-neutral';
  }
}

/**
 * Marca “medir depois” — pendência explícita, NÃO conta como resolvido.
 * @param {import('./session.js').Session} session
 * @param {string} measureId
 * @param {string} [notes]
 * @returns {import('./session.js').Session}
 */
export function markMeasureLater(session, measureId, notes = '') {
  const id = resolveCanonicalMeasureId(measureId);
  const prev = session.measures[id] || session.measures[measureId];
  const noteText =
    clampSurveyText(notes || prev?.notes || '', MEASURE_NOTES_MAX) ||
    'Medir depois (pendência de campo).';
  /** @type {import('./session.js').MeasureEntry} */
  const entry = {
    id,
    reading1: prev?.reading1 ?? null,
    reading2: prev?.reading2 ?? null,
    reading3: prev?.reading3 ?? null,
    minMm: null,
    maxMm: null,
    meanMm: null,
    medianMm: null,
    asBuiltMm: null,
    safeMm: null,
    finalMm: null,
    adoptedValueMm: null,
    adoptionMethod: null,
    adoptionReason: null,
    designMm: normalizeDesignMm(prev?.designMm),
    designFace: prev?.designFace === 'int' || prev?.designFace === 'ext' ? prev.designFace : null,
    spreadMm: null,
    usedMedianForOutlier: false,
    needsRecollect: false,
    spreadAccepted: false,
    notApplicable: false,
    measureLater: true,
    status: /** @type {const} */ ('later'),
    alertAcknowledgedSignature: null,
    alertAcknowledgedAt: null,
    notes: noteText,
    customLabel: prev?.customLabel || null,
    face: prev?.face ?? null,
    instrument: prev?.instrument ?? null,
    attachments: normalizeAttachments(prev?.attachments),
    ...(prev?.syncResolvedRevisionIds
      ? { syncResolvedRevisionIds: prev.syncResolvedRevisionIds }
      : {}),
    ...(Array.isArray(prev?.evidencePhotoIds) && prev.evidencePhotoIds.length
      ? { evidencePhotoIds: [...prev.evidencePhotoIds] }
      : {}),
    ...(Array.isArray(prev?.evidenceLinks) && prev.evidenceLinks.length
      ? { evidenceLinks: [...prev.evidenceLinks] }
      : {}),
    updatedAt: new Date().toISOString(),
  };
  return applyFieldControls(
    invalidateFrozenForMeasureId(
      {
        ...session,
        measures: { ...session.measures, [id]: entry },
      },
      id,
      'measure_later'
    )
  );
}

/**
 * @param {import('./session.js').Session} session
 * @param {string} measureId
 * @param {'d9'|'tape'|string|null} instrument
 */
export function setMeasureInstrument(session, measureId, instrument) {
  const id = resolveCanonicalMeasureId(measureId);
  const inst = instrument || null;
  const stickyInstrument =
    inst === 'd9' || inst === 'tape' ? inst : (session.lastInstrument ?? null);
  const prev = session.measures[id] || session.measures[measureId];
  if (!prev) {
    // cria entrada mínima pendente
    const entry = {
      id,
      reading1: null,
      reading2: null,
      reading3: null,
      minMm: null,
      maxMm: null,
      meanMm: null,
      medianMm: null,
      asBuiltMm: null,
      safeMm: null,
      finalMm: null,
      designMm: null,
      designFace: null,
      spreadMm: null,
      usedMedianForOutlier: false,
      needsRecollect: false,
      notApplicable: false,
      status: /** @type {const} */ ('pending'),
      notes: '',
      customLabel: null,
      face: null,
      instrument: inst,
      attachments: [],
      updatedAt: new Date().toISOString(),
    };
    return invalidateFrozenForMeasureId(
      {
        ...session,
        lastInstrument: stickyInstrument,
        measures: { ...session.measures, [id]: entry },
      },
      id,
      'measure_instrument'
    );
  }
  const hasAllThreeReadings =
    typeof prev.reading1 === 'number' &&
    Number.isFinite(prev.reading1) &&
    typeof prev.reading2 === 'number' &&
    Number.isFinite(prev.reading2) &&
    typeof prev.reading3 === 'number' &&
    Number.isFinite(prev.reading3);
  const settings = session.settings || createProjectSettings();
  const baseTol = session.toleranceMm ?? settings.toleranceMm ?? DEFAULT_TOLERANCE_MM;
  const tol = resolveSpreadToleranceMm(baseTol, inst);
  const sampleMode =
    prev.sampleMode === SAMPLE_SPATIAL || sampleModeForMeasureId(id) === SAMPLE_SPATIAL
      ? SAMPLE_SPATIAL
      : 'repeat';
  const nextCriterion = hasAllThreeReadings
    ? {
        id: 'instrument_repeat_acquisition',
        version: 1,
        toleranceMm: tol,
        baseToleranceMm: baseTol,
        instrument: inst,
        sampleMode,
      }
    : prev.acquisitionCriterion
      ? {
          ...prev.acquisitionCriterion,
          toleranceMm: tol,
          baseToleranceMm: baseTol,
          instrument: inst,
        }
      : undefined;
  let consensusPatch = {};
  if (
    hasAllThreeReadings &&
    !prev.notApplicable &&
    prev.status !== 'absent' &&
    prev.status !== 'later' &&
    prev.status !== 'unmeasured'
  ) {
    const allowNegative = allowsSignedMeasure(id);
    const result = finalizeTriple(prev.reading1, prev.reading2, prev.reading3, tol, undefined, {
      sampleMode,
      allowNegative,
    });
    const canonicalMm = result.ok && result.asBuiltMm != null ? result.asBuiltMm : null;
    let safePublished =
      result.safeMm != null && Number.isFinite(Number(result.safeMm))
        ? Number(result.safeMm)
        : null;
    if (canonicalMm != null && safePublished != null && !allowNegative) {
      const candidates = /** @type {number[]} */ (
        [
          safePublished,
          canonicalMm,
          result.minMm,
          prev.reading1,
          prev.reading2,
          prev.reading3,
        ].filter((v) => typeof v === 'number' && Number.isFinite(v))
      );
      safePublished = floorTenthMm(Math.min(...candidates));
    }
    consensusPatch = {
      minMm: result.minMm,
      maxMm: result.maxMm,
      meanMm: result.meanMm,
      medianMm: result.medianMm,
      spreadMm: result.spreadMm,
      usedMedianForOutlier: Boolean(result.usedMedianForOutlier),
      asBuiltMm: canonicalMm,
      finalMm: canonicalMm,
      safeMm: safePublished,
      adoptedValueMm: canonicalMm,
      adoptionMethod:
        canonicalMm != null ? (result.usedMedianForOutlier ? 'median' : 'mean') : null,
      adoptionReason:
        canonicalMm != null
          ? result.usedMedianForOutlier
            ? 'mediana por outlier claro'
            : 'média das três leituras do mesmo grupo'
          : null,
      needsRecollect: result.needsRecollect,
      spreadAccepted: false,
      spreadException: null,
      status: /** @type {import('./session.js').MeasureStatus} */ (result.ok ? 'ok' : 'recollect'),
      alertAcknowledgedSignature: null,
      alertAcknowledgedAt: null,
    };
  }
  const updated = {
    ...prev,
    ...consensusPatch,
    instrument: inst,
    ...(nextCriterion ? { acquisitionCriterion: nextCriterion } : {}),
    updatedAt: new Date().toISOString(),
  };
  if (Object.keys(consensusPatch).length > 0) {
    delete updated.repeatRuleStatus;
  }
  return applyFieldControls(
    invalidateFrozenForMeasureId(
      {
        ...session,
        lastInstrument: stickyInstrument,
        measures: {
          ...session.measures,
          [id]: updated,
        },
      },
      id,
      'measure_instrument'
    )
  );
}

/**
 * Lista pendências OBRIGATÓRIAS de revisão (apenas itens mandatory/condicionais bloqueantes).
 * Etapas opcionais/recomendadas nunca entram aqui — eventuais dispersões ou desvios opcionais
 * aparecem em `listReviewAlerts` (NT-ASB-ENG-2026-12-01 RN-02 / FIX-C1).
 * @param {import('./session.js').Session} session
 * @param {{ id: string, title?: string, required?: boolean, section?: string }[]} measureSteps
 * @returns {{ id: string, kind: 'recollect'|'unmeasured'|'later'|'missing', title: string, section: string }[]}
 */
export function listReviewPendencies(session, measureSteps) {
  /** @type {{ id: string, kind: 'recollect'|'unmeasured'|'later'|'missing', title: string, section: string }[]} */
  const out = [];
  for (const m of measureSteps || []) {
    if (
      ('dispensed' in m && m.dispensed) ||
      ('resolvedRequirement' in m && m.resolvedRequirement === 'not_applicable')
    )
      continue;
    const reqTier = 'resolvedRequirement' in m ? m.resolvedRequirement : null;
    const resolved = resolveCanonicalMeasurement(session, m.id, m);
    const tier = resolved.applicability.classification;
    const isOptionalOrRecommended =
      isAlwaysOptionalRefinementId(m.id) ||
      (tier !== 'mandatory' &&
        tier !== 'conditional' &&
        (m.required === false ||
          reqTier === 'optional' ||
          reqTier === 'bonus' ||
          reqTier === 'recommended' ||
          tier === 'not_applicable'));
    if (isOptionalOrRecommended) continue;
    const e = session?.measures?.[m.id];
    const title = m.title || m.id;
    const section = m.section || '';
    if (Object.values(session.measureConflicts || {}).some((c) => c.measureId === m.id)) {
      out.push({ id: m.id, kind: 'recollect', title: 'CONFLITO / CONFLICT: ' + title, section });
      continue;
    }
    if (e?.status === 'unmeasured') {
      out.push({ id: m.id, kind: 'unmeasured', title, section });
      continue;
    }
    if (e?.status === 'later' || e?.measureLater) {
      out.push({ id: m.id, kind: 'later', title, section });
      continue;
    }
    if (e?.needsRecollect || e?.status === 'recollect' || e?.spreadAccepted) {
      out.push({ id: m.id, kind: 'recollect', title, section });
      continue;
    }
    if (e?.notApplicable || e?.status === 'absent') {
      if ('blocksNa' in m && m.blocksNa) out.push({ id: m.id, kind: 'missing', title, section });
      continue;
    }
    if (e?.asBuiltMm != null) continue;
    if (typeof e?.pointFunction === 'string' && e.pointFunction.trim() && e.status === 'ok')
      continue;
    // pendente / obrigatório vazio — extras sem opt-in não são dívida
    if (
      tier === 'mandatory' ||
      tier === 'conditional' ||
      (m.required !== false && isSurveyDebtStep(session, m.id))
    ) {
      out.push({ id: m.id, kind: 'missing', title, section });
    }
  }
  // prioridade: recollect → later → missing
  const rank = { recollect: 0, unmeasured: 1, later: 2, missing: 3 };
  out.sort((a, b) => rank[a.kind] - rank[b.kind]);
  return out;
}

/**
 * Assinatura determinística da condição de alerta de uma medida na Revisão.
 * Mudar leituras, valor adotado, cota de projeto, altura base de prumo ou motivo de inacessibilidade
 * invalida automaticamente o aceite anterior e reativa um novo alerta se aplicável.
 * @param {'conflict'|'unmeasured'|'recollect'|'spread_accepted'|'design_delta'|'out_of_reference'} kind
 * @param {import('./session.js').MeasureEntry|null|undefined} entry
 * @returns {string}
 */
export function buildReviewAlertSignature(kind, entry, designToleranceMm = 5) {
  const r1 = entry?.reading1 ?? '';
  const r2 = entry?.reading2 ?? '';
  const r3 = entry?.reading3 ?? '';
  const asBuilt = entry?.asBuiltMm ?? '';
  const design = entry?.designMm ?? '';
  const unm = entry?.unmeasuredReason ?? '';
  const plumbH = entry?.plumbBaseHeightMm ?? '';
  const plumbStart = entry?.plumbStartHeightMm ?? '';
  const plumbEnd = entry?.plumbEndHeightMm ?? '';
  const plumbDir = entry?.plumbDirection ?? '';
  const face = entry?.face ?? '';
  const designFace = entry?.designFace ?? '';
  const inst = entry?.instrument ?? '';
  return `${kind}|${r1},${r2},${r3}|${asBuilt}|${design}|${unm}|${plumbH},${plumbStart},${plumbEnd},${plumbDir}|${face},${designFace}|${inst}|${designToleranceMm}`;
}

/**
 * Calcula a condição bruta de alerta de uma etapa (antes de filtrar alertas reconhecidos).
 * Falhas de coleta obrigatórias bloqueantes (`conflict`, `unmeasured`, `recollect`, `spread_accepted`
 * em itens obrigatórios/condicionais) pertencem exclusivamente a `listReviewPendencies` (Pendências),
 * nunca a `"Alertas · Informativos · não bloqueantes"`, evitando dupla contagem e impedindo
 * que `"Manter referência"` oculte um bloqueador real de fabricação.
 * @param {import('./session.js').Session} session
 * @param {{ id: string, title?: string, required?: boolean, section?: string }} step
 */
export function resolveRawReviewAlert(session, step) {
  const rm = resolveCanonicalMeasurement(session, step.id, step);
  if (rm.statuses.collection_status === 'not_applicable') return null;
  const designTol = session?.settings?.designToleranceMm ?? 5;
  const e = session?.measures?.[step.id];
  const isOptionalOrRecommended =
    step.required === false ||
    rm.applicability.classification === 'optional' ||
    rm.applicability.classification === 'recommended' ||
    isAlwaysOptionalRefinementId(step.id);
  const hasConflict = Object.values(session?.measureConflicts || {}).some(
    (c) => c.measureId === step.id
  );
  const delta = computeDesignDelta(e, designTol);
  /** @type {'conflict'|'unmeasured'|'recollect'|'spread_accepted'|'design_delta'|'out_of_reference'|null} */
  let kind = null;
  if (hasConflict) {
    if (!isOptionalOrRecommended) return null;
    kind = 'conflict';
  } else if (e?.status === 'unmeasured') {
    if (!isOptionalOrRecommended) return null;
    kind = 'unmeasured';
  } else if (e?.needsRecollect || e?.status === 'recollect') {
    if (!isOptionalOrRecommended) return null;
    kind = 'recollect';
  } else if (e?.spreadAccepted) {
    if (!isOptionalOrRecommended) return null;
    kind = 'spread_accepted';
  } else if (delta.exceedsTolerance) {
    kind = 'design_delta';
  } else if (rm.statuses.conformity_status === 'out_of_reference') {
    kind = 'out_of_reference';
  }
  if (!kind) return null;
  const signature = buildReviewAlertSignature(kind, e, designTol);
  const acknowledged =
    kind !== 'conflict' &&
    typeof e?.alertAcknowledgedSignature === 'string' &&
    e.alertAcknowledgedSignature === signature;
  return {
    id: step.id,
    kind,
    title: step.title || step.id,
    section: step.section || '',
    optional:
      rm.applicability.classification === 'optional' ||
      rm.applicability.classification === 'recommended',
    spreadMm: rm.statistics.amplitudeMm ?? null,
    valueMm: rm.conservative.valueMm ?? rm.representative.valueMm ?? rm.statistics.meanMm ?? null,
    signature,
    acknowledged,
  };
}

/**
 * Confirma ("Manter referência") um alerta técnico/metrológico na Revisão sem poluir `notes`.
 * Se a medida estiver em `recollect` com leituras válidas, aplica antes `acceptSpreadMeasure`
 * (mantendo `spreadAccepted: true` e `repeatRuleStatus: 'fail'` para rastreabilidade metrológica)
 * e registra a assinatura de ciência do alerta resultante.
 * @param {import('./session.js').Session} session
 * @param {string} stepId
 * @param {{ id: string, title?: string, required?: boolean, section?: string }[]} [measureSteps]
 * @returns {{ ok: boolean, session: import('./session.js').Session, signature?: string }}
 */
export function acknowledgeReviewAlert(session, stepId, measureSteps = []) {
  const id = resolveCanonicalMeasureId(stepId);
  const prevEntry = session?.measures?.[id] || session?.measures?.[stepId];
  if (!prevEntry) return { ok: false, session };
  let workSession = session;
  if (prevEntry.needsRecollect || prevEntry.status === 'recollect') {
    const accepted = acceptSpreadMeasure(workSession, id, {
      reason: 'referencia_mantida_na_revisao',
      responsible: session.surveyorName || 'revisor',
      purpose: 'referencia_informativa',
      remainingRestriction: 'Mantida como referência informativa na revisão.',
    });
    if (!accepted.ok) return { ok: false, session };
    workSession = accepted.session;
  }
  const step =
    (measureSteps || []).find((m) => m.id === id || m.id === stepId) ||
    /** @type {{ id: string, title?: string }} */ ({ id });
  const raw = resolveRawReviewAlert(workSession, step);
  if (!raw || raw.kind === 'conflict') return { ok: false, session };
  const nextSession = patchMeasureMeta(workSession, id, {
    alertAcknowledgedSignature: raw.signature,
    alertAcknowledgedAt: new Date().toISOString(),
  });
  return { ok: true, session: nextSession, signature: raw.signature };
}

/**
 * Lista alertas técnicos e metrológicos ativos da revisão (fonte única de verdade de `COM ALERTA` e da seção `Alertas`).
 * Alertas explicitamente mantidos pelo revisor (`acknowledgeReviewAlert`) deixam de figurar como pendentes de ação
 * enquanto os dados da medida permanecerem inalterados.
 * @param {import('./session.js').Session} session
 * @param {{ id: string, title?: string, required?: boolean, section?: string }[]} measureSteps
 * @returns {{ id: string, kind: 'conflict'|'unmeasured'|'recollect'|'spread_accepted'|'design_delta'|'out_of_reference', title: string, section: string, optional: boolean, spreadMm: number|null, valueMm: number|null }[]}
 */
export function listReviewAlerts(session, measureSteps) {
  /** @type {{ id: string, kind: 'conflict'|'unmeasured'|'recollect'|'spread_accepted'|'design_delta'|'out_of_reference', title: string, section: string, optional: boolean, spreadMm: number|null, valueMm: number|null }[]} */
  const out = [];
  for (const m of measureSteps || []) {
    const raw = resolveRawReviewAlert(session, m);
    if (!raw || raw.acknowledged) continue;
    out.push({
      id: raw.id,
      kind: raw.kind,
      title: raw.title,
      section: raw.section,
      optional: raw.optional,
      spreadMm: raw.spreadMm,
      valueMm: raw.valueMm,
    });
  }
  return out;
}

/**
 * Agrupa measure steps por seção com índices 1-based no mapa global.
 * @param {{ id: string, section?: string, title?: string }[]} measureSteps
 * @returns {{ section: string, start: number, end: number, steps: { id: string, index: number, title: string }[] }[]}
 */
export function groupMeasureStepsBySection(measureSteps) {
  /** @type {Map<string, { id: string, index: number, title: string }[]>} */
  const map = new Map();
  (measureSteps || []).forEach((m, i) => {
    const section = m.section || 'Medidas';
    if (!map.has(section)) map.set(section, []);
    map.get(section)?.push({
      id: m.id,
      index: i + 1,
      title: m.title || m.id,
    });
  });
  return [...map.entries()].map(([section, steps]) => ({
    section,
    start: steps[0]?.index ?? 0,
    end: steps[steps.length - 1]?.index ?? 0,
    steps,
  }));
}

/**
 * Rótulo de motivo N/A para notas.
 * @param {NaReason} reason
 * @param {string|null|undefined} [locale]
 */
export function naReasonNote(reason, locale) {
  const en = locale === 'en-US';
  if (reason === 'inaccessible') return en ? 'Not accessible' : 'Não acessível';
  if (reason === 'later') return en ? 'Measure later' : 'Medir depois';
  return en ? 'Does not exist' : 'Não existe';
}
