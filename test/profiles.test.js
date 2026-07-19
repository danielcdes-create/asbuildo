import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  createSurveyScope,
  filterStepsByScope,
  isStepActive,
  PROFILES,
  countActiveMeasures,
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
    assert.equal(isStepActive('fridge_width', scope), false);
    assert.equal(isStepActive('stove_width', scope), false);
    assert.equal(isStepActive('wall_A_length', scope), true);
    assert.equal(isStepActive('door_width', scope), true);
  });

  it('kitchen inclui eletros; desligar módulo remove do filtro', () => {
    let scope = createSurveyScope('kitchen_service');
    assert.equal(isStepActive('fridge_width', scope), true);
    scope = {
      ...scope,
      modules: { ...scope.modules, kitchen_appliances: false },
    };
    assert.equal(isStepActive('fridge_width', scope), false);
    assert.equal(isStepActive('countertop_height', scope), true);
  });

  it('getAllSteps(scope) filtra a biblioteca', () => {
    const all = getAllSteps();
    const gen = getAllSteps(createSurveyScope('generic'));
    assert.ok(gen.length < all.length);
    assert.ok(gen.every((s) => isStepActive(s.id, createSurveyScope('generic'))));
  });

  it('sessão default é generic; setSurveyProfile troca', () => {
    let s = createSession();
    assert.equal(s.surveyScope.profileId, 'generic');
    const n0 = getMeasureSteps(s.surveyScope).length;
    s = setSurveyProfile(s, 'kitchen_service');
    const n1 = getMeasureSteps(s.surveyScope).length;
    assert.ok(n1 > n0);
    s = setSurveyModule(s, 'kitchen_appliances', false);
    assert.equal(s.surveyScope.modules.kitchen_appliances, false);
    assert.equal(
      getAllSteps(s.surveyScope).some((x) => x.id === 'fridge_width'),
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
