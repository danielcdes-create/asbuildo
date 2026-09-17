import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSession, hydrateSession } from '../js/domain/session.js';
import {
  addProWall,
  addProOpening,
  configureProPosition,
  toggleProWallDetail,
  adoptFrontLeftReading,
  walkProSequence,
  stepsFromProSequence,
} from '../js/domain/proSequence.js';
import { buildProElevationModel } from '../js/domain/proElevationModel.js';
import { generateProWallElevationSvg } from '../js/domain/proElevationView.js';
import { migrateWallFrontReferences, wallFaceFrame } from '../js/domain/wallFrame.js';
import { mergeSessionBodies } from '../js/domain/sessionMerge.js';
const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/panel-wall1.json', import.meta.url), 'utf8')
);
const set = (s, id, n) => {
  s.measures[id] = { id, asBuiltMm: n, status: 'ok' };
  return s;
};

it('caso real: referências antigas preservam o volume; confirmação da esquerda reposiciona painel sem alterar leituras', () => {
  const raw = { ...createSession(), ...fixture, guideViewMode: 'pro' };
  const original = JSON.stringify(raw);
  const s = hydrateSession(raw);
  assert.equal(JSON.stringify(raw), original);
  let model = buildProElevationModel(s, s.proSequence[0]).items[0];
  assert.equal(model.x0, 1975, '113 mm desde a direita à borda direita, largura 321');
  assert.equal(model.y0, 1275);
  assert.equal(s.proSequence[2].position3d.x.reference, 'end');
  const fixed = adoptFrontLeftReading(s, 'proo_electrical_panel_1');
  assert.equal(fixed.ok, true);
  assert.deepEqual(fixed.session.measures, s.measures);
  model = buildProElevationModel(fixed.session, fixed.session.proSequence[0]).items[0];
  assert.equal(model.x0, 113);
  assert.equal(model.x1, 434);
  assert.equal(model.y1, 1647);
  const point = walkProSequence(fixed.session).openings.find(
    (o) => o.id === 'proo_electrical_panel_1'
  );
  assert.deepEqual(point.point3d, { x: 113, y: 1275, z: 0 });
  assert.ok(
    Math.abs(point.point.x - 2296) < 0.001,
    'a esquerda frontal é o fim do segmento anti-horário'
  );
  const saved = mergeSessionBodies(s, fixed.session).session;
  assert.equal(buildProElevationModel(saved, saved.proSequence[0]).items[0].x0, 113);
  assert.deepEqual(migrateWallFrontReferences(saved), saved, 'migração idempotente');
  assert.equal(
    adoptFrontLeftReading(saved, 'proo_electrical_panel_1').ok,
    false,
    'não reinterpreta duas vezes'
  );
});
it('cada face usa esquerda-direita em paredes com diferentes ângulos e nos dois sentidos de percurso', () => {
  for (const heading of [0, 90, 180, 270, 37])
    for (const ccw of [true, false]) {
      const angle = (heading * Math.PI) / 180;
      const segment = {
        from: { x: 100, y: 200 },
        to: { x: 100 + 4000 * Math.cos(angle), y: 200 + 4000 * Math.sin(angle) },
        heading,
        mm: 4000,
      };
      const frame = wallFaceFrame(segment, ccw);
      assert.deepEqual(frame.origin, ccw ? segment.to : segment.from);
      // Looking toward the wall: right vector crossed with outward vector points consistently.
      const dot = frame.along.dx * frame.normal.dx + frame.along.dy * frame.normal.dy;
      assert.ok(Math.abs(dot) < 1e-10);
      assert.ok(frame.along.dx * frame.normal.dy - frame.along.dy * frame.normal.dx < 0);
    }
});
it('porta, rodapé e rebaixo novos partem da esquerda e mantêm alinhamento entre planta e elevação', () => {
  let s = addProWall(createSession()).session;
  set(s, 'pro_wall_1_length', 4000);
  set(s, 'pro_ceiling_height_default', 2800);
  s = addProOpening(s, 'door', 'prow_1').session;
  set(s, 'pro_door_1_offset', 300);
  set(s, 'pro_door_1_width', 800);
  set(s, 'pro_door_1_height', 2100);
  assert.equal(buildProElevationModel(s, s.proSequence[0]).items[0].x0, 300);
  assert.equal(walkProSequence(s).openings[0].point.x, 3700);
  for (const detail of ['ceilingDrop', 'baseboard']) {
    s = toggleProWallDetail(s, 'prow_1', detail, true);
    const d = s.proSequence[0][detail];
    set(s, d.startMeasureId, 0);
    set(s, d.endMeasureId, 2000);
    set(s, detail === 'ceilingDrop' ? d.depthMeasureId : d.heightMeasureId, 100);
    set(s, detail === 'ceilingDrop' ? d.projectionMeasureId : d.thicknessMeasureId, 50);
    s = configureProPosition(s, 'prow_1', detail).session;
    const p = s.proSequence[0][detail].position3d;
    set(s, p.x.measureId, 0);
    set(s, p.y.measureId, 0);
    set(s, p.z.measureId, 0);
  }
  const walk = walkProSequence(s);
  for (const detail of ['ceilingDrop', 'baseboard'])
    assert.equal(walk.openings.find((o) => o.id === 'prow_1:' + detail).point.x, 4000);
  const svg = generateProWallElevationSvg(s, s.proSequence[0], walk);
  assert.match(svg, /0 · esquerda \/ piso/);
  assert.match(svg, /Vista de frente · interior/);
  assert.match(
    stepsFromProSequence(s).find((st) => st.id === 'pro_door_1_offset').how,
    /canto esquerdo/
  );
});
it('migração de medidas laterais antigas identifica a direita sem apagar leitura ou inventar largura', () => {
  const raw = {
    ...createSession(),
    proSequence: [
      {
        kind: 'wall',
        id: 'prow_1',
        order: 1,
        lengthMeasureId: 'pro_wall_1_length',
        turnDeg: 90,
        turnDirection: 'left',
        baseboard: {
          startMeasureId: 'bs',
          endMeasureId: 'be',
          heightMeasureId: 'bh',
          thicknessMeasureId: 'bt',
        },
      },
      {
        kind: 'opening',
        id: 'proo_door_1',
        typeId: 'door',
        order: 1,
        hostWallId: 'prow_1',
        offsetMeasureId: 'off',
        endOffsetMeasureId: 'end',
        dimMeasureIds: { width: 'width', height: 'height' },
      },
    ],
    measures: {},
  };
  for (const [id, n] of Object.entries({
    pro_wall_1_length: 4000,
    pro_ceiling_height_default: 2800,
    off: 100,
    width: 800,
    height: 2100,
    bs: 0,
    be: 2000,
    bh: 80,
    bt: 15,
  }))
    set(raw, id, n);
  const s = hydrateSession(raw);
  assert.equal(s.proSequence[1].horizontalOrigin, 'right');
  assert.equal(buildProElevationModel(s, s.proSequence[0]).items[0].x0, 3100);
  assert.match(stepsFromProSequence(s).find((st) => st.id === 'off').how, /canto direito/);
  assert.match(stepsFromProSequence(s).find((st) => st.id === 'bs').how, /direito/);
  assert.deepEqual(s.measures.off.asBuiltMm, raw.measures.off.asBuiltMm);
});
