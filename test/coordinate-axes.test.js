import { it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  hydrateSession,
  recordTripleMeasure,
  setGuideViewMode,
} from '../js/domain/session.js';
import {
  addProWall,
  addProOpening,
  configureProPosition,
  toggleProWallDetail,
  stepsFromProSequence,
  walkProSequence,
} from '../js/domain/proSequence.js';
import { AXIS_CONVENTION } from '../js/domain/coordinateAxes.js';
import { migrateWallPositionAxes } from '../js/domain/wallPosition.js';
import { createProjectSettings } from '../js/domain/settings.js';
import { getMeasureRole, MEASURE_ROLES, formatObjectBox } from '../js/domain/dimensions.js';
import { exportCadBimJson, exportCadBimText, exportDxfR12 } from '../js/domain/export.js';
import { mergeSessionBodies } from '../js/domain/sessionMerge.js';
import { buildProElevationModel } from '../js/domain/proElevationModel.js';

const measure = (s, id, mm) => recordTripleMeasure(s, id, mm, mm, mm).session;
function positionedSession() {
  let s = setGuideViewMode(createSession({ profileId: 'essential' }), 'pro');
  s = addProWall(s).session;
  s = measure(s, 'pro_wall_1_length', 4000);
  s = measure(s, 'pro_ceiling_height_default', 2800);
  for (const detail of ['ceilingDrop', 'baseboard']) {
    s = toggleProWallDetail(s, 'prow_1', detail, true);
    s = configureProPosition(s, 'prow_1', detail).session;
    const subject = s.proSequence[0][detail];
    for (const [axis, mm] of Object.entries({ x: 300, y: 100, z: 50 }))
      s = measure(s, subject.position3d[axis].measureId, mm);
  }
  s = addProOpening(s, 'outlet', 'prow_1').session;
  for (const [axis, mm] of Object.entries({ x: 600, y: 1100, z: 30 }))
    s = measure(s, 'pro_outlet_1_position_' + axis, mm);
  s.currentStepId = 'pro_outlet_1_position_y';
  s.measures[s.currentStepId].notes = 'Centro medido';
  return s;
}
function legacySession(s) {
  const raw = JSON.parse(JSON.stringify(s));
  const rename = new Map();
  for (const item of raw.proSequence) {
    for (const subject of item.kind === 'opening' ? [item] : [item.ceilingDrop, item.baseboard]) {
      const p = subject?.position3d;
      if (!p) continue;
      const y = { ...p.z, measureId: p.z.measureId.replace(/_z$/, '_y') };
      const z = { ...p.y, measureId: p.y.measureId.replace(/_y$/, '_z') };
      rename.set(p.y.measureId, z.measureId);
      rename.set(p.z.measureId, y.measureId);
      subject.position3d = { ...p, axisConvention: undefined, x: p.x, y, z };
    }
  }
  raw.measures = Object.fromEntries(
    Object.entries(raw.measures).map(([id, entry]) => {
      const key = rename.get(id) || id;
      return [key, { ...entry, id: key }];
    })
  );
  raw.currentStepId = rename.get(raw.currentStepId) || raw.currentStepId;
  delete raw.settings.axisConvention;
  raw.settings.axisYLabel = 'Profundidade';
  raw.settings.axisZLabel = 'Altura';
  return raw;
}
it('catálogo, metadados profissionais e caixas dimensionais usam altura Y e profundidade Z', () => {
  for (const [id, role] of Object.entries(MEASURE_ROLES)) {
    if (role.fromNPA || role.role === 'height' || role.role === 'ceiling')
      assert.equal(role.axis, 'Y', id);
    if (role.role === 'depth') assert.equal(role.axis, 'Z', id);
  }
  for (const id of [
    'pro_outlet_1_height',
    'pro_wall_1_height',
    'pro_ceiling_height_default',
    'pro_wall_1_ceiling_drop_depth',
    'pro_sink_1_body_height',
    'pro_counter_1_slab_thickness',
  ])
    assert.equal(getMeasureRole(id).axis, 'Y', id);
  for (const id of [
    'pro_outlet_1_depth',
    'pro_wall_1_ceiling_drop_projection',
    'pro_sink_1_body_depth',
  ])
    assert.equal(getMeasureRole(id).axis, 'Z', id);
  const settings = createProjectSettings({
    axisYLabel: 'Profundidade',
    axisZLabel: 'Altura',
    objectDimOrder: 'CLA',
  });
  assert.equal(settings.axisYLabel, 'Altura');
  assert.match(settings.axisZLabel, /Profundidade/);
  const box = formatObjectBox({ widthMm: 400, depthMm: 500, heightMm: 600 }, settings, {
    order: 'LPA',
  });
  assert.match(
    box.labeled.join(';'),
    /Largura \(eixo X\).*Profundidade \(eixo Z\).*Altura \(eixo Y\)/
  );
});
it('migra abertura, rebaixo e rodapé sem trocar medidas, geometria, notas ou campo aberto', () => {
  const current = positionedSession();
  const legacy = legacySession(current);
  const copy = JSON.stringify(legacy);
  const migrated = hydrateSession(legacy);
  assert.equal(JSON.stringify(legacy), copy, 'não altera objeto de origem');
  for (const [id, entry] of Object.entries(current.measures))
    assert.deepEqual(migrated.measures[id], entry, id);
  assert.equal(migrated.currentStepId, current.currentStepId);
  assert.equal(migrated.settings.axisConvention, AXIS_CONVENTION);
  assert.deepEqual(walkProSequence(migrated).openings, walkProSequence(current).openings);
  assert.deepEqual(
    buildProElevationModel(migrated, migrated.proSequence[0]),
    buildProElevationModel(current, current.proSequence[0])
  );
  assert.deepEqual(migrateWallPositionAxes(migrated), migrated, 'idempotente');
  assert.deepEqual(hydrateSession(migrated).measures, migrated.measures);
});
it('merge de projeto antigo com atual normaliza os eixos antes de comparar as leituras', () => {
  const current = positionedSession();
  const legacy = legacySession(current);
  const changed = measure(current, 'pro_outlet_1_position_y', 1250);
  changed.measures.pro_outlet_1_position_y.updatedAt = '2099-01-01T00:00:00.000Z';
  for (const [base, other, preferOnTie] of [
    [legacy, changed, 'other'],
    [changed, legacy, 'base'],
  ]) {
    const merged = mergeSessionBodies(base, other, { preferOnTie }).session;
    assert.equal(merged.measures.pro_outlet_1_position_y.asBuiltMm, 1250);
    assert.equal(merged.measures.pro_outlet_1_position_z.asBuiltMm, 30);
    assert.equal(merged.proSequence[1].position3d.y.reference, 'floor');
  }
});
it('exportações apresentam a convenção nova e o eixo correto de cada medida', () => {
  const s = hydrateSession(legacySession(positionedSession()));
  const steps = stepsFromProSequence(s);
  const cad = exportCadBimJson(s, steps);
  assert.equal(cad.settings.axisConvention, AXIS_CONVENTION);
  assert.equal(cad.measures.pro_outlet_1_position_y.axis, 'Y');
  assert.equal(cad.measures.pro_outlet_1_position_y.as_built_mm, 1100);
  assert.equal(cad.measures.pro_outlet_1_position_z.axis, 'Z');
  assert.equal(cad.measures.pro_outlet_1_position_z.as_built_mm, 30);
  for (const text of [exportCadBimText(s, steps), exportDxfR12(s, steps)])
    assert.match(text, /Y=Altura; Z=Profundidade\/afastamento/);
});

it('restauração tolera sequência incompleta e referências legadas inválidas', () => {
  for (const proSequence of [
    null,
    'invalid',
    [null, {}],
    [
      {
        kind: 'opening',
        position3d: {
          y: { reference: 'front', measureId: 3 },
          z: { reference: 'floor', measureId: 'broken' },
        },
      },
    ],
  ])
    assert.doesNotThrow(() => hydrateSession({ proSequence }));
});
