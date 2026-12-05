/**
 * Rede de segurança do refactor F2 (elementCatalog.js).
 *
 * test/fixtures/guide-catalog.snapshot.json é o retrato de GUIDE_STEPS,
 * MEASURE_ROLES, COUNTABLE_KINDS e inferModuleFromId. O retrato acompanha
 * uma mudança consciente de catálogo: cada rebaixo do Medir (ceiling_drop_1
 * e ceiling_drop_2) inclui os quatro cantos da face inferior, além de
 * pé-direito, queda e tamanho em planta. O carimbo defaultFace saiu do
 * comprimento e da largura em planta do rebaixo, do comprimento e da
 * largura da mesa e do comprimento, da largura e do afastamento do tapete:
 * essas cotas não são face Int/Ext. A etapa de convenção deixa de nomear
 * Guiado, Lista ou Medir como modo de coleta: o percurso é o único fluxo.
 * As diagonais (`diagonal_1` e `diagonal_2`) orientam comparar entre si, com
 * os lados e com os ângulos dos cantos na mesma altura e ferramenta. A
 * instrução de desaprumo (`wall_plumb`) adota referência prática de marcenaria
 * (`até 5 mm/m ou 15 mm`).
 *
 * Se este teste falhar sem que essa frase de mudança consciente seja
 * atualizada de novo, o acidente está no código novo — o fixture não se
 * edita para esconder isso. Não afrouxar as asserções abaixo.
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
