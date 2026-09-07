/**
 * F2/F3 (PLANO-PERFIS-MODOS-ELEMENTOS.md) — expansão de perfis:
 * 5 → 11, sem módulo órfão, sem regressão nos 5 originais além das
 * adições deliberadas (pilar/sanca/viga/gabinete em generic/living/bathroom,
 * relabel + expansão de kitchen_service). Puro (sem DOM).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  PROFILES,
  MODULE_IDS,
  ESSENTIAL_MODULES,
  createSurveyScope,
} from '../js/domain/profiles.js';
import { GUIDE_STEPS, getMeasureSteps } from '../js/domain/guide.js';
import { buildAnalysisUserPrompt } from '../js/domain/aiPrompts.js';

const NEW_PROFILE_IDS = [
  'kitchen',
  'laundry',
  'closet_office',
  'balcony',
  'garage_storage',
  'commercial',
];

const INTERIOR_PROFILE_IDS = ['gypsum', 'window_treatments'];

describe('F2/F3 — 13 perfis, cobertura de módulo, sem regressão', () => {
  it('exatamente 13 perfis builtin', () => {
    assert.deepEqual(
      Object.keys(PROFILES).sort(),
      [
        'balcony',
        'bathroom',
        'closet_office',
        'commercial',
        'essential',
        'garage_storage',
        'generic',
        'gypsum',
        'kitchen',
        'kitchen_service',
        'laundry',
        'living',
        'window_treatments',
      ].sort()
    );
  });

  it('nenhum módulo fica órfão (presente em zero perfis builtin)', () => {
    const used = new Set();
    for (const p of Object.values(PROFILES)) p.modules.forEach((m) => used.add(m));
    const orphan = MODULE_IDS.filter((m) => !used.has(m));
    assert.deepEqual(orphan, []);
  });

  it('essential permanece exatamente ESSENTIAL_MODULES (D1 intocado)', () => {
    assert.deepEqual([...PROFILES.essential.modules].sort(), [...ESSENTIAL_MODULES].sort());
    assert.equal(getMeasureSteps(createSurveyScope('essential')).length, 22);
  });

  it('cada perfil builtin produz pelo menos 5 medidas (regressão pré-existente)', () => {
    for (const id of Object.keys(PROFILES)) {
      const n = getMeasureSteps(createSurveyScope(id)).length;
      assert.ok(n >= 5, `${id} tem só ${n} medidas`);
    }
  });

  for (const id of NEW_PROFILE_IDS) {
    it(`perfil novo "${id}" existe, é determinístico e tem label/description`, () => {
      assert.ok(PROFILES[id], id);
      assert.ok(PROFILES[id].label.length > 3);
      assert.ok(PROFILES[id].description.length > 10);
      const a = createSurveyScope(id);
      const b = createSurveyScope(id);
      assert.deepEqual(a.modules, b.modules);
      assert.equal(a.profileId, id);
    });
  }

  it('kitchen (isolada) NÃO liga washer; kitchen_service (integrada) liga', () => {
    assert.equal(PROFILES.kitchen.modules.includes('washer'), false);
    assert.equal(PROFILES.kitchen_service.modules.includes('washer'), true);
    const kitchenScope = createSurveyScope('kitchen');
    const serviceScope = createSurveyScope('kitchen_service');
    assert.equal(kitchenScope.modules.washer, false);
    assert.equal(serviceScope.modules.washer, true);
  });

  it('kitchen_service tem mais medidas que kitchen (a integração soma, não substitui)', () => {
    const k = getMeasureSteps(createSurveyScope('kitchen')).length;
    const ks = getMeasureSteps(createSurveyScope('kitchen_service')).length;
    assert.ok(ks > k, `kitchen_service (${ks}) deveria ter mais medidas que kitchen (${k})`);
  });

  it('laundry liga washer/sink_tank mas não fridge/stove (não é cozinha)', () => {
    const scope = createSurveyScope('laundry');
    assert.equal(scope.modules.washer, true);
    assert.equal(scope.modules.sink_tank, true);
    assert.equal(scope.modules.fridge, false);
    assert.equal(scope.modules.stove, false);
  });

  it('bathroom ganhou cabinet_run (L3 — gabinete é o item principal do cômodo)', () => {
    assert.ok(PROFILES.bathroom.modules.includes('cabinet_run'));
    assert.equal(createSurveyScope('bathroom').modules.cabinet_run, true);
  });

  it('generic ganhou pillar/beam/niche/stair (F2)', () => {
    for (const m of ['pillar', 'beam', 'niche', 'stair']) {
      assert.ok(PROFILES.generic.modules.includes(m), m);
    }
  });

  it('kitchen_service segue com o id antigo (sem migração de sessões salvas necessária)', () => {
    assert.ok(PROFILES.kitchen_service);
    assert.match(PROFILES.kitchen_service.label, /integrada/i);
  });

  it('kitchen_service liga fridge e stove (regressão pré-existente, não deve quebrar com o relabel)', () => {
    const scope = createSurveyScope('kitchen_service');
    assert.equal(scope.modules.fridge, true);
    assert.equal(scope.modules.stove, true);
  });

  it('aiPrompts: enum suggestedProfileId aceita os perfis novos, sem essential', () => {
    const prompt = buildAnalysisUserPrompt({ imageCount: 1 });
    const enumLine = prompt.match(/"suggestedProfileId":\s*"([^"]+)"/);
    assert.ok(enumLine, 'prompt não tem a linha suggestedProfileId');
    const ids = enumLine[1].split('|');
    for (const id of NEW_PROFILE_IDS) {
      assert.ok(ids.includes(id), `enum não inclui ${id}: ${enumLine[1]}`);
    }
    assert.ok(!ids.includes('essential'), `enum não deveria incluir essential: ${enumLine[1]}`);
    assert.ok(ids.includes('null'));
  });

  it('GUIDE_STEPS continua sem ids duplicados após a expansão', () => {
    const seen = new Set();
    const dup = [];
    for (const s of GUIDE_STEPS) {
      if (seen.has(s.id)) dup.push(s.id);
      seen.add(s.id);
    }
    assert.deepEqual(dup, []);
  });

  it('gypsum liga ceiling_drop e não liga cabinet_run/table (projeto de teto)', () => {
    const scope = createSurveyScope('gypsum');
    assert.equal(scope.modules.ceiling_drop, true);
    assert.equal(scope.modules.beam, true);
    assert.equal(scope.modules.curtains, true);
    assert.equal(scope.modules.cabinet_run, false);
    assert.equal(scope.modules.table, false);
    assert.equal(scope.modules.rug, false);
  });

  it('window_treatments liga curtains e não liga cabinet_run (projeto de cortina)', () => {
    const scope = createSurveyScope('window_treatments');
    assert.equal(scope.modules.curtains, true);
    assert.equal(scope.modules.door, true);
    assert.equal(scope.modules.window, true);
    assert.equal(scope.modules.cabinet_run, false);
    assert.equal(scope.modules.fridge, false);
  });

  it('living/generic/commercial ligam mesa e tapete; balcony liga mesa', () => {
    assert.equal(createSurveyScope('living').modules.table, true);
    assert.equal(createSurveyScope('living').modules.rug, true);
    assert.equal(createSurveyScope('generic').modules.table, true);
    assert.equal(createSurveyScope('generic').modules.rug, true);
    assert.equal(createSurveyScope('commercial').modules.table, true);
    assert.equal(createSurveyScope('commercial').modules.rug, true);
    assert.equal(createSurveyScope('balcony').modules.table, true);
    assert.equal(createSurveyScope('balcony').modules.rug, false);
  });

  it('aiPrompts: enum suggestedProfileId aceita os perfis de interiores', () => {
    const prompt = buildAnalysisUserPrompt({ imageCount: 1 });
    const enumLine = prompt.match(/"suggestedProfileId":\s*"([^"]+)"/);
    assert.ok(enumLine);
    const ids = enumLine[1].split('|');
    for (const id of INTERIOR_PROFILE_IDS) {
      assert.ok(ids.includes(id), `enum não inclui ${id}: ${enumLine[1]}`);
    }
  });
});
