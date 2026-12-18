import { createSession, hydrateSession, emptyMeasureEntry } from '../../js/domain/session.js';
import { addSurveyProject, projectSteps } from '../../js/domain/surveyProjects.js';
import { createHash } from 'node:crypto';
export const bytes = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);
export const photo = (s, mid, pid = 'photoprobe', aid = 'assetprobe') => {
  const createdAt = '2026-12-01T00:00:00.000Z';
  return hydrateSession({
    ...s,
    measurementPhotos: {
      ...s.measurementPhotos,
      [pid]: {
        id: pid,
        ownerStepId: mid,
        originalAssetId: aid,
        activeBaseId: aid,
        baseIds: [aid],
        createdAt,
        version: { vector: { phone: 1 }, writerId: 'phone', opId: 'op1' },
      },
    },
    measurementPhotoAssets: {
      ...s.measurementPhotoAssets,
      [aid]: {
        id: aid,
        photoId: pid,
        kind: 'original',
        mime: 'image/png',
        width: 1,
        height: 1,
        byteLength: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        createdAt,
      },
    },
  });
};
export const reading = (s, mid, n) =>
  hydrateSession({
    ...s,
    measures: {
      ...s.measures,
      [mid]: emptyMeasureEntry(mid, '', {
        reading1: n,
        reading2: n,
        reading3: n,
        asBuiltMm: n,
        safeMm: n,
        finalMm: n,
        status: 'ok',
        updatedAt: '2026-12-01T00:00:00.000Z',
      }),
    },
  });
export const scene = () => {
  const s = addSurveyProject(
    { ...createSession(), roomName: 'Sala', workId: 'obra_abc', workName: 'Obra A' },
    { kind: 'niche', name: 'Nicho A' }
  );
  const pid = s.activeProjectId,
    mid = projectSteps(s)[0].id;
  return { s, pid, mid };
};
export const mem = () => {
  const m = new Map();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => m.set(k, String(v)),
    get length() {
      return m.size;
    },
    key: (i) => [...m.keys()][i],
    removeItem: (k) => m.delete(k),
    clear: () => m.clear(),
  };
};
