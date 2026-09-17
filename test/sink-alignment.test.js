import { it } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, recordTripleMeasure } from '../js/domain/session.js';
import {
  addProWall,
  addProOpening,
  closeProSequence,
  setProWallTurn,
  walkProSequence,
} from '../js/domain/proSequence.js';
import {
  createSinkAssembly,
  configureSinkComponent,
  addSinkComponent,
  sinkAssemblySteps,
  sinkAssemblySummary,
} from '../js/domain/sinkAssembly.js';
import {
  buildSpatialElements,
  sharedWallContacts,
  exportSpatialElements,
} from '../js/domain/spatialElements.js';
import { wallFaceFrame, routeIsCounterClockwise } from '../js/domain/wallFrame.js';
import { exportCadBimJson } from '../js/domain/export.js';

const measure = (session, id, mm) => recordTripleMeasure(session, id, mm, mm, mm).session;
const near = (actual, expected, message) =>
  assert.ok(Math.abs(actual - expected) < 1e-6, `${message}: ${actual} ≠ ${expected}`);

function fixture(wallNumber = 2, direction = 'left', turns = [90, 90, 90, 90]) {
  let session = createSession({ profileId: 'generic' });
  for (const [i, mm] of [4000, 3000, 4000, 3000].entries()) {
    session = addProWall(session).session;
    session = measure(session, `pro_wall_${i + 1}_length`, mm);
    session = setProWallTurn(session, `prow_${i + 1}`, turns[i], direction);
  }
  session = measure(session, 'pro_ceiling_height_default', 2600);
  session = closeProSequence(session);
  session = addProOpening(session, 'sink', `prow_${wallNumber}`).session;
  const opening = session.proSequence.find((item) => item.kind === 'opening');
  opening.sinkAssembly = createSinkAssembly(opening.id);
  return { session, id: opening.id, wallId: opening.hostWallId };
}

function readings(session, id, part, values) {
  for (const [key, mm] of Object.entries(values))
    session = measure(session, `${id}_sink_${part}_${key}`, mm);
  return session;
}

function stone(session, id, values = {}) {
  return readings(session, id, 'stone_1', {
    wall_x: 300,
    z: 40,
    width: 1200,
    depth: 600,
    thickness: 30,
    underside: 870,
    ...values,
  });
}

function component(session, id, kind, values, another = false) {
  const opening = session.proSequence.find((item) => item.id === id);
  opening.sinkAssembly = another
    ? addSinkComponent(opening.sinkAssembly, kind)
    : configureSinkComponent(opening.sinkAssembly, kind, 'present');
  const part = opening.sinkAssembly.components.filter((item) => item.kind === kind).at(-1);
  return readings(session, id, part.id, values);
}

function frameFor(session, wallId) {
  const segment = walkProSequence(session).wallSegments.find((wall) => wall.id === wallId);
  return wallFaceFrame(segment, routeIsCounterClockwise(session));
}

function localBounds(volume, frame) {
  const local = volume.footprint.map((point) => {
    const dx = point.x - frame.origin.x;
    const dy = point.y - frame.origin.y;
    return {
      x: dx * frame.along.dx + dy * frame.along.dy,
      z: dx * frame.normal.dx + dy * frame.normal.dy,
    };
  });
  return [
    Math.min(...local.map((point) => point.x)),
    Math.max(...local.map((point) => point.x)),
    Math.min(...local.map((point) => point.z)),
    Math.max(...local.map((point) => point.z)),
    volume.bottom,
    volume.top,
  ];
}

function assertBounds(actual, expected, label) {
  actual.forEach((value, i) => near(value, expected[i], `${label} bound ${i}`));
}

for (const direction of ['left', 'right']) {
  it(`all four sink hosts preserve the interior front-left frame on a ${direction === 'left' ? 'CCW' : 'CW'} route`, () => {
    for (const wallNumber of [1, 2, 3, 4]) {
      const { session: initial, id, wallId } = fixture(wallNumber, direction);
      let session = stone(initial, id);
      session = component(session, id, 'basin', {
        x: 135,
        y: 670,
        z: 110,
        width: 450,
        height: 200,
        depth: 400,
      });
      const frame = frameFor(session, wallId);
      const model = buildSpatialElements(session);
      assert.equal(model.roomKnown, true);
      assert.equal(model.volumes.length, 2);
      assert.ok(model.volumes.every((volume) => volume.hostWallId === wallId));
      assertBounds(localBounds(model.volumes[0], frame), [300, 1500, 40, 640, 870, 900], wallId);
      assertBounds(localBounds(model.volumes[1], frame), [435, 885, 110, 510, 670, 870], wallId);
      const projected = sharedWallContacts(model, wallId);
      assert.equal(projected.length, 2);
      assert.ok(projected.every((contact) => contact.projected));
      const basin = projected.find((contact) => contact.source.key.endsWith('basin_1'));
      assertBounds([basin.start, basin.end, basin.bottom, basin.top], [435, 885, 670, 870], wallId);
      assert.equal(
        model.wallContacts.length,
        0,
        'offset components project without pretending wall contact'
      );
    }
  });
}

it('an oblique host rotates stone and components together without exchanging X lateral, Y height and Z depth', () => {
  const { session: initial, id, wallId } = fixture(2, 'left', [60, 120, 60, 120]);
  let session = stone(initial, id);
  session = component(session, id, 'bracket', {
    x: 80,
    y: 500,
    z: 0,
    width: 25,
    height: 370,
    depth: 520,
  });
  const model = buildSpatialElements(session);
  const frame = frameFor(session, wallId);
  assert.equal(model.roomKnown, true);
  assert.notEqual(frame.along.dx, 0);
  assert.notEqual(frame.along.dy, 0);
  assertBounds(localBounds(model.volumes[0], frame), [300, 1500, 40, 640, 870, 900], 'stone');
  assertBounds(localBounds(model.volumes[1], frame), [380, 405, 0, 520, 500, 870], 'bracket');
  const contact = model.wallContacts.find((item) => item.source.key.endsWith('bracket_1'));
  assert.equal(contact.wallId, wallId);
  assertBounds([contact.start, contact.end], [380, 405], 'bracket wall contact');
});

it('frontão, guarnição and saia have separate measured volumes and preserve global axes on lateral pieces', () => {
  const { session: initial, id, wallId } = fixture();
  let session = stone(initial, id, { z: 0 });
  const parts = [
    ['backsplash', { x: 0, y: 900, z: 0, width: 1200, height: 120, depth: 20 }],
    ['rim', { x: 0, y: 900, z: 580, width: 1200, height: 20, depth: 20 }],
    ['apron', { x: 0, y: 780, z: 580, width: 1200, height: 120, depth: 20 }],
  ];
  for (const [kind, values] of parts) session = component(session, id, kind, values);
  // A side return keeps X as its thickness and Z as its run along the stone depth.
  session = component(
    session,
    id,
    'apron',
    { x: 1180, y: 780, z: 0, width: 20, height: 120, depth: 600 },
    true
  );
  const model = buildSpatialElements(session);
  const frame = frameFor(session, wallId);
  assert.equal(model.volumes.length, 5);
  for (const [kind, values] of parts) {
    const volume = model.volumes.find((item) => item.key.endsWith(`${kind}_1`));
    assertBounds(
      localBounds(volume, frame),
      [300, 1500, values.z, values.z + values.depth, values.y, values.y + values.height],
      kind
    );
  }
  const side = model.volumes.find((item) => item.key.endsWith('apron_2'));
  assertBounds(localBounds(side, frame), [1480, 1500, 0, 600, 780, 900], 'side apron');
  assert.equal(model.volumes.filter((item) => item.typeId === 'sink_apron').length, 2);
  assert.equal(
    sinkAssemblySummary(
      session,
      session.proSequence.find((item) => item.id === id)
    ).groups.find((group) => group.kind === 'apron').components.length,
    2
  );
});

it('moving the stone X anchor moves every component once and preserves all local measurements', () => {
  const { session: initial, id, wallId } = fixture(3, 'right');
  let session = stone(initial, id);
  session = component(session, id, 'shaft', {
    x: -40,
    y: 0,
    z: 0,
    width: 220,
    height: 700,
    depth: 250,
  });
  session = component(session, id, 'basin', {
    x: 135,
    y: 670,
    z: 110,
    width: 450,
    height: 200,
    depth: 400,
  });
  const modelBefore = buildSpatialElements(session);
  const localBefore = JSON.stringify(
    Object.entries(session.measures).filter(
      ([key]) => key.startsWith(`${id}_sink_`) && !key.includes('_stone_1_')
    )
  );
  session = readings(session, id, 'stone_1', { wall_x: 425, z: 100 });
  const modelAfter = buildSpatialElements(session);
  const frame = frameFor(session, wallId);
  for (const before of modelBefore.volumes) {
    const after = modelAfter.volumes.find((volume) => volume.key === before.key);
    const stoneZChange = before.key.endsWith('stone_1') ? 60 : 0;
    before.footprint.forEach((point, i) => {
      near(
        after.footprint[i].x - point.x,
        125 * frame.along.dx + stoneZChange * frame.normal.dx,
        'world X displacement'
      );
      near(
        after.footprint[i].y - point.y,
        125 * frame.along.dy + stoneZChange * frame.normal.dy,
        'world plan depth displacement'
      );
    });
    assert.equal(after.bottom, before.bottom);
    assert.equal(after.top, before.top);
  }
  assert.equal(
    JSON.stringify(
      Object.entries(session.measures).filter(
        ([key]) => key.startsWith(`${id}_sink_`) && !key.includes('_stone_1_')
      )
    ),
    localBefore
  );
  const shaft = modelAfter.volumes.find((volume) => volume.key.endsWith('shaft_1'));
  assertBounds(localBounds(shaft, frame), [385, 605, 0, 250, 0, 700], 'shaft after origin edit');
});

it('one source owns adjacent-wall contacts and editing the anchor removes obsolete contacts without a copied sink', () => {
  const { session: initial, id, wallId } = fixture();
  let session = stone(initial, id, { wall_x: 1800, z: 0 });
  session = component(session, id, 'shaft', {
    x: 900,
    y: 0,
    z: 0,
    width: 300,
    height: 700,
    depth: 250,
  });
  const before = buildSpatialElements(session);
  assert.equal(sharedWallContacts(before, 'prow_1').length, 2);
  assert.ok(
    sharedWallContacts(before, 'prow_1').every(
      (contact) => contact.source.itemId === id && contact.source.hostWallId === wallId
    )
  );
  session = readings(session, id, 'stone_1', { wall_x: 1500 });
  const after = buildSpatialElements(session);
  assert.equal(sharedWallContacts(after, 'prow_1').length, 0);
  assert.equal(sharedWallContacts(after, wallId).length, 2);
  assert.equal(after.volumes.length, 2);
  assert.equal(session.proSequence.filter((item) => item.typeId === 'sink').length, 1);
  assert.ok(
    after.horizontalContacts.every((contact) => contact.source.key === `${id}:sink:shaft_1`)
  );
});

it('a measured negative Z connection is recessed in the host wall and contacts its face only when its bounds cross it', () => {
  const { session: initial, id, wallId } = fixture(1);
  let session = stone(initial, id);
  session = component(session, id, 'water', {
    x: 200,
    y: 550,
    z: -60,
    width: 60,
    height: 80,
    depth: 40,
  });
  const zId = `${id}_sink_water_1_z`;
  assert.deepEqual(
    [
      session.measures[zId].reading1,
      session.measures[zId].reading2,
      session.measures[zId].reading3,
    ],
    [-60, -60, -60]
  );
  assert.equal(session.measures[zId].asBuiltMm, -60);
  const frame = frameFor(session, wallId);
  let model = buildSpatialElements(session);
  const connection = model.volumes.find((volume) => volume.key.endsWith('water_1'));
  assertBounds(
    localBounds(connection, frame),
    [500, 560, -60, -20, 550, 630],
    'embedded connection'
  );
  assert.equal(
    model.wallContacts.some((contact) => contact.source.key === connection.key),
    false
  );
  assert.equal(
    sharedWallContacts(model, wallId).filter((contact) => contact.source.key === connection.key)
      .length,
    1
  );
  session = readings(session, id, 'water_1', { z: -20 });
  model = buildSpatialElements(session);
  const contact = model.wallContacts.find((entry) => entry.source.key === connection.key);
  assert.equal(contact.wallId, wallId);
  assertBounds(
    [contact.start, contact.end, contact.bottom, contact.top],
    [500, 560, 550, 630],
    'connection crossing wall face'
  );
});

it('CAD export uses plan X/Z, height Y and preserves the measured local sink references and source ownership', () => {
  const { session: initial, id, wallId } = fixture(4, 'right');
  let session = stone(initial, id);
  session = component(session, id, 'shaft', {
    x: 80,
    y: 0,
    z: 0,
    width: 250,
    height: 700,
    depth: 300,
  });
  const opening = session.proSequence.find((item) => item.id === id);
  const model = buildSpatialElements(session);
  const exported = exportSpatialElements(session);
  const cad = exportCadBimJson(session, sinkAssemblySteps(opening));
  const points = walkProSequence(session).points;
  const minX = Math.min(...points.map((point) => point.x));
  const minZ = Math.min(...points.map((point) => point.y));
  assert.deepEqual(cad.spatial_elements, exported);
  for (const source of model.volumes) {
    const volume = exported.volumes.find((item) => item.key === source.key);
    assert.equal(volume.hostWallId, wallId);
    assert.equal(volume.itemId, id);
    assert.equal(volume.minY, source.bottom);
    assert.equal(volume.maxY, source.top);
    volume.footprint.forEach((point, i) => {
      assert.deepEqual(Object.keys(point).sort(), ['x', 'z']);
      near(point.x, source.footprint[i].x - minX, 'export plan X');
      near(point.z, source.footprint[i].y - minZ, 'export plan Z');
    });
  }
  assert.ok(exported.horizontalContacts.length > 0);
  assert.ok(
    exported.horizontalContacts.every((contact) => contact.y === 0 && contact.surface === 'floor')
  );
  const fields = cad.measures;
  for (const [key, axis, value] of [
    ['x', 'X', 80],
    ['y', 'Y', 0],
    ['z', 'Z', 0],
  ]) {
    const field = fields[`${id}_sink_shaft_1_${key}`];
    assert.equal(field.axis, axis);
    assert.equal(field.as_built_mm, value);
    assert.deepEqual(field.readings_mm, [value, value, value]);
  }
});
