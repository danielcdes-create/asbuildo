// @ts-check
import { roundMm } from './consensus.js';
import { effectiveSafeMm } from './validationEngine.js';
import {
  homography,
  project,
  WALL_RECT,
  validateQuad,
  validateLens,
  correctLensPoint,
  uncorrectLensPoint,
} from './photoGeometry.js';
import { normalizeProjectState, projectMeasureId } from './surveyProjects.js';
/** Byte-free overlays. Coordinates always refer to the imported, oriented raster. */
import {
  isPhotoId,
  newPhotoId,
  photoContract,
  normalizePhotoVersion,
} from './measurementPhotos.js';
import {
  nextPhotoVersion,
  mergePhotoEntities,
  dominatesPhotoVersion,
  stablePhotoJson,
} from './photoDimensionMerge.js';

const clone = (v) => globalThis.structuredClone(v);
const record = (v) => v && typeof v === 'object' && !Array.isArray(v);
const unit = (v) => Number.isFinite(v) && v >= 0 && v <= 1;
const point = (p) => record(p) && unit(p.u) && unit(p.v);
export const IDENTITY_PHOTO_VIEW = Object.freeze({
  rotation: 0,
  flip: false,
  crop: { u: 0, v: 0, w: 1, h: 1 },
});

/** Four visual pairs plus a wall or project. Acceptance never writes millimetres. */
export function overlayReferenceReady(overlay) {
  const comparison = overlay?.comparison;
  return Boolean(
    overlay?.wallId &&
    Array.isArray(comparison?.sourcePoints) &&
    comparison.sourcePoints.length === 4 &&
    Array.isArray(comparison?.targetPoints) &&
    comparison.targetPoints.length === 4
  );
}

/** Drop acceptance when the wall, the alignment, the plane or the framing changes. */
export function withReferenceAcceptance(previous, next) {
  if (!previous || !next) return next;
  const same = (a, b) => stablePhotoJson(a ?? null) === stablePhotoJson(b ?? null);
  const geometryHeld =
    (next.wallId || null) === (previous.wallId || null) &&
    same(next.comparison, previous.comparison) &&
    same(next.calibration, previous.calibration) &&
    same(next.view, previous.view);
  if (!geometryHeld || (next.referenceAccepted && !overlayReferenceReady(next)))
    return { ...next, referenceAccepted: false };
  return next;
}

export function createPhotoOverlay(imageId, width, height, writerId) {
  return {
    id: imageId,
    width,
    height,
    wallId: null,
    view: clone(IDENTITY_PHOTO_VIEW),
    calibration: null,
    annotations: {},
    conflicts: {},
    referenceAccepted: false,
    version: nextPhotoVersion(null, writerId, newPhotoId('op')),
  };
}
export function normalizePhotoOverlays(raw = {}) {
  photoContract(record(raw) && Object.keys(raw).length <= 1800, 'photoOverlays');
  return Object.fromEntries(
    Object.entries(raw).map(([id, o]) => {
      photoContract(isPhotoId(id) && record(o) && o.id === id, 'overlay.id');
      photoContract(
        [o.width, o.height].every((n) => Number.isSafeInteger(n) && n > 0 && n <= 32000),
        'overlay.size'
      );
      photoContract(o.wallId === null || isPhotoId(o.wallId), 'overlay.wall');
      const c = o.view?.crop;
      photoContract(
        [0, 1, 2, 3].includes(o.view?.rotation) &&
          typeof o.view.flip === 'boolean' &&
          c &&
          [c.u, c.v, c.w, c.h].every(unit) &&
          c.w > 0 &&
          c.h > 0 &&
          c.u + c.w <= 1.00000001 &&
          c.v + c.h <= 1.00000001,
        'overlay.view'
      );
      photoContract(
        record(o.annotations) && Object.keys(o.annotations).length <= 500,
        'overlay.annotations'
      );
      for (const [aid, a] of Object.entries(o.annotations)) {
        photoContract(
          isPhotoId(aid) &&
            record(a) &&
            a.id === aid &&
            ['pin', 'arrow', 'box', 'text', 'dimension', 'polyline'].includes(a.kind),
          'annotation.kind'
        );
        photoContract(
          Array.isArray(a.points) &&
            a.points.length >= 1 &&
            a.points.length <= 30 &&
            a.points.every(point),
          'annotation.points'
        );
        photoContract(
          !['arrow', 'box', 'dimension'].includes(a.kind) || a.points.length === 2,
          'annotation.endpoints'
        );
        photoContract(
          typeof a.text === 'string' &&
            a.text.length <= 300 &&
            ['user', 'ai'].includes(a.source) &&
            typeof a.accepted === 'boolean',
          'annotation.content'
        );
        photoContract(a.wallId === null || isPhotoId(a.wallId), 'annotation.wall');
        photoContract(a.pointId == null || isPhotoId(a.pointId), 'annotation.pointId');
        photoContract(
          a.measureId == null ||
            (typeof a.measureId === 'string' && /^[A-Za-z0-9._:-]{1,160}$/.test(a.measureId)),
          'annotation.measureId'
        );
        photoContract(
          a.valueKind == null || ['asBuilt', 'conservative'].includes(a.valueKind),
          'annotation.valueKind'
        );
        normalizePhotoVersion(a.version);
      }
      if (o.library) {
        photoContract(
          ['favorite', 'cover', 'syncExcluded'].every((k) => typeof o.library[k] === 'boolean'),
          'overlay.library'
        );
        photoContract(
          o.library.previousImageId == null || isPhotoId(o.library.previousImageId),
          'overlay.library.previousImageId'
        );
      }
      validateLens(o.lens);
      if (o.tone)
        photoContract(
          ['exposure', 'shadows', 'highlights'].every(
            (key) =>
              Number.isFinite(o.tone[key]) && Math.abs(o.tone[key]) <= (key === 'exposure' ? 2 : 1)
          ),
          'overlay.tone'
        );
      if (o.comparison) {
        photoContract(isPhotoId(o.comparison.originalImageId), 'overlay.comparison');
        validateQuad(o.comparison.sourcePoints);
        validateQuad(o.comparison.targetPoints, false);
        photoContract(
          o.comparison.targetPoints.every((p) => Math.abs(p.u) <= 2 && Math.abs(p.v) <= 2),
          'overlay.comparison.bounds'
        );
        homography(o.comparison.sourcePoints, o.comparison.targetPoints);
      }

      if (o.calibration != null) {
        const k = o.calibration;
        const isPositiveTenthMm = (/** @type {unknown} */ n) =>
          typeof n === 'number' &&
          Number.isFinite(n) &&
          n > 0 &&
          n <= Number.MAX_SAFE_INTEGER &&
          Math.abs(n - roundMm(n)) < 1e-6;
        photoContract(
          ['baseline', 'wall-plane'].includes(k.kind) &&
            isPhotoId(k.wallId) &&
            isPhotoId(k.measureId) &&
            isPositiveTenthMm(k.lengthMm) &&
            (k.kind === 'baseline'
              ? point(k.a) && point(k.b)
              : isPhotoId(k.heightMeasureId) && isPositiveTenthMm(k.heightMm)),
          'overlay.calibration'
        );
        if (k.kind === 'wall-plane') {
          validateQuad(k.controls);
          const correctedControls = k.controls.map((q) =>
            correctLensPoint(q, o.lens, o.width, o.height)
          );
          homography(correctedControls, WALL_RECT);
        } else {
          const ca = correctLensPoint(k.a, o.lens, o.width, o.height);
          const cb = correctLensPoint(k.b, o.lens, o.width, o.height);
          photoContract(
            Math.hypot((ca.u - cb.u) * o.width, (ca.v - cb.v) * o.height) >= 4,
            'overlay.calibration.degenerate'
          );
        }
      }
      const rawConflicts = o.conflicts ?? {};
      photoContract(
        record(rawConflicts) && Object.keys(rawConflicts).length <= 1000,
        'overlay.conflicts'
      );
      for (const [cid, cEntry] of Object.entries(rawConflicts)) {
        photoContract(
          isPhotoId(cid) &&
            record(cEntry) &&
            isPhotoId(cEntry.entityId) &&
            Array.isArray(cEntry.variants) &&
            cEntry.variants.length === 2 &&
            cEntry.variants.every((v) => record(v) && normalizePhotoVersion(v.version)),
          'overlay.conflict.entry'
        );
      }
      return [
        id,
        {
          id,
          width: o.width,
          height: o.height,
          wallId: o.wallId,
          view: clone(o.view),
          ...(o.lens ? { lens: clone(o.lens) } : {}),
          ...(o.library ? { library: clone(o.library) } : {}),
          ...(o.tone ? { tone: clone(o.tone) } : {}),
          ...(o.comparison ? { comparison: clone(o.comparison) } : {}),
          calibration: clone(o.calibration),
          referenceAccepted: o.referenceAccepted === true,
          annotations: clone(o.annotations),
          conflicts: clone(o.conflicts || {}),
          version: normalizePhotoVersion(o.version),
        },
      ];
    })
  );
}

export function addOverlayAnnotation(overlay, kind, points, text, writerId, opts = {}) {
  const id = newPhotoId('ann');
  const annotation = {
    id,
    kind,
    points,
    text,
    wallId: overlay.wallId,
    pointId: opts.pointId ?? null,
    ...(opts.measureId ? { measureId: opts.measureId } : {}),
    ...(opts.valueKind ? { valueKind: opts.valueKind } : {}),
    source: 'user',
    accepted: true,
    deleted: false,
    version: nextPhotoVersion(null, writerId, newPhotoId('op')),
  };
  const next = { ...overlay, annotations: { ...overlay.annotations, [id]: annotation } };
  return normalizePhotoOverlays({ [next.id]: next })[next.id];
}

/**
 * Resolve o rótulo dinâmico de uma anotação vetorial vinculada a uma medição (§22).
 * Nunca infere milímetros a partir de pixels; atualiza automaticamente conforme a medição canônica.
 * @param {Record<string, any>|null|undefined} session
 * @param {Record<string, any>|null|undefined} annotation
 */
export function resolveOverlayAnnotationLabel(session, annotation) {
  if (!annotation || annotation.deleted) return '';
  if (!annotation.measureId) return annotation.text || '';
  const m = session?.measures?.[annotation.measureId];
  if (!m || m.notApplicable || m.needsRecollect) {
    return annotation.text ? `${annotation.text} (pendente)` : `${annotation.measureId} (pendente)`;
  }
  if (typeof m.pointFunction === 'string' && m.pointFunction.trim()) {
    return m.pointFunction === 'unidentified' ? 'Função n/d' : m.pointFunction;
  }
  const mm =
    annotation.valueKind === 'conservative'
      ? (effectiveSafeMm(m, annotation.measureId) ?? m.minMm ?? m.asBuiltMm)
      : m.asBuiltMm;
  if (typeof mm === 'number' && Number.isFinite(mm)) {
    return annotation.text ? `${annotation.text}: ${mm} mm` : `${mm} mm`;
  }
  return annotation.text || '';
}

/**
 * Identifica se uma imagem-base pertence aos croquis ilustrativos derivados por IA (§22.3).
 * @param {Record<string, any>|null|undefined} session
 * @param {string|null|undefined} imageId
 */
export function isIllustrativeAiSketchImage(session, imageId) {
  if (!imageId || !session) return false;
  if (String(imageId).startsWith('clar_')) return true;
  if ((session.clarifiedPhotos || []).some((p) => p && p.id === imageId)) return true;
  const asset = session.measurementPhotoAssets?.[imageId];
  const assetKind = asset?.kind || asset?.role;
  return Boolean(asset && assetKind && assetKind !== 'original');
}
export function mergePhotoOverlays(left = {}, right = {}) {
  const result = {};
  for (const id of new Set([...Object.keys(left), ...Object.keys(right)])) {
    const a = left[id],
      b = right[id];
    if (!a || !b) {
      result[id] = clone(a || b);
      continue;
    }
    photoContract(a.width === b.width && a.height === b.height, 'overlay.image_changed');
    const metadata = ({ annotations: _a, conflicts: _c, ...rest }) => rest;
    const meta = mergePhotoEntities({ [id]: metadata(a) }, { [id]: metadata(b) });
    if (
      stablePhotoJson({ ...metadata(a), version: null }) ===
      stablePhotoJson({ ...metadata(b), version: null })
    ) {
      meta.conflicts = {};
      const vector = { ...a.version.vector };
      for (const [key, n] of Object.entries(b.version.vector))
        vector[key] = Math.max(vector[key] || 0, n);
      meta.entities[id] = {
        ...meta.entities[id],
        version: { ...meta.entities[id].version, vector },
      };
    }
    const ann = mergePhotoEntities(a.annotations, b.annotations);
    // Explicit causal undo may restore an annotation. A stale device cannot.
    for (const aid of Object.keys(ann.entities)) {
      const x = a.annotations[aid],
        y = b.annotations[aid];
      if (!x || !y) continue;
      if (dominatesPhotoVersion(x.version, y.version)) ann.entities[aid] = x;
      else if (dominatesPhotoVersion(y.version, x.version)) ann.entities[aid] = y;
      else continue;
      for (const [cid, c] of Object.entries(ann.conflicts))
        if (c.entityId === aid) delete ann.conflicts[cid];
    }
    const conflicts = { ...a.conflicts, ...b.conflicts, ...meta.conflicts, ...ann.conflicts };
    for (const [cid, c] of Object.entries(conflicts)) {
      const entity = c.entityId === id ? meta.entities[id] : ann.entities[c.entityId];
      if (entity && c.variants.every((v) => dominatesPhotoVersion(entity.version, v.version)))
        delete conflicts[cid];
    }
    result[id] = { ...meta.entities[id], annotations: ann.entities, conflicts };
  }
  return normalizePhotoOverlays(result);
}

/** Undo issues newer revisions, including tombstones; old devices cannot resurrect a mark. */
export function restorePhotoOverlay(current, target, writerId) {
  const annotations = {};
  for (const id of new Set([
    ...Object.keys(current.annotations),
    ...Object.keys(target.annotations),
  ])) {
    const before = current.annotations[id],
      wanted = target.annotations[id];
    annotations[id] = {
      ...(wanted || before),
      deleted: wanted ? wanted.deleted : true,
      version: nextPhotoVersion(before?.version || wanted.version, writerId, newPhotoId('op')),
    };
  }
  return {
    ...clone(target),
    annotations,
    version: nextPhotoVersion(current.version, writerId, newPhotoId('op')),
  };
}

/** Return every visual edit to the immutable imported raster.
 * Library flags describe the photo in the collection, so they survive this reset.
 * Annotation tombstones receive newer versions to prevent an older device from
 * bringing marks back during a later merge. */
export function resetPhotoOverlay(current, writerId) {
  const pristine = createPhotoOverlay(current.id, current.width, current.height, writerId);
  if (current.library) pristine.library = clone(current.library);
  return restorePhotoOverlay(current, pristine, writerId);
}

/** Inverse visual transforms. Crop and orientation never rewrite stored points. */
export function photoToView(p, view) {
  const c = view.crop;
  let u = (p.u - c.u) / c.w,
    v = (p.v - c.v) / c.h;
  if (view.flip) u = 1 - u;
  for (let i = 0; i < view.rotation; i++) [u, v] = [1 - v, u];
  return { u, v };
}
export function viewToPhoto(p, view) {
  let { u, v } = p;
  for (let i = 0; i < view.rotation; i++) [u, v] = [v, 1 - u];
  if (view.flip) u = 1 - u;
  const c = view.crop;
  return { u: c.u + u * c.w, v: c.v + v * c.h };
}
export function cropPhotoView(overlay, a, b) {
  const corners = [a, b, { u: a.u, v: b.v }, { u: b.u, v: a.v }].map((p) =>
    viewToPhoto(p, overlay.view)
  );
  const u = Math.min(...corners.map((p) => p.u)),
    v = Math.min(...corners.map((p) => p.v));
  const w = Math.max(...corners.map((p) => p.u)) - u,
    h = Math.max(...corners.map((p) => p.v)) - v;
  photoContract(w * overlay.width >= 10 && h * overlay.height >= 10, 'crop.too_small');
  return { ...overlay, calibration: null, view: { ...overlay.view, crop: { u, v, w, h } } };
}
export function calibrateBaseline(overlay, a, b, wallId, measureId, lengthMm) {
  const next = {
    ...overlay,
    wallId,
    calibration: { kind: 'baseline', a, b, wallId, measureId, lengthMm },
  };
  return normalizePhotoOverlays({ [next.id]: next })[next.id];
}
/** Two controls only determine the measured baseline, never perspective or vertical scale.
 * Mandate: Y points up; no mm is inferred away from that baseline (2 px preview tolerance).
 */
export function photoPointToBaseline(overlay, p, previewWidth = overlay.width) {
  const k = overlay.calibration;
  if (!k || Object.keys(overlay.conflicts || {}).length) throw new Error('Foto sem escala válida.');
  if (k.kind === 'wall-plane') {
    const controls = k.controls.map((q) =>
      correctLensPoint(q, overlay.lens, overlay.width, overlay.height)
    );
    const q = project(
      homography(controls, WALL_RECT),
      correctLensPoint(p, overlay.lens, overlay.width, overlay.height)
    );
    if ([q.u, q.v].some((n) => n < -1e-8 || n > 1 + 1e-8))
      throw new Error('Ponto fora do plano calibrado da parede.');
    return { x: Math.round(q.u * k.lengthMm) || 0, y: Math.round(q.v * k.heightMm) || 0, z: 0 };
  }
  const a = correctLensPoint(k.a, overlay.lens, overlay.width, overlay.height),
    b = correctLensPoint(k.b, overlay.lens, overlay.width, overlay.height),
    q = correctLensPoint(p, overlay.lens, overlay.width, overlay.height);
  const dx = (b.u - a.u) * overlay.width,
    dy = (b.v - a.v) * overlay.height,
    px = (q.u - a.u) * overlay.width,
    py = (q.v - a.v) * overlay.height;
  const len = Math.hypot(dx, dy),
    t = (px * dx + py * dy) / (len * len);
  if (
    ((Math.abs(px * dy - py * dx) / len) * previewWidth) / overlay.width > 2 ||
    t < -1e-8 ||
    t > 1 + 1e-8
  )
    throw new Error(
      'Fora do rodapé calibrado: use anotação qualitativa ou calibre o plano com quatro cantos.'
    );
  return { x: Math.round(t * k.lengthMm) || 0, y: 0, z: 0 };
}
export function baselineToPhotoPoint(overlay, xMm, yMm = 0) {
  const k = overlay.calibration;
  if (!k || !Number.isFinite(xMm) || xMm < 0 || xMm > k.lengthMm)
    throw new Error('Coordenada fora da calibração.');
  if (k.kind === 'wall-plane') {
    if (!Number.isFinite(yMm) || yMm < 0 || yMm > k.heightMm)
      throw new Error('Altura fora do plano calibrado.');
    const controls = k.controls.map((q) =>
      correctLensPoint(q, overlay.lens, overlay.width, overlay.height)
    );
    return uncorrectLensPoint(
      project(homography(WALL_RECT, controls), { u: xMm / k.lengthMm, v: yMm / k.heightMm }),
      overlay.lens,
      overlay.width,
      overlay.height
    );
  }
  const t = xMm / k.lengthMm;
  const a = correctLensPoint(k.a, overlay.lens, overlay.width, overlay.height),
    b = correctLensPoint(k.b, overlay.lens, overlay.width, overlay.height);
  return uncorrectLensPoint(
    { u: a.u + t * (b.u - a.u), v: a.v + t * (b.v - a.v) },
    overlay.lens,
    overlay.width,
    overlay.height
  );
}

/** Session wall IDs (including stable catalogue measure IDs in Guiado/Lista). */
export function photoWallChoices(session) {
  const walls = (session.proSequence || []).filter((w) => w.kind === 'wall');
  const roomChoices = walls.length
    ? walls.map((w, i) => ({
        id: w.id,
        label: `P${i + 1}`,
        measureId: w.lengthMeasureId,
        heightMeasureId: w.heightMeasureId || 'pro_ceiling_height_default',
      }))
    : Array.from({ length: session.surveyScope?.quantities?.wall || 0 }, (_, i) => ({
        id: `wall_${i + 1}`,
        label: `P${i + 1}`,
        measureId: `wall_${i + 1}_length`,
        heightMeasureId: `ceiling_wall_mid_${i + 1}`,
      }));
  const targets = normalizeProjectState(session)
    .surveyProjects.filter((p) => p.kind !== 'room')
    .map((p) => ({
      id: `target_${p.id}`,
      label: `${p.name} · frente${p.archived ? ' (arquivado)' : ''}`,
      measureId: projectMeasureId(p, 'width_1'),
      heightMeasureId: projectMeasureId(p, 'height_1'),
    }));
  return [...targets, ...roomChoices];
}

export function resolveOverlayConflict(overlay, conflictId, index, writerId) {
  const conflict = overlay.conflicts[conflictId];
  if (!conflict || ![0, 1].includes(index)) throw new Error('Conflito indisponível.');
  const chosen = conflict.variants[index],
    vector = {};
  for (const variant of conflict.variants)
    for (const [key, n] of Object.entries(variant.version.vector))
      vector[key] = Math.max(vector[key] || 0, n);
  const resolved = { ...chosen, version: nextPhotoVersion({ vector }, writerId, newPhotoId('op')) };
  const conflicts = { ...overlay.conflicts };
  delete conflicts[conflictId];
  const next =
    conflict.entityId === overlay.id
      ? { ...overlay, ...resolved, annotations: overlay.annotations, conflicts }
      : { ...overlay, annotations: { ...overlay.annotations, [chosen.id]: resolved }, conflicts };
  return normalizePhotoOverlays({ [next.id]: next })[next.id];
}

export function calibrateWallPlane(
  overlay,
  controls,
  wallId,
  measureId,
  lengthMm,
  heightMeasureId,
  heightMm
) {
  const next = {
    ...overlay,
    wallId,
    calibration: {
      kind: 'wall-plane',
      controls,
      wallId,
      measureId,
      lengthMm,
      heightMeasureId,
      heightMm,
    },
  };
  return normalizePhotoOverlays({ [next.id]: next })[next.id];
}
export function calibrationIsCurrent(overlay, session) {
  const k = overlay.calibration;
  if (!k || Object.keys(overlay.conflicts || {}).length) return false;
  const ids = [k.measureId, ...(k.kind === 'wall-plane' ? [k.heightMeasureId] : [])];
  if (
    ids.some((id) => {
      const m = session.measures?.[id];
      return !m || m.needsRecollect || m.notApplicable || (m.status && m.status !== 'ok');
    })
  )
    return false;
  const lenAsBuilt = session.measures?.[k.measureId]?.asBuiltMm;
  const hgtAsBuilt = k.kind === 'wall-plane' ? session.measures?.[k.heightMeasureId]?.asBuiltMm : 0;
  return (
    typeof lenAsBuilt === 'number' &&
    Number.isFinite(lenAsBuilt) &&
    Math.abs(lenAsBuilt - k.lengthMm) < 0.05 &&
    (k.kind !== 'wall-plane' ||
      (typeof hgtAsBuilt === 'number' &&
        Number.isFinite(hgtAsBuilt) &&
        Math.abs(hgtAsBuilt - k.heightMm) < 0.05)) &&
    !Object.values(session.measureConflicts || {}).some((c) => ids.includes(c.measureId))
  );
}
