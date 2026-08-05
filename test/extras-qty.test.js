/**
 * Medidas extras: seletor de quantidade filtra custom_1…N no guia (shipped isStepActive).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  COUNTABLE_KINDS,
  MODULE_DEFS,
  createSurveyScope,
  setModuleEnabled,
  setQuantity,
  isStepActive,
  filterStepsByScope,
  QTY_UI,
} from '../js/domain/profiles.js';
import { GUIDE_STEPS } from '../js/domain/guide.js';

describe('extras quantity (custom slots)', () => {
  it('COUNTABLE_KINDS.custom + MODULE_DEFS.extras.countKey', () => {
    assert.equal(MODULE_DEFS.extras.countKey, 'custom');
    assert.equal(COUNTABLE_KINDS.custom.max, 10);
    assert.ok(COUNTABLE_KINDS.custom.idPattern.test('custom_3'));
    assert.ok(QTY_UI.custom?.label);
    assert.ok(QTY_UI.custom.title.length >= 40);
  });

  it('isStepActive: custom_N só até a quantidade; extras_intro sempre se módulo on', () => {
    let scope = createSurveyScope('essential');
    scope = setModuleEnabled(scope, 'extras', true);
    scope = setQuantity(scope, 'custom', 2);

    assert.equal(isStepActive('extras_intro', scope), true);
    assert.equal(isStepActive('custom_1', scope), true);
    assert.equal(isStepActive('custom_2', scope), true);
    assert.equal(isStepActive('custom_3', scope), false);
    assert.equal(isStepActive('custom_5', scope), false);

    scope = setQuantity(scope, 'custom', 5);
    assert.equal(isStepActive('custom_5', scope), true);

    scope = setModuleEnabled(scope, 'extras', false);
    assert.equal(isStepActive('extras_intro', scope), false);
    assert.equal(isStepActive('custom_1', scope), false);
  });

  it('filterStepsByScope reduz medidas custom ativas', () => {
    let scope = createSurveyScope('kitchen_service');
    scope = setModuleEnabled(scope, 'extras', true);
    scope = setQuantity(scope, 'custom', 1);
    const active = filterStepsByScope(GUIDE_STEPS, scope);
    const customs = active.filter((s) => /^custom_\d+$/.test(s.id));
    assert.equal(customs.length, 1);
    assert.equal(customs[0].id, 'custom_1');
  });
});
