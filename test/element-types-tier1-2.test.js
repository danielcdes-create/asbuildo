/**
 * F4 (docs/arquivo/PLANO-PERFIS-MODOS-ELEMENTOS.md) — 6 tipos de elemento novos:
 * appliance_column (torre quente), washer (máquina de lavar/secar), hood
 * (coifa), railing (guarda-corpo), stair (vão sob escada), shower_box (box
 * de vidro). Espelha test/element-types-new.test.js (a leva F3.b). Puro.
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
  appliance_column: { instances: 2, dims: 5 },
  washer: { instances: 2, dims: 3 },
  hood: { instances: 2, dims: 4 },
  railing: { instances: 4, dims: 4 },
  stair: { instances: 2, dims: 4 },
  shower_box: { instances: 2, dims: 4 },
};

describe('F4 — catálogo dos 6 tipos novos', () => {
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

  it('nenhum id novo colide com os 20 tipos existentes nem entre si', () => {
    const seen = new Set();
    const dup = [];
    for (const s of GUIDE_STEPS) {
      if (seen.has(s.id)) dup.push(s.id);
      seen.add(s.id);
    }
    assert.deepEqual(dup, []);
  });

  it('inferModuleFromId resolve os 6 prefixos novos para o módulo homônimo', () => {
    for (const typeId of Object.keys(NEW_TYPES)) {
      assert.equal(inferModuleFromId(`${typeId}_1_width`), typeId, typeId);
    }
  });

  it('MODULE_DEFS/QTY_UI/COUNTABLE_KINDS têm entrada para os 6 tipos', () => {
    const countable = buildCountableKinds();
    for (const typeId of Object.keys(NEW_TYPES)) {
      assert.ok(MODULE_IDS.includes(typeId), typeId);
      assert.ok(MODULE_DEFS[typeId]?.label, typeId);
      assert.ok(QTY_UI[typeId]?.label, typeId);
      assert.ok(countable[typeId], typeId);
    }
  });

  it('buildAiElementToModule/Qty expõem os 6 tipos automaticamente (sem hardcode extra)', () => {
    const toModule = buildAiElementToModule();
    const toQty = buildAiElementToQty();
    for (const typeId of Object.keys(NEW_TYPES)) {
      assert.equal(toModule[typeId], typeId, typeId);
      assert.equal(toQty[typeId], typeId, typeId);
    }
  });

  it('desligar o módulo remove os steps do filtro; ligar reativa', () => {
    for (const typeId of Object.keys(NEW_TYPES)) {
      let scope = createSurveyScope('generic');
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

  it('nenhum dos 6 tipos é posicional em Modo Profissional (continuam medíveis nesse modo)', () => {
    for (const typeId of Object.keys(NEW_TYPES)) {
      const steps = buildStepsForType(typeId);
      for (const s of steps) {
        assert.equal(isProPositionalCatalogId(s.id), false, s.id);
      }
    }
  });

  it('perfis que ligam cada tipo novo contribuem pontos reais fora da sequência (regressão do achado do dono)', () => {
    // appliance_column/hood/washer → kitchen_service; railing → balcony;
    // stair → garage_storage; shower_box → bathroom.
    const owners = {
      appliance_column: 'kitchen_service',
      washer: 'kitchen_service',
      hood: 'kitchen_service',
      railing: 'balcony',
      stair: 'garage_storage',
      shower_box: 'bathroom',
    };
    for (const [typeId, profileId] of Object.entries(owners)) {
      assert.ok(
        PROFILES[profileId].modules.includes(typeId),
        `${profileId} deveria ligar ${typeId}`
      );
      const scope = createSurveyScope(profileId);
      const active = getMeasureSteps(scope).filter((s) => s.id.startsWith(`${typeId}_`));
      assert.ok(active.length > 0, `${profileId}/${typeId}`);
    }
  });
});
