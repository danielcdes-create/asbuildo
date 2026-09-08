/**
 * F1 (PLANO-PERFIS-MODOS-ELEMENTOS.md) — gating de perfil × Modo
 * Profissional. Origem: o dono do produto, olhando o intake em Profissional,
 * perguntou "devo ou não selecionar algo aqui?" — o perfil default
 * ("essential") rendia 0 pontos fora da sequência livre nesse modo, sem
 * nenhum sinal disso na UI. Puro (sem DOM) — a parte de UI (option
 * desabilitada, toast de troca automática) é coberta em
 * test/capture-mode-flow.test.js.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  PROFILES,
  MODULE_IDS,
  createSurveyScope,
  countActiveMeasures,
  getRelatedProfileSuggestion,
} from '../js/domain/profiles.js';
import {
  GUIDE_STEPS,
  proExtraCatalog,
  countProExtraPoints,
  profileIsInertInPro,
} from '../js/domain/guide.js';
import { PRO_MANAGED_MODULE_IDS, isProPositionalCatalogId } from '../js/domain/proSequence.js';

describe('F1.1/F1.2 — profileIsInertInPro / countProExtraPoints', () => {
  it('essential é o único perfil builtin inerte em modo pro', () => {
    for (const id of Object.keys(PROFILES)) {
      const inert = profileIsInertInPro(id);
      assert.equal(inert, id === 'essential', `${id}: inert=${inert}`);
    }
  });

  it('countProExtraPoints(essential) é exatamente 0', () => {
    assert.equal(countProExtraPoints(createSurveyScope('essential')), 0);
  });

  it('trava numérica: pontos extra em modo pro por perfil builtin', () => {
    // Recomputado a partir do código de domínio (não estimado) — qualquer
    // mudança de composição de perfil que altere esses números precisa
    // atualizar este teste conscientemente, não por acidente.
    const expected = {
      essential: 0,
      generic: 33,
      kitchen: 49,
      kitchen_service: 56,
      laundry: 32,
      bathroom: 34,
      living: 44,
      closet_office: 28,
      balcony: 42,
      garage_storage: 39,
      commercial: 46,
      gypsum: 19,
      window_treatments: 14,
    };
    for (const [id, n] of Object.entries(expected)) {
      assert.equal(countProExtraPoints(createSurveyScope(id)), n, id);
    }
  });

  it('perfil custom core+door+window (equivalente ao essential) também é inerte', () => {
    const inert = profileIsInertInPro('essential');
    assert.equal(inert, true);
    // Mesmo comportamento via createSurveyScope direto com módulos mínimos —
    // não é hardcoded para o profileId 'essential' especificamente.
    const scope = {
      profileId: 'x',
      modules: { core: true, door: true, window: true },
      quantities: {},
    };
    assert.equal(countActiveMeasures(proExtraCatalog(), scope), 0);
  });

  it('proExtraCatalog() é GUIDE_STEPS menos os ids posicionais do modo pro', () => {
    const extra = proExtraCatalog();
    assert.ok(extra.length < GUIDE_STEPS.length);
    assert.ok(extra.every((s) => !isProPositionalCatalogId(s.id)));
    // pilar (fora da sequência) sobrevive; parede (posicional) não.
    assert.ok(extra.some((s) => s.id.startsWith('pillar_')));
    assert.ok(!extra.some((s) => s.id.startsWith('wall_1_')));
  });
});

describe('F1.5 — PRO_MANAGED_MODULE_IDS cobre todo módulo 100% inerte em pro', () => {
  it('nenhum módulo fica com controle morto no intake em modo pro (exceto ceiling_drop, tratado à parte)', () => {
    // Para cada módulo, liga SÓ ele (+ core) e mede quantos pontos ele
    // acrescenta no catálogo normal vs no catálogo extra de modo pro. Se o
    // delta é positivo no normal e ZERO em pro, o módulo é 100% inerte
    // nesse modo — e precisa estar em PRO_MANAGED_MODULE_IDS (a linha some
    // do intake), senão fica um checkbox/seletor que não faz nada (achado
    // real: 'wall_plumb' tinha isso antes desta fase).
    const baseModules = Object.fromEntries(MODULE_IDS.map((m) => [m, false]));
    baseModules.core = true;
    const baseScope = { profileId: 'x', modules: baseModules, quantities: {} };
    const baseNormal = countActiveMeasures(GUIDE_STEPS, baseScope);
    const baseProExtra = countProExtraPoints(baseScope);

    const undeclaredInert = [];
    for (const id of MODULE_IDS) {
      if (id === 'core') continue;
      const scope = { ...baseScope, modules: { ...baseModules, [id]: true } };
      const deltaNormal = countActiveMeasures(GUIDE_STEPS, scope) - baseNormal;
      const deltaProExtra = countProExtraPoints(scope) - baseProExtra;
      const fullyInertInPro = deltaNormal > 0 && deltaProExtra === 0;
      if (fullyInertInPro && id !== 'ceiling_drop' && !PRO_MANAGED_MODULE_IDS.includes(id)) {
        undeclaredInert.push(id);
      }
    }
    assert.deepEqual(
      undeclaredInert,
      [],
      `módulo(s) inerte(s) em pro sem entrar em PRO_MANAGED_MODULE_IDS: ${undeclaredInert.join(', ')}`
    );
  });

  it('ceiling_drop continua parcialmente vivo em pro (sanca soma, rebaixo não)', () => {
    const scope = createSurveyScope('kitchen_service');
    const withDrop = countProExtraPoints({
      ...scope,
      modules: { ...scope.modules, ceiling_drop: true },
    });
    const withoutDrop = countProExtraPoints({
      ...scope,
      modules: { ...scope.modules, ceiling_drop: false },
    });
    assert.ok(withDrop > withoutDrop, 'sanca (cornice) deve somar pontos em pro');
  });

  it('PRO_MANAGED_MODULE_IDS não inclui ceiling_drop (a linha do módulo fica visível)', () => {
    assert.ok(!PRO_MANAGED_MODULE_IDS.includes('ceiling_drop'));
  });
});

describe('F1 — sugestão de perfil relacionado (smart nudge)', () => {
  it('kitchen ↔ kitchen_service ↔ laundry formam sugestões coerentes', () => {
    const k = getRelatedProfileSuggestion('kitchen');
    assert.equal(k.targetId, 'kitchen_service');
    const l = getRelatedProfileSuggestion('laundry');
    assert.equal(l.targetId, 'kitchen_service');
    const ks = getRelatedProfileSuggestion('kitchen_service');
    assert.equal(ks.targetId, 'kitchen');
  });

  it('perfis sem relação declarada não sugerem nada', () => {
    for (const id of [
      'essential',
      'generic',
      'bathroom',
      'living',
      'closet_office',
      'balcony',
      'garage_storage',
      'commercial',
    ]) {
      assert.equal(getRelatedProfileSuggestion(id), null, id);
    }
  });

  it('getRelatedProfileSuggestion(null/undefined) não lança', () => {
    assert.equal(getRelatedProfileSuggestion(null), null);
    assert.equal(getRelatedProfileSuggestion(undefined), null);
  });
});
