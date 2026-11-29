// @ts-check
import { restoreLocalMedia } from './localMediaCodec.js';
import { normalizeCanonicalMeasureFields } from './sessionMeasures.js';
import { applyFieldControls } from './openingControl.js';
import { normalizeSurveyPoints, normalizeSurveyPointConflicts } from './surveyPoints.js';
import { normalizeProjectState, unambiguousLegacyProjectMeasureId } from './surveyProjects.js';
import { classifyLegacyDepths } from './interventionChecklist.js';
import { normalizeGuideViewMode } from './sessionStages.js';
import {
  BASIC_DESCRIPTION_MAX,
  ROOM_NAME_MAX,
  SURVEYOR_NAME_MAX,
  WORK_NAME_MAX,
  clampSurveyText,
} from './textLimits.js';
/**
 * Sessão de as-built: gate foto ampla + descrição → guia de medidas.
 *
 * Este arquivo é o núcleo (schema/lifecycle: migração, criação, hidratação)
 * + fachada de compatibilidade: reexporta as funções que foram extraídas
 * para módulos coesos por responsabilidade (achado baixo "god module" da
 * auditoria 2026-07-25 — 52 exports cobrindo ≥8 responsabilidades
 * ortogonais em um único arquivo). Consumidores continuam importando tudo
 * de `./session.js` sem mudança — só a organização interna mudou:
 *   - `sessionPhotos.js`   — fotos amplas (intake) + croquis Imagine
 *   - `sessionScope.js`    — perfil, módulos, quantidades
 *   - `sessionMeasures.js` — entrada de medida, 3 leituras, N/A, face,
 *                            anexos, checklist "o que falta"
 *   - `sessionStages.js`   — gates de navegação, settings, step atual,
 *                            auditoria sob demanda
 *   - `sessionSlopes.js`   — inclinações de teto
 */

/**
 * @typedef {'intake'|'guided_measure'|'review'} SessionStage
 * @typedef {'ok'|'recollect'|'absent'|'pending'|'later'|'unmeasured'} MeasureStatus
 * @typedef {{
 *   id: string,
 *   reading1: number|null,
 *   reading2: number|null,
 *   reading3: number|null,
 *   minMm: number|null,
 *   maxMm: number|null,
 *   meanMm: number|null,
 *   medianMm: number|null,
 *   asBuiltMm: number|null,
 *   safeMm: number|null,
 *   finalMm: number|null,
 *   designMm: number|null,
 *   designFace: import('./intExt.js').MeasureFace,
 *   spreadMm: number|null,
 *   usedMedianForOutlier: boolean,
 *   sampleMode?: 'repeat'|'spatial',
 *   acquisition?: object,
 *   acquisitionCriterion?: {id:string,version:number,toleranceMm:number,baseToleranceMm:number,instrument:string|null,sampleMode:string}|null,
 *   syncResolvedRevisionIds?: string[],
 *   needsRecollect: boolean,
 *   spreadAccepted?: boolean,
 *   notApplicable: boolean,
 *   measureLater?: boolean,
 *   unmeasuredReason?: string|null,
 *   evidenceRef?: string|null,
 *   status: MeasureStatus,
 *   notes: string,
 *   customLabel: string|null,
 *   face: import('./intExt.js').MeasureFace,
 *   instrument?: string|null,
 *   attachments: StepAttachment[],
 *   updatedAt?: string|null,
 *   minPosition?: import('./surveyDocument.js').ReadingPosition|null,
 *   plumbDirection?: import('./surveyDocument.js').PlumbDirection|null,
 *   hostWallId?: string|null,
 *   swing?: import('./surveyDocument.js').DoorSwing|null,
 *   planeKind?: import('./surveyDocument.js').PlaneKind|null,
 *   geometricRole?: string|null,
 *   adoptedValueMm?: number|null,
 *   adoptionMethod?: string|null,
 *   adoptionReason?: string|null,
 *   uncertaintyStatus?: string,
 *   uncertaintyModelId?: string|null,
 *   instrumentUncertaintyMm?: number|null,
 *   repeatUncertaintyMm?: number|null,
 *   referenceUncertaintyMm?: number|null,
 *   observationLimitation?: string|null,
 *   spreadException?: object|null,
 *   repeatRuleStatus?: string,
 *   plumbBaseHeightMm?: number|null,
 *   plumbStartHeightMm?: number|null,
 *   plumbEndHeightMm?: number|null,
 *   plumbPositionXMm?: number|null,
 *   instrumentResolutionMm?: number|null,
 *   instrumentDeclaredAccuracyMm?: number|null,
 *   measurementConditions?: string|null,
 *   evidencePhotoIds?: string[],
 *   evidenceLinks?: Array<{ photoId: string, kind?: string, region?: { u: number, v: number, w: number, h: number }|null, entityId?: string|null, face?: string|null, anomaly?: string|null, revision?: number|null }>,
 *   projectDerivation?: object,
 *   missingReason?: string|null,
 *   pointsConfirmed?: boolean,
 *   planeConfirmed?: boolean,
 *   stationMm?: number|null,
 *   pointFunction?: string|null,
 *   evidenceIssues?: string[],
 * }} MeasureEntry
 * @typedef {{
 *   id: string,
 *   dataUrl: string,
 *   measurementPhotoId?: string,
 *   fileName: string,
 *   addedAt: string,
 * }} StepAttachment
 * @typedef {{
 *   id: string,
 *   createdAt: string,
 *   stage: SessionStage,
 *   widePhotoDataUrl: string|null,
 *   widePhotoName: string|null,
 *   widePhotos: WidePhoto[],
 *   clarifiedPhotos: ClarifiedPhoto[],
 *   basicDescription: string,
 *   roomName: string,
 *   workId?: string|null,
 *   workName?: string,
 *   locationKind?: 'room'|'work',
 *   surveyProjects?: ReturnType<typeof import('./surveyProjects.js').normalizeProjectState>['surveyProjects'],
 *   activeProjectId?: string,
 *   roomType: string,
 *   surveyScope: import('./profiles.js').SurveyScope,
 *   measures: Record<string, MeasureEntry>,
 *   slopes: SlopeEntry[],
 *   slopeRemovedIds: string[],
 *   planningZones: import('./planningZones.js').PlanningZone[],
 *   planningZoneRemovedIds: string[],
 *   spatialSectors: import('./spatialLayout.js').SpatialSector[],
 *   ceilingPanelRemovedIds: string[],
 *   ceilingPanels: import('./spatialLayout.js').CeilingPanel[],
 *   settings: import('./settings.js').ProjectSettings,
 *   toleranceMm: number,
 *   surveyorName: string,
 *   unitWarnings: string[],
 *   auditLog: import('./audit.js').AuditFinding[],
 *   currentStepId: string|null,
 *   guideViewMode: 'list'|'pro',
 *   optedSurveyKinds?: string[],
 *   proSequence: import('./proSequence.js').ProSequenceItem[],
 *   proSequenceRemovedIds: string[],
 *   proSequenceClosed: boolean,
 *   proSequenceOpen: boolean,
 *   referenceGrids?: import('./openingControl.js').ReferenceGrid[],
 *   referencePlanes?: import('./openingControl.js').ReferencePlane[],
 *   pipeRuns?: import('./openingControl.js').PipeRun[],
 *   sessionSchemaVersion?: number,
 *   measurementPhotos?: Record<string, any>,
 *   measurementPhotoAssets?: Record<string, any>,
 *   measureConflicts?: Record<string, any>,
 *   photoDimensions?: Record<string, any>,
 *   photoDimensionConflicts?: Record<string, any>,
 *   photoOverlays?: Record<string, any>,
 *   surveyPoints?: Record<string, any>,
 *   surveyPointConflicts?: Record<string, any>,
 *   surveyType?: import('./surveyDocument.js').SurveyType|'',
 *   workCondition?: import('./surveyDocument.js').WorkCondition,
 *   datum?: import('./surveyDocument.js').SurveyDatum,
 *   finishedFloorThicknessMm?: number|null,
 *   finishedFloorStatus?: import('./surveyDocument.js').FinishedFloorStatus|'',
 *   surveyRevision?: number,
 *   completenessStatus?: import('./surveyDocument.js').CompletenessStatus,
 *   surveyedAt?: string|null,
 *   frozenRevisionId?: string|null,
 *   frozenIssuedAt?: string|null,
 *   frozenSnapshot?: object|null,
 *   documentRevisions?: object[],
 *   documentStatus?: string,
 *   collectionStatus?: string,
 *   technicalReviewStatus?: string,
 *   technicalReviewPurpose?: string|null,
 *   technicalReviewResponsible?: string|null,
 *   evaluationRevisionId?: string|null,
 *   previousFrozenRevision?: object|null,
 *   lastInvalidation?: object|null,
 *   fabricationApproval?: { approvedAt: string, responsible: string, surveyRevision: number, justification: string, ruleVersion?: string }|null,
 *   aiDiagnostics?: { schemaVersion?: number, inputHash: string, surveyRevision: number, model: string, generatedAt: string|null, executiveSummary: string, fieldActionItems: string[], fabricationGuidance?: string, limitationsNote?: string }|null,
 *   mediaTombstones?: import('./sessionFile.js').DeletedMedia[],
 *   __evaluation?: object,
 * }} Session
 * @typedef {{
 *   id: string,
 *   dataUrl: string,
 *   fileName: string,
 *   addedAt: string,
 *   stepId?: string|null,
 * }} WidePhoto
 * @typedef {{
 *   id: string,
 *   dataUrl: string,
 *   sourceIndex: number,
 *   sourceImageId?: string|null,
 *   fileName: string,
 *   addedAt: string,
 *   resultHash?: string,
 *   generation?: {
 *     provider: 'xai',
 *     promptVersion: string,
 *     modelRequested?: string,
 *     createdAt: string,
 *   },
 * }} ClarifiedPhoto
 * @typedef {{
 *   id: string,
 *   point1Id: string,
 *   point2Id: string,
 *   point1Label: string,
 *   point2Label: string,
 *   h1Mm: number,
 *   h2Mm: number,
 *   lengthMm: number,
 *   deltaHMm: number,
 *   percent: number,
 *   ratioLabel: string,
 *   degrees: number,
 *   directionNote: string,
 *   whichHigher: string|null,
 *   isNotable: boolean,
 *   isHigh: boolean,
 * }} SlopeEntry
 * @typedef {'missing'|'recollect'|'partial'|'ok'|'absent'} ChecklistKind
 * @typedef {{
 *   id: string,
 *   title: string,
 *   kind: ChecklistKind,
 *   priority: number,
 * }} ChecklistItem
 * @typedef {{
 *   total: number,
 *   ok: number,
 *   absent: number,
 *   missing: ChecklistItem[],
 *   recollect: ChecklistItem[],
 *   partial: ChecklistItem[],
 *   actionItems: ChecklistItem[],
 *   complete: boolean,
 *   summaryLine: string,
 * }} MissingChecklist
 */

import { normalizeSessionSlopes } from './slope.js';
import { normalizePlanningZones } from './planningZones.js';
import { normalizeProSequence, proSequenceHasDuplicateWalls } from './proSequence.js';
import {
  normalizeCeilingPanels,
  normalizeSpatialSectors,
  normalizeWallSegments,
} from './spatialLayout.js';
import { createProjectSettings } from './settings.js';
import { exportHumanReport } from './export.js';
import { createSurveyScope, normalizeSurveyScope } from './profiles.js';
import { auditAndRepairSession } from './audit.js';
import { normalizeDesignMm } from './designCompare.js';
import { withWidePhotos, normalizeWidePhotos, normalizeClarifiedPhotos } from './sessionPhotos.js';
import { migrateWallFrontReferences } from './wallFrame.js';
import { migrateWallPositionAxes } from './wallPosition.js';
import { applySurveyDocument, emptySurveyDocument } from './surveyDocument.js';
import { normalizeOptedSurveyKinds } from './sessionMeasures.js';
import { normalizeMeasureConflicts } from './measureConflicts.js';
import { normalizeAcquisition } from './measurementAcquisition.js';
import { normalizeMeasurementPhotoState } from './measurementPhotos.js';
import { normalizePhotoOverlays } from './photoOverlay.js';
import {
  normalizePipeRuns,
  normalizeReferenceGrids,
  normalizeReferencePlanes,
} from './openingControl.js';

export { isSafeImageDataUrl } from './mediaPolicy.js';
export { computeDesignDelta, normalizeDesignMm, mergeDesignMmOntoWinner } from './designCompare.js';

/** Versão de schema do corpo vivo (localStorage / arquivo). */
export const SESSION_SCHEMA_VERSION = 10;

/**
 * Migra sessão legada (sem campo ou versão antiga) até a versão atual.
 * Idempotente: reaplicar na versão atual não altera o corpo.
 * @param {object} raw
 * @returns {{
 *   session: Partial<Session> & Record<string, unknown>,
 *   from: number,
 *   to: number,
 *   findings: import('./audit.js').AuditFinding[],
 * }}
 */
export function migrateSessionSchema(raw) {
  /** @type {import('./audit.js').AuditFinding[]} */
  const findings = [];
  if (!raw || typeof raw !== 'object') {
    return {
      session: {},
      from: 0,
      to: SESSION_SCHEMA_VERSION,
      findings: [
        {
          code: 'schema_migrate_empty',
          severity: 'warn',
          message: 'Corpo vazio na migração de schema.',
        },
      ],
    };
  }
  let session = { ...raw };
  const from =
    typeof session.sessionSchemaVersion === 'number' &&
    Number.isFinite(session.sessionSchemaVersion)
      ? Math.max(0, Math.floor(session.sessionSchemaVersion))
      : 0;
  let version = from;
  if (version < 1) {
    session = { ...session, sessionSchemaVersion: 1 };
    version = 1;
    findings.push({
      code: 'schema_migrated_v1',
      severity: 'info',
      message: 'Sessão migrada para sessionSchemaVersion=1.',
      fixed: true,
      detail: `from=${from}`,
    });
  }
  if (version < 2) {
    /** @type {Record<string, object>} */
    const measures = {};
    const rawMeasures =
      session.measures && typeof session.measures === 'object' ? session.measures : {};
    for (const [id, m] of Object.entries(rawMeasures)) {
      if (!m || typeof m !== 'object' || ['__proto__', 'constructor', 'prototype'].includes(id))
        continue;
      const design = normalizeDesignMm(
        /** @type {{ designMm?: unknown, projectMm?: unknown }} */ (m).designMm ??
          /** @type {{ projectMm?: unknown }} */ (m).projectMm
      );
      measures[id] = { ...m, designMm: design };
    }
    const settings = {
      ...(session.settings && typeof session.settings === 'object' ? session.settings : {}),
    };
    if (
      typeof settings.designToleranceMm !== 'number' ||
      !Number.isFinite(settings.designToleranceMm)
    ) {
      settings.designToleranceMm = 5;
    }
    session = {
      ...session,
      measures,
      settings,
      sessionSchemaVersion: 2,
    };
    version = 2;
    findings.push({
      code: 'schema_migrated_v2',
      severity: 'info',
      message: 'Sessão migrada para sessionSchemaVersion=2 (designMm).',
      fixed: true,
    });
  }
  if (version < 3) {
    session = {
      ...session,
      planningZones: Array.isArray(session.planningZones) ? session.planningZones : [],
      sessionSchemaVersion: 3,
    };
    version = 3;
    findings.push({
      code: 'schema_migrated_v3',
      severity: 'info',
      message: 'Sessão migrada para sessionSchemaVersion=3 (planningZones).',
      fixed: true,
    });
  }
  if (version < 4) {
    session = {
      ...session,
      proSequence: Array.isArray(session.proSequence) ? session.proSequence : [],
      proSequenceClosed: Boolean(session.proSequenceClosed),
      proSequenceOpen: Boolean(session.proSequenceOpen) && !Boolean(session.proSequenceClosed),
      sessionSchemaVersion: 4,
    };
    version = 4;
    findings.push({
      code: 'schema_migrated_v4',
      severity: 'info',
      message: 'Sessão migrada para sessionSchemaVersion=4 (proSequence / Modo Profissional).',
      fixed: true,
    });
  }
  if (version < 5) {
    const doc = applySurveyDocument(session);
    session = {
      ...session,
      ...doc,
      sessionSchemaVersion: 5,
    };
    version = 5;
    findings.push({
      code: 'schema_migrated_v5',
      severity: 'info',
      message: 'Sessão migrada para sessionSchemaVersion=5 (documento de levantamento).',
      fixed: true,
    });
  }
  if (version < 6) {
    session = {
      ...session,
      spatialSectors: Array.isArray(session.spatialSectors) ? session.spatialSectors : [],
      ceilingPanels: Array.isArray(session.ceilingPanels) ? session.ceilingPanels : [],
      sessionSchemaVersion: 6,
    };
    version = 6;
    findings.push({
      code: 'schema_migrated_v6',
      severity: 'info',
      message: 'Sessão migrada para sessionSchemaVersion=6 (setor, trecho, pano de forro).',
      fixed: true,
    });
  }
  if (version > SESSION_SCHEMA_VERSION) {
    throw Object.assign(new Error('Atualize o Asbuildo para abrir esta sessão.'), {
      code: 'CLIENT_UPGRADE_REQUIRED',
    });
  }
  if (version < 7) {
    session = { ...session, ...normalizeMeasurementPhotoState(session), sessionSchemaVersion: 7 };
    version = 7;
    findings.push({
      code: 'schema_migrated_v7',
      severity: 'info',
      message: 'Schema 7: fotos cotadas e evidência de aquisição opcional.',
      fixed: true,
    });
  }
  if (version < 8) {
    session = {
      ...session,
      photoOverlays: normalizePhotoOverlays(session.photoOverlays),
      sessionSchemaVersion: 8,
    };
    version = 8;
    findings.push({
      code: 'schema_migrated_v8',
      severity: 'info',
      message: 'Schema 8: overlays vetoriais separados da foto-base; imagens antigas preservadas.',
      fixed: true,
    });
  }
  if (version < 9) {
    session = { ...session, ...normalizeProjectState(session), sessionSchemaVersion: 9 };
    version = 9;
  }
  if (version < 10) {
    session = { ...session, ...normalizeProjectState(session), sessionSchemaVersion: 10 };
    version = 10;
    findings.push({
      code: 'schema_migrated_v10',
      severity: 'info',
      message:
        'Schema 10: projetos iniciados, em andamento e concluídos; levantamento vazio preservado sem contar como projeto.',
      fixed: true,
    });
  }
  if (version !== SESSION_SCHEMA_VERSION) {
    session = { ...session, sessionSchemaVersion: SESSION_SCHEMA_VERSION };
    findings.push({
      code: 'schema_version_clamped',
      severity: 'warn',
      message: `Versão de schema ${version} normalizada para ${SESSION_SCHEMA_VERSION}.`,
      fixed: true,
    });
    version = SESSION_SCHEMA_VERSION;
  }
  const classified = classifyLegacyDepths(session);
  if (classified !== session) {
    session = classified;
    findings.push({
      code: 'legacy_depth_classified',
      severity: 'info',
      message:
        'Profundidade de fundo legada sem sentido físico confirmado ficou como não classificada. O valor em milímetros foi preservado.',
      fixed: true,
    });
  }
  return { session, from, to: version, findings };
}

/**
 * Cria uma nova sessão vazia em estágio de intake.
 * @param {{ toleranceMm?: number, surveyorName?: string, settings?: Partial<import('./settings.js').ProjectSettings>, profileId?: string }} [opts]
 * @returns {Session}
 */
export function createSession(opts = {}) {
  const settings = createProjectSettings({
    ...opts.settings,
    toleranceMm:
      typeof opts.toleranceMm === 'number' ? opts.toleranceMm : opts.settings?.toleranceMm,
  });
  const surveyScope = createSurveyScope(opts.profileId || 'essential');
  return {
    id: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    createdAt: new Date().toISOString(),
    stage: 'intake',
    widePhotoDataUrl: null,
    widePhotoName: null,
    widePhotos: [],
    clarifiedPhotos: [],
    basicDescription: '',
    roomName: '',
    ...normalizeProjectState(),
    roomType: surveyScope.profileId,
    surveyScope,
    measures: {},
    ...normalizeMeasurementPhotoState({}),
    slopes: [],
    slopeRemovedIds: [],
    planningZones: [],
    planningZoneRemovedIds: [],
    spatialSectors: [],
    ceilingPanels: [],
    ceilingPanelRemovedIds: [],
    proSequence: [],
    proSequenceRemovedIds: [],
    proSequenceClosed: false,
    proSequenceOpen: false,
    referenceGrids: [],
    referencePlanes: [],
    pipeRuns: [],
    settings,
    toleranceMm: settings.toleranceMm,
    surveyorName: opts.surveyorName || '',
    unitWarnings: [],
    auditLog: [],
    currentStepId: null,
    // Captura única. Valores legados (`list`, `wizard`, ausente) hidratam para `pro`
    // sem sintetizar percurso nem milímetros.
    guideViewMode: 'pro',
    optedSurveyKinds: [],
    sessionSchemaVersion: SESSION_SCHEMA_VERSION,
    ...emptySurveyDocument(),
  };
}

/**
 * Normaliza sessão restaurada do storage (settings, scope, slopes, measures).
 * @param {Partial<Session>} raw
 * @param {{ customProfiles?: Iterable<unknown>|null }} [opts]
 *   Se `customProfiles` for passado e a sessão apontar a um perfil custom
 *   apagado, o escopo cai para `generic` (F3.c).
 * @returns {Session}
 */
export function hydrateSession(raw, opts = {}) {
  const base = createSession();
  if (!raw || typeof raw !== 'object') return base;
  const migrated = migrateSessionSchema(restoreLocalMedia(raw));
  const source = migrateWallFrontReferences(migrateWallPositionAxes(migrated.session));
  const settings = createProjectSettings({
    ...(source.settings || {}),
    toleranceMm:
      typeof source.toleranceMm === 'number' ? source.toleranceMm : source.settings?.toleranceMm,
  });
  const surveyScope = normalizeSurveyScope(
    source.surveyScope || { profileId: source.roomType },
    opts
  );
  // A auditoria recebe as chaves cruas para detectar/registrar colisões de alias.
  const projectState = normalizeProjectState(source);
  const measures =
    projectState.measures && typeof projectState.measures === 'object'
      ? projectState.measures
      : source.measures && typeof source.measures === 'object'
        ? source.measures
        : {};
  const referenceGrids = normalizeReferenceGrids(source.referenceGrids);
  const rawStepId =
    typeof source.currentStepId === 'string' && source.currentStepId.trim()
      ? source.currentStepId.trim()
      : null;
  const currentStepId = rawStepId
    ? unambiguousLegacyProjectMeasureId(
        rawStepId,
        (projectState.surveyProjects || []).map((p) => p.id)
      ) || rawStepId
    : null;
  const slopeRemovedIds = Array.isArray(source.slopeRemovedIds)
    ? [
        ...new Set(
          source.slopeRemovedIds
            .filter((id) => typeof id === 'string')
            .map((id) => id.trim())
            .filter(Boolean)
        ),
      ]
    : [];
  const planningZoneRemovedIds = Array.isArray(source.planningZoneRemovedIds)
    ? [
        ...new Set(
          source.planningZoneRemovedIds
            .filter((id) => typeof id === 'string')
            .map((id) => id.trim())
            .filter(Boolean)
        ),
      ]
    : [];
  let partial = {
    ...base,
    ...source,
    ...projectState,
    ...normalizeMeasurementPhotoState(source),
    photoOverlays: normalizePhotoOverlays(source.photoOverlays),
    surveyPoints: normalizeSurveyPoints(source.surveyPoints),
    surveyPointConflicts: normalizeSurveyPointConflicts(source.surveyPointConflicts),
    measureConflicts: normalizeMeasureConflicts(
      projectState.measureConflicts || source.measureConflicts,
      measures
    ),
    settings,
    surveyScope,
    roomType: surveyScope.profileId,
    roomName: clampSurveyText(
      typeof source.roomName === 'string' ? source.roomName : base.roomName || '',
      ROOM_NAME_MAX
    ),
    basicDescription: clampSurveyText(
      typeof source.basicDescription === 'string' ? source.basicDescription : base.basicDescription,
      BASIC_DESCRIPTION_MAX
    ),
    surveyorName: clampSurveyText(
      typeof source.surveyorName === 'string' ? source.surveyorName : base.surveyorName,
      SURVEYOR_NAME_MAX
    ),
    workName: clampSurveyText(
      typeof source.workName === 'string'
        ? source.workName
        : typeof base.workName === 'string'
          ? base.workName
          : '',
      WORK_NAME_MAX
    ),
    toleranceMm: settings.toleranceMm,
    measures: Object.fromEntries(
      Object.entries(measures)
        .filter(
          ([id, entry]) =>
            entry &&
            typeof entry === 'object' &&
            !Array.isArray(entry) &&
            !['__proto__', 'constructor', 'prototype'].includes(id)
        )
        .map(([id, entry]) => [
          id,
          {
            ...normalizeCanonicalMeasureFields(entry),
            ...(entry.acquisition
              ? { acquisition: normalizeAcquisition(entry.acquisition, entry) }
              : {}),
          },
        ])
    ),
    slopes: Array.isArray(source.slopes) ? source.slopes : [],
    slopeRemovedIds,
    planningZones: Array.isArray(source.planningZones) ? source.planningZones : [],
    planningZoneRemovedIds,
    spatialSectors: Array.isArray(source.spatialSectors) ? source.spatialSectors : [],
    ceilingPanels: Array.isArray(source.ceilingPanels) ? source.ceilingPanels : [],
    ceilingPanelRemovedIds: Array.isArray(source.ceilingPanelRemovedIds)
      ? source.ceilingPanelRemovedIds.filter((id) => typeof id === 'string')
      : [],
    proSequence: Array.isArray(source.proSequence) ? source.proSequence : [],
    proSequenceRemovedIds: Array.isArray(source.proSequenceRemovedIds)
      ? source.proSequenceRemovedIds.filter((id) => typeof id === 'string' && id)
      : [],
    proSequenceClosed: Boolean(source.proSequenceClosed),
    proSequenceOpen: Boolean(source.proSequenceOpen) && !Boolean(source.proSequenceClosed),
    referenceGrids,
    referencePlanes: normalizeReferencePlanes(source.referencePlanes, referenceGrids),
    pipeRuns: normalizePipeRuns(source.pipeRuns),
    unitWarnings: Array.isArray(source.unitWarnings) ? source.unitWarnings : [],
    stage: source.stage === 'guided_measure' || source.stage === 'review' ? source.stage : 'intake',
    auditLog: Array.isArray(source.auditLog) ? source.auditLog : [],
    currentStepId,
    // Qualquer valor legado ou ausente vira Profissional. O percurso gravado não muda.
    guideViewMode: normalizeGuideViewMode(source.guideViewMode, /** @type {Session} */ (source)),
    optedSurveyKinds: normalizeOptedSurveyKinds(source.optedSurveyKinds),
    widePhotos: Array.isArray(source.widePhotos) ? source.widePhotos : [],
    widePhotoDataUrl: typeof source.widePhotoDataUrl === 'string' ? source.widePhotoDataUrl : null,
    widePhotoName: typeof source.widePhotoName === 'string' ? source.widePhotoName : null,
    clarifiedPhotos: Array.isArray(source.clarifiedPhotos) ? source.clarifiedPhotos : [],
    sessionSchemaVersion: SESSION_SCHEMA_VERSION,
    ...applySurveyDocument(source),
  };
  delete partial.__evaluation;
  // EXP-01: revalida slopes antes da auditoria geral.
  const slopeNorm = normalizeSessionSlopes(partial.slopes);
  const zonesNorm = normalizePlanningZones(partial.planningZones);
  const removedSlopeSet = new Set(slopeRemovedIds);
  const removedZoneSet = new Set(planningZoneRemovedIds);
  const hadDuplicateProWalls = proSequenceHasDuplicateWalls(partial.proSequence);
  const seqNorm = normalizeProSequence(partial.proSequence).map((it) => {
    if (it.kind !== 'wall') return it;
    return { ...it, segments: normalizeWallSegments(it.segments, it.order) };
  });
  partial = {
    ...partial,
    slopes: /** @type {SlopeEntry[]} */ (slopeNorm.slopes).filter(
      (s) => !removedSlopeSet.has(s.id)
    ),
    planningZones: zonesNorm.filter((z) => !removedZoneSet.has(z.id)),
    spatialSectors: normalizeSpatialSectors(partial.spatialSectors),
    ceilingPanels: normalizeCeilingPanels(partial.ceilingPanels),
    proSequence: seqNorm,
  };
  // Auto-correção na restauração (inclui mídia legada insegura).
  const audited = auditAndRepairSession(partial, { autoFix: true });
  const auditedSession = /** @type {Session} */ (audited.session);
  const synced = withWidePhotos(auditedSession, normalizeWidePhotos(auditedSession));
  /** @type {import('./audit.js').AuditFinding[]} */
  const auditLog = /** @type {import('./audit.js').AuditFinding[]} */ ([
    ...migrated.findings,
    ...slopeNorm.findings,
    ...audited.findings,
    ...(hadDuplicateProWalls
      ? [
          {
            code: 'duplicate_pro_wall_order',
            severity: 'warn',
            message:
              'Percurso Pro tinha id ou ordem de parede duplicados. Hidratação renumerou; as medidas foram preservadas.',
            fixed: true,
          },
        ]
      : []),
  ]);
  for (const [id, entry] of Object.entries(synced.measures || {})) {
    if (!entry.evidenceIssues?.length) continue;
    if (
      auditLog.some(
        (finding) => finding.code === 'measurement_evidence_inconsistent' && finding.detail === id
      )
    )
      continue;
    auditLog.push({
      code: 'measurement_evidence_inconsistent',
      severity: 'error',
      detail: id,
      message: `Evidência preservada em quarentena: ${entry.evidenceIssues.join('; ')}.`,
      fixed: false,
    });
  }
  return applyFieldControls({
    ...synced,
    sessionSchemaVersion: SESSION_SCHEMA_VERSION,
    clarifiedPhotos: normalizeClarifiedPhotos(auditedSession),
    auditLog,
    currentStepId:
      typeof auditedSession.currentStepId === 'string' && auditedSession.currentStepId.trim()
        ? auditedSession.currentStepId.trim()
        : null,
  });
}

/**
 * Exporta resumo textual (delegado ao módulo de export com SI/labels).
 * @param {Session} session
 * @param {import('./guide.js').GuideStep[]} steps
 * @returns {string}
 */
export function exportSummaryText(session, steps) {
  return exportHumanReport(hydrateSession(session), steps || []);
}

// --- Fotos: fotos amplas (intake) + croquis Imagine — sessionPhotos.js ---
export {
  MAX_WIDE_PHOTOS,
  normalizeWidePhotos,
  listWidePhotos,
  listWidePhotoDataUrls,
  addWidePhoto,
  removeWidePhoto,
  bindWidePhotoToStep,
  setWidePhoto,
  hasWidePhoto,
  normalizeClarifiedPhotos,
  listClarifiedPhotos,
  setClarifiedPhotosFromPipeline,
  addClarifiedPhoto,
  removeClarifiedPhoto,
  rasterContentHash,
  hasDurableImagineRef,
} from './sessionPhotos.js';

// --- Escopo: perfil, módulos, quantidades — sessionScope.js ---
export {
  setSurveyProfile,
  setSurveyModule,
  setSurveyQuantity,
  addElementInstance,
} from './sessionScope.js';

// --- Medidas: entrada, 3 leituras, N/A, face, anexos, checklist — sessionMeasures.js ---
export {
  MAX_STEP_ATTACHMENTS,
  normalizeAttachments,
  emptyMeasureEntry,
  setDesignMeasure,
  displayMeasureTitle,
  recordStepNote,
  addStepAttachment,
  removeStepAttachment,
  countSessionAttachments,
  recordTripleMeasure,
  recordPointFunction,
  patchMeasureMeta,
  acceptSpreadMeasure,
  markMeasureAbsent,
  markMeasureUnmeasured,
  clearMeasureAbsent,
  isMeasureResolved,
  classifyMeasureForChecklist,
  buildMissingChecklist,
  buildFullMeasureChecklist,
  OPTIONAL_UNTIL_OPTIN_KINDS,
  hasOptedIntoSurveyKind,
  isSurveyDebtStep,
  optIntoSurveyKind,
  normalizeOptedSurveyKinds,
} from './sessionMeasures.js';

export {
  previewLiveTriple,
  classifyPointMapState,
  pointMapStateClass,
  markMeasureLater,
  setMeasureInstrument,
  listReviewPendencies,
  groupMeasureStepsBySection,
  naReasonNote,
} from './measureField.js';

// --- Estágios: gates de navegação, settings, step atual, auditoria — sessionStages.js ---
export {
  setCurrentStepId,
  setGuideViewMode,
  normalizeGuideViewMode,
  clampCurrentStepId,
  runSessionAudit,
  setSessionSettings,
  hasBasicDescription,
  resolveRoomName,
  hasRoomIdentity,
  canAccessMeasureGuide,
  canContinueSurvey,
  setBasicDescription,
  setRoomName,
  advanceFromIntake,
  getMeasureStepsIfAllowed,
  goToReview,
  reviewTabTargetFromStage,
  backToGuide,
} from './sessionStages.js';

// --- Inclinações de teto — sessionSlopes.js ---
export { listCeilingHeights, addSlope, removeSlope } from './sessionSlopes.js';

export {
  evaluateSession,
  evaluateRepeatRule,
  evaluateRectangleDiagonalHypothesis,
  evaluateQuadrilateralConsistency,
  evaluatePlumbContext,
  intersectAxisIntervals,
  evaluateAlignedEnvelope,
  evaluateInterference,
  reportedQuantities,
  conservativeReferenceMm,
  geometricRoleForMeasureId,
  canApproveTechnicalReview,
  approveTechnicalReview,
  applyInvalidatingChange,
  freezeDocumentRevision,
  applyAiWithoutTouchingObservations,
  mergeEditConflictExplicit,
  parseLocalizedLinear,
  evaluateUncertainty,
  measureLayerView,
  DIAGNOSTIC_MAP,
} from './validationEngine.js';
