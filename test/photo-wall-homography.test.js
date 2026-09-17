import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createPhotoOverlay,
  calibrateWallPlane,
  photoPointToBaseline,
  baselineToPhotoPoint,
} from '../js/domain/photoOverlay.js';
import { homography, project } from '../js/domain/photoGeometry.js';
import { observePhotoPoint, projectSurveyPoints } from '../js/domain/surveyPoints.js';
const controls = [
  { u: 0.1, v: 0.85 },
  { u: 0.85, v: 0.95 },
  { u: 0.75, v: 0.1 },
  { u: 0.25, v: 0.2 },
];
const rect = [
  { u: 0, v: 0 },
  { u: 1, v: 0 },
  { u: 1, v: 1 },
  { u: 0, v: 1 },
];
const make = () =>
  calibrateWallPlane(
    createPhotoOverlay('photo1', 1600, 1000, 'writer'),
    controls,
    'wall1',
    'width1',
    4000,
    'height1',
    2800
  );
test('four controls determine the full wall plane, X right and Y up, with reversible projection', () => {
  const o = make();
  const h = homography(rect, controls);
  for (const x of [0, 500, 2000, 4000])
    for (const y of [0, 350, 1400, 2800]) {
      const p = project(h, { u: x / 4000, v: y / 2800 });
      assert.deepEqual(photoPointToBaseline(o, p), { x, y, z: 0 });
      const inverse = baselineToPhotoPoint(o, x, y);
      assert.ok(Math.hypot(p.u - inverse.u, p.v - inverse.v) < 1e-8);
    }
});
test('reject crossed, nearly collinear, duplicate controls and unknown height', () => {
  for (const pts of [
    [controls[0], controls[2], controls[1], controls[3]],
    Array(4).fill(controls[0]),
    [
      { u: 0, v: 0 },
      { u: 0.2, v: 0 },
      { u: 0.4, v: 0 },
      { u: 0.6, v: 0 },
    ],
  ])
    assert.throws(() => calibrateWallPlane(make(), pts, 'wall1', 'width1', 4000, 'height1', 2800));
  assert.throws(() =>
    calibrateWallPlane(make(), controls, 'wall1', 'width1', 4000, 'height1', null)
  );
  assert.throws(() => photoPointToBaseline(make(), { u: 0, v: 0 }));
});
test('height changes invalidate calibration; plane observations never invent field readings', () => {
  const o = make(),
    measures = { width1: { asBuiltMm: 4000 }, height1: { asBuiltMm: 2800 } };
  const s = { measures, surveyPoints: {} };
  const pixel = baselineToPhotoPoint(o, 1800, 900);
  const result = observePhotoPoint(s, o, pixel, 'writer');
  assert.equal(result.surveyPoints[result.pointId].y, 900);
  assert.equal(result.surveyPoints[result.pointId].accepted, false);
  assert.equal(s.measures, measures);
  assert.throws(() =>
    observePhotoPoint(
      { ...s, measures: { ...measures, height1: { asBuiltMm: 2900 } } },
      o,
      pixel,
      'writer'
    )
  );
  const a = { id: 'a', pointId: result.pointId, points: [pixel] };
  const projected = projectSurveyPoints({ ...o, annotations: { a } }, { ...s, ...result });
  assert.ok(Math.abs(projected.annotations.a.points[0].v - pixel.v) < 1e-8);
});
