import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PROFILES,
  ESSENTIAL_MODULES,
  createSurveyScope,
  createEssentialScope,
  isEssentialProfile,
  isStepActive,
  setModuleEnabled,
  countActiveMeasures,
} from '../js/domain/profiles.js';
import { getMeasureSteps, GUIDE_STEPS } from '../js/domain/guide.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('modo essencial (D-P1)', () => {
  it('perfil essential existe com módulos core+door+window apenas', () => {
    assert.ok(PROFILES.essential);
    assert.deepEqual([...PROFILES.essential.modules].sort(), [...ESSENTIAL_MODULES].sort());
    assert.equal(isEssentialProfile('essential'), true);
    assert.equal(isEssentialProfile('generic'), false);
  });

  it('createEssentialScope = createSurveyScope("essential") e é determinístico', () => {
    const a = createEssentialScope();
    const b = createSurveyScope('essential');
    const c = createEssentialScope();
    assert.equal(a.profileId, 'essential');
    assert.deepEqual(a.modules, b.modules);
    assert.deepEqual(a.quantities, b.quantities);
    assert.deepEqual(a.modules, c.modules);
    assert.equal(a.modules.core, true);
    assert.equal(a.modules.door, true);
    assert.equal(a.modules.window, true);
    // non-essential off
    for (const off of [
      'floor_levelness',
      'wall_plumb',
      'mep',
      'slope',
      'finishes',
      'extras',
      'fridge',
      'stove',
      'counter',
      'sink_tank',
      'pillar',
      'ceiling_drop',
      'curtains',
      'baseboard',
    ]) {
      assert.equal(a.modules[off], false, `${off} should be off in essential`);
    }
  });

  it('medida: core openings + ceiling samples ativos; grupos omitidos inativos', () => {
    const scope = createEssentialScope();
    // core walls / widths / diagonals / ceiling
    assert.equal(isStepActive('wall_1_length', scope), true);
    assert.equal(isStepActive('width_1', scope), true);
    assert.equal(isStepActive('diagonal_1', scope), true);
    assert.equal(isStepActive('diagonal_2', scope), true);
    assert.equal(isStepActive('ceiling_corner_1', scope), true);
    assert.equal(isStepActive('ceiling_center', scope), true);
    // openings
    assert.equal(isStepActive('door_1_width', scope), true);
    assert.equal(isStepActive('window_1_width', scope), true);
    assert.equal(isStepActive('door_1_diagonal_1', scope), false);
    assert.equal(isStepActive('door_1_diagonal_2', scope), false);
    assert.equal(isStepActive('window_1_diagonal_1', scope), false);
    assert.equal(isStepActive('window_1_diagonal_2', scope), false);

    // representative non-essential per omitted group
    assert.equal(isStepActive('floor_level_1_h1', scope), false);
    assert.equal(isStepActive('wall_plumb_1_delta_x', scope), false);
    assert.equal(isStepActive('outlet_1_height', scope), false);
    assert.equal(isStepActive('ceiling_slope_howto', scope), false);
    assert.equal(isStepActive('tile_note', scope), false);
    assert.equal(isStepActive('custom_1', scope), false);
    assert.equal(isStepActive('fridge_1_width', scope), false);
    assert.equal(isStepActive('counter_1_length', scope), false);
    assert.equal(isStepActive('sink_1_outer', scope), false);
    assert.equal(isStepActive('pillar_1_width', scope), false);
    assert.equal(isStepActive('ceiling_drop_1_height_useful', scope), false);
    assert.equal(isStepActive('curtain_1_opening_width', scope), false);
    assert.equal(isStepActive('baseboard_1_height', scope), false);

    // twice identical
    const ids1 = getMeasureSteps(scope)
      .map((s) => s.id)
      .sort();
    const ids2 = getMeasureSteps(createEssentialScope())
      .map((s) => s.id)
      .sort();
    assert.deepEqual(ids1, ids2);
  });

  it('essencial é materialmente mais curto que generic e kitchen', () => {
    const ess = countActiveMeasures(GUIDE_STEPS, createEssentialScope());
    const gen = countActiveMeasures(GUIDE_STEPS, createSurveyScope('generic'));
    const kit = countActiveMeasures(GUIDE_STEPS, createSurveyScope('kitchen_service'));
    assert.ok(ess < gen, `essential ${ess} < generic ${gen}`);
    assert.ok(ess < kit, `essential ${ess} < kitchen ${kit}`);
    assert.ok(ess >= 10, 'still has a usable core measure set');
    // kitchen should be much larger
    assert.ok(kit - ess >= 10, 'kitchen has many more measures than essential');
  });

  it('usuário pode religar módulo após essencial (preset não trava)', () => {
    let scope = createEssentialScope();
    assert.equal(isStepActive('fridge_1_width', scope), false);
    scope = setModuleEnabled(scope, 'fridge', true);
    assert.equal(scope.modules.fridge, true);
    assert.equal(scope.modules.stove, false);
    assert.equal(isStepActive('fridge_1_width', scope), true);
    // core still on
    assert.equal(isStepActive('wall_1_length', scope), true);
  });

  it('UI e docs expõem modo essencial', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    assert.match(html, /value="essential"/);
    assert.match(html, /Modo essencial|campo rápido/i);
    assert.match(html, /checklist curto/i);
  });
});
