/**
 * F03-01 a F03-08: perfil, papel conservador, corte Pro, DXF e cadeia partida.
 * Chama as funções enviadas. Não reimplementa o motor.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, recordTripleMeasure, markMeasureAbsent } from '../js/domain/session.js';
import { setSurveyQuantity } from '../js/domain/sessionScope.js';
import { buildFloorPlanLayout, resolveProjectEnvelope } from '../js/domain/floorPlanLayout.js';
import { exportDxfR12, exportMeasuresCsv } from '../js/domain/export.js';
import {
  conservativeReferenceMm,
  geometricRoleForMeasureId,
} from '../js/domain/validationEngine.js';
import {
  activeSurveyProject,
  addSurveyProject,
  projectMeasureId,
} from '../js/domain/surveyProjects.js';
import {
  generateCatalogProfileSvg,
  generateProWallProfileSvg,
  resolveReviewDrawingEnvelope,
  CATALOG_PROFILE_EMPTY_REASON,
} from '../js/domain/proElevationView.js';
import {
  addProOpening,
  addProWall,
  listOpeningWallRuns,
  setProWallTurn,
  toggleProWallDetail,
  walkProSequence,
  PRO_GLOBAL_CEILING_HEIGHT_ID,
} from '../js/domain/proSequence.js';

function roomWalls(lengths) {
  let s = createSession({ profileId: 'generic', settings: { toleranceMm: 5 } });
  if (lengths.length !== 4) s = setSurveyQuantity(s, 'wall', lengths.length);
  for (let i = 0; i < lengths.length; i++) {
    const mm = lengths[i];
    if (mm == null) continue;
    s = recordTripleMeasure(s, `wall_${i + 1}_length`, mm, mm, mm).session;
  }
  return s;
}

function withCeiling(session, mm) {
  return recordTripleMeasure(session, 'ceiling_center', mm, mm, mm).session;
}

function measureEntry(id, a, b, c) {
  const session = recordTripleMeasure(
    createSession({ settings: { toleranceMm: 5 } }),
    id,
    a,
    b,
    c
  ).session;
  return session.measures[id];
}

function referenceOf(entry) {
  return conservativeReferenceMm(entry, geometricRoleForMeasureId(entry.id));
}

function assertSafeNeverRises(entry) {
  const readings = [entry.reading1, entry.reading2, entry.reading3].filter(
    (v) => typeof v === 'number' && Number.isFinite(v)
  );
  const min = Math.min(...readings);
  if (entry.safeMm != null) {
    assert.ok(entry.safeMm <= min, `${entry.id} safe ${entry.safeMm} acima do mínimo ${min}`);
    if (entry.asBuiltMm != null) {
      assert.ok(entry.safeMm <= entry.asBuiltMm, entry.id);
    }
  }
}

function csvColumn(csv, id, column) {
  const lines = csv.split('\n').filter((line) => line && !line.startsWith('#'));
  const header = lines[0].split(',');
  const row = lines.find((line) => line.startsWith(`${id},`));
  assert.ok(row, id);
  return row.split(',')[header.indexOf(column)];
}

function roomPolygon(svg) {
  return svg.match(/<polygon class="pev-wall" points="([^"]+)"/)?.[1] ?? null;
}

const wallSteps = [1, 2, 3, 4].map((n) => ({
  id: `wall_${n}_length`,
  kind: 'measure',
  title: `Parede ${n}`,
}));

describe('F03-01 profundidade do perfil só das paredes 2 e 4', () => {
  it('4100 da parede 3 e 900 de width_1 não viram profundidade', () => {
    const opposite = withCeiling(roomWalls([4000, null, 4100, null]), 2600);
    const oppositeEnv = resolveReviewDrawingEnvelope(opposite);
    assert.equal(oppositeEnv.lengthMm, 4050);
    assert.notEqual(oppositeEnv.depthMm, 4100);
    assert.equal(oppositeEnv.depthMm, null);
    assert.equal(oppositeEnv.heightMm, 2600);
    const oppositeSvg = generateCatalogProfileSvg(oppositeEnv);
    assert.match(oppositeSvg, new RegExp(CATALOG_PROFILE_EMPTY_REASON.slice(0, 24)));
    assert.doesNotMatch(oppositeSvg, /4\.100/);
    assert.doesNotMatch(oppositeSvg, /4100/);

    let zone = roomWalls([5000, null, null, null]);
    zone = recordTripleMeasure(zone, 'width_1', 900, 900, 900).session;
    zone = withCeiling(zone, 2600);
    const zoneEnv = resolveReviewDrawingEnvelope(zone);
    assert.equal(zoneEnv.lengthMm, 5000);
    assert.notEqual(zoneEnv.depthMm, 900);
    assert.equal(zoneEnv.depthMm, null);
    const zoneSvg = generateCatalogProfileSvg(zoneEnv);
    assert.match(zoneSvg, new RegExp(CATALOG_PROFILE_EMPTY_REASON.slice(0, 24)));
    assert.doesNotMatch(zoneSvg, /900/);

    const control = withCeiling(roomWalls([4000, 3000, null, null]), 2600);
    const controlEnv = resolveReviewDrawingEnvelope(control);
    assert.equal(controlEnv.lengthMm, 4000);
    assert.equal(controlEnv.depthMm, 3000);
    const controlSvg = generateCatalogProfileSvg(controlEnv);
    assert.match(controlSvg, /2\.600 mm/);
    assert.match(controlSvg, /3\.000 mm/);
  });

  it('projeto focado continua no mínimo das estações medidas', () => {
    const cases = [
      ['niche', 'depth_1', 800, 'depth_2', 600, 600],
      ['sink', 'depth_1', 400, 'depth_2', 350, 350],
      ['blind', 'depth_1', 90, 'depth_2', 70, 70],
      ['curtain', 'depth_1', 140, 'depth_2', 120, 120],
      ['wall', 'back_depth_lower_left', 500, 'back_depth_lower_center', 420, 420],
    ];
    for (const [kind, fieldA, mmA, fieldB, mmB, expected] of cases) {
      let s = addSurveyProject(createSession({ profileId: 'essential' }), {
        name: `Alvo ${kind}`,
        kind,
      });
      const project = activeSurveyProject(s);
      s = recordTripleMeasure(s, projectMeasureId(project, fieldA), mmA, mmA, mmA).session;
      s = recordTripleMeasure(s, projectMeasureId(project, fieldB), mmB, mmB, mmB).session;
      assert.equal(resolveProjectEnvelope(s).depthMm, expected, kind);
    }
  });
});

describe('F03-02 a F03-04 e F03-08 papel e coluna conservadora', () => {
  it('extremos 2402, 2420 e 480 ficam no mínimo do vão e do início', () => {
    const tight = measureEntry('ceiling_drop_1_height_useful', 2400, 2401, 2402);
    assert.equal(geometricRoleForMeasureId(tight.id), 'clearance');
    assert.equal(referenceOf(tight).valueMm, 2400);
    assertSafeNeverRises(tight);

    const wide = measureEntry('ceiling_drop_1_height_useful', 2380, 2400, 2420);
    assert.equal(referenceOf(wide).valueMm, 2380);
    assert.notEqual(referenceOf(wide).valueMm, 2420);
    assertSafeNeverRises(wide);
    const wideSession = recordTripleMeasure(
      createSession({ settings: { toleranceMm: 5 } }),
      'ceiling_drop_1_height_useful',
      2380,
      2400,
      2420
    ).session;
    const csv = exportMeasuresCsv(wideSession, [
      { id: 'ceiling_drop_1_height_useful', kind: 'measure', title: 'Pé-direito' },
    ]);
    assert.equal(
      csvColumn(csv, 'ceiling_drop_1_height_useful', 'conservative_reference_mm'),
      '2380'
    );
    assert.equal(csvColumn(csv, 'ceiling_drop_1_height_useful', 'geometric_role'), 'clearance');

    for (const id of [
      'ceiling_drop_1_underside_corner_1',
      'ceiling_drop_1_underside_corner_4',
      'pro_wall_1_ceiling_drop_underside_corner_1',
    ]) {
      const corner = measureEntry(id, 2400, 2401, 2402);
      assert.equal(geometricRoleForMeasureId(id), 'clearance', id);
      assert.equal(referenceOf(corner).valueMm, 2400, id);
      assertSafeNeverRises(corner);
    }

    const start = measureEntry('pro_wall_1_ceiling_drop_start', 400, 420, 480);
    assert.equal(geometricRoleForMeasureId(start.id), 'position');
    assert.equal(referenceOf(start).valueMm, 400);
    assert.notEqual(referenceOf(start).valueMm, 480);
    assertSafeNeverRises(start);

    for (const id of [
      'ceiling_drop_1_drop_depth',
      'ceiling_drop_1_plan_length',
      'ceiling_drop_1_plan_width',
      'pro_wall_1_ceiling_drop_depth',
      'pro_wall_1_ceiling_drop_projection',
      'pro_wall_1_ceiling_drop_end',
    ]) {
      const entry = measureEntry(id, 180, 200, 220);
      assert.equal(geometricRoleForMeasureId(id), 'obstacle_extent', id);
      assert.equal(referenceOf(entry).valueMm, 220, id);
      assertSafeNeverRises(entry);
    }
  });

  it('sanca publica o máximo 120 e 70; ocupação e distâncias ficam no extremo certo', () => {
    const occupancy = [
      ['ac_unit_1_width', 800, 820, 900, 900],
      ['ac_unit_1_depth', 800, 820, 900, 900],
      ['shaft_1_width', 120, 140, 180, 180],
      ['shaft_1_depth', 120, 140, 180, 180],
      ['threshold_1_height', 12, 15, 18, 18],
      ['threshold_1_depth', 20, 25, 40, 40],
      ['baseboard_1_height', 70, 80, 95, 95],
      ['pro_wall_1_baseboard_height', 70, 80, 95, 95],
      ['cornice_1_drop', 80, 90, 120, 120],
      ['cornice_1_projection', 40, 50, 70, 70],
    ];
    for (const [id, a, b, c, extreme] of occupancy) {
      const entry = measureEntry(id, a, b, c);
      assert.equal(geometricRoleForMeasureId(id), 'obstacle_extent', id);
      assert.equal(referenceOf(entry).valueMm, extreme, id);
      assertSafeNeverRises(entry);
    }
    const cornice = recordTripleMeasure(
      createSession({ settings: { toleranceMm: 5 } }),
      'cornice_1_drop',
      80,
      90,
      120
    ).session;
    const corniceCsv = exportMeasuresCsv(cornice, [
      { id: 'cornice_1_drop', kind: 'measure', title: 'Sanca' },
    ]);
    assert.equal(csvColumn(corniceCsv, 'cornice_1_drop', 'conservative_reference_mm'), '120');

    for (const id of ['pillar_1_to_wall_a', 'pillar_1_to_wall_b', 'shaft_1_to_corner']) {
      const entry = measureEntry(id, 300, 320, 360);
      assert.equal(geometricRoleForMeasureId(id), 'clearance', id);
      assert.equal(referenceOf(entry).valueMm, 300, id);
      assertSafeNeverRises(entry);
    }

    const staysMin = [
      'ac_unit_1_clearance_top',
      'threshold_1_width',
      'door_1_width',
      'ac_unit_1_height_npa',
      'beam_1_to_wall',
      'pillar_1_clearance',
    ];
    for (const id of staysMin) {
      const entry = measureEntry(id, 300, 320, 360);
      assert.equal(geometricRoleForMeasureId(id), 'clearance', id);
      assert.equal(referenceOf(entry).valueMm, 300, id);
      assertSafeNeverRises(entry);
    }
    for (const id of ['baseboard_1_thickness', 'pipe_pt_1_width', 'pipe_pt_1_depth']) {
      const entry = measureEntry(id, 20, 30, 40);
      assert.equal(geometricRoleForMeasureId(id), 'obstacle_extent', id);
      assert.equal(referenceOf(entry).valueMm, 40, id);
      assertSafeNeverRises(entry);
    }
    const outlet = measureEntry('outlet_1_height', 1000, 1020, 1010);
    assert.equal(geometricRoleForMeasureId(outlet.id), 'position');
    assert.equal(referenceOf(outlet).kind, 'none');
    assert.equal(referenceOf(outlet).valueMm, null);
    assertSafeNeverRises(outlet);
  });
});

describe('F03-05 perfil Pro só com o segmento seguinte perpendicular', () => {
  function proPair(turnDeg, withDrop) {
    let s = createSession({ profileId: 'essential', settings: { toleranceMm: 5 } });
    s.guideViewMode = 'pro';
    const first = addProWall(s);
    s = first.session;
    s = setProWallTurn(s, first.item.id, turnDeg, 'left');
    s = recordTripleMeasure(s, first.item.lengthMeasureId, 4000, 4000, 4000).session;
    const second = addProWall(s);
    s = recordTripleMeasure(second.session, second.item.lengthMeasureId, 2000, 2000, 2000).session;
    s = recordTripleMeasure(s, PRO_GLOBAL_CEILING_HEIGHT_ID, 2600, 2600, 2600).session;
    if (withDrop) {
      s = toggleProWallDetail(s, first.item.id, 'ceilingDrop', true);
      const wall = s.proSequence.find((it) => it.id === first.item.id);
      s = recordTripleMeasure(s, wall.ceilingDrop.startMeasureId, 400, 400, 400).session;
      s = recordTripleMeasure(s, wall.ceilingDrop.endMeasureId, 1800, 1800, 1800).session;
      s = recordTripleMeasure(s, wall.ceilingDrop.depthMeasureId, 200, 200, 200).session;
      s = recordTripleMeasure(s, wall.ceilingDrop.projectionMeasureId, 180, 180, 180).session;
    }
    const wall = s.proSequence.find((it) => it.id === first.item.id);
    const svg = generateProWallProfileSvg(s, wall, walkProSequence(s));
    return svg;
  }

  it('perfil em 45° não repete o retângulo de 90° nem os 2000 mm; volume com Z continua', () => {
    const at90 = proPair(90, false);
    const at45 = proPair(45, false);
    const polygon90 = roomPolygon(at90);
    const polygon45 = roomPolygon(at45);
    assert.ok(polygon90, at90);
    assert.equal(polygon45, null);
    assert.notEqual(polygon90, polygon45);
    assert.match(at90, /2\.600/);
    assert.doesNotMatch(at45, /<polygon class="pev-wall"/);

    const dropAt45 = proPair(45, true);
    assert.equal(roomPolygon(dropAt45), null);
    assert.match(dropAt45, /data-profile-element=/);
    assert.match(dropAt45, /pev-opening/);
  });
});

describe('F03-06 LINE de vão fora da anfitriã', () => {
  it('vão clampado 2000/800 numa anfitriã de 1000 não emite OPENINGS', () => {
    let s = createSession({ profileId: 'essential', settings: { toleranceMm: 5 } });
    s.guideViewMode = 'pro';
    const wall = addProWall(s);
    s = recordTripleMeasure(wall.session, wall.item.lengthMeasureId, 1000, 1000, 1000).session;
    const door = addProOpening(s, 'door', wall.item.id);
    assert.equal(door.ok, true);
    s = door.session;
    s = recordTripleMeasure(s, door.item.offsetMeasureId, 2000, 2000, 2000).session;
    s = recordTripleMeasure(s, door.item.dimMeasureIds.width, 800, 800, 800).session;
    const walk = walkProSequence(s);
    const opening = walk.openings.find((op) => op.id === door.item.id);
    assert.match(opening.warning || '', /maior que a parede-anfitriã/);
    const run = listOpeningWallRuns(s).find((row) => row.widthMm === 800);
    assert.equal(run.ok, false);
    const dxf = exportDxfR12(s, [
      { id: wall.item.lengthMeasureId, kind: 'measure', title: 'P1' },
      { id: door.item.dimMeasureIds.width, kind: 'measure', title: 'Porta' },
    ]);
    assert.match(dxf, /\nLINE\n8\nWALLS\n/);
    assert.doesNotMatch(dxf, /\nLINE\n8\nOPENINGS\n/);
    assert.doesNotMatch(dxf, /\n11\n-800\n/);
  });
});

describe('F03-07 cadeia partida', () => {
  it('cadeia partida 4000 e 4100 não declara fitErrorMm 0 nem continua da origem', () => {
    const s = roomWalls([4000, null, 4100, null]);
    const layout = buildFloorPlanLayout(s);
    assert.equal(layout.ok, true);
    assert.notEqual(layout.fitErrorMm, 0);
    assert.equal(s.measures.wall_1_length.asBuiltMm, 4000);
    assert.equal(s.measures.wall_3_length.asBuiltMm, 4100);
    assert.deepEqual(
      layout.walls.map((w) => w.n),
      [1]
    );
    assert.equal(layout.walls[0].mm, 4000);
    assert.deepEqual(layout.walls[0].from, { x: 0, y: 0 });
    assert.deepEqual(layout.walls[0].to, { x: 4000, y: 0 });
    assert.equal(layout.boundsMm.width, 4000);
    assert.notEqual(layout.boundsMm.width, 8100);
    const dxf = exportDxfR12(s, wallSteps);
    assert.equal((dxf.match(/^LINE$/gm) || []).length, 1);
    assert.match(dxf, /\nLINE\n8\nWALLS\n10\n0\n20\n0\n30\n0\.0\n11\n4000\n21\n0\n/);
    assert.doesNotMatch(dxf, /\n11\n-4100\n/);
    assert.doesNotMatch(dxf, /\n1\nP3 /);
    assert.match(dxf, /\[wall_3_length\][^\n]*as-built=4100/);
    assert.doesNotMatch(dxf, /\n1\nP2 /);
    assert.doesNotMatch(dxf, /\n1\nP4 /);
  });

  it('parede 3 N/A ainda publica as três paredes medidas', () => {
    const s = markMeasureAbsent(roomWalls([4000, 3000, 4000, 3000]), 'wall_3_length');
    const layout = buildFloorPlanLayout(s);
    assert.equal(layout.walls.map((w) => w.n).join(','), '1,2,4');
    assert.deepEqual(layout.walls.find((w) => w.n === 1).from, { x: 0, y: 0 });
    assert.deepEqual(layout.walls.find((w) => w.n === 1).to, { x: 4000, y: 0 });
    assert.deepEqual(layout.walls.find((w) => w.n === 2).from, { x: 4000, y: 0 });
    assert.deepEqual(layout.walls.find((w) => w.n === 2).to, { x: 4000, y: 3000 });
    assert.deepEqual(layout.walls.find((w) => w.n === 4).to, { x: 0, y: -3000 });
    assert.notEqual(layout.boundsMm.width, 8100);
    const dxf = exportDxfR12(s, wallSteps);
    assert.equal((dxf.match(/^LINE$/gm) || []).length, 3);
    assert.match(dxf, /\nLINE\n8\nWALLS\n10\n0\n20\n0\n30\n0\.0\n11\n4000\n21\n0\n/);
    assert.match(dxf, /\nLINE\n8\nWALLS\n10\n4000\n20\n0\n30\n0\.0\n11\n4000\n21\n3000\n/);
    assert.match(dxf, /\nLINE\n8\nWALLS\n10\n0\n20\n0\n30\n0\.0\n11\n0\n21\n-3000\n/);
    assert.doesNotMatch(dxf, /\n1\nP3 /);
    assert.doesNotMatch(dxf, /\n11\n-4100\n/);
  });
});
