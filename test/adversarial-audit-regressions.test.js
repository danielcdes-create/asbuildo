import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createSession,
  recordTripleMeasure,
  hydrateSession,
  runSessionAudit,
  acceptSpreadMeasure,
  buildMissingChecklist,
  setSurveyModule,
} from '../js/domain/session.js';
import { finalizeTriple } from '../js/domain/consensus.js';
import { computeZoneFit, createPlanningZone } from '../js/domain/planningZones.js';
import {
  conservativeReferenceMm,
  geometricRoleForMeasureId,
} from '../js/domain/validationEngine.js';
import { mergeMeasureRevisions, resolveMeasureConflict } from '../js/domain/measureConflicts.js';
import { mergeSessionBodies } from '../js/domain/sessionMerge.js';
import { buildSessionFile, buildLibraryBackup } from '../js/domain/sessionFile.js';
import {
  exportMeasuresCsv,
  exportCadBimJson,
  exportHumanReport,
  exportCadBimText,
  buildIllustratedReportHtml,
} from '../js/domain/export.js';
import { buildTradeCompleteness } from '../js/domain/surveyDocument.js';
import {
  addSurveyProject,
  updateSurveyProject,
  sharedMeasurementSignature,
  projectReviewWarnings,
  projectSteps,
} from '../js/domain/surveyProjects.js';
import { createGuideMeasuresController } from '../js/app/controllers/guideMeasuresController.js';
import { createAppStore } from '../js/app/store.js';
import { stepsForSession } from '../js/app/sessionHelpers.js';
import { evaluateCoverageReport } from '../scripts/coverage-gate.mjs';
import { createScopeControls } from '../js/app/shell/scopeControls.js';
const steps = [{ id: 'wall_1_length', title: 'Parede 1', kind: 'measure' }];
const measured = (s, n) => recordTripleMeasure(s, steps[0].id, n, n, n).session;
const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('A01 safe never exceeds evidence at either side of precision boundaries, hydration, audit and exports', () => {
  for (const precisionMm of [1, 5, 10])
    for (const value of [1001, 1002, 1003, 1004, 1005, 1007, 1008, 1009, 1010, 1011]) {
      const base = createSession();
      base.settings.precisionMm = precisionMm;
      const s = measured(base, value),
        m = s.measures.wall_1_length;
      assert.ok(m.safeMm <= value && m.safeMm <= m.asBuiltMm);
      const legacy = { ...s, measures: { wall_1_length: { ...m, safeMm: 1020 } } };
      assert.ok(hydrateSession(legacy).measures.wall_1_length.safeMm <= value);
      assert.ok(runSessionAudit(legacy).session.measures.wall_1_length.safeMm <= value);
      assert.ok(exportCadBimJson(legacy, steps).measures.wall_1_length.safe_mm <= value);
      const spread = recordTripleMeasure(
        base,
        'outlet_1_height',
        value,
        value + 20,
        value + 40
      ).session;
      assert.ok(acceptSpreadMeasure(spread, 'outlet_1_height').entry.safeMm <= value);
    }
});

test('A02 conflicting readings are pending and withheld from every report, resolvable without a photo', () => {
  const base = createSession(),
    a = measured(base, 3000),
    b = measured(base, 3100);
  const s = { ...base, ...mergeMeasureRevisions(base, a, b) };
  assert.equal(buildMissingChecklist(s, steps).complete, false);
  assert.equal(buildTradeCompleteness(s, steps).planningReady, false);
  const csv = exportMeasuresCsv(s, steps).split('\n')[1].split(',');
  assert.equal(csv[2], 'conflict');
  assert.equal(csv[4], '');
  assert.equal(csv[8], '');
  const json = exportCadBimJson(s, steps);
  assert.equal(json.measures.wall_1_length.as_built_mm, null);
  assert.equal(json.measures.wall_1_length.safe_mm, null);
  assert.equal(Number.isFinite(s.measures.wall_1_length.adoptedValueMm), true);
  assert.equal(json.measures.wall_1_length.adopted_value_mm, null);
  assert.equal(Object.keys(json.measureConflicts).length, 1);
  for (const output of [
    exportHumanReport(s, steps),
    exportCadBimText(s, steps),
    buildIllustratedReportHtml(s, steps),
  ])
    assert.match(output, /CONFLITO|CONFLICT/i);
  assert.equal(Object.keys(mergeSessionBodies(a, b).session.measureConflicts).length, 1);
  const resolved = resolveMeasureConflict(s, Object.keys(s.measureConflicts)[0], 0);
  assert.equal(buildMissingChecklist(resolved, steps).complete, true);
  assert.equal(exportCadBimJson(resolved, steps).measures.wall_1_length.status, 'ok');
});

test('A03 no-photo serialization strips raster recursively from conflicts and embedded history', () => {
  const base = createSession(),
    a = measured(base, 3000),
    b = measured(base, 3100);
  a.measures.wall_1_length.attachments = [
    { id: 'proof1', dataUrl: png, fileName: 'private.png', addedAt: base.createdAt },
  ];
  const s = { ...base, ...mergeMeasureRevisions(base, a, b), history: [{ session: a }] };
  for (const keepPhotoMeta of [true, false])
    assert.ok(!JSON.stringify(buildSessionFile(s, { keepPhotoMeta })).includes('data:image/'));
  assert.ok(JSON.stringify(buildSessionFile(s, { includePhoto: true })).includes(png));
  assert.ok(!JSON.stringify(buildLibraryBackup([s])).includes('data:image/'));
});

test('A04 stale lists retain photos; only explicit tombstones remove them', () => {
  const base = createSession();
  const p = { id: 'photo1', dataUrl: png, fileName: 'a.png', addedAt: base.createdAt };
  const a = {
      ...base,
      widePhotos: [p, { ...p, id: 'photo2', dataUrl: png.replace('8z8B', '8y8B') }],
    },
    b = { ...base, widePhotos: [p], basicDescription: 'Notes' };
  assert.equal(mergeSessionBodies(a, b).session.widePhotos.length, 2);
  assert.equal(
    mergeSessionBodies(a, { ...b, mediaTombstones: [{ kind: 'wide', id: 'photo2' }] }).session
      .widePhotos.length,
    1
  );
  const withRef = hydrateSession({
    ...base,
    widePhotos: [p, { id: 'photo2', dataUrl: 'asbuildo-media-v1:sha_photo2', fileName: 'b.png' }],
  });
  assert.equal(withRef.widePhotos.length, 2);
  assert.equal(withRef.widePhotos[1].id, 'photo2');
});

function firstGuideMeasure(session) {
  const step = stepsForSession(session).find((x) => x.kind === 'measure');
  assert.ok(step);
  return step;
}

test('A05 validation success does not report persistence success for save, N/A or spread acceptance', () => {
  const s = createSession();
  const step = firstGuideMeasure(s);
  s.stage = 'guided_measure';
  s.currentStepId = step.id;
  const store = createAppStore({
    session: s,
    stepIndex: stepsForSession(s).findIndex((x) => x.id === step.id),
  });
  const inputs = { r1: { value: '3000' }, r2: { value: '3000' }, r3: { value: '3000' } };
  const ctrl = createGuideMeasuresController(store, {
    $: (id) => inputs[id] || null,
    persist: () => ({ ok: false }),
  });
  const saved = ctrl.onSaveMeasure();
  assert.equal(saved.result.ok, true);
  assert.equal(saved.ok, false);
  assert.equal(saved.reason, 'storage_failed');
  assert.equal(ctrl.onMarkAbsent().ok, false);
  store.setState({ session: recordTripleMeasure(s, step.id, 1000, 1001, 1400).session });
  const accepted = ctrl.onAcceptSpread();
  assert.equal(accepted.ok, false);
  assert.equal(accepted.reason, 'storage_failed');
});

test('A07 fixed-size canonical acknowledgement detects physical references and large surveys', () => {
  let s = addSurveyProject(measured(createSession(), 3000), { name: 'Niche', kind: 'niche' });
  s = updateSurveyProject(s, { reviewedShared: sharedMeasurementSignature(s) });
  assert.deepEqual(projectReviewWarnings(s), []);
  const face = {
    ...s,
    measures: { ...s.measures, wall_1_length: { ...s.measures.wall_1_length, face: 'ext' } },
  };
  assert.equal(projectReviewWarnings(face).length, 1);
  s = {
    ...s,
    measures: Object.fromEntries(
      Array.from({ length: 500 }, (_, i) => ['wall_' + i + '_length', s.measures.wall_1_length])
    ),
  };
  assert.equal(sharedMeasurementSignature(s).length, 35);
  s = updateSurveyProject(s, { reviewedShared: sharedMeasurementSignature(s) });
  assert.deepEqual(projectReviewWarnings(s), []);
});

test('A09 CSV carries readable property, location, project and purpose columns', () => {
  const s = addSurveyProject(
    { ...createSession(), workName: 'Obra Auditada', roomName: 'Suite Auditada' },
    { name: 'Cortina Auditada', kind: 'curtain' }
  );
  const csv = exportMeasuresCsv(s, projectSteps(s));
  for (const text of [
    'work_name',
    'location_name',
    'project_id',
    'project_name',
    'project_objective',
    'Obra Auditada',
    'Suite Auditada',
    'Cortina Auditada',
  ])
    assert.ok(csv.includes(text));
});

test('A10 missing coverage is an execution/report failure, never NaN percent below threshold', () => {
  const result = evaluateCoverageReport(
    'Tests interrupted',
    null,
    { lines: 80, branches: 80, functions: 80 },
    { lines: 0, branches: 0, functions: 0 }
  );
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'missing-coverage-summary');
});

function failingPersistGuide(session) {
  const step = firstGuideMeasure(session);
  const s = { ...session, stage: 'guided_measure', currentStepId: step.id };
  const store = createAppStore({
    session: s,
    stepIndex: stepsForSession(s).findIndex((x) => x.id === step.id),
    guideListSubview: 'menu',
  });
  const inputs = { r1: { value: '3000' }, r2: { value: '3000' }, r3: { value: '3000' } };
  const ctrl = createGuideMeasuresController(store, {
    $: (id) => inputs[id] || null,
    persist: () => ({ ok: false }),
  });
  return { store, ctrl, before: s, stepId: step.id };
}

test('N1 save with storage_failed reverts store (does not leave as-built only in memory)', () => {
  const { store, ctrl, before, stepId } = failingPersistGuide(createSession());
  const saved = ctrl.onSaveMeasure();
  assert.equal(saved.ok, false);
  assert.equal(saved.reason, 'storage_failed');
  assert.equal(saved.result.ok, true);
  assert.equal(
    store.getState().session.measures[stepId]?.asBuiltMm,
    before.measures[stepId]?.asBuiltMm
  );
  assert.notEqual(store.getState().session.measures[stepId]?.status, 'ok');
});

test('N2 N/A with storage_failed reverts store', () => {
  const { store, ctrl, stepId } = failingPersistGuide(createSession());
  const marked = ctrl.onMarkAbsent();
  assert.equal(marked.ok, false);
  assert.equal(marked.reason, 'storage_failed');
  const entry = store.getState().session.measures[stepId];
  assert.ok(!entry || entry.notApplicable !== true);
});

test('N3 openGuideAtStepId with storage_failed reverts navigation and returns ok:false', () => {
  const s = createSession();
  s.stage = 'intake';
  s.roomName = 'Auditoria';
  s.widePhotos = [{ id: 'photo1', dataUrl: png, fileName: 'a.png', addedAt: s.createdAt }];
  const step = firstGuideMeasure(s);
  const store = createAppStore({ session: s, stepIndex: 0, guideListSubview: 'menu' });
  const ctrl = createGuideMeasuresController(store, {
    $: () => null,
    persist: () => ({ ok: false }),
  });
  const opened = ctrl.openGuideAtStepId(step.id);
  assert.equal(opened.ok, false);
  assert.equal(opened.reason, 'storage_failed');
  assert.equal(store.getState().session.stage, 'intake');
  assert.equal(store.getState().session.currentStepId, s.currentStepId);
  assert.equal(store.getState().guideListSubview, 'menu');
});

test('N5 CSV carries geometric role and conservative reference without moving stable columns', () => {
  const s = measured(createSession(), 3000);
  const csv = exportMeasuresCsv(s, steps);
  const header = csv.split('\n')[0].split(',');
  assert.equal(header[2], 'status');
  assert.equal(header[4], 'as_built_mm');
  assert.equal(header[8], 'safe_mm');
  assert.ok(header.includes('geometric_role'));
  assert.ok(header.includes('conservative_reference_kind'));
  assert.ok(header.includes('conservative_reference_mm'));
  const row = csv.split('\n')[1];
  assert.match(row, /clearance/);
  assert.match(row, /min_observed/);
});

test('N11 safeMm never rounds the observed minimum up (100.06 stays ≤ minMm)', () => {
  const t = finalizeTriple(100.06, 100.06, 100.06, 5);
  assert.equal(t.ok, true);
  assert.equal(t.minMm, 100.06);
  assert.ok(t.safeMm <= t.minMm);
  assert.ok(t.safeMm <= t.asBuiltMm);
  const s = recordTripleMeasure(createSession(), 'wall_1_length', 100.06, 100.06, 100.06).session;
  const m = s.measures.wall_1_length;
  assert.ok(m.safeMm <= m.minMm);
  assert.ok(m.safeMm <= m.reading1);
});

test('N12 resolveMeasureConflict clamps illegal safeMm on the chosen variant', () => {
  const base = createSession();
  const a = measured(base, 1100);
  const b = measured(base, 1100);
  b.measures.wall_1_length.safeMm = 9999;
  const s = { ...base, ...mergeMeasureRevisions(base, a, b) };
  const id = Object.keys(s.measureConflicts)[0];
  const resolved = resolveMeasureConflict(s, id, 1);
  const m = resolved.measures.wall_1_length;
  assert.ok(m.safeMm <= 1100);
  assert.ok(m.safeMm <= m.minMm);
});

test('N13 zone fit uses clamped evidence, not inflated safeMm', () => {
  const s = setSurveyModule(createSession({ profileId: 'living' }), 'cabinet_run', true);
  s.measures.cabinet_run_1_width_top = {
    id: 'cabinet_run_1_width_top',
    reading1: 100.06,
    reading2: 100.06,
    reading3: 100.06,
    minMm: 100.06,
    asBuiltMm: 100.1,
    safeMm: 100.1,
    status: 'ok',
  };
  const zone = createPlanningZone({
    kind: 'cabinet',
    label: 'Armário',
    widthIds: ['cabinet_run_1_width_top'],
    heightIds: [],
    depthIds: [],
  });
  const fit = computeZoneFit(s, zone, {});
  assert.ok(fit.controllingWidthMm <= 100.06);
});

test('N16 unhydrated export clamps safeMm against readings', () => {
  const s = createSession();
  s.measures.wall_1_length = {
    id: 'wall_1_length',
    reading1: 100,
    reading2: 100,
    reading3: 100,
    minMm: null,
    asBuiltMm: 1200,
    safeMm: 1190,
    status: 'ok',
  };
  const json = exportCadBimJson(s, steps);
  assert.ok(json.measures.wall_1_length.safe_mm <= 100);
});

test('N19 conservative reference uses readings when min/max omitted; ceiling_drop is obstacle', () => {
  const cons = conservativeReferenceMm(
    { reading1: 9, reading2: 10, reading3: 11, minMm: null, maxMm: null },
    'obstacle_extent'
  );
  assert.equal(cons.kind, 'max_observed');
  assert.equal(cons.valueMm, 11);
  assert.equal(geometricRoleForMeasureId('ceiling_drop_1_depth'), 'obstacle_extent');
});

test('N21 sink occupancy width is obstacle_extent; CSV conservative reference is max', () => {
  for (const id of [
    'target_sink1_bowl_width',
    'target_sink1_trap_width',
    'target_sink1_pipe_width',
    'target_sink1_support_width',
    'target_sink1_bowl_depth',
  ]) {
    assert.equal(geometricRoleForMeasureId(id), 'obstacle_extent', id);
  }
  assert.equal(geometricRoleForMeasureId('target_sink1_width_1'), 'clearance');
  let s = addSurveyProject(createSession(), { name: 'Armário sob a pia', kind: 'sink' });
  const bowlWidth = projectSteps(s).find((st) => st.id.endsWith('::bowl_width'));
  assert.ok(bowlWidth, 'focused sink has bowl_width');
  s = recordTripleMeasure(s, bowlWidth.id, 400, 410, 420).session;
  const csv = exportMeasuresCsv(s, [bowlWidth]);
  const lines = csv.trim().split('\n');
  const header = lines[0].split(',');
  const rowLine = lines.find((line) => line.startsWith(`${bowlWidth.id},`));
  assert.ok(rowLine, csv);
  const row = rowLine.split(',');
  const roleIdx = header.indexOf('geometric_role');
  const consIdx = header.indexOf('conservative_reference_mm');
  assert.ok(roleIdx >= 0 && consIdx >= 0);
  assert.equal(row[roleIdx], 'obstacle_extent');
  assert.equal(row[consIdx], '420');
  const json = exportCadBimJson(s, [bowlWidth]);
  assert.equal(json.measures[bowlWidth.id].geometric_role, 'obstacle_extent');
  assert.equal(json.measures[bowlWidth.id].conservative_reference.valueMm, 420);
});

test('N4 entering Pro with inert profile does not keep generic if mode persist fails', () => {
  const session = createSession({ profileId: 'essential' });
  const store = createAppStore({ session, stepIndex: 0 });
  const guide = createGuideMeasuresController(store, {
    $: () => null,
    persist: () => ({ ok: false }),
  });
  const api = {
    $: () => null,
    store,
    getSession: () => store.getState().session,
    persist: () => ({ ok: true }),
    toast: { showUndoToast() {} },
    guide,
    showStorageFailedMsg() {},
    escapeHtml: (s) => String(s ?? ''),
  };
  const scope = createScopeControls(api);
  scope.onSetCaptureModeDom('pro');
  const after = store.getState().session;
  assert.equal(after.guideViewMode, 'pro');
  assert.equal(after.surveyScope.profileId, 'essential');
});
