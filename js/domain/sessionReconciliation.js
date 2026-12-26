// @ts-check
import { applyDeletedMedia } from './sessionFile.js';
import { mergeEvidencePhotos } from './evidencePhotoMerge.js';
import {
  filterPositionMeasures,
  mergeSessionBodies,
  positionReferences,
  removedSinkComponentMeasureIds,
} from './sessionMerge.js';
import { mergeMeasureRevisions } from './measureConflicts.js';
import { stablePhotoJson } from './photoDimensionMerge.js';
import { hydrateSession } from './session.js';
import { invalidateFrozenDocument, reconcileFrozenProjectsAfterMerge } from './documentState.js';
import { measureIdsOfItem } from './proSequence.js';
import { panelMeasureIds } from './spatialLayout.js';
import { migrateWallFrontReferences } from './wallFrame.js';
import { migrateWallPositionAxes } from './wallPosition.js';

const PROTECTED_RECONCILE_KEYS = new Set([
  'measures',
  'mediaTombstones',
  'widePhotos',
  'clarifiedPhotos',
  'widePhotoDataUrl',
  'widePhotoName',
  'measureConflicts',
  'measurementPhotos',
  'measurementPhotoAssets',
  'photoDimensions',
  'photoDimensionConflicts',
  'photoOverlays',
  'surveyPoints',
  'surveyPointConflicts',
  'planningZones',
  'planningZoneRemovedIds',
  'slopes',
  'slopeRemovedIds',
  'ceilingPanels',
  'ceilingPanelRemovedIds',
  'surveyProjects',
  'surveyProjectRemovedIds',
  'id',
  'sessionSchemaVersion',
  '__proto__',
  'constructor',
  'prototype',
]);

function reconcileEntityListById(baseItems, localItems, remoteItems, mergedItems, removedIds) {
  const removed = new Set(removedIds || []);
  const baseById = new Map((baseItems || []).filter((x) => x?.id).map((x) => [x.id, x]));
  const localById = new Map((localItems || []).filter((x) => x?.id).map((x) => [x.id, x]));
  const remoteById = new Map((remoteItems || []).filter((x) => x?.id).map((x) => [x.id, x]));
  return (mergedItems || [])
    .filter((item) => item?.id && !removed.has(item.id))
    .map((item) => {
      const b = baseById.get(item.id);
      const l = localById.get(item.id);
      const r = remoteById.get(item.id);
      if (b && l && r) {
        const localChanged = stablePhotoJson(l) !== stablePhotoJson(b);
        const remoteChanged = stablePhotoJson(r) !== stablePhotoJson(b);
        if (localChanged && !remoteChanged) return l;
        if (!localChanged && remoteChanged) return r;
      }
      return item;
    });
}

function reconcileTombstoneIds(baseIds, localIds, remoteIds, remoteUndidAfterBase = false) {
  const lSet = new Set((localIds || []).filter((id) => typeof id === 'string' && id));
  const rSet = new Set((remoteIds || []).filter((id) => typeof id === 'string' && id));
  if (!Array.isArray(baseIds)) {
    return [...new Set([...lSet, ...rSet])];
  }
  const bSet = new Set(baseIds.filter((id) => typeof id === 'string' && id));
  const out = [];
  for (const id of new Set([...bSet, ...lSet, ...rSet])) {
    const inBase = bSet.has(id);
    const inLocal = lSet.has(id);
    const inRemote = rSet.has(id);
    const keep = remoteUndidAfterBase
      ? inBase
        ? inLocal && inRemote
        : inLocal || inRemote
      : inLocal || (!inBase && inRemote);
    if (keep) {
      out.push(id);
    }
  }
  return out;
}

function reconcileObjectFields(base, local, remote, merged, nestedKeys = []) {
  const result = { ...merged };
  for (const key of new Set([
    ...Object.keys(base),
    ...Object.keys(local),
    ...Object.keys(remote),
  ])) {
    if (['__proto__', 'constructor', 'prototype'].includes(key)) continue;
    if (
      nestedKeys.includes(key) &&
      [base[key], local[key], remote[key]].every(
        (value) => value && typeof value === 'object' && !Array.isArray(value)
      )
    ) {
      result[key] = reconcileObjectFields(base[key], local[key], remote[key], merged?.[key]);
      continue;
    }
    const localChanged = stablePhotoJson(local[key]) !== stablePhotoJson(base[key]);
    const remoteChanged = stablePhotoJson(remote[key]) !== stablePhotoJson(base[key]);
    if (localChanged === remoteChanged) continue;
    const changed = localChanged ? local : remote;
    if (Object.hasOwn(changed, key)) result[key] = changed[key];
    else delete result[key];
  }
  return result;
}

export function reconcileSessionRevision(base, local, remote) {
  if (local.id !== remote.id) throw new Error('Não é possível reconciliar cômodos diferentes.');
  const normalizePosition = (session) =>
    migrateWallPositionAxes(migrateWallFrontReferences(session));
  if (base) base = normalizePosition(base);
  local = normalizePosition(local);
  remote = normalizePosition(remote);
  const baseRestoredMs = Date.parse(base?.restoredAt || '') || 0;
  const remoteRestoredMs = Date.parse(remote?.restoredAt || '') || 0;
  const remoteUndidAfterBase = Boolean(
    base && remoteRestoredMs > 0 && remoteRestoredMs > baseRestoredMs
  );
  const reconciledTombstones = base
    ? {
        slopeRemovedIds: reconcileTombstoneIds(
          base.slopeRemovedIds,
          local.slopeRemovedIds,
          remote.slopeRemovedIds,
          remoteUndidAfterBase
        ),
        planningZoneRemovedIds: reconcileTombstoneIds(
          base.planningZoneRemovedIds,
          local.planningZoneRemovedIds,
          remote.planningZoneRemovedIds,
          remoteUndidAfterBase
        ),
        ceilingPanelRemovedIds: reconcileTombstoneIds(
          base.ceilingPanelRemovedIds,
          local.ceilingPanelRemovedIds,
          remote.ceilingPanelRemovedIds,
          remoteUndidAfterBase
        ),
        proSequenceRemovedIds: reconcileTombstoneIds(
          base.proSequenceRemovedIds,
          local.proSequenceRemovedIds,
          remote.proSequenceRemovedIds,
          remoteUndidAfterBase
        ),
        surveyProjectRemovedIds: reconcileTombstoneIds(
          base.surveyProjectRemovedIds,
          local.surveyProjectRemovedIds,
          remote.surveyProjectRemovedIds,
          remoteUndidAfterBase
        ),
        ...((local.wholeResetAt || null) !== (base.wholeResetAt || null) &&
        (remote.wholeResetAt || null) === (base.wholeResetAt || null)
          ? { wholeResetAt: local.wholeResetAt || null }
          : {}),
      }
    : null;
  const localForMerge = reconciledTombstones ? { ...local, ...reconciledTombstones } : local;
  const remoteForMerge = reconciledTombstones ? { ...remote, ...reconciledTombstones } : remote;
  const merged = mergeSessionBodies(localForMerge, remoteForMerge).session;
  merged.planningZones = reconcileEntityListById(
    base?.planningZones,
    local.planningZones,
    remote.planningZones,
    merged.planningZones,
    merged.planningZoneRemovedIds
  );
  merged.slopes = reconcileEntityListById(
    base?.slopes,
    local.slopes,
    remote.slopes,
    merged.slopes,
    merged.slopeRemovedIds
  );
  merged.ceilingPanels = reconcileEntityListById(
    base?.ceilingPanels,
    local.ceilingPanels,
    remote.ceilingPanels,
    merged.ceilingPanels,
    merged.ceilingPanelRemovedIds
  );
  if (Array.isArray(merged.proSequence)) {
    merged.proSequence = reconcileEntityListById(
      base?.proSequence,
      local.proSequence,
      remote.proSequence,
      merged.proSequence,
      merged.proSequenceRemovedIds
    );
  }
  if (base && Array.isArray(merged.surveyProjects)) {
    const baseProjById = new Map(
      (base.surveyProjects || []).filter((p) => p?.id).map((p) => [p.id, p])
    );
    const localProjById = new Map(
      (local.surveyProjects || []).filter((p) => p?.id).map((p) => [p.id, p])
    );
    const remoteProjById = new Map(
      (remote.surveyProjects || []).filter((p) => p?.id).map((p) => [p.id, p])
    );
    merged.surveyProjects = merged.surveyProjects.map((proj) => {
      const b = proj?.id ? baseProjById.get(proj.id) : null;
      const l = proj?.id ? localProjById.get(proj.id) : null;
      const r = proj?.id ? remoteProjById.get(proj.id) : null;
      if (!b || !l || !r) return proj;
      const out = { ...proj };
      const fieldKeys = new Set([...Object.keys(b), ...Object.keys(l), ...Object.keys(r)]);
      for (const fk of fieldKeys) {
        if (fk === 'id' || fk === 'kind' || fk === 'updatedAt') continue;
        const lChanged = stablePhotoJson(l[fk]) !== stablePhotoJson(b[fk]);
        const rChanged = stablePhotoJson(r[fk]) !== stablePhotoJson(b[fk]);
        if (lChanged && !rChanged) {
          out[fk] = l[fk];
        } else if (!lChanged && rChanged) {
          out[fk] = r[fk];
        }
      }
      return out;
    });
  }
  const GRANULAR_OBJECT_KEYS = new Set(['settings', 'datum', 'workCondition', 'surveyScope']);
  const candidateKeys = new Set([...Object.keys(base || {}), ...Object.keys(local || {})]);
  for (const key of candidateKeys) {
    if (PROTECTED_RECONCILE_KEYS.has(key)) continue;
    if (
      base &&
      GRANULAR_OBJECT_KEYS.has(key) &&
      base[key] &&
      typeof base[key] === 'object' &&
      !Array.isArray(base[key]) &&
      local[key] &&
      typeof local[key] === 'object' &&
      !Array.isArray(local[key]) &&
      remote[key] &&
      typeof remote[key] === 'object' &&
      !Array.isArray(remote[key])
    ) {
      merged[key] = reconcileObjectFields(
        base[key],
        local[key],
        remote[key],
        merged[key],
        key === 'surveyScope' ? ['quantities', 'modules'] : []
      );
      continue;
    }
    if (
      base &&
      stablePhotoJson(local[key]) !== stablePhotoJson(base[key]) &&
      stablePhotoJson(remote[key]) === stablePhotoJson(base[key])
    ) {
      if (Object.prototype.hasOwnProperty.call(local, key)) {
        merged[key] = local[key];
      } else {
        delete merged[key];
      }
    }
  }
  const removedMeasureIds = new Set(removedSinkComponentMeasureIds(merged.proSequence));
  const activeSeqIds = new Set(
    (merged.proSequence || [])
      .map((item) => (item && typeof item === 'object' ? item.id : null))
      .filter(Boolean)
  );
  const removedSeqIds = new Set(merged.proSequenceRemovedIds || []);
  for (const item of [
    ...(base?.proSequence || []),
    ...(local.proSequence || []),
    ...(remote.proSequence || []),
  ]) {
    if (
      !item ||
      typeof item !== 'object' ||
      !removedSeqIds.has(item.id) ||
      activeSeqIds.has(item.id)
    )
      continue;
    for (const mid of measureIdsOfItem(item)) removedMeasureIds.add(mid);
  }
  const removedPanelSet = new Set(merged.ceilingPanelRemovedIds || []);
  const activePanelSet = new Set((merged.ceilingPanels || []).map((p) => p?.id).filter(Boolean));
  for (const panel of [
    ...(base?.ceilingPanels || []),
    ...(local.ceilingPanels || []),
    ...(remote.ceilingPanels || []),
  ]) {
    if (!panel || !removedPanelSet.has(panel.id) || activePanelSet.has(panel.id)) continue;
    for (const mid of panelMeasureIds(panel)) removedMeasureIds.add(mid);
  }
  const removedProjSet = new Set(merged.surveyProjectRemovedIds || []);
  const wholeResetMs =
    typeof merged.wholeResetAt === 'string' && merged.wholeResetAt
      ? Date.parse(merged.wholeResetAt)
      : 0;
  const removedProjectOwns = (mid) =>
    mid?.startsWith('target_') &&
    [...removedProjSet].some(
      (id) =>
        id !== 'whole' &&
        (mid.startsWith(`target_${id}::`) ||
          (!mid.includes('::') && mid.startsWith(`target_${id}_`)))
    );
  const expectedPosition = positionReferences(merged.proSequence);
  const inContext = (session) => {
    const removed = new Set(removedMeasureIds);
    for (const [mid, measure] of Object.entries(session.measures || {})) {
      if (
        removedProjectOwns(mid) ||
        (!mid.startsWith('target_') &&
          (removedProjSet.has('whole') ||
            (wholeResetMs > 0 && !(Date.parse(measure?.updatedAt || '') > wholeResetMs))))
      ) {
        removed.add(mid);
      }
    }
    return filterPositionMeasures(session, expectedPosition, removed);
  };
  const orphanPhotos = new Set(
    Object.values(merged.measurementPhotos || {})
      .filter((p) => removedProjectOwns(p.ownerStepId))
      .map((p) => p.id)
  );
  const orphanAssets = Object.values(merged.measurementPhotoAssets || {})
    .filter((a) => orphanPhotos.has(a.photoId))
    .map((a) => ({
      id: a.id,
      kind: a.kind === 'original' ? 'measurementOriginal' : 'measurementImagine',
    }));
  const revMerged = mergeMeasureRevisions(
    base && inContext(base),
    inContext(local),
    inContext(remote)
  );
  let reconciled = hydrateSession(
    /** @type {Partial<import('./session.js').Session>} */ (
      applyDeletedMedia(
        {
          ...merged,
          ...revMerged,
          ...mergeEvidencePhotos(base, local, remote),
        },
        [...(local.mediaTombstones || []), ...(remote.mediaTombstones || []), ...orphanAssets]
      )
    )
  );
  reconciled = reconcileFrozenProjectsAfterMerge(
    reconciled,
    [hydrateSession(local), hydrateSession(remote)],
    'measure_merge'
  );
  const changed = [
    'measures',
    'measureConflicts',
    'datum',
    'workCondition',
    'proSequence',
    'planningZones',
    'slopes',
    'ceilingPanels',
    'settings',
  ].some((key) => stablePhotoJson(reconciled[key]) !== stablePhotoJson(local[key]));
  return changed ? invalidateFrozenDocument(reconciled, 'measure_merge') : reconciled;
}
