/**
 * Geladeira e Fogão como módulos separados (não “Geladeira e fogão” único).
 */
import { describe, it } from 'node:test';
import { readAppWiringSource } from './helpers/appWiringSource.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MODULE_DEFS,
  MODULE_IDS,
  createSurveyScope,
  normalizeSurveyScope,
  setModuleEnabled,
  isStepActive,
  inferModuleFromId,
} from '../js/domain/profiles.js';
import { mergeAnalysisIntoScope, ELEMENT_TO_MODULE } from '../js/domain/aiScope.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('split geladeira / fogão', () => {
  it('MODULE_DEFS tem fridge e stove; não tem kitchen_appliances', () => {
    assert.ok(MODULE_DEFS.fridge);
    assert.ok(MODULE_DEFS.stove);
    assert.equal(MODULE_DEFS.kitchen_appliances, undefined);
    assert.equal(MODULE_DEFS.fridge.countKey, 'fridge');
    assert.equal(MODULE_DEFS.stove.countKey, 'stove');
    assert.ok(MODULE_IDS.includes('fridge'));
    assert.ok(MODULE_IDS.includes('stove'));
    assert.ok(!MODULE_IDS.includes('kitchen_appliances'));
  });

  it('kitchen_service liga fridge e stove; só geladeira on não ativa stove', () => {
    let scope = createSurveyScope('kitchen_service');
    assert.equal(scope.modules.fridge, true);
    assert.equal(scope.modules.stove, true);
    assert.equal(isStepActive('fridge_1_width', scope), true);
    assert.equal(isStepActive('stove_1_width', scope), true);

    scope = setModuleEnabled(scope, 'stove', false);
    assert.equal(scope.modules.fridge, true);
    assert.equal(scope.modules.stove, false);
    assert.equal(isStepActive('fridge_1_width', scope), true);
    assert.equal(isStepActive('stove_1_width', scope), false);

    scope = setModuleEnabled(scope, 'fridge', false);
    scope = setModuleEnabled(scope, 'stove', true);
    assert.equal(isStepActive('fridge_1_width', scope), false);
    assert.equal(isStepActive('stove_1_width', scope), true);
  });

  it('inferModuleFromId: fridge_* → fridge; stove_* → stove', () => {
    assert.equal(inferModuleFromId('fridge_1_width'), 'fridge');
    assert.equal(inferModuleFromId('fridge_2_height'), 'fridge');
    assert.equal(inferModuleFromId('stove_1_width'), 'stove');
  });

  it('migrate legado kitchen_appliances:true → fridge+stove true', () => {
    const n = normalizeSurveyScope({
      profileId: 'generic',
      modules: { core: true, kitchen_appliances: true, door: true },
      quantities: { wall: 4 },
    });
    assert.equal(n.modules.fridge, true);
    assert.equal(n.modules.stove, true);
    assert.equal(n.modules.kitchen_appliances, undefined);
  });

  it('migrate legado kitchen_appliances:false → fridge+stove false', () => {
    // Escopo legado sem flags fridge/stove (só kitchen_appliances)
    const n = normalizeSurveyScope({
      profileId: 'generic',
      modules: { core: true, door: true, kitchen_appliances: false },
    });
    assert.equal(n.modules.fridge, false);
    assert.equal(n.modules.stove, false);
  });

  it('IA: fridge present e stove absent desligam só fogão', () => {
    const base = createSurveyScope('kitchen_service');
    const merged = mergeAnalysisIntoScope(base, {
      elements: {
        fridge: { present: true, count: 1 },
        stove: { present: false, count: 0 },
      },
    });
    assert.equal(merged.modules.fridge, true);
    assert.equal(merged.modules.stove, false);
    assert.equal(merged.quantities.fridge, 1);
    assert.equal(ELEMENT_TO_MODULE.fridge, 'fridge');
    assert.equal(ELEMENT_TO_MODULE.stove, 'stove');
  });

  it('UI/source: labels Geladeira e Fogão; sem checkbox único combinado', () => {
    const app = readAppWiringSource(root);
    const prof = readFileSync(join(root, 'js/domain/profiles.js'), 'utf8');
    assert.match(prof, /label:\s*'Geladeira'/);
    assert.match(prof, /label:\s*'Fogão/);
    assert.doesNotMatch(prof, /label:\s*'Geladeira e fogão'/);
    assert.match(prof, /fridge:/);
    assert.match(prof, /stove:/);
    assert.match(app, /MODULE_IDS|MODULE_DEFS/);
    assert.doesNotMatch(app, /modules\.kitchen_appliances/);
    // legado só como migração em profiles, não como módulo UI
    assert.match(prof, /kitchen_appliances/);
    assert.doesNotMatch(prof, /label:\s*'[^']*kitchen_appliances/);
  });
});
