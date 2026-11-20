/**
 * js/app/sessionHelpers.js — funil único stepsForSession/measureStepsForSession
 * em modo Profissional: substitui a fatia posicional do catálogo estático
 * (paredes/larguras/portas/janelas/nichos/cortinas) pelas etapas derivadas
 * de session.proSequence, mantendo o resto do catálogo (fotos, segurança,
 * MEP solto, pilar, acabamentos, extras) intacto — é o que faz
 * export/progresso/checklist "enxergarem" o Modo Profissional sem precisar
 * de consciência de modo espalhada por esses módulos.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSession, recordTripleMeasure, setGuideViewMode } from '../js/domain/session.js';
import {
  stepsForSession,
  measureStepsForSession,
  measureProgressForSession,
} from '../js/app/sessionHelpers.js';
import { buildFullMeasureChecklist } from '../js/domain/session.js';
import {
  addProWall,
  addProOpening,
  toggleProWallDetail,
  PRO_GLOBAL_CEILING_HEIGHT_ID,
  isProSequenceItemStepId,
  PRO_EXCLUDED_COUNT_KEYS,
} from '../js/domain/proSequence.js';

describe('stepsForSession — sessão nova sem catálogo posicional vazio', () => {
  it('não lista parede do catálogo ainda sem leitura e não cria percurso', () => {
    const s = createSession({ profileId: 'essential' });
    const steps = stepsForSession(s);
    assert.equal(s.guideViewMode, 'pro');
    assert.ok(!steps.some((st) => st.id === 'wall_1_length'));
    assert.deepEqual(s.proSequence, []);
  });

  it('leitura antiga de parede permanece quando não há percurso', () => {
    let s = createSession({ profileId: 'essential' });
    s = recordTripleMeasure(s, 'wall_1_length', 3200, 3200, 3200).session;
    s = { ...s, proSequence: [] };
    const steps = stepsForSession(s);
    assert.ok(steps.some((st) => st.id === 'wall_1_length'));
    assert.equal(s.proSequence.length, 0);
  });
});

describe('stepsForSession — Modo Profissional', () => {
  it('exclui ids posicionais do catálogo estático (wall_/width_/door_/window_/niche_/curtain_/ceiling_corner_)', () => {
    let s = createSession({ profileId: 'generic' });
    s = setGuideViewMode(s, 'pro');
    const steps = stepsForSession(s);
    assert.ok(!steps.some((st) => /^wall_\d+_/.test(st.id)));
    assert.ok(!steps.some((st) => /^width_\d+$/.test(st.id)));
    assert.ok(!steps.some((st) => /^door_\d+_/.test(st.id)));
    assert.ok(!steps.some((st) => /^window_\d+_/.test(st.id)));
    assert.ok(!steps.some((st) => /^niche_\d+_/.test(st.id)));
    assert.ok(!steps.some((st) => /^curtain_\d+_/.test(st.id)));
    assert.ok(!steps.some((st) => /^ceiling_corner_\d+$/.test(st.id)));
    assert.ok(!steps.some((st) => /^ceiling_wall_mid_/.test(st.id)));
    assert.ok(!steps.some((st) => /^baseboard_/.test(st.id)));
  });

  it('mantém pilar (não gerenciado pela sequência) vindo do catálogo normal', () => {
    // kitchen_service liga o módulo "pillar" por padrão (generic não liga).
    let s = createSession({ profileId: 'kitchen_service' });
    s = setGuideViewMode(s, 'pro');
    const steps = stepsForSession(s);
    assert.ok(
      steps.some((st) => /^pillar_1_/.test(st.id)),
      'pilar deve continuar vindo do catálogo em modo pro'
    );
  });

  it('mantém módulos não-posicionais (fotos/segurança/MEP/acabamentos) intactos', () => {
    let s = createSession({ profileId: 'generic' });
    s = setGuideViewMode(s, 'pro');
    const steps = stepsForSession(s);
    assert.ok(steps.some((st) => st.section === 'Segurança'));
    assert.ok(steps.some((st) => /^outlet_1_/.test(st.id)));
  });

  it('sempre inclui o pé-direito padrão global, mesmo sem nenhuma parede inserida', () => {
    let s = createSession({ profileId: 'essential' });
    s = setGuideViewMode(s, 'pro');
    const steps = stepsForSession(s);
    assert.ok(steps.some((st) => st.id === PRO_GLOBAL_CEILING_HEIGHT_ID));
  });

  // Achados P1-1/P1-2/P1-3 da auditoria de UX: soleira ficava órfã (sem UI
  // pra desligar, já que o módulo "door" some do intake em modo pro),
  // "Pé-direito — centro do ambiente" duplicava o pé-direito padrão do
  // modo, e "Diagonal do ambiente" pressupõe retângulo (sem sentido no
  // percurso livre, onde o desvio de fechamento já cumpre esse papel).
  it('exclui soleira (threshold_*), pé-direito central (ceiling_center) e diagonais (diagonal_*)', () => {
    let s = createSession({ profileId: 'essential' }); // essential liga o módulo "door", dono da soleira
    s = setGuideViewMode(s, 'pro');
    const steps = stepsForSession(s);
    assert.ok(!steps.some((st) => /^threshold_\d+_/.test(st.id)));
    assert.ok(!steps.some((st) => st.id === 'ceiling_center'));
    assert.ok(!steps.some((st) => /^diagonal_\d+$/.test(st.id)));
  });

  it('soleira, centro e diagonal sem leitura não entram na sessão nova', () => {
    const s = createSession({ profileId: 'essential' });
    const steps = stepsForSession(s);
    assert.ok(!steps.some((st) => /^threshold_1_/.test(st.id)));
    assert.ok(!steps.some((st) => st.id === 'ceiling_center'));
    assert.ok(!steps.some((st) => st.id === 'diagonal_1'));
    assert.ok(!steps.some((st) => st.id === 'diagonal_2'));
  });

  it('inclui uma etapa pro_wall_N_length por parede inserida, na ordem', () => {
    let s = createSession({ profileId: 'essential' });
    s = setGuideViewMode(s, 'pro');
    s = addProWall(s).session;
    s = addProWall(s).session;
    s = addProWall(s).session;
    const steps = stepsForSession(s);
    const wallSteps = steps.filter((st) => /^pro_wall_\d+_length$/.test(st.id));
    assert.deepEqual(
      wallSteps.map((st) => st.id),
      ['pro_wall_1_length', 'pro_wall_2_length', 'pro_wall_3_length']
    );
  });

  it('sub-detalhes de parede (pé-direito próprio/rebaixo/prumo) só aparecem quando ligados', () => {
    let s = createSession({ profileId: 'essential' });
    s = setGuideViewMode(s, 'pro');
    const wall = addProWall(s);
    s = wall.session;
    let steps = stepsForSession(s);
    assert.ok(!steps.some((st) => st.id === `pro_wall_1_height`));
    s = toggleProWallDetail(s, wall.item.id, 'height', true);
    s = toggleProWallDetail(s, wall.item.id, 'ceilingDrop', true);
    steps = stepsForSession(s);
    assert.ok(steps.some((st) => st.id === 'pro_wall_1_height'));
    assert.ok(steps.some((st) => st.id === 'pro_wall_1_ceiling_drop_start'));
    assert.ok(steps.some((st) => st.id === 'pro_wall_1_ceiling_drop_end'));
    assert.ok(steps.some((st) => st.id === 'pro_wall_1_ceiling_drop_depth'));
  });

  it('abertura hospedada gera etapa de posição + dims do catálogo, sem a dimensão de posição antiga', () => {
    let s = createSession({ profileId: 'essential' });
    s = setGuideViewMode(s, 'pro');
    const wall = addProWall(s);
    s = wall.session;
    const door = addProOpening(s, 'door', wall.item.id);
    s = door.session;
    const steps = stepsForSession(s);
    assert.ok(steps.some((st) => st.id === door.item.offsetMeasureId));
    assert.ok(steps.some((st) => st.id === door.item.endOffsetMeasureId));
    assert.ok(steps.some((st) => st.id === door.item.dimMeasureIds.width));
    assert.ok(steps.some((st) => st.id === door.item.dimMeasureIds.height));
    assert.ok(!steps.some((st) => st.id === door.item.dimMeasureIds.to_corner));
  });

  it('measureStepsForSession exclui dims kind:"note" (ex.: curtain notes), stepsForSession inclui', () => {
    let s = createSession({ profileId: 'essential' });
    s = setGuideViewMode(s, 'pro');
    const wall = addProWall(s);
    s = wall.session;
    const curtain = addProOpening(s, 'curtain', wall.item.id);
    s = curtain.session;
    const notesId = curtain.item.dimMeasureIds.notes;
    assert.ok(notesId);
    const all = stepsForSession(s);
    const measureOnly = measureStepsForSession(s);
    assert.ok(all.some((st) => st.id === notesId));
    assert.ok(!measureOnly.some((st) => st.id === notesId));
  });

  it('measureProgressForSession conta medidas pro_* preenchidas/pendentes corretamente', () => {
    let s = createSession({ profileId: 'essential' });
    s = setGuideViewMode(s, 'pro');
    const wall = addProWall(s);
    s = wall.session;
    const before = measureProgressForSession(s);
    assert.ok(before.total >= 1); // só o comprimento adicionado entra sem extras
    assert.equal(before.measured, 0);
    s = recordTripleMeasure(s, wall.item.lengthMeasureId, 4000, 4000, 4000).session;
    const after = measureProgressForSession(s);
    assert.equal(after.measured, before.measured + 1);
  });

  it('buildFullMeasureChecklist agrupa etapas pro_* em seções sensatas (A. Planta baixa / B. Alturas)', () => {
    let s = createSession({ profileId: 'essential' });
    s = setGuideViewMode(s, 'pro');
    const wall = addProWall(s);
    s = toggleProWallDetail(wall.session, wall.item.id, 'height', true);
    const { sections } = buildFullMeasureChecklist(s, measureStepsForSession(s));
    const sectionNames = sections.map((sec) => sec.section);
    assert.ok(sectionNames.includes('A. Planta baixa'));
    assert.ok(sectionNames.includes('B. Alturas'));
  });
});

describe('isProSequenceItemStepId / PRO_EXCLUDED_COUNT_KEYS — filtro da lista não-posicional reaproveitada', () => {
  it('ids de parede/abertura da sequência são identificados como "de item"', () => {
    assert.equal(isProSequenceItemStepId('pro_wall_3_length'), true);
    assert.equal(isProSequenceItemStepId('pro_wall_3_height'), true);
    assert.equal(isProSequenceItemStepId('pro_door_1_offset'), true);
    assert.equal(isProSequenceItemStepId('pro_window_2_width'), true);
    assert.equal(isProSequenceItemStepId('pro_niche_1_floor_height'), true);
    assert.equal(isProSequenceItemStepId('pro_curtain_1_notes'), true);
  });

  it('pé-direito padrão do ambiente NÃO é "de item" (deve continuar na lista reaproveitada)', () => {
    assert.equal(isProSequenceItemStepId(PRO_GLOBAL_CEILING_HEIGHT_ID), false);
  });

  it('PRO_EXCLUDED_COUNT_KEYS cobre exatamente os tipos que o funil já exclui de stepsForSession', () => {
    assert.deepEqual(
      [...PRO_EXCLUDED_COUNT_KEYS].sort(),
      ['baseboard', 'ceiling_drop', 'curtain', 'door', 'niche', 'wall_plumb', 'window'].sort()
    );
  });
});
