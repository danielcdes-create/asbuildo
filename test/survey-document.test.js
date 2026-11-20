/**
 * Documento de levantamento (schema v6 + ofício).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  hydrateSession,
  SESSION_SCHEMA_VERSION,
  recordTripleMeasure,
  bindWidePhotoToStep,
  addStepAttachment,
  addWidePhoto,
  patchMeasureMeta,
  runSessionAudit,
} from '../js/domain/session.js';
import {
  applySurveyDocument,
  buildTradeCompleteness,
  sessionHasBoundPhoto,
  incrementSurveyRevision,
  listInterferences,
  minPositionFromReadings,
  patchSurveyDocument,
  shouldSuggestProForWalls,
  usesNamedHeightStations,
} from '../js/domain/surveyDocument.js';
import { listPositionedOpenings as layoutPositioned } from '../js/domain/floorPlanLayout.js';
import { buildSurveyPackText } from '../js/domain/export.js';
import { GUIDE_STEPS } from '../js/domain/guide.js';
import { addSurveyProject } from '../js/domain/surveyProjects.js';
import { addProWall, setProWallTurn, closeProSequence } from '../js/domain/proSequence.js';
import { routeIsCounterClockwise } from '../js/domain/wallFrame.js';

describe('survey document v6', () => {
  it('createSession nasce com documento vazio e schema 10', () => {
    const s = createSession();
    assert.equal(s.sessionSchemaVersion, SESSION_SCHEMA_VERSION);
    assert.equal(SESSION_SCHEMA_VERSION, 10);
    const doc = applySurveyDocument(s);
    assert.equal(doc.surveyType, '');
    assert.equal(doc.surveyRevision, 1);
    assert.equal(doc.workCondition.floor, '');
    assert.equal(doc.datum.levelMarkMm, null);
  });

  it('hydrate migra v4 para v6 sem perder medidas', () => {
    const raw = {
      sessionSchemaVersion: 4,
      roomName: 'Cozinha',
      measures: {
        wall_1_length: {
          id: 'wall_1_length',
          reading1: 3000,
          reading2: 2990,
          reading3: 3010,
          asBuiltMm: 3000,
          safeMm: 2990,
          status: 'ok',
          notApplicable: false,
          attachments: [],
        },
      },
    };
    const s = hydrateSession(raw);
    assert.equal(s.sessionSchemaVersion, SESSION_SCHEMA_VERSION);
    assert.deepEqual(s.spatialSectors, []);
    assert.deepEqual(s.ceilingPanels, []);
    assert.equal(s.measures.wall_1_length.asBuiltMm, 3000);
    assert.equal(s.surveyRevision, 1);
  });

  it('patchSurveyDocument grava tipo, piso e datum', () => {
    let s = createSession();
    s = patchSurveyDocument(s, {
      surveyType: 'final',
      workCondition: { floor: 'subfloor', pendingFinishes: ['stone', 'electrical'], notes: '' },
      datum: { originNote: 'batente entrada', levelMarkMm: 0, levelMarkLabel: 'NPA futuro' },
      finishedFloorThicknessMm: 12,
      finishedFloorStatus: 'pending',
    });
    assert.equal(s.surveyType, 'final');
    assert.equal(s.workCondition.floor, 'subfloor');
    assert.deepEqual(s.workCondition.pendingFinishes, ['stone', 'electrical']);
    assert.equal(s.datum.levelMarkMm, 0);
    assert.equal(s.finishedFloorThicknessMm, 12);
  });

  it('paredes usam estações Base/Meio/Alto e minPosition', () => {
    assert.equal(usesNamedHeightStations('wall_1_length'), true);
    assert.equal(usesNamedHeightStations('door_1_width'), true);
    assert.equal(usesNamedHeightStations('outlet_1_height'), false);
    assert.equal(minPositionFromReadings('wall_1_length', 3010, 2990, 3000, 2990), 'mid');
    let s = createSession();
    s = recordTripleMeasure(s, 'wall_1_length', 3010, 2990, 3005).session;
    assert.equal(s.measures.wall_1_length.minPosition, 'mid');
    assert.equal(s.measures.wall_1_length.safeMm, 2990);
  });

  it('hostWallId e swing sobrevivem ao trio', () => {
    let s = createSession();
    s = recordTripleMeasure(s, 'door_1_width', 800, 800, 800).session;
    s = patchMeasureMeta(s, 'door_1_width', { hostWallId: 'wall_2', swing: 'in' });
    s = recordTripleMeasure(s, 'door_1_width', 802, 800, 801).session;
    assert.equal(s.measures.door_1_width.hostWallId, 'wall_2');
    assert.equal(s.measures.door_1_width.swing, 'in');
  });

  it('buildTradeCompleteness distingue rascunho de pronto para planejar', () => {
    let s = createSession({ profileId: 'essential' });
    s = { ...s, roomName: 'Cozinha', surveyorName: 'Ana' };
    let trade = buildTradeCompleteness(s, GUIDE_STEPS);
    assert.equal(trade.planningReady, false);
    assert.equal(trade.status, 'draft');
    s = patchSurveyDocument(s, {
      surveyType: 'final',
      workCondition: { floor: 'finished', pendingFinishes: [], notes: '' },
      datum: { originNote: 'entrada', levelMarkMm: 0, levelMarkLabel: 'NPA' },
    });
    s = recordTripleMeasure(s, 'diagonal_1', 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, 'diagonal_2', 4010, 4008, 4012).session;
    s = recordTripleMeasure(s, 'door_1_width', 800, 800, 800).session;
    s = patchMeasureMeta(s, 'door_1_width', { hostWallId: 'wall_1' });
    const jpeg = `data:image/jpeg;base64,${Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00,
      0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
    ]).toString('base64')}`;
    const photo = addWidePhoto(s, {
      dataUrl: jpeg,
      fileName: 'p1.jpg',
    });
    if (photo.ok) s = photo.session;
    const pid = s.widePhotos[0]?.id;
    if (pid) s = bindWidePhotoToStep(s, pid, 'wall_1_length');
    trade = buildTradeCompleteness(s, GUIDE_STEPS);
    assert.equal(trade.planningReady, true);
    assert.equal(trade.status, 'planning_ready');
  });

  it('C01: tipo, piso e origem não sobem field_complete com ofício incompleto', () => {
    let s = createSession({ profileId: 'essential' });
    s = patchSurveyDocument(s, {
      surveyType: 'final',
      workCondition: { floor: 'finished', pendingFinishes: [], notes: '' },
      datum: { originNote: 'batente da entrada', levelMarkMm: null, levelMarkLabel: '' },
    });
    const trade = buildTradeCompleteness(s, GUIDE_STEPS);
    assert.equal(trade.complete, false);
    assert.equal(trade.planningReady, false);
    assert.equal(trade.status, 'draft');
    assert.match(trade.summaryLine, /Faltam/);
  });

  it('X07b: overflow vão×host bloqueia planningReady e não recusa o trio', () => {
    let s = createSession({ profileId: 'essential' });
    s = { ...s, roomName: 'Cozinha', surveyorName: 'Ana' };
    s = patchSurveyDocument(s, {
      surveyType: 'final',
      workCondition: { floor: 'finished', pendingFinishes: [], notes: '' },
      datum: { originNote: 'entrada', levelMarkMm: 0, levelMarkLabel: 'NPA' },
    });
    s = recordTripleMeasure(s, 'diagonal_1', 4000, 4000, 4000).session;
    s = recordTripleMeasure(s, 'diagonal_2', 4010, 4008, 4012).session;
    s = recordTripleMeasure(s, 'wall_1_length', 1500, 1500, 1500).session;
    const jpeg = `data:image/jpeg;base64,${Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00,
      0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
    ]).toString('base64')}`;
    const photo = addWidePhoto(s, { dataUrl: jpeg, fileName: 'p1.jpg' });
    if (photo.ok) s = photo.session;
    const pid = s.widePhotos[0]?.id;
    if (pid) s = bindWidePhotoToStep(s, pid, 'wall_1_length');
    s = recordTripleMeasure(s, 'door_1_width', 2000, 2000, 2000).session;
    s = patchMeasureMeta(s, 'door_1_width', { hostWallId: 'wall_1_length' });
    const trade = buildTradeCompleteness(s, GUIDE_STEPS);
    assert.equal(trade.planningReady, false);
    assert.ok(trade.items.some((it) => it.id === 'openingWallRun' && it.ok === false));
    assert.equal(s.measures.door_1_width.asBuiltMm, 2000);
    assert.equal(s.measures.wall_1_length.asBuiltMm, 1500);
  });

  it('documento de projeto focado aponta tipo/piso/notas para o Escopo', () => {
    const s = addSurveyProject(createSession(), { name: 'Nicho da suíte', kind: 'niche' });
    const trade = buildTradeCompleteness(s);
    const tipo = trade.items.find((it) => it.id === 'surveyType');
    const piso = trade.items.find((it) => it.id === 'workFloor');
    const origem = trade.items.find((it) => it.id === 'targetOrigin');
    assert.equal(tipo?.stepId, null);
    assert.equal(tipo?.intakeField, 'survey-type');
    assert.equal(piso?.stepId, null);
    assert.equal(piso?.intakeField, 'work-floor');
    assert.equal(origem?.stepId, null);
    assert.equal(origem?.intakeField, 'survey-project-notes');
    const coleta = trade.items.filter((it) => it.stepId);
    assert.ok(coleta.length > 0);
    assert.ok(coleta.every((it) => it.id === it.stepId));
  });

  it('foto ampla dispensa vinculo e aceita anexos de etapa', () => {
    const jpeg = `data:image/jpeg;base64,${Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00,
      0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
    ]).toString('base64')}`;

    let none = createSession();
    const added = addWidePhoto(none, { dataUrl: jpeg, fileName: 'ampla.jpg' });
    assert.equal(added.ok, true);
    none = added.session;
    assert.equal(sessionHasBoundPhoto(none), false);
    assert.equal(
      buildTradeCompleteness(none, GUIDE_STEPS).items.find((it) => it.id === 'boundPhoto')?.ok,
      true
    );

    for (const session of [
      hydrateSession(JSON.parse(JSON.stringify(none))),
      { ...createSession(), widePhotoDataUrl: jpeg },
    ]) {
      assert.equal(
        buildTradeCompleteness(session).items.find((item) => item.id === 'boundPhoto')?.ok,
        true
      );
    }
    assert.equal(
      buildTradeCompleteness(createSession()).items.find((item) => item.id === 'boundPhoto')?.ok,
      false
    );

    let attached = createSession();
    const att = addStepAttachment(attached, 'setup_photos', {
      dataUrl: jpeg,
      fileName: 'croqui.jpg',
    });
    assert.equal(att.ok, true);
    attached = att.session;
    assert.equal(sessionHasBoundPhoto(attached), true);
    assert.equal(
      buildTradeCompleteness(attached, GUIDE_STEPS).items.find((it) => it.id === 'boundPhoto')?.ok,
      true
    );

    let bound = createSession();
    const wide = addWidePhoto(bound, { dataUrl: jpeg, fileName: 'p1.jpg' });
    assert.equal(wide.ok, true);
    bound = wide.session;
    const pid = bound.widePhotos[0]?.id;
    assert.ok(pid);
    bound = bindWidePhotoToStep(bound, pid, 'wall_1_length');
    assert.equal(sessionHasBoundPhoto(bound), true);
    assert.equal(
      buildTradeCompleteness(bound, GUIDE_STEPS).items.find((it) => it.id === 'boundPhoto')?.ok,
      true
    );

    const onPoint = createSession();
    const pointAtt = addStepAttachment(onPoint, 'wall_1_length', {
      dataUrl: jpeg,
      fileName: 'detalhe.jpg',
    });
    assert.equal(pointAtt.ok, true);
    assert.equal(sessionHasBoundPhoto(pointAtt.session), true);
  });

  it('X16: percurso Pro CW fechado não conta como squareProof; CCW conta', () => {
    function withWalls(turnDirection) {
      let s = createSession({ profileId: 'essential' });
      s = { ...s, guideViewMode: 'pro' };
      for (const mm of [4000, 3000, 4000, 3000]) {
        const added = addProWall(s);
        s = setProWallTurn(added.session, added.item.id, 90, turnDirection);
        s = recordTripleMeasure(s, added.item.lengthMeasureId, mm, mm, mm).session;
      }
      return closeProSequence(s);
    }

    const ccw = withWalls('left');
    assert.equal(routeIsCounterClockwise(ccw), true);
    const ccwProof = buildTradeCompleteness(ccw).items.find((it) => it.id === 'squareProof');
    assert.equal(ccwProof?.ok, true);
    assert.equal(
      runSessionAudit(ccw).findings.some((f) => f.code === 'pro_route_clockwise'),
      false
    );

    const cw = withWalls('right');
    assert.equal(routeIsCounterClockwise(cw), false);
    const cwProof = buildTradeCompleteness(cw).items.find((it) => it.id === 'squareProof');
    assert.equal(cwProof?.ok, false);
    assert.ok(runSessionAudit(cw).findings.some((f) => f.code === 'pro_route_clockwise'));
  });

  it('listInterferences agrega pilar/viga/AC', () => {
    let s = createSession();
    s = recordTripleMeasure(s, 'pillar_1_width', 200, 200, 200).session;
    s = patchMeasureMeta(s, 'pillar_1_width', { hostWallId: 'wall_3' });
    s = recordTripleMeasure(s, 'beam_1_drop', 180, 180, 180).session;
    const rows = listInterferences(s);
    assert.ok(rows.some((r) => r.type === 'pillar' && r.hostWallId === 'wall_3'));
    assert.ok(rows.some((r) => r.type === 'beam'));
  });

  it('shouldSuggestProForWalls não oferece outro modo', () => {
    let s = createSession();
    s = {
      ...s,
      guideViewMode: 'list',
      surveyScope: { ...s.surveyScope, quantities: { ...s.surveyScope.quantities, wall: 6 } },
    };
    assert.equal(shouldSuggestProForWalls(s), false);
    s = { ...s, guideViewMode: 'pro' };
    assert.equal(shouldSuggestProForWalls(s), false);
  });

  it('incrementSurveyRevision e pacote documental', () => {
    let s = createSession();
    s = { ...s, roomName: 'Sala', surveyorName: 'João' };
    const v1 = s.surveyRevision;
    s = incrementSurveyRevision(s);
    assert.equal(s.surveyRevision, v1 + 1);
    const pack = buildSurveyPackText(
      s,
      GUIDE_STEPS.filter((st) => st.kind === 'measure').slice(0, 5)
    );
    assert.match(pack, /PACOTE DO LEVANTAMENTO/);
    assert.match(pack, /Levantamento v/);
  });

  it('catálogo tem espessura de porta e canto/espessura de janela', () => {
    const ids = new Set(GUIDE_STEPS.map((s) => s.id));
    assert.ok(ids.has('door_1_thickness'));
    assert.ok(ids.has('window_1_to_corner'));
    assert.ok(ids.has('window_1_thickness'));
  });

  it('listPositionedOpenings usa hostWallId', () => {
    let s = createSession();
    s = recordTripleMeasure(s, 'door_1_width', 800, 800, 800).session;
    s = patchMeasureMeta(s, 'door_1_width', { hostWallId: 'wall_2' });
    const pos = layoutPositioned(s, [{ id: 'door_1_width', title: 'Porta 1' }]);
    assert.equal(pos.length, 1);
    assert.equal(pos[0].wallN, 2);
  });
});
