import { it } from 'node:test';
import assert from 'node:assert/strict';
import {
  SINK_COMPONENT_TYPES,
  createSinkAssembly,
  normalizeSinkAssembly,
  configureSinkComponent,
  addSinkComponent,
  removeSinkComponent,
  sinkAssemblySteps,
  sinkAssemblyMeasureIds,
  sinkAssemblyMeasureRole,
  sinkMeasurementReference,
  sinkAssemblySummary,
} from '../js/domain/sinkAssembly.js';

const opening = (assembly = createSinkAssembly('pro_sink_1')) => ({
  id: 'pro_sink_1',
  hostWallId: 'prow_2',
  typeId: 'sink',
  sinkAssembly: assembly,
});
function observedAbsentExceptStone(assembly) {
  for (const type of SINK_COMPONENT_TYPES)
    if (type.kind !== 'stone') assembly = configureSinkComponent(assembly, type.kind, 'absent');
  return assembly;
}
const reading = (mm) => ({
  status: 'ok',
  reading1: mm,
  reading2: mm,
  reading3: mm,
  asBuiltMm: mm,
  medianMm: mm,
  finalMm: mm,
  needsRecollect: false,
  notes: '',
  attachments: [],
});
function completedEntries(item) {
  return Object.fromEntries(
    sinkAssemblySteps(item).map((step) => [
      step.id,
      step.kind === 'measure'
        ? reading(
            step.sinkRole === 'position'
              ? 0
              : step.sinkFieldKey === 'thickness'
                ? 30
                : step.sinkFieldKey === 'underside'
                  ? 870
                  : step.sinkFieldKey.startsWith('top_')
                    ? 900
                    : 500
          )
        : {
            status: 'ok',
            notes: 'Vista identificada e condição observada em campo.',
            evidenceRef: 'Croqui 01 / foto 03, detalhe identificado',
            attachments: [],
          },
    ])
  );
}

it('creates only stone steps and leaves other component presence explicitly unknown', () => {
  const item = opening();
  assert.equal(item.sinkAssembly.components.length, 1);
  assert(sinkAssemblySteps(item).every((step) => step.sinkComponentKind === 'stone'));
  assert(sinkAssemblySteps(item).some((step) => step.sinkFieldKey === 'top_left'));
  assert(sinkAssemblySteps(item).some((step) => step.sinkFieldKey === 'top_right'));
  const summary = sinkAssemblySummary({ measures: {} }, item);
  assert.equal(summary.complete, false);
  assert.equal(summary.presencePending.length, SINK_COMPONENT_TYPES.length - 1);
  assert.equal(summary.groups.find((g) => g.kind === 'bracket').presence, 'unknown');
});

it('assigns stable component identities and never reuses a removed bracket number', () => {
  const initial = createSinkAssembly('pro_sink_1');
  let assembly = configureSinkComponent(initial, 'bracket', 'present');
  assembly = addSinkComponent(assembly, 'bracket');
  const before = sinkAssemblySteps(opening(assembly));
  assert(before.some((step) => step.title.startsWith('MF-01')));
  assert(before.some((step) => step.title.startsWith('MF-02')));
  assembly = removeSinkComponent(assembly, 'bracket_2');
  assembly = normalizeSinkAssembly(JSON.parse(JSON.stringify(assembly)), 'pro_sink_1');
  assembly = addSinkComponent(assembly, 'bracket');
  assert.deepEqual(
    assembly.components.filter((c) => c.kind === 'bracket').map((c) => c.id),
    ['bracket_1', 'bracket_3']
  );
  assert.equal(initial.presence.bracket, 'unknown');
  assert.equal(initial.components.length, 1);
  const after = sinkAssemblySteps(opening(assembly));
  assert.deepEqual(
    before.filter((s) => s.sinkComponentId === 'bracket_1'),
    after.filter((s) => s.sinkComponentId === 'bracket_1')
  );
});

it('absence is a group observation; remove-last returns to unknown and does not claim absence', () => {
  let assembly = configureSinkComponent(createSinkAssembly('pro_sink_1'), 'shaft', 'present');
  const activeIds = sinkAssemblyMeasureIds(opening(assembly));
  assembly = configureSinkComponent(assembly, 'shaft', 'absent');
  assert(!sinkAssemblySteps(opening(assembly)).some((step) => step.sinkComponentKind === 'shaft'));
  assert.deepEqual(
    sinkAssemblyMeasureIds(opening(assembly)),
    activeIds,
    'inactive records remain addressable for deletion/export preservation'
  );
  assembly = configureSinkComponent(assembly, 'shaft', 'present');
  assert(sinkAssemblySteps(opening(assembly)).some((step) => step.sinkComponentId === 'shaft_1'));
  assembly = removeSinkComponent(assembly, 'shaft_1');
  assert.equal(assembly.presence.shaft, 'unknown');
  assert.equal(removeSinkComponent(assembly, 'stone_1'), assembly);
  assert.equal(configureSinkComponent(assembly, 'stone', 'absent'), assembly);
});

it('normalizes only known fields, discards invalid components and preserves removed ordinals', () => {
  assert.equal(normalizeSinkAssembly(null, 'sink'), null);
  assert.equal(normalizeSinkAssembly({ version: 2 }, 'sink'), null);
  const raw = createSinkAssembly('old');
  raw.presence.bracket = 'present';
  raw.presence.evil = 'present';
  raw.components.push(
    { id: 'bracket_1', kind: 'bracket', ordinal: 1, command: 'ignored' },
    { id: 'bracket_1', kind: 'bracket', ordinal: 1 },
    { id: 'bracket_2', kind: 'bracket', ordinal: -2 },
    { id: 'fake_1', kind: 'fake', ordinal: 1 }
  );
  raw.removedIds.push('bracket_12', '<bad>', 'fake_30');
  const normalized = normalizeSinkAssembly(raw, 'new');
  assert.equal(normalized.openingId, 'new');
  assert.equal(normalized.presence.evil, undefined);
  assert.deepEqual(
    normalized.components.filter((c) => c.kind === 'bracket'),
    [{ id: 'bracket_1', kind: 'bracket', ordinal: 1 }]
  );
  assert.equal(normalized.nextOrdinal.bracket, 13);
  assert.deepEqual(normalized.removedIds, ['bracket_12']);
  assert.equal(addSinkComponent(normalized, 'fake'), normalized);
});

it('keeps X lateral, Y height and Z depth with zero positions accepted', () => {
  const item = opening(observedAbsentExceptStone(createSinkAssembly('pro_sink_1')));
  const steps = sinkAssemblySteps(item);
  const entries = completedEntries(item);
  const summary = sinkAssemblySummary({ measures: entries }, item);
  assert.equal(summary.complete, true);
  assert.equal(summary.status, 'complete');
  const x = steps.find((s) => s.sinkFieldKey === 'wall_x');
  assert.equal(sinkAssemblyMeasureRole(x.id).axis, 'X');
  assert.equal(summary.fields.find((f) => f.id === x.id).mm, 0);
  assert.equal(
    sinkAssemblyMeasureRole(steps.find((s) => s.sinkFieldKey === 'top_left').id).axis,
    'Y'
  );
  assert.equal(
    sinkAssemblyMeasureRole(steps.find((s) => s.sinkFieldKey === 'top_left').id).fromNPA,
    true
  );
  assert.equal(sinkAssemblyMeasureRole(steps.find((s) => s.sinkFieldKey === 'depth').id).axis, 'Z');
  assert.match(sinkMeasurementReference(x.id).text, /borda esquerda/);
  assert.equal(sinkAssemblyMeasureRole('unrelated_id'), null);
  assert.equal(sinkMeasurementReference('unrelated_id'), null);
});

it('does not mistake stale numbers, design dimensions, deferred entries or recollection for measurements', () => {
  const item = opening(observedAbsentExceptStone(createSinkAssembly('pro_sink_1')));
  const entries = completedEntries(item);
  const field = sinkAssemblySteps(item).find((s) => s.sinkFieldKey === 'width');
  for (const candidate of [
    { status: 'pending', ...reading(900), needsRecollect: true },
    { ...reading(900), status: 'recollect' },
    { ...reading(900), status: 'pending' },
    { ...reading(900), status: 'later' },
    { ...reading(900), measureLater: true },
    { ...reading(900), reading2: null },
    { status: 'ok', designMm: 900 },
    reading(0),
    reading(-10),
  ]) {
    const summary = sinkAssemblySummary({ measures: { ...entries, [field.id]: candidate } }, item);
    assert.equal(summary.complete, false);
    assert.equal(summary.fields.find((f) => f.id === field.id).mm, null);
  }
});

it('NÃO MEDIDO retains a reason and evidence while keeping precision status incomplete', () => {
  const item = opening(observedAbsentExceptStone(createSinkAssembly('pro_sink_1')));
  const entries = completedEntries(item);
  const id = sinkAssemblySteps(item).find((s) => s.sinkFieldKey === 'thickness').id;
  entries[id] = {
    ...reading(40),
    status: 'unmeasured',
    unmeasuredReason: 'Borda revestida sem acesso à chapa.',
    evidenceRef: 'Foto 03 / canto frontal direito',
  };
  let summary = sinkAssemblySummary({ measures: entries }, item);
  assert.equal(summary.status, 'incomplete');
  assert.equal(summary.unmeasured.length, 1);
  assert.equal(summary.unmeasured[0].mm, null);
  assert.equal(summary.unmeasured[0].reason, entries[id].unmeasuredReason);
  assert.equal(summary.issues.length, 0);
  delete entries[id].evidenceRef;
  summary = sinkAssemblySummary({ measures: entries }, item);
  assert.match(summary.issues[0].message, /exige motivo e foto/);
  entries[id].attachments = [
    { id: 'a1', dataUrl: 'data:image/png;base64,iVBORw0KGgo=', fileName: 'restricao.png' },
  ];
  assert.equal(sinkAssemblySummary({ measures: entries }, item).issues.length, 0);
});

it('N/A on one dimension of a present component cannot fake a complete survey', () => {
  const item = opening(observedAbsentExceptStone(createSinkAssembly('pro_sink_1')));
  const entries = completedEntries(item);
  const id = sinkAssemblySteps(item).find((s) => s.sinkFieldKey === 'width').id;
  entries[id] = { ...reading(900), status: 'absent', notApplicable: true };
  const summary = sinkAssemblySummary({ measures: entries }, item);
  assert.equal(summary.status, 'incomplete');
  assert.match(summary.issues[0].message, /Peça presente/);
});

it('requires identified photographic evidence and notes, not an empty successful note', () => {
  const item = opening(observedAbsentExceptStone(createSinkAssembly('pro_sink_1')));
  const entries = completedEntries(item);
  const id = sinkAssemblySteps(item).find((s) => s.sinkFieldKey === 'photo_under').id;
  for (const candidate of [
    { status: 'ok', notes: 'Foto' },
    { status: 'ok', notes: ' ', evidenceRef: 'Foto 2' },
    { status: 'pending', notes: 'Vista inferior', evidenceRef: 'Foto 2' },
  ]) {
    entries[id] = candidate;
    assert.equal(sinkAssemblySummary({ measures: entries }, item).complete, false);
  }
});

it('flags bracket numbering out of left-to-right order without silently moving identities', () => {
  let assembly = observedAbsentExceptStone(createSinkAssembly('pro_sink_1'));
  assembly = configureSinkComponent(assembly, 'bracket', 'present');
  assembly = addSinkComponent(assembly, 'bracket');
  const item = opening(assembly);
  const entries = completedEntries(item);
  entries['pro_sink_1_sink_bracket_1_x'] = reading(800);
  entries['pro_sink_1_sink_bracket_2_x'] = reading(100);
  const summary = sinkAssemblySummary({ measures: entries }, item);
  assert.equal(summary.complete, false);
  assert(summary.issues.some((issue) => /esquerda para a direita/.test(issue.message)));
  assert.equal(summary.groups.find((g) => g.kind === 'bracket').components[0].label, 'MF-01');
});

it('keeps cutout dimensions separate from outer basin values and round-trips all active records', () => {
  let assembly = observedAbsentExceptStone(createSinkAssembly('pro_sink_1'));
  assembly = configureSinkComponent(assembly, 'basin', 'present');
  const item = opening(assembly);
  const entries = completedEntries(item);
  delete entries['pro_sink_1_sink_basin_1_cutout_width'];
  entries['pro_sink_1_sink_basin_1_width'] = reading(550);
  const original = sinkAssemblySummary({ measures: entries }, item);
  assert.equal(
    original.groups.find((g) => g.kind === 'basin').components[0].values.cutout_width,
    null
  );
  assert.equal(original.groups.find((g) => g.kind === 'basin').components[0].values.width, 550);
  const loaded = JSON.parse(JSON.stringify({ assembly, entries }));
  assert.deepEqual(
    sinkAssemblySummary(
      { measures: loaded.entries },
      opening(normalizeSinkAssembly(loaded.assembly, item.id))
    ),
    original
  );
  const allIds = sinkAssemblyMeasureIds(item);
  assert.equal(allIds.length, new Set(allIds).size);
  assert.equal(allIds.length, sinkAssemblySteps(item).length);
});

it('keeps one stone and refuses to certify contradictory measured geometry', () => {
  let assembly = observedAbsentExceptStone(createSinkAssembly('pro_sink_1'));
  assert.equal(addSinkComponent(assembly, 'stone'), assembly);
  assembly = configureSinkComponent(assembly, 'basin', 'present');
  const item = opening(assembly);
  const entries = completedEntries(item);
  entries['pro_sink_1_sink_stone_1_underside'] = reading(850);
  entries['pro_sink_1_sink_basin_1_inner_width'] = reading(800);
  const summary = sinkAssemblySummary({ measures: entries }, item);
  assert.equal(summary.complete, false);
  assert(summary.issues.some((issue) => /espessura medida/.test(issue.message)));
  assert(summary.issues.some((issue) => /interna supera/.test(issue.message)));
});

it('reports measured envelope intersections without pretending they prove solid collisions', () => {
  let assembly = observedAbsentExceptStone(createSinkAssembly('pro_sink_1'));
  assembly = configureSinkComponent(assembly, 'basin', 'present');
  assembly = configureSinkComponent(assembly, 'bracket', 'present');
  const item = opening(assembly);
  const entries = completedEntries(item);
  const summary = sinkAssemblySummary({ measures: entries }, item);
  assert.equal(summary.complete, true);
  assert(
    summary.observations.some((observation) => /não confirma colisão/.test(observation.message))
  );
  const bracket = summary.groups.find((g) => g.kind === 'bracket').components[0];
  assert.deepEqual(bracket.bounds, { minX: 0, minY: 0, minZ: 0, maxX: 500, maxY: 500, maxZ: 500 });
});

it('does not use a filename without image data as proof of a restricted measurement', () => {
  const item = opening(observedAbsentExceptStone(createSinkAssembly('pro_sink_1')));
  const entries = completedEntries(item);
  const id = 'pro_sink_1_sink_stone_1_thickness';
  entries[id] = {
    status: 'unmeasured',
    unmeasuredReason: 'Oculto pela saia',
    attachments: [{ id: 'fake', fileName: 'foto.jpg' }],
  };
  assert.equal(sinkAssemblySummary({ measures: entries }, item).issues.length, 1);
});
