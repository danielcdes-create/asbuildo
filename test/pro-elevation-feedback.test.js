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
} from '../js/domain/proSequence.js';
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
