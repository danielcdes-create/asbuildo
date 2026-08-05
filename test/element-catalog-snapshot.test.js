/**
 * Rede de segurança do refactor F2 (elementCatalog.js).
 *
 * test/fixtures/guide-catalog.snapshot.json foi gerado UMA VEZ, a partir do
 * catálogo pré-refactor (scripts/gen-catalog-snapshot.mjs), e está
 * CONGELADO daqui em diante. Este teste re-deriva as mesmas 4 coisas a
 * partir dos módulos vivos e compara por igualdade profunda com o fixture.
 *
 * Se este teste falhar depois que elementCatalog.js for ligado em
 * guide.js/dimensions.js/profiles.js, o bug está no código novo — nunca no
 * fixture. Não editar o fixture, não afrouxar as asserções abaixo.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { GUIDE_STEPS } from '../js/domain/guide.js';
import { MEASURE_ROLES } from '../js/domain/dimensions.js';
import { COUNTABLE_KINDS, inferModuleFromId } from '../js/domain/profiles.js';

const fixturePath = join(
  dirname(fileURLToPath(import.meta.url)),
  'fixtures',
  'guide-catalog.snapshot.json'
);
const snapshot = JSON.parse(readFileSync(fixturePath, 'utf8'));

describe('element-catalog snapshot (rede de segurança do refactor F2)', () => {
  it('GUIDE_STEPS bruta é byte-a-byte igual ao snapshot congelado', () => {
    const live = GUIDE_STEPS.map((s) => ({ ...s }));
    assert.deepStrictEqual(live, snapshot.guideSteps);
  });

  it('MEASURE_ROLES é igual ao snapshot congelado', () => {
    assert.deepStrictEqual({ ...MEASURE_ROLES }, snapshot.measureRoles);
  });

  it('COUNTABLE_KINDS (serializado) é igual ao snapshot congelado', () => {
    const live = {};
    for (const [kind, def] of Object.entries(COUNTABLE_KINDS)) {
      live[kind] = {
        max: def.max,
        idPatternSource: def.idPattern.source,
        label1: def.label(1),
        label2: def.label(2),
      };
    }
    assert.deepStrictEqual(live, snapshot.countableKinds);
  });

  it('inferModuleFromId por step id é igual ao snapshot congelado', () => {
    const live = {};
    for (const s of GUIDE_STEPS) {
      live[s.id] = inferModuleFromId(s.id);
    }
    assert.deepStrictEqual(live, snapshot.moduleByStepId);
  });
});
