import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSurveyScope,
  filterStepsByScope,
  isStepActive,
  PROFILES,
  countActiveMeasures,
  setQuantity,
} from '../js/domain/profiles.js';
import { GUIDE_STEPS, getAllSteps, getMeasureSteps } from '../js/domain/guide.js';
import { createSession, setSurveyProfile, setSurveyModule } from '../js/domain/session.js';

describe('perfis e módulos — escopo genérico vs cozinha', () => {
  it('perfil generic tem menos medidas que kitchen_service', () => {
    const g = countActiveMeasures(GUIDE_STEPS, createSurveyScope('generic'));
    const k = countActiveMeasures(GUIDE_STEPS, createSurveyScope('kitchen_service'));
    assert.ok(g > 5);
    assert.ok(k > g, `cozinha (${k}) deve ter mais medidas que genérico (${g})`);
  });

  it('generic não inclui geladeira/fogão por padrão', () => {
    const scope = createSurveyScope('generic');
    assert.equal(isStepActive('fridge_1_width', scope), false);
    assert.equal(isStepActive('stove_1_width', scope), false);
    assert.equal(isStepActive('wall_1_length', scope), true);
    assert.equal(isStepActive('door_1_width', scope), true);
    assert.equal(isStepActive('floor_level_1_h1', scope), true);
    assert.equal(isStepActive('wall_plumb_1_delta_x', scope), true);
  });

  it('kitchen inclui eletros; desligar módulo remove do filtro', () => {
    let scope = createSurveyScope('kitchen_service');
    assert.equal(isStepActive('fridge_1_width', scope), true);
    scope = {
      ...scope,
      modules: { ...scope.modules, fridge: false, stove: false },
    };
    assert.equal(isStepActive('fridge_1_width', scope), false);
    assert.equal(isStepActive('counter_1_height', scope), true);
  });

  it('getAllSteps(scope) filtra a biblioteca', () => {
    const all = getAllSteps();
    const gen = getAllSteps(createSurveyScope('generic'));
    assert.ok(gen.length < all.length);
    assert.ok(gen.every((s) => isStepActive(s.id, createSurveyScope('generic'))));
  });

  it('sessão default é essential; setSurveyProfile troca', () => {
    let s = createSession();
    assert.equal(s.surveyScope.profileId, 'essential');
    const n0 = getMeasureSteps(s.surveyScope).length;
    s = setSurveyProfile(s, 'kitchen_service');
    const n1 = getMeasureSteps(s.surveyScope).length;
    assert.ok(n1 > n0);
    s = setSurveyModule(s, 'fridge', false);
    s = setSurveyModule(s, 'stove', false);
    assert.equal(s.surveyScope.modules.fridge, false);
    assert.equal(s.surveyScope.modules.stove, false);
    assert.equal(
      getAllSteps(s.surveyScope).some((x) => x.id === 'fridge_1_width'),
      false
    );
  });

  it('todos os perfis existem e têm label', () => {
    for (const id of Object.keys(PROFILES)) {
      assert.ok(PROFILES[id].label.length > 3);
    }
  });

  it('filterStepsByScope vazio se nenhum módulo (impossível — core sempre)', () => {
    const scope = createSurveyScope('generic');
    const filtered = filterStepsByScope(GUIDE_STEPS, scope);
    assert.ok(filtered.length > 0);
  });
});

// D1 (PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE.md §F5, decidido 2026-08-05):
// o perfil "Essencial (campo rápido)" pedia 9 pontos só de pé-direito
// (4 cantos + centro + 4 meios de parede) — sobre-amostragem que contradiz a
// promessa do perfil. Malha mínima: centro + 2 cantos OPOSTOS.
describe('D1 — amostragem mínima de pé-direito no perfil essencial', () => {
  const ceilingIds = (profileId) =>
    getMeasureSteps(createSurveyScope(profileId))
      .map((s) => s.id)
      .filter((id) => /^ceiling_/.test(id));

  it('essencial: só centro + cantos 1 e 3 (nenhum meio de parede)', () => {
    assert.deepEqual(ceilingIds('essential').sort(), [
      'ceiling_center',
      'ceiling_corner_1',
      'ceiling_corner_3',
    ]);
  });

  it('essencial inclui núcleo + porta/janela com vão completo (22 pontos)', () => {
    assert.equal(getMeasureSteps(createSurveyScope('essential')).length, 22);
  });

  it('os demais perfis mantêm a malha completa (regressão)', () => {
    for (const id of ['generic', 'bathroom', 'living']) {
      const ids = ceilingIds(id);
      assert.ok(ids.includes('ceiling_wall_mid_1'), `${id} mantém meio de parede`);
      assert.ok(ids.includes('ceiling_corner_2'), `${id} mantém canto 2`);
      assert.ok(ids.includes('ceiling_corner_4'), `${id} mantém canto 4`);
    }
  });

  it('essencial com 3 paredes: canto 3 existe, canto 4 não é exigido', () => {
    let scope = createSurveyScope('essential');
    scope = setQuantity(scope, 'wall', 3);
    const ids = getMeasureSteps(scope)
      .map((s) => s.id)
      .filter((id) => /^ceiling_corner/.test(id));
    assert.deepEqual(ids.sort(), ['ceiling_corner_1', 'ceiling_corner_3']);
  });
});
