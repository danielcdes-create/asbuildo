// @ts-check
import { isLocalMediaRef } from './localMediaCodec.js';
import { applyDeletedMedia, normalizeDeletedMedia } from './sessionFile.js';

function preferPhotoBytes(left, right) {
  if (isLocalMediaRef(left) && right && !isLocalMediaRef(right)) return right;
  if (isLocalMediaRef(right) && left && !isLocalMediaRef(left)) return left;
  return left || right;
}

function sequenceIds(list, aliases) {
  const out = [];
  for (const photo of list || []) {
    const id = aliases.get(photo.id) || photo.id;
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

/** 3-way: the side that changed vs ancestor keeps order; concurrent adds append. 2-way: writer, then extras. */
function mergePhotoSequence(localList, remoteList, ancestorList, aliases) {
  const localIds = sequenceIds(localList, aliases);
  const remoteIds = sequenceIds(remoteList, aliases);
  const ancestorIds = ancestorList == null ? null : sequenceIds(ancestorList, aliases);
  const localChanged = ancestorIds && JSON.stringify(localIds) !== JSON.stringify(ancestorIds);
  const remoteChanged = ancestorIds && JSON.stringify(remoteIds) !== JSON.stringify(ancestorIds);
  if (localChanged && !remoteChanged) return localIds;
  if (remoteChanged && !localChanged) return remoteIds;
  if (localChanged && remoteChanged) {
    const seen = new Set(localIds);
    return [...localIds, ...remoteIds.filter((id) => !seen.has(id))];
  }
  const seen = new Set(remoteIds);
  return [...remoteIds, ...localIds.filter((id) => !seen.has(id))];
}

/**
 * Merge legacy scope evidence by identity/bytes. Overflow is explicit, never truncation.
 * @param {Partial<import('./session.js').Session>|null|undefined} base
 * @param {Partial<import('./session.js').Session>} local
 * @param {Partial<import('./session.js').Session>} remote
 * @returns {{
 *   widePhotos: import('./session.js').WidePhoto[],
 *   clarifiedPhotos: import('./session.js').ClarifiedPhoto[],
 *   widePhotoDataUrl: string|null,
 *   widePhotoName: string|null,
 *   mediaTombstones?: import('./sessionFile.js').DeletedMedia[],
 * }}
 */
export function mergeEvidencePhotos(base, local, remote) {
  const result = {};
  const aliases = new Map();
  for (const key of ['widePhotos', 'clarifiedPhotos']) {
    const a = local[key] || [],
      b = remote[key] || [];
    const removed = new Set(
      normalizeDeletedMedia([...(local.mediaTombstones || []), ...(remote.mediaTombstones || [])])
        .filter((r) => r.kind === (key === 'widePhotos' ? 'wide' : 'clarified'))
        .map((r) => r.id)
    );
    const rows = new Map();
    for (const p of [...a, ...b]) {
      if (removed.has(p.id)) continue;
      const previous = rows.get(p.id);
      if (previous) {
        rows.set(p.id, {
          ...previous,
          ...p,
          dataUrl: preferPhotoBytes(p.dataUrl, previous.dataUrl),
        });
        continue;
      }
      const duplicate = p.dataUrl && [...rows.values()].find((q) => q.dataUrl === p.dataUrl);
      // Keep independently annotated views until an explicit user merge can preserve both layers.
      if (
        duplicate &&
        !local.photoOverlays?.[p.id] &&
        !remote.photoOverlays?.[p.id] &&
        !local.photoOverlays?.[duplicate.id] &&
        !remote.photoOverlays?.[duplicate.id]
      ) {
        aliases.set(p.id, duplicate.id);
        continue;
      }
      rows.set(p.id, p);
    }
    if (rows.size > 5)
      throw new Error(
        'A união excede 5 fotos no escopo. Preserve um backup e escolha quais fotos manter antes de mesclar.'
      );
    const order = new Map(
      mergePhotoSequence(a, b, base ? base[key] : null, aliases).map((id, i) => [id, i])
    );
    result[key] = [...rows.values()].sort(
      (left, right) => (order.get(left.id) ?? 999) - (order.get(right.id) ?? 999)
    );
  }
  result.clarifiedPhotos = result.clarifiedPhotos.map((p) => ({
    ...p,
    ...(aliases.has(p.sourceImageId) ? { sourceImageId: aliases.get(p.sourceImageId) } : {}),
  }));
  const first = result.widePhotos[0];
  const applied = /** @type {Record<string, any>} */ (
    applyDeletedMedia(
      {
        ...result,
        widePhotoDataUrl: first?.dataUrl || null,
        widePhotoName: first?.fileName || null,
      },
      [...(local.mediaTombstones || []), ...(remote.mediaTombstones || [])]
    ) || result
  );
  delete applied.measures;
  return /** @type {any} */ (applied);
}
