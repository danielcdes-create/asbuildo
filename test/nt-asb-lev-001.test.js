import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  hydrateSession,
  markMeasureAbsent,
  markMeasureUnmeasured,
  recordPointFunction,
  recordTripleMeasure,
  setSessionSettings,
  SESSION_SCHEMA_VERSION,
} from '../js/domain/session.js';
import {
  activeSurveyProject,
  addSurveyProject,
  applyIntervention,
  applySuggestedIntervention,
  projectSteps,
} from '../js/domain/surveyProjects.js';
import { buildTradeCompleteness, patchSurveyDocument } from '../js/domain/surveyDocument.js';
import { exportCadBimJson, exportHumanReport } from '../js/domain/export.js';
import { buildSessionFile, parseSessionFile } from '../js/domain/sessionFile.js';
import { measureProgressForSession, stepsForSession } from '../js/app/sessionHelpers.js';
import { createAppStore } from '../js/app/store.js';
import { createGuideMeasuresController } from '../js/app/controllers/guideMeasuresController.js';
import { renderMeasureTradeExtras } from '../js/ui/guideView.js';
import { parseUserLinear } from '../js/domain/units.js';
import {
  collectionCountsAsDone,
  collectionPresentation,
  evaluateIntervention,
  exportInterventionChecks,
  legacyDepthReuse,
  scopeControlsToIntervention,
  separateReferenceFrame,
} from '../js/domain/interventionChecklist.js';

const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function wall(name = 'Painel de TV') {
  return addSurveyProject(createSession(), { name, kind: 'wall' });
}

const free = { left: 'free', right: 'free', top: 'free', base: 'free' };
const near = { left: 'near', right: 'near', top: 'free', base: 'unknown' };

function requiredIds(session, pattern) {
  return projectSteps(session)
    .filter((step) => pattern.test(step.id) && step.required === true)
    .map((step) => step.id);
}

test('caso A — painel sobreposto com bordas livres não exige vão, grade nem diagonais', () => {
  const s = applyIntervention(wall(), {
    placement: 'overlay',
    installMethod: 'adjustable',
    electrical: 'no',
    components: [
      { id: 'panel', role: 'panel', support: 'wall', edges: free },
      { id: 'cab', role: 'low_cabinet', support: 'wall', edges: free },
    ],
    baseboard: { present: 'yes', action: 'keep', interference: 'no' },
  });
  const steps = projectSteps(s);
  assert.equal(requiredIds(s, /back_depth_/).length, 0);
  assert.equal(requiredIds(s, /flatness_[1-9]$/).length, 0);
  assert.equal(requiredIds(s, /diagonal_[ab]$/).length, 0);
  assert.equal(steps.find((step) => step.id.endsWith('::width_1')).required, true);
  assert.equal(steps.find((step) => step.id.endsWith('::width_2')).required, false);
  assert.equal(steps.find((step) => step.id.endsWith('::height_1')).required, true);
  assert.equal(steps.find((step) => step.id.endsWith('::height_2')).required, false);
  assert.equal(steps.find((step) => step.id.endsWith('::height_3')).required, false);
  assert.equal(steps.find((step) => step.id.endsWith('::baseboard_height')).required, false);
  assert.equal(steps.find((step) => step.id.endsWith('::baseboard_height')).dispensed, true);
  assert.match(
    steps.find((step) => step.id.endsWith('::baseboard_height')).reason,
    /interferência/
  );
  assert.equal(steps.find((step) => step.id.endsWith('::clearance_front')).required, true);
  assert.equal(steps.find((step) => step.id.endsWith('::clearance_front')).blocksNa, false);
  assert.equal(steps.find((step) => step.id.endsWith('::surface_regularity')).required, false);
  assert.equal(
    steps.find((step) => step.id.endsWith('::surface_regularity')).resolvedRequirement,
    'optional'
  );
  assert.equal(steps.find((step) => step.id.endsWith('::plumb')).required, false);
  assert.equal(steps.find((step) => step.id.endsWith('::plumb')).resolvedRequirement, 'optional');
  assert.equal(steps.find((step) => step.id.endsWith('::support_level')).required, false);
  assert.equal(steps.find((step) => step.id.endsWith('::width_3')).resolvedRequirement, 'bonus');
  assert.equal(steps.find((step) => step.id.endsWith('::flatness_1')).resolvedRequirement, 'bonus');
  assert.ok(
    steps.filter((step) => /flatness_/.test(step.id)).every((step) => !step.countsInProgress)
  );
});

test('caso B — limites e coluna até o teto; nichos do móvel não pedem fundo de vão', () => {
  const s = applyIntervention(wall('Parede da sala'), {
    placement: 'overlay',
    installMethod: 'unknown',
    electrical: 'unknown',
    components: [
      { id: 'panel', role: 'panel', support: 'unknown', edges: near },
      { id: 'cab', role: 'low_cabinet', support: 'unknown', edges: near },
      {
        id: 'column',
        role: 'column',
        support: 'unknown',
        label: 'coluna',
        edges: { left: 'near', right: 'near', top: 'fit', base: 'unknown' },
      },
      {
        id: 'shelves',
        role: 'shelves',
        support: 'wall',
        label: 'nichos do móvel',
        edges: free,
      },
    ],
    baseboard: { present: 'unknown', action: null, interference: 'unknown' },
  });
  assert.equal(requiredIds(s, /back_depth_/).length, 0);
  assert.equal(
    projectSteps(s).find((step) => step.id.endsWith('::back_depth_lower_left')).resolvedRequirement,
    'not_applicable'
  );
  assert.equal(projectSteps(s).find((step) => step.id.endsWith('::width_1')).required, true);
  assert.equal(projectSteps(s).find((step) => step.id.endsWith('::width_2')).required, true);
  assert.equal(projectSteps(s).find((step) => step.id.endsWith('::height_1')).required, true);
  assert.equal(projectSteps(s).find((step) => step.id.endsWith('::height_2')).required, true);
  assert.equal(
    projectSteps(s).find((step) => step.id.endsWith('::support_level')).resolvedRequirement,
    'optional'
  );
  assert.equal(
    projectSteps(s).find((step) => step.id.endsWith('::baseboard_height')).resolvedRequirement,
    'confirm'
  );
  const nicheName = addSurveyProject(createSession(), { name: 'Nichos', kind: 'niche' });
  assert.equal(
    projectSteps(nicheName).find((step) => step.id.endsWith('::back_depth_lower_left'))
      .resolvedRequirement,
    'confirm'
  );
});

test('caso C — vão confirmado exige as profundidades de fundo', () => {
  const s = applyIntervention(wall('Armário no vão'), {
    placement: 'cavity',
    installMethod: 'adjustable',
    electrical: 'no',
    components: [
      {
        id: 'box',
        role: 'other',
        support: 'floor',
        edges: { left: 'fit', right: 'fit', top: 'fit', base: 'fit' },
      },
    ],
    baseboard: { present: 'no', action: null, interference: 'no' },
  });
  assert.equal(requiredIds(s, /back_depth_/).length, 6);
  assert.equal(projectSteps(s).find((step) => step.id.endsWith('::support_level')).required, false);
  assert.equal(
    projectSteps(s).find((step) => step.id.endsWith('::support_level')).resolvedRequirement,
    'optional'
  );
});

test('caso D — colagem direta mantém leituras e só envelhece a superfície', () => {
  let s = applyIntervention(wall(), {
    placement: 'overlay',
    installMethod: 'adjustable',
    electrical: 'no',
    components: [{ id: 'panel', role: 'panel', support: 'wall', edges: free }],
    baseboard: { present: 'no', action: null, interference: 'no' },
  });
  const widthId = projectSteps(s).find((step) => step.id.endsWith('::width_1')).id;
  const flatId = projectSteps(s).find((step) => step.id.endsWith('::flatness_1')).id;
  const surfaceId = projectSteps(s).find((step) => step.id.endsWith('::surface_regularity')).id;
  const plumbId = projectSteps(s).find((step) => step.id.endsWith('::plumb')).id;
  s = recordTripleMeasure(s, widthId, 1400, 1400, 1400).session;
  s = recordTripleMeasure(s, flatId, 4, 4, 4).session;
  s = recordTripleMeasure(s, surfaceId, 2, 2, 2).session;
  s = recordTripleMeasure(s, plumbId, 3, 3, 3).session;
  const before = {
    width: s.measures[widthId].asBuiltMm,
    flat: s.measures[flatId].asBuiltMm,
    surface: s.measures[surfaceId].asBuiltMm,
    plumb: s.measures[plumbId].asBuiltMm,
  };
  s = applyIntervention(s, { installMethod: 'glue' });
  assert.equal(s.measures[widthId].asBuiltMm, before.width);
  assert.equal(s.measures[flatId].asBuiltMm, before.flat);
  assert.equal(s.measures[surfaceId].asBuiltMm, before.surface);
  assert.equal(s.measures[plumbId].asBuiltMm, before.plumb);
  const steps = projectSteps(s);
  assert.equal(steps.find((step) => step.id === surfaceId).stale, true);
  assert.equal(steps.find((step) => step.id === flatId).stale, true);
  assert.equal(steps.find((step) => step.id === widthId).stale, false);
  assert.equal(steps.find((step) => step.id === plumbId).stale, false);
  assert.equal(steps.find((step) => step.id === flatId).required, false);
  assert.match(steps.find((step) => step.id === surfaceId).reason, /grade 3×3/);
});

test('checagens numéricas da nota e a exportação usam o mesmo resultado', () => {
  const facts = {
    repeatedMm: [2400, 2401, 2400],
    stationWidthsMm: [2400, 2398, 2398],
    envelope: {
      samples: [
        { leftMm: 0, rightMm: 2400, widthMm: 2400 },
        { leftMm: 8, rightMm: 2406, widthMm: 2398 },
        { leftMm: 12, rightMm: 2410, widthMm: 2398 },
      ],
    },
    circulation: { obstacleMm: 1300, closedProjectionMm: 400, openProjectionMm: 750 },
    diagonals: { aMm: 2500, bMm: 2500 },
    zMm: [0, 10, 20],
    plumb: {},
    material: 'alvenaria',
    observedMm: 4,
    futureHeight: { currentMm: 2600, floorRiseMm: 20, ceilingDropMm: 10 },
    image: { u: 12, v: 40 },
  };
  const checks = exportInterventionChecks(facts);
  assert.equal(checks.repeated.medianMm, 2400);
  assert.equal(checks.repeated.amplitudeMm, 1);
  assert.equal(checks.repeated.approved, null);
  assert.equal(checks.stations.minObservedMm, 2398);
  assert.equal(checks.stations.averagedMm, null);
  assert.equal(checks.envelope.minObservedMm, 2398);
  assert.equal(checks.envelope.envelopeMm, 2388);
  assert.equal(
    exportInterventionChecks({ envelope: { samples: [{ widthMm: 2398 }] } }).envelope.envelopeMm,
    null
  );
  assert.equal(checks.circulation.closedMm, 900);
  assert.equal(checks.circulation.openMm, 550);
  assert.equal(checks.circulation.countedProjectionTwice, false);
  assert.equal(checks.diagonals.equal, true);
  assert.equal(checks.diagonals.approvesSquare, false);
  assert.equal(checks.flatness.labeledFlatness, false);
  assert.equal(checks.flatness.spanMm, 20);
  assert.equal(checks.plumb.inconclusive, true);
  assert.equal(checks.plumb.ok, false);
  assert.equal(checks.material.infersCapacity, false);
  assert.equal(checks.material.infersFastener, false);
  assert.equal(checks.tolerance.recorded, true);
  assert.equal(checks.tolerance.inconclusive, true);
  assert.equal(checks.tolerance.approved, null);
  assert.equal(checks.tolerance.valueMm, 4);
  assert.equal(checks.futureHeight.currentMm, 2600);
  assert.equal(checks.futureHeight.predictedMm, 2570);
  assert.notEqual(checks.futureHeight.currentMm, checks.futureHeight.predictedMm);
  assert.equal(checks.image.mm, null);
  assert.equal(checks.swing.approved, false);
  assert.equal(checks.deviation.missing, 'unrecorded');
  assert.equal(checks.deviation.zero, 'recorded_zero');
  assert.equal(checks.fabricationRelease, false);
  assert.equal(checks.leastSquaresFlatness, false);
  const s = { ...wall(), interventionFacts: facts };
  const json = exportCadBimJson(s, projectSteps(s));
  assert.deepEqual(json.intervention_checks, checks);
  const parsed = parseUserLinear('2,45 m');
  assert.equal(parsed.ok, true);
  assert.equal(parsed.mm, 2450);
});

test('condição desconhecida não vira conclusão; recomendável não é Atenção; N/A crítico não libera', () => {
  let s = wall();
  const trade = buildTradeCompleteness(s);
  assert.equal(trade.interventionReadiness.allowsTechnicalConclusion, false);
  assert.match(trade.summaryLine, /Escopo parcialmente definido/);
  assert.doesNotMatch(trade.summaryLine, /liberado para fabricação/);
  assert.doesNotMatch(exportHumanReport(s, projectSteps(s)), /liberado para fabricação/);
  const diagonal = projectSteps(s).find((step) => step.id.endsWith('::diagonal_a'));
  assert.equal(diagonal.required, false);
  assert.equal(collectionPresentation(diagonal, 'missing').label, 'Opcional');
  assert.notEqual(collectionPresentation(diagonal, 'missing').kind, 'attention');
  const progress = measureProgressForSession(s);
  assert.equal(
    progress.total,
    projectSteps(s).filter((step) => step.required === true && step.countsInProgress !== false)
      .length
  );
  s = applyIntervention(s, {
    placement: 'overlay',
    installMethod: 'adjustable',
    electrical: 'no',
    components: [{ id: 'panel', role: 'panel', support: 'wall', edges: free }],
    baseboard: { present: 'yes', action: 'keep', interference: 'yes' },
  });
  const boardId = projectSteps(s).find((step) => step.id.endsWith('::baseboard_height')).id;
  s = markMeasureAbsent(s, boardId, 'marquei não se aplica');
  const blocked = buildTradeCompleteness(s).items.find((item) => item.id === boardId);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.required, true);
  const afterNa = measureProgressForSession(s);
  assert.equal(afterNa.na, 0);
  const plumbId = projectSteps(s).find((step) => step.id.endsWith('::plumb')).id;
  const blockedMeasure = markMeasureUnmeasured(
    s,
    plumbId,
    'sem acesso seguro',
    'foto da restrição'
  );
  assert.equal(blockedMeasure.ok, true);
  assert.equal(blockedMeasure.session.measures[plumbId].status, 'unmeasured');
  assert.equal(measureProgressForSession(blockedMeasure.session).measured, 0);
  const removal = applyIntervention(s, {
    baseboard: { present: 'yes', action: 'remove', interference: 'yes' },
  });
  const planned = projectSteps(removal).find((step) => step.id.endsWith('::baseboard_height'));
  assert.equal(planned.resolvedRequirement, 'confirm');
  assert.match(planned.reason, /não é remoção executada/);
});

test('datum e referencial invalidam só o dependente; IA não grava leitura', () => {
  let s = applyIntervention(wall(), {
    placement: 'overlay',
    installMethod: 'adjustable',
    electrical: 'no',
    components: [{ id: 'panel', role: 'panel', support: 'wall', edges: free }],
    baseboard: { present: 'no', action: null, interference: 'no' },
  });
  const widthId = projectSteps(s).find((step) => step.id.endsWith('::width_1')).id;
  const plumbId = projectSteps(s).find((step) => step.id.endsWith('::plumb')).id;
  s = recordTripleMeasure(s, widthId, 1500, 1500, 1500).session;
  s = recordTripleMeasure(s, plumbId, 6, 6, 6).session;
  s = patchSurveyDocument(s, { datum: { originNote: 'canto esquerdo do painel' } });
  assert.equal(s.measures[plumbId].asBuiltMm, 6);
  assert.equal(s.measures[widthId].asBuiltMm, 1500);
  assert.equal(projectSteps(s).find((step) => step.id === plumbId).stale, true);
  assert.equal(projectSteps(s).find((step) => step.id === widthId).stale, false);
  const framed = separateReferenceFrame(s);
  assert.equal(framed.measures[widthId].asBuiltMm, 1500);
  assert.ok(activeSurveyProject(framed).intervention.referenceFrameId);
  const refused = applySuggestedIntervention(s, { placement: 'cavity' });
  assert.equal(refused.applied, false);
  assert.equal(refused.session.measures[widthId].asBuiltMm, 1500);
  assert.equal(activeSurveyProject(refused.session).intervention.placement, 'overlay');
});

test('migração legada conserva ids e milímetros e não reclassifica o fundo', () => {
  assert.equal(SESSION_SCHEMA_VERSION, 10);
  const raw = {
    id: 'sess_legacy_wall',
    sessionSchemaVersion: 9,
    stage: 'guided_measure',
    guideViewMode: 'list',
    activeProjectId: 'p_walllegacy01',
    unmappedField: { keep: true },
    fieldSketch: { note: 'croqui do painel' },
    widePhotos: [{ id: 'ph1', dataUrl: png, fileName: 'obra.png' }],
    surveyProjects: [
      { id: 'whole', name: 'Levantamento completo', kind: 'room', archived: false },
      { id: 'p_walllegacy01', name: 'Painel antigo', kind: 'wall', archived: false },
    ],
    measures: {
      target_p_walllegacy01_back_depth_lower_left: {
        asBuiltMm: 480,
        reading1: 480,
        reading2: 480,
        reading3: 480,
        status: 'ok',
        safeMm: 480,
        minMm: 480,
        maxMm: 480,
        mystery: 'keep-me',
      },
      target_p_walllegacy01_flatness_1: {
        asBuiltMm: 4,
        reading1: 4,
        reading2: 4,
        reading3: 4,
        status: 'ok',
        safeMm: 4,
        minMm: 4,
        maxMm: 4,
      },
      target_p_walllegacy01_width_1: {
        asBuiltMm: 1200,
        reading1: 1200,
        reading2: 1200,
        reading3: 1200,
        status: 'ok',
        safeMm: 1200,
        minMm: 1200,
        maxMm: 1200,
      },
    },
  };
  const once = hydrateSession(raw);
  const twice = hydrateSession(once);
  const ids = Object.keys(once.measures).sort();
  assert.deepEqual(Object.keys(twice.measures).sort(), ids);
  for (const id of ids) {
    assert.equal(twice.measures[id].asBuiltMm, once.measures[id].asBuiltMm);
    assert.equal(twice.measures[id].reading1, once.measures[id].reading1);
  }
  assert.equal(once.measures['target_p_walllegacy01::back_depth_lower_left'].asBuiltMm, 480);
  assert.equal(once.measures['target_p_walllegacy01::back_depth_lower_left'].mystery, 'keep-me');
  assert.equal(twice.measures['target_p_walllegacy01::back_depth_lower_left'].mystery, 'keep-me');
  assert.deepEqual(once.unmappedField, { keep: true });
  assert.equal(once.fieldSketch.note, 'croqui do painel');
  assert.equal(once.widePhotos[0].id, 'ph1');
  assert.equal(twice.widePhotos[0].dataUrl, png);
  const project = once.surveyProjects.find((row) => row.id === 'p_walllegacy01');
  assert.equal(project.intervention.legacyDepth.back_depth_lower_left, 'unclassified');
  assert.equal(legacyDepthReuse(project, 'back_depth_lower_left').reuse, false);
  assert.equal(
    twice.surveyProjects.find((row) => row.id === 'p_walllegacy01').intervention.legacyDepth
      .back_depth_lower_left,
    'unclassified'
  );
  assert.equal(
    projectSteps(once).filter((step) => /back_depth_/.test(step.id)).length,
    projectSteps(twice).filter((step) => /back_depth_/.test(step.id)).length
  );
  const file = buildSessionFile(once);
  const back = parseSessionFile(JSON.parse(JSON.stringify(file)));
  assert.equal(back.ok, true);
  assert.equal(
    back.session.measures['target_p_walllegacy01::back_depth_lower_left'].mystery,
    'keep-me'
  );
  assert.equal(back.session.unmappedField.keep, true);
  assert.equal(back.session.fieldSketch.note, 'croqui do painel');
  assert.equal(
    back.session.measures['target_p_walllegacy01::back_depth_lower_left'].asBuiltMm,
    480
  );
  assert.equal(back.session.sessionSchemaVersion, SESSION_SCHEMA_VERSION);
});

test('pia, cortina, persiana, cômodo e Profissional conservam milímetros', () => {
  let sink = addSurveyProject(createSession(), { name: 'Sob a pia', kind: 'sink' });
  const bowl = projectSteps(sink).find((step) => step.id.endsWith('::bowl_width')).id;
  sink = recordTripleMeasure(sink, bowl, 540, 541, 540).session;
  assert.equal(hydrateSession(sink).measures[bowl].asBuiltMm, sink.measures[bowl].asBuiltMm);
  assert.equal(projectSteps(sink).find((step) => step.id === bowl).required, true);

  let curtain = addSurveyProject(createSession(), { name: 'Cortina', kind: 'curtain' });
  const clearance = projectSteps(curtain).find((step) => step.id.endsWith('::clearance')).id;
  curtain = recordTripleMeasure(curtain, clearance, 180, 180, 180).session;
  assert.equal(hydrateSession(curtain).measures[clearance].asBuiltMm, 180);
  assert.equal(
    projectSteps(curtain).some((step) => step.id.endsWith('::back_depth_lower_left')),
    false
  );

  let blind = addSurveyProject(createSession(), { name: 'Persiana', kind: 'blind' });
  const width = projectSteps(blind).find((step) => step.id.endsWith('::width_1')).id;
  blind = recordTripleMeasure(blind, width, 900, 900, 900).session;
  assert.equal(hydrateSession(blind).measures[width].asBuiltMm, 900);

  let room = { ...createSession(), guideViewMode: 'pro' };
  room = recordTripleMeasure(room, 'wall_1_length', 3000, 3000, 3000).session;
  assert.equal(projectSteps(room), null);
  const hydrated = hydrateSession(room);
  assert.equal(hydrated.guideViewMode, 'pro');
  assert.equal(hydrated.measures.wall_1_length.asBuiltMm, room.measures.wall_1_length.asBuiltMm);
});

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('segunda troca de datum envelhece de novo o prumo e não a largura', async () => {
  let s = applyIntervention(wall(), {
    placement: 'overlay',
    installMethod: 'adjustable',
    electrical: 'no',
    components: [{ id: 'panel', role: 'panel', support: 'wall', edges: free }],
    baseboard: { present: 'no', action: null, interference: 'no' },
  });
  const widthId = projectSteps(s).find((step) => step.id.endsWith('::width_1')).id;
  const plumbId = projectSteps(s).find((step) => step.id.endsWith('::plumb')).id;
  s = recordTripleMeasure(s, widthId, 1500, 1500, 1500).session;
  s = recordTripleMeasure(s, plumbId, 2, 2, 2).session;
  await wait(20);
  s = patchSurveyDocument(s, { datum: { originNote: 'canto esquerdo do painel' } });
  const firstStamp = activeSurveyProject(s).intervention.staleAt;
  assert.equal(projectSteps(s).find((step) => step.id === plumbId).stale, true);
  assert.equal(projectSteps(s).find((step) => step.id === widthId).stale, false);
  await wait(20);
  s = recordTripleMeasure(s, plumbId, 4, 4, 4).session;
  assert.equal(projectSteps(s).find((step) => step.id === plumbId).stale, false);
  assert.equal(s.measures[plumbId].asBuiltMm, 4);
  await wait(20);
  s = patchSurveyDocument(s, { datum: { originNote: 'eixo da coluna' } });
  const secondStamp = activeSurveyProject(s).intervention.staleAt;
  assert.notEqual(secondStamp, firstStamp);
  assert.ok(secondStamp >= s.measures[plumbId].updatedAt);
  assert.equal(projectSteps(s).find((step) => step.id === plumbId).stale, true);
  assert.equal(projectSteps(s).find((step) => step.id === widthId).stale, false);
  assert.equal(s.measures[plumbId].asBuiltMm, 4);
  assert.equal(s.measures[widthId].asBuiltMm, 1500);
});

test('faixa de largura e de altura guardam a posição real da estação', () => {
  let s = applyIntervention(wall(), {
    placement: 'overlay',
    installMethod: 'adjustable',
    electrical: 'no',
    components: [
      {
        id: 'panel',
        role: 'panel',
        support: 'wall',
        edges: { left: 'near', right: 'near', top: 'fit', base: 'unknown' },
      },
    ],
    baseboard: { present: 'no', action: null, interference: 'no' },
  });
  const width = projectSteps(s).find((step) => step.id.endsWith('::width_2'));
  const height = projectSteps(s).find((step) => step.id.endsWith('::height_2'));
  assert.equal(width.required, true);
  assert.equal(height.required, true);
  assert.equal(width.station.axis, 'height');
  assert.equal(width.station.mm, null);
  assert.equal(height.station.axis, 'horizontal');
  assert.equal(height.station.mm, null);
  s = recordTripleMeasure(s, width.id, 2398, 2398, 2398, '', undefined, { stationMm: 812 }).session;
  s = recordTripleMeasure(s, height.id, 2400, 2400, 2400, '', undefined, {
    stationMm: 640,
  }).session;
  s = recordTripleMeasure(s, width.id, 2399, 2399, 2399).session;
  const hydrated = hydrateSession(s);
  assert.equal(hydrated.measures[width.id].asBuiltMm, 2399);
  assert.equal(hydrated.measures[width.id].stationMm, 812);
  assert.equal(hydrated.measures[height.id].asBuiltMm, 2400);
  assert.equal(hydrated.measures[height.id].stationMm, 640);
  const again = projectSteps(hydrated);
  assert.equal(again.find((step) => step.id === width.id).station.mm, 812);
  assert.equal(again.find((step) => step.id === width.id).station.axis, 'height');
  assert.equal(again.find((step) => step.id === height.id).station.mm, 640);
  assert.equal(again.find((step) => step.id === height.id).station.axis, 'horizontal');
});

function stationFieldShown(session, stepId) {
  const host = {
    classList: { add() {}, remove() {}, toggle() {} },
    innerHTML: '',
  };
  const step = projectSteps(session).find((item) => item.id === stepId);
  renderMeasureTradeExtras(
    (id) => (id === 'measure-trade-extras' ? host : null),
    session,
    step,
    session.measures[stepId]
  );
  const match = host.innerHTML.match(/id="station-mm"[^>]*value="([^"]*)"/);
  assert.ok(match, host.innerHTML);
  return { value: match[1], html: host.innerHTML };
}

test('estação em centímetros sobrevive à segunda gravação do formulário', () => {
  let s = setSessionSettings(
    applyIntervention(wall(), {
      placement: 'overlay',
      installMethod: 'adjustable',
      electrical: 'no',
      components: [{ id: 'panel', role: 'panel', support: 'wall', edges: free }],
      baseboard: { present: 'no', action: null, interference: 'no' },
    }),
    { unit: 'cm' }
  );
  const width = projectSteps(s).find((step) => step.id.endsWith('::width_1'));
  s = { ...s, stage: 'guided_measure', currentStepId: width.id };
  const stepIndex = stepsForSession(s).findIndex((step) => step.id === width.id);
  const fields = {
    r1: { value: '140' },
    r2: { value: '140' },
    r3: { value: '140' },
    'measure-notes': { value: '' },
    'station-mm': { value: '80' },
  };
  const store = createAppStore({ session: s, stepIndex });
  const guide = createGuideMeasuresController(store, {
    persist: () => ({ ok: true }),
    $: (id) => fields[id] ?? null,
  });
  const first = guide.onSaveMeasure();
  assert.equal(first.ok, true, first.reason || first.warnings?.join(' '));
  let session = store.getState().session;
  assert.equal(session.measures[width.id].asBuiltMm, 1400);
  assert.equal(session.measures[width.id].stationMm, 800);
  const shown = stationFieldShown(session, width.id);
  assert.equal(shown.value, '80');
  assert.match(shown.html, /Altura real desta estação \(cm\) · opcional/);
  assert.match(shown.html, /aria-controls="info-station-mm"/);
  assert.match(shown.html, /id="info-station-mm"/);
  assert.match(shown.html, /placeholder="ex\.: 150 \/ 15cm \(altura onde mediu\)"/);
  const heightStep = projectSteps(session).find((step) => step.id.endsWith('::height_1'));
  const heightShown = stationFieldShown(session, heightStep.id);
  assert.match(heightShown.html, /Posição horizontal real desta estação \(cm\) · opcional/);
  assert.match(heightShown.html, /placeholder="ex\.: 1100 \/ 110cm \(distância da esquerda\)"/);
  fields['station-mm'].value = shown.value;
  const second = guide.onSaveMeasure();
  assert.equal(second.ok, true, second.reason || second.warnings?.join(' '));
  session = store.getState().session;
  assert.equal(session.measures[width.id].stationMm, 800);
  assert.equal(session.measures[width.id].asBuiltMm, 1400);
  assert.equal(stationFieldShown(session, width.id).value, '80');
  fields['station-mm'].value = '81,2';
  const comma = guide.onSaveMeasure();
  assert.equal(comma.ok, true);
  session = store.getState().session;
  assert.equal(session.measures[width.id].stationMm, 812);
  const commaShown = stationFieldShown(session, width.id);
  assert.equal(commaShown.value, '81,2');
  fields['station-mm'].value = commaShown.value;
  guide.onSaveMeasure();
  assert.equal(store.getState().session.measures[width.id].stationMm, 812);
});

test('pontos elétricos afetados são uma coleta que se conclui', () => {
  let s = applyIntervention(wall(), {
    placement: 'overlay',
    installMethod: 'adjustable',
    electrical: 'yes',
    components: [{ id: 'panel', role: 'panel', support: 'wall', edges: free }],
    baseboard: { present: 'no', action: null, interference: 'no' },
  });
  const steps = projectSteps(s);
  const electrical = steps.filter((step) => /electrical_/.test(step.id));
  assert.equal(electrical.length, 5);
  const open = evaluateIntervention(activeSurveyProject(s), s.measures);
  assert.equal(open.decisions.electrical_points.resolvedRequirement, 'required');
  assert.equal(open.decisions.electrical_points.blocksConclusion, true);
  assert.equal(open.allowsTechnicalConclusion, false);
  assert.match(open.scopeQuestion, /posição horizontal \(X\) e altura/);
  const position = steps.find((step) => step.id.endsWith('::electrical_position'));
  const heightStep = steps.find((step) => step.id.endsWith('::electrical_height'));
  const plate = steps.find((step) => step.id.endsWith('::electrical_plate'));
  const plateHeight = steps.find((step) => step.id.endsWith('::electrical_plate_height'));
  const fn = steps.find((step) => step.id.endsWith('::electrical_function'));
  assert.equal(position.required, true);
  assert.equal(heightStep.required, true);
  assert.equal(plate.required, false);
  assert.equal(plate.resolvedRequirement, 'bonus');
  assert.equal(plateHeight.required, false);
  assert.equal(plateHeight.resolvedRequirement, 'bonus');
  assert.equal(fn.required, false);
  assert.equal(fn.resolvedRequirement, 'recommended');
  assert.equal(position.station, null);
  const onlyX = recordTripleMeasure(s, position.id, 420, 420, 420).session;
  assert.equal(
    evaluateIntervention(activeSurveyProject(onlyX), onlyX.measures).allowsTechnicalConclusion,
    false
  );
  // Compatibilidade legada: stationMm gravado na v2.1.4 satisfaz Y do ponto 1
  const legacyWithStation = recordTripleMeasure(s, position.id, 420, 420, 420, '', undefined, {
    stationMm: 1100,
  }).session;
  assert.equal(
    evaluateIntervention(activeSurveyProject(legacyWithStation), legacyWithStation.measures)
      .allowsTechnicalConclusion,
    true
  );
  // Caminho canônico v2.1.5: X + Y em tripla leitura própria
  s = recordTripleMeasure(onlyX, heightStep.id, 1100, 1100, 1100).session;
  const posDone = evaluateIntervention(activeSurveyProject(s), s.measures);
  assert.equal(posDone.allowsTechnicalConclusion, true);
  s = recordTripleMeasure(s, plate.id, 0, 0, 0).session;
  s = recordPointFunction(s, fn.id, 'unidentified').session;
  const hydrated = hydrateSession(s);
  assert.equal(hydrated.measures[position.id].asBuiltMm, 420);
  assert.equal(hydrated.measures[heightStep.id].asBuiltMm, 1100);
  assert.equal(hydrated.measures[plate.id].asBuiltMm, 0);
  assert.equal(hydrated.measures[fn.id].pointFunction, 'unidentified');
  assert.equal(hydrated.measures[fn.id].asBuiltMm, null);
  assert.equal(hydrated.measures[fn.id].status, 'ok');
  const ready = evaluateIntervention(activeSurveyProject(hydrated), hydrated.measures);
  assert.equal(ready.decisions.electrical_points.blocksConclusion, false);
  assert.equal(ready.scopeQuestion, null);
  assert.equal(ready.allowsTechnicalConclusion, true);
  assert.equal(ready.fabricationRelease, false);
  const blocked = markMeasureAbsent(hydrated, position.id, 'não se aplica');
  assert.equal(
    evaluateIntervention(activeSurveyProject(blocked), blocked.measures).allowsTechnicalConclusion,
    false
  );
});

test('coluna até o encontro superior exige alturas sem forçar o topo do painel', () => {
  const draft = scopeControlsToIntervention({
    placement: 'overlay',
    sides: 'free',
    top: 'free',
    support: 'wall',
    column: true,
    installMethod: 'adjustable',
    electrical: 'no',
    baseboardPresent: 'no',
    baseboardInterference: 'no',
  });
  assert.equal(draft.components.find((item) => item.role === 'panel').edges.top, 'free');
  assert.equal(draft.components.find((item) => item.role === 'column').edges.top, 'fit');
  const s = applyIntervention(wall(), draft);
  const steps = projectSteps(s);
  assert.equal(steps.find((step) => step.id.endsWith('::height_1')).required, true);
  assert.equal(steps.find((step) => step.id.endsWith('::height_2')).required, true);
  assert.equal(steps.find((step) => step.id.endsWith('::height_3')).required, false);
  const saved = activeSurveyProject(s).intervention.components;
  assert.equal(saved.find((item) => item.id === 'main').edges.top, 'free');
  assert.equal(saved.find((item) => item.id === 'column').edges.top, 'fit');
});

test('leitura desatualizada não é OK e não se aplica crítico não conta como feito', () => {
  let s = applyIntervention(wall(), {
    placement: 'overlay',
    installMethod: 'adjustable',
    electrical: 'no',
    components: [{ id: 'panel', role: 'panel', support: 'wall', edges: free }],
    baseboard: { present: 'yes', action: 'keep', interference: 'yes' },
  });
  const surfaceId = projectSteps(s).find((step) => step.id.endsWith('::surface_regularity')).id;
  const boardId = projectSteps(s).find((step) => step.id.endsWith('::baseboard_height')).id;
  s = recordTripleMeasure(s, surfaceId, 2, 2, 2).session;
  s = applyIntervention(s, { installMethod: 'glue' });
  const surface = projectSteps(s).find((step) => step.id === surfaceId);
  assert.equal(surface.stale, true);
  assert.notEqual(collectionPresentation(surface, 'ok').kind, 'ok');
  assert.equal(collectionPresentation(surface, 'ok').label, 'Desatualizada');
  assert.equal(collectionCountsAsDone(surface, 'ok'), false);
  const trade = buildTradeCompleteness(s);
  assert.equal(trade.items.find((item) => item.id === surfaceId).ok, false);
  const board = projectSteps(s).find((step) => step.id === boardId);
  assert.equal(board.blocksNa, true);
  assert.notEqual(collectionPresentation(board, 'absent').kind, 'absent');
  assert.equal(collectionCountsAsDone(board, 'absent'), false);
  s = markMeasureAbsent(s, boardId, 'marquei não se aplica');
  assert.equal(buildTradeCompleteness(s).items.find((item) => item.id === boardId).ok, false);
  assert.equal(measureProgressForSession(s).na, 0);
  const progress = measureProgressForSession(s);
  assert.equal(progress.measured, 0);
});
