// @ts-check
import {
  isPhotoId,
  newPhotoId,
  normalizePhotoVersion,
  photoContract,
} from './measurementPhotos.js';
import {
  nextPhotoVersion,
  mergePhotoEntities,
  dominatesPhotoVersion,
} from './photoDimensionMerge.js';
import {
  photoPointToBaseline,
  baselineToPhotoPoint,
  calibrationIsCurrent,
} from './photoOverlay.js';
/** Canonical wall-local observations, separate from normalized photo coordinates.
 * Photo observations remain unaccepted estimates and never enter cutting calculations. */
export function normalizeSurveyPoints(raw = {}) {
  photoContract(
    raw && typeof raw === 'object' && !Array.isArray(raw) && Object.keys(raw).length <= 10000,
    'surveyPoints'
  );
  return Object.fromEntries(
    Object.entries(raw).map(([id, p]) => {
      photoContract(
        isPhotoId(id) &&
          p?.id === id &&
          isPhotoId(p.wallId) &&
          [p.x, p.y, p.z].every(Number.isSafeInteger),
        'surveyPoint'
      );
      photoContract(
        p.source === 'photo' &&
          p.accepted === false &&
          typeof p.deleted === 'boolean' &&
          isPhotoId(p.imageId),
        'surveyPoint.source'
      );
      return [
        id,
        {
          id,
          wallId: p.wallId,
          x: p.x,
          y: p.y,
          z: p.z,
          source: 'photo',
          accepted: false,
          deleted: p.deleted,
          imageId: p.imageId,
          version: normalizePhotoVersion(p.version),
        },
      ];
    })
  );
}
export function observePhotoPoint(
  session,
  overlay,
  p,
  writerId,
  { pointId = null, previewWidth = overlay.width } = {}
) {
  const k = overlay.calibration;
  if (!calibrationIsCurrent(overlay, session))
    throw new Error('Recalibre a foto com a medida atual.');
  const local = photoPointToBaseline(overlay, p, previewWidth),
    points = normalizeSurveyPoints(session.surveyPoints);
  const existing = pointId
    ? points[pointId]
    : Object.values(points).find(
        (q) =>
          !q.deleted &&
          q.wallId === k.wallId &&
          Math.hypot(q.x - local.x, q.y - local.y, q.z - local.z) <= 2
      );
  if (pointId && (!existing || existing.wallId !== k.wallId))
    throw new Error('Ponto não pertence à parede calibrada.');
  const id = existing?.id || newPhotoId('point');
  points[id] = {
    id,
    wallId: k.wallId,
    ...local,
    imageId: overlay.id,
    source: 'photo',
    accepted: false,
    deleted: false,
    version: nextPhotoVersion(existing?.version, writerId, newPhotoId('op')),
  };
  return { pointId: id, surveyPoints: normalizeSurveyPoints(points) };
}
export function projectSurveyPoints(overlay, session, { forExport = false } = {}) {
  const conflicted = new Set(
    Object.values(session.surveyPointConflicts || {}).map((c) => c.entityId)
  );
  if (
    forExport &&
    Object.values(overlay.annotations).some((a) => !a.deleted && conflicted.has(a.pointId))
  )
    throw new Error('Resolva o conflito do ponto antes de exportar.');
  const k = overlay.calibration;
  if (!calibrationIsCurrent(overlay, session)) return overlay;
  const annotations = Object.fromEntries(
    Object.entries(overlay.annotations).map(([id, a]) => {
      const p = session.surveyPoints?.[a.pointId];
      if (conflicted.has(a.pointId)) return [id, { ...a, text: 'CONFLITO — revisar ponto' }];
      if (
        !p ||
        p.deleted ||
        p.wallId !== k.wallId ||
        (k.kind === 'wall-plane' ? p.y < 0 || p.y > k.heightMm : p.y !== 0) ||
        p.z !== 0 ||
        p.x < 0 ||
        p.x > k.lengthMm
      )
        return [id, a];
      return [id, { ...a, points: [baselineToPhotoPoint(overlay, p.x, p.y)] }];
    })
  );
  return { ...overlay, annotations };
}
export function mergeSurveyPoints(a, b) {
  const merged = mergePhotoEntities(a.surveyPoints, b.surveyPoints);
  const conflicts = { ...a.surveyPointConflicts, ...b.surveyPointConflicts, ...merged.conflicts };
  for (const id of Object.keys(merged.entities)) {
    const x = a.surveyPoints?.[id],
      y = b.surveyPoints?.[id];
    if (x && y) {
      if (dominatesPhotoVersion(x.version, y.version)) merged.entities[id] = x;
      else if (dominatesPhotoVersion(y.version, x.version)) merged.entities[id] = y;
    }
  }
  for (const [id, c] of Object.entries(conflicts))
    if (
      c.variants.every((v) =>
        dominatesPhotoVersion(merged.entities[c.entityId]?.version, v.version)
      )
    )
      delete conflicts[id];
  return { surveyPoints: normalizeSurveyPoints(merged.entities), surveyPointConflicts: conflicts };
}

export function normalizeSurveyPointConflicts(raw = {}) {
  photoContract(
    raw && typeof raw === 'object' && !Array.isArray(raw) && Object.keys(raw).length <= 1000,
    'surveyPointConflicts'
  );
  return Object.fromEntries(
    Object.entries(raw).map(([id, c]) => {
      photoContract(
        isPhotoId(id) &&
          c?.id === id &&
          isPhotoId(c.entityId) &&
          Array.isArray(c.variants) &&
          c.variants.length === 2,
        'surveyPointConflict'
      );
      const variants = c.variants.map(
        (p) => normalizeSurveyPoints({ [c.entityId]: p })[c.entityId]
      );
      return [id, { id, entityId: c.entityId, variants }];
    })
  );
}
export function resolveSurveyPointConflict(session, id, index, writerId) {
  const c = normalizeSurveyPointConflicts(session.surveyPointConflicts)[id];
  if (!c || ![0, 1].includes(index)) throw new Error('Conflito indisponível.');
  const vector = {};
  for (const v of c.variants)
    for (const [key, n] of Object.entries(v.version.vector))
      vector[key] = Math.max(vector[key] || 0, n);
  const point = {
    ...c.variants[index],
    version: nextPhotoVersion({ vector }, writerId, newPhotoId('op')),
  };
  const conflicts = { ...session.surveyPointConflicts };
  delete conflicts[id];
  return {
    surveyPoints: { ...session.surveyPoints, [point.id]: point },
    surveyPointConflicts: conflicts,
  };
}
