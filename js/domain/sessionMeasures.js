// @ts-check
/** @param {unknown} value @returns {number|null} */
function canonicalStoredMm(value) {
  if (value == null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value))
    throw new Error('Medida canônica inválida: esperado número finito em mm.');
  const r = Math.round(value * 10) / 10;
  if (!Number.isFinite(r) || Math.abs(r) > Number.MAX_SAFE_INTEGER)
    throw new Error('Medida canônica inválida: esperado número finito em mm.');
  return Object.is(r, -0) ? 0 : r;
}

/**
 * @param {string|null|undefined} prevUpdatedAt
 * @param {{ wholeResetAt?: string, surveyProjects?: Array<{ intervention?: { staleAt?: string }|null }> }|null|undefined} [session]
 * @returns {string}
 */
function nextMeasureStamp(prevUpdatedAt, session = null) {
  const parsed = typeof prevUpdatedAt === 'string' ? Date.parse(prevUpdatedAt) : NaN;
  let minNext = Number.isFinite(parsed) ? parsed + 1 : 0;
  if (typeof session?.wholeResetAt === 'string' && session.wholeResetAt) {
    const pReset = Date.parse(session.wholeResetAt);
    if (Number.isFinite(pReset) && pReset + 1 > minNext) minNext = pReset + 1;
  }
  if (Array.isArray(session?.surveyProjects)) {
    for (const sp of session.surveyProjects) {
      const st = sp?.intervention?.staleAt;
      if (typeof st === 'string' && st) {
        const pSt = Date.parse(st);
        if (Number.isFinite(pSt) && pSt + 1 > minNext) minNext = pSt + 1;
      }
    }
  }
  const clamped = Math.min(8_639_999_999_999_999, Math.max(Date.now(), minNext));
  return new Date(clamped).toISOString();
}
/**
 * Ciclo de vida do ponto de medida: entrada vazia, 3 leituras (consenso),
 * N/A, face, anexos de foto, título de exibição e checklist "o que falta".
 * Extraído de session.js (achado baixo "god module" da auditoria 2026-07-25).
 */

import { isFocusedProject } from './surveyProjects.js';
import { sinkAssemblySummary } from './sinkAssembly.js';
import { finalizeTriple, floorTenthMm, resolveSpreadToleranceMm } from './consensus.js';
import { measureEvidenceIssues } from './measureAvailability.js';
import { sampleModeForMeasureId } from './sampleStrategy.js';
import { createProjectSettings } from './settings.js';
import { parseTripleToMm } from './units.js';
import { normalizeAcquisition, manualAcquisition } from './measurementAcquisition.js';
import { isCustomMeasureId, resolveCanonicalMeasureId, allowsSignedMeasure } from './measureIds.js';
import { defaultFaceForMeasure, faceAppliesToMeasure, normalizeFace } from './intExt.js';
import { isSafeImageDataUrl } from './mediaPolicy.js';
import { isLocalMediaRef } from './localMediaCodec.js';
import { normalizeDesignMm, normalizeDesignFace, nextDesignFace } from './designCompare.js';
import {
  minPositionFromReadings,
  normalizeDoorSwing,
  normalizeHostWallId,
  normalizePlaneKind,
  normalizePlumbDirection,
  normalizeReadingPosition,
  invalidateFrozenForMeasureId,
} from './documentState.js';
import { COUNTABLE_KINDS, parseCountableStep } from './profiles.js';
import { applyFieldControls } from './openingControl.js';
import {
  ATTACHMENT_FILENAME_MAX,
  CUSTOM_LABEL_MAX,
  EVIDENCE_REF_MAX,
  MEASURE_NOTES_MAX,
  UNMEASURED_REASON_MAX,
  clampSurveyText,
} from './textLimits.js';

/**
 * Tipos disponíveis no perfil mas **não** dívida até opt-in (Sim, medir /
 * + Adicionar / gravar trio ou N/A). Mesa, tapete, desnível, MEP, extras e
 * o envelope de presença Pro (pilar, viga, eletros…).
 * @type {Set<string>}
 */
export const OPTIONAL_UNTIL_OPTIN_KINDS = new Set(
  Object.keys(COUNTABLE_KINDS).filter((kind) => kind !== 'wall' && kind !== 'width')
);

/**
 * @param {unknown} raw
 * @returns {string[]}
 */
export function normalizeOptedSurveyKinds(raw) {
  if (!Array.isArray(raw)) return [];
  /** @type {string[]} */
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const kind = item.trim();
    if (!kind || seen.has(kind)) continue;
    seen.add(kind);
    out.push(kind);
  }
  return out;
}

/**
 * Opt-in explícito (Sim, medir / + Adicionar) — o tipo passa a contar
 * mesmo antes do trio.
 * @param {import('./session.js').Session} session
 * @param {string} kind
 * @returns {import('./session.js').Session}
 */
export function optIntoSurveyKind(session, kind) {
  if (!kind || typeof kind !== 'string') return session;
  const key = kind.trim();
  if (!key) return session;
  const prev = normalizeOptedSurveyKinds(session?.optedSurveyKinds);
  if (prev.includes(key)) return session;
  return { ...session, optedSurveyKinds: [...prev, key] };
}

/**
 * O usuário já pediu para medir este tipo (Sim / + Adicionar / trio / N/A).
 * @param {import('./session.js').Session|null|undefined} session
 * @param {string} kind
 * @returns {boolean}
 */
export function hasOptedIntoSurveyKind(session, kind) {
  if (!kind) return false;
  if (normalizeOptedSurveyKinds(session?.optedSurveyKinds).includes(kind)) return true;
  const measures =
    session?.measures && typeof session.measures === 'object' ? session.measures : {};
  for (const [id, entry] of Object.entries(measures)) {
    const parsed = parseCountableStep(id);
    if (!parsed || parsed.kind !== kind) continue;
    if (classifyMeasureForChecklist(entry) !== 'missing') return true;
  }
  return false;
}

/**
 * Ponto conta como obrigatório/pendente. Extras sem opt-in ficam de fora.
 * @param {import('./session.js').Session|null|undefined} session
 * @param {string} stepId
 * @returns {boolean}
 */
export function isSurveyDebtStep(session, stepId) {
  // No modo profissional a altura padrão é uma referência que a pessoa pode
  // escolher registrar. Ela libera as elevações, mas não pode transformar a
  // entrega em "pendente" quando nenhuma elevação foi pedida.
  if (stepId === 'pro_ceiling_height_default') return false;
  const parsed = parseCountableStep(stepId);
  if (!parsed || !OPTIONAL_UNTIL_OPTIN_KINDS.has(parsed.kind)) return true;
  return hasOptedIntoSurveyKind(session, parsed.kind);
}

/** Máximo de fotos anexas por etapa (localStorage). */
export const MAX_STEP_ATTACHMENTS = 6;

/**
 * @param {unknown} raw
 * @returns {import('./session.js').StepAttachment[]}
 */
export function normalizeAttachments(raw) {
  if (!Array.isArray(raw)) return [];
  /** @type {import('./session.js').StepAttachment[]} */
  const out = [];
  for (const a of raw) {
    if (!a || typeof a !== 'object') continue;
    if (
      typeof a.measurementPhotoId === 'string' &&
      /^[A-Za-z0-9._:-]{1,160}$/.test(a.measurementPhotoId) &&
      !['__proto__', 'constructor', 'prototype'].includes(a.measurementPhotoId)
    ) {
      out.push({
        id: String(a.id || `att_${out.length + 1}`).slice(0, 160),
        measurementPhotoId: a.measurementPhotoId,
        dataUrl: '',
        fileName:
          clampSurveyText(String(a.fileName || 'foto.jpg'), ATTACHMENT_FILENAME_MAX) || 'foto.jpg',
        addedAt: String(a.addedAt || new Date(0).toISOString()),
      });
      if (out.length >= MAX_STEP_ATTACHMENTS) break;
      continue;
    }
    const dataUrlRaw = /** @type {{ dataUrl?: unknown }} */ (a).dataUrl;
    if (!isSafeImageDataUrl(dataUrlRaw) && !isLocalMediaRef(dataUrlRaw)) continue;
    const dataUrl = /** @type {string} */ (dataUrlRaw);
    out.push({
      id:
        typeof (/** @type {{ id?: unknown }} */ (a).id) === 'string' &&
        /** @type {{ id: string }} */ (a).id
          ? /** @type {{ id: string }} */ (a).id.slice(0, 160)
          : `att_${out.length + 1}`,
      dataUrl,
      fileName:
        clampSurveyText(
          typeof (/** @type {{ fileName?: unknown }} */ (a).fileName) === 'string'
            ? /** @type {{ fileName: string }} */ (a).fileName
            : 'foto.jpg',
          ATTACHMENT_FILENAME_MAX
        ) || 'foto.jpg',
      addedAt:
        typeof (/** @type {{ addedAt?: unknown }} */ (a).addedAt) === 'string'
          ? /** @type {{ addedAt: string }} */ (a).addedAt
          : new Date().toISOString(),
    });
    if (out.length >= MAX_STEP_ATTACHMENTS) break;
  }
  return out;
}

/**
 * @param {string} measureId
 * @param {string} [notes]
 * @param {Partial<import('./session.js').MeasureEntry> & { projectMm?: unknown }} [extra]
 * @returns {import('./session.js').MeasureEntry}
 */
export function emptyMeasureEntry(measureId, notes = '', extra = {}) {
  const id = resolveCanonicalMeasureId(measureId);
  const applies = faceAppliesToMeasure(id);
  const attachments = normalizeAttachments(extra.attachments);
  const designMm = normalizeDesignMm(
    extra.designMm !== undefined ? extra.designMm : extra.projectMm
  );
  /** @type {import('./intExt.js').MeasureFace} */
  let face = null;
  if (applies) {
    face = extra.face !== undefined ? normalizeFace(extra.face) : defaultFaceForMeasure(id);
  }
  /** @type {import('./session.js').MeasureStatus} */
  const status =
    extra.status === 'ok' ||
    extra.status === 'recollect' ||
    extra.status === 'absent' ||
    extra.status === 'pending' ||
    extra.status === 'later' ||
    extra.status === 'unmeasured'
      ? extra.status
      : 'pending';
  /** @type {import('./session.js').MeasureEntry} */
  const entry = {
    id,
    reading1: extra.reading1 ?? null,
    reading2: extra.reading2 ?? null,
    reading3: extra.reading3 ?? null,
    minMm: extra.minMm ?? null,
    maxMm: extra.maxMm ?? null,
    meanMm: extra.meanMm ?? null,
    medianMm: extra.medianMm ?? null,
    asBuiltMm: canonicalStoredMm(extra.asBuiltMm),
    safeMm: (() => {
      const safeRaw = canonicalStoredMm(extra.safeMm);
      if (safeRaw == null) return null;
      const isObstacleLike =
        /baseboard_.*(?:height|depth|thickness|projection)|_baseboard_(?:height|depth)|obstacle_.*(?:width|height|depth|projection)|electrical_(?:\d+_)?plate|(?:pipe|trap|bowl|support)_(?:width|depth)|pipe_pt_[1-3]_(?:width|depth)|pillar_.*(?:width|depth)|beam_|ceiling_drop|(?:ac_unit|shaft|hood|fridge|washer|panel)_.*_(?:width|height|depth)|(?:door|window|railing)_\d+_thickness|sink_\d+_outer|cornice_.*_(?:drop|projection)|opening_\d+_projection/.test(
          id
        );
      if (isObstacleLike || allowsSignedMeasure(id)) return safeRaw;
      return Math.min(
        safeRaw,
        ...[extra.minMm, extra.asBuiltMm, extra.reading1, extra.reading2, extra.reading3].filter(
          /** @returns {v is number} */ (v) => typeof v === 'number' && Number.isFinite(v)
        )
      );
    })(),
    finalMm: canonicalStoredMm(extra.finalMm),
    designMm,
    designFace:
      normalizeDesignFace(extra.designFace) ||
      (designMm != null ? nextDesignFace(id, extra, designMm) : null),
    spreadMm: extra.spreadMm ?? null,
    usedMedianForOutlier: Boolean(extra.usedMedianForOutlier),
    needsRecollect: Boolean(extra.needsRecollect),
    spreadAccepted: Boolean(extra.spreadAccepted),
    notApplicable: Boolean(extra.notApplicable),
    measureLater: Boolean(extra.measureLater) || status === 'later',
    unmeasuredReason:
      status === 'unmeasured' && typeof extra.unmeasuredReason === 'string'
        ? clampSurveyText(extra.unmeasuredReason, UNMEASURED_REASON_MAX) || null
        : null,
    evidenceRef:
      typeof extra.evidenceRef === 'string'
        ? clampSurveyText(extra.evidenceRef, EVIDENCE_REF_MAX) || null
        : null,
    status,
    notes: clampSurveyText(notes || extra.notes || '', MEASURE_NOTES_MAX),
    customLabel:
      typeof extra.customLabel === 'string'
        ? clampSurveyText(extra.customLabel, CUSTOM_LABEL_MAX) || null
        : (extra.customLabel ?? null),
    face: applies ? face : null,
    instrument: extra.instrument ?? null,
    attachments,
    ...(extra.syncResolvedRevisionIds
      ? { syncResolvedRevisionIds: normalizeResolvedRevisionIds(extra.syncResolvedRevisionIds) }
      : {}),
    ...(extra.acquisition ? { acquisition: normalizeAcquisition(extra.acquisition, extra) } : {}),
    ...(extra.acquisitionCriterion
      ? { acquisitionCriterion: normalizeAcquisitionCriterion(extra.acquisitionCriterion) }
      : {}),
    ...(extra.evidenceIssues?.length ? { evidenceIssues: [...extra.evidenceIssues] } : {}),
    updatedAt: extra.updatedAt ?? null,
    minPosition: normalizeReadingPosition(extra.minPosition),
    plumbDirection: normalizePlumbDirection(extra.plumbDirection),
    hostWallId: normalizeHostWallId(extra.hostWallId),
    swing: normalizeDoorSwing(extra.swing),
    planeKind: normalizePlaneKind(extra.planeKind),
    geometricRole: extra.geometricRole || null,
    adoptedValueMm:
      extra.adoptedValueMm != null
        ? canonicalStoredMm(extra.adoptedValueMm)
        : canonicalStoredMm(extra.asBuiltMm),
    adoptionMethod: extra.adoptionMethod || null,
    adoptionReason: typeof extra.adoptionReason === 'string' ? extra.adoptionReason : null,
    uncertaintyStatus: extra.uncertaintyStatus === 'evaluated' ? 'evaluated' : 'not_evaluated',
    observationLimitation:
      extra.observationLimitation === 'summary_only'
        ? 'summary_only'
        : extra.observationLimitation || null,
    missingReason: typeof extra.missingReason === 'string' ? extra.missingReason : null,
    spreadException: extra.spreadException || null,
    alertAcknowledgedSignature:
      typeof extra.alertAcknowledgedSignature === 'string' &&
      extra.alertAcknowledgedSignature.trim()
        ? extra.alertAcknowledgedSignature.trim().slice(0, 240)
        : null,
    alertAcknowledgedAt:
      typeof extra.alertAcknowledgedAt === 'string' && extra.alertAcknowledgedAt.trim()
        ? extra.alertAcknowledgedAt.trim().slice(0, 48)
        : null,
    pointsConfirmed: extra.pointsConfirmed === true,
    planeConfirmed: extra.planeConfirmed === true,
  };
  if (typeof extra.stationMm === 'number' && Number.isFinite(extra.stationMm)) {
    entry.stationMm = canonicalStoredMm(extra.stationMm);
  }
  for (const numKey of [
    'plumbBaseHeightMm',
    'plumbStartHeightMm',
    'plumbEndHeightMm',
    'plumbPositionXMm',
    'instrumentResolutionMm',
    'instrumentDeclaredAccuracyMm',
  ]) {
    if (typeof extra[numKey] === 'number' && Number.isFinite(extra[numKey])) {
      entry[numKey] = canonicalStoredMm(extra[numKey]);
    }
  }
  if (typeof extra.pointFunction === 'string' && extra.pointFunction.trim()) {
    entry.pointFunction = normalizePointFunction(extra.pointFunction);
  }
  if (Array.isArray(extra.evidencePhotoIds) && extra.evidencePhotoIds.length) {
    entry.evidencePhotoIds = normalizeEvidencePhotoIds(extra.evidencePhotoIds);
  }
  if (Array.isArray(extra.evidenceLinks) && extra.evidenceLinks.length) {
    entry.evidenceLinks = normalizeEvidenceLinks(extra.evidenceLinks);
  }
  if (typeof extra.repeatRuleStatus === 'string' && extra.repeatRuleStatus) {
    entry.repeatRuleStatus = extra.repeatRuleStatus;
  }
  if (status === 'unmeasured') {
    Object.assign(entry, {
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
      adoptedValueMm: null,
      adoptionMethod: null,
      adoptionReason: null,
      spreadMm: null,
      notApplicable: false,
      measureLater: false,
      needsRecollect: false,
      spreadAccepted: false,
      usedMedianForOutlier: false,
      alertAcknowledgedSignature: null,
      alertAcknowledgedAt: null,
    });
  }
  return entry;
}

/**
 * Define a cota de projeto (desenho) em mm canônicos (D-P8).
 * @param {import('./session.js').Session} session
 * @param {string} measureId
 * @param {number|string|null|undefined} designMm
 * @returns {import('./session.js').Session}
 */
export function setDesignMeasure(session, measureId, designMm) {
  const id = resolveCanonicalMeasureId(measureId);
  const prev = session.measures[id] || emptyMeasureEntry(id);
  const mm = normalizeDesignMm(designMm);
  /** @type {import('./session.js').MeasureEntry} */
  const entry = {
    ...prev,
    id,
    designMm: mm,
    designFace: nextDesignFace(id, prev, mm),
    updatedAt: nextMeasureStamp(prev.updatedAt, session),
  };
  if (entry.designMm === prev.designMm && entry.designFace === prev.designFace) return session;
  return invalidateFrozenForMeasureId(
    {
      ...session,
      measures: {
        ...session.measures,
        [id]: entry,
      },
    },
    id,
    'design_measure'
  );
}

/**
 * Título de exibição: label customizado (extras) ou título do step.
 * @param {{ id: string, title?: string }} step
 * @param {import('./session.js').MeasureEntry|null|undefined} entry
 * @returns {string}
 */
export function displayMeasureTitle(step, entry) {
  if (entry?.customLabel && String(entry.customLabel).trim()) {
    return String(entry.customLabel).trim();
  }
  if (isCustomMeasureId(step?.id)) {
    return step?.title || step?.id || 'Medida extra';
  }
  return step?.title || step?.id || 'Medida';
}

/**
 * Salva anotação de etapa não-numérica (setup/note/check).
 * Preserva anexos de foto já gravados nesta etapa.
 * @param {import('./session.js').Session} session
 * @param {string} stepId
 * @param {string} notes
 * @returns {import('./session.js').Session}
 */
export function recordStepNote(session, stepId, notes) {
  const prev = session.measures[stepId] || emptyMeasureEntry(stepId);
  return applyFieldControls(
    invalidateFrozenForMeasureId(
      {
        ...session,
        measures: {
          ...session.measures,
          [stepId]: {
            ...prev,
            id: stepId,
            notes: clampSurveyText(notes || '', MEASURE_NOTES_MAX),
            status: 'ok',
            needsRecollect: false,
            notApplicable: false,
            attachments: normalizeAttachments(prev.attachments),
            updatedAt: nextMeasureStamp(prev.updatedAt, session),
          },
        },
      },
      stepId,
      'step_note'
    )
  );
}

/**
 * Anexa foto comprimida a uma etapa (croqui, ângulos, detalhe).
 * @param {import('./session.js').Session} session
 * @param {string} stepId
 * @param {{ dataUrl: string, fileName?: string }} photo
 * @returns {{ session: import('./session.js').Session, ok: true, attachment: import('./session.js').StepAttachment } | { session: import('./session.js').Session, ok: false, reason: string }}
 */
export function addStepAttachment(session, stepId, photo) {
  const prev = session.measures[stepId] || emptyMeasureEntry(stepId);
  const list = normalizeAttachments(prev.attachments);
  if (list.length >= MAX_STEP_ATTACHMENTS) {
    return {
      session,
      ok: false,
      reason: `No máximo ${MAX_STEP_ATTACHMENTS} fotos por etapa. Remova uma antes de anexar outra.`,
    };
  }
  if (!isSafeImageDataUrl(photo?.dataUrl)) {
    return {
      session,
      ok: false,
      reason: 'Imagem inválida. Use JPEG, PNG, WebP ou GIF dentro do limite por imagem.',
    };
  }
  /** @type {import('./session.js').StepAttachment} */
  const attachment = {
    id: `att_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    dataUrl: photo.dataUrl,
    fileName: photo.fileName || 'foto.jpg',
    addedAt: new Date().toISOString(),
  };
  const isNonNumericNoteStep =
    /^(?:safety_|setup_|esquadro|tile_note|extras_intro|ceiling_sampling|ceiling_extremes|ceiling_slope|floor_level_intro|wall_plumb_intro)/.test(
      stepId
    ) ||
    /_sink_[^_]+_(?:evidence|definition|note)$/.test(stepId) ||
    /_service$/.test(stepId);
  /** @type {import('./session.js').MeasureStatus} */
  const status = prev.status === 'pending' && isNonNumericNoteStep ? 'ok' : prev.status;
  /** @type {import('./session.js').MeasureEntry} */
  const measure = {
    ...prev,
    id: stepId,
    attachments: [...list, attachment],
    status,
  };
  /** @type {import('./session.js').Session} */
  const next = {
    ...session,
    measures: {
      ...session.measures,
      [stepId]: measure,
    },
  };
  return {
    session: invalidateFrozenForMeasureId(next, stepId, 'step_attachment'),
    ok: true,
    attachment,
  };
}

/**
 * Remove um anexo de foto da etapa.
 * @param {import('./session.js').Session} session
 * @param {string} stepId
 * @param {string} attachmentId
 * @returns {import('./session.js').Session}
 */
export function removeStepAttachment(session, stepId, attachmentId) {
  const prev = session.measures[stepId];
  if (!prev) return session;
  const attachments = normalizeAttachments(prev.attachments).filter((a) => a.id !== attachmentId);
  if (attachments.length === normalizeAttachments(prev.attachments).length) return session;
  return invalidateFrozenForMeasureId(
    {
      ...session,
      mediaTombstones: [
        ...(session.mediaTombstones || []),
        { kind: 'attachment', id: attachmentId, stepId },
      ],
      measures: { ...session.measures, [stepId]: { ...prev, id: stepId, attachments } },
    },
    stepId,
    'step_attachment'
  );
}

/**
 * Conta anexos em todas as etapas.
 * @param {import('./session.js').Session} session
 * @returns {number}
 */
export function countSessionAttachments(session) {
  let n = 0;
  for (const m of Object.values(session?.measures || {})) {
    n += normalizeAttachments(m?.attachments).length;
  }
  return n;
}

/**
 * @param {import('./session.js').MeasureEntry|null|undefined} entry
 */
/**
 * Atualiza notas / cota de projeto sem recalcular consenso.
 * Autosave de notas não pode desfazer "Aceitar assim mesmo".
 * @param {import('./session.js').Session} session
 * @param {string} measureId
 * @param {{ notes?: string, designMm?: number|null, customLabel?: string|null, hostWallId?: string|null, swing?: string|null, plumbDirection?: string|null, planeKind?: string|null, minPosition?: string|null, face?: import('./intExt.js').MeasureFace, instrument?: string|null, stationMm?: number|null, plumbBaseHeightMm?: number|null, plumbStartHeightMm?: number|null, plumbEndHeightMm?: number|null, plumbPositionXMm?: number|null, instrumentResolutionMm?: number|null, instrumentDeclaredAccuracyMm?: number|null, pointsConfirmed?: boolean, planeConfirmed?: boolean, alertAcknowledgedSignature?: string|null, alertAcknowledgedAt?: string|null, evidencePhotoIds?: string[], evidenceLinks?: Array<{ photoId: string, kind?: string, region?: { u: number, v: number, w: number, h: number }|null }> }} patch
 * @returns {import('./session.js').Session}
 */
export function patchMeasureMeta(session, measureId, patch = {}) {
  const id = resolveCanonicalMeasureId(measureId);
  const prev = session.measures[id] || session.measures[measureId] || emptyMeasureEntry(id);
  /** @type {import('./session.js').MeasureEntry} */
  const entry = { ...prev, id, updatedAt: nextMeasureStamp(prev.updatedAt, session) };
  if (Object.prototype.hasOwnProperty.call(patch, 'notes')) {
    entry.notes =
      typeof patch.notes === 'string' ? clampSurveyText(patch.notes, MEASURE_NOTES_MAX) : '';
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'designMm')) {
    entry.designMm = normalizeDesignMm(patch.designMm);
    entry.designFace = nextDesignFace(id, prev, entry.designMm);
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'customLabel')) {
    const raw = patch.customLabel;
    entry.customLabel =
      typeof raw === 'string'
        ? clampSurveyText(raw, CUSTOM_LABEL_MAX) || null
        : prev.customLabel || null;
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'hostWallId')) {
    entry.hostWallId = normalizeHostWallId(patch.hostWallId);
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'swing')) {
    entry.swing = normalizeDoorSwing(patch.swing);
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'plumbDirection')) {
    entry.plumbDirection = normalizePlumbDirection(patch.plumbDirection);
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'minPosition')) {
    entry.minPosition = normalizeReadingPosition(patch.minPosition);
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'planeKind')) {
    entry.planeKind = normalizePlaneKind(patch.planeKind);
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'face'))
    entry.face = faceAppliesToMeasure(id) ? normalizeFace(patch.face) : null;
  if (Object.prototype.hasOwnProperty.call(patch, 'instrument'))
    entry.instrument = patch.instrument;
  if (Object.prototype.hasOwnProperty.call(patch, 'stationMm'))
    entry.stationMm = resolveStationMm(patch, prev);
  for (const numKey of [
    'plumbBaseHeightMm',
    'plumbStartHeightMm',
    'plumbEndHeightMm',
    'plumbPositionXMm',
    'instrumentResolutionMm',
    'instrumentDeclaredAccuracyMm',
  ]) {
    if (Object.prototype.hasOwnProperty.call(patch, numKey)) {
      const val = patch[numKey];
      entry[numKey] =
        typeof val === 'number' && Number.isFinite(val) ? canonicalStoredMm(val) : null;
    }
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'pointsConfirmed')) {
    entry.pointsConfirmed = Boolean(patch.pointsConfirmed);
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'planeConfirmed')) {
    entry.planeConfirmed = Boolean(patch.planeConfirmed);
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'alertAcknowledgedSignature')) {
    entry.alertAcknowledgedSignature =
      typeof patch.alertAcknowledgedSignature === 'string' &&
      patch.alertAcknowledgedSignature.trim()
        ? patch.alertAcknowledgedSignature.trim().slice(0, 240)
        : null;
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'alertAcknowledgedAt')) {
    entry.alertAcknowledgedAt =
      typeof patch.alertAcknowledgedAt === 'string' && patch.alertAcknowledgedAt.trim()
        ? patch.alertAcknowledgedAt.trim().slice(0, 48)
        : null;
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'evidencePhotoIds')) {
    entry.evidencePhotoIds = normalizeEvidencePhotoIds(patch.evidencePhotoIds);
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'evidenceLinks')) {
    entry.evidenceLinks = normalizeEvidenceLinks(patch.evidenceLinks);
  }
  const before = { ...prev, updatedAt: null };
  const after = { ...entry, updatedAt: null };
  if (JSON.stringify(before) === JSON.stringify(after)) return session;
  return applyFieldControls(
    invalidateFrozenForMeasureId(
      { ...session, measures: { ...session.measures, [id]: entry } },
      id,
      'measure_metadata'
    )
  );
}

function resolveStationMm(opts, prev) {
  if (opts && Object.prototype.hasOwnProperty.call(opts, 'stationMm')) {
    return typeof opts.stationMm === 'number' && Number.isFinite(opts.stationMm)
      ? canonicalStoredMm(opts.stationMm)
      : null;
  }
  return typeof prev?.stationMm === 'number' && Number.isFinite(prev.stationMm)
    ? canonicalStoredMm(prev.stationMm)
    : null;
}

/**
 * Função de ponto elétrico: texto conhecido ou "unidentified". Não é milímetro.
 * @param {unknown} value
 * @returns {string}
 */
export function normalizePointFunction(value) {
  if (value === 'unidentified') return 'unidentified';
  if (typeof value !== 'string') return '';
  const text = value.trim().replace(/\s+/g, ' ').slice(0, 80);
  if (!text) return '';
  if (text.toLowerCase() === 'não identificada' || text.toLowerCase() === 'nao identificada')
    return 'unidentified';
  return text;
}

/**
 * Grava a função do ponto sem inventar cota. "Não identificada" é registro válido.
 * @param {import('./session.js').Session} session
 * @param {string} measureId
 * @param {unknown} value
 * @param {string} [notes]
 */
export function recordPointFunction(session, measureId, value, notes = '') {
  const id = resolveCanonicalMeasureId(measureId);
  const pointFunction = normalizePointFunction(value);
  if (!pointFunction) return { ok: false, reason: 'missing_function', session };
  /** @type {Partial<import('./session.js').MeasureEntry>} */
  const prev = session.measures?.[id] || session.measures?.[measureId] || {};
  const entry = {
    ...emptyMeasureEntry(id, typeof notes === 'string' ? notes : '', {
      syncResolvedRevisionIds: prev.syncResolvedRevisionIds,
      evidencePhotoIds: prev.evidencePhotoIds,
      evidenceLinks: prev.evidenceLinks,
    }),
    attachments: normalizeAttachments(prev.attachments),
    instrument: prev.instrument ?? null,
    pointFunction,
    status: /** @type {const} */ ('ok'),
    notApplicable: false,
    measureLater: false,
    needsRecollect: false,
    spreadAccepted: false,
    asBuiltMm: null,
    safeMm: null,
    finalMm: null,
    adoptedValueMm: null,
    adoptionMethod: null,
    adoptionReason: null,
    reading1: null,
    reading2: null,
    reading3: null,
    minMm: null,
    maxMm: null,
    meanMm: null,
    medianMm: null,
    spreadMm: null,
    updatedAt: nextMeasureStamp(prev.updatedAt, session),
  };
  const withMeasure = {
    ...session,
    measures: { ...(session.measures || {}), [id]: entry },
  };
  return {
    ok: true,
    session: applyFieldControls(invalidateFrozenForMeasureId(withMeasure, id, 'reading')),
    entry,
  };
}

export function measureHasRecordedValue(entry) {
  if (!entry) return false;
  if (entry.status === 'unmeasured') return true;
  if (entry.notApplicable) return true;
  if (entry.asBuiltMm != null && Number.isFinite(Number(entry.asBuiltMm))) return true;
  if (entry.reading1 != null || entry.reading2 != null || entry.reading3 != null) return true;
  return false;
}

/**
 * Registra 3 leituras para um ponto de medida e aplica consenso as-built + seguro.
 * Entradas na unidade do projeto (ou com sufixo mm/cm/m); armazenamento sempre em mm.
 * @param {import('./session.js').Session} session
 * @param {string} measureId
 * @param {number|string} r1
 * @param {number|string} r2
 * @param {number|string} r3
 * @param {string} [notes]
 * @param {string} [customLabel]
 * @param {{ acquisition?: object, face?: import('./intExt.js').MeasureFace, instrument?: string|null, hostWallId?: string|null, swing?: string|null, plumbDirection?: string|null, planeKind?: string|null, minPosition?: string|null, geometricRole?: string|null, pointsConfirmed?: boolean, planeConfirmed?: boolean, stationMm?: number|null, plumbBaseHeightMm?: number|null, plumbStartHeightMm?: number|null, plumbEndHeightMm?: number|null, plumbPositionXMm?: number|null, instrumentResolutionMm?: number|null, instrumentDeclaredAccuracyMm?: number|null, evidencePhotoIds?: string[], evidenceLinks?: Array<{ photoId: string, kind?: string, region?: { u: number, v: number, w: number, h: number }|null }> }} [opts]
 * @returns {{ session: import('./session.js').Session, result: import('./consensus.js').TripleResult, warnings: string[] }}
 */
export function recordTripleMeasure(
  session,
  measureId,
  r1,
  r2,
  r3,
  notes = '',
  customLabel,
  opts = {}
) {
  const id = resolveCanonicalMeasureId(measureId);
  const settings = session.settings || createProjectSettings();
  const allowNegative = allowsSignedMeasure(id);
  const parsed = parseTripleToMm(r1, r2, r3, { ...settings, allowNegative });
  const warnings = parsed.warnings || [];
  const prev = session.measures[id] || session.measures[measureId];
  // Instrumento resolvido ANTES do consenso: a tolerância de spread depende
  // dele (trena dispersa mais que laser — resolveSpreadToleranceMm).
  const instrument = opts.instrument != null ? opts.instrument : (prev?.instrument ?? null);
  const tol = resolveSpreadToleranceMm(session.toleranceMm ?? settings.toleranceMm, instrument);
  const label =
    typeof customLabel === 'string'
      ? clampSurveyText(customLabel, CUSTOM_LABEL_MAX) || null
      : prev?.customLabel || null;
  /** @type {import('./intExt.js').MeasureFace} */
  let face = null;
  if (faceAppliesToMeasure(id)) {
    face = normalizeFace(opts.face) || normalizeFace(prev?.face) || defaultFaceForMeasure(id);
  }

  if (parsed.ok === false) {
    const result = finalizeTriple(null, null, null, tol);
    result.reason = measureHasRecordedValue(prev)
      ? parsed.reason
        ? `${parsed.reason} Medida anterior preservada.`
        : 'Leituras inválidas. Medida anterior preservada.'
      : parsed.reason;
    return { session, result, warnings };
  }

  // Leituras permanecem como evidência; a precisão do projeto quantiza as
  // cota as-built depois de média/mediana/outlier; seguro preserva o mínimo observado.
  // Invariante: safeMm ≤ minMm e safeMm ≤ asBuiltMm, sem arredondar o mínimo para cima.
  const [p1, p2, p3] = parsed.mm;
  const [e1, e2, e3] = Array.isArray(parsed.exactMm) ? parsed.exactMm : [p1, p2, p3];
  const sampleMode = sampleModeForMeasureId(id);
  const result = finalizeTriple(p1, p2, p3, tol, undefined, { sampleMode, allowNegative });
  /** @type {number|null} */
  let canonicalMm = null;
  /** @type {number|null} */
  let safePublished =
    result.safeMm != null && Number.isFinite(Number(result.safeMm)) ? Number(result.safeMm) : null;
  if (result.ok && result.asBuiltMm != null) {
    // Arredondamento de exibição não altera o armazenado nem a validação (NT T13).
    canonicalMm = result.asBuiltMm;
    if (safePublished != null) {
      safePublished = floorTenthMm(
        Math.min(safePublished, canonicalMm, result.minMm, p1, p2, p3, e1, e2, e3)
      );
    }
  }
  result.asBuiltMm = canonicalMm;
  result.finalMm = canonicalMm;
  result.safeMm = safePublished;

  /** @type {import('./session.js').MeasureEntry} */
  const entry = {
    id,
    reading1: p1,
    reading2: p2,
    reading3: p3,
    acquisition: opts.acquisition
      ? normalizeAcquisition(opts.acquisition, { reading1: p1, reading2: p2, reading3: p3 })
      : manualAcquisition({ reading1: p1, reading2: p2, reading3: p3 }, sampleMode),
    minMm: result.minMm,
    maxMm: result.maxMm,
    meanMm: result.meanMm,
    medianMm: result.medianMm,
    asBuiltMm: canonicalMm,
    safeMm: safePublished,
    finalMm: canonicalMm,
    designMm: normalizeDesignMm(prev?.designMm),
    designFace: normalizeDesignFace(prev?.designFace),
    spreadMm: result.spreadMm,
    usedMedianForOutlier: Boolean(result.usedMedianForOutlier),
    sampleMode,
    needsRecollect: result.needsRecollect,
    spreadAccepted: false,
    notApplicable: false,
    measureLater: false,
    status: result.ok ? 'ok' : 'recollect',
    notes: clampSurveyText(notes || '', MEASURE_NOTES_MAX),
    customLabel: label,
    face,
    instrument,
    acquisitionCriterion: {
      id: 'instrument_repeat_acquisition',
      version: 1,
      toleranceMm: tol,
      baseToleranceMm: session.toleranceMm ?? settings.toleranceMm,
      instrument,
      sampleMode,
    },
    attachments: normalizeAttachments(prev?.attachments),
    updatedAt: nextMeasureStamp(prev?.updatedAt, session),
    minPosition:
      minPositionFromReadings(id, p1, p2, p3, result.minMm) ??
      normalizeReadingPosition(opts.minPosition ?? prev?.minPosition),
    plumbDirection: normalizePlumbDirection(opts.plumbDirection ?? prev?.plumbDirection),
    hostWallId: normalizeHostWallId(opts.hostWallId ?? prev?.hostWallId),
    swing: normalizeDoorSwing(opts.swing ?? prev?.swing),
    planeKind: normalizePlaneKind(opts.planeKind ?? prev?.planeKind),
    geometricRole: opts.geometricRole || prev?.geometricRole || null,
    adoptedValueMm: canonicalMm,
    adoptionMethod: result.usedMedianForOutlier ? 'median' : 'mean',
    adoptionReason: result.usedMedianForOutlier
      ? 'mediana por outlier claro'
      : 'média das três leituras do mesmo grupo',
    uncertaintyStatus: 'not_evaluated',
    observationLimitation: null,
    spreadException: null,
    alertAcknowledgedSignature: null,
    alertAcknowledgedAt: null,
    pointsConfirmed: Boolean(opts.pointsConfirmed ?? prev?.pointsConfirmed),
    planeConfirmed: Boolean(opts.planeConfirmed ?? prev?.planeConfirmed),
  };
  const stationMm = resolveStationMm(opts, prev);
  if (typeof stationMm === 'number') entry.stationMm = stationMm;
  for (const numKey of [
    'plumbBaseHeightMm',
    'plumbStartHeightMm',
    'plumbEndHeightMm',
    'plumbPositionXMm',
    'instrumentResolutionMm',
    'instrumentDeclaredAccuracyMm',
  ]) {
    const hasExplicit = Boolean(opts && Object.prototype.hasOwnProperty.call(opts, numKey));
    const rawVal = hasExplicit ? opts[numKey] : prev?.[numKey];
    if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
      entry[numKey] = canonicalStoredMm(rawVal);
    } else if (hasExplicit && rawVal === null) {
      entry[numKey] = null;
    }
  }
  if (Array.isArray(opts?.evidencePhotoIds) || Array.isArray(prev?.evidencePhotoIds)) {
    entry.evidencePhotoIds = normalizeEvidencePhotoIds(
      opts?.evidencePhotoIds ?? prev?.evidencePhotoIds
    );
  }
  if (Array.isArray(opts?.evidenceLinks) || Array.isArray(prev?.evidenceLinks)) {
    entry.evidenceLinks = normalizeEvidenceLinks(opts?.evidenceLinks ?? prev?.evidenceLinks);
  }
  if (typeof prev?.pointFunction === 'string' && prev.pointFunction.trim()) {
    entry.pointFunction = prev.pointFunction;
  }

  const withMeasure = {
    ...session,
    lastInstrument:
      instrument === 'd9' || instrument === 'tape' ? instrument : (session.lastInstrument ?? null),
    measures: { ...session.measures, [id]: entry },
    unitWarnings: warnings,
    surveyedAt: session.surveyedAt || new Date().toISOString(),
  };
  return {
    session: applyFieldControls(invalidateFrozenForMeasureId(withMeasure, id, 'reading')),
    result,
    warnings,
  };
}

/**
 * Válvula de escape do spread (F2.2 do PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE):
 * aceita um ponto preso em 'recollect' por spread alto, usando a MEDIANA das
 * 3 leituras já registradas como as-built e o MÍNIMO como seguro — nada é
 * inventado, o dado observado é aceito com ressalva explícita
 * (`spreadAccepted: true`), que a revisão e os exports carregam adiante.
 * Uma recoleta posterior com spread ok limpa a flag (recordTripleMeasure
 * sempre grava `spreadAccepted: false`).
 * @param {import('./session.js').Session} session
 * @param {string} measureId
 * @param {{ reason?: string, responsible?: string, purpose?: string, remainingRestriction?: string }} [exception]
 * @returns {{ ok: true, session: import('./session.js').Session, entry: import('./session.js').MeasureEntry }
 *          | { ok: false, reason: string, session: import('./session.js').Session }}
 */
export function acceptSpreadMeasure(session, measureId, exception = {}) {
  const id = resolveCanonicalMeasureId(measureId);
  const prev = session.measures[id] || session.measures[measureId];
  if (!prev || prev.status !== 'recollect') {
    return { ok: false, reason: 'not_recollect', session };
  }
  if (prev.medianMm == null || prev.minMm == null) {
    // 'recollect' sem leituras (ex.: parse inválido) não tem o que aceitar.
    return { ok: false, reason: 'no_readings', session };
  }
  const asBuiltMm = prev.medianMm;
  const safeMm = Math.min(prev.minMm, asBuiltMm);
  const spreadException = {
    reason:
      typeof exception.reason === 'string' && exception.reason.trim()
        ? exception.reason.trim()
        : 'spread_aceito_pelo_operador',
    responsible:
      typeof exception.responsible === 'string' && exception.responsible.trim()
        ? exception.responsible.trim()
        : session.surveyorName || 'operador',
    purpose:
      typeof exception.purpose === 'string' && exception.purpose.trim()
        ? exception.purpose.trim()
        : 'continuar_coleta',
    remainingRestriction:
      typeof exception.remainingRestriction === 'string' && exception.remainingRestriction.trim()
        ? exception.remainingRestriction.trim()
        : 'A regra de repetição permanece fail; o aceite não aprova o ponto nem libera fabricação.',
    ruleStatus: 'fail',
  };
  /** @type {import('./session.js').MeasureEntry} */
  const entry = {
    ...prev,
    asBuiltMm,
    finalMm: asBuiltMm,
    safeMm,
    adoptedValueMm: asBuiltMm,
    adoptionMethod: 'median',
    adoptionReason: 'mediana das três leituras; exceção de spread sem alterar amplitude',
    needsRecollect: false,
    spreadAccepted: true,
    spreadException,
    repeatRuleStatus: 'fail',
    status: 'ok',
    updatedAt: nextMeasureStamp(prev.updatedAt, session),
  };
  return {
    ok: true,
    session: applyFieldControls(
      invalidateFrozenForMeasureId(
        { ...session, measures: { ...session.measures, [id]: entry } },
        id,
        'spread_exception'
      )
    ),
    entry,
  };
}

/**
 * Marca ponto como ausente / N/A (ex.: sem rodapé nesta parede).
 * Não inventa valor numérico — registra só o fato da ausência.
 * @param {import('./session.js').Session} session
 * @param {string} measureId
 * @param {string} [notes]
 * @returns {import('./session.js').Session}
 */
export function markMeasureAbsent(session, measureId, notes = '') {
  const id = resolveCanonicalMeasureId(measureId);
  const prev = session.measures[id] || session.measures[measureId];
  const noteText =
    (notes || prev?.notes || '').trim() || 'Elemento ausente neste trecho/ambiente (N/A).';
  /** @type {import('./session.js').MeasureEntry} */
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
    adoptedValueMm: null,
    adoptionMethod: null,
    adoptionReason: null,
    designMm: normalizeDesignMm(prev?.designMm),
    designFace: normalizeDesignFace(prev?.designFace),
    spreadMm: null,
    usedMedianForOutlier: false,
    needsRecollect: false,
    notApplicable: true,
    measureLater: false,
    status: 'absent',
    alertAcknowledgedSignature: null,
    alertAcknowledgedAt: null,
    notes: noteText,
    customLabel: prev?.customLabel || null,
    face: null,
    instrument: prev?.instrument ?? null,
    attachments: normalizeAttachments(prev?.attachments),
    ...(prev?.syncResolvedRevisionIds
      ? { syncResolvedRevisionIds: normalizeResolvedRevisionIds(prev.syncResolvedRevisionIds) }
      : {}),
    ...(Array.isArray(prev?.evidencePhotoIds) && prev.evidencePhotoIds.length
      ? { evidencePhotoIds: normalizeEvidencePhotoIds(prev.evidencePhotoIds) }
      : {}),
    ...(Array.isArray(prev?.evidenceLinks) && prev.evidenceLinks.length
      ? { evidenceLinks: normalizeEvidenceLinks(prev.evidenceLinks) }
      : {}),
    updatedAt: nextMeasureStamp(prev?.updatedAt, session),
  };
  return applyFieldControls(
    invalidateFrozenForMeasureId(
      {
        ...session,
        measures: { ...session.measures, [id]: entry },
      },
      id,
      'measure_absent'
    )
  );
}

/**
 * Registra uma restrição comprovada; o ponto permanece pendente de medição.
 * Foto anexada à própria etapa ou referência explícita identifica a evidência.
 * @param {import('./session.js').Session} session
 * @param {string} measureId
 * @param {string} reason
 * @param {string} [evidenceRef]
 * @returns {{ ok: boolean, session: import('./session.js').Session, reason?: string }}
 */
export function markMeasureUnmeasured(session, measureId, reason, evidenceRef = '') {
  const id = resolveCanonicalMeasureId(measureId);
  const prev = session.measures[id] || session.measures[measureId];
  const reasonText = typeof reason === 'string' ? reason.trim() : '';
  const evidenceText = typeof evidenceRef === 'string' ? evidenceRef.trim() : '';
  if (!reasonText)
    return { ok: false, session, reason: 'Informe por que esta medida não pôde ser coletada.' };
  const attachments = normalizeAttachments(prev?.attachments);
  if (!evidenceText && !attachments.length) {
    return {
      ok: false,
      session,
      reason: 'Anexe uma foto da restrição ou identifique a foto/ponto que a comprova.',
    };
  }
  const entry = emptyMeasureEntry(id, prev?.notes || '', {
    status: 'unmeasured',
    unmeasuredReason: reasonText,
    evidenceRef: evidenceText || null,
    designMm: prev?.designMm,
    designFace: prev?.designFace,
    customLabel: prev?.customLabel,
    face: prev?.face,
    instrument: prev?.instrument,
    attachments,
    hostWallId: prev?.hostWallId,
    swing: prev?.swing,
    plumbDirection: prev?.plumbDirection,
    planeKind: prev?.planeKind,
    syncResolvedRevisionIds: prev?.syncResolvedRevisionIds,
    evidencePhotoIds: prev?.evidencePhotoIds,
    evidenceLinks: prev?.evidenceLinks,
    updatedAt: nextMeasureStamp(prev?.updatedAt, session),
  });
  return {
    ok: true,
    session: applyFieldControls(
      invalidateFrozenForMeasureId(
        { ...session, measures: { ...session.measures, [id]: entry } },
        id,
        'measure_unmeasured'
      )
    ),
  };
}

/**
 * Remove marcação N/A (ou medir depois) e volta o ponto a pendente (para medir de verdade).
 * @param {import('./session.js').Session} session
 * @param {string} measureId
 * @returns {import('./session.js').Session}
 */
export function clearMeasureAbsent(session, measureId) {
  const id = resolveCanonicalMeasureId(measureId);
  const prev = session.measures[id] || session.measures[measureId];
  if (
    !prev?.notApplicable &&
    prev?.status !== 'absent' &&
    !prev?.measureLater &&
    prev?.status !== 'later' &&
    prev?.status !== 'unmeasured'
  )
    return session;
  const SYSTEM_NA_NOTES = new Set([
    'Elemento ausente neste trecho/ambiente (N/A).',
    'Medir depois (pendência de campo).',
    'Ausente neste ambiente',
    'Não existe',
    'Does not exist',
    'Medir depois',
    'Measure later',
    'Não acessível',
    'Not accessible',
  ]);
  const cleanedNotes =
    typeof prev.notes === 'string' && SYSTEM_NA_NOTES.has(prev.notes.trim()) ? '' : prev.notes;
  const entry = emptyMeasureEntry(id, cleanedNotes, {
    acquisition: {
      schemaVersion: 1,
      collectionRevisionId: 'mrev_' + globalThis.crypto.randomUUID(),
      sampleMode: sampleModeForMeasureId(id),
      samples: [],
    },
    designMm: prev.designMm,
    designFace: prev.designFace,
    customLabel: prev.customLabel,
    face: prev.face,
    instrument: null,
    attachments: prev.attachments,
    hostWallId: prev.hostWallId,
    swing: prev.swing,
    plumbDirection: prev.plumbDirection,
    planeKind: prev.planeKind,
    syncResolvedRevisionIds: prev.syncResolvedRevisionIds,
    evidencePhotoIds: prev.evidencePhotoIds,
    evidenceLinks: prev.evidenceLinks,
    updatedAt: nextMeasureStamp(prev.updatedAt, session),
  });
  const rest = { ...session.measures, [id]: entry };
  if (measureId !== id) delete rest[measureId];
  return applyFieldControls(
    invalidateFrozenForMeasureId({ ...session, measures: rest }, id, 'measure_clear')
  );
}

/**
 * Descarta completamente as leituras registradas de uma medida (ex.: ação rápida "Descartar leitura"
 * em alertas opcionais da Revisão ou botão "Refazer" na coleta), retornando a etapa ao estado não coletado
 * sem metadados metrológicos/adoção residuais.
 * @param {import('./session.js').Session} session
 * @param {string} measureId
 * @param {{ preserveNotes?: boolean, preserveTradeMeta?: boolean, preserveInstrument?: boolean }} [opts]
 * @returns {import('./session.js').Session}
 */
export function discardMeasureReadings(session, measureId, opts = {}) {
  const id = resolveCanonicalMeasureId(measureId);
  const prev = session?.measures?.[id] || session?.measures?.[measureId];
  if (!prev) return session;
  const keepNotes = opts.preserveNotes === true ? prev.notes || '' : '';
  const keepTrade = opts.preserveTradeMeta === true;
  const keepInstrument = opts.preserveInstrument === true ? (prev.instrument ?? null) : null;
  const entry = emptyMeasureEntry(id, keepNotes, {
    acquisition: {
      schemaVersion: 1,
      collectionRevisionId: 'mrev_' + globalThis.crypto.randomUUID(),
      sampleMode: sampleModeForMeasureId(id),
      samples: [],
    },
    designMm: prev.designMm,
    designFace: prev.designFace,
    customLabel: prev.customLabel,
    face: prev.face,
    instrument: keepInstrument,
    attachments: prev.attachments,
    hostWallId: prev.hostWallId,
    syncResolvedRevisionIds: prev.syncResolvedRevisionIds,
    ...(keepTrade
      ? {
          swing: prev.swing,
          plumbDirection: prev.plumbDirection,
          planeKind: prev.planeKind,
        }
      : {}),
    updatedAt: nextMeasureStamp(prev.updatedAt, session),
  });
  if (keepTrade) {
    if (typeof prev.stationMm === 'number' && Number.isFinite(prev.stationMm)) {
      entry.stationMm = canonicalStoredMm(prev.stationMm);
    }
    for (const numKey of [
      'plumbBaseHeightMm',
      'plumbStartHeightMm',
      'plumbEndHeightMm',
      'plumbPositionXMm',
    ]) {
      const val = prev[numKey];
      if (typeof val === 'number' && Number.isFinite(val)) {
        entry[numKey] = canonicalStoredMm(val);
      }
    }
  }
  if (Array.isArray(prev.evidencePhotoIds) && prev.evidencePhotoIds.length) {
    entry.evidencePhotoIds = normalizeEvidencePhotoIds(prev.evidencePhotoIds);
  }
  if (Array.isArray(prev.evidenceLinks) && prev.evidenceLinks.length) {
    entry.evidenceLinks = normalizeEvidenceLinks(prev.evidenceLinks);
  }
  const rest = { ...session.measures, [id]: entry };
  if (measureId !== id) delete rest[measureId];
  return applyFieldControls(
    invalidateFrozenForMeasureId({ ...session, measures: rest }, id, 'measure_discard')
  );
}

/**
 * Ponto resolvido para progresso: medido OK ou explicitamente ausente (N/A).
 * “Medir depois” NÃO conta como resolvido (pendência de revisão).
 * @param {import('./session.js').MeasureEntry|undefined|null} entry
 * @returns {boolean}
 */
export function isMeasureResolved(entry) {
  if (!entry) return false;
  if (entry.status === 'unmeasured') return false;
  if (entry.measureLater || entry.status === 'later') return false;
  if (entry.notApplicable || entry.status === 'absent') return true;
  if (
    entry.status === 'ok' &&
    !entry.needsRecollect &&
    typeof entry.pointFunction === 'string' &&
    entry.pointFunction.trim()
  )
    return true;
  return Number.isFinite(entry.asBuiltMm) && !entry.needsRecollect && entry.status === 'ok';
}

function checklistKindForStep(step, entry) {
  let kind = classifyMeasureForChecklist(entry);
  if (step?.blocksNa && (entry?.notApplicable || entry?.status === 'absent')) kind = 'missing';
  else if (step?.stale && kind === 'ok') kind = 'recollect';
  return kind;
}

/**
 * Classifica um ponto de medida para o checklist “o que falta”.
 * @param {import('./session.js').MeasureEntry|undefined|null} entry
 * @returns {import('./session.js').ChecklistKind}
 */
export function classifyMeasureForChecklist(entry) {
  if (!entry) return 'missing';
  if (entry.status === 'unmeasured') return 'partial';
  if (entry.measureLater || entry.status === 'later') return 'partial';
  if (entry.notApplicable || entry.status === 'absent') return 'absent';
  if (entry.needsRecollect || entry.status === 'recollect') return 'recollect';
  if (isMeasureResolved(entry)) return 'ok';
  // alguma leitura sem finalizar
  if (
    entry.reading1 != null ||
    entry.reading2 != null ||
    entry.reading3 != null ||
    (entry.notes && String(entry.notes).trim())
  ) {
    return 'partial';
  }
  return 'missing';
}

/**
 * Checklist prioritizado do que falta na coleta (D-P3).
 * Ordem de ação: recoletas → parciais → pendentes (nunca medidos).
 *
 * @param {import('./session.js').Session} session
 * @param {{ id: string, title?: string, kind?: string, required?: boolean }[]} measureSteps
 *   passos de medida já filtrados pelo escopo (perfil/módulos/qty)
 * @returns {import('./session.js').MissingChecklist}
 */
export function buildMissingChecklist(session, measureSteps) {
  const sinkReports = isFocusedProject(session)
    ? []
    : (session.proSequence || [])
        .filter((it) => it.kind === 'opening')
        .filter((it) => it.sinkAssembly)
        .map((it) => ({ opening: it, report: sinkAssemblySummary(session, it) }));
  const sinkFields = new Map(
    sinkReports.flatMap(({ report }) => report.fields.map((field) => [field.id, field]))
  );
  const steps = Array.isArray(measureSteps) ? measureSteps : [];
  /** @type {import('./session.js').ChecklistItem[]} */
  const missing = [];
  /** @type {import('./session.js').ChecklistItem[]} */
  const recollect = [];
  /** @type {import('./session.js').ChecklistItem[]} */
  const partial = [];
  let ok = 0;
  let absent = 0;

  for (const step of steps) {
    if (!step?.id) continue;
    if (step.kind && step.kind !== 'measure') continue;
    if (step.required === false) continue;
    if (!isSurveyDebtStep(session, step.id)) continue;
    const entry = session?.measures?.[step.id];
    const sinkField = sinkFields.get(step.id);
    const kind = Object.values(session.measureConflicts || {}).some((c) => c.measureId === step.id)
      ? 'recollect'
      : sinkField && sinkField.status !== 'measured'
        ? entry?.status === 'recollect'
          ? 'recollect'
          : entry
            ? 'partial'
            : 'missing'
        : checklistKindForStep(step, entry);
    const title = (entry && displayMeasureTitle(step, entry)) || step.title || step.id;
    const item = {
      id: step.id,
      title,
      kind,
      priority: kind === 'recollect' ? 0 : kind === 'partial' ? 1 : kind === 'missing' ? 2 : 9,
    };
    if (kind === 'ok') ok += 1;
    else if (kind === 'absent') absent += 1;
    else if (kind === 'recollect') recollect.push(item);
    else if (kind === 'partial') partial.push(item);
    else missing.push(item);
  }

  let sinkExtra = 0;
  for (const { opening, report } of sinkReports) {
    for (const field of report.fields.filter((f) => f.kind === 'note' && f.status !== 'measured')) {
      missing.push({
        id: field.id,
        title: field.title + ' · falta registro/evidência',
        kind: 'missing',
        priority: 2,
      });
      sinkExtra++;
    }
    for (const presence of report.presencePending) {
      missing.push({
        id: report.fields[0]?.id || opening.offsetMeasureId,
        title: 'Pia ' + opening.order + ' · ' + presence.title,
        kind: 'missing',
        priority: 2,
      });
      sinkExtra++;
    }
    for (const issue of report.issues.filter((i) => sinkFields.get(i.id)?.status === 'measured')) {
      recollect.push({
        id: issue.id,
        title: issue.title + ' · ' + issue.message,
        kind: 'recollect',
        priority: 0,
      });
      sinkExtra++;
    }
  }
  const actionItems = [...recollect, ...partial, ...missing];
  const total =
    steps.filter(
      (s) =>
        s?.id &&
        (!s.kind || s.kind === 'measure') &&
        s.required !== false &&
        isSurveyDebtStep(session, s.id)
    ).length + sinkExtra;
  const complete = actionItems.length === 0 && total > 0;
  let summaryLine;
  if (total === 0) {
    summaryLine = 'Nenhum ponto de medida no escopo atual.';
  } else if (complete) {
    summaryLine = `Coleta completa: ${ok} OK · ${absent} N/A · ${total} no escopo.`;
  } else {
    summaryLine = `Faltam ${actionItems.length} de ${total} · ${ok} OK · ${absent} N/A · ${recollect.length} recoletas · ${partial.length} parciais · ${missing.length} pendentes.`;
  }

  return {
    total,
    ok,
    absent,
    missing,
    recollect,
    partial,
    actionItems,
    complete,
    summaryLine,
  };
}

/**
 * Checklist COMPLETO (todos os pontos do escopo, não só os pendentes),
 * agrupado por seção — base do Modo Livre: navegar sem ordem fixa, tocando
 * em qualquer medida (feito ou não) para abrir/corrigir. Reaproveita a
 * mesma classificação de `buildMissingChecklist`; a diferença é incluir
 * também os itens 'ok'/'absent' e agrupar por `step.section` em vez de
 * filtrar para uma lista única de ação.
 * @param {import('./session.js').Session} session
 * @param {{ id: string, title?: string, kind?: string, section?: string }[]} measureSteps
 * @returns {{ sections: { section: string, items: import('./session.js').ChecklistItem[] }[] }}
 */
export function buildFullMeasureChecklist(session, measureSteps) {
  const steps = Array.isArray(measureSteps) ? measureSteps : [];
  /** @type {Map<string, import('./session.js').ChecklistItem[]>} */
  const bySection = new Map();
  for (const step of steps) {
    if (!step?.id) continue;
    if (step.kind && step.kind !== 'measure') continue;
    if (!isSurveyDebtStep(session, step.id)) continue;
    const entry = session?.measures?.[step.id];
    const kind = checklistKindForStep(step, entry);
    const title = (entry && displayMeasureTitle(step, entry)) || step.title || step.id;
    const priority = kind === 'recollect' ? 0 : kind === 'partial' ? 1 : kind === 'missing' ? 2 : 9;
    const section = step.section || '';
    const list = bySection.get(section) || [];
    list.push({ id: step.id, title, kind, priority });
    bySection.set(section, list);
  }
  return {
    sections: Array.from(bySection.entries()).map(([section, items]) => ({ section, items })),
  };
}

function normalizeResolvedRevisionIds(value) {
  if (
    !Array.isArray(value) ||
    value.length > 128 ||
    value.some((id) => typeof id !== 'string' || !/^[A-Za-z0-9._:-]{1,160}$/.test(id))
  )
    throw new Error('Revisões resolvidas inválidas.');
  return [...new Set(value)];
}

/** Hydration boundary: legacy plain numeric strings become integer mm once. */
export function normalizeCanonicalMeasureFields(entry) {
  const next = { ...entry };
  if (next.acquisitionCriterion)
    next.acquisitionCriterion = normalizeAcquisitionCriterion(next.acquisitionCriterion);
  for (const key of ['asBuiltMm', 'safeMm', 'finalMm', 'adoptedValueMm']) {
    if (!(key in next)) continue;
    const raw = next[key];
    if (typeof raw === 'string') {
      if (!raw.trim()) {
        next[key] = null;
        continue;
      }
      if (!/^[+-]?\d+(?:\.\d+)?$/.test(raw.trim()))
        throw new Error('Medida canônica inválida: ' + key);
      next[key] = canonicalStoredMm(Number(raw));
    } else next[key] = canonicalStoredMm(raw);
  }
  if (typeof next.notes === 'string') next.notes = clampSurveyText(next.notes, MEASURE_NOTES_MAX);
  if (typeof next.customLabel === 'string')
    next.customLabel = clampSurveyText(next.customLabel, CUSTOM_LABEL_MAX) || null;
  if (typeof next.unmeasuredReason === 'string')
    next.unmeasuredReason = clampSurveyText(next.unmeasuredReason, UNMEASURED_REASON_MAX) || null;
  if (typeof next.evidenceRef === 'string')
    next.evidenceRef = clampSurveyText(next.evidenceRef, EVIDENCE_REF_MAX) || null;
  if ('alertAcknowledgedSignature' in next) {
    next.alertAcknowledgedSignature =
      typeof next.alertAcknowledgedSignature === 'string' && next.alertAcknowledgedSignature.trim()
        ? next.alertAcknowledgedSignature.trim().slice(0, 240)
        : null;
  }
  if ('alertAcknowledgedAt' in next) {
    next.alertAcknowledgedAt =
      typeof next.alertAcknowledgedAt === 'string' && next.alertAcknowledgedAt.trim()
        ? next.alertAcknowledgedAt.trim().slice(0, 48)
        : null;
  }
  if (Array.isArray(next.evidencePhotoIds)) {
    next.evidencePhotoIds = normalizeEvidencePhotoIds(next.evidencePhotoIds);
  }
  if (Array.isArray(next.evidenceLinks)) {
    next.evidenceLinks = normalizeEvidenceLinks(next.evidenceLinks);
  }
  // §6.4: Informação qualitativa vazia nunca deve permanecer classificada como 'ok' (coletada).
  if (
    typeof next.id === 'string' &&
    /(?:^|::|_)electrical_(?:\d+_)?function$/.test(next.id) &&
    next.status === 'ok' &&
    !normalizePointFunction(next.pointFunction)
  ) {
    next.status = 'pending';
    next.pointFunction = null;
  }
  const evidenceIssues = measureEvidenceIssues(next);
  if (evidenceIssues.length) next.evidenceIssues = evidenceIssues;
  else delete next.evidenceIssues;
  if (next.safeMm != null && Number.isFinite(Number(next.safeMm))) {
    const caps = [next.minMm, next.asBuiltMm, next.reading1, next.reading2, next.reading3].filter(
      (v) => typeof v === 'number' && Number.isFinite(v)
    );
    if (caps.length) next.safeMm = floorTenthMm(Math.min(Number(next.safeMm), ...caps));
    else if (next.asBuiltMm == null) next.safeMm = null;
  }
  return next;
}

function normalizeAcquisitionCriterion(raw) {
  if (
    raw?.id !== 'instrument_repeat_acquisition' ||
    raw.version !== 1 ||
    !Number.isFinite(raw.toleranceMm) ||
    raw.toleranceMm < 0 ||
    !Number.isFinite(raw.baseToleranceMm) ||
    raw.baseToleranceMm < 0
  )
    return null;
  return {
    id: raw.id,
    version: 1,
    toleranceMm: raw.toleranceMm,
    baseToleranceMm: raw.baseToleranceMm,
    instrument: typeof raw.instrument === 'string' ? raw.instrument : null,
    sampleMode: raw.sampleMode === 'spatial' ? 'spatial' : 'repeat',
  };
}

/**
 * Normaliza lista reutilizável de IDs de fotos/ativos vinculados à medição (§23).
 * @param {unknown} raw
 * @returns {string[]}
 */
export function normalizeEvidencePhotoIds(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const id = item.trim();
    if (!id || id.length > 160 || !/^[A-Za-z0-9._:-]+$/.test(id)) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= 24) break;
  }
  return out;
}

/**
 * Normaliza vínculos individuais de evidência com região normalizada opcional (§23).
 * @param {unknown} raw
 */
export function normalizeEvidenceLinks(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = /** @type {Record<string, unknown>} */ (item);
    const photoId = typeof rec.photoId === 'string' ? rec.photoId.trim() : '';
    if (!photoId || photoId.length > 160 || !/^[A-Za-z0-9._:-]+$/.test(photoId)) continue;
    /** @type {{ u: number, v: number, w: number, h: number }|null} */
    let region = null;
    if (rec.region && typeof rec.region === 'object') {
      const rg = /** @type {Record<string, unknown>} */ (rec.region);
      const u = Number(rg.u);
      const v = Number(rg.v);
      const w = Number(rg.w);
      const h = Number(rg.h);
      if ([u, v, w, h].every((n) => Number.isFinite(n) && n >= 0 && n <= 1)) {
        region = { u, v, w, h };
      }
    }
    out.push({
      photoId,
      kind: typeof rec.kind === 'string' ? rec.kind.slice(0, 32) : 'photo',
      region,
      entityId: typeof rec.entityId === 'string' ? rec.entityId.slice(0, 80) : null,
      face: typeof rec.face === 'string' ? rec.face.slice(0, 24) : null,
      anomaly: typeof rec.anomaly === 'string' ? rec.anomaly.slice(0, 120) : null,
      revision:
        typeof rec.revision === 'number' && Number.isFinite(rec.revision) ? rec.revision : null,
    });
    if (out.length >= 24) break;
  }
  return out;
}
