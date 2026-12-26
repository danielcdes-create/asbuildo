// @ts-check
import { DIAGONAL_REFERENCE } from './coordinateAxes.js';

/**
 * Catálogo de elementos dirigido por dados (F2 — PLANO-EVOLUCAO-PLANEJAMENTO.md).
 *
 * Extrai os 28 tipos de elemento hoje duplicados entre js/domain/guide.js
 * (steps + textos) e js/domain/profiles.js (COUNTABLE_KINDS) — mais os
 * papéis dimensionais espalhados em js/domain/dimensions.js (MEASURE_ROLES)
 * e as chaves de IA em js/domain/aiScope.js (ELEMENT_TO_MODULE/QTY) — em uma
 * única fonte de verdade por tipo (ElementTypeSpec).
 *
 * Módulo FOLHA: não importa nada de js/domain/profiles.js, js/domain/guide.js,
 * js/domain/dimensions.js, js/domain/intExt.js nem js/domain/aiScope.js — são
 * esses 5 arquivos que devem importar DESTE módulo, nunca o contrário (evita
 * ciclo de import). Ver PLANO-EVOLUCAO-PLANEJAMENTO.md seção F2 e o
 * brief de implementação desta extração para o detalhamento completo.
 *
 * IMPORTANTE — preservação byte-a-byte: os textos (title/why/how/toolTip)
 * abaixo são cópia literal do que existia em js/domain/guide.js antes desta
 * extração. Não “limpar”, não parafrasear, não reformatar. A rede de
 * segurança é test/element-catalog-snapshot.test.js +
 * test/fixtures/guide-catalog.snapshot.json (congelado).
 *
 * js/domain/guideImages.js importa buildImageMap() daqui para as entradas de
 * imagem dos 13 tipos (deriva de ElementDimSpec.image / FixedStepSpec.image
 * abaixo). Note que `image` NUNCA entra no objeto GuideStep retornado por
 * buildStepsForType()/buildAllElementSteps() — em ElementDimSpec ele só
 * alimenta buildImageMap(); em FixedStepSpec ele é irmão de `step`
 * (`{ position, image, step }`), nunca uma chave dentro de `step`, exatamente
 * para preservar a resolução 33 do brief F2 (nenhuma chave `image`/`module`
 * vaza para dentro do array bruto GUIDE_STEPS).
 *
 * @typedef {'measure'|'note'} DimKind
 * @typedef {{
 *   dimKey: string,
 *   kind: DimKind,
 *   sectionOverride?: string,
 *   required: (n: number) => boolean,
 *   defaultFace?: 'int'|'ext',
 *   title: (n: number) => string,
 *   why: (n: number) => string,
 *   how: (n: number) => string,
 *   toolTip: (n: number) => string,
 *   measureRole?: string,
 *   measureAxis?: 'X'|'Y'|'Z'|null,
 *   measureFromNPA?: boolean,
 *   measureLabel?: (n: number) => string,
 *   measureRoleGroup?: (n: number) => string|undefined,
 *   image?: string,
 * }} ElementDimSpec
 *
 * @typedef {{
 *   componentId: string,
 *   countKey: string,
 *   maxInstances: number,
 *   countLabel: (n: number) => string,
 *   dims: ElementDimSpec[],
 * }} ElementComponentSpec
 *
 * @typedef {{
 *   id: string, section: string, kind: string, title: string, why: string,
 *   how: string, toolTip: string, unit: 'mm'|null, required: boolean,
 *   defaultFace?: 'int'|'ext',
 * }} GuideStepLike
 *
 * @typedef {{
 *   position: 'before'|'after',
 *   image?: string,
 *   step: GuideStepLike,
 * }} FixedStepSpec
 *
 * @typedef {{
 *   typeId: string,
 *   moduleId: string,
 *   aiElementKey?: string,
 *   excludeFromAiQty?: boolean,
 *   defaultSection?: string,
 *   components: ElementComponentSpec[],
 *   fixedSteps: FixedStepSpec[],
 * }} ElementTypeSpec
 */

/**
 * Tetos por tipo (F3.a — PLANO-EVOLUCAO-PLANEJAMENTO.md).
 * Cada componente declara maxInstances; não há teto global único de 3.
 */
export const MAX_DOOR_WINDOW_CURTAIN = 6;

export const MAX_OUTLET = 8;

export const MAX_SWITCH = 6;

/** pilar, rebaixo, bancada, rodapé, desnível, prumo e tipos “médios” novos. */
export const MAX_STANDARD = 4;

/** geladeira, fogão, pia/tanque. */
export const REDUCED_MAX = 2;

/** quadro elétrico (panel). */
export const MAX_PANEL = 3;

/** nicho. */
export const MAX_NICHE = 6;

/** corrida de armário. */
export const MAX_CABINET_RUN = 4;

/** split/AC. */
export const MAX_AC_UNIT = 3;

/** torre quente (forno + micro-ondas embutidos). */
export const MAX_APPLIANCE_COLUMN = 2;

/** máquina de lavar/secar (inclui empilhada). */
export const MAX_WASHER = 2;

/** coifa / depurador. */
export const MAX_HOOD = 2;

/** trechos sob escada. */
export const MAX_STAIR = 2;

/**
 * Diagonais do vão (prova de esquadro). Opcionais — não substituem
 * `diagonal_1` / `diagonal_2` do ambiente (etapas fixas em guide.js).
 * @param {string} kindLabel
 * @param {{ sectionOverride?: string }} [opts]
 * @returns {ElementDimSpec[]}
 */
export function openingDiagonalDims(kindLabel, opts = {}) {
  /** @type {Partial<ElementDimSpec>} */
  const extra = {};
  if (opts.sectionOverride) extra.sectionOverride = opts.sectionOverride;
  return [
    {
      dimKey: 'diagonal_1',
      kind: 'measure',
      required: () => false,
      defaultFace: 'int',
      image: 'assets/guide/diagonal.svg',
      ...extra,
      title: (n) => `${kindLabel} ${n} — diagonal 1 do vão (Dint)`,
      why: (n) =>
        `Prova de esquadro da ${kindLabel} ${n}: canto a canto oposto no plano do vão. Não substitui as diagonais do ambiente.`,
      how: () =>
        DIAGONAL_REFERENCE[1] +
        ' Olhe o vão de frente pelo interior. Meça entre os cantos internos; 3 leituras no mesmo par.',
      toolTip: () =>
        'Trena ou D9 Pro: canto interno a canto oposto do vão. Compare com a diagonal 2. 3 leituras no mesmo par.',
      measureRole: 'diagonal',
      measureAxis: null,
      measureFromNPA: false,
      measureLabel: (n) => `Diagonal 1 ${kindLabel} ${n}`,
    },
    {
      dimKey: 'diagonal_2',
      kind: 'measure',
      required: () => false,
      defaultFace: 'int',
      image: 'assets/guide/diagonal.svg',
      ...extra,
      title: (n) => `${kindLabel} ${n} — diagonal 2 do vão (Dint)`,
      why: (n) =>
        `Compara com a diagonal 1 da ${kindLabel} ${n}. Diferença grande = vão fora de esquadro (folha/módulo não fecha).`,
      how: () =>
        DIAGONAL_REFERENCE[2] +
        ' Olhe o vão de frente pelo interior. Meça entre os cantos internos; 3 leituras no mesmo par.',
      toolTip: () =>
        'Mesma ferramenta e mesma altura da diagonal 1. Compare os dois valores: diferença grande = fora de esquadro.',
      measureRole: 'diagonal',
      measureAxis: null,
      measureFromNPA: false,
      measureLabel: (n) => `Diagonal 2 ${kindLabel} ${n}`,
    },
  ];
}
