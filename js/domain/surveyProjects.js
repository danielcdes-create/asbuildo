// @ts-check
import { surveyProjectText } from './surveyProjectI18n.js';
import { stablePhotoJson } from './photoDimensionMerge.js';
import { resolveEffectivePlumbSpanMm } from './plumb.js';
import {
  effectiveElectricalCount,
  electricalFieldKeys,
  evaluateIntervention,
  INTERVENTION_PRESETS,
  isAlwaysOptionalRefinementId,
  mergeIntervention,
  normalizeIntervention,
  presetToIntervention,
  recordedElectricalHeightMm,
} from './interventionChecklist.js';
/** Projects are individual surveys within a location; kind selects their scope at creation.
 * The session owns the physical evidence.
 * IDs, never names or list positions, own project measurements. Room geometry is shared.
 * @typedef {{id:string,name:string,kind:string,archived:boolean,status:string,startedAt:string,completedAt:string,statusUpdatedAt:string,completionSignature:string,ceiling:string,mounting:string,openingCount:number,obstacleCount:number,electricalCount:number,notes:string,updatedAt:string,reviewedShared:string,installationVerified:boolean,guideViewMode?:string,currentStepId?:string|null,intervention?:object,docRevisionState?:Record<string, any>|null}} SurveyProject
 */
export const PROJECT_KINDS = {
  room: 'Levantamento completo',
  niche: 'Nicho para guarda-roupa',
  wall: 'Parede ou trecho',
  sink: 'Armário sob a pia',
  curtain: 'Cortina de tecido',
  blind: 'Persiana',
};
export const CEILING_KINDS = {
  unknown: 'Ainda não conferido',
  none: 'Sem forro',
  lining: 'Forro sem cortineiro',
  recess: 'Cortineiro embutido existente',
  planned: 'Forro / cortineiro futuro',
};
export const PROJECT_STATUSES = {
  started: 'Iniciado',
  in_progress: 'Em andamento',
  completed: 'Concluído',
};
const safeId = (v) => typeof v === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(v);
const clean = (v, max = 160) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const count = (v) => Math.max(0, Math.min(12, Math.floor(Number(v) || 0)));
const stampMs = (value) => {
  const parsed = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? parsed : 0;
};
const stamp = (value) => (Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : '');
const nextStamp = (value) =>
  new Date(Math.min(8_639_999_999_999_999, Math.max(Date.now(), stampMs(value) + 1))).toISOString();
/** @returns {SurveyProject} */
const initial = () => ({
  id: 'whole',
  name: PROJECT_KINDS.room,
  kind: 'room',
  archived: false,
  // Compatibility identity for physical room measures, not a created project.
  status: 'not_started',
  startedAt: '',
  completedAt: '',
  statusUpdatedAt: '',
  completionSignature: '',
  ceiling: 'unknown',
  mounting: 'unknown',
  openingCount: 0,
  obstacleCount: 0,
  electricalCount: 0,
  notes: '',
  updatedAt: '',
  reviewedShared: '',
  installationVerified: false,
});

const ownsMeasure = (project, id, ids) =>
  typeof id === 'string' &&
  (project.kind === 'room'
    ? !id.startsWith('target_')
    : id.startsWith(`target_${project.id}${PROJECT_MEASURE_DELIM}`) ||
      unambiguousLegacyProjectMeasureId(id, ids)?.startsWith(
        `target_${project.id}${PROJECT_MEASURE_DELIM}`
      ));

function hasRecordedEvidence(measure) {
  if (!measure || typeof measure !== 'object') return false;
  return (
    ['reading1', 'reading2', 'reading3', 'asBuiltMm', 'designMm', 'stationMm'].some(
      (field) => typeof measure[field] === 'number' && Number.isFinite(measure[field])
    ) ||
    measure.notApplicable === true ||
    ['ok', 'absent', 'unmeasured', 'later', 'recollect'].includes(measure.status) ||
    Boolean(clean(measure.notes, 4000) || clean(measure.evidenceRef)) ||
    (Array.isArray(measure.attachments) && measure.attachments.length > 0)
  );
}

function hasProjectEvidence(source, project, ids) {
  return (
    Boolean(project.notes || project.reviewedShared || project.installationVerified) ||
    project.ceiling !== 'unknown' ||
    project.mounting !== 'unknown' ||
    project.obstacleCount > 0 ||
    project.electricalCount > 0 ||
    (project.kind === 'room' && project.openingCount > 0) ||
    Boolean(project.intervention) ||
    (project.kind === 'room' &&
      Array.isArray(source.proSequence) &&
      source.proSequence.length > 0) ||
    Object.entries(source.measures || {}).some(
      ([id, measure]) => ownsMeasure(project, id, ids) && hasRecordedEvidence(measure)
    ) ||
    Object.values(source.measureConflicts || {}).some(
      (conflict) => conflict?.measureId && ownsMeasure(project, conflict.measureId, ids)
    )
  );
}

function hashSignature(value, version = 'v2') {
  const data = stablePhotoJson(value);
  const hashes = [2166136261, 2246822507, 3266489909, 668265263];
  for (let i = 0; i < data.length; i++)
    for (let j = 0; j < hashes.length; j++)
      hashes[j] = Math.imul(hashes[j] ^ data.charCodeAt(i), 16777619 + 2 * j);
  return version + ':' + hashes.map((h) => (h >>> 0).toString(16).padStart(8, '0')).join('');
}

/** Capture semantics; storage normalization and exporting without raster do not reopen work. */
function completionEvidence(value) {
  if (Array.isArray(value)) return value.map(completionEvidence);
  if (!value || typeof value !== 'object') return value ?? null;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !['updatedAt', 'addedAt', 'dataUrl', 'attachments'].includes(key))
      .map(([key, item]) => [key, completionEvidence(item)])
  );
}

// Use the same bytes for finite numbers on JS, BSON and Rust JSON.
function portableCompletionValue(value, float = new DataView(new ArrayBuffer(8))) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    float.setFloat64(0, value === 0 ? 0 : value);
    return { $number: float.getBigUint64(0).toString(16).padStart(16, '0') };
  }
  if (Array.isArray(value)) return value.map((item) => portableCompletionValue(item, float));
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .filter(
          ([key, item]) =>
            item != null &&
            !(key === 'notes' && item === '') &&
            !(key === 'finalMm' && item === value.asBuiltMm)
        )
        .map(([key, item]) => [key, portableCompletionValue(item, float)])
    );
  return value;
}

function completionSignature(source, project, ids, version = 'v3') {
  const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const conflicts = Object.entries(source.measureConflicts || {});
  if (version === 'v3') conflicts.sort(([a], [b]) => compare(a, b));
  const measures = Object.entries(source.measures || {})
    .filter(([id]) => ownsMeasure(project, id, ids))
    .map(([id, measure]) => [
      unambiguousLegacyProjectMeasureId(id, ids) || id,
      completionEvidence(measure),
    ])
    .sort(([a], [b]) => (version === 'v2' ? a.localeCompare(b) : compare(a, b)));
  const payload = {
    kind: project.kind,
    ceiling: project.ceiling,
    mounting: project.mounting,
    openingCount: project.openingCount,
    obstacleCount: project.obstacleCount,
    electricalCount: project.electricalCount,
    notes: project.notes,
    reviewedShared: project.reviewedShared,
    installationVerified: project.installationVerified,
    intervention: project.intervention || null,
    measures,
    conflicts: completionEvidence(
      conflicts
        .map(([, conflict]) => conflict)
        .filter((conflict) => conflict?.measureId && ownsMeasure(project, conflict.measureId, ids))
    ),
    ...(project.kind === 'room'
      ? { proSequence: completionEvidence(source.proSequence || []) }
      : {}),
  };
  return hashSignature(version === 'v3' ? portableCompletionValue(payload) : payload, version);
}

function normalizeProjectLifecycle(source, project, raw, ids) {
  const evidence = hasProjectEvidence(source, project, ids);
  const explicit = Object.hasOwn(PROJECT_STATUSES, raw.status) || Boolean(stamp(raw.startedAt));
  // The old intake let users name the full survey before taking any measurements.
  // Preserve that deliberate record without interpreting a v10 placeholder as started.
  const legacyNamed =
    project.id === 'whole' &&
    !Object.hasOwn(raw, 'status') &&
    Boolean(clean(raw.name)) &&
    clean(raw.name) !== PROJECT_KINDS.room;
  const real = project.id !== 'whole' || explicit || evidence || legacyNamed;
  let status = !real
    ? 'not_started'
    : raw.status === 'completed'
      ? 'completed'
      : evidence || raw.status === 'in_progress'
        ? 'in_progress'
        : 'started';
  const previousSignature = clean(raw.completionSignature, 80);
  const signature = status === 'completed' ? completionSignature(source, project, ids) : '';
  const matchesLegacy =
    status === 'completed' &&
    previousSignature.startsWith('v2:') &&
    completionSignature(source, project, ids, 'v2') === previousSignature;
  if (
    status === 'completed' &&
    previousSignature &&
    signature !== previousSignature &&
    !matchesLegacy
  )
    status = 'in_progress';
  return {
    status,
    startedAt: real ? stamp(raw.startedAt) || stamp(raw.updatedAt) || stamp(source.createdAt) : '',
    completedAt: stamp(raw.completedAt),
    statusUpdatedAt: stamp(raw.statusUpdatedAt),
    completionSignature: matchesLegacy ? signature : previousSignature || signature,
  };
}

function normalizeRemovedProjectIds(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !safeId(item) || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

function normalizeMovedFrom(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  const rIdRaw =
    typeof raw.roomId === 'string' && raw.roomId.trim() ? raw.roomId : raw.sourceSessionId;
  const rNameRaw =
    typeof raw.roomName === 'string' && raw.roomName.trim() ? raw.roomName : raw.sourceRoomName;
  const roomId = typeof rIdRaw === 'string' ? rIdRaw.trim().slice(0, 100) : '';
  const roomName = clean(rNameRaw, 80);
  const movedAt = stamp(raw.movedAt);
  if (!roomId && !roomName) return undefined;
  return {
    roomId,
    roomName,
    sourceSessionId: roomId,
    sourceRoomName: roomName,
    movedAt: movedAt || '',
  };
}

export function normalizeProjectState(source = {}) {
  const surveyProjectRemovedIds = normalizeRemovedProjectIds(source.surveyProjectRemovedIds);
  const removedSet = new Set(surveyProjectRemovedIds);
  const wholeResetAt = stamp(source.wholeResetAt);
  const wholeResetMs = stampMs(wholeResetAt);
  /** @param {string} key @param {Record<string, any>|null} [entry] */
  const isRemovedMeasureKey = (key, entry = null) => {
    if (typeof key !== 'string') return false;
    if (key.startsWith('target_')) {
      if (!removedSet.size) return false;
      for (const remId of removedSet) {
        if (
          remId !== 'whole' &&
          (key.startsWith(`target_${remId}${PROJECT_MEASURE_DELIM}`) ||
            key.startsWith(`target_${remId}_`))
        ) {
          return true;
        }
      }
      return false;
    }
    if (removedSet.has('whole')) return true;
    if (wholeResetMs > 0) {
      return stampMs(entry?.updatedAt) <= wholeResetMs;
    }
    return false;
  };
  const filteredSourceMeasures =
    source.measures && typeof source.measures === 'object'
      ? Object.fromEntries(
          Object.entries(source.measures).filter(([k, v]) => !isRemovedMeasureKey(k, v))
        )
      : source.measures;
  const effectiveSource =
    filteredSourceMeasures === source.measures && !removedSet.has('whole')
      ? source
      : {
          ...source,
          measures: filteredSourceMeasures,
          ...(removedSet.has('whole') ? { proSequence: [], measureConflicts: {} } : {}),
        };
  const rawProjects = (Array.isArray(source.surveyProjects) ? source.surveyProjects : []).filter(
    (raw) =>
      raw &&
      safeId(raw.id) &&
      Object.hasOwn(PROJECT_KINDS, raw.kind) &&
      (raw.id === 'whole' || !removedSet.has(raw.id))
  );
  const rawIds = rawProjects.map((raw) => raw.id);
  const byId = new Map();
  for (const raw of rawProjects) {
    if (projectIdIsAmbiguousPrefix(raw.id, rawIds)) continue;
    if (raw.id === 'whole' && removedSet.has('whole')) {
      const resetStamp = stamp(raw.updatedAt) || wholeResetAt;
      byId.set('whole', {
        ...initial(),
        updatedAt: resetStamp,
        statusUpdatedAt: stamp(raw.statusUpdatedAt) || resetStamp,
      });
      continue;
    }
    /** @type {Record<string, any>} */
    const p = {
      ...initial(),
      id: raw.id,
      name: clean(raw.name) || PROJECT_KINDS[raw.kind],
      kind: raw.id === 'whole' ? 'room' : raw.kind,
      archived: raw.id === 'whole' ? false : raw.archived === true,
      ceiling: Object.hasOwn(CEILING_KINDS, raw.ceiling) ? raw.ceiling : 'unknown',
      mounting: ['inside', 'outside', 'ceiling'].includes(raw.mounting) ? raw.mounting : 'unknown',
      openingCount: count(raw.openingCount),
      obstacleCount: count(raw.obstacleCount),
      electricalCount: 0,
      notes: clean(raw.notes, 4000),
      updatedAt: stamp(raw.updatedAt),
      reviewedShared: clean(raw.reviewedShared, 20000),
      installationVerified: raw.installationVerified === true,
      guideViewMode: 'pro',
      currentStepId: clean(raw.currentStepId, 200) || null,
    };
    const movedFrom = normalizeMovedFrom(raw.movedFrom);
    if (movedFrom) p.movedFrom = movedFrom;
    for (const numKey of ['plannedDepthMm', 'panelStandoffMm', 'coatingThicknessMm']) {
      if (typeof raw[numKey] === 'number' && Number.isFinite(raw[numKey]) && raw[numKey] >= 0) {
        p[numKey] = raw[numKey];
      }
    }
    if (
      raw.circulationParams &&
      typeof raw.circulationParams === 'object' &&
      !Array.isArray(raw.circulationParams)
    ) {
      /** @type {Record<string, any>} */
      const circ = {};
      for (const cKey of [
        'spacersMm',
        'structureMm',
        'claddingMm',
        'tvMountMm',
        'tvThicknessMm',
        'salientElementsMm',
        'totalProjectionOverrideMm',
        'minRequiredCirculationMm',
      ]) {
        const cv = raw.circulationParams[cKey];
        if (typeof cv === 'number' && Number.isFinite(cv) && cv >= 0) circ[cKey] = cv;
      }
      if (typeof raw.circulationParams.referenceCompatible === 'boolean') {
        circ.referenceCompatible = raw.circulationParams.referenceCompatible;
      }
      if (Object.keys(circ).length > 0) p.circulationParams = circ;
    }
    const docRevisionState = normalizeProjectDocState(raw.docRevisionState);
    if (docRevisionState) p.docRevisionState = docRevisionState;
    const intervention = normalizeIntervention(raw.intervention);
    const rawElecCount = count(raw.electricalCount);
    p.electricalCount =
      rawElecCount > 0 ? rawElecCount : intervention?.electrical === 'yes' ? 1 : 0;
    if (intervention) p.intervention = intervention;
    Object.assign(p, normalizeProjectLifecycle(effectiveSource, p, raw, rawIds));
    const old = byId.get(p.id);
    if (!old || p.updatedAt >= old.updatedAt) byId.set(p.id, p);
  }
  if (!byId.has('whole')) {
    const whole = initial();
    if (removedSet.has('whole')) {
      whole.updatedAt = wholeResetAt;
      whole.statusUpdatedAt = wholeResetAt;
    } else {
      Object.assign(
        whole,
        normalizeProjectLifecycle(effectiveSource, whole, {}, [...rawIds, 'whole'])
      );
    }
    byId.set('whole', whole);
  }
  const surveyProjects = [...byId.values()];
  const acceptedIds = surveyProjects.map((p) => p.id);
  for (const project of surveyProjects) {
    const renamed = unambiguousLegacyProjectMeasureId(project.currentStepId, acceptedIds);
    if (renamed) project.currentStepId = renamed;
  }
  const activeProjectId = surveyProjects.some((p) => p.id === source.activeProjectId && !p.archived)
    ? source.activeProjectId
    : 'whole';
  /** @type {{ surveyProjects: SurveyProject[], surveyProjectRemovedIds: string[], wholeResetAt?: string, activeProjectId: string, locationKind: 'work'|'room', measures?: object, measureConflicts?: object }} */
  const state = {
    surveyProjects,
    surveyProjectRemovedIds,
    ...(wholeResetAt ? { wholeResetAt } : {}),
    activeProjectId,
    locationKind: source.locationKind === 'work' ? 'work' : 'room',
  };
  if (source.measures && typeof source.measures === 'object') {
    const migrated = migrateProjectMeasureMap(source.measures, acceptedIds) || {};
    state.measures =
      removedSet.size || wholeResetMs > 0
        ? Object.fromEntries(
            Object.entries(migrated).filter(
              ([k, v]) => !isRemovedMeasureKey(k, /** @type {Record<string, any>} */ (v))
            )
          )
        : migrated;
  }
  if (source.measureConflicts && typeof source.measureConflicts === 'object') {
    /** @type {Record<string, unknown>} */
    const conflicts = {};
    for (const [cid, conflict] of Object.entries(source.measureConflicts)) {
      if (!conflict || typeof conflict !== 'object') {
        conflicts[cid] = conflict;
        continue;
      }
      const rawMid = /** @type {{ measureId?: string }} */ (conflict).measureId || '';
      const variants = /** @type {{ variants?: Array<{ updatedAt?: string }> }} */ (conflict)
        .variants;
      if (
        !rawMid.startsWith('target_') &&
        (removedSet.has('whole') ||
          (wholeResetMs > 0 && !variants?.every((v) => stampMs(v.updatedAt) > wholeResetMs)))
      )
        continue;
      if (rawMid.startsWith('target_') && isRemovedMeasureKey(rawMid)) continue;
      const renamed = unambiguousLegacyProjectMeasureId(rawMid, acceptedIds);
      if (renamed && isRemovedMeasureKey(renamed)) continue;
      conflicts[cid] = renamed
        ? { .../** @type {object} */ (conflict), measureId: renamed }
        : conflict;
    }
    state.measureConflicts = conflicts;
  }
  return state;
}

export function activeSurveyProject(session) {
  const state = normalizeProjectState(session);
  return state.surveyProjects.find((p) => p.id === state.activeProjectId) || initial();
}
export const isFocusedProject = (session) => activeSurveyProject(session).kind !== 'room';
export const canUseProfessionalProject = (session) =>
  ['room', 'wall'].includes(activeSurveyProject(session).kind);

export function projectLifecycleStatus(session, projectOrId = session?.activeProjectId) {
  const id = typeof projectOrId === 'object' ? projectOrId?.id : projectOrId;
  const state = normalizeProjectState(session);
  return (
    state.surveyProjects.find((p) => p.id === (id || state.activeProjectId))?.status ||
    'not_started'
  );
}

export const isRealSurveyProject = (session, projectOrId = session?.activeProjectId) =>
  projectLifecycleStatus(session, projectOrId) !== 'not_started';

export function listSurveyProjects(session, { includeArchived = false, status = 'all' } = {}) {
  return normalizeProjectState(session).surveyProjects.filter(
    (p) =>
      p.status !== 'not_started' &&
      (includeArchived || !p.archived) &&
      (status === 'all' || p.status === status)
  );
}
/** Delimitador fora de [A-Za-z0-9_-]: `p_ab` + `c_width` não cola com `p_ab_c` + `width`. */
export const PROJECT_MEASURE_DELIM = '::';
export const projectMeasureId = (project, field) => {
  const id = project && typeof project === 'object' ? project.id : project;
  return `target_${id}${PROJECT_MEASURE_DELIM}${field}`;
};

/** @param {Record<string, any>|null|undefined} raw */
function normalizeProjectDocState(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const rev =
    typeof raw.surveyRevision === 'number' && Number.isFinite(raw.surveyRevision)
      ? Math.max(1, Math.floor(raw.surveyRevision))
      : 1;
  return {
    surveyRevision: rev,
    documentStatus:
      raw.documentStatus === 'frozen' || raw.documentStatus === 'superseded'
        ? raw.documentStatus
        : 'draft',
    technicalReviewStatus:
      raw.technicalReviewStatus === 'approved_for_declared_purpose' ||
      raw.technicalReviewStatus === 'reviewed_with_restrictions'
        ? raw.technicalReviewStatus
        : 'not_done',
    technicalReviewPurpose:
      typeof raw.technicalReviewPurpose === 'string' ? raw.technicalReviewPurpose : null,
    technicalReviewResponsible:
      typeof raw.technicalReviewResponsible === 'string' ? raw.technicalReviewResponsible : '',
    fabricationApproval:
      raw.fabricationApproval && typeof raw.fabricationApproval === 'object'
        ? { ...raw.fabricationApproval }
        : null,
    frozenRevisionId: typeof raw.frozenRevisionId === 'string' ? raw.frozenRevisionId : null,
    frozenIssuedAt: typeof raw.frozenIssuedAt === 'string' ? raw.frozenIssuedAt : null,
    frozenSnapshot:
      raw.frozenSnapshot && typeof raw.frozenSnapshot === 'object' ? raw.frozenSnapshot : null,
    previousFrozenRevision:
      raw.previousFrozenRevision && typeof raw.previousFrozenRevision === 'object'
        ? raw.previousFrozenRevision
        : null,
    documentRevisions: Array.isArray(raw.documentRevisions) ? [...raw.documentRevisions] : [],
    evaluationRevisionId:
      typeof raw.evaluationRevisionId === 'string' ? raw.evaluationRevisionId : null,
    lastInvalidation:
      raw.lastInvalidation && typeof raw.lastInvalidation === 'object'
        ? { ...raw.lastInvalidation }
        : null,
  };
}

export function extractSessionProjectDocState(session) {
  return normalizeProjectDocState({
    surveyRevision: session?.surveyRevision ?? 1,
    documentStatus: session?.documentStatus ?? 'draft',
    technicalReviewStatus: session?.technicalReviewStatus ?? 'not_done',
    technicalReviewPurpose: session?.technicalReviewPurpose ?? null,
    technicalReviewResponsible: session?.technicalReviewResponsible ?? '',
    fabricationApproval: session?.fabricationApproval ?? null,
    frozenRevisionId: session?.frozenRevisionId ?? null,
    frozenIssuedAt: session?.frozenIssuedAt ?? null,
    frozenSnapshot: session?.frozenSnapshot ?? null,
    previousFrozenRevision: session?.previousFrozenRevision ?? null,
    documentRevisions: session?.documentRevisions ?? [],
    evaluationRevisionId: session?.evaluationRevisionId ?? null,
    lastInvalidation: session?.lastInvalidation ?? null,
  });
}

export function projectDocStateToSessionPatch(project) {
  const ds = normalizeProjectDocState(project?.docRevisionState);
  if (!ds) {
    return {
      surveyRevision: 1,
      documentStatus: 'draft',
      technicalReviewStatus: 'not_done',
      technicalReviewPurpose: null,
      technicalReviewResponsible: '',
      fabricationApproval: null,
      frozenRevisionId: null,
      frozenIssuedAt: null,
      frozenSnapshot: null,
      previousFrozenRevision: null,
      documentRevisions: [],
      evaluationRevisionId: null,
      lastInvalidation: null,
    };
  }
  return { ...ds };
}

function projectIdIsAmbiguousPrefix(id, ids) {
  return ids.some((other) => other !== id && other.startsWith(`${id}_`));
}

/**
 * Regrava `target_<id>_<field>` só quando um único id aceite é prefixo inequívoco.
 * @param {string} key
 * @param {string[]} ids
 * @returns {string|null}
 */
export function unambiguousLegacyProjectMeasureId(key, ids) {
  if (typeof key !== 'string' || !key.startsWith('target_') || key.includes(PROJECT_MEASURE_DELIM))
    return null;
  const body = key.slice('target_'.length);
  /** @type {{ id: string, field: string }[]} */
  const hits = [];
  for (const id of ids) {
    const marker = `${id}_`;
    if (body.startsWith(marker) && body.length > marker.length)
      hits.push({ id, field: body.slice(marker.length) });
  }
  if (hits.length !== 1) return null;
  return projectMeasureId(hits[0].id, hits[0].field);
}

/**
 * @param {Record<string, unknown>|null|undefined} measures
 * @param {string[]} ids
 */
function migrateProjectMeasureMap(measures, ids) {
  if (!measures || typeof measures !== 'object') return measures;
  /** @type {Record<string, unknown>} */
  const next = {};
  for (const [key, entry] of Object.entries(measures)) {
    const renamed = unambiguousLegacyProjectMeasureId(key, ids);
    const id =
      renamed && !Object.hasOwn(measures, renamed) && !Object.hasOwn(next, renamed) ? renamed : key;
    if (entry && typeof entry === 'object' && /** @type {{ id?: string }} */ (entry).id === key) {
      next[id] = { .../** @type {object} */ (entry), id };
    } else {
      next[id] = entry;
    }
  }
  return next;
}

/**
 * Classificação em 3 níveis (Obrigatória · Recomendável · Bônus) para campos de projetos focados
 * que não passam por `evaluateIntervention` (pia, cortina, persiana, e vãos/obstáculos).
 * @param {string} key
 * @param {{ kind?: string, mounting?: string, ceiling?: string }|null|undefined} [project]
 * @returns {'required'|'recommended'|'optional'|'bonus'}
 */
export function projectFieldTier(key, project = null) {
  const k = String(key || '');
  const kind = project?.kind || '';
  if (/^flatness_[1-9]$/.test(k)) return 'bonus';
  if (isAlwaysOptionalRefinementId(k)) return 'optional';
  if (
    /^((width|height|depth|stone_underside|lining_height|recess_length|recess_width|recess_depth)_3|flatness_[1-9]|pipe_pt_[1-3]_(x|y|width|depth))$/.test(
      k
    )
  ) {
    return 'bonus';
  }
  if (kind === 'sink' && /^height_[23]$/.test(k)) return 'bonus';
  if (kind === 'curtain' && k === 'baseboard_height') return 'bonus';
  if (kind === 'blind' && /^retraction_(left|right)$/.test(k)) return 'bonus';

  if (/^(opening_\d+_projection|rail_height|recess_length_[12])$/.test(k)) {
    return 'recommended';
  }
  if (kind === 'sink' && /^(height_1|(pipe|support)_(x|y|width|depth))$/.test(k)) {
    return 'recommended';
  }
  if (kind === 'curtain' && /^(retraction_(left|right)|baseboard_depth)$/.test(k)) {
    return 'recommended';
  }
  if (kind === 'blind') {
    if (
      (project?.mounting === 'outside' || project?.mounting === 'ceiling') &&
      /^depth_[12]$/.test(k)
    ) {
      return 'recommended';
    }
    if (project?.mounting === 'inside' && k === 'clearance') return 'recommended';
  }
  return 'required';
}

export { INTERVENTION_PRESETS };

/** Contexto confirmado da intervenção. Não altera leituras já gravadas. */
export function applyIntervention(session, patch = {}) {
  const p = activeSurveyProject(session);
  if (!p || (p.kind !== 'wall' && p.kind !== 'niche')) return session;
  return updateSurveyProject(session, { intervention: mergeIntervention(p.intervention, patch) });
}

/** Aplica preset rápido de intervenção sem inventar nem alterar leituras existentes. */
export function applyInterventionPreset(session, presetId) {
  const patch = presetToIntervention(presetId);
  if (!patch) return session;
  return applyIntervention(session, patch);
}

/** Sugestão externa só entra com confirmação e nunca escreve milímetros. */
export function applySuggestedIntervention(session, patch = {}, opts = {}) {
  if (opts.confirmed !== true) {
    return {
      session,
      applied: false,
      reason: 'Sugestão da IA exige confirmação e não altera leituras.',
    };
  }
  const next = applyIntervention(session, patch);
  return { session: next, applied: true, measures: next.measures };
}

export function updateSurveyProject(session, patch) {
  const state = normalizeProjectState(session);
  const p = state.surveyProjects.find((row) => row.id === state.activeProjectId);
  if (!p) return session;
  // Identity and kind are immutable: changing an objective creates a new project.
  const updatedAt = nextStamp(p.updatedAt);
  const next = { ...p, ...patch, id: p.id, kind: p.kind, updatedAt };
  if (p.kind === 'wall' || p.kind === 'niche') {
    const hasElecPatch = Object.prototype.hasOwnProperty.call(patch, 'electricalCount');
    const hasInterventionPatch = Object.prototype.hasOwnProperty.call(patch, 'intervention');
    if (hasElecPatch) {
      const nextElec = count(patch.electricalCount);
      next.electricalCount = nextElec;
      if (!hasInterventionPatch) {
        next.intervention = mergeIntervention(p.intervention, {
          electrical: nextElec > 0 ? 'yes' : 'no',
        });
      }
    }
    if (hasInterventionPatch) {
      const mergedCtx = normalizeIntervention(next.intervention);
      if (mergedCtx?.electrical === 'yes' && !(count(next.electricalCount) > 0)) {
        next.electricalCount = 1;
      } else if (mergedCtx?.electrical !== 'yes' && !hasElecPatch) {
        next.electricalCount = 0;
      }
    }
  }
  if (
    !Object.prototype.hasOwnProperty.call(patch, 'installationVerified') &&
    (('ceiling' in patch && patch.ceiling !== p.ceiling) ||
      ('mounting' in patch && patch.mounting !== p.mounting))
  )
    next.installationVerified = false;

  const structuralKeys = [
    'ceiling',
    'mounting',
    'intervention',
    'openingCount',
    'obstacleCount',
    'electricalCount',
    'plannedDepthMm',
    'panelStandoffMm',
    'coatingThicknessMm',
    'circulationParams',
    'installationVerified',
    'notes',
  ];
  const structuralChanged =
    !Object.prototype.hasOwnProperty.call(patch, 'docRevisionState') &&
    structuralKeys.some(
      (k) =>
        Object.prototype.hasOwnProperty.call(patch, k) &&
        stablePhotoJson(next[k]) !== stablePhotoJson(p[k])
    );

  let updatedSession = {
    ...session,
    ...normalizeProjectState({
      ...session,
      ...state,
      surveyProjects: state.surveyProjects.map((row) => (row.id === p.id ? next : row)),
    }),
  };

  if (
    structuralChanged &&
    (updatedSession.documentStatus === 'frozen' ||
      updatedSession.frozenRevisionId ||
      updatedSession.fabricationApproval ||
      (updatedSession.technicalReviewStatus && updatedSession.technicalReviewStatus !== 'not_done'))
  ) {
    const nowInv = new Date().toISOString();
    const prevFrozen = updatedSession.frozenRevisionId
      ? {
          id: updatedSession.frozenRevisionId,
          surveyRevision: Number(updatedSession.surveyRevision) || 1,
          issuedAt:
            updatedSession.frozenIssuedAt || updatedSession.fabricationApproval?.approvedAt || null,
          reopenedAt: nowInv,
          reason: 'project_scope',
          fabricationApproval: updatedSession.fabricationApproval || null,
          snapshot: updatedSession.frozenSnapshot || null,
        }
      : null;
    updatedSession = {
      ...updatedSession,
      ...(prevFrozen
        ? {
            surveyRevision: (Number(updatedSession.surveyRevision) || 1) + 1,
            previousFrozenRevision: prevFrozen,
            documentRevisions: [
              ...(Array.isArray(updatedSession.documentRevisions)
                ? updatedSession.documentRevisions
                : []),
              prevFrozen,
            ].slice(-50),
          }
        : {}),
      lastInvalidation: { reason: 'project_scope', at: nowInv },
      documentStatus: 'draft',
      frozenRevisionId: null,
      frozenSnapshot: null,
      frozenIssuedAt: null,
      technicalReviewStatus: 'not_done',
      fabricationApproval: null,
      evaluationRevisionId: null,
    };
    const nextDocState = extractSessionProjectDocState(updatedSession);
    updatedSession = {
      ...updatedSession,
      surveyProjects: updatedSession.surveyProjects.map((row) =>
        row.id === p.id ? { ...row, docRevisionState: nextDocState } : row
      ),
    };
  }
  return updatedSession;
}

/**
 * Incrementa/decrementa contadores de elementos do projeto focado sem apagar leituras gravadas.
 * @param {object} session
 * @param {'electrical'|'obstacle'|'opening'} family
 * @param {number} delta
 */
export function adjustFocusedProjectCount(session, family, delta) {
  const p = activeSurveyProject(session);
  if (!p || p.kind === 'room') return session;
  const d = Math.trunc(Number(delta) || 0);
  if (!d) return session;
  if (family === 'electrical') {
    if (p.kind !== 'wall' && p.kind !== 'niche') return session;
    const current = effectiveElectricalCount(p);
    const nextCount = count(current + d);
    return updateSurveyProject(session, {
      electricalCount: nextCount,
      intervention: mergeIntervention(p.intervention, {
        electrical: nextCount > 0 ? 'yes' : 'no',
      }),
    });
  }
  if (family === 'obstacle') {
    return updateSurveyProject(session, { obstacleCount: count(p.obstacleCount + d) });
  }
  if (family === 'opening') {
    return updateSurveyProject(session, { openingCount: count(p.openingCount + d) });
  }
  return session;
}

export function selectSurveyProject(session, id) {
  const state = normalizeProjectState(session);
  const next = state.surveyProjects.find((p) => p.id === id && !p.archived);
  if (!next)
    throw new Error(
      surveyProjectText(
        'Projeto não pertence a este local ou está arquivado.',
        session.settings?.locale
      )
    );
  const isSwitch = state.activeProjectId !== id;
  const saved = updateSurveyProject(session, {
    currentStepId: session.currentStepId,
    guideViewMode: session.guideViewMode,
    ...(isSwitch ? { docRevisionState: extractSessionProjectDocState(session) } : {}),
  });
  const selected = !isSwitch
    ? {
        ...next,
        currentStepId: session.currentStepId ?? next.currentStepId,
        guideViewMode: session.guideViewMode ?? next.guideViewMode,
      }
    : next;
  return {
    ...saved,
    ...(isSwitch ? projectDocStateToSessionPatch(selected) : {}),
    activeProjectId: id,
    currentStepId: selected.currentStepId || null,
    guideViewMode: 'pro',
    stage: 'intake',
  };
}

export function restoreSurveyProject(session, id) {
  const state = normalizeProjectState(session);
  const found = state.surveyProjects.find((p) => p.id === id);
  if (!found)
    throw new Error(
      surveyProjectText('Projeto não pertence a este local.', session.settings?.locale)
    );
  return {
    ...session,
    ...state,
    surveyProjects: state.surveyProjects.map((p) =>
      p.id === id ? { ...p, archived: false, updatedAt: nextStamp(p.updatedAt) } : p
    ),
  };
}

/** Completion is a process decision, distinct from technical approval/completeness. */
export function completeSurveyProject(session, id = session.activeProjectId) {
  const state = normalizeProjectState(session);
  const project = state.surveyProjects.find((p) => p.id === id && !p.archived);
  if (!project || project.status === 'not_started')
    throw new Error(
      surveyProjectText('Abra um projeto iniciado antes de concluí-lo.', session.settings?.locale)
    );
  if (project.status === 'completed') return { ...session, ...state };
  const now = nextStamp(project.statusUpdatedAt || project.updatedAt);
  const completed = {
    ...project,
    status: 'completed',
    completedAt: now,
    statusUpdatedAt: now,
    updatedAt: now,
    completionSignature: completionSignature(
      session,
      project,
      state.surveyProjects.map((p) => p.id)
    ),
  };
  return {
    ...session,
    ...state,
    surveyProjects: state.surveyProjects.map((p) => (p.id === id ? completed : p)),
  };
}

export function reopenSurveyProject(session, id = session.activeProjectId) {
  const state = normalizeProjectState(session);
  const project = state.surveyProjects.find((p) => p.id === id && !p.archived);
  if (!project || project.status === 'not_started')
    throw new Error(
      surveyProjectText(
        'Projeto não pertence a este local ou está arquivado.',
        session.settings?.locale
      )
    );
  const now = nextStamp(project.statusUpdatedAt || project.updatedAt);
  const reopened = {
    ...project,
    status: 'in_progress',
    statusUpdatedAt: now,
    updatedAt: now,
  };
  return {
    ...session,
    ...state,
    surveyProjects: state.surveyProjects.map((p) => (p.id === id ? reopened : p)),
  };
}

/** Archive one project. The room, the work and every sibling project stay. */
export function archiveSurveyProject(session, id) {
  const state = normalizeProjectState(session);
  const found = state.surveyProjects.find((p) => p.id === id);
  if (!found)
    throw new Error(
      surveyProjectText('Projeto não pertence a este local.', session.settings?.locale)
    );
  if (found.id === 'whole')
    throw new Error(
      surveyProjectText('O levantamento completo permanece neste local.', session.settings?.locale)
    );
  if (found.archived) return { ...session, ...state };
  if (state.activeProjectId === id) {
    const whole = state.surveyProjects.find((p) => p.id === 'whole');
    const archived = {
      ...found,
      archived: true,
      currentStepId: session.currentStepId,
      guideViewMode: session.guideViewMode,
      docRevisionState: extractSessionProjectDocState(session),
      updatedAt: nextStamp(found.updatedAt),
    };
    // Save the outgoing project's context before choosing the fallback. Normalizing
    // its archive first would make selectSurveyProject save that context on whole.
    return {
      ...session,
      ...projectDocStateToSessionPatch(whole),
      ...normalizeProjectState({
        ...session,
        ...state,
        activeProjectId: 'whole',
        surveyProjects: state.surveyProjects.map((p) => (p.id === id ? archived : p)),
      }),
      currentStepId: whole?.currentStepId || null,
      guideViewMode: 'pro',
      stage: 'intake',
    };
  }
  return {
    ...session,
    ...normalizeProjectState({
      ...session,
      ...state,
      surveyProjects: state.surveyProjects.map((p) =>
        p.id === id ? { ...p, archived: true, updatedAt: nextStamp(p.updatedAt) } : p
      ),
    }),
  };
}

/** Explicit start. A room's physical survey is materialized once; focused targets are new records. */
export function beginSurveyProject(session, kind, name = '') {
  if (kind === 'room') {
    const whole = normalizeProjectState(session).surveyProjects.find((p) => p.id === 'whole');
    if (whole && whole.status !== 'not_started') return selectSurveyProject(session, 'whole');
  }
  return addSurveyProject(session, {
    name: clean(name) || PROJECT_KINDS[kind],
    kind,
  });
}

export function addSurveyProject(session, { name, kind }) {
  if (!clean(name))
    throw new Error(
      surveyProjectText(
        'Dê um nome ao projeto, como “Guarda-roupa da suíte”.',
        session.settings?.locale
      )
    );
  if (!Object.hasOwn(PROJECT_KINDS, kind))
    throw new Error(surveyProjectText('Escolha um objetivo válido.', session.settings?.locale));
  const state = normalizeProjectState(session);
  const now = new Date().toISOString();
  if (kind === 'room') {
    if (listSurveyProjects(session, { includeArchived: true }).some((p) => p.kind === 'room'))
      throw new Error(
        surveyProjectText(
          'O levantamento completo deste local já foi iniciado. Abra o projeto existente para continuar.',
          session.settings?.locale
        )
      );
    const wholeCur = state.surveyProjects.find((p) => p.id === 'whole') || initial();
    const startClock = nextStamp(
      new Date(Math.max(stampMs(state.wholeResetAt), stampMs(wholeCur.updatedAt))).toISOString()
    );
    const started = {
      ...wholeCur,
      name: clean(name),
      status: 'started',
      startedAt: startClock,
      statusUpdatedAt: startClock,
      updatedAt: startClock,
    };
    const nextRemoved = (state.surveyProjectRemovedIds || []).filter((rid) => rid !== 'whole');
    return selectSurveyProject(
      {
        ...session,
        ...state,
        surveyProjectRemovedIds: nextRemoved,
        surveyProjects: state.surveyProjects.map((p) => (p.id === 'whole' ? started : p)),
      },
      'whole'
    );
  }
  const id = `p_${globalThis.crypto.randomUUID().replaceAll('-', '')}`;
  const p = {
    ...initial(),
    id,
    name: clean(name),
    kind,
    status: 'started',
    startedAt: now,
    statusUpdatedAt: now,
    openingCount: ['curtain', 'blind'].includes(kind) ? 1 : 0,
    updatedAt: now,
  };
  return selectSurveyProject(
    { ...session, ...state, surveyProjects: [...state.surveyProjects, p] },
    id
  );
}

export function countSurveyProjectMeasures(session, id = session?.activeProjectId) {
  const state = normalizeProjectState(session);
  const project = state.surveyProjects.find((p) => p.id === id);
  if (!project || project.status === 'not_started') {
    return { measureCount: 0, hasEvidence: false };
  }
  const ids = state.surveyProjects.map((p) => p.id);
  const measureCount = Object.entries(state.measures || session?.measures || {}).filter(
    ([mid, measure]) => ownsMeasure(project, mid, ids) && hasRecordedEvidence(measure)
  ).length;
  return {
    measureCount,
    hasEvidence: measureCount > 0 || hasProjectEvidence(session || {}, project, ids),
  };
}

/**
 * Exclui um projeto de coleta, preservando integralmente o cômodo, a obra e os
 * demais projetos irmãos. Registra tombstone `surveyProjectRemovedIds` para
 * impedir ressuscitação em merge multi-aba ou sincronização com o Atlas.
 */
export function deleteSurveyProject(session, id) {
  const state = normalizeProjectState(session);
  const found = state.surveyProjects.find((p) => p.id === id);
  if (!found || found.status === 'not_started') {
    throw new Error(
      surveyProjectText('Projeto não pertence a este local.', session?.settings?.locale)
    );
  }
  const ids = state.surveyProjects.map((p) => p.id);
  const wasActive = state.activeProjectId === id;

  if (id === 'whole') {
    let maxPriorMs = Math.max(
      stampMs(found.updatedAt),
      stampMs(found.statusUpdatedAt),
      stampMs(found.startedAt),
      stampMs(state.wholeResetAt)
    );
    for (const [mid, m] of Object.entries(state.measures || session?.measures || {})) {
      if (!mid.startsWith('target_')) {
        maxPriorMs = Math.max(maxPriorMs, stampMs(m?.updatedAt));
      }
    }
    const resetAt = nextStamp(maxPriorMs > 0 ? new Date(maxPriorMs).toISOString() : '');
    const nextRemoved = normalizeRemovedProjectIds([
      ...(state.surveyProjectRemovedIds || []),
      'whole',
    ]);
    const keptMeasures = Object.fromEntries(
      Object.entries(state.measures || session?.measures || {}).filter(([mid]) =>
        mid.startsWith('target_')
      )
    );
    const keptConflicts = Object.fromEntries(
      Object.entries(state.measureConflicts || session?.measureConflicts || {}).filter(([, c]) =>
        Boolean(
          c &&
          typeof c === 'object' &&
          typeof (/** @type {{ measureId?: string }} */ (c).measureId) === 'string' &&
          /** @type {{ measureId: string }} */ (c).measureId.startsWith('target_')
        )
      )
    );
    const purgePhotoStateByPredicate = (
      /** @type {Record<string, any>} */ sess,
      /** @type {(stepId: string) => boolean} */ shouldPurgeStepId
    ) => {
      const rawPhotos =
        sess?.measurementPhotos && typeof sess.measurementPhotos === 'object'
          ? sess.measurementPhotos
          : null;
      const rawAssets =
        sess?.measurementPhotoAssets && typeof sess.measurementPhotoAssets === 'object'
          ? sess.measurementPhotoAssets
          : null;
      const rawDims =
        sess?.photoDimensions && typeof sess.photoDimensions === 'object'
          ? sess.photoDimensions
          : null;
      const rawConflicts =
        sess?.photoDimensionConflicts && typeof sess.photoDimensionConflicts === 'object'
          ? sess.photoDimensionConflicts
          : null;
      if (!rawPhotos && !rawAssets && !rawDims && !rawConflicts) return {};
      const purgedPhotoIds = new Set();
      const keptPhotos = {};
      for (const [pid, ph] of Object.entries(rawPhotos || {})) {
        const ownerStepId = String(ph?.ownerStepId || ph?.measureId || '');
        if (ownerStepId && shouldPurgeStepId(ownerStepId)) {
          purgedPhotoIds.add(pid);
        } else {
          keptPhotos[pid] = ph;
        }
      }
      if (purgedPhotoIds.size === 0) return {};
      const purgedDimIds = new Set();
      const keptDims = {};
      for (const [did, dim] of Object.entries(rawDims || {})) {
        const bindMid = String(dim?.binding?.measureId || '');
        if (purgedPhotoIds.has(dim?.photoId) || (bindMid && shouldPurgeStepId(bindMid))) {
          purgedDimIds.add(did);
        } else {
          keptDims[did] = dim;
        }
      }
      const keptPhotoConflicts = {};
      for (const [cid, c] of Object.entries(rawConflicts || {})) {
        if (!purgedPhotoIds.has(c?.entityId) && !purgedDimIds.has(c?.entityId)) {
          keptPhotoConflicts[cid] = c;
        }
      }
      const keptAssets = {};
      const newTombstones = [];
      for (const [aid, asset] of Object.entries(rawAssets || {})) {
        if (purgedPhotoIds.has(asset?.photoId)) {
          newTombstones.push({
            kind: asset?.kind === 'imagine' ? 'measurementImagine' : 'measurementOriginal',
            id: aid,
          });
        } else {
          keptAssets[aid] = asset;
        }
      }
      return {
        ...(rawPhotos ? { measurementPhotos: keptPhotos } : {}),
        ...(rawAssets ? { measurementPhotoAssets: keptAssets } : {}),
        ...(rawDims ? { photoDimensions: keptDims } : {}),
        ...(rawConflicts ? { photoDimensionConflicts: keptPhotoConflicts } : {}),
        ...(newTombstones.length > 0
          ? { mediaTombstones: [...(sess?.mediaTombstones || []), ...newTombstones] }
          : {}),
      };
    };

    const isFocusedOnlyZone = (/** @type {any} */ z) => {
      if (!z || typeof z !== 'object') return false;
      if (typeof z.projectId === 'string' && z.projectId.trim()) {
        return z.projectId.trim() !== 'whole';
      }
      const refs = [
        ...(Array.isArray(z.widthIds) ? z.widthIds : []),
        ...(Array.isArray(z.heightIds) ? z.heightIds : []),
        ...(Array.isArray(z.depthIds) ? z.depthIds : []),
        ...(Array.isArray(z.obstacleIds) ? z.obstacleIds : []),
        ...(typeof z.plumbRef === 'string' && z.plumbRef.trim() ? [z.plumbRef.trim()] : []),
        ...(typeof z.floorPairRef === 'string' && z.floorPairRef.trim()
          ? [z.floorPairRef.trim()]
          : []),
      ].filter((r) => typeof r === 'string' && r.trim());
      return refs.length > 0 && refs.every((r) => r.startsWith('target_'));
    };

    const purgedWholePhotos = purgePhotoStateByPredicate(
      session,
      (stepId) => !stepId.startsWith('target_')
    );
    const seqRemoved = [
      ...new Set([
        ...(session?.proSequenceRemovedIds || []),
        ...(session?.proSequence || []).map((it) => it?.id).filter(Boolean),
      ]),
    ];
    const slopeRemoved = [
      ...new Set([
        ...(session?.slopeRemovedIds || []),
        ...(session?.slopes || []).map((it) => it?.id).filter(Boolean),
      ]),
    ];
    const rawZones = Array.isArray(session?.planningZones) ? session.planningZones : [];
    const keptFocusedZones = rawZones.filter(isFocusedOnlyZone);
    const removedWholeZoneIds = rawZones
      .filter((z) => !isFocusedOnlyZone(z))
      .map((z) => z?.id)
      .filter(Boolean);
    const zoneRemoved = [
      ...new Set([...(session?.planningZoneRemovedIds || []), ...removedWholeZoneIds]),
    ];
    const panelRemoved = [
      ...new Set([
        ...(session?.ceilingPanelRemovedIds || []),
        ...(session?.ceilingPanels || []).map((it) => it?.id).filter(Boolean),
      ]),
    ];
    const resetWhole = {
      ...initial(),
      updatedAt: resetAt,
      statusUpdatedAt: resetAt,
    };
    const nextProjects = state.surveyProjects.map((p) => (p.id === 'whole' ? resetWhole : p));
    return {
      ...session,
      ...normalizeProjectState({
        ...session,
        ...state,
        activeProjectId: wasActive ? 'whole' : state.activeProjectId,
        surveyProjects: nextProjects,
        surveyProjectRemovedIds: nextRemoved,
        wholeResetAt: resetAt,
        measures: keptMeasures,
        measureConflicts: keptConflicts,
        proSequence: [],
      }),
      wholeResetAt: resetAt,
      ...purgedWholePhotos,
      proSequence: [],
      proSequenceRemovedIds: seqRemoved,
      proSequenceClosed: false,
      proSequenceOpen: false,
      slopes: [],
      slopeRemovedIds: slopeRemoved,
      planningZones: keptFocusedZones,
      planningZoneRemovedIds: zoneRemoved,
      ceilingPanels: [],
      ceilingPanelRemovedIds: panelRemoved,
      ...(wasActive
        ? {
            ...projectDocStateToSessionPatch(resetWhole),
            currentStepId: null,
            stage: 'intake',
          }
        : {}),
    };
  }

  const nextRemoved = normalizeRemovedProjectIds([...(state.surveyProjectRemovedIds || []), id]);
  const keptMeasures = Object.fromEntries(
    Object.entries(state.measures || session?.measures || {}).filter(
      ([mid]) => !ownsMeasure(found, mid, ids)
    )
  );
  const keptConflicts = Object.fromEntries(
    Object.entries(state.measureConflicts || session?.measureConflicts || {}).filter(([, c]) => {
      const mid =
        c && typeof c === 'object' ? /** @type {{ measureId?: string }} */ (c).measureId : '';
      return !mid || !ownsMeasure(found, mid, ids);
    })
  );
  const purgedFocusedPhotos = (() => {
    const rawPhotos =
      session?.measurementPhotos && typeof session.measurementPhotos === 'object'
        ? session.measurementPhotos
        : null;
    const rawAssets =
      session?.measurementPhotoAssets && typeof session.measurementPhotoAssets === 'object'
        ? session.measurementPhotoAssets
        : null;
    const rawDims =
      session?.photoDimensions && typeof session.photoDimensions === 'object'
        ? session.photoDimensions
        : null;
    const rawConflicts =
      session?.photoDimensionConflicts && typeof session.photoDimensionConflicts === 'object'
        ? session.photoDimensionConflicts
        : null;
    const rawOverlays =
      session?.photoOverlays && typeof session.photoOverlays === 'object'
        ? session.photoOverlays
        : null;
    if (!rawPhotos && !rawAssets && !rawDims && !rawConflicts && !rawOverlays) return {};
    const purgedPhotoIds = new Set();
    const referencedByPurgedPhotos = new Set();
    const keptPhotos = {};
    const collectPhotoAssetRefs = (ph, set) => {
      if (!ph || typeof ph !== 'object') return;
      if (ph.originalAssetId) set.add(ph.originalAssetId);
      if (ph.imagineAssetId) set.add(ph.imagineAssetId);
      if (ph.activeBaseId) set.add(ph.activeBaseId);
      for (const bid of ph.baseIds || []) if (bid) set.add(bid);
      for (const rbid of ph.removedBaseIds || []) if (rbid) set.add(rbid);
    };
    for (const [pid, ph] of Object.entries(rawPhotos || {})) {
      const ownerStepId = String(ph?.ownerStepId || ph?.measureId || '');
      if (ownerStepId && ownsMeasure(found, ownerStepId, ids)) {
        purgedPhotoIds.add(pid);
        collectPhotoAssetRefs(ph, referencedByPurgedPhotos);
      } else {
        keptPhotos[pid] = ph;
      }
    }
    if (purgedPhotoIds.size === 0) return {};
    const referencedByKeptPhotos = new Set();
    for (const ph of Object.values(keptPhotos)) {
      collectPhotoAssetRefs(ph, referencedByKeptPhotos);
    }
    const purgedDimIds = new Set();
    const keptDims = {};
    for (const [did, dim] of Object.entries(rawDims || {})) {
      const bindMid = String(dim?.binding?.measureId || '');
      if (purgedPhotoIds.has(dim?.photoId) || (bindMid && ownsMeasure(found, bindMid, ids))) {
        purgedDimIds.add(did);
      } else {
        keptDims[did] = dim;
      }
    }
    const keptPhotoConflicts = {};
    for (const [cid, c] of Object.entries(rawConflicts || {})) {
      if (!purgedPhotoIds.has(c?.entityId) && !purgedDimIds.has(c?.entityId)) {
        keptPhotoConflicts[cid] = c;
      }
    }
    const purgedAssetIds = new Set();
    const keptAssets = {};
    const newTombstones = [];
    for (const [aid, asset] of Object.entries(rawAssets || {})) {
      const belongsToPurged =
        purgedPhotoIds.has(asset?.photoId) || referencedByPurgedPhotos.has(aid);
      if (belongsToPurged && !referencedByKeptPhotos.has(aid)) {
        purgedAssetIds.add(aid);
        newTombstones.push({
          kind:
            (asset?.kind || asset?.role) === 'imagine'
              ? 'measurementImagine'
              : 'measurementOriginal',
          id: aid,
        });
      } else {
        keptAssets[aid] = asset;
      }
    }
    const keptOverlays = {};
    for (const [oid, ov] of Object.entries(rawOverlays || {})) {
      if (!purgedPhotoIds.has(oid) && !purgedAssetIds.has(oid)) {
        keptOverlays[oid] = ov;
      }
    }
    return {
      ...(rawPhotos ? { measurementPhotos: keptPhotos } : {}),
      ...(rawAssets ? { measurementPhotoAssets: keptAssets } : {}),
      ...(rawDims ? { photoDimensions: keptDims } : {}),
      ...(rawConflicts ? { photoDimensionConflicts: keptPhotoConflicts } : {}),
      ...(rawOverlays ? { photoOverlays: keptOverlays } : {}),
      ...(newTombstones.length > 0
        ? { mediaTombstones: [...(session?.mediaTombstones || []), ...newTombstones] }
        : {}),
    };
  })();
  const rawZones = Array.isArray(session?.planningZones) ? session.planningZones : [];
  const isZoneOwnedByDeleted = (/** @type {any} */ z) => {
    if (!z || typeof z !== 'object') return false;
    if (typeof z.projectId === 'string' && z.projectId.trim() === id) return true;
    const refs = [
      ...(Array.isArray(z.widthIds) ? z.widthIds : []),
      ...(Array.isArray(z.heightIds) ? z.heightIds : []),
      ...(Array.isArray(z.depthIds) ? z.depthIds : []),
      ...(Array.isArray(z.obstacleIds) ? z.obstacleIds : []),
      ...(typeof z.plumbRef === 'string' && z.plumbRef.trim() ? [z.plumbRef.trim()] : []),
      ...(typeof z.floorPairRef === 'string' && z.floorPairRef.trim()
        ? [z.floorPairRef.trim()]
        : []),
    ].filter((r) => typeof r === 'string' && r.trim());
    return refs.length > 0 && refs.every((r) => ownsMeasure(found, r, ids));
  };
  const keptZones = rawZones.filter((z) => !isZoneOwnedByDeleted(z));
  const deletedZoneIds = rawZones
    .filter(isZoneOwnedByDeleted)
    .map((z) => z?.id)
    .filter(Boolean);
  const nextZoneRemoved = deletedZoneIds.length
    ? [...new Set([...(session?.planningZoneRemovedIds || []), ...deletedZoneIds])]
    : session?.planningZoneRemovedIds;
  const whole = state.surveyProjects.find((p) => p.id === 'whole') || initial();
  const nextProjects = state.surveyProjects.filter((p) => p.id !== id);
  // §12: Nunca seleciona arbitrariamente outro projeto irmão para continuar coleta.
  const nextActiveId = wasActive ? 'whole' : state.activeProjectId;
  return {
    ...session,
    ...(wasActive ? projectDocStateToSessionPatch(whole) : {}),
    ...normalizeProjectState({
      ...session,
      ...state,
      activeProjectId: nextActiveId,
      surveyProjects: nextProjects,
      surveyProjectRemovedIds: nextRemoved,
      measures: keptMeasures,
      measureConflicts: keptConflicts,
    }),
    ...purgedFocusedPhotos,
    ...(deletedZoneIds.length > 0
      ? { planningZones: keptZones, planningZoneRemovedIds: nextZoneRemoved }
      : {}),
    ...(wasActive
      ? {
          currentStepId: whole?.currentStepId || null,
          guideViewMode: 'pro',
          stage: 'intake',
        }
      : {}),
  };
}

/**
 * Duplica um projeto focado distinguindo explicitamente a cópia apenas de
 * configurações/escopo (`includeMeasures: false`, padrão) da cópia de medições.
 * @param {object} session
 * @param {string} id
 * @param {{ name?: string, includeMeasures?: boolean, assetCopies?: Map<string, string> }} [opts]
 */
/**
 * @param {any} session
 * @param {string} id
 * @param {{ name?: string, includeMeasures?: boolean, assetCopies?: Map<string, string> }} [opts]
 */
export function duplicateSurveyProject(session, id, opts = {}) {
  const state = normalizeProjectState(session);
  const source = state.surveyProjects.find((p) => p.id === id && p.status !== 'not_started');
  if (!source) {
    throw new Error(
      surveyProjectText('Projeto não pertence a este local.', session?.settings?.locale)
    );
  }
  if (source.kind === 'room') {
    throw new Error(
      surveyProjectText(
        'Há apenas um levantamento completo por cômodo. Crie um projeto focado (parede, nicho, pia, cortina ou persiana) para duplicar alvos.',
        session?.settings?.locale
      )
    );
  }
  const now = new Date().toISOString();
  const newId = `p_${globalThis.crypto.randomUUID().replaceAll('-', '')}`;
  const defaultCopySuffix = session?.settings?.locale === 'en-US' ? '(copy)' : '(cópia)';
  const copyName = clean(opts.name) || clean(`${source.name} ${defaultCopySuffix}`);
  const includeMeasures = opts.includeMeasures === true;

  const clonedProject = {
    ...initial(),
    id: newId,
    name: copyName,
    kind: source.kind,
    archived: false,
    status: 'started',
    startedAt: now,
    statusUpdatedAt: now,
    updatedAt: now,
    ceiling: source.ceiling,
    mounting: source.mounting,
    openingCount: source.openingCount,
    obstacleCount: source.obstacleCount,
    electricalCount: source.electricalCount,
    notes: source.notes,
    ...(source.intervention
      ? { intervention: globalThis.structuredClone(source.intervention) }
      : {}),
  };

  const nextMeasures = { ...(state.measures || session?.measures || {}) };
  const nextPhotos = { ...(session?.measurementPhotos || {}) };
  const nextAssets = { ...(session?.measurementPhotoAssets || {}) };
  const nextDims = session?.photoDimensions ? { ...session.photoDimensions } : null;
  if (includeMeasures) {
    const oldPrefix = `target_${source.id}${PROJECT_MEASURE_DELIM}`;
    for (const [mid, entry] of Object.entries(state.measures || session?.measures || {})) {
      if (!mid.startsWith(oldPrefix) || !entry || typeof entry !== 'object') continue;
      const field = mid.slice(oldPrefix.length);
      const nextMid = projectMeasureId(newId, field);
      const clonedEntry = globalThis.structuredClone(entry);
      if (clonedEntry.spreadAccepted) {
        clonedEntry.spreadAccepted = false;
        clonedEntry.spreadException = null;
        clonedEntry.needsRecollect = true;
        clonedEntry.status = 'recollect';
        clonedEntry.asBuiltMm = null;
        clonedEntry.safeMm = null;
        clonedEntry.finalMm = null;
        clonedEntry.adoptedValueMm = null;
      }
      clonedEntry.alertAcknowledgedSignature = null;
      clonedEntry.alertAcknowledgedAt = null;
      nextMeasures[nextMid] = {
        ...clonedEntry,
        id: nextMid,
        updatedAt: now,
      };
    }
    const photoIdMap = new Map();
    const assetIdMap = new Map();
    const newAssetId = (oldId) => {
      if (!assetIdMap.has(oldId)) {
        const id = `ma_${globalThis.crypto.randomUUID().replaceAll('-', '')}`;
        assetIdMap.set(oldId, id);
        opts.assetCopies?.set(id, oldId);
      }
      return assetIdMap.get(oldId);
    };
    for (const [pid, ph] of Object.entries(session?.measurementPhotos || {})) {
      const ownerStepId = String(ph?.ownerStepId || '');
      if (!ph || typeof ph !== 'object' || !ownerStepId.startsWith(oldPrefix)) continue;
      const newPhotoId = `mp_${globalThis.crypto.randomUUID().replaceAll('-', '')}`;
      photoIdMap.set(pid, newPhotoId);
      const field = ownerStepId.slice(oldPrefix.length);
      nextPhotos[newPhotoId] = {
        ...globalThis.structuredClone(ph),
        id: newPhotoId,
        ownerStepId: projectMeasureId(newId, field),
        originalAssetId: newAssetId(ph.originalAssetId),
        activeBaseId: newAssetId(ph.activeBaseId),
        baseIds: ph.baseIds.map(newAssetId),
        removedBaseIds: [],
        createdAt: now,
      };
    }
    for (const [oldId, asset] of Object.entries(session?.measurementPhotoAssets || {})) {
      if (!assetIdMap.has(oldId)) continue;
      const id = assetIdMap.get(oldId);
      nextAssets[id] = {
        ...asset,
        id,
        photoId: photoIdMap.get(asset.photoId),
        ...(asset.parentOriginalAssetId
          ? { parentOriginalAssetId: newAssetId(asset.parentOriginalAssetId) }
          : {}),
        ...(asset.generation
          ? {
              generation: {
                ...asset.generation,
                sourceAssetId: newAssetId(asset.generation.sourceAssetId),
              },
            }
          : {}),
      };
    }
    for (const [mid, entry] of Object.entries(nextMeasures)) {
      if (!mid.startsWith(`target_${newId}::`)) continue;
      entry.attachments = (entry.attachments || []).flatMap((attachment) => {
        const mapped = photoIdMap.get(attachment.measurementPhotoId);
        if (attachment.measurementPhotoId && !mapped) return [];
        return [
          {
            ...attachment,
            id: `att_${globalThis.crypto.randomUUID().replaceAll('-', '')}`,
            ...(mapped ? { measurementPhotoId: mapped } : {}),
          },
        ];
      });
    }
    if (nextDims && photoIdMap.size > 0) {
      for (const [, dim] of Object.entries(session?.photoDimensions || {})) {
        if (!dim || typeof dim !== 'object') continue;
        const mappedPhotoId = photoIdMap.get(dim.photoId);
        if (!mappedPhotoId) continue;
        const newDimId = `pd_${globalThis.crypto.randomUUID().replaceAll('-', '')}`;
        const clonedDim = globalThis.structuredClone(dim);
        clonedDim.id = newDimId;
        clonedDim.photoId = mappedPhotoId;
        clonedDim.placementsByBaseId = Object.fromEntries(
          Object.entries(clonedDim.placementsByBaseId || {}).flatMap(([id, placement]) =>
            assetIdMap.has(id) ? [[assetIdMap.get(id), placement]] : []
          )
        );
        if (
          clonedDim.binding &&
          typeof clonedDim.binding.measureId === 'string' &&
          clonedDim.binding.measureId.startsWith(oldPrefix)
        ) {
          clonedDim.binding.measureId = projectMeasureId(
            newId,
            clonedDim.binding.measureId.slice(oldPrefix.length)
          );
        }
        nextDims[newDimId] = clonedDim;
      }
    }
  }

  return selectSurveyProject(
    {
      ...session,
      ...state,
      surveyProjects: [...state.surveyProjects, clonedProject],
      measures: nextMeasures,
      ...(includeMeasures && Object.keys(nextPhotos).length > 0
        ? { measurementPhotos: nextPhotos, measurementPhotoAssets: nextAssets }
        : {}),
      ...(includeMeasures && nextDims ? { photoDimensions: nextDims } : {}),
    },
    newId
  );
}

/**
 * Move um projeto focado de um cômodo para outro, preservando identidade,
 * medições `target_<id>::*` e registrando proveniência (`movedFrom`).
 * Quando há medições coletadas, exige `opts.confirmedWithMeasures === true`.
 */
export function transferSurveyProjectBetweenRooms(
  sourceSession,
  targetSession,
  projectId,
  opts = {}
) {
  if (!sourceSession?.id || !targetSession?.id || sourceSession.id === targetSession.id) {
    throw new Error('Escolha um cômodo de destino diferente do cômodo atual.');
  }
  const srcState = normalizeProjectState(sourceSession);
  const dstState = normalizeProjectState(targetSession);
  const project = srcState.surveyProjects.find(
    (p) => p.id === projectId && p.status !== 'not_started'
  );
  if (!project) {
    throw new Error(
      surveyProjectText('Projeto não pertence a este local.', sourceSession?.settings?.locale)
    );
  }
  if (project.kind === 'room') {
    throw new Error(
      surveyProjectText(
        'O levantamento completo representa a geometria física deste cômodo. Para alterar a obra do cômodo inteiro, use “Mover para outra obra”.',
        sourceSession?.settings?.locale
      )
    );
  }
  const srcIds = srcState.surveyProjects.map((p) => p.id);
  const ownedEntries = Object.entries(srcState.measures || sourceSession.measures || {}).filter(
    ([mid]) => ownsMeasure(project, mid, srcIds)
  );
  const ownedPhotoIds = new Set(
    Object.values(sourceSession.measurementPhotos || {})
      .filter((photo) => ownsMeasure(project, photo.ownerStepId, srcIds))
      .map((photo) => photo.id)
  );
  if (
    Object.values(sourceSession.measureConflicts || {}).some((c) =>
      ownsMeasure(project, c.measureId, srcIds)
    ) ||
    Object.values(sourceSession.photoDimensionConflicts || {}).some((c) =>
      c.variants.some((v) => 'photoId' in v && ownedPhotoIds.has(v.photoId))
    )
  )
    throw new Error(
      surveyProjectText(
        'Resolva os conflitos de medidas e fotos antes de mover este projeto.',
        sourceSession.settings?.locale
      )
    );
  const recordedCount = ownedEntries.filter(([, m]) => hasRecordedEvidence(m)).length;
  if (recordedCount > 0 && opts.confirmedWithMeasures !== true) {
    return {
      ok: false,
      requiresConfirmation: true,
      measureCount: recordedCount,
    };
  }

  const now = new Date().toISOString();
  const targetHasCollision = dstState.surveyProjects.some((p) => p.id === project.id);
  const finalProjectId = targetHasCollision
    ? `p_${globalThis.crypto.randomUUID().replaceAll('-', '')}`
    : project.id;

  const remappedMeasures = { ...(dstState.measures || targetSession.measures || {}) };
  const oldPrefix = `target_${project.id}${PROJECT_MEASURE_DELIM}`;
  for (const [mid, entry] of ownedEntries) {
    if (!entry || typeof entry !== 'object') continue;
    const field = mid.startsWith(oldPrefix) ? mid.slice(oldPrefix.length) : mid;
    const nextMid = finalProjectId === project.id ? mid : projectMeasureId(finalProjectId, field);
    remappedMeasures[nextMid] = {
      ...globalThis.structuredClone(entry),
      id: nextMid,
    };
  }

  const remapOwnedStepId = (rawMid) => {
    const mid = String(rawMid || '');
    if (!mid || finalProjectId === project.id) return mid;
    if (mid.startsWith(oldPrefix)) {
      return projectMeasureId(finalProjectId, mid.slice(oldPrefix.length));
    }
    return mid;
  };
  const transferredPhotoIds = new Set();
  const transferredPhotos = {};
  const transferredAssets = {};
  for (const [photoId, photo] of Object.entries(sourceSession.measurementPhotos || {})) {
    const ownerStepId = String(photo?.ownerStepId || photo?.measureId || '');
    if (
      photo &&
      typeof photo === 'object' &&
      ownerStepId &&
      ownsMeasure(project, ownerStepId, srcIds)
    ) {
      transferredPhotoIds.add(photoId);
      const nextStepId = remapOwnedStepId(ownerStepId);
      const clonedPhoto = globalThis.structuredClone(photo);
      clonedPhoto.ownerStepId = nextStepId;
      if ('measureId' in clonedPhoto) delete clonedPhoto.measureId;
      if ('sessionId' in clonedPhoto) delete clonedPhoto.sessionId;
      transferredPhotos[photoId] = clonedPhoto;
      const refAssetIds = new Set([
        photo.originalAssetId,
        photo.activeBaseId,
        ...(Array.isArray(photo.baseIds) ? photo.baseIds : []),
        ...(Array.isArray(photo.removedBaseIds) ? photo.removedBaseIds : []),
      ]);
      for (const aid of refAssetIds) {
        if (aid && sourceSession.measurementPhotoAssets?.[aid]) {
          transferredAssets[aid] = globalThis.structuredClone(
            sourceSession.measurementPhotoAssets[aid]
          );
        }
      }
    }
  }
  for (const [aid, asset] of Object.entries(sourceSession.measurementPhotoAssets || {})) {
    if (asset && transferredPhotoIds.has(asset.photoId) && !transferredAssets[aid]) {
      transferredAssets[aid] = globalThis.structuredClone(asset);
    }
  }
  const transferredDimensions = {};
  for (const [dimId, dim] of Object.entries(sourceSession.photoDimensions || {})) {
    if (!dim || typeof dim !== 'object') continue;
    const bindMid = String(dim?.binding?.measureId || '');
    if (
      transferredPhotoIds.has(dim.photoId) ||
      (bindMid && ownsMeasure(project, bindMid, srcIds))
    ) {
      const clonedDim = globalThis.structuredClone(dim);
      if (clonedDim.binding && typeof clonedDim.binding.measureId === 'string') {
        clonedDim.binding.measureId = remapOwnedStepId(clonedDim.binding.measureId);
      }
      transferredDimensions[dimId] = clonedDim;
    }
  }
  const transferredOverlays = {};
  for (const [ovId, ov] of Object.entries(sourceSession.photoOverlays || {})) {
    if (!ov || typeof ov !== 'object') continue;
    if (transferredPhotoIds.has(ovId) || transferredAssets[ovId]) {
      transferredOverlays[ovId] = globalThis.structuredClone(ov);
    }
  }
  const transferredZones = [];
  for (const z of Array.isArray(sourceSession.planningZones) ? sourceSession.planningZones : []) {
    if (!z || typeof z !== 'object') continue;
    const refs = [
      ...(Array.isArray(z.widthIds) ? z.widthIds : []),
      ...(Array.isArray(z.heightIds) ? z.heightIds : []),
      ...(Array.isArray(z.depthIds) ? z.depthIds : []),
      ...(Array.isArray(z.obstacleIds) ? z.obstacleIds : []),
      ...(typeof z.plumbRef === 'string' && z.plumbRef.trim() ? [z.plumbRef.trim()] : []),
      ...(typeof z.floorPairRef === 'string' && z.floorPairRef.trim()
        ? [z.floorPairRef.trim()]
        : []),
    ].filter(Boolean);
    const ownedZone =
      (typeof z.projectId === 'string' && z.projectId.trim() === project.id) ||
      (refs.length > 0 && refs.every((r) => ownsMeasure(project, r, srcIds)));
    if (ownedZone) {
      const clonedZone = globalThis.structuredClone(z);
      clonedZone.projectId = finalProjectId;
      for (const k of ['widthIds', 'heightIds', 'depthIds', 'obstacleIds']) {
        if (Array.isArray(clonedZone[k])) {
          clonedZone[k] = clonedZone[k].map(remapOwnedStepId);
        }
      }
      if (typeof clonedZone.plumbRef === 'string') {
        clonedZone.plumbRef = remapOwnedStepId(clonedZone.plumbRef);
      }
      if (typeof clonedZone.floorPairRef === 'string') {
        clonedZone.floorPairRef = remapOwnedStepId(clonedZone.floorPairRef);
      }
      transferredZones.push(clonedZone);
    }
  }

  const movedDocState = project.docRevisionState
    ? normalizeProjectDocState({
        ...project.docRevisionState,
        surveyRevision: project.docRevisionState.frozenRevisionId
          ? (Number(project.docRevisionState.surveyRevision) || 1) + 1
          : Number(project.docRevisionState.surveyRevision) || 1,
        documentStatus: 'draft',
        technicalReviewStatus: 'not_done',
        fabricationApproval: null,
        frozenRevisionId: null,
        frozenIssuedAt: null,
        frozenSnapshot: null,
        evaluationRevisionId: null,
      })
    : null;
  const movedProject = {
    ...globalThis.structuredClone(project),
    id: finalProjectId,
    archived: false,
    // As medidas compartilhadas pertenciam ao cômodo anterior; exige nova conferência e revoga congelamento anterior.
    reviewedShared: '',
    ...(movedDocState ? { docRevisionState: movedDocState } : {}),
    updatedAt: now,
    movedFrom: {
      roomId: sourceSession.id,
      roomName: clean(sourceSession.roomName || '', 80),
      sourceSessionId: sourceSession.id,
      sourceRoomName: clean(sourceSession.roomName || '', 80),
      movedAt: now,
    },
  };

  const nextSource = deleteSurveyProject(sourceSession, project.id);
  const dstRemoved = (dstState.surveyProjectRemovedIds || []).filter((id) => id !== finalProjectId);
  let nextTarget = {
    ...targetSession,
    ...normalizeProjectState({
      ...targetSession,
      ...dstState,
      surveyProjectRemovedIds: dstRemoved,
      surveyProjects: [
        ...dstState.surveyProjects.filter((p) => p.id !== finalProjectId),
        movedProject,
      ],
      measures: remappedMeasures,
    }),
    measurementPhotos: {
      ...(targetSession.measurementPhotos || {}),
      ...transferredPhotos,
    },
    measurementPhotoAssets: {
      ...(targetSession.measurementPhotoAssets || {}),
      ...transferredAssets,
    },
    ...(Object.keys(transferredDimensions).length > 0 || targetSession.photoDimensions
      ? {
          photoDimensions: {
            ...(targetSession.photoDimensions || {}),
            ...transferredDimensions,
          },
        }
      : {}),
    ...(Object.keys(transferredOverlays).length > 0 || targetSession.photoOverlays
      ? {
          photoOverlays: {
            ...(targetSession.photoOverlays || {}),
            ...transferredOverlays,
          },
        }
      : {}),
    ...(transferredZones.length > 0
      ? {
          planningZones: [
            ...(Array.isArray(targetSession.planningZones)
              ? targetSession.planningZones.filter(
                  (z) => !transferredZones.some((tz) => tz.id === z?.id)
                )
              : []),
            ...transferredZones,
          ],
          planningZoneRemovedIds: (targetSession.planningZoneRemovedIds || []).filter(
            (zid) => !transferredZones.some((tz) => tz.id === zid)
          ),
        }
      : {}),
  };
  if (opts.activateInTarget !== false) {
    nextTarget = selectSurveyProject(nextTarget, finalProjectId);
  }
  return {
    ok: true,
    sourceSession: nextSource,
    targetSession: nextTarget,
    movedProjectId: finalProjectId,
    hadMeasures: recordedCount > 0,
    measureCount: recordedCount,
    transferredAssets,
    transferredAssetIds: Object.keys(transferredAssets),
  };
}

export function mergeProjectState(base, other, writer) {
  const a = normalizeProjectState(base),
    b = normalizeProjectState(other);
  const resetCandidates = [a.wholeResetAt, b.wholeResetAt, stamp(writer?.wholeResetAt)].filter(
    Boolean
  );
  resetCandidates.sort((x, y) => stampMs(y) - stampMs(x));
  const wholeResetAt = resetCandidates[0] || '';
  const resetMs = stampMs(wholeResetAt);

  const rawRemoved = normalizeRemovedProjectIds([
    ...(a.surveyProjectRemovedIds || []),
    ...(b.surveyProjectRemovedIds || []),
    ...(writer?.surveyProjectRemovedIds || []),
  ]);
  const wholeRestartedAfterReset =
    resetMs > 0 &&
    [...a.surveyProjects, ...b.surveyProjects].some(
      (p) => p.id === 'whole' && p.status !== 'not_started' && stampMs(p.startedAt) > resetMs
    );
  const surveyProjectRemovedIds = wholeRestartedAfterReset
    ? rawRemoved.filter((id) => id !== 'whole')
    : rawRemoved;
  const removedSet = new Set(surveyProjectRemovedIds);
  // Stable union: independent creations survive concurrent writes. Recent archive wins.
  const rows = new Map();
  for (const p of [...a.surveyProjects, ...b.surveyProjects]) {
    if (p.id !== 'whole' && removedSet.has(p.id)) continue;
    if (p.id === 'whole' && removedSet.has('whole')) {
      rows.set('whole', {
        ...initial(),
        updatedAt: wholeResetAt || p.updatedAt || '',
        statusUpdatedAt: wholeResetAt || p.statusUpdatedAt || '',
      });
      continue;
    }
    if (
      p.id === 'whole' &&
      resetMs > 0 &&
      (p.status === 'not_started' || stampMs(p.startedAt) <= resetMs)
    ) {
      continue;
    }
    const old = rows.get(p.id);
    const pUpd = stampMs(p.updatedAt);
    const oUpd = old ? stampMs(old.updatedAt) : 0;
    const latest =
      !old || pUpd > oUpd || (pUpd === oUpd && JSON.stringify(p) > JSON.stringify(old)) ? p : old;
    if (!old) {
      rows.set(p.id, latest);
      continue;
    }
    // Rename/configuration from a stale tab does not undo explicit completion or reopening.
    const pStat = stampMs(p.statusUpdatedAt);
    const oStat = stampMs(old.statusUpdatedAt);
    const lifecycle =
      pStat > oStat ||
      (pStat === oStat &&
        JSON.stringify([p.status, p.completedAt, p.completionSignature]) >
          JSON.stringify([old.status, old.completedAt, old.completionSignature]))
        ? p
        : old;
    const startedAt =
      [p.startedAt, old.startedAt].filter(Boolean).sort((x, y) => stampMs(x) - stampMs(y))[0] || '';
    const pDoc = normalizeProjectDocState(p.docRevisionState);
    const oDoc = normalizeProjectDocState(old.docRevisionState);
    let mergedDocState = latest.docRevisionState ?? null;
    if (pDoc || oDoc) {
      const pRev = pDoc?.surveyRevision ?? 0;
      const oRev = oDoc?.surveyRevision ?? 0;
      const docWinner =
        pRev > oRev
          ? pDoc
          : oRev > pRev
            ? oDoc
            : (pDoc?.documentRevisions?.length || 0) > (oDoc?.documentRevisions?.length || 0)
              ? pDoc
              : normalizeProjectDocState(latest.docRevisionState) || pDoc || oDoc;
      const revMap = new Map();
      for (const rev of [...(oDoc?.documentRevisions || []), ...(pDoc?.documentRevisions || [])]) {
        if (rev && typeof rev === 'object') {
          const k = rev.id || `rev_${rev.surveyRevision ?? revMap.size}`;
          revMap.set(k, rev);
        }
      }
      mergedDocState = docWinner
        ? { ...docWinner, documentRevisions: [...revMap.values()].slice(-50) }
        : null;
    }
    rows.set(p.id, {
      ...latest,
      startedAt,
      status: lifecycle.status,
      completedAt: lifecycle.completedAt,
      statusUpdatedAt: lifecycle.statusUpdatedAt,
      completionSignature: lifecycle.completionSignature,
      ...(mergedDocState ? { docRevisionState: mergedDocState } : {}),
    });
  }
  return normalizeProjectState({
    ...writer,
    surveyProjects: [...rows.values()],
    surveyProjectRemovedIds,
    ...(wholeResetAt ? { wholeResetAt } : {}),
  });
}

/** Shared evidence stays in the room; projects acknowledge the actual values, not a copy. */
export function sharedMeasurementSignature(session) {
  const entries = Object.entries(session?.measures || {})
    .filter(
      ([id, m]) => !id.startsWith('target_') && m && typeof m === 'object' && !Array.isArray(m)
    )
    .sort(([a], [b]) => a.localeCompare(b));
  if (!entries.length) return '[]';
  return hashSignature([
    entries.map(([id, m]) => {
      const { updatedAt: _updatedAt, ...evidence } = m;
      return [id, evidence];
    }),
    Object.values(session?.measureConflicts || {}).filter(
      (c) => c && typeof c.measureId === 'string' && !c.measureId.startsWith('target_')
    ),
  ]);
}

export function projectReviewWarnings(session) {
  const p = activeSurveyProject(session);
  if (p.kind === 'room') return [];
  const warnings = [];
  if (['curtain', 'blind'].includes(p.kind)) {
    if (p.ceiling === 'unknown') warnings.push('Conferir existência de forro e cortineiro.');
    if (p.mounting === 'unknown')
      warnings.push('Definir instalação: no vão, fora do vão ou no teto.');
    if (!p.installationVerified)
      warnings.push(
        'Conferir suporte de fixação, interferências e acesso para manutenção nas notas do projeto.'
      );
    if (p.ceiling === 'planned')
      warnings.push(
        'Forro/cortineiro futuro: dimensões de projeto nas notas; conferir novamente após execução.'
      );
  } else if (['wall', 'niche'].includes(p.kind)) {
    const iv = /** @type {{ components?: Array<{ edges?: { top?: string } }> }|null|undefined} */ (
      p.intervention
    );
    const hasTopFitOrNear = (iv?.components || []).some(
      (c) => c?.edges?.top === 'fit' || c?.edges?.top === 'near'
    );
    if (p.ceiling === 'planned') {
      warnings.push(
        'Forro futuro previsto: dimensões finais de altura dependem da execução do forro.'
      );
    } else if (p.ceiling === 'unknown' && hasTopFitOrNear) {
      warnings.push(
        'Condição de forro ainda não conferida: confirmar interface superior antes do detalhamento executivo.'
      );
    }
  }
  const sig = sharedMeasurementSignature(session);
  if (sig !== '[]' && sig !== p.reviewedShared)
    warnings.push('Há medidas compartilhadas do local a conferir neste projeto.');
  return warnings.map((text) => surveyProjectText(text, session.settings?.locale));
}

/** Each position is an independent measured point, with its own three real readings. */
function stationDescriptor(key, measure) {
  const axis = /^width_[123]$/.test(key)
    ? 'height'
    : /^height_[123]$/.test(key)
      ? 'horizontal'
      : null;
  if (!axis) return null;
  const mm =
    typeof measure?.stationMm === 'number' && Number.isFinite(measure.stationMm)
      ? measure.stationMm
      : null;
  return { axis, mm };
}

/**
 * @param {any} session
 * @param {any} [project]
 * @returns {import('./guide.js').GuideStep[]|null}
 */
export function projectSteps(session, project = null) {
  const p = project || activeSurveyProject(session);
  if (!p || p.kind === 'room') return project ? [] : null;
  const adaptive = p.kind === 'wall' || p.kind === 'niche';
  const evaluation = adaptive ? evaluateIntervention(p, session?.measures || null) : null;
  const fields = [];
  const add = (key, title, how) => fields.push([key, title, how]);
  const triple = (key, title, positions) =>
    positions.forEach((pos, i) =>
      add(
        `${key}_${i + 1}`,
        `${title} — ${pos}`,
        `Meça ${title.toLowerCase()} na posição ${pos}. Registre três leituras reais deste mesmo ponto.`
      )
    );
  const treatment = ['curtain', 'blind'].includes(p.kind);
  const widthLabel = !treatment
    ? 'Largura disponível'
    : p.mounting === 'inside'
      ? 'Largura do vão'
      : p.mounting === 'outside' || p.mounting === 'ceiling'
        ? 'Largura externa base do vão (sem recolhimentos)'
        : 'Largura (montagem ainda não definida)';
  const heightLabel = !treatment
    ? 'Altura disponível'
    : p.mounting === 'inside'
      ? 'Altura do vão'
      : p.mounting === 'outside' || p.mounting === 'ceiling'
        ? 'Pé-direito até o teto existente'
        : 'Altura (montagem ainda não definida)';
  triple('width', widthLabel, ['baixo', 'meio', 'alto']);
  triple('height', heightLabel, ['esquerda', 'centro', 'direita']);
  if (['niche', 'sink', 'blind'].includes(p.kind))
    triple('depth', 'Profundidade livre', ['esquerda', 'centro', 'direita']);
  if (['niche', 'wall'].includes(p.kind)) {
    for (let cell = 1; cell <= 9; cell++) {
      const row = Math.ceil(cell / 3);
      const col = ((cell - 1) % 3) + 1;
      add(
        `flatness_${cell}`,
        `Planicidade — linha ${row}, coluna ${col}`,
        'Distância até o plano de referência neste ponto da grade 3×3. O ponto não medido fica de fora. O resíduo da grade sai de um plano calculado à parte; esta etapa não pede coeficientes e não substitui o pico a pico cru.'
      );
    }
    for (const [band, bandName] of [
      ['lower', 'inferior'],
      ['upper', 'superior'],
    ]) {
      for (const [side, sideName] of [
        ['left', 'esquerda'],
        ['center', 'centro'],
        ['right', 'direita'],
      ]) {
        add(
          `back_depth_${band}_${side}`,
          `Profundidade no fundo — ${bandName} ${sideName}`,
          'Onde o corpo encosta no fundo. Três leituras deste mesmo ponto. Não copie uma estação que não foi medida.'
        );
      }
    }
  }
  if (['niche', 'wall', 'blind'].includes(p.kind)) {
    add(
      'diagonal_a',
      'Diagonal inferior esquerda → superior direita',
      'Meça entre os limites do trecho. Compare as duas diagonais para conferir o esquadro.'
    );
    add(
      'diagonal_b',
      'Diagonal inferior direita → superior esquerda',
      'Use os mesmos quatro limites da outra diagonal.'
    );
    add(
      'plumb',
      'Desvio de prumo',
      'Meça o maior afastamento em relação à vertical e anote direção e posição.'
    );
  }
  if (['niche', 'wall', 'curtain'].includes(p.kind)) {
    add(
      'baseboard_height',
      'Altura do rodapé',
      'Do piso acabado ao topo do rodapé. Se não houver, marque N/A.'
    );
    add(
      'baseboard_depth',
      'Projeção do rodapé',
      'Da face da parede até a borda do rodapé neste trecho.'
    );
  }
  if (adaptive) {
    add(
      'clearance_front',
      'Espaço à frente',
      'Da referência na parede até a parte do obstáculo que limita o móvel e a circulação. Registre a direção.'
    );
    add(
      'support_level',
      'Nível dos apoios',
      'Com a mesma referência horizontal, a altura do piso em cada apoio previsto, inclusive os dianteiros e traseiros.'
    );
    add(
      'surface_regularity',
      'Regularidade da área',
      'Maior folga observada com régua rígida nas regiões de apoio, fixação e acabamento. A grade 3×3 é opcional e não substitui esta leitura.'
    );
    if (evaluation?.decisions?.electrical_position) {
      const elecCount = effectiveElectricalCount(p);
      for (let i = 1; i <= elecCount; i++) {
        const keys = electricalFieldKeys(i);
        const pointLabel = `Ponto elétrico ${i}`;
        add(
          keys.position,
          `${pointLabel} — posição horizontal (X)`,
          'Do limite esquerdo do trecho até o centro deste ponto. Registre três leituras reais deste mesmo ponto.'
        );
        add(
          keys.height,
          `${pointLabel} — altura do piso ao centro (Y)`,
          'Do chão (piso acabado, NPA) até o centro deste ponto. Não meça a partir do topo do rodapé.'
        );
        add(
          keys.function,
          `${pointLabel} — função`,
          'Função conhecida (ex.: tomada elétrica, antena/TV, rede/dados, passa-cabos, interruptor) ou não identificada. Não é uma cota em milímetros.'
        );
        add(
          keys.plate,
          `${pointLabel} — largura do espelho`,
          'Largura medida do espelho existente (bônus — só quando o recorte depender do espelho). Zero registrado não significa ausência.'
        );
        add(
          keys.plateHeight,
          `${pointLabel} — altura do espelho`,
          'Altura medida do espelho existente (bônus — só quando o recorte depender do espelho).'
        );
      }
    }
  }
  if (p.kind === 'sink') {
    triple('stone_underside', 'Altura até a face inferior da pedra', [
      'esquerda',
      'centro',
      'direita',
    ]);
    for (const [key, name] of [
      ['bowl', 'Cuba'],
      ['trap', 'Sifão'],
      ['pipe', 'Tubulações'],
      ['support', 'Apoio da pedra'],
    ]) {
      add(
        `${key}_x`,
        `${name} — posição horizontal`,
        'Do limite esquerdo do projeto à borda esquerda do elemento.'
      );
      add(`${key}_y`, `${name} — altura da borda inferior`, 'Do piso acabado à borda inferior.');
      add(
        `${key}_width`,
        `${name} — largura ocupada`,
        'Meça o espaço total ocupado; fotografe a referência.'
      );
      add(
        `${key}_depth`,
        `${name} — projeção em profundidade`,
        'Da parede de fundo até a parte mais avançada. Reserve acesso para manutenção nas notas.'
      );
    }
    for (let point = 1; point <= 3; point++) {
      add(
        `pipe_pt_${point}_x`,
        `Tubulação — ponto ${point} — posição horizontal`,
        'Um ponto por mudança de direção, na ordem do percurso. Do limite esquerdo até o eixo do tubo.'
      );
      add(
        `pipe_pt_${point}_y`,
        `Tubulação — ponto ${point} — altura`,
        'Do piso acabado até o eixo do tubo neste ponto da trajetória.'
      );
      add(
        `pipe_pt_${point}_width`,
        `Tubulação — ponto ${point} — largura ocupada`,
        'Espaço ocupado neste ponto. A referência conservadora continua o máximo da trajetória.'
      );
      add(
        `pipe_pt_${point}_depth`,
        `Tubulação — ponto ${point} — projeção`,
        'Da parede de fundo até a parte mais avançada do tubo neste ponto.'
      );
    }
  }
  if (['curtain', 'blind'].includes(p.kind)) {
    add(
      'rail_height',
      'Altura de fixação existente',
      'Do piso acabado à fixação existente. Se a instalação for futura, marque não medido e escreva a previsão nas notas.'
    );
    add(
      'clearance',
      'Afastamento livre para tecido / mecanismo',
      'Considere puxadores, peitoril, painel de TV, ar-condicionado e móveis.'
    );
    add(
      'retraction_left',
      'Espaço de recolhimento à esquerda',
      'Acréscimo lateral livre à esquerda (somado à largura base fora do vão e no teto; não pré-somar na largura).'
    );
    add(
      'retraction_right',
      'Espaço de recolhimento à direita',
      'Acréscimo lateral livre à direita (somado à largura base fora do vão/teto). Confira volume recolhido e lado do comando/motor nas notas.'
    );
    if (['lining', 'recess'].includes(p.ceiling))
      triple('lining_height', 'Altura piso → face inferior do forro', [
        'esquerda',
        'centro',
        'direita',
      ]);
    if (p.ceiling === 'recess') {
      triple('recess_length', 'Comprimento livre do cortineiro', ['frente', 'meio', 'fundo']);
      triple('recess_width', 'Largura livre do cortineiro', ['esquerda', 'centro', 'direita']);
      triple('recess_depth', 'Profundidade vertical do cortineiro', [
        'esquerda',
        'centro',
        'direita',
      ]);
    }
  }
  for (const [family, n, label] of /** @type {const} */ ([
    ['opening', p.openingCount, 'Porta/janela'],
    ['obstacle', p.obstacleCount, 'Obstáculo'],
  ])) {
    for (let i = 1; i <= n; i++) {
      const title = `${label} ${i}`;
      add(
        `${family}_${i}_x`,
        `${title} — distância à esquerda (X)`,
        'Do limite esquerdo do trecho até a borda esquerda do elemento.'
      );
      add(
        `${family}_${i}_y`,
        `${title} — altura do piso à base (Y)`,
        'Do chão (piso acabado, NPA) até a borda inferior do elemento. Use 0 quando encostar no piso.'
      );
      add(
        `${family}_${i}_width`,
        `${title} — largura`,
        'Largura horizontal total ocupada pelo elemento. Identifique nas notas e na foto.'
      );
      add(
        `${family}_${i}_height`,
        `${title} — altura da peça`,
        'Altura vertical ocupada pelo próprio elemento (da sua base ao seu topo).'
      );
      add(
        `${family}_${i}_projection`,
        `${title} — projeção / avanço (Z)`,
        family === 'opening'
          ? 'Maior avanço para dentro do ambiente, incluindo porta/folha aberta (recomendável).'
          : 'Avanço da peça da parede para dentro do ambiente (Z). Obrigatório para desvio ou recorte.'
      );
    }
  }
  return fields.map(([key, title, how]) => {
    const row = evaluation?.decisions?.[key];
    const fallbackTier = projectFieldTier(key, p);
    const resolvedRequirement = row?.resolvedRequirement || fallbackTier;
    const required = row ? row.required === true : fallbackTier === 'required';
    const measure = session?.measures?.[projectMeasureId(p, key)];
    return {
      id: projectMeasureId(p, key),
      guidanceKey: `focused/${p.kind}/${key}`,
      guidanceVariant: p.mounting,
      kind: 'measure',
      section: p.name,
      title,
      how,
      why: row?.reason
        ? `Projeto: ${p.name}. ${row.reason}`
        : `Projeto: ${p.name}. Origem: piso acabado e limite esquerdo do trecho, visto de frente.`,
      toolTip:
        'Use trena ou laser no mesmo referencial. Fotografia é evidência; não substitui leituras de campo. Coordenadas da imagem não viram milímetros.',
      unit: /** @type {'mm'|''} */ (/^electrical_(?:\d+_)?function$/.test(key) ? '' : 'mm'),
      station: stationDescriptor(key, measure),
      required,
      countsInProgress: row ? row.countsInProgress !== false : required,
      dispensed: row?.dispensed === true,
      reason: row?.reason || '',
      ruleId: row?.ruleId || null,
      catalogRequirement: row?.catalogRequirement || fallbackTier,
      resolvedRequirement,
      collectionTier: resolvedRequirement,
      stale: row?.stale === true,
      blocksNa: row ? row.blocksNa === true : required && !/^(support|pipe)_/.test(key),
      emptyIsAttention: row ? row.emptyIsAttention === true : false,
      progressGroup: row?.progressGroup || null,
      defaultFace: 'int',
      image: null,
    };
  });
}

/** Catálogo de auditoria/export: todos os alvos do local, inclusive arquivados. */
export function allFocusedProjectSteps(session) {
  const state = normalizeProjectState(session);
  return state.surveyProjects
    .filter((row) => row.kind !== 'room')
    .flatMap((row) => projectSteps(session, row) || []);
}

function activeFiniteProjectMm(measures, project, field) {
  const m = measures?.[projectMeasureId(project, field)];
  if (!m || m.notApplicable || m.status !== 'ok' || m.needsRecollect) return null;
  return typeof m.asBuiltMm === 'number' && Number.isFinite(m.asBuiltMm) ? m.asBuiltMm : null;
}

/**
 * Elementos posicionados em X/Y do projeto focado ativo (apenas milímetros reais confirmados).
 * @param {any} session
 */
export function listFocusedProjectFrontElements(session) {
  const p = activeSurveyProject(session);
  if (!p || p.kind === 'room') return null;
  const measures = session?.measures || {};
  const bbHeightEntry = measures?.[projectMeasureId(p, 'baseboard_height')];
  const baseboardHeightMm =
    bbHeightEntry &&
    !bbHeightEntry.notApplicable &&
    bbHeightEntry.status === 'ok' &&
    !bbHeightEntry.needsRecollect
      ? typeof bbHeightEntry.maxMm === 'number' && Number.isFinite(bbHeightEntry.maxMm)
        ? bbHeightEntry.maxMm
        : activeFiniteProjectMm(measures, p, 'baseboard_height')
      : null;
  const bbDepthEntry = measures?.[projectMeasureId(p, 'baseboard_depth')];
  const baseboardProjectionMm =
    bbDepthEntry &&
    !bbDepthEntry.notApplicable &&
    bbDepthEntry.status === 'ok' &&
    !bbDepthEntry.needsRecollect
      ? typeof bbDepthEntry.maxMm === 'number' && Number.isFinite(bbDepthEntry.maxMm)
        ? bbDepthEntry.maxMm
        : activeFiniteProjectMm(measures, p, 'baseboard_depth')
      : null;

  const widthStations = [
    {
      key: 'baixo',
      stepId: projectMeasureId(p, 'width_1'),
      mm: activeFiniteProjectMm(measures, p, 'width_1'),
      minMm: measures?.[projectMeasureId(p, 'width_1')]?.minMm ?? null,
    },
    {
      key: 'meio',
      stepId: projectMeasureId(p, 'width_2'),
      mm: activeFiniteProjectMm(measures, p, 'width_2'),
      minMm: measures?.[projectMeasureId(p, 'width_2')]?.minMm ?? null,
    },
    {
      key: 'alto',
      stepId: projectMeasureId(p, 'width_3'),
      mm: activeFiniteProjectMm(measures, p, 'width_3'),
      minMm: measures?.[projectMeasureId(p, 'width_3')]?.minMm ?? null,
    },
  ].filter((s) => s.mm != null);

  const heightStations = [
    {
      key: 'esq.',
      stepId: projectMeasureId(p, 'height_1'),
      mm: activeFiniteProjectMm(measures, p, 'height_1'),
      minMm: measures?.[projectMeasureId(p, 'height_1')]?.minMm ?? null,
    },
    {
      key: 'centro',
      stepId: projectMeasureId(p, 'height_2'),
      mm: activeFiniteProjectMm(measures, p, 'height_2'),
      minMm: measures?.[projectMeasureId(p, 'height_2')]?.minMm ?? null,
    },
    {
      key: 'dir.',
      stepId: projectMeasureId(p, 'height_3'),
      mm: activeFiniteProjectMm(measures, p, 'height_3'),
      minMm: measures?.[projectMeasureId(p, 'height_3')]?.minMm ?? null,
    },
  ].filter((s) => s.mm != null);

  const d1Mm = activeFiniteProjectMm(measures, p, 'diagonal_a');
  const d2Mm = activeFiniteProjectMm(measures, p, 'diagonal_b');
  const plumbId = projectMeasureId(p, 'plumb');
  const plumbEntry = measures?.[plumbId];
  const plumbMaxMm =
    plumbEntry && plumbEntry.status === 'ok' && !plumbEntry.needsRecollect
      ? typeof plumbEntry.maxMm === 'number' && Number.isFinite(plumbEntry.maxMm)
        ? Math.max(Math.abs(plumbEntry.minMm ?? 0), Math.abs(plumbEntry.maxMm))
        : activeFiniteProjectMm(measures, p, 'plumb')
      : null;
  const plumbDirection = plumbEntry?.plumbDirection || 'unknown';
  const plumbEffectiveHeightMm =
    plumbMaxMm != null
      ? resolveEffectivePlumbSpanMm(plumbEntry, { measureId: plumbId, session })
      : null;
  const datumRegistered = Boolean(
    session?.datum?.originNote?.trim() ||
    session?.datum?.originPhotoId ||
    session?.datum?.levelMarkMm != null ||
    /** @type {any} */ (p).datum?.originDescription?.trim()
  );
  const fidelityMode = d1Mm != null && d2Mm != null && datumRegistered ? 'scale' : 'schematic';

  const electricalPoints = [];
  const elecCount = effectiveElectricalCount(p);
  for (let i = 1; i <= elecCount; i++) {
    const keys = electricalFieldKeys(i);
    const xMm = activeFiniteProjectMm(measures, p, keys.position);
    const posEntry = measures?.[projectMeasureId(p, keys.position)];
    const yMm = recordedElectricalHeightMm(
      i,
      posEntry,
      measures?.[projectMeasureId(p, keys.height)]
    );
    if (xMm == null || yMm == null) continue;
    const widthMm = activeFiniteProjectMm(measures, p, keys.plate);
    const heightMm = activeFiniteProjectMm(measures, p, keys.plateHeight);
    const fnEntry = measures?.[projectMeasureId(p, keys.function)];
    const functionLabel =
      fnEntry?.status === 'ok' &&
      typeof fnEntry.pointFunction === 'string' &&
      fnEntry.pointFunction !== 'unidentified'
        ? fnEntry.pointFunction
        : null;
    electricalPoints.push({
      index: i,
      label: `E${i}`,
      stepId: projectMeasureId(p, keys.position),
      xMm,
      yMm,
      widthMm,
      heightMm,
      functionLabel,
    });
  }
  const openings = [];
  for (let i = 1; i <= p.openingCount; i++) {
    const xMm = activeFiniteProjectMm(measures, p, `opening_${i}_x`);
    const yMm = activeFiniteProjectMm(measures, p, `opening_${i}_y`);
    const widthMm = activeFiniteProjectMm(measures, p, `opening_${i}_width`);
    const heightMm = activeFiniteProjectMm(measures, p, `opening_${i}_height`);
    if (xMm == null || yMm == null || widthMm == null || heightMm == null) continue;
    if (!(widthMm > 0 && heightMm > 0)) continue;
    openings.push({ index: i, label: `V${i}`, xMm, yMm, widthMm, heightMm });
  }
  const obstacles = [];
  for (let i = 1; i <= p.obstacleCount; i++) {
    const xMm = activeFiniteProjectMm(measures, p, `obstacle_${i}_x`);
    const yMm = activeFiniteProjectMm(measures, p, `obstacle_${i}_y`);
    const widthMm = activeFiniteProjectMm(measures, p, `obstacle_${i}_width`);
    const heightMm = activeFiniteProjectMm(measures, p, `obstacle_${i}_height`);
    const projectionMm = activeFiniteProjectMm(measures, p, `obstacle_${i}_projection`);
    if (xMm == null || yMm == null || widthMm == null || heightMm == null) continue;
    if (!(widthMm > 0 && heightMm > 0)) continue;
    obstacles.push({
      index: i,
      label: `Ob${i}`,
      xMm,
      yMm,
      widthMm,
      heightMm,
      projectionMm,
    });
  }
  return {
    baseboardHeightMm,
    baseboardProjectionMm,
    widthStations,
    heightStations,
    diagonals: d1Mm != null || d2Mm != null ? { d1Mm, d2Mm } : null,
    plumb:
      plumbMaxMm != null
        ? {
            maxMm: plumbMaxMm,
            direction: plumbDirection,
            effectiveHeightMm: plumbEffectiveHeightMm,
          }
        : null,
    datumRegistered,
    fidelityMode,
    electricalPoints,
    openings,
    obstacles,
  };
}

export function projectReportContext(session) {
  const p = activeSurveyProject(session);
  const effectiveStatus = p.status;
  return {
    locationKind: normalizeProjectState(session).locationKind,
    projectId: p.id,
    projectName: p.name,
    status: effectiveStatus,
    startedAt: p.startedAt,
    completedAt: p.completedAt,
    objective: surveyProjectText(PROJECT_KINDS[p.kind], session.settings?.locale),
    ceiling: surveyProjectText(CEILING_KINDS[p.ceiling], session.settings?.locale),
    mounting: p.mounting,
    notes: p.notes,
    warnings: projectReviewWarnings(session),
  };
}
