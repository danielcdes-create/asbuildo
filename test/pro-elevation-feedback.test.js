import { drawingColor } from '../js/domain/drawingPalette.js';
import { it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  recordTripleMeasure,
  setGuideViewMode,
  hydrateSession,
} from '../js/domain/session.js';
import {
  addProWall,
  addProOpening,
  toggleProWallDetail,
  walkProSequence,
  stepsFromProSequence,
  enableWindowTopGap,
  removeProOpening,
  wallDetailMeasureIds,
  measureIdsOfItem,
  proFieldPositionForStep,
} from '../js/domain/proSequence.js';
import { getMeasureRole } from '../js/domain/dimensions.js';
import { buildProElevationModel } from '../js/domain/proElevationModel.js';
import { generateProWallElevationSvg } from '../js/domain/proElevationView.js';
import { auditAndRepairSession } from '../js/domain/audit.js';
import { buildIllustratedReportHtml, exportMeasuresCsv } from '../js/domain/export.js';

function measured(session, values) {
  for (const [id, mm] of Object.entries(values))
    session = recordTripleMeasure(session, id, mm, mm, mm).session;
  return session;
}
function fixture() {
  let s = addProWall(setGuideViewMode(createSession({ profileId: 'essential' }), 'pro')).session;
  s = measured(s, { pro_wall_1_length: 5000, pro_ceiling_height_default: 2800 });
  return s;
}
function addWindow(s) {
  const r = addProOpening(s, 'window', s.proSequence[0].id);
  return measured(r.session, {
    [r.item.offsetMeasureId]: 1000,
    [r.item.endOffsetMeasureId]: 2800,
    [r.item.dimMeasureIds.width]: 1200,
    [r.item.dimMeasureIds.sill_height]: 1000,
    [r.item.dimMeasureIds.opening_height]: 1200,
  });
}
it('janela calcula topo até teto, e usa gesso apenas no trecho que intercepta a janela', () => {
  let s = addWindow(fixture());
  assert.equal(buildProElevationModel(s, s.proSequence[0]).items[0].topGap, 600);
  s = toggleProWallDetail(s, s.proSequence[0].id, 'ceilingDrop', true);
  assert.equal(buildProElevationModel(s, s.proSequence[0]).items[0].topGap, null);
  s = measured(s, {
    pro_wall_1_ceiling_drop_start: 500,
    pro_wall_1_ceiling_drop_end: 2500,
    pro_wall_1_ceiling_drop_depth: 200,
  });
  assert.equal(buildProElevationModel(s, s.proSequence[0]).items[0].topGap, 400);
  s = measured(s, { pro_wall_1_ceiling_drop_start: 2500, pro_wall_1_ceiling_drop_end: 4500 });
  assert.equal(buildProElevationModel(s, s.proSequence[0]).items[0].topGap, 600);
});
it('conferência superior é independente, sobrevive ao reload e gera aviso por divergência', () => {
  let s = addWindow(fixture());
  const r = enableWindowTopGap(s, s.proSequence[1].id);
  s = measured(r.session, { [r.measureId]: 500 });
  s = hydrateSession(JSON.parse(JSON.stringify(s)));
  assert.ok(stepsFromProSequence(s).some((step) => step.id === r.measureId));
  const model = buildProElevationModel(s, s.proSequence[0]);
  assert.equal(model.items[0].topGap, 600);
  assert.equal(s.measures[r.measureId].asBuiltMm, 500);
  assert.ok(model.items[0].issues.some((issue) => issue.includes('15 mm')));
  assert.ok(auditAndRepairSession(s).findings.some((f) => f.code === 'pro_elevation_conflict'));
  assert.match(exportMeasuresCsv(s, stepsFromProSequence(s)), /pro_window_1_top_gap/);
});
it('elemento incompleto é identificado e elemento fora da parede não é recortado', () => {
  let s = addProOpening(fixture(), 'window', 'prow_1').session;
  let svg = generateProWallElevationSvg(s, s.proSequence[0], walkProSequence(s));
  assert.match(svg, /falta medir/);
  assert.doesNotMatch(svg, /class="pev-opening"/);
  s = addWindow(fixture());
  s = measured(s, { pro_window_1_offset: 4500 });
  svg = generateProWallElevationSvg(s, s.proSequence[0], walkProSequence(s));
  assert.match(svg, /stroke-dasharray:5 3/);
  assert.match(svg, /ultrapassa a parede/);
  assert.equal(buildProElevationModel(s, s.proSequence[0]).items[0].x1, 5700);
});
it('pia e bancada vinculadas geram contorno real, cotas, persistência e relatório', () => {
  let s = fixture();
  const sink = addProOpening(s, 'sink', 'prow_1');
  s = measured(sink.session, {
    [sink.item.offsetMeasureId]: 1200,
    [sink.item.endOffsetMeasureId]: 3200,
    [sink.item.dimMeasureIds.outer]: 600,
    [sink.item.dimMeasureIds.height]: 900,
    [sink.item.dimMeasureIds.body_height]: 200,
  });
  const counter = addProOpening(s, 'counter', 'prow_1');
  s = measured(counter.session, {
    [counter.item.offsetMeasureId]: 500,
    [counter.item.endOffsetMeasureId]: 2000,
    [counter.item.dimMeasureIds.length]: 2500,
    [counter.item.dimMeasureIds.height]: 900,
    [counter.item.dimMeasureIds.depth]: 600,
    [counter.item.dimMeasureIds.slab_thickness]: 30,
  });
  s = hydrateSession(JSON.parse(JSON.stringify(s)));
  const model = buildProElevationModel(s, s.proSequence[0]);
  assert.equal(model.items[0].y0, 700);
  assert.equal(model.items[1].y0, 870);
  assert.ok(model.items.every((item) => item.drawable && !item.issues.length));
  const svg = generateProWallElevationSvg(s, s.proSequence[0], walkProSequence(s));
  assert.ok(svg.includes('Pia/tanque 1'));
  assert.match(svg, /Bancada 1/);
  assert.match(
    buildIllustratedReportHtml(s, stepsFromProSequence(s)),
    /data-elevation-element="proo_sink_1"/
  );
  assert.equal(
    removeProOpening(s, sink.item.id).session.measures[sink.item.dimMeasureIds.body_height],
    undefined
  );
});
it('rebaixo inválido é avisado e não ajustado silenciosamente', () => {
  let s = toggleProWallDetail(fixture(), 'prow_1', 'ceilingDrop', true);
  s = measured(s, {
    pro_wall_1_ceiling_drop_start: 4000,
    pro_wall_1_ceiling_drop_end: 6000,
    pro_wall_1_ceiling_drop_depth: 200,
  });
  const model = buildProElevationModel(s, s.proSequence[0]);
  assert.equal(model.drop, null);
  assert.ok(model.notices.some((n) => n.includes('incompatíveis')));
});

it('rebaixo distingue queda e profundidade, mantém as etapas no reload e apaga todas ao remover', () => {
  let s = toggleProWallDetail(fixture(), 'prow_1', 'ceilingDrop', true);
  const ids = wallDetailMeasureIds(s.proSequence[0], 'ceilingDrop');
  assert.equal(ids.length, 8);
  const geometry = ids.slice(0, 4);
  assert.equal(getMeasureRole(geometry[2]).fromNPA, false);
  assert.match(getMeasureRole(geometry[2]).label, /queda/);
  assert.equal(getMeasureRole(geometry[3]).axis, 'Z');
  assert.match(getMeasureRole(geometry[3]).label, /parede → borda/);
  assert.equal(getMeasureRole(ids[4]).fromNPA, true);
  assert.match(getMeasureRole(ids[4]).label, /canto 1 da face inferior/);
  s = measured(s, Object.fromEntries(geometry.map((id, i) => [id, [0, 5000, 200, 600][i]])));
  s = hydrateSession(JSON.parse(JSON.stringify(s)));
  const wall = s.proSequence[0];
  const model = buildProElevationModel(s, wall);
  assert.deepEqual(model.drop, {
    start: 0,
    end: 5000,
    depth: 200,
    projection: 600,
    bottom: 2600,
    top: 2800,
    y: null,
    positioned: false,
  });
  assert.equal(model.height - model.drop.depth, 2600);
  assert.deepEqual(wallDetailMeasureIds(wall, 'ceilingDrop'), ids);
  assert.ok(measureIdsOfItem(wall).includes(ids[3]));
  assert.equal(proFieldPositionForStep(s, ids[3]).total, ids.length);
  assert.equal(proFieldPositionForStep(s, ids[3]).index, 4);
  const steps = stepsFromProSequence(s);
  assert.match(steps.find((step) => step.id === ids[2]).how, /VERTICAL.*teto alto/);
  assert.match(steps.find((step) => step.id === ids[3]).how, /HORIZONTAL.*parede/);
  for (const theme of ['dark', 'sun']) {
    const svg = generateProWallElevationSvg(s, wall, walkProSequence(s), { theme });
    assert.match(svg, /class="pev-drop"/);
    assert.match(svg, /piso à face inferior 2.600 mm/);
    assert.match(svg, new RegExp('fill: ' + drawingColor('ceiling', theme)));
    assert.match(
      svg.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '),
      /profundidade horizontal 600 mm/
    );
  }
  s = toggleProWallDetail(s, wall.id, 'ceilingDrop', false);
  for (const id of ids) assert.equal(s.measures[id], undefined);
  assert.equal(s.proSequence[0].ceilingDrop, null);
});

it('rebaixo legado mantém a queda vertical e passa a pedir profundidade sem inventar medida', () => {
  let s = toggleProWallDetail(fixture(), 'prow_1', 'ceilingDrop', true);
  delete s.proSequence[0].ceilingDrop.projectionMeasureId;
  s = measured(s, {
    pro_wall_1_ceiling_drop_start: 0,
    pro_wall_1_ceiling_drop_end: 5000,
    pro_wall_1_ceiling_drop_depth: 200,
  });
  s = hydrateSession(JSON.parse(JSON.stringify(s)));
  const wall = s.proSequence[0];
  assert.equal(wall.ceilingDrop.projectionMeasureId, 'pro_wall_1_ceiling_drop_projection');
  assert.equal(s.measures[wall.ceilingDrop.projectionMeasureId], undefined);
  const model = buildProElevationModel(s, wall);
  assert.equal(model.drop.depth, 200);
  assert.equal(model.drop.projection, null);
  assert.ok(model.notices.some((text) => /falta medir profundidade horizontal/.test(text)));
  assert.match(generateProWallElevationSvg(s, wall, walkProSequence(s)), /class="pev-drop"/);
});
