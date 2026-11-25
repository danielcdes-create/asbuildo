import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, recordTripleMeasure, setGuideViewMode } from '../js/domain/session.js';
import {
  activeSurveyProject,
  addSurveyProject,
  applyIntervention,
  applyInterventionPreset,
  INTERVENTION_PRESETS,
  projectFieldTier,
  projectSteps,
  updateSurveyProject,
} from '../js/domain/surveyProjects.js';
import { collectionPresentation, stepCollectionTier } from '../js/domain/interventionChecklist.js';
import { measureProgressForSession } from '../js/app/sessionHelpers.js';
import { formatGuideProgress } from '../js/domain/i18n.js';
import { focusedProWallHtml } from '../js/ui/focusedProWallView.js';
import { addProWall, stepsFromProSequence } from '../js/domain/proSequence.js';
import { createAppStore } from '../js/app/store.js';
import { createProSequenceController } from '../js/app/controllers/proSequenceController.js';

const escapeHtml = (value) =>
  String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

test('Painel TV Suíte (revestimento MDF + TV): só exige larguras/alturas úteis e posição elétrica', () => {
  let s = addSurveyProject(createSession({ profileId: 'living' }), {
    name: 'Painel TV Suíte',
    kind: 'wall',
  });
  s = applyInterventionPreset(s, 'tv_panel');
  const steps = projectSteps(s);
  const byField = (suffix) => steps.find((step) => step.id.endsWith(`::${suffix}`));

  // Obrigatórias: 2 larguras + 2 alturas + posição elétrica (X + estação Y) = 5 pontos
  const requiredKeys = steps.filter((step) => step.required).map((step) => step.id.split('::')[1]);
  assert.deepEqual(requiredKeys, [
    'width_1',
    'width_2',
    'height_1',
    'height_2',
    'electrical_position',
  ]);

  // Recomendadas: função elétrica, diagonais, prumo, regularidade e espaço à frente
  for (const key of [
    'electrical_function',
    'diagonal_a',
    'diagonal_b',
    'plumb',
    'surface_regularity',
    'clearance_front',
  ]) {
    assert.equal(stepCollectionTier(byField(key)), 'recommended', key);
    assert.equal(collectionPresentation(byField(key), 'missing').label, 'Recomendável', key);
  }

  // Bônus / Extras: 3ª estação, largura do espelho elétrico e grade 3×3
  for (const key of ['width_3', 'height_3', 'electrical_plate', 'flatness_1', 'flatness_9']) {
    assert.equal(stepCollectionTier(byField(key)), 'bonus', key);
    assert.equal(collectionPresentation(byField(key), 'missing').label, 'Bônus', key);
  }

  // Dispensadas: nível de apoios (suspenso na parede), rodapé sem interferência e profundidades de vão
  for (const key of [
    'support_level',
    'baseboard_height',
    'baseboard_depth',
    'back_depth_lower_left',
  ]) {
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
  assert.equal(progress.total, 5);
  assert.equal(progress.extraDone, 2);
  assert.equal(progress.projectObjective, 'Parede ou trecho');

  const labelPt = formatGuideProgress(progress, 'pt-BR');
  assert.equal(labelPt, 'Concluídos 4 de 5 · +2 rec./bônus · projeto Parede ou trecho');
  const labelEn = formatGuideProgress(progress, 'en-US');
  assert.equal(labelEn, 'Completed 4 of 5 · +2 rec./bonus · project Wall or section');

  const html = focusedProWallHtml({
    session: s,
    $: () => null,
    escapeHtml,
    fmt: (mm) => `${mm} mm`,
    onOpenMeasure() {},
    onReview() {},
  });
  assert.match(html, /4 de 5 obrigatórias concluídas · \+2 recomendadas\/bônus/);
  assert.match(html, /data-focused-wall-preset="tv_panel"/);

  // Trocar preset para painel piso-teto (cobrindo rodapé) preserva milímetros e ativa rodapé (7 obrigatórias)
  const floorPanel = applyInterventionPreset(s, 'tv_panel_baseboard');
  assert.equal(floorPanel.measures[byField('width_1').id].asBuiltMm, 2420);
  assert.equal(floorPanel.measures[byField('height_3').id].asBuiltMm, 2531);
  assert.equal(projectSteps(floorPanel).filter((step) => step.required).length, 7);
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
  assert.equal(gluedSteps.find((st) => st.id.endsWith('::surface_regularity')).required, true);
  // Painel plano mesmo encostado no piso deixa support_level como recomendável (alturas já cobrem piso-teto)
  assert.equal(
    gluedSteps.find((st) => st.id.endsWith('::support_level')).resolvedRequirement,
    'recommended'
  );

  // Armário profundo no piso exige support_level, clearance_front e plumb (topo fit)
  const cab = applyInterventionPreset(
    addSurveyProject(createSession(), { name: 'Estante', kind: 'wall' }),
    'wall_cabinet'
  );
  const cabSteps = projectSteps(cab);
  assert.equal(cabSteps.find((st) => st.id.endsWith('::support_level')).required, true);
  assert.equal(cabSteps.find((st) => st.id.endsWith('::clearance_front')).required, true);
  assert.equal(cabSteps.find((st) => st.id.endsWith('::plumb')).required, true);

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
