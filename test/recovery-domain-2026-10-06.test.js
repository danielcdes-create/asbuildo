/**
 * Acceptance tests for DG01-DG10 and A-DG01/A-DG02 (audit 2026-10-06).
 * These assert the desired contract. Current defects intentionally fail.
 * Fixtures exercise shipped APIs and never consume historical audit outputs.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createSession,
  recordTripleMeasure,
  markMeasureAbsent,
  markMeasureLater,
  markMeasureUnmeasured,
  patchMeasureMeta,
  hydrateSession,
  setSurveyModule,
  setSurveyQuantity,
} from '../js/domain/session.js';
import { buildSessionFile, parseSessionFile } from '../js/domain/sessionFile.js';
import {
  approveTechnicalReview,
  canApproveTechnicalReview,
  evaluateSession,
} from '../js/domain/validationEngine.js';
import { incrementSurveyRevision, patchSurveyDocument } from '../js/domain/surveyDocument.js';
import { mergeMeasureRevisions, resolveMeasureConflict } from '../js/domain/measureConflicts.js';
import {
  addSurveyProject,
  activeSurveyProject,
  projectMeasureId,
  projectSteps,
} from '../js/domain/surveyProjects.js';
import {
  SINK_COMPONENT_TYPES,
  createSinkAssembly,
  configureSinkComponent,
  sinkAssemblySteps,
} from '../js/domain/sinkAssembly.js';
import { computeFocusedRigidBody } from '../js/domain/rigidBody.js';
import { cornerAngleFromLengths } from '../js/domain/openingControl.js';
import { createPlanningZone, computeZoneFit } from '../js/domain/planningZones.js';
import { buildCutList } from '../js/domain/cutList.js';
import { buildFloorPlanLayout } from '../js/domain/floorPlanLayout.js';
import { addProWall } from '../js/domain/proSequence.js';
import {
  exportCadBimJson,
  exportHumanReport,
  exportDxfR12,
  exportCutListText,
  exportInstallSheetsText,
} from '../js/domain/export.js';
import { stepsForSession } from '../js/app/sessionHelpers.js';

function baseSession() {
  return {
    ...createSession({ profileId: 'generic', surveyorName: 'Synthetic acceptance surveyor' }),
    datum: { originNote: 'Synthetic physical zero' },
  };
}

function record(session, id, a, b = a, c = a, opts = {}) {
  return recordTripleMeasure(session, id, a, b, c, '', undefined, opts).session;
}

function activate(session, kind) {
  return setSurveyQuantity(setSurveyModule(session, kind, true), kind, 1);
}

function parseRoundTrip(session) {
  const result = parseSessionFile(JSON.stringify(buildSessionFile(session)));
  assert.equal(result.ok, true, 'The valid session envelope should remain importable.');
  return result.session;
}

function issuedSession() {
  let session = { ...activate(baseSession(), 'door'), surveyType: 'final' };
  session = record(session, 'door_1_width', 900);
  session = record(session, 'door_1_thickness', 140);
  assert.equal(Object.hasOwn(session, '__evaluation'), false);
  assert.equal(canApproveTechnicalReview(session).ok, true);
  const approval = approveTechnicalReview(session, { purpose: 'planning' });
  assert.equal(approval.ok, true, 'Approval must come from the actual technical gate.');
  const steps = stepsForSession(approval.session);
  assert.ok(steps.some((step) => step.id === 'door_1_width'));
  const issued = incrementSurveyRevision(approval.session, {
    snapshot: {
      report: exportHumanReport(approval.session, steps),
      json: exportCadBimJson(approval.session, steps),
    },
  });
  assert.equal(Object.hasOwn(issued, '__evaluation'), false);
  assert.equal(issued.documentStatus, 'frozen');
  assert.equal(issued.frozenSnapshot.revisionId, issued.frozenRevisionId);
  assert.equal(issued.frozenSnapshot.json.measures.door_1_width.as_built_mm, 900);
  assert.ok(issued.frozenSnapshot.report.length > 0);
  assert.equal(issued.frozenSnapshot.evaluation.process.fabricationReady, false);
  return issued;
}

function assertInvalidated(before, after) {
  assert.equal(after.documentStatus, 'draft');
  assert.equal(after.frozenRevisionId, null);
  assert.equal(after.technicalReviewStatus, 'not_done');
  assert.ok(after.surveyRevision > before.surveyRevision);
  assert.equal(after.previousFrozenRevision.id, before.frozenRevisionId);
  assert.deepEqual(after.previousFrozenRevision.snapshot, before.frozenSnapshot);
  assert.equal(evaluateSession(after).process.fabricationReady, false);
}

for (const [label, mutate] of [
  ['N/A', (session) => markMeasureAbsent(session, 'door_1_width')],
  ['later', (session) => markMeasureLater(session, 'door_1_width')],
  [
    'unmeasured',
    (session) =>
      markMeasureUnmeasured(session, 'door_1_width', 'Synthetic access restriction', 'photo-01')
        .session,
  ],
  [
    'host-and-swing',
    (session) => patchMeasureMeta(session, 'door_1_width', { hostWallId: 'wall_6', swing: 'out' }),
  ],
  ['floor', (session) => patchSurveyDocument(session, { workCondition: { floor: 'subfloor' } })],
]) {
  test(`DG01 ${label}: changing issued observations opens a revision and preserves the snapshot`, () => {
    const before = issuedSession();
    assert.equal(before.technicalReviewStatus, 'approved_for_declared_purpose');
    assertInvalidated(before, mutate(before));
  });
}

test('DG01 control: a new reading invalidates the issued document without claiming fabrication', () => {
  const before = issuedSession();
  assertInvalidated(before, record(before, 'door_1_width', 901));
});

function sinkFixture() {
  let session = addSurveyProject(baseSession(), { kind: 'sink', name: 'Synthetic sink' });
  const project = activeSurveyProject(session);
  for (let n = 1; n <= 3; n++) {
    for (const [field, value] of [
      ['x', n * 100],
      ['y', n * 400],
      ['width', n * 20],
      ['depth', n * 30],
    ]) {
      session = record(session, projectMeasureId(project, `pipe_pt_${n}_${field}`), value);
    }
  }
  for (const [field, value] of [
    ['x', 100],
    ['y', 400],
    ['width', 50],
    ['depth', 60],
  ]) {
    session = record(session, projectMeasureId(project, `pipe_${field}`), value);
  }
  assert.equal(session.pipeRuns.length, 1);
  assert.equal(session.pipeRuns[0].points.length, 3);
  return { session, project, id: projectMeasureId(project, 'pipe_pt_2_x') };
}

function conflictingMeasure(base, id, first = 901, second = 902) {
  const local = record(base, id, first);
  const remote = record(base, id, second);
  const session = { ...base, ...mergeMeasureRevisions(base, local, remote) };
  assert.equal(Object.keys(session.measureConflicts).length, 1);
  return session;
}

test('DG02 N/A and reload: an inactive pipe coordinate cannot remain in an active derived trajectory', () => {
  const { session, id } = sinkFixture();
  const changed = hydrateSession(markMeasureAbsent(session, id));
  const stale = changed.pipeRuns
    .flatMap((run) => run.points)
    .some((p) => p.xMm === 200 && p.yMm === 800);
  assert.equal(stale, false, 'The removed observation must not survive in a current derived run.');
});

test('DG02 conflict: publication cannot certify a derived trajectory that depends on a disputed point', () => {
  const { session, id } = sinkFixture();
  const conflicted = conflictingMeasure(session, id, 250, 280);
  const output = exportCadBimJson(conflicted, stepsForSession(conflicted));
  assert.equal(output.measures[id].as_built_mm, null);
  const derivedIds = new Set(conflicted.pipeRuns.map((run) => run.id));
  const wronglyCertified = output.validation.rules.some(
    (rule) => rule.status === 'pass' && rule.inputIds.some((inputId) => derivedIds.has(inputId))
  );
  assert.equal(wronglyCertified, false);
});

test('DG02 flatness: removing one of three measured cells removes the active fitted plane', () => {
  let session = addSurveyProject(baseSession(), { kind: 'niche', name: 'Synthetic grid' });
  const project = activeSurveyProject(session);
  for (const [cell, value] of [
    [1, 100],
    [2, 110],
    [4, 120],
  ]) {
    session = record(session, projectMeasureId(project, `flatness_${cell}`), value);
  }
  assert.equal(session.referencePlanes.length, 1);
  const changed = hydrateSession(
    markMeasureAbsent(session, projectMeasureId(project, 'flatness_2'))
  );
  assert.equal(
    changed.referencePlanes.length,
    0,
    'Two active cells cannot define a reference plane.'
  );
});

function detailedSinkDimensions() {
  let assembly = createSinkAssembly('pro_sink_1');
  for (const type of SINK_COMPONENT_TYPES) {
    if (type.kind !== 'stone') assembly = configureSinkComponent(assembly, type.kind, 'present');
  }
  const opening = { id: 'pro_sink_1', typeId: 'sink', sinkAssembly: assembly };
  const steps = sinkAssemblySteps(opening).filter(
    (step) =>
      step.kind === 'measure' &&
      ['width', 'height', 'depth', 'thickness'].includes(step.sinkFieldKey)
  );
  let session = baseSession();
  for (const step of steps) session = record(session, step.id, 100, 102, 104);
  return { steps, output: exportCadBimJson(session, steps) };
}

test('DG03 detailed sink: every external extent uses its maximum observed dimension', () => {
  const { steps, output } = detailedSinkDimensions();
  const wrong = steps
    .filter((step) => step.sinkComponentKind !== 'access')
    .filter((step) => {
      const measure = output.measures[step.id];
      return (
        measure.geometric_role !== 'obstacle_extent' ||
        measure.conservative_reference.kind !== 'max_observed' ||
        measure.conservative_reference.valueMm !== 104
      );
    })
    .map((step) => step.id);
  assert.deepEqual(
    wrong,
    [],
    'External dimensions must not be classified as free clearances or positions.'
  );
});

test('DG03 control: sink access clearances keep the minimum observed dimension', () => {
  const { steps, output } = detailedSinkDimensions();
  const access = steps.filter((step) => step.sinkComponentKind === 'access');
  assert.equal(access.length, 3);
  for (const step of access) {
    assert.equal(output.measures[step.id].conservative_reference.kind, 'min_observed');
    assert.equal(output.measures[step.id].conservative_reference.valueMm, 100);
  }
});

test('DG03 control: detailed shaft width and depth retain their maximum reference', () => {
  const { steps, output } = detailedSinkDimensions();
  const shaft = steps.filter(
    (step) => step.sinkComponentKind === 'shaft' && step.sinkFieldKey !== 'height'
  );
  assert.equal(shaft.length, 2);
  for (const step of shaft)
    assert.equal(output.measures[step.id].conservative_reference.valueMm, 104);
});

test('DG03 pipe aggregation: occupied extents use station maxima rather than station means', () => {
  const fixture = sinkFixture();
  let session = record(
    fixture.session,
    projectMeasureId(fixture.project, 'pipe_pt_3_width'),
    60,
    62,
    64
  );
  session = record(session, projectMeasureId(fixture.project, 'pipe_pt_3_depth'), 90, 92, 94);
  const output = exportCadBimJson(session, stepsForSession(session));
  assert.equal(
    output.measures[projectMeasureId(fixture.project, 'pipe_pt_3_width')].conservative_reference
      .valueMm,
    64
  );
  assert.equal(session.pipeRuns[0].occupiedWidthMm, 64);
  assert.equal(session.pipeRuns[0].occupiedDepthMm, 94);
});

test('DG04 complete pipe geometry: coordinates are not phantom independent interferences', () => {
  const { session } = sinkFixture();
  const gate = canApproveTechnicalReview(session);
  const phantom = gate.blocking.filter(
    (rule) =>
      rule.ruleId === 'interference_geometry' &&
      rule.inputIds.some((id) => /pipe(?:_pt_[123])?_[xy]$/.test(id))
  );
  assert.deepEqual(
    phantom,
    [],
    'A coordinate is part of its measured pipe entity, not a new empty obstacle.'
  );
  assert.equal(gate.ok, true);
});

function realCriticalSession() {
  return record(activate(baseSession(), 'hood'), 'hood_1_width', 100, 110, 120);
}

test('DG05 imported cache: external evaluation cannot override actual critical repeat failure', () => {
  const session = realCriticalSession();
  assert.equal(canApproveTechnicalReview(session).ok, false);
  const imported = parseRoundTrip({
    ...session,
    __evaluation: { process: { canApprove: true, blockingPendencies: [] } },
  });
  assert.equal(canApproveTechnicalReview(imported).ok, false);
  assert.equal(approveTechnicalReview(imported, { purpose: 'planning' }).ok, false);
});

test('DG05 malformed cache: a null imported evaluation fails closed without throwing', () => {
  const imported = parseRoundTrip({ ...realCriticalSession(), __evaluation: null });
  let gate;
  assert.doesNotThrow(() => {
    gate = canApproveTechnicalReview(imported);
  });
  assert.equal(gate.ok, false);
});

test('DG05 control: a real repeat failure remains blocked across ordinary import', () => {
  const imported = parseRoundTrip(realCriticalSession());
  assert.equal(Object.hasOwn(imported, '__evaluation'), false);
  assert.equal(canApproveTechnicalReview(imported).ok, false);
});

test('DG06 active scope: import quarantines inconsistent evidence and adopted mean', () => {
  let session = record(activate(baseSession(), 'hood'), 'hood_1_width', 1000);
  session = {
    ...session,
    measures: {
      ...session.measures,
      hood_1_width: {
        ...session.measures.hood_1_width,
        minMm: 500,
        maxMm: 2000,
        meanMm: 1000,
        medianMm: 1000,
        spreadMm: 0,
        asBuiltMm: 3000,
        finalMm: 3000,
        adoptedValueMm: 3000,
        adoptionMethod: 'mean',
        safeMm: 500,
      },
    },
  };
  const parsed = parseSessionFile(JSON.stringify(buildSessionFile(session)));
  if (!parsed.ok) {
    assert.ok(
      parsed.reason || parsed.error,
      'A rejected inconsistent envelope must explain the rejection.'
    );
    return;
  }
  const steps = stepsForSession(parsed.session);
  assert.ok(steps.some((step) => step.id === 'hood_1_width'));
  assert.notEqual(evaluateSession(parsed.session).process.verification, 'consistent_on_executed');
  assert.equal(canApproveTechnicalReview(parsed.session).ok, false);
  assert.equal(exportCadBimJson(parsed.session, steps).measures.hood_1_width.as_built_mm, null);
});

test('DG06 control: a coherent active coifa roundtrip retains measured values and a valid repeat rule', () => {
  const imported = parseRoundTrip(record(activate(baseSession(), 'hood'), 'hood_1_width', 1000));
  const output = exportCadBimJson(imported, stepsForSession(imported));
  assert.equal(output.measures.hood_1_width.as_built_mm, 1000);
  assert.equal(output.measures.hood_1_width.conservative_reference.valueMm, 1000);
  assert.equal(
    evaluateSession(imported).rules.find((rule) => rule.ruleId === 'repeat_amplitude').status,
    'pass'
  );
});

function proFixture(lengths) {
  let session = { ...baseSession(), guideViewMode: 'pro' };
  for (const length of lengths) {
    const added = addProWall(session);
    session = added.session;
    if (length != null) session = record(session, added.item.lengthMeasureId, length);
  }
  return session;
}

function dxfLines(text) {
  const values = text.split(/\r?\n/);
  const lines = [];
  for (let i = 0; i + 1 < values.length; i += 2) {
    if (values[i] !== '0' || values[i + 1] !== 'LINE') continue;
    const entity = {};
    for (let j = i + 2; j + 1 < values.length && values[j] !== '0'; j += 2)
      entity[values[j]] = values[j + 1];
    lines.push({
      layer: entity[8],
      x1: Number(entity[10]),
      y1: Number(entity[20]),
      x2: Number(entity[11]),
      y2: Number(entity[21]),
    });
  }
  return lines;
}

test('DG07 JSON interior gap: canonical vertices never invent the downstream absolute origin', () => {
  const session = proFixture([4000, null, 2000]);
  const steps = stepsForSession(session);
  const output = exportCadBimJson(session, steps);
  const vertices = output.pro_sequence?.canonicalVertices || [];
  assert.equal(
    vertices.some((point) => point.x === 2000 && point.z === 0),
    false,
    'The downstream endpoint is unknown until the intermediate displacement is measured.'
  );
});

test('DG07 DXF interior gap: no LINE is placed at an unknown downstream absolute origin', () => {
  const session = proFixture([4000, null, 2000]);
  const steps = stepsForSession(session);
  const fabricated = dxfLines(exportDxfR12(session, steps)).some(
    (line) =>
      line.layer === 'WALLS' &&
      line.x1 === 4000 &&
      line.y1 === 0 &&
      line.x2 === 2000 &&
      line.y2 === 0
  );
  assert.equal(fabricated, false);
});

test('DG07 control: a complete rectangular route preserves canonical machine geometry', () => {
  const session = { ...proFixture([4000, 3000, 4000, 3000]), proSequenceClosed: true };
  const output = exportCadBimJson(session, stepsForSession(session));
  assert.equal(output.pro_sequence.area_mm2, 12000000);
  assert.equal(output.pro_sequence.canonicalVertices.length, 5);
  assert.equal(
    dxfLines(exportDxfR12(session, stepsForSession(session))).filter(
      (line) => line.layer === 'WALLS'
    ).length,
    4
  );
});

test('DG08 tape: acquisition criterion is explicit and never overrides the named legacy verification criterion', () => {
  const collected = recordTripleMeasure(
    activate(baseSession(), 'door'),
    'door_1_thickness',
    140,
    150,
    145,
    '',
    undefined,
    { instrument: 'tape' }
  );
  const { session, result } = collected;
  const entry = session.measures.door_1_thickness;
  assert.equal(entry.instrument, 'tape');
  assert.equal(result.sampleMode, 'repeat');
  assert.equal(result.spreadMm, 10);
  assert.ok(Number.isFinite(result.toleranceMm), 'The acquisition criterion must be inspectable.');
  const rule = evaluateSession(session).rules.find(
    (row) => row.ruleId === 'repeat_amplitude' && row.inputIds.includes('door_1_thickness')
  );
  assert.ok(rule, 'The same measured group must have an explicit verification result.');
  assert.match(rule.criterion, /5\s*mm/);
  assert.match(rule.criterion, /legado|legacy/i);
  assert.match(rule.criterionSource, /legacy/i);
  assert.ok(rule.assumptions.includes('criterio_legado_5_mm'));
  assert.equal(
    rule.status,
    'fail',
    'Acquisition acceptance cannot relax the normative legacy 5 mm rule.'
  );
  assert.ok(rule.nextAction, 'The stricter verification result must offer a corrective action.');
  assert.equal(canApproveTechnicalReview(session).ok, false);

  if (result.ok) {
    assert.equal(entry.status, 'ok');
    assert.ok(result.toleranceMm >= result.spreadMm);
    assert.ok(result.toleranceMm > 5, 'Distinct policies must expose distinct numeric criteria.');
  } else {
    assert.equal(entry.status, 'recollect');
    assert.equal(result.toleranceMm, 5, 'Using the same policy may reject acquisition at 5 mm.');
    assert.equal(entry.asBuiltMm, null);
  }
});

test('DG08 control: the same spread on a D9 remains a real acquisition and validation failure', () => {
  const session = record(activate(baseSession(), 'door'), 'door_1_thickness', 140, 150, 145, {
    instrument: 'd9',
  });
  assert.equal(session.measures.door_1_thickness.status, 'recollect');
  assert.equal(
    evaluateSession(session).rules.find((row) => row.ruleId === 'repeat_amplitude').status,
    'fail'
  );
});

function conflictZoneFixture() {
  const base = record(activate(baseSession(), 'door'), 'door_1_width', 900);
  const session = conflictingMeasure(base, 'door_1_width');
  const zone = createPlanningZone({ kind: 'cabinet', widthIds: ['door_1_width'] });
  return { session, zone };
}

for (const [label, render] of [
  ['DXF', (session, _zone) => exportDxfR12(session, stepsForSession(session))],
  ['cut list', (session, zone) => exportCutListText(session, [zone])],
  ['installation sheet', (session, zone) => exportInstallSheetsText(session, [zone])],
]) {
  test(`DG09 ${label}: a partial document names the conflict rather than generic missing data`, () => {
    const { session, zone } = conflictZoneFixture();
    const text = render(session, zone);
    assert.match(text, /conflito|conflict/i);
    assert.match(text, /door_1_width/, 'The reader must be able to locate the disputed measure.');
  });
}

test('DG09 control: ordinary JSON conflict export withholds adopted numeric values', () => {
  const { session } = conflictZoneFixture();
  const measure = exportCadBimJson(session, stepsForSession(session)).measures.door_1_width;
  assert.equal(measure.status, 'conflict');
  assert.equal(measure.as_built_mm, null);
  assert.equal(measure.adopted_value_mm, null);
});

test('DG10 rereading: a still-disputed measure cannot generate active fit or cut dimensions', () => {
  const fixture = conflictZoneFixture();
  const session = record(fixture.session, 'door_1_width', 900);
  assert.equal(Object.keys(session.measureConflicts).length, 1);
  assert.equal(computeZoneFit(session, fixture.zone).controllingWidthMm, null);
  assert.equal(buildCutList(session, [fixture.zone]).pieces.length, 0);
});

function focusedFixture() {
  let session = addSurveyProject(baseSession(), { kind: 'niche', name: 'Synthetic rigid body' });
  const project = activeSurveyProject(session);
  for (const [axis, value] of [
    ['width', 1000],
    ['height', 2400],
    ['depth', 600],
  ]) {
    session = record(session, projectMeasureId(project, `${axis}_1`), value);
  }
  return { session, project, widthId: projectMeasureId(project, 'width_1') };
}

test('DG10 focused geometry: a conflict remains unavailable to plan and body after rereading', () => {
  const fixture = focusedFixture();
  const conflicted = conflictingMeasure(fixture.session, fixture.widthId, 1001, 1002);
  const session = record(conflicted, fixture.widthId, 1000);
  assert.equal(Object.keys(session.measureConflicts).length, 1);
  assert.equal(computeFocusedRigidBody(session).bodyWidthMm, null);
  assert.equal(buildFloorPlanLayout(session).ok, false);
  assert.equal(
    exportCadBimJson(session, projectSteps(session)).measures[fixture.widthId].as_built_mm,
    null
  );
});

test('DG10 control: explicitly selecting a measured variant restores convergent fit and export', () => {
  const { session, zone } = conflictZoneFixture();
  const conflictId = Object.keys(session.measureConflicts)[0];
  const selected = session.measureConflicts[conflictId].variants[0].asBuiltMm;
  const resolved = resolveMeasureConflict(session, conflictId, 0);
  assert.equal(Object.keys(resolved.measureConflicts).length, 0);
  assert.equal(computeZoneFit(resolved, zone).controllingWidthMm, selected);
  assert.equal(
    exportCadBimJson(resolved, stepsForSession(resolved)).measures.door_1_width.as_built_mm,
    selected
  );
});

test('A-DG01 negative allowances: rigid-body inputs cannot enlarge a measured envelope', () => {
  const { session } = focusedFixture();
  const result = computeFocusedRigidBody(session, {
    leftMm: -200,
    rightMm: -100,
    topMm: -100,
    backMm: -100,
    floorShimMm: -100,
    plumbLossMm: -100,
  });
  assert.equal(
    result.ok,
    false,
    'Negative manufacturing allowances are invalid, not extra free space.'
  );
});

test('A-DG01 excessive allowances: an impossible negative body is a rejected result', () => {
  const { session } = focusedFixture();
  assert.equal(computeFocusedRigidBody(session, { leftMm: 2000 }).ok, false);
});

test('A-DG01 control: valid allowances produce a body contained in the observed envelope', () => {
  const { session } = focusedFixture();
  const result = computeFocusedRigidBody(session, {
    leftMm: 10,
    rightMm: 15,
    topMm: 20,
    backMm: 30,
    floorShimMm: 10,
    plumbLossMm: 5,
  });
  assert.equal(result.ok, true);
  assert.equal(result.bodyWidthMm, 970);
  assert.equal(result.bodyHeightMm, 2370);
  assert.equal(result.bodyDepthMm, 570);
});

for (const [label, sides] of [
  ['impossible triangle', [300, 400, 800]],
  ['degenerate triangle', [300, 400, 700]],
  ['non-finite side', [Infinity, 400, 800]],
]) {
  test(`A-DG02 ${label}: invalid sides cannot create an accepted corner angle`, () => {
    const result = cornerAngleFromLengths(...sides);
    assert.equal(result.ok, false);
    assert.equal(result.degrees, null);
  });
}

test('A-DG02 control: real 3-4-5 sides produce a finite right angle', () => {
  const result = cornerAngleFromLengths(300, 400, 500);
  assert.equal(result.ok, true);
  assert.equal(result.degrees, 90);
});
