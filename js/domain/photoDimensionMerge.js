// @ts-check
/** Version vectors for independently editable photo entities. No wall-clock arbitration. */
const MAX_JSON_DEPTH = 64;
export function stablePhotoJson(value, depth = 0) {
  if (depth > MAX_JSON_DEPTH) return 'null';
  if (Array.isArray(value)) return `[${value.map((v) => stablePhotoJson(v, depth + 1)).join(',')}]`;
  if (value && typeof value === 'object')
    return `{${Object.keys(value)
      .filter(
        (k) => !['__proto__', 'constructor', 'prototype'].includes(k) && value[k] !== undefined
      )
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stablePhotoJson(value[k], depth + 1)}`)
      .join(',')}}`;
  return JSON.stringify(value);
}

export function nextPhotoVersion(previous, writerId, opId) {
  const vector = { ...(previous?.vector || {}) };
  vector[writerId] = (vector[writerId] || 0) + 1;
  return { vector, writerId, opId };
}

export function dominatesPhotoVersion(a, b) {
  const keys = new Set([...Object.keys(a?.vector || {}), ...Object.keys(b?.vector || {})]);
  return (
    [...keys].every((k) => (a?.vector?.[k] || 0) >= (b?.vector?.[k] || 0)) &&
    [...keys].some((k) => (a?.vector?.[k] || 0) > (b?.vector?.[k] || 0))
  );
}

export function mergePhotoEntities(left = {}, right = {}) {
  const entities = {},
    conflicts = {};
  for (const id of new Set([...Object.keys(left), ...Object.keys(right)])) {
    const a = left[id],
      b = right[id];
    if (!a || !b) {
      entities[id] = a || b;
      continue;
    }
    if (stablePhotoJson(a) === stablePhotoJson(b)) {
      entities[id] = a;
      continue;
    }
    // An ID is never undeleted: undo/recreate uses a fresh ID.
    const deleted = a.deleted || b.deleted;
    if (!deleted && dominatesPhotoVersion(a.version, b.version)) {
      entities[id] = a;
      continue;
    }
    if (!deleted && dominatesPhotoVersion(b.version, a.version)) {
      entities[id] = b;
      continue;
    }
    if (a.deleted && b.deleted && dominatesPhotoVersion(a.version, b.version)) {
      entities[id] = a;
      continue;
    }
    if (a.deleted && b.deleted && dominatesPhotoVersion(b.version, a.version)) {
      entities[id] = b;
      continue;
    }
    const variants = [a, b].sort((x, y) =>
      stablePhotoJson([x.version.writerId, x.version.opId, x]).localeCompare(
        stablePhotoJson([y.version.writerId, y.version.opId, y]),
        'en'
      )
    );
    entities[id] = deleted ? variants.find((v) => v.deleted) : variants[1];
    const key = `conflict_${id}_${variants.map((v) => v.version.opId).join('_')}`;
    conflicts[key] = { id: key, entityId: id, variants };
  }
  return { entities, conflicts };
}

export function mergeMeasurementPhotoState(a, b) {
  const photos = mergePhotoEntities(a.measurementPhotos, b.measurementPhotos);
  const dimensions = mergePhotoEntities(a.photoDimensions, b.photoDimensions);
  for (const [id, p] of Object.entries(photos.entities)) {
    const left = a.measurementPhotos?.[id],
      right = b.measurementPhotos?.[id];
    const removed = [
      ...new Set([...(left?.removedBaseIds || []), ...(right?.removedBaseIds || [])]),
    ].sort();
    if (!removed.length) continue;
    const baseIds = p.baseIds.filter((key) => !removed.includes(key));
    photos.entities[id] = {
      ...p,
      baseIds,
      removedBaseIds: removed,
      activeBaseId: baseIds.includes(p.activeBaseId) ? p.activeBaseId : p.originalAssetId,
    };
    for (const [did, d] of Object.entries(dimensions.entities))
      if (d.photoId === id)
        dimensions.entities[did] = {
          ...d,
          placementsByBaseId: Object.fromEntries(
            Object.entries(d.placementsByBaseId).filter(([key]) => !removed.includes(key))
          ),
        };
  }
  const assets = { ...(a.measurementPhotoAssets || {}) };
  for (const [id, asset] of Object.entries(b.measurementPhotoAssets || {})) {
    if (assets[id] && stablePhotoJson(assets[id]) !== stablePhotoJson(asset))
      throw new Error('ASSET_ID_CONFLICT');
    assets[id] = asset;
  }
  const conflicts = {
    ...a.photoDimensionConflicts,
    ...b.photoDimensionConflicts,
    ...photos.conflicts,
    ...dimensions.conflicts,
  };
  for (const [key, c] of Object.entries(conflicts)) {
    const entity = dimensions.entities[c.entityId] || photos.entities[c.entityId];
    if (entity && c.variants.every((v) => dominatesPhotoVersion(entity.version, v.version)))
      delete conflicts[key];
  }
  return {
    measurementPhotos: photos.entities,
    measurementPhotoAssets: assets,
    photoDimensions: dimensions.entities,
    photoDimensionConflicts: conflicts,
  };
}

export function resolvePhotoEntityConflict(session, conflictId, variantIndex, writerId) {
  const conflict = session.photoDimensionConflicts[conflictId];
  if (!conflict || ![0, 1].includes(variantIndex)) throw new Error('Conflito indisponível.');
  const chosen = conflict.variants[variantIndex];
  if (conflict.variants.some((v) => v.deleted) && !chosen.deleted)
    throw new Error('A exclusão é preservada. Use Recriar para obter outro ID.');
  const vector = {};
  for (const variant of conflict.variants)
    for (const [key, n] of Object.entries(variant.version.vector))
      vector[key] = Math.max(vector[key] || 0, n);
  const resolved = {
    ...chosen,
    version: nextPhotoVersion({ vector }, writerId, 'op_' + globalThis.crypto.randomUUID()),
  };
  const field = chosen.kind === 'linear' ? 'photoDimensions' : 'measurementPhotos';
  const conflicts = { ...session.photoDimensionConflicts };
  delete conflicts[conflictId];
  return {
    ...session,
    [field]: { ...session[field], [chosen.id]: resolved },
    photoDimensionConflicts: conflicts,
  };
}
