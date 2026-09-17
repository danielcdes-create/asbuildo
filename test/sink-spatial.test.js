import { it } from 'node:test';
import { mergeSessionBodies } from '../js/domain/sessionMerge.js';
import assert from 'node:assert/strict';
import { createSession, recordTripleMeasure } from '../js/domain/session.js';
import {
  addProWall,
  addProOpening,
  closeProSequence,
  removeProOpening,
  undoLastProItem,
} from '../js/domain/proSequence.js';
import {
  createSinkAssembly,
  configureSinkComponent,
  addSinkComponent,
  removeSinkComponent,
  sinkAssemblySummary,
} from '../js/domain/sinkAssembly.js';
import {
  buildSpatialElements,
  sharedWallContacts,
  exportSpatialElements,
} from '../js/domain/spatialElements.js';

const measure = (s, id, mm) => recordTripleMeasure(s, id, mm, mm, mm).session;
function fixture() {
  let session = createSession({ profileId: 'generic' });
  for (const [i, mm] of [4000, 3000, 4000, 3000].entries()) {
    session = addProWall(session).session;
    session = measure(session, `pro_wall_${i + 1}_length`, mm);
  }
  session = measure(session, 'pro_ceiling_height_default', 2600);
  session = closeProSequence(session);
  session = addProOpening(session, 'sink', 'prow_2').session;
  const item = session.proSequence.find((s) => s.kind === 'opening');
  item.sinkAssembly = createSinkAssembly(item.id);
  return { session, id: item.id };
}
function component(session, id, kind, presence = 'present') {
  const item = session.proSequence.find((s) => s.id === id);
  item.sinkAssembly = configureSinkComponent(item.sinkAssembly, kind, presence);
  return session;
}
function readings(session, id, part, values) {
  for (const [key, mm] of Object.entries(values))
    session = measure(session, `${id}_sink_${part}_${key}`, mm);
  return session;
}
function stone(session, id) {
  return readings(session, id, 'stone_1', {
    wall_x: 1800,
    z: 0,
    width: 1200,
    depth: 600,
    thickness: 30,
    underside: 870,
  });
}

it('one stone source projects in its owner wall and touches its adjacent wall without a parent duplicate', () => {
  const { id, session: initialSession } = fixture();
  let session = initialSession;
  session = stone(session, id);
  const before = JSON.stringify(session);
  const model = buildSpatialElements(session);
  assert.equal(model.volumes.length, 1);
  assert.equal(model.volumes[0].key, `${id}:sink:stone_1`);
  assert.equal(model.volumes[0].itemId, id);
  assert.equal(model.volumes[0].bottom, 870);
  assert.equal(model.volumes[0].top, 900);
  assert.equal(model.volumes[0].editMeasureId, `${id}_sink_stone_1_wall_x`);
  assert.deepEqual(
    sharedWallContacts(model, 'prow_1').map((c) => [c.start, c.end, c.bottom, c.top]),
    [[0, 600, 870, 900]]
  );
  assert.deepEqual(
    sharedWallContacts(model, 'prow_2').map((c) => [c.start, c.end, c.projected]),
    [[1800, 3000, true]]
  );
  assert.equal(model.horizontalContacts.length, 0);
  assert.equal(JSON.stringify(session), before);
  const exported = exportSpatialElements(session);
  assert.equal(exported.volumes.length, 1);
  assert.ok(exported.wallContacts.every((c) => c.sourceKey === model.volumes[0].key));
  assert.equal(exported.ownerProjections[0].projected, true);
});

it('shaft and individually measured brackets keep their own geometry and follow source edits', () => {
  const { id, session: initialSession } = fixture();
  let session = initialSession;
  session = stone(session, id);
  session = component(session, id, 'shaft');
  session = component(session, id, 'bracket');
  session.proSequence.find((s) => s.id === id).sinkAssembly = addSinkComponent(
    session.proSequence.find((s) => s.id === id).sinkAssembly,
    'bracket'
  );
  session = readings(session, id, 'shaft_1', {
    x: 900,
    y: 0,
    z: 0,
    width: 300,
    height: 700,
    depth: 300,
  });
  session = readings(session, id, 'bracket_1', {
    x: 20,
    y: 550,
    z: 0,
    width: 25,
    height: 320,
    depth: 500,
  });
  session = readings(session, id, 'bracket_2', {
    x: 1100,
    y: 570,
    z: 10,
    width: 35,
    height: 300,
    depth: 550,
  });
  let model = buildSpatialElements(session);
  assert.equal(model.volumes.length, 4);
  assert.equal(new Set(model.horizontalContacts.map((c) => c.source.key)).size, 1);
  assert.ok(
    model.horizontalContacts.every((c) => c.surface === 'floor' && c.source.key.endsWith('shaft_1'))
  );
  assert.match(model.volumes.find((v) => v.key.endsWith('bracket_2')).label, /Pia 1 · MF-02/);
  assert.equal(
    model.wallContacts.some((c) => c.source.key.endsWith('bracket_2') && c.wallId === 'prow_2'),
    false
  );
  assert.equal(
    sharedWallContacts(model, 'prow_2').filter((c) => c.source.key.endsWith('bracket_2')).length,
    1
  );
  session = readings(session, id, 'shaft_1', { depth: 450 });
  model = buildSpatialElements(session);
  assert.equal(
    sharedWallContacts(model, 'prow_1').find((c) => c.source.key.endsWith('shaft_1')).end,
    450
  );
  const item = session.proSequence.find((s) => s.id === id);
  item.sinkAssembly = removeSinkComponent(item.sinkAssembly, 'shaft_1');
  assert.equal(
    buildSpatialElements(session).volumes.some((v) => v.key.endsWith('shaft_1')),
    false
  );
});

it('unmeasured, absent, unknown and free spaces never become guessed obstacles', () => {
  const { id, session: initialSession } = fixture();
  let session = initialSession;
  session = stone(session, id);
  for (const kind of ['shaft', 'bracket', 'access', 'basin']) {
    session = component(session, id, kind);
    session = readings(session, id, `${kind}_1`, {
      x: 100,
      y: 0,
      z: 0,
      width: 300,
      height: 700,
      depth: 300,
    });
  }
  session = component(session, id, 'shaft', 'absent');
  session = component(session, id, 'bracket', 'unknown');
  const unmeasuredId = `${id}_sink_basin_1_depth`;
  session.measures[unmeasuredId].status = 'unmeasured';
  session.measures[unmeasuredId].unmeasuredReason = 'Oculta';
  session.measures[unmeasuredId].evidenceRef = 'Foto inferior, ponto B';
  let model = buildSpatialElements(session);
  assert.deepEqual(
    model.volumes.map((v) => v.key),
    [`${id}:sink:stone_1`]
  );
  assert.equal(model.pending.length, 1);
  assert.equal(model.pending[0].editMeasureId, unmeasuredId);
  assert.match(model.pending[0].missing.join(' '), /Profundidade/);
  session.measures[unmeasuredId].status = 'ok';
  session.measures[unmeasuredId].needsRecollect = true;
  assert.equal(buildSpatialElements(session).volumes.length, 1);
  session.measures[`${id}_sink_stone_1_wall_x`].needsRecollect = true;
  model = buildSpatialElements(session);
  assert.equal(model.volumes.length, 0);
  assert.equal(model.pending.length, 2);
  assert.equal(
    model.pending.find((p) => p.key.endsWith('basin_1')).editMeasureId,
    `${id}_sink_stone_1_wall_x`
  );
});

it('connection centers do not replace measured occupied bounds or invent symmetric geometry', () => {
  const { id, session: initialSession } = fixture();
  let session = initialSession;
  session = stone(session, id);
  session = component(session, id, 'water');
  session = readings(session, id, 'water_1', {
    x: 100,
    y: 500,
    z: 0,
    width: 50,
    height: 70,
    depth: 90,
    center_x: 125,
    center_y: 520,
    center_z: 15,
  });
  let model = buildSpatialElements(session);
  const projection = sharedWallContacts(model, 'prow_2').find((c) =>
    c.source.key.endsWith('water_1')
  );
  assert.deepEqual(
    [projection.start, projection.end, projection.bottom, projection.top],
    [1900, 1950, 500, 570]
  );
  delete session.measures[`${id}_sink_water_1_x`];
  model = buildSpatialElements(session);
  assert.equal(
    model.volumes.some((v) => v.key.endsWith('water_1')),
    false
  );
  assert.equal(model.pending[0].editMeasureId, `${id}_sink_water_1_x`);
});

it('removing a component and then its parent cannot seed a replacement sink with stale readings or evidence', () => {
  for (const removeParent of [
    (s, id) => removeProOpening(s, id).session,
    (s) => undoLastProItem(s).session,
  ]) {
    const { id, session: initialSession } = fixture();
    let session = component(stone(initialSession, id), id, 'shaft');
    session = readings(session, id, 'shaft_1', {
      x: 100,
      y: 0,
      z: 0,
      width: 300,
      height: 700,
      depth: 300,
    });
    const evidenceId = id + '_sink_shaft_1_photo';
    session.measures[evidenceId] = {
      status: 'ok',
      notes: 'Foto da peça anterior',
      attachments: [{ id: 'old-photo', fileName: 'shaft.jpg' }],
    };
    const item = session.proSequence.find((s) => s.id === id);
    item.sinkAssembly = removeSinkComponent(item.sinkAssembly, 'shaft_1');
    // Imported/older sessions may still carry readings for a tombstoned component.
    assert.equal(session.measures[id + '_sink_shaft_1_width'].asBuiltMm, 300);
    session = removeParent(session, id);
    assert.equal(
      Object.keys(session.measures).some((key) => key.startsWith(id + '_sink_')),
      false
    );
    session = addProOpening(session, 'sink', 'prow_2').session;
    const replacement = session.proSequence.find((s) => s.typeId === 'sink');
    assert.equal(replacement.id, id);
    replacement.sinkAssembly = configureSinkComponent(
      createSinkAssembly(replacement.id),
      'shaft',
      'present'
    );
    const shaft = sinkAssemblySummary(session, replacement).groups.find((g) => g.kind === 'shaft')
      .components[0];
    assert.equal(shaft.values.width, null);
    assert.equal(shaft.fields.find((f) => f.fieldKey === 'photo').attachments.length, 0);
  }
});

it('merging keeps component deletion authoritative for readings and photos, while absence preserves history', () => {
  const { id, session: initialSession } = fixture();
  let base = component(stone(initialSession, id), id, 'shaft');
  base = readings(base, id, 'shaft_1', { x: 100, y: 0, z: 0, width: 300, height: 700, depth: 300 });
  const widthId = id + '_sink_shaft_1_width';
  const evidenceId = id + '_sink_shaft_1_photo';
  base.measures[evidenceId] = {
    id: evidenceId,
    status: 'ok',
    notes: 'Foto anterior',
    attachments: [
      {
        id: 'old-photo',
        fileName: 'shaft.jpg',
        dataUrl:
          'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      },
    ],
  };
  const removed = globalThis.structuredClone(base);
  const removedItem = removed.proSequence.find((s) => s.id === id);
  removedItem.sinkAssembly = removeSinkComponent(removedItem.sinkAssembly, 'shaft_1');
  delete removed.measures[widthId];
  delete removed.measures[evidenceId];
  for (const [a, b, preferOnTie] of [
    [base, removed, 'other'],
    [removed, base, 'base'],
  ]) {
    const merged = mergeSessionBodies(a, b, { preferOnTie }).session;
    assert.equal(merged.measures[widthId], undefined);
    assert.equal(merged.measures[evidenceId], undefined);
    assert.equal(
      Object.keys(merged.measures).some((key) => key.startsWith(id + '_sink_shaft_1_')),
      false
    );
    assert.ok(
      merged.proSequence.find((s) => s.id === id).sinkAssembly.removedIds.includes('shaft_1')
    );
  }
  const absent = globalThis.structuredClone(base);
  component(absent, id, 'shaft', 'absent');
  const kept = mergeSessionBodies(base, absent, { preferOnTie: 'other' }).session;
  assert.equal(kept.measures[widthId].asBuiltMm, 300);
  assert.equal(kept.measures[evidenceId].attachments[0].id, 'old-photo');
});
