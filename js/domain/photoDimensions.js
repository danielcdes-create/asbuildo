// @ts-check
/** Numeric labels always resolve against the current validated measure, never pixels. */
import { resolveCanonicalMeasureId, allowsSignedMeasure } from './measureIds.js';
import { getMeasureSteps } from './guide.js';
import { stepsFromProSequence, isProPositionalCatalogId, measureIdsOfItem } from './proSequence.js';
import { stepsFromSpatialLayout } from './spatialLayout.js';
import { allFocusedProjectSteps, projectSteps } from './surveyProjects.js';
import { getMeasureRole } from './dimensions.js';
import { formatLinear } from './units.js';
import {
  newPhotoId,
  normalizePhotoPlacement,
  normalizeMeasurementPhotoState,
} from './measurementPhotos.js';
import { nextPhotoVersion, stablePhotoJson } from './photoDimensionMerge.js';
import { effectiveSafeMm } from './validationEngine.js';

function pushUniqueMeasureSteps(out, seen, steps) {
  for (const step of steps || []) {
    if (!step || seen.has(step.id) || step.kind !== 'measure' || step.unit !== 'mm') continue;
    seen.add(step.id);
    out.push(step);
  }
}

function sessionHasProWall(session) {
  return (
    Array.isArray(session?.proSequence) &&
    session.proSequence.some((it) => it && it.kind === 'wall')
  );
}

/** Linear mm steps of the whole session: focused projects, room catalog, Pro sequence. */
export function dimensionMeasureCatalog(session) {
  const out = [];
  const seen = new Set();
  pushUniqueMeasureSteps(out, seen, allFocusedProjectSteps(session));
  const base = getMeasureSteps(session.surveyScope);
  const hasWall = sessionHasProWall(session);
  pushUniqueMeasureSteps(
    out,
    seen,
    base.filter((step) => {
      if (!isProPositionalCatalogId(step.id)) return true;
      return !hasWall && Boolean(session?.measures?.[step.id]);
    })
  );
  pushUniqueMeasureSteps(out, seen, stepsFromProSequence(session));
  pushUniqueMeasureSteps(out, seen, stepsFromSpatialLayout(session));
  return out;
}
export function resolveDimensionBinding(session, binding) {
  const measureId = resolveCanonicalMeasureId(binding?.measureId || '');
  const entry = session?.measures?.[measureId];
  const step = dimensionMeasureCatalog(session).find((s) => s.id === measureId);
  const unavailable = (reason) => ({
    ok: false,
    measureId,
    reason,
    title: step?.title || measureId,
  });
  if (Object.values(session.measureConflicts || {}).some((c) => c.measureId === measureId))
    return unavailable('Escolha uma revisão completa no conflito de medida.');
  if (!step || step.unit !== 'mm')
    return unavailable('Medida removida, desativada ou sem classificação linear.');
  if (
    !entry ||
    entry.status !== 'ok' ||
    entry.needsRecollect ||
    entry.notApplicable ||
    entry.measureLater
  )
    return unavailable('Valide ou recolete esta medida.');
  if (typeof entry.asBuiltMm !== 'number' || !Number.isFinite(entry.asBuiltMm))
    return unavailable('A medida não possui valor as-built validado.');
  if (!['asBuilt', 'safe'].includes(binding.valueKind))
    return unavailable('Tipo de valor indisponível.');
  const safeResolved = effectiveSafeMm(entry, measureId);
  const valueMm = binding.valueKind === 'safe' ? (safeResolved ?? entry.safeMm) : entry.asBuiltMm;
  const role = getMeasureRole(measureId);
  const signed = allowsSignedMeasure(measureId);
  const zeroAllowed = signed || ['position', 'gap', 'offset', 'clearance'].includes(role.role);
  if (
    typeof valueMm !== 'number' ||
    !Number.isFinite(valueMm) ||
    (!signed && valueMm < 0) ||
    (!zeroAllowed && valueMm === 0)
  )
    return unavailable('Valor incompatível com esta grandeza.');
  const physicalFingerprint = stablePhotoJson({
    measureId,
    valueKind: binding.valueKind,
    face: entry.face,
    hostWallId: entry.hostWallId || null,
    role,
    reference: entry.acquisition?.samples?.map((s) => s.reference) || null,
    datum: session.datum || null,
  });
  const label = `${signed ? 'Δ ' : ''}${formatLinear(valueMm, session.settings)}${binding.valueKind === 'safe' ? ' · seguro' : ''}${entry.spreadAccepted ? ' · ressalva' : ''}`;
  return {
    ok: true,
    measureId,
    valueMm,
    label,
    title: entry.customLabel || step.title,
    physicalFingerprint,
    measureFingerprint: stablePhotoJson({
      physicalFingerprint,
      valueMm,
      spreadAccepted: !!entry.spreadAccepted,
    }),
    face: entry.face,
    spreadAccepted: !!entry.spreadAccepted,
  };
}
export function dimensionPresentation(session, dimension, baseId) {
  const binding = resolveDimensionBinding(session, dimension.binding);
  const placement = dimension.placementsByBaseId[baseId];
  const conflict = Object.values(session.photoDimensionConflicts || {}).some(
    (c) => c.entityId === dimension.id || c.entityId === dimension.photoId
  );
  const confirmed =
    binding.ok &&
    placement?.confirmed &&
    placement.bindingFingerprint === binding.physicalFingerprint;
  return {
    binding,
    placement,
    exportable: !dimension.deleted && binding.ok && confirmed && !conflict,
    state: conflict
      ? 'Revisar conflito'
      : !binding.ok
        ? 'Medida indisponível'
        : confirmed
          ? 'Confirmada'
          : 'Posicionar',
  };
}
/**
 * @param {any} session
 * @param {any} binding
 * @param {string | null} [photoId]
 * @param {string | null} [baseId]
 */
export function initialDimensionPlacement(session, binding, photoId = null, baseId = null) {
  const resolved = resolveDimensionBinding(session, binding);
  let v = 0.5;
  if (photoId && baseId) {
    const used = Object.values(session.photoDimensions || {}).filter(
      (d) => !d.deleted && d.photoId === photoId && d.placementsByBaseId?.[baseId]
    ).length;
    v = Math.min(0.86, 0.5 + used * 0.08);
  }
  return {
    a: { u: 0.2, v },
    b: { u: 0.8, v },
    offsetN: 0.025,
    labelPosition: null,
    confirmed: false,
    confirmedAt: null,
    bindingFingerprint: resolved.ok ? resolved.physicalFingerprint : '',
  };
}
export function addPhotoDimension(session, photoId, binding, writerId, baseId = null) {
  const photo = session.measurementPhotos[photoId];
  if (!photo || photo.deleted) throw new Error('Foto indisponível.');
  const placementBaseId = baseId || photo.activeBaseId;
  if (!photo.baseIds.includes(placementBaseId)) throw new Error('Fundo indisponível.');
  const resolved = resolveDimensionBinding(session, binding);
  if (!resolved.ok) throw new Error(resolved.reason);
  const id = newPhotoId('dim'),
    now = new Date().toISOString();
  const dimension = {
    id,
    photoId,
    kind: 'linear',
    binding: { measureId: resolved.measureId, valueKind: binding.valueKind },
    validationSnapshot: {
      measureId: resolved.measureId,
      valueKind: binding.valueKind,
      valueMm: resolved.valueMm,
      face: resolved.face,
      spreadAccepted: resolved.spreadAccepted,
      capturedAt: now,
      measureFingerprint: resolved.measureFingerprint,
    },
    labelMode: 'value-and-unit',
    placementsByBaseId: {
      [placementBaseId]: initialDimensionPlacement(session, binding, photoId, placementBaseId),
    },
    style: { color: '#FFD400', strokeWidthN: 0.002, textSizeN: 0.018 },
    createdAt: now,
    updatedAt: now,
    version: nextPhotoVersion(null, writerId, newPhotoId('op')),
    deleted: false,
  };
  const next = { ...session, photoDimensions: { ...session.photoDimensions, [id]: dimension } };
  normalizeMeasurementPhotoState(next);
  return { session: next, dimension };
}
export function updatePhotoDimension(session, dimensionId, patch, writerId) {
  const previous = session.photoDimensions[dimensionId];
  if (!previous || previous.deleted) throw new Error('Cota removida. Recrie com outro ID.');
  const next = {
    ...previous,
    ...patch,
    id: previous.id,
    photoId: previous.photoId,
    updatedAt: new Date().toISOString(),
    version: nextPhotoVersion(previous.version, writerId, newPhotoId('op')),
  };
  if (patch.binding) {
    const bound = resolveDimensionBinding(session, next.binding);
    if (!bound.ok) throw new Error(bound.reason);
    next.validationSnapshot = {
      measureId: bound.measureId,
      valueKind: next.binding.valueKind,
      valueMm: bound.valueMm,
      face: bound.face,
      spreadAccepted: bound.spreadAccepted,
      capturedAt: next.updatedAt,
      measureFingerprint: bound.measureFingerprint,
    };
  }
  const result = {
    ...session,
    photoDimensions: { ...session.photoDimensions, [dimensionId]: next },
  };
  normalizeMeasurementPhotoState(result);
  return result;
}
export function setDimensionPlacement(session, dimensionId, baseId, placement, writerId) {
  const d = session.photoDimensions[dimensionId];
  const binding = resolveDimensionBinding(session, d.binding);
  const normalized = normalizePhotoPlacement({
    ...placement,
    bindingFingerprint: binding.ok ? binding.physicalFingerprint : '',
    confirmed: binding.ok && placement.confirmed,
    confirmedAt: placement.confirmed ? new Date().toISOString() : null,
  });
  return updatePhotoDimension(
    session,
    dimensionId,
    { placementsByBaseId: { ...d.placementsByBaseId, [baseId]: normalized } },
    writerId
  );
}

export function dimensionMeasureGroups(session, photo) {
  const items = session.proSequence || [],
    owner = items.find((item) => measureIdsOfItem(item).includes(photo.ownerStepId));
  const ownerProject = (session.surveyProjects || []).find(
    (p) =>
      p.kind !== 'room' &&
      (photo.ownerStepId?.startsWith(`target_${p.id}::`) ||
        photo.ownerStepId?.startsWith(`target_${p.id}_`))
  );
  const related = new Set(
    owner
      ? measureIdsOfItem(owner)
      : ownerProject
        ? (projectSteps(session, ownerProject) || []).map((s) => s.id)
        : [photo.ownerStepId].filter(Boolean)
  );
  const wall =
    photo.relatedWallId || owner?.hostWallId || (owner?.kind === 'wall' ? owner.id : null);
  /** @type {[any[], any[], any[]]} */
  const groups = [[], [], []];
  for (const step of dimensionMeasureCatalog(session)) {
    const item = items.find((item) => measureIdsOfItem(item).includes(step.id));
    const sameWall =
      wall &&
      (session.measures[step.id]?.hostWallId === wall ||
        item?.hostWallId === wall ||
        item?.id === wall);
    groups[related.has(step.id) ? 0 : sameWall ? 1 : 2].push(step);
  }
  return groups;
}
