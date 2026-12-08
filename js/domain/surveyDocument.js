// @ts-check
/**
 * Documento de levantamento (tipo, estado da obra, datum, versão, completude
 * de ofício, interferências). Folha: não importa session.js.
 */

import { sinkAssemblySummary } from './sinkAssembly.js';
import { hasWidePhoto } from './sessionPhotos.js';
import {
  activeSurveyProject,
  isFocusedProject,
  projectSteps,
  projectReviewWarnings,
} from './surveyProjects.js';
import {
  stageReadiness,
  withStaleChecks,
  DATUM_CHECK_IDS,
  collectionItemReady,
} from './interventionChecklist.js';
import { canApproveTechnicalReview, evaluateSession } from './validationEngine.js';
import { routeIsCounterClockwise } from './wallFrame.js';
import { listOpeningWallRuns, walkProSequence } from './proSequence.js';
import { publishableMeasure } from './measureAvailability.js';
import {
  SURVEY_TYPES,
  WORK_FLOOR_STATES,
  FINISHED_FLOOR_STATUSES,
  PENDING_FINISH_IDS,
  COMPLETENESS_STATUSES,
  READING_POSITIONS,
  PLUMB_DIRECTIONS,
  DOOR_SWINGS,
  PLANE_KINDS,
  MAX_DOCUMENT_REVISIONS,
  capDocumentRevisions,
  normalizeSurveyType,
  normalizeWorkFloor,
  normalizeFinishedFloorStatus,
  normalizeWorkCondition,
  normalizeDatum,
  normalizeFinishedFloorThicknessMm,
  normalizeSurveyRevision,
  normalizeCompletenessStatus,
  normalizeReadingPosition,
  normalizePlumbDirection,
  normalizeDoorSwing,
  normalizePlaneKind,
  normalizeHostWallId,
  emptySurveyDocument,
  applySurveyDocument,
  usesNamedHeightStations,
  minPositionFromReadings,
  wallNumberFromHostId,
  invalidateStoredProjectDocState,
  syncActiveProjectDocState,
  invalidateFrozenDocument,
  invalidateAllFrozenProjects,
  ownerProjectIdForMeasureId,
  computeFabricationContentSignature,
} from './documentState.js';

export {
  SURVEY_TYPES,
  WORK_FLOOR_STATES,
  FINISHED_FLOOR_STATUSES,
  PENDING_FINISH_IDS,
  COMPLETENESS_STATUSES,
  READING_POSITIONS,
  PLUMB_DIRECTIONS,
  DOOR_SWINGS,
  PLANE_KINDS,
  MAX_DOCUMENT_REVISIONS,
  capDocumentRevisions,
  normalizeSurveyType,
  normalizeWorkFloor,
  normalizeFinishedFloorStatus,
  normalizeWorkCondition,
  normalizeDatum,
  normalizeFinishedFloorThicknessMm,
  normalizeSurveyRevision,
  normalizeCompletenessStatus,
  normalizeReadingPosition,
  normalizePlumbDirection,
  normalizeDoorSwing,
  normalizePlaneKind,
  normalizeHostWallId,
  emptySurveyDocument,
  applySurveyDocument,
  usesNamedHeightStations,
  minPositionFromReadings,
  wallNumberFromHostId,
  invalidateStoredProjectDocState,
  invalidateFrozenDocument,
  invalidateAllFrozenProjects,
  computeFabricationContentSignature,
};

/** @typedef {import('./documentState.js').SurveyType} SurveyType */
/** @typedef {import('./documentState.js').WorkFloorState} WorkFloorState */
/** @typedef {import('./documentState.js').FinishedFloorStatus} FinishedFloorStatus */
/** @typedef {import('./documentState.js').CompletenessStatus} CompletenessStatus */
/** @typedef {import('./documentState.js').ReadingPosition} ReadingPosition */
/** @typedef {import('./documentState.js').PlumbDirection} PlumbDirection */
/** @typedef {import('./documentState.js').DoorSwing} DoorSwing */
/** @typedef {import('./documentState.js').PlaneKind} PlaneKind */
/** @typedef {import('./documentState.js').WorkCondition} WorkCondition */
/** @typedef {import('./documentState.js').SurveyDatum} SurveyDatum */
/**
 * @typedef {{
 *   id: string;
 *   title: string;
 *   ok: boolean;
 *   stepId: string|null;
 *   intakeField?: string|null;
 *   required?: boolean;
 *   emptyIsAttention?: boolean;
 *   resolvedRequirement?: string|null;
 *   collectionTier?: string|null;
 *   dispensed?: boolean;
 *   stale?: boolean;
 *   blocksNa?: boolean;
 * }} TradeCompletenessItem
 * @typedef {{
 *   items: TradeCompletenessItem[];
 *   complete: boolean;
 *   planningReady: boolean;
 *   status: CompletenessStatus;
 *   summaryLine: string;
 *   interventionReadiness?: ReturnType<typeof stageReadiness>;
 * }} TradeCompleteness
 * @typedef {{
 *   type: string;
 *   id: string;
 *   title: string;
 *   hostWallId: string|null;
 *   asBuiltMm: number|null;
 *   safeMm: number|null;
 *   notes: string;
 *   photoCount: number;
 * }} InterferenceRow
 */

/**
 * Área no piso de um giro de 90°: π r² / 4, com r = largura adotada.
 * De correr, indeterminado ou largura ausente não inventam raio nem percurso.
 * @param {unknown} swing
 * @param {number|null|undefined} widthMm
 * @returns {number|null}
 */
export function leafSweepAreaMm2(swing, widthMm) {
  const sense = normalizeDoorSwing(swing);
  if (sense !== 'in' && sense !== 'out') return null;
  if (typeof widthMm !== 'number' || !Number.isFinite(widthMm) || !(widthMm > 0)) return null;
  return (Math.PI * widthMm * widthMm) / 4;
}

/**
 * @param {{ swing?: unknown, adoptedValueMm?: unknown, asBuiltMm?: unknown }|null|undefined} entry
 * @returns {{ swing: DoorSwing|null, widthMm: number|null, areaMm2: number|null }}
 */
export function doorLeafSweep(entry) {
  const swing = normalizeDoorSwing(entry?.swing);
  const adopted = entry?.adoptedValueMm;
  const asBuilt = entry?.asBuiltMm;
  const widthMm =
    typeof adopted === 'number' && Number.isFinite(adopted)
      ? adopted
      : typeof asBuilt === 'number' && Number.isFinite(asBuilt)
        ? asBuilt
        : null;
  return { swing, widthMm, areaMm2: leafSweepAreaMm2(swing, widthMm) };
}

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {{ id: string, swing: DoorSwing|null, widthMm: number|null, areaMm2: number|null }[]}
 */
export function listDoorLeafSweeps(session) {
  /** @type {ReturnType<typeof listDoorLeafSweeps>} */
  const out = [];
  for (const id of Object.keys(session?.measures || {})) {
    if (!/^(?:pro_)?door_\d+_width$/.test(id)) continue;
    const entry = publishableMeasure(session, id);
    if (!entry) continue;
    out.push({ id, ...doorLeafSweep(entry) });
  }
  return out;
}

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {string[]}
 */
export function formatDoorLeafSweepLines(session) {
  /** @type {string[]} */
  const lines = [];
  for (const row of listDoorLeafSweeps(session)) {
    if (row.areaMm2 == null) continue;
    lines.push(`Área varrida pela folha (${row.id}): ${row.areaMm2} mm² em giro de 90°.`);
  }
  return lines;
}

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {{ id: string, label: string }[]}
 */
export function listWallHostOptions(session) {
  /** @type {{ id: string, label: string }[]} */
  const out = [];
  const proWalls = (Array.isArray(session?.proSequence) ? session.proSequence : []).filter(
    (item) => item && item.kind === 'wall'
  );
  if (!isFocusedProject(session) && proWalls.length) {
    for (const item of proWalls) {
      out.push({ id: item.id, label: `Parede ${item.order}` });
    }
    return out;
  }
  const qty = Number(session?.surveyScope?.quantities?.wall) || 4;
  const n = Math.max(1, Math.min(6, Math.floor(qty)));
  for (let i = 1; i <= n; i++) out.push({ id: `wall_${i}`, label: `Parede ${i}` });
  return out;
}

/**
 * @param {import('./session.js').Session} session
 * @param {Partial<{ surveyType: unknown, workCondition: unknown, datum: unknown, finishedFloorThicknessMm: unknown, finishedFloorStatus: unknown }>} patch
 * @returns {import('./session.js').Session}
 */
export function patchSurveyDocument(session, patch) {
  const current = applySurveyDocument(session);
  const next = { ...current };
  if (Object.prototype.hasOwnProperty.call(patch, 'surveyType')) {
    next.surveyType = normalizeSurveyType(patch.surveyType);
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'workCondition')) {
    next.workCondition = normalizeWorkCondition({
      ...current.workCondition,
      ...(patch.workCondition && typeof patch.workCondition === 'object'
        ? patch.workCondition
        : {}),
    });
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'datum')) {
    next.datum = normalizeDatum({
      ...current.datum,
      ...(patch.datum && typeof patch.datum === 'object' ? patch.datum : {}),
    });
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'finishedFloorThicknessMm')) {
    next.finishedFloorThicknessMm = normalizeFinishedFloorThicknessMm(
      patch.finishedFloorThicknessMm
    );
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'finishedFloorStatus')) {
    next.finishedFloorStatus = normalizeFinishedFloorStatus(patch.finishedFloorStatus);
  }
  /** @type {import('./session.js').Session} */
  let nextSession = { ...session, ...next };
  if (JSON.stringify(current) !== JSON.stringify(next)) {
    nextSession = invalidateAllFrozenProjects(nextSession, 'survey_document');
  }
  if (Object.prototype.hasOwnProperty.call(patch, 'datum')) {
    const before = JSON.stringify(current.datum || {});
    const after = JSON.stringify(next.datum || {});
    if (before !== after) nextSession = withStaleChecks(nextSession, DATUM_CHECK_IDS);
  }
  return nextSession;
}

/**
 * Emite o relatório da revisão atual (caminho da UI: Revisão → nova versão).
 * Congela um snapshot do documento emitido; a sessão passa a vN+1 ainda marcada
 * como congelada até uma alteração de datum/leitura invalidar.
 * @param {import('./session.js').Session} session
 * @param {{ snapshot?: object }} [opts]
 */
export function incrementSurveyRevision(session, opts = {}) {
  const current = applySurveyDocument(session);
  const issuedRev = current.surveyRevision;
  const id = `frozen_${session.id || 'sess'}_${issuedRev}`;
  const evaluation = evaluateSession(session);
  const snapshot =
    opts.snapshot && typeof opts.snapshot === 'object'
      ? {
          revisionId: id,
          surveyRevision: issuedRev,
          evaluation: {
            revisionId: id,
            process: evaluation.process,
            pendencies: evaluation.pendencies,
            quantities: evaluation.quantities,
          },
          ...opts.snapshot,
        }
      : {
          revisionId: id,
          surveyRevision: issuedRev,
          evaluation: {
            revisionId: id,
            process: evaluation.process,
            pendencies: evaluation.pendencies,
            quantities: evaluation.quantities,
          },
        };
  const hasActiveFabApprovalOnIssuedRev = Boolean(
    session?.documentStatus === 'frozen' &&
    session?.fabricationApproval &&
    session.fabricationApproval.surveyRevision === issuedRev
  );
  return syncActiveProjectDocState({
    ...session,
    surveyRevision: hasActiveFabApprovalOnIssuedRev ? issuedRev : issuedRev + 1,
    surveyedAt: new Date().toISOString(),
    frozenRevisionId: id,
    frozenIssuedAt: session?.frozenIssuedAt || new Date().toISOString(),
    frozenSnapshot: snapshot,
    documentStatus: 'frozen',
    evaluationRevisionId: id,
  });
}

/**
 * Reabre um documento congelado/aprovado para um novo ciclo editável (`vN+1`, `documentStatus: 'draft'`),
 * preservando integralmente o histórico e a rastreabilidade da revisão congelada anterior.
 * @param {import('./session.js').Session} session
 * @param {{ snapshot?: object, reason?: string }} [opts]
 * @returns {import('./session.js').Session}
 */
export function reopenSurveyRevision(session, opts = {}) {
  const current = applySurveyDocument(session);
  const snapRev =
    typeof session?.frozenSnapshot?.surveyRevision === 'number' &&
    Number.isFinite(session.frozenSnapshot.surveyRevision)
      ? Math.max(1, Math.floor(session.frozenSnapshot.surveyRevision))
      : null;
  const issuedRev =
    snapRev != null && snapRev < current.surveyRevision ? snapRev : current.surveyRevision;
  const nextRev = Math.max(current.surveyRevision, issuedRev + 1);
  const prevId = session?.frozenRevisionId || `frozen_${session?.id || 'sess'}_${issuedRev}`;
  const evaluation = evaluateSession(session);
  const now = new Date().toISOString();
  const baseSnapshot =
    session?.frozenSnapshot && typeof session.frozenSnapshot === 'object'
      ? session.frozenSnapshot
      : {};
  const extraSnapshot = opts.snapshot && typeof opts.snapshot === 'object' ? opts.snapshot : {};
  const snapshot = {
    revisionId: prevId,
    surveyRevision: issuedRev,
    evaluation: {
      revisionId: prevId,
      process: evaluation.process,
      pendencies: evaluation.pendencies,
      quantities: evaluation.quantities,
    },
    fabricationApproval: session?.fabricationApproval || null,
    ...baseSnapshot,
    ...extraSnapshot,
  };
  const reason = String(opts.reason || 'reopen_revision').trim() || 'reopen_revision';
  const prev = {
    id: prevId,
    surveyRevision: issuedRev,
    issuedAt: session?.frozenIssuedAt || session?.fabricationApproval?.approvedAt || now,
    reopenedAt: now,
    reason,
    fabricationApproval: session?.fabricationApproval || null,
    snapshot,
  };
  return syncActiveProjectDocState({
    ...session,
    surveyRevision: nextRev,
    surveyedAt: now,
    documentStatus: 'draft',
    collectionStatus: 'in_progress',
    previousFrozenRevision: prev,
    documentRevisions: capDocumentRevisions([
      ...(Array.isArray(session?.documentRevisions) ? session.documentRevisions : []),
      prev,
    ]),
    frozenRevisionId: null,
    frozenSnapshot: null,
    frozenIssuedAt: null,
    technicalReviewStatus: 'not_done',
    fabricationApproval: null,
    evaluationRevisionId: null,
    lastInvalidation: { reason, at: now },
  });
}

const INTERFERENCE_WIDTH_RE =
  /^(?:pro_)?(pillar|beam|shaft|ac_unit|panel|electrical_panel)_(\d+)_(width|drop|height_npa|projection|depth)$/;

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {InterferenceRow[]}
 */
export function listInterferences(session) {
  const measures =
    session?.measures && typeof session.measures === 'object' ? session.measures : {};
  const activeProj = session ? activeSurveyProject(session) : null;
  const focused = Boolean(activeProj && activeProj.kind !== 'room');
  /** @type {Map<string, InterferenceRow>} */
  const byKey = new Map();
  for (const [id, entry] of Object.entries(measures)) {
    if (!entry || typeof entry !== 'object') continue;
    if (entry.notApplicable || entry.status === 'absent' || entry.status === 'later') continue;
    if (focused && activeProj) {
      const tm = id.match(/^target_([A-Za-z0-9_-]+)(?:::|_)obstacle_(\d+)_([a-z_]+)$/);
      if (!tm || tm[1] !== activeProj.id) continue;
      const n = tm[2];
      const dim = tm[3];
      const key = `obstacle_${n}`;
      const prev = byKey.get(key) || {
        type: 'obstacle',
        id: key,
        title: `Obstáculo ${n}`,
        hostWallId: activeProj.name || null,
        asBuiltMm: null,
        safeMm: null,
        notes: '',
        photoCount: 0,
      };
      if (
        (dim === 'width' || dim === 'projection' || dim === 'depth') &&
        Number.isFinite(entry.asBuiltMm)
      ) {
        if (prev.asBuiltMm == null || dim === 'width') {
          prev.asBuiltMm = entry.asBuiltMm;
          const obsVals = /** @type {number[]} */ (
            [entry.maxMm, entry.reading1, entry.reading2, entry.reading3, entry.asBuiltMm].filter(
              (v) => typeof v === 'number' && Number.isFinite(v)
            )
          );
          prev.safeMm = obsVals.length ? Math.max(...obsVals) : (entry.safeMm ?? prev.safeMm);
        }
      }
      if (entry.notes && String(entry.notes).trim()) {
        prev.notes = prev.notes ? `${prev.notes} ${entry.notes}` : entry.notes;
      }
      prev.photoCount += Array.isArray(entry.attachments) ? entry.attachments.length : 0;
      byKey.set(key, prev);
      continue;
    }
    const m = id.match(/^(?:(pro)_)?(pillar|beam|shaft|ac_unit|panel|electrical_panel)_(\d+)_/);
    if (!m) continue;
    const isPro = m[1] === 'pro';
    const rawType = m[2] === 'electrical_panel' ? 'panel' : m[2];
    const n = m[3];
    const key = `${isPro ? 'pro_' : ''}${rawType}_${n}`;
    const prev = byKey.get(key) || {
      type: rawType,
      id: key,
      title: titleForInterference(rawType, n),
      hostWallId: null,
      asBuiltMm: null,
      safeMm: null,
      notes: '',
      photoCount: 0,
    };
    if (entry.hostWallId && !prev.hostWallId) prev.hostWallId = String(entry.hostWallId);
    if (INTERFERENCE_WIDTH_RE.test(id) && Number.isFinite(entry.asBuiltMm)) {
      prev.asBuiltMm = entry.asBuiltMm;
      const obsVals = [
        entry.maxMm,
        entry.reading1,
        entry.reading2,
        entry.reading3,
        entry.asBuiltMm,
      ].filter(
        /** @param {number|null|undefined} v @returns {v is number} */
        (v) => typeof v === 'number' && Number.isFinite(v)
      );
      prev.safeMm = obsVals.length ? Math.max(...obsVals) : (entry.safeMm ?? prev.safeMm);
    }
    if (entry.notes && String(entry.notes).trim()) {
      prev.notes = prev.notes ? `${prev.notes} ${entry.notes}` : entry.notes;
    }
    prev.photoCount += Array.isArray(entry.attachments) ? entry.attachments.length : 0;
    byKey.set(key, prev);
  }
  if (!focused && Array.isArray(session?.proSequence)) {
    for (const it of session.proSequence) {
      if (!it || it.kind !== 'opening' || !it.hostWallId) continue;
      const rawType = it.typeId === 'electrical_panel' ? 'panel' : it.typeId;
      if (!['pillar', 'beam', 'shaft', 'ac_unit', 'panel'].includes(rawType)) continue;
      const row = byKey.get(`pro_${rawType}_${it.order}`);
      if (row && !row.hostWallId) {
        const hostWall = session.proSequence.find(
          (w) => w && w.kind === 'wall' && w.id === it.hostWallId
        );
        row.hostWallId = hostWall ? `Parede ${hostWall.order}` : String(it.hostWallId);
      }
    }
  }
  return [...byKey.values()].filter(
    (row) => row.asBuiltMm != null || row.notes || row.hostWallId || row.photoCount
  );
}

/**
 * @param {string} type
 * @param {string} n
 */
function titleForInterference(type, n) {
  const labels = {
    pillar: 'Pilar',
    beam: 'Viga',
    shaft: 'Prumada',
    ac_unit: 'Split/AC',
    panel: 'Quadro elétrico',
  };
  return `${labels[type] || type} ${n}`;
}

/**
 * Alvos para amarrar foto ampla.
 * @param {{ id: string, title?: string, kind?: string }[]} steps
 * @returns {{ id: string, title: string }[]}
 */
export function listBindablePhotoTargets(steps) {
  const list = Array.isArray(steps) ? steps : [];
  return list
    .filter(
      (s) =>
        s && s.id && (s.kind === 'measure' || s.id === 'setup_datum' || s.id === 'setup_photos')
    )
    .map((s) => ({ id: s.id, title: s.title || s.id }));
}

/**
 * Coleta gravada com exceção de spread não conta como verificação/planejamento.
 * @param {import('./session.js').MeasureEntry|null|undefined} m
 */
export function measureReadyForPlanning(m) {
  if (!m) return false;
  if (m.notApplicable || m.status === 'absent') return true;
  if (m.needsRecollect) return false;
  if (m.spreadAccepted || m.repeatRuleStatus === 'fail') return false;
  if (typeof m.pointFunction === 'string' && m.pointFunction.trim() && m.status === 'ok')
    return true;
  return m.status === 'ok' && m.asBuiltMm != null;
}

/**
 * Mesmo bloqueio de canApproveTechnicalReview, como item da conferência de ofício.
 * @param {import('./session.js').Session} session
 * @returns {TradeCompletenessItem}
 */
export function technicalReviewCompletenessItem(session) {
  const gate = canApproveTechnicalReview(session);
  return {
    id: 'technical_review',
    title: gate.ok
      ? 'Verificações sem pendência crítica'
      : 'Pendências críticas de verificação impedem aprovação e planejamento',
    ok: gate.ok,
    stepId: null,
  };
}

/**
 * Foto ampla amarrada a um ponto: `widePhotos[].stepId` **ou** anexo de etapa
 * (gesto visível em “Fotos desta etapa” / Fotos gerais e croqui).
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {boolean}
 */
export function sessionHasBoundPhoto(session) {
  const photos = Array.isArray(session?.widePhotos) ? session.widePhotos : [];
  if (photos.some((p) => p && typeof p.stepId === 'string' && p.stepId.trim())) return true;
  const measures =
    session?.measures && typeof session.measures === 'object' ? session.measures : {};
  for (const entry of Object.values(measures)) {
    const atts = entry && Array.isArray(entry.attachments) ? entry.attachments : [];
    if (atts.some((a) => a && typeof a === 'object')) return true;
  }
  return false;
}

/**
 * Conferência de ofício — distinta do checklist de etapas do perfil.
 * @param {import('./session.js').Session} session
 * @param {{ id: string, kind?: string }[]} [_measureSteps]
 * @returns {TradeCompleteness}
 */
export function buildTradeCompleteness(session, _measureSteps = []) {
  const activeProjForTrade = session ? activeSurveyProject(session) : null;
  const activeProjIdForTrade = activeProjForTrade?.id || 'whole';
  const focusedTrade = isFocusedProject(session);
  const conflictItems = Object.values(session.measureConflicts || {})
    .filter((c) =>
      focusedTrade
        ? ownerProjectIdForMeasureId(c?.measureId, session) === activeProjIdForTrade
        : !String(c?.measureId || '').startsWith('target_')
    )
    .map((c) => ({
      id: c.id,
      title: 'Conflito de medida: ' + c.measureId,
      ok: false,
      stepId: c.measureId,
    }));
  const doc = applySurveyDocument(session);
  const target = projectSteps(session);
  if (target) {
    const p = activeSurveyProject(session);
    /** @type {TradeCompletenessItem[]} */
    const items = [
      {
        id: 'surveyType',
        title: 'Tipo de medição',
        ok: Boolean(doc.surveyType),
        stepId: null,
        intakeField: 'survey-type',
      },
      {
        id: 'workFloor',
        title: 'Estado do piso',
        ok: Boolean(doc.workCondition.floor),
        stepId: null,
        intakeField: 'work-floor',
      },
      {
        id: 'targetOrigin',
        title: 'Limites e origem do projeto registrados nas notas',
        ok: Boolean(p.notes),
        stepId: null,
        intakeField: 'survey-project-notes',
      },
      {
        id: 'boundPhoto',
        title: 'Foto do local anexada',
        ok: hasWidePhoto(session) || sessionHasBoundPhoto(session),
        stepId: null,
        intakeField: 'btn-photo-camera',
      },
      ...target.map((step) => {
        const m = session.measures?.[step.id];
        const dispensed = step.dispensed === true;
        return {
          id: step.id,
          title: dispensed && step.reason ? `${step.title} — ${step.reason}` : step.title,
          ok: collectionItemReady(step, m, measureReadyForPlanning(m)),
          stepId: step.id,
          required: dispensed ? false : step.required !== false,
          emptyIsAttention: step.emptyIsAttention !== false,
          dispensed,
          resolvedRequirement: step.resolvedRequirement || null,
          collectionTier: step.collectionTier || step.resolvedRequirement || null,
          stale: step.stale === true,
          blocksNa: step.blocksNa === true,
        };
      }),
      ...projectReviewWarnings(session).map((title, i) => ({
        id: `project_review_${i}`,
        title,
        ok: false,
        stepId: null,
        required: false,
      })),
    ];
    items.push(technicalReviewCompletenessItem(session));
    items.push(...conflictItems);
    const openingRunOk = focusedTrade ? true : listOpeningWallRuns(session).every((row) => row.ok);
    if (!openingRunOk)
      items.push({
        id: 'openingWallRun',
        title: 'Vão cabe na parede-anfitriã',
        ok: false,
        stepId: null,
      });
    const fieldComplete = items
      .filter(
        (item) =>
          item.id !== 'technical_review' && item.id !== 'openingWallRun' && item.required !== false
      )
      .every((item) => item.ok);
    const recommendedOpen = items.filter(
      (item) =>
        !item.ok &&
        item.required === false &&
        item.resolvedRequirement !== 'bonus' &&
        item.collectionTier !== 'bonus' &&
        item.resolvedRequirement !== 'optional' &&
        item.collectionTier !== 'optional'
    ).length;
    const planningReady = Boolean(
      fieldComplete && items.find((item) => item.id === 'technical_review')?.ok && openingRunOk
    );
    const requiredOpen = items.filter(
      (item) => !item.ok && item.required !== false && item.id !== 'technical_review'
    ).length;
    const readiness = stageReadiness(p, session.measures);
    let summaryLine = planningReady
      ? `Projeto ${p.name}: conferência de campo completa.`
      : fieldComplete
        ? `Projeto ${p.name}: coleta de campo completa; pendências críticas impedem aprovação/planejamento.`
        : `Projeto ${p.name}: ${requiredOpen} pendência(s) de campo/referência${
            recommendedOpen ? ` · ${recommendedOpen} recomendação(ões)` : ''
          }.`;
    if (readiness.adaptive && !readiness.allowsTechnicalConclusion) {
      summaryLine = readiness.scopeDefined
        ? `${summaryLine} Conclusão técnica com ressalvas. Isto não libera fabricação.`
        : `Escopo parcialmente definido. ${summaryLine} Isto não libera fabricação.`;
    }
    return {
      items,
      complete: fieldComplete,
      planningReady,
      status: /** @type {CompletenessStatus} */ (
        planningReady ? 'planning_ready' : fieldComplete ? 'field_complete' : 'draft'
      ),
      summaryLine,
      interventionReadiness: readiness,
    };
  }
  const measures = session?.measures || {};
  const boundPhoto = hasWidePhoto(session) || sessionHasBoundPhoto(session);
  const hasDatum = Boolean(
    doc.datum.originNote.trim() || doc.datum.levelMarkMm != null || doc.datum.originPhotoId
  );
  const hasDiag =
    Number.isFinite(publishableMeasure(session, 'diagonal_1')?.asBuiltMm) &&
    Number.isFinite(publishableMeasure(session, 'diagonal_2')?.asBuiltMm);
  const closedPro = Boolean(session?.proSequenceClosed);
  const openPro = Boolean(session?.proSequenceOpen) && !closedPro;
  const proWalk = closedPro || openPro ? walkProSequence(session) : null;
  const proSquareOk = closedPro
    ? Boolean(
        routeIsCounterClockwise(session) &&
        proWalk?.ok &&
        proWalk.missingWallCount === 0 &&
        proWalk.selfIntersections.length === 0 &&
        proWalk.wallSegments.length >= 3 &&
        proWalk.closeGapMm != null &&
        proWalk.closeGapMm <= proWalk.toleranceMm
      )
    : Boolean(
        openPro &&
        proWalk?.ok &&
        proWalk.missingWallCount === 0 &&
        proWalk.selfIntersections.length === 0 &&
        proWalk.wallSegments.length >= 2
      );
  const wallHosts = Object.values(measures).some(
    (e) => e && typeof e.hostWallId === 'string' && e.hostWallId
  );
  const hasProWall =
    Array.isArray(session?.proSequence) &&
    session.proSequence.some((it) => it && it.kind === 'wall');
  const surveyor = typeof session?.surveyorName === 'string' && session.surveyorName.trim();

  /** @type {TradeCompletenessItem[]} */
  const items = [
    {
      id: 'surveyType',
      title: 'Tipo de medição (preliminar / conferência / final)',
      ok: Boolean(doc.surveyType),
      stepId: null,
      intakeField: 'survey-type',
    },
    {
      id: 'workFloor',
      title: 'Estado do piso (contrapiso / acabado / misto)',
      ok: Boolean(doc.workCondition.floor),
      stepId: null,
      intakeField: 'work-floor',
    },
    {
      id: 'datum',
      title: 'Origem e datum de nível registrados',
      ok: hasDatum,
      stepId: 'setup_datum',
    },
    {
      id: 'boundPhoto',
      title: 'Foto do ambiente anexada',
      ok: boundPhoto,
      stepId: 'setup_photos',
    },
    {
      id: 'squareProof',
      title: 'Prova de esquadro (diagonais) ou percurso Pro',
      ok: hasDiag || proSquareOk,
      stepId: hasDiag ? 'diagonal_1' : null,
    },
    {
      id: 'hostWall',
      title: 'Vão ou interferência com parede anfitriã',
      ok: wallHosts || hasProWall,
      stepId: null,
    },
    {
      id: 'surveyor',
      title: 'Responsável do levantamento',
      ok: Boolean(surveyor),
      stepId: null,
      intakeField: 'surveyor',
    },
  ];

  const sinkOpenings = (session?.proSequence || [])
    .filter((it) => it.kind === 'opening')
    .filter((it) => it.sinkAssembly);
  if (sinkOpenings.length)
    items.push({
      id: 'sinkAssembly',
      title: 'Conjuntos de pia: medidas, presença e evidências completas',
      ok: sinkOpenings.every((it) => sinkAssemblySummary(session, it).complete),
      stepId: null,
    });
  items.push(technicalReviewCompletenessItem(session));
  items.push(...conflictItems);
  const openingRunOk = listOpeningWallRuns(session).every((row) => row.ok);
  if (!openingRunOk)
    items.push({
      id: 'openingWallRun',
      title: 'Vão cabe na parede-anfitriã',
      ok: false,
      stepId: null,
    });
  const fieldMissing = items.filter(
    (it) => !it.ok && it.id !== 'technical_review' && it.id !== 'openingWallRun'
  );
  const reviewOk = items.find((it) => it.id === 'technical_review')?.ok;
  const oficioFieldComplete = fieldMissing.length === 0;
  const planningReady = Boolean(oficioFieldComplete && reviewOk && openingRunOk);
  /** @type {CompletenessStatus} */
  const status = planningReady
    ? 'planning_ready'
    : oficioFieldComplete
      ? 'field_complete'
      : 'draft';
  const summaryLine = planningReady
    ? `Pronto para planejar · levantamento v${doc.surveyRevision}${doc.surveyType ? ` · ${doc.surveyType}` : ''}.`
    : oficioFieldComplete
      ? `Coleta de ofício completa; pendências críticas impedem aprovação/planejamento.`
      : `Faltam ${fieldMissing.length} de ${items.length} para o documento de ofício.`;

  return {
    items,
    complete: oficioFieldComplete,
    planningReady,
    status,
    summaryLine,
  };
}

/**
 * @param {import('./session.js').Session} session
 * @param {{ technicallyVerified?: boolean, fabricationReady?: boolean }} [opts]
 * @returns {string}
 */
export function formatSurveyDocumentHeader(session, opts = {}) {
  const doc = applySurveyDocument(session);
  const typeStr = String(doc.surveyType || '');
  const typeLabel =
    typeStr === 'preliminary'
      ? 'preliminar'
      : typeStr === 'check'
        ? 'conferência'
        : typeStr === 'final'
          ? 'final'
          : typeStr === 'executive'
            ? 'executivo'
            : 'tipo não definido';
  const floorLabel =
    doc.workCondition.floor === 'subfloor'
      ? 'contrapiso'
      : doc.workCondition.floor === 'finished'
        ? 'piso acabado'
        : doc.workCondition.floor === 'mixed'
          ? 'piso misto'
          : 'piso não definido';
  const pending = doc.workCondition.pendingFinishes.length
    ? doc.workCondition.pendingFinishes.join(', ')
    : 'nenhum';
  const datum =
    doc.datum.levelMarkMm != null
      ? `${doc.datum.levelMarkLabel || 'marca'} = ${doc.datum.levelMarkMm} mm`
      : doc.datum.originNote.trim() || 'datum não registrado';
  const thick =
    doc.finishedFloorThicknessMm != null ? `${doc.finishedFloorThicknessMm} mm` : 'não informada';
  const floorThicknessLine =
    doc.finishedFloorStatus === 'existing'
      ? `Espessura de piso existente: ${thick}`
      : doc.finishedFloorStatus === 'pending'
        ? `Espessura de piso previsto: ${thick}`
        : `Espessura de piso: ${thick} (status não definido)`;
  const collection =
    session?.collectionStatus === 'closed' || session?.stage === 'review'
      ? 'coleta encerrada'
      : 'coleta em andamento';
  const activeProjId = (session ? activeSurveyProject(session)?.id : null) || 'whole';
  const hasValidFabricationSignoff = Boolean(
    session?.fabricationApproval &&
    session.fabricationApproval.surveyRevision === (session?.surveyRevision || 1) &&
    (!session.fabricationApproval.projectId ||
      session.fabricationApproval.projectId === activeProjId) &&
    typeof session.fabricationApproval.contentSignature === 'string' &&
    session.fabricationApproval.contentSignature.length > 0 &&
    session.fabricationApproval.contentSignature === computeFabricationContentSignature(session) &&
    session?.technicalReviewStatus === 'approved_for_declared_purpose'
  );
  const hasExplicitStatus =
    typeof opts?.technicallyVerified === 'boolean' && typeof opts?.fabricationReady === 'boolean';
  let technicallyVerified = Boolean(opts?.technicallyVerified);
  let fabricationReady = Boolean(opts?.fabricationReady);
  if (!hasExplicitStatus) {
    const ev = evaluateSession(session);
    technicallyVerified = Boolean(ev?.publication?.verified);
    fabricationReady = Boolean(ev?.publication?.fabricationReady);
  }
  const visitQualifier =
    technicallyVerified && fabricationReady
      ? `(visita de origem ${typeLabel}; aptidão liberada mediante revisão técnica aprovada)`
      : '(não implica verificado nem apto para fabricação)';
  const documentState =
    session?.documentStatus === 'superseded'
      ? 'documento substituído'
      : session?.documentStatus === 'frozen' ||
          Boolean(session?.frozenRevisionId) ||
          hasValidFabricationSignoff
        ? hasValidFabricationSignoff
          ? 'documento congelado (revisão técnica aprovada)'
          : 'documento congelado'
        : 'documento rascunho';
  return [
    `Levantamento v${doc.surveyRevision} · tipo de visita: ${typeLabel} ${visitQualifier}`,
    `Estados: ${collection} · ${documentState} · verificações e revisão técnica independentes do tipo de visita`,
    `Piso: ${floorLabel} · acabados pendentes: ${pending}`,
    `Datum: ${datum}`,
    floorThicknessLine,
  ].join('\n');
}
