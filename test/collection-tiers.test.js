import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSession,
  hydrateSession,
  markMeasureAbsent,
  recordTripleMeasure,
  setGuideViewMode,
} from '../js/domain/session.js';
import {
  activeSurveyProject,
  addSurveyProject,
  adjustFocusedProjectCount,
  applyIntervention,
  applyInterventionPreset,
  INTERVENTION_PRESETS,
  listFocusedProjectFrontElements,
  projectFieldTier,
  projectSteps,
  updateSurveyProject,
} from '../js/domain/surveyProjects.js';
import {
  collectionPresentation,
  evaluateIntervention,
  stepCollectionTier,
} from '../js/domain/interventionChecklist.js';
import { measureProgressForSession, stepsForSession } from '../js/app/sessionHelpers.js';
import { formatGuideProgress } from '../js/domain/i18n.js';
import { focusedProWallHtml } from '../js/ui/focusedProWallView.js';
import { addProWall, stepsFromProSequence } from '../js/domain/proSequence.js';
import { createAppStore } from '../js/app/store.js';
import { createProSequenceController } from '../js/app/controllers/proSequenceController.js';
import { createGuideMeasuresController } from '../js/app/controllers/guideMeasuresController.js';
import { generateCatalogWallElevationSvg } from '../js/domain/proElevationView.js';
import { getMeasureRole } from '../js/domain/dimensions.js';

const escapeHtml = (value) =>
  String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

test('Painel TV Suíte (revestimento MDF + TV): só exige larguras/alturas úteis e coordenadas X/Y elétricas', () => {
  let s = addSurveyProject(createSession({ profileId: 'living' }), {
    name: 'Painel TV Suíte',
    kind: 'wall',
  });
  s = applyInterventionPreset(s, 'tv_panel');
  const steps = projectSteps(s);
  const byField = (suffix) => steps.find((step) => step.id.endsWith(`::${suffix}`));

  // Obrigatórias: 2 larguras + 2 alturas + posição elétrica (X) + altura elétrica (Y) = 6 pontos
  const requiredKeys = steps.filter((step) => step.required).map((step) => step.id.split('::')[1]);
  assert.deepEqual(requiredKeys, [
    'width_1',
    'width_2',
    'height_1',
    'height_2',
    'electrical_position',
    'electrical_height',
  ]);

  // Recomendadas: função elétrica e espaço à frente
  for (const key of ['electrical_function', 'clearance_front']) {
    assert.equal(stepCollectionTier(byField(key)), 'recommended', key);
    assert.equal(collectionPresentation(byField(key), 'missing').label, 'Recomendável', key);
  }

  // Opcionais (NT-ASB-ENG-2026-12-01 RN-01): diagonais, prumo, regularidade e nível dos apoios
  for (const key of ['diagonal_a', 'diagonal_b', 'plumb', 'surface_regularity', 'support_level']) {
    assert.equal(stepCollectionTier(byField(key)), 'optional', key);
    assert.equal(collectionPresentation(byField(key), 'missing').label, 'Opcional', key);
  }

  // Bônus / Extras: 3ª estação, largura e altura do espelho elétrico e grade 3×3
  for (const key of [
    'width_3',
    'height_3',
    'electrical_plate',
    'electrical_plate_height',
    'flatness_1',
    'flatness_9',
  ]) {
    assert.equal(stepCollectionTier(byField(key)), 'bonus', key);
    assert.equal(collectionPresentation(byField(key), 'missing').label, 'Bônus', key);
  }

  // Dispensadas: rodapé sem interferência e profundidades de vão
  for (const key of ['baseboard_height', 'baseboard_depth', 'back_depth_lower_left']) {
    assert.equal(stepCollectionTier(byField(key)), 'not_applicable', key);
    assert.equal(collectionPresentation(byField(key), 'missing').label, 'Dispensado', key);
  }

  // Reproduz as 6 medidas do print do usuário (width_1..3 e height_1..3)
  for (const [key, mm] of [
    ['width_1', 2420],
    ['width_2', 2425],
    ['width_3', 2432],
    ['height_1', 2547],
    ['height_2', 2540],
    ['height_3', 2531],
  ]) {
    s = recordTripleMeasure(s, byField(key).id, mm, mm, mm).session;
  }

  const progress = measureProgressForSession(s);
  assert.equal(progress.measured, 4);
  assert.equal(progress.total, 6);
  assert.equal(progress.extraDone, 2);
  assert.equal(progress.projectObjective, 'Parede ou trecho');

  const labelPt = formatGuideProgress(progress, 'pt-BR');
  assert.equal(labelPt, 'Concluídos 4 de 6 · +2 rec./bônus · projeto Parede ou trecho');
  const labelEn = formatGuideProgress(progress, 'en-US');
  assert.equal(labelEn, 'Completed 4 of 6 · +2 rec./bonus · project Wall or section');

  const html = focusedProWallHtml({
    session: s,
    $: () => null,
    escapeHtml,
    fmt: (mm) => `${mm} mm`,
    onOpenMeasure() {},
    onReview() {},
  });
  assert.match(html, /4 de 6 obrigatórias concluídas · \+2 recomendadas\/bônus/);
  assert.match(html, /data-focused-wall-preset="tv_panel"/);
  assert.match(html, /data-focused-wall-count="electrical"/);
  assert.match(html, /data-focused-wall-count="obstacle"/);

  // Trocar preset para painel piso-teto (cobrindo rodapé) preserva milímetros e ativa rodapé (8 obrigatórias)
  const floorPanel = applyInterventionPreset(s, 'tv_panel_baseboard');
  assert.equal(floorPanel.measures[byField('width_1').id].asBuiltMm, 2420);
  assert.equal(floorPanel.measures[byField('height_3').id].asBuiltMm, 2531);
  assert.equal(projectSteps(floorPanel).filter((step) => step.required).length, 8);
});

test('presets cobrem colagem direta, armário no piso e nicho embutido com regras coerentes', () => {
  assert.equal(INTERVENTION_PRESETS.length, 5);

  // Colagem direta exige surface_regularity como obrigatória
  let glued = addSurveyProject(createSession(), { name: 'Revestimento colado', kind: 'wall' });
  glued = applyIntervention(glued, {
    placement: 'overlay',
    installMethod: 'glue',
    electrical: 'no',
    components: [
      {
        id: 'main',
        role: 'panel',
        support: 'floor',
        edges: { left: 'near', right: 'near', top: 'near', base: 'near' },
      },
    ],
    baseboard: { present: 'no', action: null, interference: 'no' },
  });
  const gluedSteps = projectSteps(glued);
  assert.equal(gluedSteps.find((st) => st.id.endsWith('::surface_regularity')).required, false);
  assert.equal(
    gluedSteps.find((st) => st.id.endsWith('::surface_regularity')).resolvedRequirement,
    'optional'
  );
  // RN-01: support_level e plumb são sempre opcionais em todos os perfis/presets
  assert.equal(
    gluedSteps.find((st) => st.id.endsWith('::support_level')).resolvedRequirement,
    'optional'
  );

  // Armário profundo no piso exige clearance_front; support_level e plumb permanecem opcionais (RN-01)
  const cab = applyInterventionPreset(
    addSurveyProject(createSession(), { name: 'Estante', kind: 'wall' }),
    'wall_cabinet'
  );
  const cabSteps = projectSteps(cab);
  assert.equal(cabSteps.find((st) => st.id.endsWith('::support_level')).required, false);
  assert.equal(cabSteps.find((st) => st.id.endsWith('::clearance_front')).required, true);
  assert.equal(cabSteps.find((st) => st.id.endsWith('::plumb')).required, false);

  // Vão / nicho exige back_depth_* e plumb
  const niche = applyInterventionPreset(
    addSurveyProject(createSession(), { name: 'Nicho suíte', kind: 'niche' }),
    'built_in_niche'
  );
  const nicheSteps = projectSteps(niche);
  assert.equal(nicheSteps.filter((st) => /back_depth_/.test(st.id) && st.required).length, 6);
  assert.equal(nicheSteps.filter((st) => /::depth_[12]$/.test(st.id) && st.required).length, 2);
  assert.equal(nicheSteps.find((st) => st.id.endsWith('::depth_3')).resolvedRequirement, 'bonus');
});

test('pia, cortina e persiana separam Obrigatórias, Recomendadas e Bônus', () => {
  // Pia: 14 obrigatórias (vão + pedra + cuba + sifão), tubulações/apoio recomendadas, polilinha/3ª estação bônus
  const sink = addSurveyProject(createSession(), { name: 'Gabinete cozinha', kind: 'sink' });
  const sinkSteps = projectSteps(sink);
  assert.equal(sinkSteps.filter((st) => st.required).length, 14);
  assert.equal(projectFieldTier('pipe_x', activeSurveyProject(sink)), 'recommended');
  assert.equal(projectFieldTier('support_x', activeSurveyProject(sink)), 'recommended');
  assert.equal(projectFieldTier('height_2', activeSurveyProject(sink)), 'bonus');
  assert.equal(projectFieldTier('pipe_pt_1_x', activeSurveyProject(sink)), 'bonus');

  // Cortina sem cortineiro (openingCount padrão = 1 janela): larguras/alturas 1..2, clearance e vão 1 (x/y/w/h) obrigatórias; rail_height, recolhimento e projeção do vão recomendáveis
  const curtain = updateSurveyProject(
    addSurveyProject(createSession(), { name: 'Cortina sala', kind: 'curtain' }),
    { ceiling: 'none' }
  );
  const curtainReq = projectSteps(curtain)
    .filter((st) => st.required)
    .map((st) => st.id.split('::')[1]);
  assert.deepEqual(curtainReq, [
    'width_1',
    'width_2',
    'height_1',
    'height_2',
    'clearance',
    'opening_1_x',
    'opening_1_y',
    'opening_1_width',
    'opening_1_height',
  ]);
  assert.equal(
    projectFieldTier('opening_1_projection', activeSurveyProject(curtain)),
    'recommended'
  );
  assert.equal(projectFieldTier('rail_height', activeSurveyProject(curtain)), 'recommended');
  assert.equal(projectFieldTier('retraction_left', activeSurveyProject(curtain)), 'recommended');
  assert.equal(projectFieldTier('baseboard_height', activeSurveyProject(curtain)), 'bonus');

  // Persiana dentro do vão vs fora do vão (com openingCount: 0 para testar só os campos próprios da persiana)
  const blindInside = updateSurveyProject(
    addSurveyProject(createSession(), { name: 'Persiana vão', kind: 'blind' }),
    { ceiling: 'none', mounting: 'inside', openingCount: 0 }
  );
  assert.deepEqual(
    projectSteps(blindInside)
      .filter((st) => st.required)
      .map((st) => st.id.split('::')[1]),
    ['width_1', 'width_2', 'height_1', 'height_2', 'depth_1', 'depth_2']
  );
  const blindOutside = updateSurveyProject(blindInside, { mounting: 'outside' });
  assert.deepEqual(
    projectSteps(blindOutside)
      .filter((st) => st.required)
      .map((st) => st.id.split('::')[1]),
    ['width_1', 'width_2', 'height_1', 'height_2', 'clearance']
  );
  assert.equal(projectFieldTier('retraction_left', activeSurveyProject(blindOutside)), 'bonus');
});

test('Modo Profissional: cantos inferiores do rebaixo são bônus (required: false) e quadro elétrico mantém Z/tamanho obrigatórios', () => {
  let s = setGuideViewMode(createSession({ profileId: 'essential' }), 'pro');
  s = addProWall(s).session;
  const store = createAppStore({ session: s });
  const c = createProSequenceController(store, {
    persist: () => ({ ok: true }),
    openGuideAtStepId: () => ({ ok: true }),
  });
  const res = c.onToggleWallDetail('prow_1', 'ceilingDrop', true);
  assert.equal(res.ok, true);
  const dropSteps = stepsFromProSequence(store.getState().session);
  const corner1 = dropSteps.find((st) => st.id === 'pro_wall_1_ceiling_drop_underside_corner_1');
  assert.equal(corner1?.required, false);
  assert.equal(stepCollectionTier(corner1), 'bonus');

  // Quadro elétrico (volumétrico, point === false) mantém dimensões e Z obrigatórias
  c.onHostWallChosen('electrical_panel', 'prow_1');
  const panelSteps = stepsFromProSequence(store.getState().session);
  assert.equal(
    panelSteps.find((st) => st.id === 'pro_electrical_panel_1_position_z')?.required,
    true
  );
  assert.equal(panelSteps.find((st) => st.id === 'pro_electrical_panel_1_width')?.required, true);
});

test('múltiplos pontos elétricos (X + Y) e obstáculos preservam leituras v2.1.4 e desenham vista frontal', () => {
  // Simula o cenário real de campo da v2.1.4 (510 mm em electrical_position, 75 mm em electrical_plate, rodapé 70/12 mm)
  let s = addSurveyProject(createSession({ profileId: 'living' }), {
    name: 'Painel TV Suíte',
    kind: 'wall',
  });
  s = applyInterventionPreset(s, 'tv_panel_baseboard');
  const findStep = (session, suffix) =>
    projectSteps(session).find((step) => step.id.endsWith(`::${suffix}`));

  for (const [key, mm] of [
    ['width_1', 2420],
    ['width_2', 2425],
    ['height_1', 2547],
    ['height_2', 2540],
    ['baseboard_height', 70],
    ['baseboard_depth', 12],
    ['electrical_position', 510],
    ['electrical_plate', 75],
  ]) {
    s = recordTripleMeasure(s, findStep(s, key).id, mm, mm, mm).session;
  }
  s = hydrateSession(s);
  assert.equal(s.measures[findStep(s, 'electrical_position').id].asBuiltMm, 510);
  assert.equal(s.measures[findStep(s, 'electrical_plate').id].asBuiltMm, 75);

  // Adiciona o 2º ponto elétrico (foto real com 2 espelhos lado a lado) sem perder os 510 mm / 75 mm do 1º
  s = adjustFocusedProjectCount(s, 'electrical', 1);
  assert.equal(activeSurveyProject(s).electricalCount, 2);
  assert.equal(s.measures[findStep(s, 'electrical_position').id].asBuiltMm, 510);
  assert.ok(findStep(s, 'electrical_2_position'));
  assert.ok(findStep(s, 'electrical_2_height'));
  assert.equal(findStep(s, 'electrical_2_function').unit, '');

  // Papéis de eixo explícitos (X, Y a partir do NPA, Z)
  assert.equal(getMeasureRole(findStep(s, 'electrical_2_position').id).axis, 'X');
  assert.deepEqual(
    {
      axis: getMeasureRole(findStep(s, 'electrical_height').id).axis,
      fromNPA: getMeasureRole(findStep(s, 'electrical_height').id).fromNPA,
    },
    { axis: 'Y', fromNPA: true }
  );

  // Enquanto faltam Y1, X2 e Y2, a conclusão técnica permanece pendente
  assert.equal(
    evaluateIntervention(activeSurveyProject(s), s.measures).blocksConclusion,
    undefined
  );
  assert.equal(
    evaluateIntervention(activeSurveyProject(s), s.measures).allowsTechnicalConclusion,
    false
  );

  // Registra Y do ponto 1 (300 mm) e X/Y do ponto 2 (820 mm / 300 mm)
  s = recordTripleMeasure(s, findStep(s, 'electrical_height').id, 300, 300, 300).session;
  s = recordTripleMeasure(s, findStep(s, 'electrical_2_position').id, 820, 820, 820).session;
  s = recordTripleMeasure(s, findStep(s, 'electrical_2_height').id, 300, 300, 300).session;
  assert.equal(
    evaluateIntervention(activeSurveyProject(s), s.measures).allowsTechnicalConclusion,
    true
  );

  // Grava função do 2º ponto pelo controller sem precisar de leituras em mm
  const fn2Step = findStep(s, 'electrical_2_function');
  s = { ...s, stage: 'guided_measure', currentStepId: fn2Step.id };
  const fnIndex = stepsForSession(s).findIndex((st) => st.id === fn2Step.id);
  const store = createAppStore({ session: s, stepIndex: fnIndex });
  const dom = {
    'guide-step-view': { dataset: { sessionId: s.id, measureId: fn2Step.id } },
    'point-function': { value: 'known' },
    'point-function-label': { value: 'Antena / TV' },
    'measure-notes': { value: '' },
  };
  const ctrl = createGuideMeasuresController(store, {
    persist: () => ({ ok: true }),
    $: (id) => dom[id] ?? null,
  });
  const savedFn = ctrl.onSaveMeasure();
  assert.equal(savedFn.ok, true);
  s = store.getState().session;
  assert.equal(s.measures[fn2Step.id].pointFunction, 'Antena / TV');

  // Adiciona 1 obstáculo na parede (ex.: split/caixa de passagem), coleta X/Y/W/H/Z e confere preservação ao ocultar
  s = adjustFocusedProjectCount(s, 'obstacle', 1);
  assert.equal(activeSurveyProject(s).obstacleCount, 1);
  assert.equal(getMeasureRole(findStep(s, 'obstacle_1_y').id).fromNPA, true);
  assert.equal(getMeasureRole(findStep(s, 'obstacle_1_projection').id).axis, 'Z');
  for (const [key, mm] of [
    ['obstacle_1_x', 1500],
    ['obstacle_1_y', 2100],
    ['obstacle_1_width', 800],
    ['obstacle_1_height', 280],
    ['obstacle_1_projection', 210],
  ]) {
    s = recordTripleMeasure(s, findStep(s, key).id, mm, mm, mm).session;
  }

  const frontElements = listFocusedProjectFrontElements(s);
  assert.equal(frontElements.baseboardHeightMm, 70);
  assert.equal(frontElements.electricalPoints.length, 2);
  assert.equal(frontElements.obstacles.length, 1);
  const svg = generateCatalogWallElevationSvg({ n: 1, mm: 2420, label: 'Painel TV Suíte' }, 2540, {
    elements: frontElements,
  });
  assert.match(svg, /data-front-baseboard="1"/);
  assert.match(svg, /data-front-electrical="1"/);
  assert.match(svg, /data-front-electrical="2"/);
  assert.match(svg, /data-front-obstacle="1"/);

  // Ocultar o obstáculo não apaga os milímetros já coletados
  const obsXId = findStep(s, 'obstacle_1_x').id;
  const hiddenObs = adjustFocusedProjectCount(s, 'obstacle', -1);
  assert.equal(activeSurveyProject(hiddenObs).obstacleCount, 0);
  assert.equal(hiddenObs.measures[obsXId].asBuiltMm, 1500);
});

test('altura elétrica explícita prevalece sobre a estação Y histórica na conclusão e no frontal', () => {
  let session = applyInterventionPreset(
    addSurveyProject(createSession({ profileId: 'living' }), { kind: 'wall', name: 'Painel TV' }),
    'tv_panel'
  );
  const steps = projectSteps(session);
  const id = (key) => steps.find((step) => step.id.endsWith(`::${key}`)).id;
  for (const [key, mm] of [
    ['width_1', 2400],
    ['width_2', 2400],
    ['height_1', 2500],
    ['height_2', 2500],
    ['electrical_position', 510],
  ]) {
    session = recordTripleMeasure(
      session,
      id(key),
      mm,
      mm,
      mm,
      '',
      undefined,
      key === 'electrical_position' ? { stationMm: 300 } : {}
    ).session;
  }
  const drawn = (s) => listFocusedProjectFrontElements(s).electricalPoints;
  const canConclude = (s) =>
    evaluateIntervention(activeSurveyProject(s), s.measures).allowsTechnicalConclusion;
  assert.equal(drawn(session)[0].yMm, 300);
  assert.equal(canConclude(session), true);

  const missingHeight = markMeasureAbsent(session, id('electrical_height'));
  assert.deepEqual(drawn(missingHeight), []);
  assert.equal(canConclude(missingHeight), false);

  const newHeight = recordTripleMeasure(session, id('electrical_height'), 450, 450, 450).session;
  assert.equal(drawn(newHeight)[0].yMm, 450);
  assert.equal(canConclude(newHeight), true);
});
