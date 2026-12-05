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
import { invalidateFrozenDocument } from './surveyDocument.js';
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

export function reconcileSessionRevision(base, local, remote) {
  if (local.id !== remote.id) throw new Error('Não é possível reconciliar cômodos diferentes.');
  const normalizePosition = (session) =>
    migrateWallPositionAxes(migrateWallFrontReferences(session));
  if (base) base = normalizePosition(base);
  local = normalizePosition(local);
  remote = normalizePosition(remote);
  const merged = mergeSessionBodies(local, remote).session;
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
  const candidateKeys = new Set([...Object.keys(base || {}), ...Object.keys(local || {})]);
  for (const key of candidateKeys) {
    if (PROTECTED_RECONCILE_KEYS.has(key)) continue;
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
  if (removedProjSet.size > 0 || (Number.isFinite(wholeResetMs) && wholeResetMs > 0)) {
    for (const s of [base, local, remote]) {
      for (const [mid, mEntry] of Object.entries(s?.measures || {})) {
        if (mid.startsWith('target_')) {
          for (const remPid of removedProjSet) {
            if (remPid !== 'whole' && mid.startsWith(`target_${remPid}::`)) {
              removedMeasureIds.add(mid);
            }
          }
        } else {
          const updMs =
            mEntry && typeof mEntry.updatedAt === 'string' ? Date.parse(mEntry.updatedAt) : 0;
          if (
            removedProjSet.has('whole') ||
            (Number.isFinite(wholeResetMs) &&
              wholeResetMs > 0 &&
              (Number.isFinite(updMs) ? updMs : 0) <= wholeResetMs)
          ) {
            removedMeasureIds.add(mid);
          }
        }
      }
    }
  }
  const expectedPosition = positionReferences(merged.proSequence);
  const inContext = (session) =>
    filterPositionMeasures(session, expectedPosition, removedMeasureIds);
  const revMerged = mergeMeasureRevisions(
    base && inContext(base),
    inContext(local),
    inContext(remote)
  );
  const reconciled = hydrateSession(
    /** @type {Partial<import('./session.js').Session>} */ (
      applyDeletedMedia(
        {
          ...merged,
          ...revMerged,
          ...mergeEvidencePhotos(base, local, remote),
        },
        [...(local.mediaTombstones || []), ...(remote.mediaTombstones || [])]
      )
    )
  );
  const changed = ['measures', 'measureConflicts', 'datum', 'workCondition', 'proSequence'].some(
    (key) => stablePhotoJson(reconciled[key]) !== stablePhotoJson(local[key])
  );
  return changed ? invalidateFrozenDocument(reconciled, 'measure_merge') : reconciled;
}
