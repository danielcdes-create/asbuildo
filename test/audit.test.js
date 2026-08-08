import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GUIDE_STEPS, getAllSteps, getMeasureSteps } from '../js/domain/guide.js';
import { GUIDE_STEP_IMAGES } from '../js/domain/guideImages.js';
import {
  STEP_MODULES,
  createSurveyScope,
  normalizeSurveyScope,
  PROFILES,
  isStepActive,
} from '../js/domain/profiles.js';
import {
  createSession,
  hydrateSession,
  recordStepNote,
  markMeasureAbsent,
  exportSummaryText,
} from '../js/domain/session.js';
import { listFilledElementGroups } from '../js/domain/dimensions.js';
import { createProjectSettings } from '../js/domain/settings.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

describe('auditoria de integridade do catálogo', () => {
  it('todo step do guia tem STEP_MODULES e imagem em disco', () => {
    for (const s of GUIDE_STEPS) {
      assert.ok(STEP_MODULES[s.id], `STEP_MODULES faltando: ${s.id}`);
      assert.ok(GUIDE_STEP_IMAGES[s.id], `GUIDE_STEP_IMAGES faltando: ${s.id}`);
      const rel = GUIDE_STEP_IMAGES[s.id];
      assert.equal(existsSync(join(root, rel)), true, `arquivo ausente: ${rel}`);
    }
  });

  it('não há mapeamentos órfãos de módulos/imagens', () => {
    const ids = new Set(GUIDE_STEPS.map((s) => s.id));
    for (const id of Object.keys(STEP_MODULES)) {
      assert.ok(ids.has(id), `STEP_MODULES órfão: ${id}`);
    }
    for (const id of Object.keys(GUIDE_STEP_IMAGES)) {
      assert.ok(ids.has(id), `GUIDE_STEP_IMAGES órfão: ${id}`);
    }
  });

  it('ids de step são únicos', () => {
    const ids = GUIDE_STEPS.map((s) => s.id);
    assert.equal(new Set(ids).size, ids.length);
  });
});

describe('auditoria sessão / export / XSS-safety notes', () => {
  it('hydrateSession repara storage incompleto', () => {
    const h = hydrateSession({
      id: 'x',
      stage: 'guided_measure',
      basicDescription: 'ok',
      widePhotoDataUrl: 'data:image/png;base64,xx',
      toleranceMm: 3,
    });
    assert.equal(h.surveyScope.profileId, 'essential');
    assert.equal(h.surveyScope.modules.core, true);
    assert.ok(h.settings.unit);
    assert.deepEqual(h.slopes, []);
  });

  it('normalizeSurveyScope força core e preenche módulos novos', () => {
    const n = normalizeSurveyScope({
      profileId: 'kitchen_service',
      modules: { core: false, door: true },
    });
    assert.equal(n.modules.core, true);
    assert.equal(typeof n.modules.baseboard, 'boolean');
  });

  it('export genérico não lista fridge como não coletada', () => {
    const s = createSession({ profileId: 'generic' });
    const text = exportSummaryText(s, getMeasureSteps(s.surveyScope));
    assert.doesNotMatch(text, /fridge_1_width|fridge_width/);
    assert.doesNotMatch(text, /stove_1_width|stove_width/);
    assert.match(text, /wall_1_length|perfil|generic/i);
  });

  it('listFilledElementGroups respeita módulos desligados', () => {
    const settings = createProjectSettings();
    const measures = {
      fridge_1_width: { asBuiltMm: 800 },
      fridge_1_depth: { asBuiltMm: 600 },
      fridge_1_height: { asBuiltMm: 1800 },
      door_1_width: { asBuiltMm: 800 },
      door_1_height: { asBuiltMm: 2100 },
    };
    const withKitchen = listFilledElementGroups(measures, settings, {
      enabledModules: { core: true, fridge: true, stove: true, door: true },
    });
    assert.ok(withKitchen.some((g) => g.id === 'fridge'));
    const noKitchen = listFilledElementGroups(measures, settings, {
      enabledModules: { core: true, fridge: false, stove: false, door: true },
    });
    assert.equal(
      noKitchen.some((g) => g.id === 'fridge'),
      false
    );
    assert.ok(noKitchen.some((g) => g.id === 'door'));
  });

  it('recordStepNote grava status completo', () => {
    let s = createSession();
    s = recordStepNote(s, 'setup_photos', 'fotos ok');
    assert.equal(s.measures.setup_photos.status, 'ok');
    assert.equal(s.measures.setup_photos.notApplicable, false);
  });

  // 2026-08-06 (F2 — docs/arquivo/PLANO-PERFIS-MODOS-ELEMENTOS.md L1): pilar em
  // sala/quarto de apartamento é comum (estrutura aparente); "living" passou
  // a ligar o módulo por padrão. Antes disso o teste travava o oposto —
  // decisão revertida de propósito, não regressão.
  it('perfil living liga pilar por padrão (L1 — pilar comum em apto)', () => {
    const scope = createSurveyScope('living');
    assert.equal(scope.modules.pillar, true);
    assert.equal(isStepActive('pillar_width', scope), true);
  });

  it('todos os perfis produzem ao menos um measure step', () => {
    for (const id of Object.keys(PROFILES)) {
      const n = getMeasureSteps(createSurveyScope(id)).length;
      assert.ok(n >= 5, `${id} tem só ${n} medidas`);
    }
  });

  it('getAllSteps(catalog) cobre a biblioteca inteira', () => {
    assert.equal(getAllSteps().length, GUIDE_STEPS.length);
  });

  it('markMeasureAbsent + export no escopo genérico', () => {
    let s = createSession({ profileId: 'generic' });
    s = markMeasureAbsent(s, 'baseboard_1_height', 'sem rodapé');
    // baseboard só no export se módulo baseboard ativo (generic tem)
    const text = exportSummaryText(s, getMeasureSteps(s.surveyScope));
    assert.match(text, /AUSENTE|N\/A/);
  });
});
