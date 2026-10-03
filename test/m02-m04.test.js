/**
 * M02, M03 e M04: publicação do máximo no corpo/projeção/arremate
 * e cadeia Medir sem junta inventada na origem.
 * Chama as funções enviadas. Não reimplementa o motor.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, recordTripleMeasure } from '../js/domain/session.js';
import { buildFloorPlanLayout } from '../js/domain/floorPlanLayout.js';
import {
  exportCadBimJson,
  exportDxfR12,
  exportHumanReport,
  exportMeasuresCsv,
  formatSafeReadingLine,
} from '../js/domain/export.js';
import { geometricRoleForMeasureId } from '../js/domain/validationEngine.js';

const OCCUPANCY = [
  ['hood_1_depth', 40, 50, 70, 70, 40],
  ['hood_1_width', 800, 820, 900, 900, 800],
  ['fridge_1_depth', 700, 720, 780, 780, 700],
  ['fridge_1_width', 800, 820, 900, 900, 800],
  ['fridge_1_height', 1800, 1810, 1860, 1860, 1800],
  ['panel_1_width', 400, 420, 480, 480, 400],
  ['sink_1_outer', 500, 520, 560, 560, 500],
  ['door_1_thickness', 140, 150, 180, 180, 140],
  ['window_1_thickness', 140, 150, 180, 180, 140],
  ['railing_1_thickness', 10, 12, 18, 18, 10],
];

function csvColumn(csv, id, column) {
  const lines = csv.split('\n').filter((line) => line && !line.startsWith('#'));
  const header = lines[0].split(',');
  const row = lines.find((line) => line.startsWith(`${id},`));
  assert.ok(row, id);
  return row.split(',')[header.indexOf(column)];
}

function roomWalls(lengths) {
  let s = createSession({ profileId: 'generic', settings: { toleranceMm: 5 } });
  for (let i = 0; i < lengths.length; i++) {
    const mm = lengths[i];
    if (mm == null) continue;
    s = recordTripleMeasure(s, `wall_${i + 1}_length`, mm, mm, mm).session;
  }
  return s;
}

describe('M02 e M03 publicação do máximo', () => {
  it('corpo, projeção e espessura publicam o máximo ao lado do mínimo legado', () => {
    let session = createSession({ settings: { toleranceMm: 5 } });
    for (const [id, a, b, c] of OCCUPANCY) {
      session = recordTripleMeasure(session, id, a, b, c).session;
    }
    session = recordTripleMeasure(session, 'stove_1_width', 600, 610, 640).session;
    const steps = [
      ...OCCUPANCY.map(([id]) => ({ id, kind: 'measure', title: id })),
      { id: 'stove_1_width', kind: 'measure', title: 'stove_1_width' },
    ];
    const csv = exportMeasuresCsv(session, steps);
    const json = exportCadBimJson(session, steps);
    const report = exportHumanReport(session, steps);

    for (const [id, , , , max, min] of OCCUPANCY) {
      const entry = session.measures[id];
      const role = geometricRoleForMeasureId(id);
      const line = formatSafeReadingLine(entry, id, {}, 'pt-BR');
      const published = json.measures[id];
      assert.equal(role, 'obstacle_extent', id);
      assert.equal(published.geometric_role, 'obstacle_extent', id);
      assert.equal(published.conservative_reference.kind, 'max_observed', id);
      assert.equal(published.conservative_reference.valueMm, max, id);
      assert.notEqual(published.conservative_reference.valueMm, null, id);
      assert.equal(published.safe_mm, min, id);
      assert.ok(entry.safeMm <= min, `${id} safe ${entry.safeMm} acima de ${min}`);
      assert.equal(csvColumn(csv, id, 'geometric_role'), 'obstacle_extent', id);
      assert.equal(csvColumn(csv, id, 'conservative_reference_mm'), String(max), id);
      assert.notEqual(csvColumn(csv, id, 'conservative_reference_mm'), '', id);
      assert.equal(csvColumn(csv, id, 'safe_mm'), String(min), id);
      assert.match(line, /mínimo legado/);
      assert.match(line, /máximo observado/);
      assert.match(line, new RegExp(String(min).replace(/\B(?=(\d{3})+(?!\d))/g, '\\.')));
      assert.match(report, new RegExp(`máximo observado ${max} mm \\(não usar o mínimo\\)`));
      console.log(
        `${id} role=${role} ref=${published.conservative_reference.valueMm} safe=${published.safe_mm} csv=${csvColumn(csv, id, 'conservative_reference_mm')} line=${line}`
      );
    }

    const stove = session.measures.stove_1_width;
    const stoveRole = geometricRoleForMeasureId('stove_1_width');
    const stovePublished = json.measures.stove_1_width;
    assert.equal(stoveRole, 'clearance');
    assert.equal(stovePublished.conservative_reference.kind, 'min_observed');
    assert.equal(stovePublished.conservative_reference.valueMm, 600);
    assert.equal(stovePublished.safe_mm, 600);
    assert.ok(stove.safeMm <= 600);
    assert.equal(csvColumn(csv, 'stove_1_width', 'conservative_reference_mm'), '600');
    console.log(
      `stove_1_width role=${stoveRole} ref=${stovePublished.conservative_reference.valueMm} safe=${stovePublished.safe_mm}`
    );
  });
});

describe('M04 cadeia partida sem junta na origem', () => {
  it('paredes 4000 / ausente / ausente / 3000 não unem a parede 4 à origem', () => {
    const s = roomWalls([4000, null, null, 3000]);
    const layout = buildFloorPlanLayout(s);
    const wall1 = layout.walls.find((w) => w.n === 1);
    const wall4 = layout.walls.find((w) => w.n === 4);
    assert.equal(layout.ok, true);
    assert.notEqual(layout.fitErrorMm, 0);
    assert.equal(s.measures.wall_1_length.asBuiltMm, 4000);
    assert.equal(s.measures.wall_4_length.asBuiltMm, 3000);
    assert.equal(wall1.mm, 4000);
    assert.deepEqual(wall1.from, { x: 0, y: 0 });
    assert.deepEqual(wall1.to, { x: 4000, y: 0 });
    assert.equal(
      layout.walls.some((w) => w.n === 2 || w.n === 3),
      false
    );
    if (wall4) {
      assert.equal(wall4.mm, 3000);
      assert.notDeepEqual(wall4.from, wall1.from);
    }
    const dxf = exportDxfR12(s, [
      { id: 'wall_1_length', kind: 'measure', title: 'P1' },
      { id: 'wall_4_length', kind: 'measure', title: 'P4' },
    ]);
    assert.doesNotMatch(dxf, /\nLINE\n8\nWALLS\n10\n0\n20\n0\n30\n0\.0\n11\n0\n21\n-3000\n/);
    console.log(
      `broken wall1=${wall1.mm} wall4measure=${s.measures.wall_4_length.asBuiltMm} wall4segment=${wall4 ? 'loose' : 'absent'} fitErrorMm=${layout.fitErrorMm}`
    );
  });

  it('opostas 4000 e 4100 desenham só a parede 1', () => {
    const s = roomWalls([4000, null, 4100, null]);
    const layout = buildFloorPlanLayout(s);
    assert.deepEqual(
      layout.walls.map((w) => w.n),
      [1]
    );
    assert.equal(layout.walls[0].mm, 4000);
    assert.notEqual(layout.fitErrorMm, 0);
    assert.notEqual(layout.boundsMm.width, 8100);
    assert.equal(s.measures.wall_3_length.asBuiltMm, 4100);
    console.log(
      `opposite walls=${layout.walls.map((w) => w.n).join(',')} mm=${layout.walls[0].mm} fitErrorMm=${layout.fitErrorMm}`
    );
  });

  it('retângulo 4000/3000/4000/3000 continua a fechar', () => {
    const s = roomWalls([4000, 3000, 4000, 3000]);
    const layout = buildFloorPlanLayout(s);
    assert.equal(layout.shape, 'rectangle');
    assert.equal(layout.closed, true);
    assert.equal(layout.fitErrorMm, 0);
    assert.deepEqual(
      layout.walls.map((w) => w.mm),
      [4000, 3000, 4000, 3000]
    );
    console.log(
      `rectangle shape=${layout.shape} closed=${layout.closed} fitErrorMm=${layout.fitErrorMm} mm=${layout.walls.map((w) => w.mm).join('/')}`
    );
  });
});
