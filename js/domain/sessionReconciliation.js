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
  'id',
  'sessionSchemaVersion',
  '__proto__',
  'constructor',
  'prototype',
]);

export function reconcileSessionRevision(base, local, remote) {
  if (local.id !== remote.id) throw new Error('Não é possível reconciliar cômodos diferentes.');
  const normalizePosition = (session) =>
    migrateWallPositionAxes(migrateWallFrontReferences(session));
  if (base) base = normalizePosition(base);
  local = normalizePosition(local);
  remote = normalizePosition(remote);
  const merged = mergeSessionBodies(local, remote).session;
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
  const expectedPosition = positionReferences(merged.proSequence);
  const inContext = (session) =>
    filterPositionMeasures(session, expectedPosition, removedMeasureIds);
  const revMerged = mergeMeasureRevisions(
    base && inContext(base),
    inContext(local),
    inContext(remote)
  );
  const reconciled = hydrateSession(
    applyDeletedMedia(
      {
        ...merged,
        ...revMerged,
        ...mergeEvidencePhotos(base, local, remote),
      },
      [...(local.mediaTombstones || []), ...(remote.mediaTombstones || [])]
    )
  );
  const changed = ['measures', 'measureConflicts', 'datum', 'workCondition', 'proSequence'].some(
    (key) => stablePhotoJson(reconciled[key]) !== stablePhotoJson(local[key])
  );
  return changed ? invalidateFrozenDocument(reconciled, 'measure_merge') : reconciled;
}
