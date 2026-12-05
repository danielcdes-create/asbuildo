// @ts-check
import { normalizeAttachments } from './session.js';
import { listWidePhotos } from './sessionPhotos.js';
import { buildFieldPhotoGuidance } from './fieldPhotoGuidance.js';

const HIGH_VALUE_KINDS = new Set(['opening', 'sink', 'position']);

function isCollected(entry) {
  return Boolean(
    entry &&
    (entry.status === 'ok' ||
      entry.status === 'recollect' ||
      entry.needsRecollect ||
      entry.asBuiltMm != null ||
      (typeof entry.pointFunction === 'string' && entry.pointFunction.trim()))
  );
}

/**
 * Produces an advisory photo-evidence review. Photos document the field state;
 * they never turn an estimate into a measurement or validate geometry.
 * Includes direct step attachments, bound wide photos, reusable evidencePhotoIds/evidenceLinks,
 * and vector overlay annotations bound to measureId (§23).
 * @param {any} session
 * @param {{id:string,title?:string,how?:string}[]} steps
 */
export function buildPhotoEvidenceCoverage(session, steps = []) {
  const dimensionsByStep = new Map();
  for (const dimension of Object.values(session?.photoDimensions || {})) {
    if (!dimension || dimension.deleted || !dimension.binding?.measureId) continue;
    if (!Object.keys(dimension.placementsByBaseId || {}).length) continue;
    const id = dimension.binding.measureId;
    dimensionsByStep.set(id, (dimensionsByStep.get(id) || 0) + 1);
  }
  const overlayBindingsByStep = new Map();
  for (const overlay of Object.values(session?.photoOverlays || {})) {
    for (const ann of Object.values(overlay?.annotations || {})) {
      if (!ann || ann.deleted || !ann.measureId) continue;
      overlayBindingsByStep.set(ann.measureId, (overlayBindingsByStep.get(ann.measureId) || 0) + 1);
    }
  }

  const rows = [];
  for (const step of steps) {
    const entry = session?.measures?.[step.id];
    if (!entry) continue;
    const attachments = normalizeAttachments(entry.attachments);
    const boundWide = listWidePhotos(session).filter((photo) => photo.stepId === step.id).length;
    const linkedReusableIds = new Set(
      [
        ...(Array.isArray(entry.evidencePhotoIds) ? entry.evidencePhotoIds : []),
        ...(Array.isArray(entry.evidenceLinks) ? entry.evidenceLinks.map((l) => l?.photoId) : []),
      ].filter(Boolean)
    );
    const overlayCount = overlayBindingsByStep.get(step.id) || 0;
    const photoCount =
      attachments.length + boundWide + linkedReusableIds.size + (overlayCount > 0 ? 1 : 0);
    const dimCount = (dimensionsByStep.get(step.id) || 0) + overlayCount;
    const plan = buildFieldPhotoGuidance({
      step,
      entry,
      attachmentCount: photoCount,
      dimensionCount: dimCount,
    });
    /** @type {'required'|'recommended'|'covered'|null} */
    let state = null;
    let detail = '';
    if (entry.status === 'unmeasured' && photoCount === 0) {
      state = 'required';
      detail = 'Restrição sem foto vinculada.';
    } else if (
      HIGH_VALUE_KINDS.has(plan.kind) &&
      isCollected(entry) &&
      photoCount < plan.recommendedCount
    ) {
      state = 'recommended';
      detail = photoCount
        ? `Cobertura parcial: ${photoCount}/${plan.recommendedCount} vistas.`
        : `Recomenda-se ${plan.recommendedCount} ${plan.recommendedCount === 1 ? 'vista' : 'vistas'}.`;
    } else if (photoCount >= plan.recommendedCount) {
      state = 'covered';
      detail = `${photoCount} ${photoCount === 1 ? 'foto vinculada' : 'fotos vinculadas'}`;
      const dimensions = dimensionsByStep.get(step.id) || 0;
      if (dimensions)
        detail += ` · ${dimensions} ${dimensions === 1 ? 'cota posicionada' : 'cotas posicionadas'}`;
      detail += '.';
    }
    if (state)
      rows.push({
        stepId: step.id,
        title: step.title || step.id,
        state,
        detail,
        photoCount,
        recommendedCount: plan.recommendedCount,
      });
  }
  const count = (state) => rows.filter((row) => row.state === state).length;
  return {
    rows,
    required: count('required'),
    recommended: count('recommended'),
    covered: count('covered'),
  };
}
