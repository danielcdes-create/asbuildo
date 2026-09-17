import { computeZoneFit, createPlanningZone } from '../js/domain/planningZones.js';
import { WALL_TECHNICAL_TYPES } from '../js/domain/wallPosition.js';
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, recordTripleMeasure, hydrateSession } from '../js/domain/session.js';
import {
  addProWall,
  addProOpening,
  toggleProWallDetail,
  setProWallTurn,
  closeProSequence,
  enableProElementSize,
  configureProPosition,
  removeProOpening,
  walkProSequence,
} from '../js/domain/proSequence.js';
import {
  buildSpatialElements,
  sharedWallContacts,
  wallFootprintSpan,
} from '../js/domain/spatialElements.js';
import { buildProElevationModel } from '../js/domain/proElevationModel.js';
import { generateProWallElevationSvg } from '../js/domain/proElevationView.js';
import { polygonArea, clipToRoom } from '../js/domain/surfaceGeometry.js';
import {
  addCeilingPanel,
  addProWallSegment,
  positionCeilingPanel,
  stepsFromSpatialLayout,
  toggleCeilingPanelDetail,
  removeCeilingPanel,
  resolveCeilingPanelFreeHeight,
} from '../js/domain/spatialLayout.js';
import { exportCadBimJson } from '../js/domain/export.js';
import { mergeSessionBodies } from '../js/domain/sessionMerge.js';
const measure = (s, id, mm) => recordTripleMeasure(s, id, mm, mm, mm).session;
function room() {
  let s = createSession({ profileId: 'generic' });
  for (const [i, mm] of [4000, 3000, 4000, 3000].entries()) {
    s = addProWall(s).session;
    s = measure(s, `pro_wall_${i + 1}_length`, mm);
  }
  s = measure(s, 'pro_ceiling_height_default', 2600);
  return closeProSequence(s);
}
function drop(s) {
  s = toggleProWallDetail(s, 'prow_2', 'ceilingDrop', true);
  for (const [suffix, mm] of Object.entries({ start: 0, end: 3000, depth: 250, projection: 400 }))
    s = measure(s, 'pro_wall_2_ceiling_drop_' + suffix, mm);
  return s;
}
it('um rebaixo na Parede 2 desenha só 400 mm nas laterais, atualiza e some sem cópias', () => {
  let s = drop(room());
  const before = JSON.stringify(s);
  const model = buildSpatialElements(s),
    contact = sharedWallContacts(model, 'prow_1')[0];
  assert.deepEqual([contact.start, contact.end, contact.bottom, contact.top], [0, 400, 2350, 2600]);
  assert.equal(sharedWallContacts(model, 'prow_4').length, 0);
  assert.equal(model.volumes.length, 1);
  assert.equal(new Set(model.horizontalContacts.map((c) => c.surface)).has('floor'), false);
  assert.equal(
    model.horizontalContacts
      .filter((c) => c.surface === 'ceiling')
      .reduce((sum, c) => sum + Math.abs(polygonArea(c.footprint)), 0),
    1200000
  );
  assert.equal(JSON.stringify(s), before);
  const wall = s.proSequence.find((w) => w.id === 'prow_1');
  assert.match(
    generateProWallElevationSvg(s, wall, walkProSequence(s)),
    /data-shared-source="prow_2:ceilingDrop"/
  );
  s = measure(s, 'pro_wall_2_ceiling_drop_projection', 650);
  assert.equal(sharedWallContacts(buildSpatialElements(s), 'prow_1')[0].end, 650);
  assert.equal(s.proSequence.find((w) => w.id === 'prow_1').ceilingDrop, null);
  s = toggleProWallDetail(s, 'prow_2', 'ceilingDrop', false);
  assert.equal(buildSpatialElements(s).wallContacts.length, 0);
});
it('rebaixo compartilhado participa da altura livre e da conferência de janela na outra parede', () => {
  let s = drop(room());
  s = addProOpening(s, 'window', 'prow_1').session;
  for (const [suffix, mm] of Object.entries({
    offset: 100,
    width: 200,
    sill_height: 1800,
    opening_height: 600,
  }))
    s = measure(s, 'pro_window_1_' + suffix, mm);
  const window = buildProElevationModel(s, s.proSequence[0]).items[0];
  assert.equal(window.topGap, -50);
  assert.ok(window.issues.some((i) => /altura/.test(i)));
});
it('todos os volumes XYZ podem tocar parede vizinha, piso e teto; Z afastado elimina o contato da origem', () => {
  let s = room();
  s = addProOpening(s, 'shaft', 'prow_2').session;
  s = enableProElementSize(s, 'proo_shaft_1').session;
  s = configureProPosition(s, 'proo_shaft_1', null, 'x', {
    reference: 'end',
    anchor: 'max',
  }).session;
  for (const [suffix, mm] of Object.entries({
    position_x: 0,
    position_y: 0,
    position_z: 0,
    width: 500,
    height: 2600,
    depth: 300,
  }))
    s = measure(s, 'pro_shaft_1_' + suffix, mm);
  let model = buildSpatialElements(s);
  assert.equal(sharedWallContacts(model, 'prow_1')[0].end, 300);
  assert.deepEqual([...new Set(model.horizontalContacts.map((c) => c.surface))].sort(), [
    'ceiling',
    'floor',
  ]);
  s = measure(s, 'pro_shaft_1_position_z', 100);
  model = buildSpatialElements(s);
  assert.equal(model.wallContacts.filter((c) => c.wallId === 'prow_2').length, 0);
  assert.deepEqual(
    [sharedWallContacts(model, 'prow_1')[0].start, sharedWallContacts(model, 'prow_1')[0].end],
    [100, 400]
  );
  s = removeProOpening(s, 'proo_shaft_1').session;
  assert.equal(buildSpatialElements(s).volumes.length, 0);
});
it('contato em ângulo é interseção real, e tocar só o vértice não vira uma faixa', () => {
  const rectangle = [
    { x: 0, y: 0 },
    { x: 1000, y: 0 },
    { x: 1000, y: 400 },
    { x: 0, y: 400 },
  ];
  const n = Math.SQRT1_2;
  const frame = {
    origin: { x: 0, y: 0 },
    heading: 45,
    normalHeading: 135,
    along: { dx: n, dy: n },
    normal: { dx: -n, dy: n },
  };
  const span = wallFootprintSpan(rectangle, frame, 2000);
  assert.ok(Math.abs(span.end - 400 * Math.SQRT2) < 1e-6);
  assert.equal(
    wallFootprintSpan(
      rectangle,
      { ...frame, along: { dx: n, dy: -n }, normal: { dx: n, dy: n } },
      2000
    ),
    null
  );
});
it('leituras incompletas e percurso com lacuna suspendem compartilhamento; restauração recalcula', () => {
  let s = drop(room());
  delete s.measures.pro_wall_2_ceiling_drop_projection;
  assert.equal(buildSpatialElements(s).volumes.length, 0);
  s = measure(s, 'pro_wall_2_ceiling_drop_projection', 400);
  const hydrated = hydrateSession(JSON.parse(JSON.stringify(s)));
  assert.equal(sharedWallContacts(buildSpatialElements(hydrated), 'prow_1')[0].end, 400);
  delete s.measures.pro_wall_2_length;
  assert.equal(buildSpatialElements(s).volumes.length, 0);
});
it('piso em L recorta o volume e exclui a parte fora do ambiente', () => {
  const room = [
    { x: 0, y: 0 },
    { x: 4000, y: 0 },
    { x: 4000, y: 2000 },
    { x: 2000, y: 2000 },
    { x: 2000, y: 3000 },
    { x: 0, y: 3000 },
  ];
  const rectangle = [
    { x: 1000, y: 1000 },
    { x: 3500, y: 1000 },
    { x: 3500, y: 2800 },
    { x: 1000, y: 2800 },
  ];
  const pieces = clipToRoom(rectangle, room);
  assert.equal(
    pieces.reduce((sum, p) => sum + Math.abs(polygonArea(p)), 0),
    3300000
  );
});
it('pano de forro usa medidas próprias de posição, compartilha sem duplicar e preserva referências no merge', () => {
  let s = room();
  s = addCeilingPanel(s, { label: 'Forro da janela', hostFaceIds: ['prow_1', 'prow_2'] }).session;
  assert.equal(buildSpatialElements(s).volumes.length, 0);
  s = positionCeilingPanel(s, 'pan_1', 'prow_2');
  const panel = s.ceilingPanels[0];
  for (const [id, mm] of [
    [panel.placement.xMeasureId, 0],
    [panel.placement.zMeasureId, 0],
    [panel.planLengthMeasureId, 3000],
    [panel.planWidthMeasureId, 400],
    [panel.dropMeasureId, 250],
  ])
    s = measure(s, id, mm);
  assert.ok(stepsFromSpatialLayout(s).some((step) => step.id === panel.placement.xMeasureId));
  assert.equal(sharedWallContacts(buildSpatialElements(s), 'prow_1')[0].end, 400);
  assert.equal(buildProElevationModel(s, s.proSequence[1]).drops.length, 1);
  const rehosted = positionCeilingPanel(s, 'pan_1', 'prow_3');
  assert.equal(
    buildSpatialElements(mergeSessionBodies(s, rehosted, { preferOnTie: 'other' }).session).volumes
      .length,
    0
  );
  const exported = exportCadBimJson(s, []).spatial_elements;
  assert.equal(exported.volumes.length, 1);
  assert.equal(buildSpatialElements(removeCeilingPanel(s, 'pan_1')).volumes.length, 0);
});

it('percurso horário mantém a origem frontal local e a mesma faixa física compartilhada', () => {
  let s = room();
  for (const wall of s.proSequence.filter((w) => w.kind === 'wall'))
    s = setProWallTurn(s, wall.id, 90, 'right');
  s = drop(s);
  const c = sharedWallContacts(buildSpatialElements(s), 'prow_1')[0];
  assert.deepEqual([c.start, c.end], [3600, 4000]);
});
it('pano removido não reaparece após merge e sua altura inferior medida não perde a queda novamente', () => {
  let s = room();
  s = addCeilingPanel(s).session;
  s = positionCeilingPanel(s, 'pan_1', 'prow_2');
  s = toggleCeilingPanelDetail(s, 'pan_1', 'height', true);
  const p = s.ceilingPanels[0];
  s = measure(s, p.heightMeasureId, 2350);
  s = measure(s, p.dropMeasureId, 250);
  assert.equal(resolveCeilingPanelFreeHeight(s, p, [s.proSequence[1]]).valueMm, 2350);
  const removed = removeCeilingPanel(s, p.id),
    merged = mergeSessionBodies(s, removed, { preferOnTie: 'other' }).session;
  assert.equal(merged.ceilingPanels.length, 0);
  assert.equal(merged.measures[p.heightMeasureId], undefined);
  assert.equal(addCeilingPanel(merged).panel.id, 'pan_2');
});

it('o motor comum atende todos os tipos de elementos da parede com dimensões e posição medidas', () => {
  for (const type of [
    'door',
    'window',
    'counter',
    'sink',
    'niche',
    'curtain',
    ...Object.keys(WALL_TECHNICAL_TYPES),
  ]) {
    let s = room();
    const created = addProOpening(s, type, 'prow_2');
    assert.equal(created.ok, true, type);
    s = created.session;
    const id = created.item.id;
    s = enableProElementSize(s, id).session;
    for (const [axis, reference, anchor] of [
      ['x', 'end', 'max'],
      ['y', 'floor', 'min'],
      ['z', 'front', 'min'],
    ])
      s = configureProPosition(s, id, null, axis, { reference, anchor }).session;
    const item = s.proSequence.find((i) => i.id === id);
    for (const dimId of Object.values(item.dimMeasureIds)) s = measure(s, dimId, 300);
    for (const axis of ['x', 'y', 'z']) s = measure(s, item.position3d[axis].measureId, 0);
    const model = buildSpatialElements(s);
    assert.equal(model.volumes.length, 1, type + ': ' + JSON.stringify(model.pending));
    assert.equal(sharedWallContacts(model, 'prow_1')[0].end, 300, type);
  }
});

it('planejamento considera o rebaixo compartilhado apenas quando o trecho da zona o alcança', () => {
  let s = drop(room());
  const zone = createPlanningZone({ kind: 'cabinet', hostFaceId: 'prow_1' });
  assert.equal(computeZoneFit(s, zone).controllingHeightMm, 2350);
  const added = addProWallSegment(s, 'prow_1');
  s = added.session;
  const segment = added.segment;
  s = measure(s, segment.startOffsetMeasureId, 500);
  s = measure(s, segment.lengthMeasureId, 1000);
  const bounded = { ...zone, hostSegmentId: segment.id };
  assert.equal(computeZoneFit(s, bounded).controllingHeightMm, 2600);
  s = measure(s, segment.startOffsetMeasureId, 0);
  assert.equal(computeZoneFit(s, bounded).controllingHeightMm, 2350);
});
