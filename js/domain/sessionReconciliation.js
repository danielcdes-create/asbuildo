import { applyDeletedMedia } from './sessionFile.js';
import { mergeEvidencePhotos } from './evidencePhotoMerge.js';
import { mergeSessionBodies } from './sessionMerge.js';
import { mergeMeasureRevisions } from './measureConflicts.js';
import { stablePhotoJson } from './photoDimensionMerge.js';
import { hydrateSession } from './session.js';
export function reconcileSessionRevision(base, local, remote) {
  if (local.id !== remote.id) throw new Error('Não é possível reconciliar cômodos diferentes.');
  const merged = mergeSessionBodies(local, remote).session;
  for (const key of Object.keys(local)) {
    if (
      [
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
      ].includes(key)
    )
      continue;
    if (
      base &&
      stablePhotoJson(local[key]) !== stablePhotoJson(base[key]) &&
      stablePhotoJson(remote[key]) === stablePhotoJson(base[key])
    )
      merged[key] = local[key];
  }
  return hydrateSession(applyDeletedMedia({
    ...merged,
    ...mergeMeasureRevisions(base, local, remote),
    ...mergeEvidencePhotos(base, local, remote),
  }, [...(local.mediaTombstones || []), ...(remote.mediaTombstones || [])]));
}
