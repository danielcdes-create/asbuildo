// @ts-check
/**
 * Estado documental puro do levantamento (tipo de visita, estado da obra,
 * datum, versão, invalidação de congelamento e assinatura de integridade de
 * fabricação). Módulo folha para preservar o DAG acíclico de `js/domain/`.
 */

import { spatialFamilyForMeasureId } from './sampleStrategy.js';
import { stablePhotoJson } from './photoDimensionMerge.js';
import {
  activeSurveyProject,
  extractSessionProjectDocState,
  unambiguousLegacyProjectMeasureId,
  updateSurveyProject,
} from './surveyProjects.js';

/** @typedef {'preliminary'|'check'|'final'} SurveyType */
/** @typedef {'subfloor'|'finished'|'mixed'} WorkFloorState */
/** @typedef {'existing'|'pending'} FinishedFloorStatus */
/** @typedef {'draft'|'field_complete'|'planning_ready'} CompletenessStatus */
/** @typedef {'bottom'|'mid'|'top'} ReadingPosition */
/** @typedef {'in'|'out'|'unknown'} PlumbDirection */
/** @typedef {'in'|'out'|'sliding'|'unknown'} DoorSwing */
/** @typedef {'masonry'|'drywall'|'shaft'|'other'} PlaneKind */

/**
 * @typedef {{
 *   floor: WorkFloorState|'';
 *   pendingFinishes: string[];
 *   notes: string;
 * }} WorkCondition
 * @typedef {{
 *   originNote: string;
 *   originPhotoId: string|null;
 *   levelMarkMm: number|null;
 *   levelMarkLabel: string;
 * }} SurveyDatum
 */

export const SURVEY_TYPES = /** @type {const} */ (['preliminary', 'check', 'final']);
export const WORK_FLOOR_STATES = /** @type {const} */ (['subfloor', 'finished', 'mixed']);
export const FINISHED_FLOOR_STATUSES = /** @type {const} */ (['existing', 'pending']);
export const PENDING_FINISH_IDS = /** @type {const} */ ([
  'floor_finish',
  'stone',
  'electrical',
  'tile',
  'paint',
]);
export const COMPLETENESS_STATUSES = /** @type {const} */ ([
  'draft',
  'field_complete',
  'planning_ready',
]);
export const READING_POSITIONS = /** @type {const} */ (['bottom', 'mid', 'top']);
export const PLUMB_DIRECTIONS = /** @type {const} */ (['in', 'out', 'unknown']);
export const DOOR_SWINGS = /** @type {const} */ (['in', 'out', 'sliding', 'unknown']);
export const PLANE_KINDS = /** @type {const} */ (['masonry', 'drywall', 'shaft', 'other']);

/** Limite de histórico inline de revisões documentais para preservar margem BSON (< 15 MiB). */
export const MAX_DOCUMENT_REVISIONS = 50;

/**
 * @param {unknown} list
 * @returns {Record<string, any>[]}
 */
export function capDocumentRevisions(list) {
  if (!Array.isArray(list)) return [];
  const valid = list.filter((item) => item && typeof item === 'object');
  return valid.length > MAX_DOCUMENT_REVISIONS
    ? valid.slice(valid.length - MAX_DOCUMENT_REVISIONS)
    : valid;
}

/**
 * @param {unknown} raw
 * @returns {SurveyType|''}
 */
export function normalizeSurveyType(raw) {
  return SURVEY_TYPES.includes(/** @type {SurveyType} */ (raw))
    ? /** @type {SurveyType} */ (raw)
    : '';
}

/**
 * @param {unknown} raw
 * @returns {WorkFloorState|''}
 */
export function normalizeWorkFloor(raw) {
  return WORK_FLOOR_STATES.includes(/** @type {WorkFloorState} */ (raw))
    ? /** @type {WorkFloorState} */ (raw)
    : '';
}

/**
 * @param {unknown} raw
 * @returns {FinishedFloorStatus|''}
 */
export function normalizeFinishedFloorStatus(raw) {
  return FINISHED_FLOOR_STATUSES.includes(/** @type {FinishedFloorStatus} */ (raw))
    ? /** @type {FinishedFloorStatus} */ (raw)
    : '';
}

/**
 * @param {unknown} raw
 * @returns {WorkCondition}
 */
export function normalizeWorkCondition(raw) {
  const src = raw && typeof raw === 'object' ? /** @type {Record<string, unknown>} */ (raw) : {};
  const allowed = new Set(/** @type {string[]} */ ([...PENDING_FINISH_IDS]));
  const pending = Array.isArray(src.pendingFinishes)
    ? src.pendingFinishes.filter((id) => typeof id === 'string' && allowed.has(id))
    : [];
  return {
    floor: normalizeWorkFloor(src.floor),
    pendingFinishes: /** @type {string[]} */ ([...new Set(pending)]),
    notes: typeof src.notes === 'string' ? src.notes : '',
  };
}

/**
 * @param {unknown} raw
 * @returns {SurveyDatum}
 */
export function normalizeDatum(raw) {
  const src = raw && typeof raw === 'object' ? /** @type {Record<string, unknown>} */ (raw) : {};
  const mm =
    typeof src.levelMarkMm === 'number' && Number.isFinite(src.levelMarkMm)
      ? src.levelMarkMm
      : null;
  return {
    originNote: typeof src.originNote === 'string' ? src.originNote : '',
    originPhotoId:
      typeof src.originPhotoId === 'string' && src.originPhotoId.trim()
        ? src.originPhotoId.trim()
        : null,
    levelMarkMm: mm,
    levelMarkLabel: typeof src.levelMarkLabel === 'string' ? src.levelMarkLabel : '',
  };
}

/**
 * @param {unknown} raw
 * @returns {number|null}
 */
export function normalizeFinishedFloorThicknessMm(raw) {
  if (raw == null || typeof raw === 'boolean' || typeof raw === 'object') return null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim().replace(',', '.');
    if (!trimmed) return null;
    const n = Number(trimmed);
    if (!Number.isFinite(n) || n < 0) return null;
    return Number.isSafeInteger(Math.round(n)) ? Math.round(n) : null;
  }
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return null;
  return Number.isSafeInteger(Math.round(raw)) ? Math.round(raw) : null;
}

/**
 * @param {unknown} raw
 * @returns {number}
 */
export function normalizeSurveyRevision(raw) {
  const n = typeof raw === 'number' && Number.isFinite(raw) ? Math.floor(raw) : 1;
  return n >= 1 ? n : 1;
}

/**
 * @param {unknown} raw
 * @returns {CompletenessStatus}
 */
export function normalizeCompletenessStatus(raw) {
  return COMPLETENESS_STATUSES.includes(/** @type {CompletenessStatus} */ (raw))
    ? /** @type {CompletenessStatus} */ (raw)
    : 'draft';
}

/**
 * @param {unknown} raw
 * @returns {ReadingPosition|null}
 */
export function normalizeReadingPosition(raw) {
  return READING_POSITIONS.includes(/** @type {ReadingPosition} */ (raw))
    ? /** @type {ReadingPosition} */ (raw)
    : null;
}

/**
 * @param {unknown} raw
 * @returns {PlumbDirection|null}
 */
export function normalizePlumbDirection(raw) {
  return PLUMB_DIRECTIONS.includes(/** @type {PlumbDirection} */ (raw))
    ? /** @type {PlumbDirection} */ (raw)
    : null;
}

/**
 * @param {unknown} raw
 * @returns {DoorSwing|null}
 */
export function normalizeDoorSwing(raw) {
  return DOOR_SWINGS.includes(/** @type {DoorSwing} */ (raw))
    ? /** @type {DoorSwing} */ (raw)
    : null;
}

/**
 * @param {unknown} raw
 * @returns {PlaneKind|null}
 */
export function normalizePlaneKind(raw) {
  return PLANE_KINDS.includes(/** @type {PlaneKind} */ (raw))
    ? /** @type {PlaneKind} */ (raw)
    : null;
}

/**
 * @param {unknown} raw
 * @returns {string|null}
 */
export function normalizeHostWallId(raw) {
  if (typeof raw !== 'string') return null;
  const id = raw.trim();
  return id ? id : null;
}

/**
 * @returns {{
 *   surveyType: SurveyType|'';
 *   workCondition: WorkCondition;
 *   datum: SurveyDatum;
 *   finishedFloorThicknessMm: number|null;
 *   finishedFloorStatus: FinishedFloorStatus|'';
 *   surveyRevision: number;
 *   completenessStatus: CompletenessStatus;
 *   surveyedAt: string|null;
 * }}
 */
export function emptySurveyDocument() {
  return {
    surveyType: '',
    workCondition: { floor: '', pendingFinishes: [], notes: '' },
    datum: { originNote: '', originPhotoId: null, levelMarkMm: null, levelMarkLabel: '' },
    finishedFloorThicknessMm: null,
    finishedFloorStatus: '',
    surveyRevision: 1,
    completenessStatus: 'draft',
    surveyedAt: null,
  };
}

/**
 * @param {Record<string, unknown>|object} session
 */
export function applySurveyDocument(session) {
  const src = session && typeof session === 'object' ? session : {};
  const empty = emptySurveyDocument();
  return {
    surveyType: normalizeSurveyType(/** @type {{ surveyType?: unknown }} */ (src).surveyType),
    workCondition: normalizeWorkCondition(
      /** @type {{ workCondition?: unknown }} */ (src).workCondition
    ),
    datum: normalizeDatum(/** @type {{ datum?: unknown }} */ (src).datum),
    finishedFloorThicknessMm: normalizeFinishedFloorThicknessMm(
      /** @type {{ finishedFloorThicknessMm?: unknown }} */ (src).finishedFloorThicknessMm
    ),
    finishedFloorStatus: normalizeFinishedFloorStatus(
      /** @type {{ finishedFloorStatus?: unknown }} */ (src).finishedFloorStatus
    ),
    surveyRevision: normalizeSurveyRevision(
      /** @type {{ surveyRevision?: unknown }} */ (src).surveyRevision
    ),
    completenessStatus: normalizeCompletenessStatus(
      /** @type {{ completenessStatus?: unknown }} */ (src).completenessStatus
    ),
    surveyedAt:
      typeof (/** @type {{ surveyedAt?: unknown }} */ (src).surveyedAt) === 'string'
        ? /** @type {{ surveyedAt: string }} */ (src).surveyedAt
        : empty.surveyedAt,
  };
}

/**
 * Famílias em que r1/r2/r3 são Base / Meio / Alto.
 * @param {string|null|undefined} measureId
 */
export function usesNamedHeightStations(measureId) {
  const family = spatialFamilyForMeasureId(measureId);
  return family === 'wall-length' || family === 'opening-width';
}

/**
 * @param {string} measureId
 * @param {number|null} p1
 * @param {number|null} p2
 * @param {number|null} p3
 * @param {number|null} minMm
 * @returns {ReadingPosition|null}
 */
export function minPositionFromReadings(measureId, p1, p2, p3, minMm) {
  if (!usesNamedHeightStations(measureId) || minMm == null || !Number.isFinite(minMm)) return null;
  if (p1 === minMm) return 'bottom';
  if (p2 === minMm) return 'mid';
  if (p3 === minMm) return 'top';
  return null;
}

/**
 * @param {string|null|undefined} hostWallId
 * @returns {number|null}
 */
export function wallNumberFromHostId(hostWallId) {
  if (typeof hostWallId !== 'string' || !hostWallId) return null;
  const m = hostWallId.match(/^wall_(\d+)(?:_length)?$/);
  if (m) return Number(m[1]);
  const p = hostWallId.match(/^prow_(\d+)$/);
  if (p) return Number(p[1]);
  return null;
}

/**
 * Invalida um `docRevisionState` isolado (ex.: projeto irmão afetado por mudança compartilhada de cômodo).
 * @param {Record<string, any>|null|undefined} ds
 * @param {string} reason
 * @returns {Record<string, any>|null}
 */
export function invalidateStoredProjectDocState(ds, reason = 'shared_survey_state') {
  if (!ds || typeof ds !== 'object') return null;
  const isFrozenOrReviewed =
    Boolean(ds.frozenRevisionId) ||
    ds.documentStatus === 'frozen' ||
    Boolean(ds.fabricationApproval) ||
    (ds.technicalReviewStatus && ds.technicalReviewStatus !== 'not_done');
  if (!isFrozenOrReviewed) return ds;
  const now = new Date().toISOString();
  if (!ds.frozenRevisionId) {
    return {
      ...ds,
      documentStatus: 'draft',
      technicalReviewStatus: 'not_done',
      fabricationApproval: null,
      evaluationRevisionId: null,
      lastInvalidation: { reason, at: now },
    };
  }
  const prev = {
    id: ds.frozenRevisionId,
    surveyRevision: Number(ds.surveyRevision) || 1,
    issuedAt: ds.frozenIssuedAt || ds.fabricationApproval?.approvedAt || null,
    reopenedAt: now,
    reason,
    fabricationApproval: ds.fabricationApproval || null,
    snapshot: ds.frozenSnapshot || null,
  };
  return {
    ...ds,
    surveyRevision: (Number(ds.surveyRevision) || 1) + 1,
    documentStatus: 'draft',
    previousFrozenRevision: prev,
    documentRevisions: capDocumentRevisions([...(ds.documentRevisions || []), prev]),
    frozenRevisionId: null,
    frozenSnapshot: null,
    frozenIssuedAt: null,
    technicalReviewStatus: 'not_done',
    fabricationApproval: null,
    evaluationRevisionId: null,
    lastInvalidation: { reason, at: now },
  };
}

/**
 * @param {import('./session.js').Session} session
 * @returns {import('./session.js').Session}
 */
export function syncActiveProjectDocState(session) {
  if (!Array.isArray(session?.surveyProjects) || session.surveyProjects.length === 0) {
    return session;
  }
  return updateSurveyProject(session, {
    docRevisionState: extractSessionProjectDocState(session),
  });
}

/**
 * Determina o ID do projeto de coleta dono de um `measureId` (`whole` ou projeto focado `target_<id>::*`).
 * @param {string|null|undefined} measureId
 * @param {Record<string, any>|null|undefined} [session]
 * @returns {string}
 */
export function ownerProjectIdForMeasureId(measureId, session = null) {
  if (typeof measureId !== 'string' || !measureId.startsWith('target_')) return 'whole';
  const m = measureId.match(/^target_([^:]+)::/);
  if (m && m[1]) return m[1];
  const projectIds = (session?.surveyProjects || []).flatMap((p) =>
    p?.id && p.id !== 'whole' ? [p.id] : []
  );
  const canonical = unambiguousLegacyProjectMeasureId(measureId, projectIds);
  return canonical?.slice('target_'.length, canonical.indexOf('::')) || 'whole';
}

/**
 * @param {import('./session.js').Session} session
 * @param {string} measureId
 * @param {ReturnType<typeof activeSurveyProject>} [project]
 */
export function measureBelongsToActiveExportScope(
  session,
  measureId,
  project = activeSurveyProject(session)
) {
  if (project.kind === 'room') return !String(measureId || '').startsWith('target_');
  return ownerProjectIdForMeasureId(measureId, session) === project.id;
}

/**
 * @param {Record<string, any>|null|undefined} z
 * @param {string} activeProjId
 * @param {boolean} isFocused
 * @returns {boolean}
 */
export function planningZoneMatchesProjectScope(z, activeProjId, isFocused) {
  if (!z || typeof z !== 'object') return false;
  if (typeof z.projectId === 'string' && z.projectId.trim()) {
    return z.projectId.trim() === (isFocused ? activeProjId : 'whole');
  }
  const refs = [
    ...(Array.isArray(z.widthIds) ? z.widthIds : []),
    ...(Array.isArray(z.heightIds) ? z.heightIds : []),
    ...(Array.isArray(z.depthIds) ? z.depthIds : []),
    ...(Array.isArray(z.obstacleIds) ? z.obstacleIds : []),
    ...(typeof z.plumbRef === 'string' && z.plumbRef.trim() ? [z.plumbRef.trim()] : []),
    ...(typeof z.floorPairRef === 'string' && z.floorPairRef.trim() ? [z.floorPairRef.trim()] : []),
  ].filter((id) => typeof id === 'string' && id.trim());
  if (isFocused) {
    const pref = `target_${activeProjId}::`;
    const legacyPref = `target_${activeProjId}_`;
    return refs.some((id) => id.startsWith(pref) || id.startsWith(legacyPref));
  }
  return !refs.length || refs.some((id) => !id.startsWith('target_'));
}

/**
 * Alterar datum/leitura/configuração dimensional após relatório emitido abre nova revisão e preserva a anterior.
 * Quando `opts.invalidateAllProjects` é `true`, invalida também o `docRevisionState` de todos os projetos irmãos congelados.
 * Quando `opts.projectId` aponta para um projeto irmão inativo, invalida apenas o `docRevisionState` daquele projeto.
 * @param {import('./session.js').Session} session
 * @param {string} [kind]
 * @param {{ invalidateAllProjects?: boolean, projectId?: string }} [opts]
 * @returns {import('./session.js').Session}
 */
export function invalidateFrozenDocument(session, kind = 'reading_or_datum', opts = {}) {
  if (!session || typeof session !== 'object') return session;
  const activeId = session.activeProjectId || 'whole';
  const hasProjects = Array.isArray(session.surveyProjects) && session.surveyProjects.length > 0;
  const targetProjectId =
    typeof opts.projectId === 'string' && opts.projectId.trim() ? opts.projectId.trim() : null;

  if (
    opts.invalidateAllProjects !== true &&
    hasProjects &&
    targetProjectId &&
    targetProjectId !== activeId
  ) {
    let siblingChanged = false;
    const updatedProjects = (session.surveyProjects || []).map((proj) => {
      if (!proj || proj.id !== targetProjectId || !proj.docRevisionState) return proj;
      const nextDs = invalidateStoredProjectDocState(proj.docRevisionState, kind);
      if (nextDs !== proj.docRevisionState) {
        siblingChanged = true;
        return { ...proj, docRevisionState: nextDs };
      }
      return proj;
    });
    return siblingChanged ? { ...session, surveyProjects: updatedProjects } : session;
  }

  let next = session;
  const now = new Date().toISOString();
  if (!session?.frozenRevisionId) {
    if (
      (session?.technicalReviewStatus && session.technicalReviewStatus !== 'not_done') ||
      session?.documentStatus === 'frozen' ||
      session?.fabricationApproval
    ) {
      next = syncActiveProjectDocState({
        ...session,
        technicalReviewStatus: 'not_done',
        documentStatus: 'draft',
        fabricationApproval: null,
        evaluationRevisionId: null,
        lastInvalidation: { reason: kind, at: now },
      });
    }
  } else {
    const prev = {
      id: session.frozenRevisionId,
      surveyRevision: session.surveyRevision,
      issuedAt: session.frozenIssuedAt || session.fabricationApproval?.approvedAt || null,
      reopenedAt: now,
      reason: kind,
      fabricationApproval: session.fabricationApproval || null,
      snapshot: session.frozenSnapshot || null,
    };
    next = syncActiveProjectDocState({
      ...session,
      surveyRevision: (Number(session.surveyRevision) || 1) + 1,
      documentStatus: 'draft',
      previousFrozenRevision: prev,
      documentRevisions: capDocumentRevisions([
        ...(Array.isArray(session.documentRevisions) ? session.documentRevisions : []),
        prev,
      ]),
      frozenRevisionId: null,
      frozenSnapshot: null,
      frozenIssuedAt: null,
      technicalReviewStatus: 'not_done',
      fabricationApproval: null,
      evaluationRevisionId: null,
      lastInvalidation: { reason: kind, at: now },
    });
  }

  if (opts.invalidateAllProjects === true && Array.isArray(next?.surveyProjects)) {
    let anySiblingChanged = false;
    const updatedProjects = next.surveyProjects.map((proj) => {
      if (!proj || proj.id === activeId || !proj.docRevisionState) return proj;
      const nextDs = invalidateStoredProjectDocState(proj.docRevisionState, kind);
      if (nextDs !== proj.docRevisionState) {
        anySiblingChanged = true;
        return { ...proj, docRevisionState: nextDs };
      }
      return proj;
    });
    if (anySiblingChanged) {
      next = { ...next, surveyProjects: updatedProjects };
    }
  }
  return next;
}

/**
 * Invalida o congelamento do projeto dono de um `measureId` específico (`whole` ou `target_<pid>::*`).
 * @param {import('./session.js').Session} session
 * @param {string|null|undefined} measureId
 * @param {string} [kind]
 * @returns {import('./session.js').Session}
 */
export function invalidateFrozenForMeasureId(session, measureId, kind = 'reading_or_datum') {
  const next = invalidateFrozenDocument(session, kind, {
    projectId: ownerProjectIdForMeasureId(measureId, session),
  });
  return (next.surveyProjects || []).some((project) =>
    isDocStateFrozenOrReviewed(project.docRevisionState)
  )
    ? reconcileFrozenProjectsAfterMerge(next, [session], kind)
    : next;
}

/**
 * Invalida o projeto ativo E quaisquer projetos irmãos congelados quando um parâmetro compartilhado
 * do cômodo (`datum`, `workCondition`, `finishedFloorStatus`, `settings` dimensionais) é alterado.
 * @param {import('./session.js').Session} session
 * @param {string} [kind]
 * @returns {import('./session.js').Session}
 */
export function invalidateAllFrozenProjects(session, kind = 'shared_survey_state') {
  return invalidateFrozenDocument(session, kind, { invalidateAllProjects: true });
}

/**
 * Hash FNV-1a de 64 bits (duas metades de 32 bits em hex) determinístico e rápido para assinatura de conteúdo.
 * @param {string} text
 * @returns {string}
 */
function hashDeterministicHex(text) {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= code + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `fab1_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

/**
 * Calcula assinatura determinística dos dados que determinam o envelope aprovado para fabricação
 * (excluindo preferências puramente visuais como `locale`, `unit` de exibição ou `precisionMm`).
 * @param {Record<string, any>|null|undefined} session
 * @param {Record<string, any>|null|undefined} [projectOverride]
 * @returns {string}
 */
export function computeFabricationContentSignature(session, projectOverride = null) {
  if (!session || typeof session !== 'object') return 'fab1_empty';
  const project = projectOverride || activeSurveyProject(/** @type {any} */ (session));
  const activeProjId = project?.id || session.activeProjectId || 'whole';
  const isFocused = Boolean(project && project.kind !== 'room' && activeProjId !== 'whole');
  const doc = applySurveyDocument(session);
  const rawSettings =
    session.settings && typeof session.settings === 'object' ? session.settings : {};
  const fabSettings = {
    clearanceMm:
      typeof rawSettings.clearanceMm === 'number' && Number.isFinite(rawSettings.clearanceMm)
        ? rawSettings.clearanceMm
        : 0,
    clearanceSpecified: Boolean(rawSettings.clearanceSpecified),
    materialThicknessMm:
      typeof rawSettings.materialThicknessMm === 'number' &&
      Number.isFinite(rawSettings.materialThicknessMm)
        ? rawSettings.materialThicknessMm
        : 18,
    edgeBandMm:
      typeof rawSettings.edgeBandMm === 'number' && Number.isFinite(rawSettings.edgeBandMm)
        ? rawSettings.edgeBandMm
        : 0.4,
    toleranceMm:
      typeof (rawSettings.toleranceMm ?? session.toleranceMm) === 'number' &&
      Number.isFinite(rawSettings.toleranceMm ?? session.toleranceMm)
        ? Number(rawSettings.toleranceMm ?? session.toleranceMm)
        : 5,
    heightsFromNPA:
      typeof rawSettings.heightsFromNPA === 'boolean' ? rawSettings.heightsFromNPA : true,
  };

  /** @type {Record<string, any>} */
  const scopedMeasures = {};
  const measuresObj =
    session.measures && typeof session.measures === 'object' ? session.measures : {};
  const targetPrefix = `target_${activeProjId}::`;
  const legacyPrefix = `target_${activeProjId}_`;
  const allZones = Array.isArray(session.planningZones) ? session.planningZones : [];
  const projectZones = allZones.filter((z) =>
    planningZoneMatchesProjectScope(z, activeProjId, isFocused)
  );
  const sharedGeometry =
    isFocused &&
    projectZones.some(
      (z) =>
        z.hostFaceId ||
        z.hostOpeningId ||
        z.hostSegmentId ||
        z.hostPanelId ||
        z.hostFaceIds?.length ||
        z.hostOpeningIds?.length ||
        z.floorPairRef ||
        (z.plumbRef && !z.plumbRef.startsWith(targetPrefix))
    );
  const referenced = new Set(
    projectZones.flatMap((z) => [
      ...(z.widthIds || []),
      ...(z.heightIds || []),
      ...(z.depthIds || []),
      ...(z.obstacleIds || []),
    ])
  );
  const ownsOrUses = (key) =>
    !isFocused
      ? !key.startsWith('target_')
      : key.startsWith(targetPrefix) ||
        (!key.includes('::') && key.startsWith(legacyPrefix)) ||
        referenced.has(key) ||
        (sharedGeometry && !key.startsWith('target_'));
  for (const key of Object.keys(measuresObj).sort()) {
    if (!ownsOrUses(key)) continue;
    const m = measuresObj[key];
    if (!m || typeof m !== 'object') continue;
    scopedMeasures[key] = {
      reading1: m.reading1 ?? null,
      reading2: m.reading2 ?? null,
      reading3: m.reading3 ?? null,
      asBuiltMm: m.asBuiltMm ?? null,
      adoptedValueMm: m.adoptedValueMm ?? null,
      finalMm: m.finalMm ?? null,
      minMm: m.minMm ?? null,
      maxMm: m.maxMm ?? null,
      status: m.status ?? null,
      needsRecollect: Boolean(m.needsRecollect),
      notApplicable: Boolean(m.notApplicable),
      measureLater: Boolean(m.measureLater),
      spreadAccepted: Boolean(m.spreadAccepted),
      pointFunction: m.pointFunction ?? null,
      instrument: m.instrument ?? null,
      face: m.face ?? null,
      hostWallId: m.hostWallId ?? null,
      swing: m.swing ?? null,
      planeKind: m.planeKind ?? null,
      minPosition: m.minPosition ?? null,
      stationMm: m.stationMm ?? null,
      stationXMm: m.stationXMm ?? null,
      stationYMm: m.stationYMm ?? null,
      plumbDirection: m.plumbDirection ?? null,
      plumbBaseHeightMm: m.plumbBaseHeightMm ?? null,
      plumbStartHeightMm: m.plumbStartHeightMm ?? null,
      plumbEndHeightMm: m.plumbEndHeightMm ?? null,
      plumbPositionXMm: m.plumbPositionXMm ?? null,
    };
  }

  /** @type {string[]} */
  const scopedConflictKeys = Object.keys(session.measureConflicts || {})
    .filter((k) => {
      const mid = session.measureConflicts?.[k]?.measureId || k;
      return ownsOrUses(String(mid));
    })
    .sort();

  const scopedZones = projectZones.map((z) => ({
    id: z.id,
    kind: z.kind,
    widthIds: z.widthIds,
    heightIds: z.heightIds,
    depthIds: z.depthIds,
    obstacleIds: z.obstacleIds ?? [],
    plumbRef: z.plumbRef ?? null,
    floorPairRef: z.floorPairRef ?? null,
    hostFaceId: z.hostFaceId ?? null,
    hostOpeningId: z.hostOpeningId ?? null,
    hostFaceIds: z.hostFaceIds ?? [],
    hostOpeningIds: z.hostOpeningIds ?? [],
    hostSegmentId: z.hostSegmentId ?? null,
    hostPanelId: z.hostPanelId ?? null,
    sectorId: z.sectorId ?? null,
    clearances: z.clearances,
  }));

  const matchesScopedSubEntity = (/** @type {any} */ item) => {
    if (!item || typeof item !== 'object') return false;
    const pid = typeof item.projectId === 'string' && item.projectId.trim() ? item.projectId : null;
    return isFocused ? !pid || pid === activeProjId : !pid || pid === 'whole';
  };
  const scopedReferenceGrids = (
    Array.isArray(session.referenceGrids) ? session.referenceGrids : []
  ).filter(matchesScopedSubEntity);
  const gridIds = new Set(
    scopedReferenceGrids.map((g) => (g && typeof g.id === 'string' ? g.id : ''))
  );
  const scopedReferencePlanes = (
    Array.isArray(session.referencePlanes) ? session.referencePlanes : []
  ).filter((p) => p && typeof p === 'object' && gridIds.has(p.gridId));
  const scopedPipeRuns = (Array.isArray(session.pipeRuns) ? session.pipeRuns : []).filter(
    matchesScopedSubEntity
  );

  const projRec = /** @type {Record<string, any> | null} */ (project);
  const projectSummary = projRec
    ? {
        id: projRec.id,
        kind: projRec.kind,
        ceiling: projRec.ceiling ?? 'unknown',
        mounting: projRec.mounting ?? 'unknown',
        openingCount: projRec.openingCount ?? 0,
        obstacleCount: projRec.obstacleCount ?? 0,
        electricalCount: projRec.electricalCount ?? 0,
        plannedDepthMm: projRec.plannedDepthMm ?? null,
        panelStandoffMm: projRec.panelStandoffMm ?? null,
        coatingThicknessMm: projRec.coatingThicknessMm ?? null,
        ...(projRec.circulationParams ? { circulationParams: projRec.circulationParams } : {}),
        installationVerified: Boolean(projRec.installationVerified),
        notes: typeof projRec.notes === 'string' ? projRec.notes.trim() : '',
        intervention: projRec.intervention ?? null,
      }
    : null;

  const payload = {
    activeProjId,
    doc: {
      surveyType: doc.surveyType,
      workFloor: doc.workCondition.floor,
      pendingFinishes: doc.workCondition.pendingFinishes,
      datum: {
        originNote: doc.datum.originNote.trim(),
        levelMarkMm: doc.datum.levelMarkMm,
        levelMarkLabel: doc.datum.levelMarkLabel.trim(),
      },
      finishedFloorThicknessMm: doc.finishedFloorThicknessMm,
      finishedFloorStatus: doc.finishedFloorStatus,
    },
    fabSettings,
    projectSummary,
    scopedMeasures,
    scopedConflictKeys,
    scopedZones,
    scopedReferenceGrids,
    scopedReferencePlanes,
    scopedPipeRuns,
    ...(!isFocused || sharedGeometry
      ? {
          surveyScope:
            session.surveyScope && typeof session.surveyScope === 'object'
              ? session.surveyScope
              : null,
          spatialSectors: Array.isArray(session.spatialSectors) ? session.spatialSectors : [],
          proSequence: Array.isArray(session.proSequence) ? session.proSequence : [],
          proSequenceClosed: Boolean(session.proSequenceClosed),
          proSequenceOpen: Boolean(session.proSequenceOpen),
          ceilingPanels: Array.isArray(session.ceilingPanels) ? session.ceilingPanels : [],
          slopes: Array.isArray(session.slopes) ? session.slopes : [],
        }
      : {}),
  };

  return hashDeterministicHex(stablePhotoJson(payload));
}

/**
 * @param {Record<string, any>|null|undefined} ds
 * @returns {boolean}
 */
function isDocStateFrozenOrReviewed(ds) {
  if (!ds || typeof ds !== 'object') return false;
  return (
    Boolean(ds.frozenRevisionId) ||
    ds.documentStatus === 'frozen' ||
    Boolean(ds.fabricationApproval) ||
    Boolean(ds.technicalReviewStatus && ds.technicalReviewStatus !== 'not_done')
  );
}

/**
 * Reconcilia estados `frozen` / `fabricationApproval` / `technicalReviewStatus` após merge 2-vias ou 3-vias,
 * invalidando tanto o projeto ativo quanto projetos irmãos em `surveyProjects[*].docRevisionState` cujo
 * conteúdo metrológico/geométrico tenha divergido da réplica congelada ou tenha conflitos abertos.
 * @param {import('./session.js').Session} session
 * @param {Array<Record<string, any>|null|undefined>} sources
 * @param {string} [kind]
 * @returns {import('./session.js').Session}
 */
export function reconcileFrozenProjectsAfterMerge(session, sources = [], kind = 'session_merge') {
  if (!session || typeof session !== 'object') return session;
  let next = session;
  const validSources = /** @type {Record<string, any>[]} */ (
    (sources || []).filter((s) => Boolean(s && typeof s === 'object'))
  );
  const activeProj = activeSurveyProject(/** @type {any} */ (next));
  const activeId = activeProj?.id || next.activeProjectId || 'whole';

  const hasConflictForProject = (/** @type {string} */ pid, /** @type {boolean} */ focused) => {
    const tPref = `target_${pid}::`;
    const lPref = `target_${pid}_`;
    return Object.entries(next.measureConflicts || {}).some(([k, c]) => {
      const mid = String(c?.measureId || k);
      return focused ? mid.startsWith(tPref) || mid.startsWith(lPref) : !mid.startsWith('target_');
    });
  };

  const findSourceProject = (/** @type {Record<string, any>} */ src, /** @type {string} */ pid) => {
    if (Array.isArray(src.surveyProjects)) {
      const found = src.surveyProjects.find((p) => p && p.id === pid);
      if (found) return found;
    }
    if ((src.activeProjectId || 'whole') === pid) {
      return activeSurveyProject(/** @type {any} */ (src));
    }
    return null;
  };

  const sourceDocStateForProject = (
    /** @type {Record<string, any>} */ src,
    /** @type {string} */ pid
  ) => {
    const srcActiveId = src.activeProjectId || 'whole';
    if (srcActiveId === pid && isDocStateFrozenOrReviewed(src)) return src;
    const sp = findSourceProject(src, pid);
    if (sp?.docRevisionState && isDocStateFrozenOrReviewed(sp.docRevisionState)) {
      return sp.docRevisionState;
    }
    return null;
  };

  const activeIsFocused = Boolean(activeProj && activeProj.kind !== 'room' && activeId !== 'whole');
  if (isDocStateFrozenOrReviewed(next)) {
    const nextSig = computeFabricationContentSignature(next, activeProj);
    const sigMismatch = Boolean(
      next.fabricationApproval?.contentSignature &&
      next.fabricationApproval.contentSignature !== nextSig
    );
    const divergedFromFrozenSource = validSources.some((src) => {
      const srcDs = sourceDocStateForProject(src, activeId);
      if (!srcDs) return false;
      const srcProj = findSourceProject(src, activeId);
      return computeFabricationContentSignature(src, srcProj) !== nextSig;
    });
    if (
      hasConflictForProject(activeId, activeIsFocused) ||
      sigMismatch ||
      divergedFromFrozenSource
    ) {
      next = invalidateFrozenDocument(next, kind);
    }
  }

  if (Array.isArray(next.surveyProjects) && next.surveyProjects.length > 0) {
    let anySiblingInvalidated = false;
    const updatedProjects = next.surveyProjects.map((proj) => {
      if (!proj || proj.id === activeId || !isDocStateFrozenOrReviewed(proj.docRevisionState)) {
        return proj;
      }
      const isFoc = Boolean(proj.kind !== 'room' && proj.id !== 'whole');
      const nextSig = computeFabricationContentSignature(next, proj);
      const storedSig = proj.docRevisionState?.fabricationApproval?.contentSignature;
      const sigMismatch = Boolean(storedSig && storedSig !== nextSig);
      const divergedFromFrozenSource = validSources.some((src) => {
        const srcDs = sourceDocStateForProject(src, proj.id);
        if (!srcDs) return false;
        const srcProj = findSourceProject(src, proj.id) || proj;
        return computeFabricationContentSignature(src, srcProj) !== nextSig;
      });
      if (hasConflictForProject(proj.id, isFoc) || sigMismatch || divergedFromFrozenSource) {
        const nextDs = invalidateStoredProjectDocState(proj.docRevisionState, kind);
        if (nextDs !== proj.docRevisionState) {
          anySiblingInvalidated = true;
          return { ...proj, docRevisionState: nextDs };
        }
      }
      return proj;
    });
    if (anySiblingInvalidated) {
      next = { ...next, surveyProjects: updatedProjects };
    }
  }

  return next;
}
