// @ts-check
/** Shared, byte-free schema for collection photos. Invalid input is rejected, never truncated. */
import { resolveCanonicalMeasureId } from './measureIds.js';

export const MEASUREMENT_MEDIA_KINDS = Object.freeze({
  original: 'measurementOriginal',
  imagine: 'measurementImagine',
});
export const MAX_MEASUREMENT_IMAGE_BYTES = 16 * 1024 * 1024;
export const PHOTO_LIMITS = Object.freeze({
  photos: 600,
  assets: 1800,
  dimensions: 30000,
  perPhoto: 50,
  derivatives: 2,
  caption: 200,
});
export const isPhotoId = (value) =>
  typeof value === 'string' &&
  /^[A-Za-z0-9._:-]{1,160}$/.test(value) &&
  !['__proto__', 'constructor', 'prototype'].includes(value);
export const newPhotoId = (prefix) => `${prefix}_${globalThis.crypto.randomUUID()}`;
const record = (v) =>
  v &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(v));
const utc = (v) =>
  typeof v === 'string' &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) &&
  Number.isFinite(Date.parse(v));
export function photoContract(condition, path) {
  if (!condition)
    throw Object.assign(new Error(`Contrato de fotos inválido: ${path}`), {
      code: 'INVALID_MEASUREMENT_PHOTO',
      findings: [{ path, code: 'invalid_photo_contract' }],
    });
}
function text(v, max, path) {
  photoContract(typeof v === 'string' && v.length <= max, path);
  return v;
}
function id(v, path) {
  photoContract(isPhotoId(v), path);
  return v;
}
function date(v, path) {
  photoContract(utc(v), path);
  return v;
}
export function normalizePhotoVersion(v) {
  photoContract(record(v) && record(v.vector), 'version');
  const vector = {};
  photoContract(Object.keys(v.vector).length <= 64, 'version.vector.limit');
  for (const [key, n] of Object.entries(v.vector)) {
    id(key, 'version.device');
    photoContract(Number.isSafeInteger(n) && n > 0, 'version.counter');
    vector[key] = n;
  }
  photoContract(vector[v.writerId] > 0, 'version.writer');
  return { vector, writerId: id(v.writerId, 'writerId'), opId: id(v.opId, 'opId') };
}
export function normalizePhotoPlacement(v) {
  photoContract(record(v), 'placement');
  const point = (p) => {
    photoContract(
      record(p) &&
        [p.u, p.v].every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1),
      'point'
    );
    return { u: p.u, v: p.v };
  };
  photoContract(
    typeof v.offsetN === 'number' && Number.isFinite(v.offsetN) && Math.abs(v.offsetN) <= 1,
    'offsetN'
  );
  return {
    a: point(v.a),
    b: point(v.b),
    offsetN: v.offsetN,
    labelPosition: v.labelPosition == null ? null : point(v.labelPosition),
    confirmed: v.confirmed === true,
    confirmedAt: v.confirmed === true ? date(v.confirmedAt, 'confirmedAt') : null,
    bindingFingerprint: text(v.bindingFingerprint || '', 4000, 'bindingFingerprint'),
  };
}
function map(raw, max, normalize) {
  if (raw == null) return {};
  photoContract(record(raw) && Object.keys(raw).length <= max, 'map');
  return Object.fromEntries(
    Object.entries(raw).map(([key, v]) => {
      id(key, 'map.id');
      photoContract(record(v) && v.id === key, 'map.identity');
      return [key, normalize(v)];
    })
  );
}
function removedBases(value, original, bases) {
  photoContract(
    Array.isArray(value) &&
      value.length <= 1800 &&
      value.every((key) => isPhotoId(key) && key !== original && !bases.includes(key)),
    'removedBaseIds'
  );
  return [...new Set(value)].sort();
}
function photo(v) {
  photoContract(
    Array.isArray(v.baseIds) &&
      v.baseIds.length >= 1 &&
      v.baseIds.length <= 3 &&
      new Set(v.baseIds).size === v.baseIds.length,
    'baseIds'
  );
  v.baseIds.forEach((k) => id(k, 'baseId'));
  photoContract(
    v.baseIds.includes(v.originalAssetId) && v.baseIds.includes(v.activeBaseId),
    'photo.base'
  );
  return {
    id: v.id,
    ownerStepId: resolveCanonicalMeasureId(id(v.ownerStepId, 'ownerStepId')),
    relatedElementId: v.relatedElementId == null ? null : id(v.relatedElementId, 'element'),
    relatedWallId: v.relatedWallId == null ? null : id(v.relatedWallId, 'wall'),
    originalAssetId: id(v.originalAssetId, 'originalAssetId'),
    activeBaseId: id(v.activeBaseId, 'activeBaseId'),
    baseIds: [...v.baseIds],
    ...(v.removedBaseIds
      ? { removedBaseIds: removedBases(v.removedBaseIds, v.originalAssetId, v.baseIds) }
      : {}),
    caption: text(v.caption || '', 200, 'caption'),
    createdAt: date(v.createdAt, 'createdAt'),
    version: normalizePhotoVersion(v.version),
    deleted: v.deleted === true,
  };
}
export function normalizeMeasurementAsset(v) {
  photoContract(
    ['original', 'imagine'].includes(v.kind) &&
      ['image/jpeg', 'image/png', 'image/webp'].includes(v.mime),
    'asset.kind/mime'
  );
  photoContract(
    [v.width, v.height, v.byteLength].every((n) => Number.isSafeInteger(n) && n > 0) &&
      v.width * v.height <= 16000000 &&
      v.byteLength <= MAX_MEASUREMENT_IMAGE_BYTES,
    'asset.size'
  );
  photoContract(typeof v.sha256 === 'string' && /^[a-f0-9]{64}$/.test(v.sha256), 'asset.sha256');
  const result = {
    id: v.id,
    photoId: id(v.photoId, 'photoId'),
    kind: v.kind,
    mime: v.mime,
    width: v.width,
    height: v.height,
    byteLength: v.byteLength,
    sha256: v.sha256,
    createdAt: date(v.createdAt, 'createdAt'),
  };
  if (v.kind === 'imagine') {
    const g = v.generation;
    photoContract(
      record(g) && g.provider === 'xai' && /^[a-f0-9]{64}$/.test(g.sourceSha256),
      'generation'
    );
    result.generation = {
      requestId: id(g.requestId, 'requestId'),
      sourceAssetId: id(g.sourceAssetId, 'sourceAssetId'),
      sourceSha256: g.sourceSha256,
      provider: 'xai',
      modelRequested: text(g.modelRequested, 100, 'model'),
      modelReturned: g.modelReturned == null ? null : text(g.modelReturned, 100, 'model'),
      promptVersion: 'measurement-line-drawing-v1',
    };
  }
  return result;
}
function dimension(v) {
  photoContract(
    v.kind === 'linear' && record(v.binding) && ['asBuilt', 'safe'].includes(v.binding.valueKind),
    'dimension.binding'
  );
  photoContract(
    record(v.placementsByBaseId) && Object.keys(v.placementsByBaseId).length <= 3,
    'placements'
  );
  const placementsByBaseId = Object.fromEntries(
    Object.entries(v.placementsByBaseId).map(([k, p]) => [
      id(k, 'baseId'),
      normalizePhotoPlacement(p),
    ])
  );
  let validationSnapshot;
  if (v.validationSnapshot) {
    const snapshot = v.validationSnapshot;
    photoContract(
      typeof snapshot.valueMm === 'number' && Number.isFinite(snapshot.valueMm),
      'snapshot.valueMm'
    );
    validationSnapshot = {
      measureId: resolveCanonicalMeasureId(id(snapshot.measureId, 'snapshot.measureId')),
      valueKind: v.binding.valueKind,
      valueMm: snapshot.valueMm,
      face: ['int', 'ext'].includes(snapshot.face) ? snapshot.face : null,
      spreadAccepted: snapshot.spreadAccepted === true,
      capturedAt: date(snapshot.capturedAt, 'snapshot.capturedAt'),
      measureFingerprint: text(snapshot.measureFingerprint || '', 5000, 'snapshot.fingerprint'),
    };
  }
  return {
    ...(validationSnapshot ? { validationSnapshot } : {}),
    id: v.id,
    photoId: id(v.photoId, 'photoId'),
    kind: 'linear',
    binding: {
      measureId: resolveCanonicalMeasureId(id(v.binding.measureId, 'measureId')),
      valueKind: v.binding.valueKind,
    },
    labelMode: 'value-and-unit',
    placementsByBaseId,
    style: { color: '#FFD400', strokeWidthN: 0.002, textSizeN: 0.018 },
    createdAt: date(v.createdAt, 'createdAt'),
    updatedAt: date(v.updatedAt, 'updatedAt'),
    version: normalizePhotoVersion(v.version),
    deleted: v.deleted === true,
  };
}
export function normalizeMeasurementPhotoState(session) {
  const measurementPhotos = map(session.measurementPhotos, PHOTO_LIMITS.photos, photo);
  const measurementPhotoAssets = map(
    session.measurementPhotoAssets,
    PHOTO_LIMITS.assets,
    normalizeMeasurementAsset
  );
  const photoDimensions = map(session.photoDimensions, PHOTO_LIMITS.dimensions, dimension);
  for (const p of Object.values(measurementPhotos)) {
    const original = measurementPhotoAssets[p.originalAssetId];
    photoContract(original?.kind === 'original', 'photo.original.kind');
    for (const key of p.baseIds) {
      photoContract(measurementPhotoAssets[key]?.photoId === p.id, 'photo.asset.reference');
      const asset = measurementPhotoAssets[key];
      if (key !== p.originalAssetId)
        photoContract(
          asset.kind === 'imagine' &&
            asset.generation?.sourceAssetId === original.id &&
            asset.generation?.sourceSha256 === original.sha256,
          'photo.parent.reference'
        );
    }
  }
  const counts = {};
  for (const d of Object.values(photoDimensions)) {
    const p = measurementPhotos[d.photoId];
    photoContract(p, 'dimension.photo.reference');
    for (const baseId of Object.keys(d.placementsByBaseId))
      photoContract(p.baseIds.includes(baseId), 'dimension.base.reference');
    if (!d.deleted) counts[d.photoId] = (counts[d.photoId] || 0) + 1;
  }
  photoContract(
    Object.values(counts).every((n) => n <= 50),
    'dimensions.limit'
  );
  const photoDimensionConflicts = {};
  for (const [key, c] of Object.entries(session.photoDimensionConflicts || {})) {
    photoContract(
      /^[A-Za-z0-9._:-]{1,600}$/.test(key) &&
        !['__proto__', 'constructor', 'prototype'].includes(key) &&
        record(c) &&
        Array.isArray(c.variants) &&
        c.variants.length === 2,
      'conflict'
    );
    photoDimensionConflicts[key] = {
      id: key,
      entityId: id(c.entityId, 'conflict.entityId'),
      variants: c.variants.map((v) => (v.kind === 'linear' ? dimension(v) : photo(v))),
    };
  }
  return { measurementPhotos, measurementPhotoAssets, photoDimensions, photoDimensionConflicts };
}

export function hasMeasurementData(session) {
  return (
    Object.keys(session?.measurementPhotos || {}).length > 0 ||
    Object.keys(session?.measureConflicts || {}).length > 0 ||
    Object.values(session?.measures || {}).some((e) => e.acquisition != null)
  );
}

/**
 * Reatribui uma foto de etapa (`measurementPhoto`) para outra etapa válida da sessão,
 * transferindo a referência em `measures[stepId].attachments` e atualizando `ownerStepId` e `caption`.
 * @param {any} session
 * @param {string} photoId
 * @param {string} targetStepId
 * @param {{ caption?: string, writerId?: string }} [opts]
 */
export function reassignMeasurementPhotoStep(session, photoId, targetStepId, opts = {}) {
  const existingPhoto = session?.measurementPhotos?.[photoId];
  if (!existingPhoto || existingPhoto.deleted) throw new Error('Foto removida.');
  const nextOwnerId = resolveCanonicalMeasureId(id(targetStepId, 'ownerStepId'));
  if (nextOwnerId === existingPhoto.ownerStepId && !opts.caption) return session;
  const oldOwnerId = existingPhoto.ownerStepId;
  const writerId = id(opts.writerId || existingPhoto.version?.writerId || 'dev_local', 'writerId');
  const opId = newPhotoId('op');
  const nextVector = {
    ...(existingPhoto.version?.vector || {}),
    [writerId]: (existingPhoto.version?.vector?.[writerId] || 0) + 1,
  };
  const nextCaption =
    typeof opts.caption === 'string' && opts.caption.trim()
      ? text(opts.caption.trim().slice(0, PHOTO_LIMITS.caption), PHOTO_LIMITS.caption, 'caption')
      : existingPhoto.caption;
  const updatedPhoto = {
    ...existingPhoto,
    ownerStepId: nextOwnerId,
    caption: nextCaption,
    version: { vector: nextVector, writerId, opId },
  };

  const measures = { ...(session.measures || {}) };
  let movedAtt = null;
  if (oldOwnerId !== nextOwnerId && measures[oldOwnerId]) {
    const oldList = Array.isArray(measures[oldOwnerId].attachments)
      ? measures[oldOwnerId].attachments
      : [];
    const remaining = [];
    for (const att of oldList) {
      if (att && att.measurementPhotoId === photoId) movedAtt = att;
      else remaining.push(att);
    }
    measures[oldOwnerId] = { ...measures[oldOwnerId], attachments: remaining };
  }
  if (oldOwnerId !== nextOwnerId) {
    const targetPrev = measures[nextOwnerId] || {
      id: nextOwnerId,
      reading1: null,
      reading2: null,
      reading3: null,
      minMm: null,
      maxMm: null,
      meanMm: null,
      medianMm: null,
      asBuiltMm: null,
      safeMm: null,
      finalMm: null,
      designMm: null,
      designFace: null,
      spreadMm: null,
      usedMedianForOutlier: false,
      needsRecollect: false,
      notApplicable: false,
      status: 'pending',
      notes: '',
      customLabel: null,
      face: null,
      instrument: null,
      attachments: [],
      updatedAt: new Date().toISOString(),
    };
    const nextList = Array.isArray(targetPrev.attachments) ? [...targetPrev.attachments] : [];
    if (!nextList.some((att) => att && att.measurementPhotoId === photoId)) {
      if (nextList.length >= 6) throw new Error('Limite de seis fotos na etapa de destino.');
      nextList.push(
        movedAtt || {
          id: `att_${photoId}`,
          measurementPhotoId: photoId,
          fileName: nextCaption || 'foto.jpg',
          addedAt: existingPhoto.createdAt,
        }
      );
    }
    measures[nextOwnerId] = { ...targetPrev, id: nextOwnerId, attachments: nextList };
  }

  // Remove cotas não confirmadas que haviam sido pré-vinculadas automaticamente à etapa antiga
  const nextPhotoDims = { ...(session.photoDimensions || {}) };
  if (oldOwnerId !== nextOwnerId) {
    for (const [dimId, dim] of Object.entries(nextPhotoDims)) {
      if (!dim || dim.deleted || dim.photoId !== photoId) continue;
      if (dim.binding?.measureId !== oldOwnerId) continue;
      const anyConfirmed = Object.values(dim.placementsByBaseId || {}).some(
        (pl) => pl && pl.confirmed === true
      );
      if (!anyConfirmed) {
        const dOp = newPhotoId('op');
        const dVec = {
          ...(dim.version?.vector || {}),
          [writerId]: (dim.version?.vector?.[writerId] || 0) + 1,
        };
        nextPhotoDims[dimId] = {
          ...dim,
          deleted: true,
          version: { vector: dVec, writerId, opId: dOp },
        };
      }
    }
  }

  return {
    ...session,
    measures,
    photoDimensions: nextPhotoDims,
    measurementPhotos: {
      ...(session.measurementPhotos || {}),
      [photoId]: updatedPhoto,
    },
  };
}
