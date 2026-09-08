/**
 * Setor espacial, trecho, multi-âncora e pano de forro.
 * Opt-in; Essencial intacto; não parte nomes com "+".
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, recordTripleMeasure } from '../js/domain/session.js';
import {
  addProWall,
  addProOpening,
  toggleProWallDetail,
  PRO_GLOBAL_CEILING_HEIGHT_ID,
} from '../js/domain/proSequence.js';
import {
  addCeilingPanel,
  addProWallSegment,
  addSpatialSector,
  assignWallSector,
  sectorsFromRoomName,
  toggleCeilingPanelDetail,
  toggleProWallSegmentDetail,
  removeProWallSegment,
  removeCeilingPanel,
  removeSpatialSector,
  resolveHostHeight,
  resolveMultiFaceFreeHeight,
  resolveCeilingPanelFreeHeight,
  normalizeSpatialSectors,
  normalizeCeilingPanels,
} from '../js/domain/spatialLayout.js';
import {
  bindInterventionToHost,
  computeZoneFit,
  createPlanningZone,
} from '../js/domain/planningZones.js';
import { getMeasureSteps } from '../js/domain/guide.js';
import { createSurveyScope } from '../js/domain/profiles.js';

function withWalls(session, count) {
  let s = session;
  const wallIds = [];
  for (let i = 0; i < count; i++) {
    const r = addProWall(s);
    s = r.session;
    wallIds.push(r.item.id);
  }
  return { session: s, wallIds };
}

describe('setor / trecho / forro — Essencial intacto', () => {
  it('sessão nova não tem setor, trecho nem pano; essencial continua 22', () => {
    const s = createSession();
    assert.deepEqual(s.spatialSectors, []);
    assert.deepEqual(s.ceilingPanels, []);
    assert.equal(getMeasureSteps(createSurveyScope('essential')).length, 22);
    assert.deepEqual(sectorsFromRoomName('Cozinha + Área de Serviço'), []);
  });
});

describe('setor espacial', () => {
  it('dois setores no mesmo espaço; parede herda default do setor, não o do espaço', () => {
    let s = createSession({ profileId: 'generic' });
    s = { ...s, roomName: 'Cozinha + Área de Serviço', guideViewMode: 'pro' };
    const a = addSpatialSector(s, 'Cozinha');
    s = a.session;
    const b = addSpatialSector(s, 'Área de Serviço');
    s = b.session;
    const { session: withW, wallIds } = withWalls(s, 2);
    s = withW;
    s = assignWallSector(s, wallIds[0], a.sector.id);
    s = assignWallSector(s, wallIds[1], b.sector.id);
    s = recordTripleMeasure(s, PRO_GLOBAL_CEILING_HEIGHT_ID, 2620, 2620, 2620).session;
    s = recordTripleMeasure(s, a.sector.defaultHeightMeasureId, 2700, 2700, 2700).session;
    s = recordTripleMeasure(s, b.sector.defaultHeightMeasureId, 2480, 2480, 2480).session;

    const w1 = s.proSequence.find((it) => it.id === wallIds[0]);
    const w2 = s.proSequence.find((it) => it.id === wallIds[1]);
    const h1 = resolveHostHeight(s, w1);
    const h2 = resolveHostHeight(s, w2);
    assert.equal(h1.valueMm, 2700);
    assert.equal(h1.origin, 'inherited');
    assert.equal(h2.valueMm, 2480);
    assert.equal(normalizeSpatialSectors(s.spatialSectors).length, 2);
    assert.equal(s.roomName, 'Cozinha + Área de Serviço');
    assert.equal(s.proSequence.filter((it) => it.kind === 'wall').length, 2);
  });
});

describe('trecho de parede', () => {
  it('trecho com altura própria não herda o padrão da face/espaço', () => {
    let s = createSession({ profileId: 'generic' });
    s = { ...s, guideViewMode: 'pro' };
    const { session: withW, wallIds } = withWalls(s, 1);
    s = withW;
    s = recordTripleMeasure(s, PRO_GLOBAL_CEILING_HEIGHT_ID, 2620, 2620, 2620).session;
    const added = addProWallSegment(s, wallIds[0]);
    s = added.session;
    assert.ok(added.segment);
    s = toggleProWallSegmentDetail(s, wallIds[0], added.segment.id, 'height', true);
    const wall = s.proSequence.find((it) => it.id === wallIds[0]);
    const seg = wall.segments[0];
    s = recordTripleMeasure(s, seg.heightMeasureId, 2400, 2400, 2400).session;
    const host = resolveHostHeight(s, wall, seg);
    assert.equal(host.origin, 'local');
    assert.equal(host.valueMm, 2400);
    const face = resolveHostHeight(s, wall, null);
    assert.equal(face.valueMm, 2620);
    assert.equal(face.origin, 'inherited');
  });

  it('remover trecho apaga o extra e as medidas', () => {
    let s = createSession({ profileId: 'generic' });
    s = { ...s, guideViewMode: 'pro' };
    const { session: withW, wallIds } = withWalls(s, 1);
    const added = addProWallSegment(withW, wallIds[0]);
    s = toggleProWallSegmentDetail(added.session, wallIds[0], added.segment.id, 'height', true);
    const hid = s.proSequence[0].segments[0].heightMeasureId;
    s = recordTripleMeasure(s, hid, 2400, 2400, 2400).session;
    s = removeProWallSegment(s, wallIds[0], added.segment.id);
    assert.equal(s.proSequence[0].segments.length, 0);
    assert.equal(s.measures[hid], undefined);
  });
});

describe('multi-âncora', () => {
  it('armário em P1+P4 usa o mínimo das alturas livres', () => {
    let s = createSession({ profileId: 'generic' });
    s = { ...s, guideViewMode: 'pro', roomName: 'Cozinha + Área de Serviço' };
    const { session: withW, wallIds } = withWalls(s, 4);
    s = withW;
    const p1 = wallIds[0];
    const p4 = wallIds[3];
    s = recordTripleMeasure(s, PRO_GLOBAL_CEILING_HEIGHT_ID, 2620, 2620, 2620).session;
    s = recordTripleMeasure(s, 'pro_wall_1_length', 3000, 3000, 3000).session;
    s = recordTripleMeasure(s, 'pro_wall_4_length', 2800, 2800, 2800).session;
    s = toggleProWallDetail(s, p1, 'height', true);
    s = toggleProWallDetail(s, p4, 'height', true);
    s = toggleProWallDetail(s, p4, 'ceilingDrop', true);
    s = recordTripleMeasure(s, 'pro_wall_1_height', 2700, 2700, 2700).session;
    s = recordTripleMeasure(s, 'pro_wall_4_height', 2480, 2480, 2480).session;
    s = recordTripleMeasure(s, 'pro_wall_4_ceiling_drop_depth', 120, 120, 120).session;

    const multi = resolveMultiFaceFreeHeight(
      s,
      s.proSequence.filter((it) => it.id === p1 || it.id === p4)
    );
    assert.equal(multi.valueMm, 2360);

    const cabinet = bindInterventionToHost(createPlanningZone({ kind: 'cabinet', label: 'L' }), {
      hostFaceIds: [p1, p4],
    });
    assert.deepEqual(cabinet.hostFaceIds.sort(), [p1, p4].sort());
    const fit = computeZoneFit(s, cabinet);
    assert.equal(fit.controllingHeightMm, 2360);
    assert.ok(fit.controllingWidthMm === 2800 || fit.controllingWidthMm === 3000);
  });

  it('persiana em dois vãos soma as larguras e não lê window_1_*', () => {
    let s = createSession({ profileId: 'living' });
    s = { ...s, guideViewMode: 'pro' };
    const { session: withW, wallIds } = withWalls(s, 2);
    s = withW;
    const a = addProOpening(s, 'window', wallIds[0]);
    s = a.session;
    const b = addProOpening(s, 'window', wallIds[1]);
    s = b.session;
    s = recordTripleMeasure(s, a.item.dimMeasureIds.width, 1000, 1000, 1000).session;
    s = recordTripleMeasure(s, b.item.dimMeasureIds.width, 800, 800, 800).session;
    s = recordTripleMeasure(s, a.item.dimMeasureIds.opening_height, 1200, 1200, 1200).session;
    s = recordTripleMeasure(s, b.item.dimMeasureIds.opening_height, 1200, 1200, 1200).session;
    const curtain = bindInterventionToHost(
      createPlanningZone({ kind: 'curtain', label: 'Trilho dois vãos' }),
      { hostOpeningIds: [a.item.id, b.item.id] }
    );
    const fit = computeZoneFit(s, curtain);
    assert.equal(fit.controllingWidthMm, 1800);
    assert.ok(!Object.keys(s.measures).some((id) => /^window_\d+_/.test(id)));
  });
});

describe('planta de forro', () => {
  it('pano com queda própria e duas faces; sessão continua uma', () => {
    let s = createSession({ profileId: 'generic' });
    s = { ...s, guideViewMode: 'pro', roomName: 'Cozinha + Área de Serviço' };
    const { session: withW, wallIds } = withWalls(s, 2);
    s = withW;
    s = recordTripleMeasure(s, PRO_GLOBAL_CEILING_HEIGHT_ID, 2620, 2620, 2620).session;
    const added = addCeilingPanel(s, {
      label: 'Rebaixo sobre a bancada',
      hostFaceIds: [wallIds[0], wallIds[1]],
    });
    s = added.session;
    s = toggleCeilingPanelDetail(s, added.panel.id, 'drop', true);
    const panel = normalizeCeilingPanels(s.ceilingPanels)[0];
    s = recordTripleMeasure(s, panel.planLengthMeasureId, 2200, 2200, 2200).session;
    s = recordTripleMeasure(s, panel.planWidthMeasureId, 900, 900, 900).session;
    s = recordTripleMeasure(s, panel.dropMeasureId, 80, 80, 80).session;

    const walls = s.proSequence.filter((it) => it.kind === 'wall');
    const free = resolveCeilingPanelFreeHeight(s, panel, walls);
    assert.equal(free.dropMm, 80);
    assert.equal(free.valueMm, 2540);

    const gypsum = bindInterventionToHost(
      createPlanningZone({ kind: 'ceiling', label: 'Pano bancada' }),
      { hostPanelId: panel.id, hostFaceIds: [wallIds[0], wallIds[1]] }
    );
    const fit = computeZoneFit(s, gypsum);
    assert.equal(fit.recommended.dropMm, 80);
    assert.equal(s.ceilingPanels.length, 1);
    assert.equal(s.proSequence.filter((it) => it.kind === 'wall').length, 2);
  });

  it('remover pano e setor apaga o extra e solta as paredes', () => {
    let s = createSession({ profileId: 'generic' });
    s = { ...s, guideViewMode: 'pro' };
    const { session: withW, wallIds } = withWalls(s, 1);
    s = withW;
    const sec = addSpatialSector(s, 'Cozinha');
    s = assignWallSector(sec.session, wallIds[0], sec.sector.id);
    const pan = addCeilingPanel(s, { label: 'Pano', hostFaceIds: [wallIds[0]] });
    s = pan.session;
    s = toggleCeilingPanelDetail(s, pan.panel.id, 'drop', true);
    const dropId = s.ceilingPanels[0].dropMeasureId;
    s = recordTripleMeasure(s, dropId, 80, 80, 80).session;
    s = removeCeilingPanel(s, pan.panel.id);
    assert.equal(s.ceilingPanels.length, 0);
    assert.equal(s.measures[dropId], undefined);
    s = removeSpatialSector(s, sec.sector.id);
    assert.equal(s.spatialSectors.length, 0);
    assert.equal(s.proSequence[0].sectorId, null);
  });
});
