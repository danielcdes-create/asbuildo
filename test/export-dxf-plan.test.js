/**
 * DXF-PLANTA: exportDxfR12 emite LINE da planta shipped, sem inventar mm.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  recordTripleMeasure,
  setGuideViewMode,
  patchMeasureMeta,
} from '../js/domain/session.js';
import { exportDxfR12 } from '../js/domain/export.js';
import { buildFloorPlanLayout } from '../js/domain/floorPlanLayout.js';
import { addSurveyProject, projectMeasureId } from '../js/domain/surveyProjects.js';
import {
  addProWall,
  addProOpening,
  closeProSequence,
  walkProSequence,
} from '../js/domain/proSequence.js';

const wallSteps = [1, 2, 3, 4].map((n) => ({
  id: `wall_${n}_length`,
  kind: 'measure',
  title: `Parede ${n}`,
}));

function lineCount(dxf) {
  return (dxf.match(/^LINE$/gm) || []).length;
}

describe('DXF-PLANTA — LINE à escala', () => {
  it('retângulo Medir 4000×3000: 4 LINE no layout shipped', () => {
    let s = createSession({ profileId: 'essential' });
    s = recordTripleMeasure(s, 'wall_1_length', 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, 'wall_2_length', 3000, 3000, 3000).session;
    s = recordTripleMeasure(s, 'wall_3_length', 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, 'wall_4_length', 3000, 3000, 3000).session;
    const layout = buildFloorPlanLayout(s);
    assert.equal(layout.ok, true);
    assert.equal(layout.shape, 'rectangle');
    const dxf = exportDxfR12(s, wallSteps);
    assert.match(dxf, /^LINE$/m);
    assert.match(dxf, /^WALLS$/m);
    assert.equal(lineCount(dxf), layout.walls.length);
    assert.equal(lineCount(dxf), 4);
    assert.match(dxf, /\n10\n0\n20\n0\n/);
    assert.match(dxf, /\n11\n4000\n21\n0\n/);
    assert.match(dxf, /as-built=4000/);
    assert.match(dxf, /planta LINE/);
  });

  it('trapézio Medir não fecha retângulo inventado: LINE = paredes do layout', () => {
    let s = createSession({ profileId: 'essential' });
    s = recordTripleMeasure(s, 'wall_1_length', 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, 'wall_2_length', 3000, 3000, 3000).session;
    s = recordTripleMeasure(s, 'wall_3_length', 3500, 3500, 3500).session;
    s = recordTripleMeasure(s, 'wall_4_length', 2800, 2800, 2800).session;
    const layout = buildFloorPlanLayout(s);
    assert.equal(layout.ok, true);
    assert.notEqual(layout.shape, 'rectangle');
    const last = layout.walls[layout.walls.length - 1];
    assert.ok(Math.abs(last.to.x) > 1 || Math.abs(last.to.y) > 1);
    const dxf = exportDxfR12(s, wallSteps);
    assert.equal(lineCount(dxf), layout.walls.length);
    assert.match(dxf, new RegExp(`\\n11\\n${last.to.x}\\n21\\n${last.to.y}\\n`));
  });

  it('Pro fechado: LINE segue walkProSequence, não o solver Medir', () => {
    let s = setGuideViewMode(createSession({ profileId: 'essential' }), 'pro');
    const specs = [4000, 3000, 4000, 3000];
    const wallIds = [];
    for (const mm of specs) {
      const added = addProWall(s);
      s = recordTripleMeasure(added.session, added.item.lengthMeasureId, mm, mm, mm).session;
      wallIds.push(added.item.id);
    }
    s = closeProSequence(s);
    const walk = walkProSequence(s);
    assert.equal(walk.wallSegments.length, 4);
    const steps = s.proSequence
      .filter((it) => it.kind === 'wall')
      .map((w) => ({ id: w.lengthMeasureId, kind: 'measure', title: `Parede ${w.order}` }));
    const dxf = exportDxfR12(s, steps);
    assert.equal(lineCount(dxf), 4);
    assert.match(dxf, /\n11\n4000\n21\n0\n/);
    assert.match(dxf, /\n11\n4000\n21\n3000\n/);
  });

  it('vão Medir com hostWallId não vira LINE de abertura (não inventa posição)', () => {
    let s = createSession({ profileId: 'essential' });
    s = recordTripleMeasure(s, 'wall_1_length', 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, 'wall_2_length', 3000, 3000, 3000).session;
    s = recordTripleMeasure(s, 'wall_3_length', 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, 'wall_4_length', 3000, 3000, 3000).session;
    s = recordTripleMeasure(s, 'door_1_width', 800, 800, 800).session;
    s = patchMeasureMeta(s, 'door_1_width', { hostWallId: 'wall_1_length' });
    const layout = buildFloorPlanLayout(s);
    const dxf = exportDxfR12(s, [
      ...wallSteps,
      { id: 'door_1_width', kind: 'measure', title: 'Porta 1' },
    ]);
    assert.equal(lineCount(dxf), layout.walls.length);
    assert.doesNotMatch(dxf, /\nLINE\n8\nOPENINGS\n/);
    assert.match(dxf, /door_1_width/);
  });

  it('Pro: vão com offset e largura vira LINE em OPENINGS', () => {
    let s = setGuideViewMode(createSession({ profileId: 'essential' }), 'pro');
    const wall = addProWall(s);
    s = recordTripleMeasure(wall.session, wall.item.lengthMeasureId, 4000, 4000, 4000).session;
    const door = addProOpening(s, 'door', wall.item.id);
    assert.equal(door.ok, true);
    s = door.session;
    s = recordTripleMeasure(s, door.item.offsetMeasureId, 200, 200, 200).session;
    s = recordTripleMeasure(s, door.item.dimMeasureIds.width, 800, 800, 800).session;
    const walk = walkProSequence(s);
    const op = walk.openings.find((o) => o.id === door.item.id);
    assert.ok(op && op.point);
    const dxf = exportDxfR12(s, [
      { id: wall.item.lengthMeasureId, kind: 'measure', title: 'P1' },
      { id: door.item.dimMeasureIds.width, kind: 'measure', title: 'Porta' },
    ]);
    assert.equal(lineCount(dxf), 2);
    assert.match(dxf, /\nLINE\n8\nOPENINGS\n/);
    assert.match(dxf, new RegExp(`\\n10\\n${op.point.x}\\n20\\n${op.point.y}\\n`));
  });

  it('sem comprimento de planta: TEXT de cotas, zero LINE', () => {
    let s = createSession();
    s = recordTripleMeasure(s, 'ceiling_1', 2700, 2700, 2700).session;
    const dxf = exportDxfR12(s, [{ id: 'ceiling_1', kind: 'measure', title: 'Pé-direito' }]);
    assert.equal(lineCount(dxf), 0);
    assert.match(dxf, /TEXT/);
    assert.match(dxf, /ceiling_1/);
  });

  it('parede avulsa Pro exporta sua geometria e preserva o percurso do projeto irmão', () => {
    let s = setGuideViewMode(createSession(), 'pro');
    const roomWall = addProWall(s);
    s = recordTripleMeasure(
      roomWall.session,
      roomWall.item.lengthMeasureId,
      9000,
      9000,
      9000
    ).session;
    const sequence = globalThis.structuredClone(s.proSequence);
    s = setGuideViewMode(addSurveyProject(s, { kind: 'wall', name: 'Parede da cabeceira' }), 'pro');
    const widthId = projectMeasureId(s.activeProjectId, 'width_1');
    s = recordTripleMeasure(s, widthId, 3000, 3000, 3000).session;
    const layout = buildFloorPlanLayout(s);
    assert.equal(layout.ok, true);
    assert.ok(layout.walls.length > 0);
    const dxf = exportDxfR12(s, [{ id: widthId, kind: 'measure', title: 'Largura da parede' }]);
    assert.equal(lineCount(dxf), layout.walls.length);
    assert.match(dxf, /\n11\n3000\n21\n0\n/);
    assert.doesNotMatch(dxf, /9000/);
    assert.deepEqual(s.proSequence, sequence);
    assert.equal(s.measures[roomWall.item.lengthMeasureId].asBuiltMm, 9000);
  });
});
