/**
 * Interiores (2026-09-07) — mesa solta e tapete, mais dims em planta no rebaixo.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStepsForType,
  buildCountableKinds,
  buildAiElementToModule,
  buildAiElementToQty,
} from '../js/domain/elementCatalog.js';
import { GUIDE_STEPS, getMeasureSteps } from '../js/domain/guide.js';
import {
  PROFILES,
  MODULE_IDS,
  MODULE_DEFS,
  QTY_UI,
  inferModuleFromId,
  createSurveyScope,
  setModuleEnabled,
} from '../js/domain/profiles.js';
import { isProPositionalCatalogId } from '../js/domain/proSequence.js';

const NEW_TYPES = {
  table: { instances: 4, dims: 5 },
  rug: { instances: 4, dims: 5 },
};

describe('interiores — mesa e tapete no catálogo', () => {
  for (const [typeId, { instances, dims }] of Object.entries(NEW_TYPES)) {
    it(`${typeId}: gera ${instances} instância(s) × ${dims} dim(ões), ids no padrão <tipo>_<n>_<dim>`, () => {
      const steps = buildStepsForType(typeId);
      assert.equal(steps.length, instances * dims, typeId);
      for (const s of steps) {
        assert.match(s.id, new RegExp(`^${typeId}_\\d+_\\w+$`), s.id);
        assert.ok(s.title && s.why && s.how && s.toolTip, s.id);
        assert.ok(['measure', 'note'].includes(s.kind), s.id);
        if (s.kind === 'measure') assert.equal(s.unit, 'mm', s.id);
      }
    });
  }

  it('rebaixo ganhou comprimento/largura em planta e nota', () => {
    const steps = buildStepsForType('ceiling_drop');
    const ids = steps.filter((s) => s.kind !== 'setup').map((s) => s.id);
    assert.ok(ids.includes('ceiling_drop_1_plan_length'));
    assert.ok(ids.includes('ceiling_drop_1_plan_width'));
    assert.ok(ids.includes('ceiling_drop_1_notes'));
    assert.ok(ids.includes('ceiling_drop_1_height_useful'));
    assert.ok(ids.includes('ceiling_drop_1_drop_depth'));
  });

  it('GUIDE_STEPS inclui etapas de table e rug', () => {
    for (const typeId of Object.keys(NEW_TYPES)) {
      assert.ok(
        GUIDE_STEPS.some((s) => s.id.startsWith(`${typeId}_`)),
        `GUIDE_STEPS tem ${typeId}_*`
      );
    }
  });

  it('inferModuleFromId resolve table/rug para o módulo homônimo', () => {
    assert.equal(inferModuleFromId('table_1_length'), 'table');
    assert.equal(inferModuleFromId('rug_1_length'), 'rug');
  });

  it('MODULE_DEFS/QTY_UI/COUNTABLE_KINDS têm entrada para mesa e tapete', () => {
    const countable = buildCountableKinds();
    for (const typeId of Object.keys(NEW_TYPES)) {
      assert.ok(MODULE_IDS.includes(typeId), typeId);
      assert.ok(MODULE_DEFS[typeId]?.label, typeId);
      assert.ok(QTY_UI[typeId]?.label, typeId);
      assert.ok(countable[typeId], typeId);
    }
  });

  it('buildAiElementToModule/Qty expõem table e rug', () => {
    const toModule = buildAiElementToModule();
    const toQty = buildAiElementToQty();
    for (const typeId of Object.keys(NEW_TYPES)) {
      assert.equal(toModule[typeId], typeId, typeId);
      assert.equal(toQty[typeId], typeId, typeId);
    }
  });

  it('desligar o módulo remove os steps; ligar reativa', () => {
    for (const typeId of Object.keys(NEW_TYPES)) {
      let scope = createSurveyScope('living');
      scope = setModuleEnabled(scope, typeId, false);
      const idsOff = getMeasureSteps(scope)
        .filter((s) => s.id.startsWith(`${typeId}_`))
        .map((s) => s.id);
      assert.deepEqual(idsOff, [], `${typeId} desligado ainda tem steps ativos`);

      scope = setModuleEnabled(scope, typeId, true);
      const idsOn = getMeasureSteps(scope)
        .filter((s) => s.id.startsWith(`${typeId}_`))
        .map((s) => s.id);
      assert.ok(idsOn.length > 0, `${typeId} ligado deveria ter steps ativos`);
    }
  });

  it('mesa e tapete não são posicionais em Modo Profissional', () => {
    for (const typeId of Object.keys(NEW_TYPES)) {
      for (const s of buildStepsForType(typeId)) {
        assert.equal(isProPositionalCatalogId(s.id), false, s.id);
      }
    }
  });

  it('perfis donos ligam os tipos e geram pontos reais', () => {
    const owners = {
      table: 'living',
      rug: 'living',
    };
    for (const [typeId, profileId] of Object.entries(owners)) {
      assert.ok(
        PROFILES[profileId].modules.includes(typeId),
        `${profileId} deveria ligar ${typeId}`
      );
      const active = getMeasureSteps(createSurveyScope(profileId)).filter((s) =>
        s.id.startsWith(`${typeId}_`)
      );
      assert.ok(active.length > 0, `${profileId}/${typeId}`);
    }
  });
});
