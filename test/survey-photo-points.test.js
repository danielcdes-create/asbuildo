import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, recordTripleMeasure, hydrateSession } from '../js/domain/session.js';
import {
  createPhotoOverlay,
  calibrateBaseline,
  addOverlayAnnotation,
} from '../js/domain/photoOverlay.js';
import {
  observePhotoPoint,
  projectSurveyPoints,
  mergeSurveyPoints,
} from '../js/domain/surveyPoints.js';
import { mergeImportedSession } from '../js/domain/sessionLibrary.js';
import { normalizeFinishedFloorThicknessMm } from '../js/domain/surveyDocument.js';
test('calibrated pin is stored as integer wall-local point and projects back after merge', () => {
  const session = recordTripleMeasure(createSession(), 'wall_1_length', 3120, 3120, 3120).session;
  const overlay = calibrateBaseline(
    createPhotoOverlay('image_calibrated', 4000, 3000, 'dev_a'),
    { u: 0.1, v: 0.8 },
    { u: 0.9, v: 0.8 },
    'wall_1',
    'wall_1_length',
    3120
  );
  const first = observePhotoPoint(session, overlay, { u: 0.3, v: 0.8 }, 'dev_a');
  session.surveyPoints = first.surveyPoints;
  const marked = addOverlayAnnotation(overlay, 'pin', [{ u: 0.3, v: 0.8 }], '', 'dev_a');
  Object.values(marked.annotations)[0].pointId = first.pointId;
  assert.equal(first.surveyPoints[first.pointId].x, 780);
  assert.equal(first.surveyPoints[first.pointId].accepted, false);
  const moved = observePhotoPoint(session, overlay, { u: 0.7, v: 0.8 }, 'dev_a', {
    pointId: first.pointId,
  });
  const restored = hydrateSession({
    ...session,
    ...mergeSurveyPoints(session, moved),
    photoOverlays: { [overlay.id]: marked },
  });
  assert.equal(restored.surveyPoints[first.pointId].x, 2340);
  assert.ok(
    Math.abs(
      Object.values(projectSurveyPoints(marked, restored).annotations)[0].points[0].u - 0.7
    ) < 1e-9
  );
  assert.equal(
    observePhotoPoint(session, overlay, { u: 0.3, v: 0.8 }, 'dev_b').pointId,
    first.pointId
  );
  assert.throws(
    () => observePhotoPoint(session, overlay, { u: 0.3, v: 0.6 }, 'dev_a'),
    /Fora do rodapé/
  );
  assert.equal(restored.measures.wall_1_length.asBuiltMm, 3120);
});
test('manual import preserves both measured numbers; missing never erases a measured value', () => {
  const a = recordTripleMeasure(createSession(), 'wall_1_length', 3000, 3000, 3000).session;
  const b = recordTripleMeasure({ ...a }, 'wall_1_length', 3010, 3010, 3010).session;
  const merged = mergeImportedSession(a, b).session;
  assert.equal(Object.keys(merged.measureConflicts).length, 1);
  assert.deepEqual(
    Object.values(merged.measureConflicts)[0]
      .variants.map((m) => m.asBuiltMm)
      .sort(),
    [3000, 3010]
  );
  const empty = createSession();
  assert.equal(mergeImportedSession(a, empty).session.measures.wall_1_length.asBuiltMm, 3000);
});
test('legacy canonical dimensions migrate to integer mm; blank floor thickness stays unknown', () => {
  const s = hydrateSession({
    ...createSession(),
    measures: { wall_1_length: { status: 'ok', asBuiltMm: 800.6, safeMm: 799.6, finalMm: 800.6 } },
  });
  assert.equal(s.measures.wall_1_length.asBuiltMm, 800.6);
  assert.equal(s.measures.wall_1_length.safeMm, 799.6);
  assert.equal(
    hydrateSession({ ...s, measures: { wall_1_length: { status: 'ok', asBuiltMm: '800' } } })
      .measures.wall_1_length.asBuiltMm,
    800
  );
  assert.equal(normalizeFinishedFloorThicknessMm('  '), null);
});
