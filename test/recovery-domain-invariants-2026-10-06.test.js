import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createSession,
  recordTripleMeasure,
  hydrateSession,
  patchMeasureMeta,
  clearMeasureAbsent,
  markMeasureAbsent,
  markMeasureUnmeasured,
  acceptSpreadMeasure,
  setSurveyModule,
  setSurveyQuantity,
} from '../js/domain/session.js';
import { buildSessionFile, parseSessionFile } from '../js/domain/sessionFile.js';
import {
  canApproveTechnicalReview,
  approveTechnicalReview,
  evaluateSession,
  evaluateRepeatRule,
} from '../js/domain/validationEngine.js';
import { incrementSurveyRevision } from '../js/domain/surveyDocument.js';
import { reconcileSessionRevision } from '../js/domain/sessionReconciliation.js';
import { stepsForSession } from '../js/app/sessionHelpers.js';
import { exportCadBimJson, exportDxfR12 } from '../js/domain/export.js';
import { addProWall, addProOpening, walkProSequence } from '../js/domain/proSequence.js';
import { buildSpatialElements } from '../js/domain/spatialElements.js';
import { auditAndRepairSession } from '../js/domain/audit.js';

const record = (session, id, values, opts) =>
  recordTripleMeasure(session, id, ...values, '', undefined, opts).session;
const active = (kind) =>
  setSurveyQuantity(
    setSurveyModule(
      {
        ...createSession({ profileId: 'generic', surveyorName: 'Synthetic invariants' }),
        datum: { originNote: 'Synthetic datum' },
      },
      kind,
      true
    ),
    kind,
    1
  );
function issued() {
  let session = active('door');
  session.surveyType = 'final';
  session.datum = { originNote: 'Synthetic datum' };
  session = record(session, 'door_1_width', [900, 900, 900]);
  session = record(session, 'door_1_thickness', [140, 140, 140]);
  const approval = approveTechnicalReview(session, { purpose: 'planning' });
  assert.equal(approval.ok, true);
  return incrementSurveyRevision(approval.session, {
    snapshot: { observations: session.measures },
  });
}

for (const [kind, mutate] of [
  ['face', (session) => patchMeasureMeta(session, 'door_1_width', { face: 'ext' })],
  [
    'reference plane',
    (session) => patchMeasureMeta(session, 'door_1_width', { planeKind: 'masonry' }),
  ],
  ['clear absence', (session) => clearMeasureAbsent(session, 'door_1_width')],
  ['spread exception', (session) => acceptSpreadMeasure(session, 'door_1_thickness').session],
]) {
  test(`DG01 invariant: ${kind} invalidates an issued revision`, () => {
    let session = issued();
    if (kind === 'clear absence')
      session = incrementSurveyRevision(markMeasureAbsent(session, 'door_1_width'));
    if (kind === 'spread exception')
      session = incrementSurveyRevision(record(session, 'door_1_thickness', [140, 150, 160]));
    const original = globalThis.structuredClone(session);
    const changed = mutate(session);
    assert.equal(changed.documentStatus, 'draft');
    assert.equal(changed.technicalReviewStatus, 'not_done');
    assert.equal(changed.previousFrozenRevision.id, original.frozenRevisionId);
    assert.deepEqual(changed.previousFrozenRevision.snapshot, original.frozenSnapshot);
    assert.deepEqual(session, original, 'Mutation must preserve the issued input object.');
  });
}

test('DG01 control: an unchanged metadata save keeps the issued revision', () => {
  const session = issued();
  assert.equal(
    patchMeasureMeta(session, 'door_1_width', { notes: session.measures.door_1_width.notes }),
    session
  );
});

test('DG01 merge: changed remote observations invalidate the local frozen revision', () => {
  const base = issued();
  const remote = record(base, 'door_1_width', [901, 901, 901]);
  const merged = reconcileSessionRevision(base, base, remote);
  assert.equal(merged.frozenRevisionId, null);
  assert.equal(merged.technicalReviewStatus, 'not_done');
  assert.equal(merged.measures.door_1_width.asBuiltMm, 901);
});

for (const cache of [null, { process: { canApprove: true, blockingPendencies: [] } }, []]) {
  test(`DG05 raw import: malicious cache ${JSON.stringify(cache)} is discarded`, () => {
    const session = record(active('hood'), 'hood_1_width', [100, 110, 120]);
    const envelope = buildSessionFile(session);
    envelope.session.__evaluation = cache;
    const parsed = parseSessionFile(envelope);
    assert.equal(parsed.ok, true);
    assert.equal(Object.hasOwn(parsed.session, '__evaluation'), false);
    assert.equal(canApproveTechnicalReview(parsed.session).ok, false);
    assert.equal(
      Object.hasOwn(buildSessionFile({ ...session, __evaluation: cache }).session, '__evaluation'),
      false
    );
  });
}

test('DG06 direct APIs: inconsistent statistics cannot bypass hydration or become adopted geometry', () => {
  const session = record(active('hood'), 'hood_1_width', [1000, 1000, 1000]);
  const measure = session.measures.hood_1_width;
  Object.assign(measure, {
    minMm: 500,
    maxMm: 2000,
    asBuiltMm: 3000,
    finalMm: 3000,
    adoptedValueMm: 3000,
  });
  assert.equal(canApproveTechnicalReview(session).ok, false);
  assert.ok(
    evaluateSession(session).rules.some(
      (rule) => rule.ruleId === 'observation_consistency' && rule.status === 'fail'
    )
  );
  const output = exportCadBimJson(session, stepsForSession(session));
  assert.equal(output.measures.hood_1_width.as_built_mm, null);
  const audited = auditAndRepairSession(session);
  assert.ok(
    audited.findings.some(
      (finding) =>
        finding.code === 'measurement_evidence_inconsistent' && finding.severity === 'error'
    )
  );
  assert.equal(
    audited.findings.some((finding) => finding.code === 'audit_ok'),
    false
  );
  assert.equal(hydrateSession(session).measures.hood_1_width.reading1, 1000);
  assert.equal(
    session.measures.hood_1_width.asBuiltMm,
    3000,
    'Source evidence stays available for recovery.'
  );
});

test('DG06 control: a justified observed selection keeps its evidence and adoption', () => {
  const session = record(active('hood'), 'hood_1_width', [1000, 1001, 1002]);
  Object.assign(session.measures.hood_1_width, {
    adoptionMethod: 'justified_selection',
    adoptionReason: 'Observed upper endpoint selected for occupancy.',
    asBuiltMm: 1002,
    finalMm: 1002,
    adoptedValueMm: 1002,
  });
  const hydrated = hydrateSession(session);
  assert.equal(hydrated.measures.hood_1_width.asBuiltMm, 1002);
  assert.equal(hydrated.measures.hood_1_width.evidenceIssues, undefined);
  assert.equal(canApproveTechnicalReview(hydrated).ok, true);
});

for (const method of ['forged_method', 'summary_only', 'justified_selection']) {
  test(`DG06 provenance: ${method} cannot authorize a value outside the observed triple`, () => {
    const session = record(active('hood'), 'hood_1_width', [1000, 1000, 1000]);
    Object.assign(session.measures.hood_1_width, {
      adoptionMethod: method,
      adoptionReason: 'Observed endpoint selection claimed by imported metadata.',
      asBuiltMm: 3000,
      finalMm: 3000,
      adoptedValueMm: 3000,
    });
    assert.equal(canApproveTechnicalReview(session).ok, false);
    assert.equal(
      exportCadBimJson(session, stepsForSession(session)).measures.hood_1_width.as_built_mm,
      null
    );
    assert.equal(session.measures.hood_1_width.asBuiltMm, 3000);
    const hydrated = hydrateSession(session);
    assert.ok(hydrated.measures.hood_1_width.evidenceIssues?.length);
  });
}

test('DG06 non-finite statistics are quarantined without manufacturing replacement observations', () => {
  const session = record(active('hood'), 'hood_1_width', [1000, 1000, 1000]);
  session.measures.hood_1_width.maxMm = NaN;
  assert.equal(canApproveTechnicalReview(session).ok, false);
  assert.equal(
    exportCadBimJson(session, stepsForSession(session)).measures.hood_1_width.as_built_mm,
    null
  );
  assert.deepEqual(
    [
      session.measures.hood_1_width.reading1,
      session.measures.hood_1_width.reading2,
      session.measures.hood_1_width.reading3,
    ],
    [1000, 1000, 1000]
  );
});

test('DG07 local chain: headings and measured lengths survive without absolute spatial geometry', () => {
  let session = createSession();
  const walls = [];
  for (const length of [4000, null, 2000, 3000]) {
    const added = addProWall(session);
    walls.push(added.item);
    session =
      length == null
        ? added.session
        : record(added.session, added.item.lengthMeasureId, [length, length, length]);
  }
  const walk = walkProSequence(session);
  const local = walk.wallSegments.find((segment) => segment.id === walls[2].id);
  assert.equal(local.heading, 180);
  assert.equal(local.positionKnown, false);
  assert.match(local.coordinateFrame, /unpositioned_chain/);
  const json = exportCadBimJson(session, stepsForSession(session));
  assert.equal(json.pro_sequence.walls[2].length_mm, 2000);
  assert.equal(json.pro_sequence.walls[2].position_known, false);
  assert.equal(json.pro_sequence.coordinate_reference.complete, false);
  assert.equal(json.pro_sequence.canonicalVertices.length, 2);
  const opening = addProOpening(session, 'door', walls[2].id);
  assert.equal(opening.ok, true);
  session = opening.session;
  const spatial = buildSpatialElements(session);
  assert.ok(
    spatial.pending.some(
      (item) =>
        item.hostWallId === walls[2].id && item.missing.includes('comprimento da parede de origem')
    )
  );
  assert.equal(
    spatial.volumes.some((volume) => volume.hostWallId === walls[2].id),
    false
  );
  assert.doesNotMatch(exportDxfR12(session, stepsForSession(session)), /P3 2000 mm/);
});

test('DG08 historical criterion: changing project settings does not rewrite the recorded acquisition criterion', () => {
  const session = record(createSession(), 'door_1_thickness', [140, 150, 145], {
    instrument: 'tape',
  });
  session.toleranceMm = 10;
  session.settings.toleranceMm = 10;
  const hydrated = hydrateSession(session);
  assert.equal(hydrated.measures.door_1_thickness.acquisitionCriterion.toleranceMm, 15);
  assert.equal(hydrated.measures.door_1_thickness.acquisitionCriterion.baseToleranceMm, 5);
});

test('DG05/DG06/DG08 imported acquisition metadata does not authorize forged statistics or verification', () => {
  const session = record(active('hood'), 'hood_1_width', [1000, 1010, 1005], {
    instrument: 'tape',
  });
  Object.assign(session.measures.hood_1_width, {
    spreadMm: 0,
    asBuiltMm: 3000,
    adoptedValueMm: 3000,
    finalMm: 3000,
    acquisitionCriterion: {
      id: 'instrument_repeat_acquisition',
      version: 1,
      toleranceMm: 1000000,
      baseToleranceMm: 1000000,
      instrument: 'tape',
      sampleMode: 'repeat',
    },
  });
  assert.equal(evaluateRepeatRule(session.measures.hood_1_width).status, 'fail');
  const imported = parseSessionFile(JSON.stringify(buildSessionFile(session)));
  assert.equal(imported.ok, true);
  assert.equal(canApproveTechnicalReview(imported.session).ok, false);
  assert.equal(
    exportCadBimJson(imported.session, stepsForSession(imported.session)).measures.hood_1_width
      .as_built_mm,
    null
  );
});

test('DG04 a deliberately unmeasured physical dimension yields one navigable entity pending', () => {
  let session = active('pipe');
  for (const [field, value] of [
    ['x', 100],
    ['y', 200],
    ['width', 40],
    ['depth', 50],
  ])
    session = record(session, `pipe_1_${field}`, [value, value, value]);
  assert.equal(
    evaluateSession(session).rules.filter(
      (rule) => rule.ruleId === 'interference_geometry' && rule.status === 'insufficient_data'
    ).length,
    0
  );
  const unmeasured = markMeasureUnmeasured(
    session,
    'pipe_1_depth',
    'missing depth',
    'synthetic-photo-depth'
  );
  assert.equal(unmeasured.ok, true);
  session = unmeasured.session;
  const pending = evaluateSession(session).rules.filter(
    (rule) => rule.ruleId === 'interference_geometry' && rule.status === 'insufficient_data'
  );
  assert.equal(pending.length, 1);
  assert.deepEqual(pending[0].inputIds, ['pipe_1_depth']);
});
