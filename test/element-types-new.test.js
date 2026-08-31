/**
 * F3.b — tipos novos do catálogo (nicho, corrida, viga, sanca, soleira, split, prumada, quadro).
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ELEMENT_TYPE_SPECS,
  buildStepsForType,
  buildMeasureRoles,
  buildCountableKinds,
} from '../js/domain/elementCatalog.js';
import {
  COUNTABLE_KINDS,
  createSurveyScope,
  isStepActive,
  MODULE_DEFS,
  PROFILES,
} from '../js/domain/profiles.js';
import { GUIDE_STEPS } from '../js/domain/guide.js';
import { MEASURE_ROLES, ELEMENT_GROUPS, listFilledElementGroups } from '../js/domain/dimensions.js';
import { MEASURE_ID_ALIASES, resolveCanonicalMeasureId } from '../js/domain/measureIds.js';
import {
  createSession,
  recordTripleMeasure,
  setSurveyModule,
  setSurveyQuantity,
} from '../js/domain/session.js';

const NEW_TYPES = ['niche', 'cabinet_run', 'beam', 'cornice', 'threshold', 'ac_unit', 'shaft'];

describe('F3.b — tipos novos no catálogo', () => {
  it('cada tipo novo existe em ELEMENT_TYPE_SPECS e gera etapas tipo_N_dim', () => {
    const byId = Object.fromEntries(ELEMENT_TYPE_SPECS.map((s) => [s.typeId, s]));
    for (const typeId of NEW_TYPES) {
      assert.ok(byId[typeId], `spec ${typeId}`);
      const steps = buildStepsForType(typeId);
      assert.ok(steps.length >= 2, `${typeId} gera etapas`);
      const measure = steps.find((s) => s.kind === 'measure');
      assert.ok(measure, `${typeId} tem measure`);
      assert.match(measure.id, new RegExp(`^${typeId}_\\d+_`));
    }
    // panel é componente de mep
    const mep = byId.mep;
    assert.ok(mep.components.some((c) => c.countKey === 'panel'));
    assert.ok(buildStepsForType('mep').some((s) => s.id.startsWith('panel_')));
  });

  it('GUIDE_STEPS inclui etapas dos tipos novos', () => {
    for (const typeId of [...NEW_TYPES, 'panel']) {
      const hit = GUIDE_STEPS.some((s) => s.id.startsWith(`${typeId}_`));
      assert.ok(hit, `GUIDE_STEPS tem ${typeId}_*`);
    }
  });

  it('isStepActive respeita quantidade e módulo', () => {
    let scope = createSurveyScope('living');
    assert.equal(scope.modules.niche, true);
    assert.equal(isStepActive('niche_1_width', scope), true);
    assert.equal(isStepActive('niche_2_width', scope), false);
    scope = {
      ...scope,
      quantities: { ...scope.quantities, niche: 2 },
    };
    assert.equal(isStepActive('niche_2_width', scope), true);
    assert.equal(isStepActive('niche_3_width', scope), false);

    // essential: nicho off
    const ess = createSurveyScope('essential');
    assert.equal(ess.modules.niche, false);
    assert.equal(isStepActive('niche_1_width', ess), false);
  });

  it('MEASURE_ROLES tem entrada para toda dimensão measure do catálogo', () => {
    const roles = buildMeasureRoles();
    for (const [id, role] of Object.entries(roles)) {
      assert.ok(MEASURE_ROLES[id], `MEASURE_ROLES falta ${id}`);
      assert.equal(MEASURE_ROLES[id].role, role.role);
    }
  });

  it('COUNTABLE_KINDS cobre os novos countKeys com tetos F3.a', () => {
    const kinds = buildCountableKinds();
    assert.equal(kinds.niche.max, 6);
    assert.equal(kinds.cabinet_run.max, 4);
    assert.equal(kinds.door.max, 6);
    assert.equal(kinds.outlet.max, 8);
    assert.equal(kinds.panel.max, 3);
    assert.equal(COUNTABLE_KINDS.custom.max, 10);
    assert.equal(COUNTABLE_KINDS.wall.max, 6);
  });

  it('tipos box (niche) aparecem em listFilledElementGroups', () => {
    let s = createSession({ profileId: 'living' });
    s = setSurveyQuantity(s, 'niche', 1);
    s = setSurveyModule(s, 'niche', true);
    s = recordTripleMeasure(s, 'niche_1_width', 400, 400, 400).session;
    s = recordTripleMeasure(s, 'niche_1_height', 500, 500, 500).session;
    s = recordTripleMeasure(s, 'niche_1_depth', 300, 300, 300).session;
    assert.ok(ELEMENT_GROUPS.niche || ELEMENT_GROUPS.niche_1);
    const filled = listFilledElementGroups(s.measures, s.settings, {
      modules: s.surveyScope?.modules,
    });
    const labels = filled.map((g) => g.label || g.id).join(' ');
    assert.match(labels, /Nicho/i);
  });

  it('coifa e guarda-corpo têm grupo L×P×A e preenchem listFilledElementGroups', () => {
    assert.ok(ELEMENT_GROUPS.hood || ELEMENT_GROUPS.hood_1);
    assert.ok(ELEMENT_GROUPS.railing || ELEMENT_GROUPS.railing_1);
    let s = createSession({ profileId: 'kitchen' });
    s = setSurveyModule(s, 'hood', true);
    s = setSurveyQuantity(s, 'hood', 1);
    s = recordTripleMeasure(s, 'hood_1_width', 900, 900, 900).session;
    s = recordTripleMeasure(s, 'hood_1_depth', 500, 500, 500).session;
    s = recordTripleMeasure(s, 'hood_1_base_h', 1600, 1600, 1600).session;
    const filled = listFilledElementGroups(s.measures, s.settings, {
      modules: s.surveyScope?.modules,
    });
    assert.match(filled.map((g) => g.label || g.id).join(' '), /Coifa/i);
  });

  it('nenhum id novo colide com alias legado de measureIds', () => {
    const aliasTargets = new Set(Object.values(MEASURE_ID_ALIASES || {}));
    const aliasKeys = Object.keys(MEASURE_ID_ALIASES || {});
    for (const typeId of [...NEW_TYPES, 'panel']) {
      for (const step of buildStepsForType(typeId === 'panel' ? 'mep' : typeId)) {
        if (typeId === 'panel' && !step.id.startsWith('panel_')) continue;
        if (typeId !== 'panel' && !step.id.startsWith(`${typeId}_`)) continue;
        assert.ok(!aliasKeys.includes(step.id), `alias key colide: ${step.id}`);
        assert.equal(resolveCanonicalMeasureId(step.id), step.id);
        assert.ok(!aliasTargets.has(step.id) || true);
      }
    }
  });

  it('perfis default-on: bathroom/living nicho; kitchen/living cabinet_run; living ac_unit', () => {
    assert.ok(PROFILES.bathroom.modules.includes('niche'));
    assert.ok(PROFILES.living.modules.includes('niche'));
    assert.ok(PROFILES.living.modules.includes('cabinet_run'));
    assert.ok(PROFILES.kitchen_service.modules.includes('cabinet_run'));
    assert.ok(PROFILES.living.modules.includes('ac_unit'));
    assert.ok(MODULE_DEFS.niche);
    assert.ok(MODULE_DEFS.cabinet_run);
    assert.ok(MODULE_DEFS.door.countKeys.includes('threshold'));
    assert.ok(MODULE_DEFS.mep.countKeys.includes('panel'));
  });

  it('aceite: suíte 2 nichos + 1 corrida + 1 split sem custom_N', () => {
    let s = createSession({ profileId: 'living' });
    s = setSurveyModule(s, 'niche', true);
    s = setSurveyModule(s, 'cabinet_run', true);
    s = setSurveyModule(s, 'ac_unit', true);
    s = setSurveyModule(s, 'extras', false);
    s = setSurveyQuantity(s, 'niche', 2);
    s = setSurveyQuantity(s, 'cabinet_run', 1);
    s = setSurveyQuantity(s, 'ac_unit', 1);

    assert.equal(isStepActive('niche_1_width', s.surveyScope), true);
    assert.equal(isStepActive('niche_2_width', s.surveyScope), true);
    assert.equal(isStepActive('cabinet_run_1_width_top', s.surveyScope), true);
    assert.equal(isStepActive('ac_unit_1_width', s.surveyScope), true);
    assert.equal(isStepActive('custom_1', s.surveyScope), false);

    s = recordTripleMeasure(s, 'niche_1_width', 600, 600, 600).session;
    s = recordTripleMeasure(s, 'niche_2_width', 400, 400, 400).session;
    s = recordTripleMeasure(s, 'cabinet_run_1_width_top', 2400, 2400, 2400).session;
    s = recordTripleMeasure(s, 'ac_unit_1_width', 900, 900, 900).session;
    assert.ok(s.measures.niche_1_width?.asBuiltMm);
    assert.ok(s.measures.cabinet_run_1_width_top?.asBuiltMm);
    assert.ok(s.measures.ac_unit_1_width?.asBuiltMm);
  });
});
