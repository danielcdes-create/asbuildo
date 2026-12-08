// @ts-check
/** Three-way merge of complete measure revisions. Never mixes individual reading slots. */
import { emptyMeasureEntry } from './sessionMeasures.js';
import { stablePhotoJson } from './photoDimensionMerge.js';
import { isPhotoId, photoContract } from './measurementPhotos.js';
import { applyFieldControls } from './openingControl.js';
import { invalidateFrozenForMeasureId } from './documentState.js';
const copy = (value) => JSON.parse(JSON.stringify(value));
const equivalent = (a, b) => stablePhotoJson(a) === stablePhotoJson(b);
const revision = (entry) =>
  entry?.acquisition?.collectionRevisionId || 'legacy_' + fingerprint(entry);
function fingerprint(value) {
  let hash = 2166136261;
  for (const char of stablePhotoJson(value) || '')
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0).toString(16);
}
export function normalizeMeasureConflicts(raw = {}, measures = {}) {
  photoContract(
    raw && typeof raw === 'object' && !Array.isArray(raw) && Object.keys(raw).length <= 30000,
    'measureConflicts'
  );
  return Object.fromEntries(
    Object.entries(raw)
      .map(([id, c]) => {
        photoContract(
          isPhotoId(id) &&
            c &&
            isPhotoId(c.measureId) &&
            Array.isArray(c.variants) &&
            c.variants.length === 2,
          'measureConflict'
        );
        return [
          id,
          {
            id,
            measureId: c.measureId,
            variants: c.variants.map((entry) => {
              photoContract(
                entry && typeof entry === 'object' && !Array.isArray(entry),
                'measureConflict.variant'
              );
              return emptyMeasureEntry(c.measureId, entry.notes, entry);
            }),
          },
        ];
      })
      .filter((entry) => {
        const c = /** @type {any} */ (entry[1]);
        return !c.variants.every((v) =>
          (measures[c.measureId]?.syncResolvedRevisionIds || []).includes(revision(v))
        );
      })
  );
}
export function mergeMeasureRevisions(base, local, remote) {
  const measures = {},
    conflicts = {
      ...normalizeMeasureConflicts(local.measureConflicts),
      ...normalizeMeasureConflicts(remote.measureConflicts),
    };
  for (const id of new Set([
    ...Object.keys(local.measures || {}),
    ...Object.keys(remote.measures || {}),
  ])) {
    const ancestor = base?.measures?.[id],
      a = local.measures?.[id],
      b = remote.measures?.[id];
    if (equivalent(a, b) || equivalent(b, ancestor)) {
      if (a) measures[id] = a;
      continue;
    }
    if (equivalent(a, ancestor)) {
      if (b) measures[id] = b;
      continue;
    }
    if (!a || !b) {
      if (a || b) measures[id] = a || b;
      continue;
    }
    const measured = (e) =>
      e?.status === 'ok' &&
      !e.needsRecollect &&
      (Number.isFinite(e.asBuiltMm) ||
        (typeof e.pointFunction === 'string' && e.pointFunction.trim().length > 0));
    const missing = (e) =>
      (['unmeasured', 'pending', 'later'].includes(e?.status) &&
        e.asBuiltMm == null &&
        !(typeof e?.pointFunction === 'string' && e.pointFunction.trim().length > 0)) ||
      (e?.status === 'recollect' &&
        e?.needsRecollect === true &&
        e?.asBuiltMm == null &&
        e?.reading1 == null &&
        e?.reading2 == null &&
        e?.reading3 == null);
    if (measured(a) && missing(b)) {
      measures[id] = a;
      continue;
    }
    if (measured(b) && missing(a)) {
      measures[id] = b;
      continue;
    }
    if ((a.syncResolvedRevisionIds || []).includes(revision(b))) {
      measures[id] = a;
      continue;
    }
    if ((b.syncResolvedRevisionIds || []).includes(revision(a))) {
      measures[id] = b;
      continue;
    }
    // Metadata-only changes can retain the same collection revision; preserve both if content differs.
    const variants = [a, b].sort((x, y) =>
      stablePhotoJson(x).localeCompare(stablePhotoJson(y), 'en')
    );
    const key = 'mc_' + fingerprint([id, variants]);
    conflicts[key] = { id: key, measureId: id, variants: copy(variants) };
    measures[id] = emptyMeasureEntry(id, variants[1]?.notes, {
      ...variants[1],
      asBuiltMm: null,
      safeMm: null,
      finalMm: null,
      minMm: null,
      maxMm: null,
      meanMm: null,
      medianMm: null,
      spreadMm: null,
      status: 'recollect',
      needsRecollect: true,
      notApplicable: false,
      measureLater: false,
      spreadAccepted: false,
    });
  }
  for (const [id, c] of Object.entries(conflicts)) {
    const resolved = measures[c.measureId]?.syncResolvedRevisionIds || [];
    if (c.variants.every((v) => resolved.includes(revision(v)))) delete conflicts[id];
  }
  return { measures, measureConflicts: conflicts };
}
export function resolveMeasureConflict(session, id, index) {
  const c = session.measureConflicts[id];
  if (!c || ![0, 1].includes(index)) throw new Error('Conflito de medida indisponível.');
  const raw = copy(c.variants[index]);
  const entry = emptyMeasureEntry(c.measureId, raw.notes, raw);
  const maxVariantMs = Math.max(
    Date.now(),
    ...c.variants.map((v) => {
      const parsed = typeof v?.updatedAt === 'string' ? Date.parse(v.updatedAt) : NaN;
      return Number.isFinite(parsed) ? parsed + 1 : 0;
    })
  );
  entry.updatedAt = new Date(Math.min(8_639_999_999_999_999, maxVariantMs)).toISOString();
  entry.syncResolvedRevisionIds = [
    ...new Set([...(entry.syncResolvedRevisionIds || []), ...c.variants.map(revision)]),
  ];
  if (entry.syncResolvedRevisionIds.length > 128)
    throw new Error('Limite de revisões resolvidas: crie um snapshot antes de continuar.');
  const conflicts = { ...session.measureConflicts };
  delete conflicts[id];
  return applyFieldControls(
    invalidateFrozenForMeasureId(
      {
        ...session,
        measures: { ...session.measures, [c.measureId]: entry },
        measureConflicts: conflicts,
      },
      c.measureId,
      'measure_conflict_resolution'
    )
  );
}
