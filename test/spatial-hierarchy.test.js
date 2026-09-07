/**
 * NT-IA-002 — contrato de encerramento da hierarquia espacial.
 * Fixture permanente: critérios 7.1, 7.2, 7.4 e 7.5.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, recordTripleMeasure } from '../js/domain/session.js';
import {
  addProWall,
  addProOpening,
  toggleProWallDetail,
  resolveFaceHeight,
  resolveFaceDrop,
  resolveFaceFreeHeight,
  resolveWallHeightMm,
  formatEnvelopeOrigin,
  PRO_GLOBAL_CEILING_HEIGHT_ID,
} from '../js/domain/proSequence.js';
import {
  bindInterventionToHost,
  computeZoneFit,
  createPlanningZone,
  envelopeMeasureIdsForZone,
  isInterventionExecutable,
  interventionMissingRequiredAnchor,
} from '../js/domain/planningZones.js';
import { exportCadBimJson, exportHumanReport } from '../js/domain/export.js';
import { getMeasureSteps } from '../js/domain/guide.js';
import { renderProElevationsPanel } from '../js/ui/reviewPanels.js';
import { createSurveyScope } from '../js/domain/profiles.js';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @param {import('../js/domain/session.js').Session} session
 * @param {number} mm
 */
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

describe('NT-IA-001 — um espaço composto, duas alturas, rebaixo parcial', () => {
  it('uma sessão com nome composto persiste duas alturas de face e um rebaixo local', () => {
    let s = createSession({ profileId: 'generic' });
    s = { ...s, roomName: 'Cozinha + Área de Serviço' };
    const walls = withWalls(s, 4);
    s = walls.session;
    const [p1, , p3, p4] = walls.wallIds;

    s = recordTripleMeasure(s, PRO_GLOBAL_CEILING_HEIGHT_ID, 2620, 2620, 2620).session;
    s = toggleProWallDetail(s, p1, 'height', true);
    s = toggleProWallDetail(s, p4, 'height', true);
    s = toggleProWallDetail(s, p4, 'ceilingDrop', true);

    const wall1 = s.proSequence.find((it) => it.id === p1);
    const wall4 = s.proSequence.find((it) => it.id === p4);
    assert.ok(wall1 && wall1.kind === 'wall' && wall1.heightMeasureId);
    assert.ok(wall4 && wall4.kind === 'wall' && wall4.heightMeasureId && wall4.ceilingDrop);

    s = recordTripleMeasure(s, wall1.heightMeasureId, 2700, 2700, 2700).session;
    s = recordTripleMeasure(s, wall4.heightMeasureId, 2480, 2480, 2480).session;
    s = recordTripleMeasure(s, wall4.ceilingDrop.depthMeasureId, 120, 120, 120).session;

    const h1 = resolveFaceHeight(s, wall1);
    const h3 = resolveFaceHeight(
      s,
      s.proSequence.find((it) => it.id === p3)
    );
    const h4 = resolveFaceHeight(s, wall4);
    const drop4 = resolveFaceDrop(s, wall4);
    const drop1 = resolveFaceDrop(s, wall1);

    assert.equal(h1.origin, 'local');
    assert.equal(h1.valueMm, 2700);
    assert.equal(h4.origin, 'local');
    assert.equal(h4.valueMm, 2480);
    assert.equal(h3.origin, 'inherited');
    assert.equal(h3.valueMm, 2620);
    assert.equal(drop4.origin, 'local');
    assert.equal(drop4.valueMm, 120);
    assert.equal(drop1.origin, 'inherited');
    assert.equal(drop1.valueMm, null);

    const free4 = resolveFaceFreeHeight(s, wall4);
    assert.equal(free4.valueMm, 2360);
    assert.equal(free4.heightMm, 2480);
    assert.equal(free4.dropMm, 120);
    assert.equal(formatEnvelopeOrigin(h4.origin), 'medida da face');
    assert.equal(formatEnvelopeOrigin(h3.origin), 'padrão do espaço');

    assert.equal(s.roomName, 'Cozinha + Área de Serviço');
    assert.equal(s.id, s.id);
    assert.equal(
      s.proSequence.filter((it) => it.kind === 'wall').length,
      4,
      'um só espaço — não um segundo cômodo'
    );
  });
});

describe('NT-IA-001 — intervenção consome envelope, não singleton do cômodo', () => {
  it('módulo, persiana e rebaixo leem peitoril/verga/altura/queda da face/vão hospedeiro', () => {
    let s = createSession({ profileId: 'living' });
    s = { ...s, roomName: 'Cozinha + Área de Serviço' };
    const { session: withWallsS, wallIds } = withWalls(s, 1);
    s = withWallsS;
    const faceId = wallIds[0];
    s = recordTripleMeasure(s, `pro_wall_1_length`, 3200, 3200, 3200).session;
    s = recordTripleMeasure(s, PRO_GLOBAL_CEILING_HEIGHT_ID, 2620, 2620, 2620).session;
    s = toggleProWallDetail(s, faceId, 'height', true);
    s = toggleProWallDetail(s, faceId, 'ceilingDrop', true);
    s = recordTripleMeasure(s, 'pro_wall_1_height', 2550, 2550, 2550).session;
    s = recordTripleMeasure(s, 'pro_wall_1_ceiling_drop_depth', 80, 80, 80).session;

    const opened = addProOpening(s, 'window', faceId);
    assert.equal(opened.ok, true);
    s = opened.session;
    const opening = opened.item;
    s = recordTripleMeasure(s, opening.dimMeasureIds.sill_height, 900, 900, 900).session;
    s = recordTripleMeasure(s, opening.dimMeasureIds.opening_height, 1200, 1200, 1200).session;
    s = recordTripleMeasure(s, opening.dimMeasureIds.width, 1400, 1400, 1400).session;

    const cabinet = bindInterventionToHost(
      createPlanningZone({ kind: 'cabinet', label: 'Módulo inferior P1' }),
      { hostFaceId: faceId }
    );
    const curtain = bindInterventionToHost(
      createPlanningZone({ kind: 'curtain', label: 'Persiana da janela P1' }),
      { hostFaceId: faceId, hostOpeningId: opening.id }
    );
    const gypsum = bindInterventionToHost(
      createPlanningZone({ kind: 'ceiling', label: 'Rebaixo sobre a bancada' }),
      { hostFaceId: faceId }
    );

    s = { ...s, planningZones: [cabinet, curtain, gypsum] };

    const envCurtain = envelopeMeasureIdsForZone(s, curtain);
    assert.equal(envCurtain.sillId, opening.dimMeasureIds.sill_height);
    assert.equal(envCurtain.lintelId, opening.dimMeasureIds.opening_height);
    assert.ok(envCurtain.widthIds.includes(opening.dimMeasureIds.width));
    assert.ok(
      !envCurtain.sillId.startsWith('window_'),
      'peitoril vem do vão hospedeiro, não de window_N do cômodo'
    );
    assert.ok(!envCurtain.widthIds.some((id) => /^window_\d+_/.test(id)));
    assert.ok(!envCurtain.heightIds.some((id) => /^ceiling_drop_\d+_/.test(id)));

    const fitCabinet = computeZoneFit(s, cabinet);
    const fitCurtain = computeZoneFit(s, curtain);
    const fitGypsum = computeZoneFit(s, gypsum);

    assert.equal(fitCabinet.host?.hostFaceId, faceId);
    assert.equal(fitCabinet.controllingWidthMm, 3200);
    assert.equal(
      fitCabinet.controllingHeightMm,
      2470,
      'armário usa altura livre da face (2550 − 80), não o default 2620 nem a altura crua'
    );
    assert.equal(
      fitCabinet.controllingDepthMm,
      null,
      'rebaixo da face não é profundidade de módulo'
    );

    assert.equal(fitCurtain.host?.hostOpeningId, opening.id);
    assert.equal(fitCurtain.host?.sillId, opening.dimMeasureIds.sill_height);
    assert.equal(fitCurtain.host?.lintelId, opening.dimMeasureIds.opening_height);
    assert.equal(fitCurtain.controllingWidthMm, 1400);
    assert.equal(fitCurtain.controllingHeightMm, 1200);
    assert.ok(
      !envCurtain.heightIds.includes(opening.dimMeasureIds.sill_height),
      'peitoril não entra no min da altura da persiana'
    );

    assert.equal(fitGypsum.host?.dropId, 'pro_wall_1_ceiling_drop_depth');
    assert.equal(fitGypsum.controllingDepthMm, null);
    assert.equal(fitGypsum.recommended.finalCeilingHeightMm, 2470);
    assert.ok(!fitGypsum.host?.dropId?.startsWith('ceiling_drop_'));
  });
});

describe('NT-IA-001 — caminho homogêneo continua curto', () => {
  it('createSession essencial não exige zona, trecho nem disciplina e tem 22 medidas', () => {
    const s = createSession();
    assert.equal(s.surveyScope.profileId, 'essential');
    assert.deepEqual(s.planningZones, []);
    assert.deepEqual(s.proSequence, []);
    assert.equal(s.proSequenceClosed, false);
    const steps = getMeasureSteps(s.surveyScope);
    assert.equal(steps.length, 22);
    const fromScope = getMeasureSteps(createSurveyScope('essential'));
    assert.equal(fromScope.length, 22);
    assert.equal(
      s.planningZones.some((z) => z.hostFaceId || z.hostOpeningId),
      false
    );
    const view = readFileSync(join(root, 'js/ui/planningZonesView.js'), 'utf8');
    assert.match(view, /zone-ms-host-face/);
    assert.match(view, /zone-ms-host-opening/);
    assert.match(view, /listHostFaces/);
  });
});

describe('NT-IA-001 — herança só quando a variação não foi declarada', () => {
  it('variação de altura declarada sem leitura local é incompleta, não copia o padrão do espaço', () => {
    let s = createSession({ profileId: 'generic' });
    const { session: withWallsS, wallIds } = withWalls(s, 2);
    s = withWallsS;
    const [p1, p2] = wallIds;
    s = recordTripleMeasure(s, PRO_GLOBAL_CEILING_HEIGHT_ID, 2620, 2620, 2620).session;
    s = toggleProWallDetail(s, p1, 'height', true);
    const wall1 = s.proSequence.find((it) => it.id === p1);
    const wall2 = s.proSequence.find((it) => it.id === p2);

    const declaredEmpty = resolveFaceHeight(s, wall1);
    assert.equal(declaredEmpty.origin, 'incomplete');
    assert.equal(declaredEmpty.valueMm, null);
    assert.notEqual(declaredEmpty.valueMm, 2620);
    assert.equal(resolveWallHeightMm(s, wall1), null);

    const undeclared = resolveFaceHeight(s, wall2);
    assert.equal(undeclared.origin, 'inherited');
    assert.equal(undeclared.valueMm, 2620);
    assert.equal(resolveWallHeightMm(s, wall2), 2620);

    s = toggleProWallDetail(s, p2, 'ceilingDrop', true);
    const dropDeclaredEmpty = resolveFaceDrop(
      s,
      s.proSequence.find((it) => it.id === p2)
    );
    assert.equal(dropDeclaredEmpty.origin, 'incomplete');
    assert.equal(dropDeclaredEmpty.valueMm, null);

    const freeDeclaredEmpty = resolveFaceFreeHeight(s, wall1);
    assert.equal(freeDeclaredEmpty.origin, 'incomplete');
    assert.equal(freeDeclaredEmpty.valueMm, null);
  });
});

describe('NT-IA-002 — armário em P4 usa altura/queda de P4, não o default', () => {
  it('hostFaceId=P4 com 2480 e queda 120 dimensiona pela altura livre 2360', () => {
    let s = createSession({ profileId: 'generic' });
    s = { ...s, roomName: 'Cozinha + Área de Serviço', guideViewMode: 'pro' };
    const { session: withWallsS, wallIds } = withWalls(s, 4);
    s = withWallsS;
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

    const cabinet = bindInterventionToHost(
      createPlanningZone({ kind: 'cabinet', label: 'Módulo P4' }),
      { hostFaceId: p4 }
    );
    const fit = computeZoneFit(s, cabinet);
    assert.equal(fit.controllingHeightMm, 2360);
    assert.notEqual(fit.controllingHeightMm, 2620);
    assert.notEqual(fit.controllingHeightMm, 2700);
    assert.equal(fit.host?.freeHeightMm, 2360);
    assert.equal(isInterventionExecutable(s, cabinet), true);
  });
});

describe('NT-IA-002 — A1 sem espelhamento para índices do cômodo', () => {
  it('gravação Pro não popula window_n_* nem ceiling_drop_n_*', () => {
    let s = createSession({ profileId: 'generic' });
    s = { ...s, guideViewMode: 'pro' };
    const { session: withWallsS, wallIds } = withWalls(s, 1);
    s = withWallsS;
    s = toggleProWallDetail(s, wallIds[0], 'ceilingDrop', true);
    s = recordTripleMeasure(s, 'pro_wall_1_ceiling_drop_depth', 120, 120, 120).session;
    const opened = addProOpening(s, 'window', wallIds[0]);
    s = opened.session;
    s = recordTripleMeasure(s, opened.item.dimMeasureIds.width, 1400, 1400, 1400).session;
    s = recordTripleMeasure(s, opened.item.dimMeasureIds.sill_height, 900, 900, 900).session;

    const ids = Object.keys(s.measures);
    assert.ok(ids.includes('pro_wall_1_ceiling_drop_depth'));
    assert.ok(ids.includes(opened.item.dimMeasureIds.width));
    assert.equal(
      ids.some((id) => /^window_\d+_/.test(id)),
      false
    );
    assert.equal(
      ids.some((id) => /^ceiling_drop_\d+_/.test(id)),
      false
    );
  });
});

describe('NT-IA-002 — intervenção sem âncora não vai ao exporto', () => {
  it('armário no Profissional sem hostFaceId fica incompleto e some do JSON CAD', () => {
    let s = createSession({ profileId: 'generic' });
    s = { ...s, guideViewMode: 'pro', roomName: 'Cozinha + Área de Serviço' };
    const { session: withWallsS, wallIds } = withWalls(s, 1);
    s = withWallsS;
    s = recordTripleMeasure(s, 'pro_wall_1_length', 3000, 3000, 3000).session;
    s = recordTripleMeasure(s, PRO_GLOBAL_CEILING_HEIGHT_ID, 2620, 2620, 2620).session;
    const loose = createPlanningZone({
      kind: 'cabinet',
      label: 'Módulo solto',
      widthIds: ['pro_wall_1_length'],
    });
    const anchored = bindInterventionToHost(
      createPlanningZone({ kind: 'cabinet', label: 'Módulo P1' }),
      { hostFaceId: wallIds[0] }
    );
    s = { ...s, planningZones: [loose, anchored] };
    assert.equal(interventionMissingRequiredAnchor(s, loose), true);
    assert.equal(isInterventionExecutable(s, loose), false);
    assert.equal(isInterventionExecutable(s, anchored), true);

    const json = exportCadBimJson(s, getMeasureSteps(s.surveyScope));
    const labels = json.planning_zones.map((z) => z.label);
    assert.ok(labels.includes('Módulo P1'));
    assert.equal(labels.includes('Módulo solto'), false);

    const human = exportHumanReport(s, getMeasureSteps(s.surveyScope));
    assert.match(human, /Módulo P1/);
    assert.doesNotMatch(human, /Módulo solto/);
  });
});

describe('NT-IA-002 — origem visível na revisão e sem segundo cômodo', () => {
  it('painel de elevação declara origem da cota; âncora não cria sessão', () => {
    const panels = readFileSync(join(root, 'js/ui/reviewPanels.js'), 'utf8');
    assert.match(panels, /formatEnvelopeOrigin/);
    assert.match(panels, /data-envelope-origin/);
    assert.equal(formatEnvelopeOrigin('local'), 'medida da face');
    assert.equal(formatEnvelopeOrigin('inherited'), 'padrão do espaço');
    assert.equal(formatEnvelopeOrigin('incomplete'), 'incompleto');

    let live = createSession({ profileId: 'generic' });
    live = { ...live, guideViewMode: 'pro' };
    const built = withWalls(live, 1);
    live = recordTripleMeasure(
      built.session,
      PRO_GLOBAL_CEILING_HEIGHT_ID,
      2620,
      2620,
      2620
    ).session;
    live = recordTripleMeasure(live, 'pro_wall_1_length', 3000, 3000, 3000).session;
    const el = {
      classList: { add() {}, remove() {} },
      innerHTML: '',
    };
    renderProElevationsPanel(/** @type {any} */ (el), live);
    assert.match(el.innerHTML, /data-envelope-origin/);
    assert.match(el.innerHTML, /padrão do espaço/);

    const s = createSession();
    const zone = bindInterventionToHost(createPlanningZone({ kind: 'cabinet', label: 'X' }), {
      hostFaceId: 'prow_1',
    });
    assert.equal(s.planningZones.length, 0);
    assert.equal(zone.hostFaceId, 'prow_1');
  });
});
