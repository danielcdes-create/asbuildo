// @ts-check
import {
  removeWidePhoto,
  removeClarifiedPhoto,
  listClarifiedPhotos,
  addWidePhoto,
  withWidePhotos,
  listWidePhotos,
} from './sessionPhotos.js';
import { nextPhotoVersion } from './photoDimensionMerge.js';
import { newPhotoId } from './measurementPhotos.js';
/** A single decision covers all direct children. Independent survey readings are untouched. */
export function deleteOriginalWithChildren(session, id, children = 'keep') {
  if (!['keep', 'delete'].includes(children)) throw new Error('Escolha o destino dos croquis.');
  const descendants = listClarifiedPhotos(session).filter((p) => p.sourceImageId === id);
  let next = removeWidePhoto(session, id);
  const tombstones = [...(session.mediaTombstones || []), { kind: 'wide', id }];
  if (children === 'delete')
    for (const p of descendants) {
      next = removeClarifiedPhoto(next, p.id);
      tombstones.push({ kind: 'clarified', id: p.id });
    }
  return { ...next, mediaTombstones: tombstones };
}
export function setPhotoLibraryFlag(session, imageId, key, value, writerId) {
  if (!['favorite', 'cover', 'syncExcluded'].includes(key) || typeof value !== 'boolean')
    throw new Error('Preferência de foto inválida.');
  if (!session.photoOverlays?.[imageId]) throw new Error('Abra a foto primeiro.');
  const photoOverlays = { ...session.photoOverlays };
  for (const [id, o] of Object.entries(photoOverlays))
    if (id === imageId || (key === 'cover' && value && o.library?.cover)) {
      photoOverlays[id] = {
        ...o,
        library: {
          favorite: false,
          cover: false,
          syncExcluded: false,
          ...o.library,
          [key]: id === imageId ? value : false,
        },
        version: nextPhotoVersion(o.version, writerId, newPhotoId('op')),
      };
    }
  const next = { ...session, photoOverlays };
  return withWidePhotos(next, listWidePhotos(next));
}
/** Add an explicitly related substitute. Keep old bytes, children and annotations for comparison. */
export function addAssistedReplacement(session, oldId, photo) {
  if (!listWidePhotos(session).some((p) => p.id === oldId))
    throw new Error('Original de origem indisponível.');
  const result = addWidePhoto(session, photo);
  if (!result.ok) throw new Error(result.reason);
  const added = result.session.widePhotos.find(
    (p) => !session.widePhotos.some((old) => old.id === p.id)
  );
  if (!added) throw new Error('A substituta é idêntica a uma foto já existente.');
  return { session: result.session, imageId: added.id, previousImageId: oldId };
}
/** Exclusion applies to future sends (and descendants), not remote deletion or local backups. */
export function sessionForPhotoSync(session) {
  if (!session) return session;
  const hidden = new Set(
    Object.values(session.photoOverlays || {})
      .filter((o) => o.library?.syncExcluded)
      .map((o) => o.id)
  );
  if (!hidden.size) return session;
  for (const p of session.clarifiedPhotos || []) if (hidden.has(p.sourceImageId)) hidden.add(p.id);
  const photos = {};
  for (const [id, p] of Object.entries(session.measurementPhotos || {})) {
    if (hidden.has(id) || hidden.has(p.originalAssetId)) {
      hidden.add(id);
      if (p.originalAssetId) hidden.add(p.originalAssetId);
      for (const bId of p.baseIds || []) hidden.add(bId);
      for (const a of Object.values(session.measurementPhotoAssets || {}))
        if (
          a.photoId === id ||
          a.parentOriginalAssetId === p.originalAssetId ||
          a.generation?.sourceAssetId === p.originalAssetId
        )
          hidden.add(a.id);
    } else
      photos[id] = {
        ...p,
        baseIds: p.baseIds.filter((bId) => !hidden.has(bId)),
        activeBaseId: hidden.has(p.activeBaseId) ? p.originalAssetId : p.activeBaseId,
      };
  }
  const keep = (obj, predicate) =>
    Object.fromEntries(Object.entries(obj || {}).filter(([, v]) => predicate(v)));
  // Backups de versões anteriores podem conter cópias sem vínculo do mesmo croqui.
  const hiddenRasters = new Set(
    (session.clarifiedPhotos || [])
      .filter((p) => hidden.has(p.id) && p.dataUrl)
      .map((p) => p.dataUrl)
  );
  const stripAttachments = (m) => ({
    ...m,
    attachments: (m.attachments || []).filter(
      (a) => !hidden.has(a.id) && !hidden.has(a.measurementPhotoId) && !hiddenRasters.has(a.dataUrl)
    ),
  });
  const hiddenVariant = (v) =>
    hidden.has(v.id) ||
    hidden.has(v.photoId) ||
    hidden.has(v.originalAssetId) ||
    (v.baseIds || []).some((id) => hidden.has(id)) ||
    Object.keys(v.placementsByBaseId || {}).some((id) => hidden.has(id));
  const widePhotos = (session.widePhotos || []).filter((p) => !hidden.has(p.id));
  const visibleLegacy = !session.widePhotos?.length
    ? session.widePhotoDataUrl
    : widePhotos[0]?.dataUrl || null;
  return {
    ...session,
    widePhotos,
    widePhotoDataUrl: visibleLegacy,
    widePhotoName: widePhotos[0]?.fileName || null,
    clarifiedPhotos: (session.clarifiedPhotos || []).filter((p) => !hidden.has(p.id)),
    measurementPhotos: photos,
    measurementPhotoAssets: keep(
      session.measurementPhotoAssets,
      (a) =>
        !hidden.has(a.id) &&
        !hidden.has(a.photoId) &&
        !hidden.has(a.parentOriginalAssetId) &&
        !hidden.has(a.generation?.sourceAssetId)
    ),
    photoDimensions: Object.fromEntries(
      Object.entries(session.photoDimensions || {})
        .filter(([, a]) => !hidden.has(a.photoId))
        .map(([id, a]) => [
          id,
          {
            ...a,
            placementsByBaseId: Object.fromEntries(
              Object.entries(a.placementsByBaseId || {}).filter(([id]) => !hidden.has(id))
            ),
          },
        ])
    ),
    photoDimensionConflicts: keep(
      session.photoDimensionConflicts,
      (c) => !c.variants.some(hiddenVariant)
    ),
    measureConflicts: Object.fromEntries(
      Object.entries(session.measureConflicts || {}).map(([id, c]) => [
        id,
        { ...c, variants: c.variants.map(stripAttachments) },
      ])
    ),
    photoOverlays: keep(session.photoOverlays, (a) => !hidden.has(a.id)),
    surveyPoints: keep(session.surveyPoints, (a) => !hidden.has(a.imageId)),
    surveyPointConflicts: keep(
      session.surveyPointConflicts,
      (c) => !c.variants.some((v) => hidden.has(v.imageId))
    ),
    measures: Object.fromEntries(
      Object.entries(session.measures || {}).map(([id, m]) => [id, stripAttachments(m)])
    ),
  };
}
