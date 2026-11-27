import { it } from 'node:test';
import { mergeSessionBodies } from '../js/domain/sessionMerge.js';
import { reconcileSessionRevision } from '../js/domain/sessionReconciliation.js';
import assert from 'node:assert/strict';
import {
  createSession,
  setGuideViewMode,
  recordTripleMeasure,
  hydrateSession,
} from '../js/domain/session.js';
import {
  addProWall,
  addProOpening,
  configureProPosition,
  enableProElementSize,
  openingMeasureQueue,
  stepsFromProSequence,
  walkProSequence,
  toggleProWallDetail,
  wallDetailMeasureIds,
  removeProOpening,
  resolveWallHeightMm,
} from '../js/domain/proSequence.js';
import {
  WALL_TECHNICAL_TYPES,
  createWallPosition,
  resolveWallPosition,
  normalizeWallPosition,
  wallPositionIds,
  openingBoxSize,
} from '../js/domain/wallPosition.js';
import { buildProElevationModel } from '../js/domain/proElevationModel.js';
import { generateProWallElevationSvg } from '../js/domain/proElevationView.js';
import { generateProFloorPlanSvg } from '../js/domain/proPlanView.js';
import { createAppStore } from '../js/app/store.js';
import { createProSequenceController } from '../js/app/controllers/proSequenceController.js';

function measured(s, values) {
  for (const [id, mm] of Object.entries(values)) {
    const result = recordTripleMeasure(s, id, mm, mm, mm);
    assert.ok(result.session.measures[id]?.status === 'ok', id + ' deve aceitar ' + mm);
    s = result.session;
  }
  return s;
}
function fixture() {
  let s = setGuideViewMode(createSession({ profileId: 'essential' }), 'pro');
  s = addProWall(s).session;
  return measured(s, { pro_wall_1_length: 5000, pro_ceiling_height_default: 2800 });
}
function place(s, id, values, detail = null) {
  const result = configureProPosition(s, id, detail);
  assert.equal(result.ok, true);
  return measured(result.session, Object.fromEntries(result.ids.map((key, i) => [key, values[i]])));
}
it('canto final, teto, bordas e embutimento resolvem um volume sem alterar as distâncias medidas', () => {
  const p = createWallPosition('pro_other_1');
  p.x.reference = 'end';
  p.x.anchor = 'max';
  p.y.reference = 'ceiling';
  p.y.anchor = 'max';
  p.z.reference = 'behind';
  const measures = Object.fromEntries(
    [
      [p.x.measureId, 500],
      [p.y.measureId, 300],
      [p.z.measureId, 50],
    ].map(([id, asBuiltMm]) => [id, { asBuiltMm }])
  );
  const r = resolveWallPosition(
    p,
    { width: 400, height: 600, depth: 100 },
    { length: 5000, height: 2800 },
    measures
  );
  assert.deepEqual(r.base, { x: 4100, z: -50, y: 1900 });
  assert.deepEqual(r.issues, []);
  const changedWall = resolveWallPosition(p, r.size, { length: 5200, height: 3000 }, measures);
  assert.deepEqual(changedWall.base, { x: 4300, z: -50, y: 2100 });
  assert.equal(measures[p.x.measureId].asBuiltMm, 500);
});
it('todos os novos tipos entram na parede com coleta própria, persistência e remoção completa', () => {
  for (const type of Object.keys(WALL_TECHNICAL_TYPES)) {
    let s = fixture();
    const added = addProOpening(s, type, 'prow_1');
    assert.equal(added.ok, true, type);
    s = added.session;
    const queue = openingMeasureQueue(added.item);
    assert.equal(queue.length, 6, type);
    const generated = new Set(stepsFromProSequence(s).map((step) => step.id));
    assert.ok(
      queue.every((id) => generated.has(id)),
      type + ': toda coleta possui etapa'
    );
    s = measured(
      s,
      Object.fromEntries(queue.map((id, i) => [id, [1000, 1000, 0, 400, 300, 120][i]]))
    );
    s = hydrateSession(JSON.parse(JSON.stringify(s)));
    assert.equal(s.proSequence[1].position3d.x.reference, 'start');
    assert.equal(buildProElevationModel(s, s.proSequence[0]).items[0].drawable, true, type);
    const removed = removeProOpening(s, added.item.id).session;
    for (const id of queue) assert.equal(removed.measures[id], undefined);
  }
});
it('tomada é símbolo por centro, recebe contorno ao medir tamanho e mantém sua posição', () => {
  let s = addProOpening(fixture(), 'outlet', 'prow_1').session;
  s = place(s, 'proo_outlet_1', [1000, 1100, 0]);
  let model = buildProElevationModel(s, s.proSequence[0]);
  assert.equal(model.items[0].point, true);
  assert.equal(model.items[0].x0, 1000);
  assert.match(
    generateProWallElevationSvg(s, s.proSequence[0], walkProSequence(s)),
    /class="pev-point"/
  );
  const sized = enableProElementSize(s, 'proo_outlet_1');
  s = measured(sized.session, Object.fromEntries(sized.ids.map((id, i) => [id, [80, 120, 20][i]])));
  model = buildProElevationModel(s, s.proSequence[0]);
  assert.equal(model.items[0].point, false);
  assert.equal(model.items[0].x0, 960);
  assert.equal(model.items[0].y0, 1040);
  assert.match(generateProFloorPlanSvg(walkProSequence(s)), /pfp-element-footprint/);
});
it('trocar referência invalida só a coordenada escolhida e não desenha posição antiga', () => {
  let s = addProOpening(fixture(), 'outlet', 'prow_1').session;
  s = place(s, 'proo_outlet_1', [1000, 1100, 0]);
  const ids = wallPositionIds(s.proSequence[1].position3d);
  const stored = { ...s, currentStepId: ids[0] };
  const configured = configureProPosition(stored, 'proo_outlet_1', null, 'x', {
    reference: 'end',
    anchor: 'center',
  });
  s = mergeSessionBodies(stored, configured.session).session;
  assert.equal(s.currentStepId, ids[0]);
  assert.equal(s.measures[ids[0]], undefined);
  assert.equal(
    mergeSessionBodies(s, stored, { preferOnTie: 'base' }).session.measures[ids[0]],
    undefined
  );
  assert.equal(s.measures[ids[1]].asBuiltMm, 1100);
  assert.equal(s.measures[ids[2]].asBuiltMm, 0);
  assert.equal(buildProElevationModel(s, s.proSequence[0]).items[0].drawable, false);
  s = measured(s, { [ids[0]]: 500 });
  assert.equal(buildProElevationModel(s, s.proSequence[0]).items[0].x0, 4500);
});
it('reconciliação descarta releituras concorrentes feitas pelo marco anterior', () => {
  const opened = addProOpening(fixture(), 'outlet', 'prow_1').session;
  const base = place(opened, 'proo_outlet_1', [1000, 1100, 0]);
  const [x, y, z] = wallPositionIds(base.proSequence[1].position3d);
  const moved = configureProPosition(base, 'proo_outlet_1', null, 'x', {
    reference: 'end',
    anchor: 'center',
  }).session;
  const oldReference = measured(base, { [x]: 1200, [y]: 1150 });
  const reconciled = reconcileSessionRevision(base, moved, oldReference);
  assert.equal(reconciled.proSequence[1].position3d.x.reference, 'end');
  assert.equal(reconciled.measures[x], undefined);
  assert.equal(reconciled.measures[y].asBuiltMm, 1150);
  assert.equal(reconciled.measures[z].asBuiltMm, 0);
  assert.equal(
    buildProElevationModel(reconciled, reconciled.proSequence[0]).items[0].drawable,
    false
  );

  const newReference = measured(moved, { [x]: 500 });
  const reversed = reconcileSessionRevision(base, oldReference, newReference);
  assert.equal(reversed.measures[x].asBuiltMm, 500);
  assert.equal(
    Object.values(reversed.measureConflicts).some((row) => row.measureId === x),
    false
  );
  assert.equal(buildProElevationModel(reversed, reversed.proSequence[0]).items[0].x0, 4500);

  const conflicted = reconcileSessionRevision(base, oldReference, measured(base, { [x]: 1300 }));
  assert.ok(Object.values(conflicted.measureConflicts).some((row) => row.measureId === x));
  const reconfigured = configureProPosition(conflicted, 'proo_outlet_1', null, 'x', {
    reference: 'end',
    anchor: 'center',
  }).session;
  assert.equal(
    Object.values(reconfigured.measureConflicts).some((row) => row.measureId === x),
    false
  );
});
it('porta, janela, pia e bancada existentes aceitam posição por referências sem perder dimensões', () => {
  for (const type of ['door', 'window', 'niche', 'curtain', 'sink', 'counter']) {
    let s = addProOpening(fixture(), type, 'prow_1').session;
    const item = s.proSequence[1];
    const keys = item.dimMeasureIds;
    const values = {
      width: 1000,
      opening_width: 1000,
      outer: 1000,
      length: 1000,
      height: 2100,
      opening_height: 1200,
      body_height: 250,
      slab_thickness: 30,
      drop_height: 1200,
      depth: 600,
    };
    s = measured(
      s,
      Object.fromEntries(
        Object.entries(values)
          .filter(([key]) => keys[key])
          .map(([key, val]) => [keys[key], val])
      )
    );
    const before = openingBoxSize(item, s.measures);
    s = place(s, item.id, [800, 400, 100]);
    assert.deepEqual(openingBoxSize(item, s.measures), before);
    const model = buildProElevationModel(s, s.proSequence[0]).items[0];
    assert.equal(model.x0, 800, type);
    assert.equal(model.y0, 400, type);
  }
});
it('planta usa o eixo da parede anfitriã e a profundidade, inclusive após uma virada', () => {
  let s = fixture();
  s = addProWall(s).session;
  s = measured(s, { pro_wall_2_length: 4000 });
  s = addProOpening(s, 'electrical_panel', 'prow_2').session;
  s = place(s, 'proo_electrical_panel_1', [300, 900, 200]);
  const item = s.proSequence[2];
  s = measured(s, {
    [item.dimMeasureIds.width]: 400,
    [item.dimMeasureIds.height]: 600,
    [item.dimMeasureIds.depth]: 100,
  });
  const op = walkProSequence(s).openings[0];
  assert.ok(Math.abs(op.point.x - 4800) < 0.01);
  assert.ok(Math.abs(op.point.y - 3700) < 0.01);
  assert.deepEqual(op.point3d, { x: 300, z: 200, y: 900 });
  assert.equal(op.depthMm, 100);
});
it('rebaixo e rodapé têm posição X/Y/Z, referências persistidas e limpeza ao remover', () => {
  for (const detail of ['ceilingDrop', 'baseboard']) {
    let s = toggleProWallDetail(fixture(), 'prow_1', detail, true);
    const ids = wallDetailMeasureIds(s.proSequence[0], detail);
    const geometry = [0, 2000, 200, 600];
    s = measured(
      s,
      Object.fromEntries(ids.slice(0, geometry.length).map((id, i) => [id, geometry[i]]))
    );
    s = place(s, 'prow_1', [300, detail === 'ceilingDrop' ? 0 : 100, 50], detail);
    s = hydrateSession(JSON.parse(JSON.stringify(s)));
    const position = s.proSequence[0][detail].position3d;
    assert.ok(position);
    if (detail === 'ceilingDrop') {
      assert.equal(position.y.reference, 'ceiling');
      const drop = buildProElevationModel(s, s.proSequence[0]).drop;
      assert.equal(drop.start, 300);
      assert.equal(drop.end, 2300);
      assert.equal(drop.bottom, resolveWallHeightMm(s, s.proSequence[0]) - 200);
    }
    assert.match(generateProFloorPlanSvg(walkProSequence(s)), /pfp-element-footprint/);
    const allIds = wallDetailMeasureIds(s.proSequence[0], detail);
    s = toggleProWallDetail(s, 'prow_1', detail, false);
    for (const id of allIds) assert.equal(s.measures[id], undefined);
  }
});
it('elemento ponto entra na fila só com X e Y (Z e tamanho ficam como bônus sob demanda)', () => {
  for (const type of ['outlet', 'switch', 'gas_valve']) {
    const store = createAppStore({ session: fixture() });
    const c = createProSequenceController(store, {
      persist: () => ({ ok: true }),
      openGuideAtStepId: () => ({ ok: true }),
    });
    const added = c.onHostWallChosen(type, 'prow_1');
    assert.equal(added.ok, true, type);
    assert.deepEqual(
      store.getState().proActiveCreationQueue,
      ['x', 'y'].map((axis) => `pro_${type}_1_position_${axis}`),
      type
    );
    const steps = stepsFromProSequence(store.getState().session);
    assert.equal(steps.find((s) => s.id === `pro_${type}_1_position_x`)?.required, true);
    assert.equal(steps.find((s) => s.id === `pro_${type}_1_position_y`)?.required, true);
    assert.equal(steps.find((s) => s.id === `pro_${type}_1_position_z`)?.required, false);
    assert.equal(steps.find((s) => s.id === `pro_${type}_1_width`)?.required, false);
    assert.deepEqual(added.item.dimMeasureIds, {
      width: `pro_${type}_1_width`,
      height: `pro_${type}_1_height`,
      depth: `pro_${type}_1_depth`,
    });
    for (const id of store.getState().proActiveCreationQueue) c.onProStepConfirmed(id);
    assert.equal(store.getState().proActiveCreationQueue, null);
    assert.deepEqual(store.getState().proPendingAction, { kind: 'turn', wallItemId: 'prow_1' });
  }
});
it('controller retorna à mesma parede ao confirmar coordenadas e preserva fila ao trocar referência', () => {
  const s = addProOpening(fixture(), 'outlet', 'prow_1').session;
  const store = createAppStore({ session: s });
  const opened = [];
  const c = createProSequenceController(store, {
    persist: () => ({ ok: true }),
    openGuideAtStepId: (id) => {
      opened.push(id);
      return { ok: true };
    },
  });
  c.onStartPosition('proo_outlet_1');
  const queue = [...store.getState().proActiveCreationQueue];
  c.onPositionReferenceChange(queue[0], 'end', 'center');
  assert.deepEqual(store.getState().proActiveCreationQueue, queue);
  for (const id of queue) c.onProStepConfirmed(id);
  assert.deepEqual(store.getState().proPendingAction, { kind: 'turn', wallItemId: 'prow_1' });
});
it('referências incompletas ou corrompidas são tratadas como pendentes', () => {
  const p = createWallPosition('pro_outlet_1', true);
  assert.equal(
    normalizeWallPosition({ ...p, x: { ...p.x, reference: 'outra_parede_inexistente' } }),
    null
  );
  assert.equal(normalizeWallPosition({ ...p, x: { ...p.x, measureId: p.y.measureId } }), null);
  p.x.reference = 'end';
  p.y.reference = 'ceiling';
  const measures = Object.fromEntries(wallPositionIds(p).map((id) => [id, { asBuiltMm: 100 }]));
  const r = resolveWallPosition(
    p,
    { width: null, height: null, depth: null },
    { length: null, height: null },
    measures
  );
  assert.equal(r.target.x, null);
  assert.equal(r.target.y, null);
  assert.ok(r.missing.length >= 2);
});

it('janela posicionada mantém a conferência medida até o teto', () => {
  let s = addProOpening(fixture(), 'window', 'prow_1').session;
  s = place(s, 'proo_window_1', [800, 900, 0]);
  s = measured(s, {
    pro_window_1_width: 1000,
    pro_window_1_opening_height: 1200,
    pro_window_1_top_gap: 500,
  });
  s.proSequence[1].dimMeasureIds.top_gap = 'pro_window_1_top_gap';
  const model = buildProElevationModel(s, s.proSequence[0]).items[0];
  assert.equal(model.topGap, 700);
  assert.ok(model.issues.some((text) => text.includes('distância superior medida')));
});
it('porta elevada não recorta o rodapé no piso', () => {
  let s = toggleProWallDetail(fixture(), 'prow_1', 'baseboard', true);
  const board = s.proSequence[0].baseboard;
  s = measured(s, {
    [board.startMeasureId]: 0,
    [board.endMeasureId]: 5000,
    [board.heightMeasureId]: 100,
    [board.thicknessMeasureId]: 15,
  });
  s = addProOpening(s, 'door', 'prow_1').session;
  s = place(s, 'proo_door_1', [1000, 200, 0]);
  s = measured(s, { pro_door_1_width: 800, pro_door_1_height: 2000 });
  const draw = () => generateProWallElevationSvg(s, s.proSequence[0], walkProSequence(s));
  assert.equal((draw().match(/class="pev-baseboard"/g) || []).length, 1);
  s = measured(s, { pro_door_1_position_y: 0 });
  assert.equal((draw().match(/class="pev-baseboard"/g) || []).length, 2);
});
