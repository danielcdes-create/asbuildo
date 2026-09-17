import { it } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, recordTripleMeasure, hydrateSession } from '../js/domain/session.js';
import {
  addProWall,
  addProOpening,
  closeProSequence,
  setProWallTurn,
  stepsFromProSequence,
  enableProElementSize,
} from '../js/domain/proSequence.js';
import { createSinkAssembly } from '../js/domain/sinkAssembly.js';
import { exportCadBimJson, exportHumanReport } from '../js/domain/export.js';
import { AXIS_CONVENTION } from '../js/domain/coordinateAxes.js';
import { createWallPosition } from '../js/domain/wallPosition.js';

const measure = (s, id, mm) => recordTripleMeasure(s, id, mm, mm, mm).session;
function fixture(direction = 'left') {
  let session = createSession({ profileId: 'generic' });
  for (const [i, length] of [4000, 3000, 4000, 3000].entries()) {
    session = addProWall(session).session;
    session = measure(session, `pro_wall_${i + 1}_length`, length);
    session = setProWallTurn(session, `prow_${i + 1}`, 90, direction);
  }
  session = measure(session, 'pro_ceiling_height_default', 2600);
  session = closeProSequence(session);
  const added = addProOpening(session, 'sink', 'prow_2');
  session = added.session;
  const opening = session.proSequence.find((it) => it.id === added.item.id);
  opening.sinkAssembly = createSinkAssembly(opening.id);
  // Preserve an older simple survey with contradictory readings.
  session = measure(session, opening.offsetMeasureId, 999);
  for (const id of Object.values(opening.dimMeasureIds)) session = measure(session, id, 777);
  for (const [key, mm] of Object.entries({
    wall_x: 113,
    z: 25,
    width: 1200,
    depth: 600,
    thickness: 30,
    underside: 870,
  }))
    session = measure(session, `${opening.id}_sink_stone_1_${key}`, mm);
  return { session, id: opening.id };
}
const cad = (session) => exportCadBimJson(session, stepsFromProSequence(session));

it('Pro exports use current detailed stone measurements instead of preserved simple sink readings', () => {
  const { session, id } = fixture();
  const json = cad(session);
  const sink = json.pro_sequence.openings[0];
  assert.equal(sink.offset_mm, 113);
  assert.deepEqual(sink.dims_mm, { width: 1200, depth: 600, thickness: 30 });
  assert.deepEqual(sink.wall_position_mm, { x: 113, y: 870, z: 25 });
  assert.equal(sink.source_key, `${id}:sink:stone_1`);
  assert.equal(sink.geometry_source, 'sink_assembly_stone');
  assert.equal(json.spatial_elements.volumes[0].key, sink.source_key);
  const line = exportHumanReport(session, stepsFromProSequence(session))
    .split('\n')
    .find((line) => line.includes('Conjunto da pia · pedra de referência'));
  assert.match(line, /113/);
  assert.match(line, /canto esquerdo/);
  assert.match(line, /comprimento X/);
  assert.match(line, /espessura Y/);
  assert.doesNotMatch(line, /999|777/);
});

it('missing detailed stone origin and dimensions stay missing in every export summary', () => {
  const { session, id } = fixture();
  delete session.measures[`${id}_sink_stone_1_wall_x`];
  delete session.measures[`${id}_sink_stone_1_width`];
  const json = cad(session);
  const sink = json.pro_sequence.openings[0];
  assert.equal(sink.offset_mm, null);
  assert.equal(sink.dims_mm.width, null);
  assert.equal(sink.wall_position_mm.x, null);
  assert.equal(json.spatial_elements.volumes.length, 0);
  const line = exportHumanReport(session, stepsFromProSequence(session))
    .split('\n')
    .find((line) => line.includes('Conjunto da pia · pedra de referência'));
  assert.match(line, /sem posição ainda/);
  assert.match(line, /comprimento X: \(não medido\)/);
  assert.doesNotMatch(line, /999|777/);
});

it('canonical Pro vertices and sink volumes share the lower-left X/Z frame for both route directions and reload', () => {
  for (const direction of ['left', 'right']) {
    const { session } = fixture(direction);
    const json = cad(session);
    const pro = json.pro_sequence;
    assert.equal(pro.coordinate_reference.axis_convention, AXIS_CONVENTION);
    assert.equal(pro.vertices_reference.legacy, true);
    assert.match(pro.vertices_reference.coordinates.y, /not vertical height/);
    assert.equal(Math.min(...pro.canonicalVertices.map((p) => p.x)), 0);
    assert.equal(Math.min(...pro.canonicalVertices.map((p) => p.z)), 0);
    const origin = pro.coordinate_reference.origin_in_legacy_plan;
    assert.deepEqual(
      pro.canonicalVertices,
      pro.vertices.map((p) => ({ x: p.x - origin.x, z: p.y - origin.y }))
    );
    for (const point of json.spatial_elements.volumes[0].footprint) {
      assert.equal(Object.hasOwn(point, 'y'), false);
      assert(point.x >= 0 && point.x <= 4000);
      assert(point.z >= 0 && point.z <= 3000);
    }
    const reloaded = cad(hydrateSession(JSON.parse(JSON.stringify(session))));
    assert.deepEqual(reloaded.pro_sequence.canonicalVertices, pro.canonicalVertices);
    assert.deepEqual(reloaded.spatial_elements.volumes, json.spatial_elements.volumes);
  }
});

it('a point with no measured width exports its known center instead of claiming a left edge', () => {
  let { session } = fixture();
  const added = addProOpening(session, 'outlet', 'prow_2');
  session = added.session;
  const outlet = session.proSequence.find((it) => it.id === added.item.id);
  outlet.position3d = createWallPosition(outlet.id, true);
  session = measure(session, outlet.position3d.x.measureId, 300);
  const json = cad(session);
  const point = json.pro_sequence.openings.find((it) => it.type_id === 'outlet');
  assert.equal(point.offset_mm, 300);
  assert.equal(point.offset_reference, 'wall_front_left_to_center');
  const line = exportHumanReport(session, stepsFromProSequence(session))
    .split('\n')
    .find((line) => line.includes('Tomada') && line.includes('canto esquerdo'));
  assert.match(line, /até o centro/);
  session = enableProElementSize(session, outlet.id).session;
  const sizedOutlet = session.proSequence.find((it) => it.id === outlet.id);
  session = measure(session, sizedOutlet.dimMeasureIds.width, 80);
  const positioned = cad(session).pro_sequence.openings.find((it) => it.type_id === 'outlet');
  assert.equal(positioned.offset_mm, 260);
  assert.equal(positioned.offset_reference, 'wall_front_left_to_left_edge');
});
