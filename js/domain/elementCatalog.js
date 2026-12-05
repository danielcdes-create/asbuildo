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
const MAX_DOOR_WINDOW_CURTAIN = 6;
const MAX_OUTLET = 8;
const MAX_SWITCH = 6;
/** pilar, rebaixo, bancada, rodapé, desnível, prumo e tipos “médios” novos. */
const MAX_STANDARD = 4;
/** geladeira, fogão, pia/tanque. */
const REDUCED_MAX = 2;
/** quadro elétrico (panel). */
const MAX_PANEL = 3;
/** nicho. */
const MAX_NICHE = 6;
/** corrida de armário. */
const MAX_CABINET_RUN = 4;
/** split/AC. */
const MAX_AC_UNIT = 3;
/** torre quente (forno + micro-ondas embutidos). */
const MAX_APPLIANCE_COLUMN = 2;
/** máquina de lavar/secar (inclui empilhada). */
const MAX_WASHER = 2;
/** coifa / depurador. */
const MAX_HOOD = 2;
/** trechos sob escada. */
const MAX_STAIR = 2;

/**
 * Diagonais do vão (prova de esquadro). Opcionais — não substituem
 * `diagonal_1` / `diagonal_2` do ambiente (etapas fixas em guide.js).
 * @param {string} kindLabel
 * @param {{ sectionOverride?: string }} [opts]
 * @returns {ElementDimSpec[]}
 */
function openingDiagonalDims(kindLabel, opts = {}) {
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

// ---------------------------------------------------------------------------
// door
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const DOOR_SPEC = {
  typeId: 'door',
  moduleId: 'door',
  defaultSection: 'C. Aberturas',
  fixedSteps: [],
  components: [
    {
      componentId: 'door',
      countKey: 'door',
      maxInstances: MAX_DOOR_WINDOW_CURTAIN,
      countLabel: (n) => `Porta ${n}`,
      dims: [
        {
          dimKey: 'width',
          kind: 'measure',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/door_width.svg',
          title: (n) => `Porta ${n} — largura do vão (Lint)`,
          why: (n) =>
            `Largura livre interna (Lint) da Porta ${n} — o que a folha/móvel “vê”. Marque no croqui qual é a ${n}.`,
          how: () =>
            `Vão livre entre batentes INTERNOS (Lint). Se medir o vão de alvenaria bruta ou contorno externo da esquadria, marque Ext (Lext). Notas: sentido de abertura e nome (ex.: “Porta 2 = banheiro”).`,
          toolTip: () =>
            'Trena de 5 m ou D9 Pro no vão LIVRE entre batentes internos (Lint). Laser no batente oposto; se o metal ofuscar, use a trena. 3 leituras no mesmo vão.',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura Porta ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'door' : undefined),
        },
        {
          dimKey: 'height',
          kind: 'measure',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/door_height.svg',
          title: (n) => `Porta ${n} — altura do vão (Aint)`,
          why: (n) => `Altura livre da Porta ${n} (NPA → verga interna).`,
          how: () =>
            `Do piso acabado (NPA) até a face inferior da verga / batente superior (Aint). Ext se for peitoril/verga pelo lado de fora.`,
          toolTip: () =>
            'D9 Pro na vertical (piso → verga) ou trena de 5 m. Apoie no NPA, não no batente inferior se ele for soleira alta. 3 leituras.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Altura Porta ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'door' : undefined),
        },
        {
          dimKey: 'to_corner',
          kind: 'measure',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/door_to_corner.svg',
          title: (n) => `Porta ${n} — distância até canto/pilar (Int)`,
          why: (n) => `Posiciona a Porta ${n} no croqui e nos módulos laterais (cota interna).`,
          how: () =>
            `Olhe a parede de frente pelo interior. Meça do canto esquerdo da parede até a borda esquerda do batente. Se usar um pilar ou o lado direito, identifique essa referência nas notas.`,
          toolTip: () =>
            'Trena de 5 m ou D9 Pro: batente (face Int) → canto/pilar. Anote no croqui se é à esquerda ou à direita da porta.',
          measureRole: 'length',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Posição Porta ${n}`,
        },
        {
          dimKey: 'thickness',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/clearance.svg',
          title: (n) => `Porta ${n} — espessura da alvenaria / revel`,
          why: (n) =>
            `Espessura do vão da Porta ${n} (alvenaria ou batente) — define o revel da folha e da marcenaria de arremate.`,
          how: () =>
            'Da face interna à face externa do vão (profundidade da parede no vão). 3 leituras no mesmo eixo.',
          toolTip: () =>
            'Trena na profundidade do vão (Int → Ext). Anote se mediu só o batente ou a alvenaria bruta.',
          measureRole: 'depth',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Espessura vão Porta ${n}`,
        },
        ...openingDiagonalDims('Porta'),
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// window
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const WINDOW_SPEC = {
  typeId: 'window',
  moduleId: 'window',
  // Sem defaultSection: as 3 dims declaram sectionOverride individualmente.
  fixedSteps: [],
  components: [
    {
      componentId: 'window',
      countKey: 'window',
      maxInstances: MAX_DOOR_WINDOW_CURTAIN,
      countLabel: (n) => `Janela ${n}`,
      dims: [
        {
          dimKey: 'sill_height',
          kind: 'measure',
          sectionOverride: 'B. Alturas / C. Aberturas',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/window_sill.svg',
          title: (n) => `Janela ${n} — altura do peitoril (Int)`,
          why: (n) =>
            `Peitoril da Janela ${n} (lado interno por padrão). Marque no croqui qual é a ${n}.`,
          how: () =>
            `Do NPA até a face superior do peitoril pelo lado INTERNO (Int). Se medir o peitoril pela fachada, marque Ext.`,
          toolTip: () =>
            'D9 Pro vertical ou trena: NPA → topo do peitoril (lado de dentro). Meça no centro do peitoril; se a pedra for irregular, use o ponto mais alto controlante.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Peitoril Janela ${n}`,
        },
        {
          dimKey: 'opening_height',
          kind: 'measure',
          sectionOverride: 'B. Alturas / C. Aberturas',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/window_opening_h.svg',
          title: (n) => `Janela ${n} — altura do vão (Aint)`,
          why: (n) => `Altura livre do vão da Janela ${n} (lado interno).`,
          how: () =>
            `Do peitoril interno até a verga/topo do vão (Aint). Ext se medir pelo lado da fachada.`,
          toolTip: () =>
            'D9 Pro vertical no vão (peitoril → verga Int). Trena de 5 m se o laser ofuscar no alumínio/vidro. 3 leituras no mesmo eixo.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: false,
          measureLabel: (n) => `Altura vão Janela ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'window' : undefined),
        },
        {
          dimKey: 'width',
          kind: 'measure',
          sectionOverride: 'C. Aberturas',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/window_width.svg',
          title: (n) => `Janela ${n} — largura do vão (Lint)`,
          why: (n) => `Largura do vão da Janela ${n} para marcenaria sob/ao lado (Lint).`,
          how: () =>
            `Largura do vão pelo lado INTERNO (Lint). Lext = contorno externo/fachada. Anote nº de folhas se deslizante.`,
          toolTip: () =>
            'D9 Pro horizontal no vão interno (face a face). Se o alumínio ofuscar o laser, use a trena de 5 m. Anote se for deslizante (nº de folhas).',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura Janela ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'window' : undefined),
        },
        {
          dimKey: 'to_corner',
          kind: 'measure',
          sectionOverride: 'C. Aberturas',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/door_to_corner.svg',
          title: (n) => `Janela ${n} — distância até canto (Int)`,
          why: (n) => `Posiciona a Janela ${n} no croqui e na corrida de marcenaria.`,
          how: () =>
            'Olhe a parede de frente pelo interior. Meça do canto esquerdo da parede até a borda esquerda do vão. Se usar outro canto, registre essa referência nas notas.',
          toolTip: () =>
            'Trena: vão da janela → canto. No card, escolha em qual parede está a janela.',
          measureRole: 'length',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Posição Janela ${n}`,
        },
        {
          dimKey: 'thickness',
          kind: 'measure',
          sectionOverride: 'C. Aberturas',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/clearance.svg',
          title: (n) => `Janela ${n} — espessura da alvenaria / peitoril`,
          why: () =>
            'Espessura do vão — revel, peitoril e profundidade útil da marcenaria sob a janela.',
          how: () => 'Da face interna à face externa do vão (ou profundidade do peitoril).',
          toolTip: () => 'Trena na profundidade do vão / peitoril.',
          measureRole: 'depth',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Espessura vão Janela ${n}`,
        },
        ...openingDiagonalDims('Janela', { sectionOverride: 'C. Aberturas' }),
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// pillar
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const PILLAR_SPEC = {
  typeId: 'pillar',
  moduleId: 'pillar',
  defaultSection: 'A. Planta baixa',
  fixedSteps: [],
  components: [
    {
      componentId: 'pillar',
      countKey: 'pillar',
      maxInstances: MAX_STANDARD,
      countLabel: (n) => `Pilar ${n}`,
      dims: [
        {
          dimKey: 'width',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/pillar_width.svg',
          title: (n) => `Pilar ${n} — largura (Lint)`,
          why: (n) => `Dimensão em planta do Pilar ${n}. Numere no croqui na ordem anti-horária.`,
          how: (n) => `Face mais larga do Pilar ${n} (acabada, lado do ambiente — Int).`,
          toolTip: () =>
            'Trena de 5 m ou D9 Pro na face mais larga do pilar (acabamento Int). Em pilares estreitos a trena costuma ser mais fácil. 3 leituras.',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura Pilar ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'pillar' : undefined),
        },
        {
          dimKey: 'depth',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/pillar_depth.svg',
          title: (n) => `Pilar ${n} — profundidade (Pint)`,
          why: (n) => `Quanto o Pilar ${n} “entra” no ambiente.`,
          how: (n) => `Face perpendicular à largura do Pilar ${n} (Int).`,
          toolTip: () =>
            'Trena de 5 m na face perpendicular à largura (quanto o pilar “entra” no cômodo). Confira no croqui o sentido da cota.',
          measureRole: 'depth',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Profundidade Pilar ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'pillar' : undefined),
        },
        {
          dimKey: 'to_wall_a',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/pillar_to_wall.svg',
          title: (n) => `Pilar ${n} — distância à parede adjacente (lado A, Int)`,
          why: (n) => `Posiciona o Pilar ${n}.`,
          how: () => `Do pilar até a parede de um lado (faces internas; anote qual no croqui).`,
          toolTip: () =>
            'D9 Pro ou trena: face do pilar → parede do lado A. Anote no croqui qual é o lado A (ex.: “para a janela”).',
          measureRole: 'length',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Pilar ${n} → parede A`,
        },
        {
          dimKey: 'to_wall_b',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/pillar_to_wall.svg',
          title: (n) => `Pilar ${n} — distância à parede adjacente (lado B, Int)`,
          why: (n) => `Fecha a posição do Pilar ${n}.`,
          how: () => `Do pilar até a outra parede de referência (Int).`,
          toolTip: () =>
            'Mesma ferramenta do lado A, na outra parede. Confira: vão A + largura do pilar + vão B ≈ comprimento da parede de fundo.',
          measureRole: 'length',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Pilar ${n} → parede B`,
        },
        {
          dimKey: 'clearance',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/clearance.svg',
          title: (n) => `Pilar ${n} — vão livre de circulação (Lint)`,
          why: () => 'Passagem e abertura de portas/móveis.',
          how: (n) => `Menor largura livre ao lado do Pilar ${n} no caminho principal (Int).`,
          toolTip: () =>
            'D9 Pro ou trena no menor vão livre ao lado do pilar (passagem). É o que a porta do móvel ou a circulação “vê”.',
          measureRole: 'length',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Vão livre Pilar ${n}`,
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// ceiling_drop
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const CEILING_DROP_SPEC = {
  typeId: 'ceiling_drop',
  moduleId: 'ceiling_drop',
  defaultSection: 'B. Alturas / Rebaixamento',
  fixedSteps: [
    {
      position: 'before',
      image: 'assets/guide/ceiling_height.svg',
      step: {
        id: 'ceiling_drop_intro',
        section: 'B. Alturas / Rebaixamento',
        kind: 'setup',
        title: 'Rebaixamento de teto — o que medir',
        why: 'Forro/gesso rebaixado muda o pé-direito útil, a marcenaria piso–teto / aéreos e o projeto de teto (sanca, iluminação, trilho).',
        how: 'No intake você disse quantos trechos de rebaixo existem. Cada “Rebaixo N” deve ser identificado no croqui (ex.: Rebaixo 1 = sobre a mesa; Rebaixo 2 = corredor). Meça o pé-direito sob o forro, a queda (degrau) e o tamanho em planta (comprimento × largura). Sem rebaixo? Desligue o módulo ou use N/A.',
        toolTip:
          'Primeiro desenhe no croqui o contorno de cada rebaixo. Ferramenta: D9 Pro na vertical; trena de 5 m se o gesso escuro “engolir” o laser. Comprimento e largura em planta: trena no piso projetando o contorno do forro.',
        unit: null,
        required: false,
      },
    },
  ],
  components: [
    {
      componentId: 'ceiling_drop',
      countKey: 'ceiling_drop',
      maxInstances: MAX_STANDARD,
      countLabel: (n) => `Rebaixo ${n}`,
      dims: [
        {
          dimKey: 'height_useful',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/ceiling_height.svg',
          title: (n) => `Rebaixo ${n} — pé-direito sob o rebaixo (piso → face inferior)`,
          why: (n) => `Altura útil sob o Rebaixo ${n} (o “teto” que se vê no forro).`,
          how: (n) =>
            `No trecho do Rebaixo ${n}: do NPA até a face inferior do forro rebaixado. Nas notas: onde fica (ex.: “sobre a mesa”). 3 leituras no mesmo ponto.`,
          toolTip: () =>
            'D9 Pro vertical do piso acabado até a face inferior do forro. Escada estável se precisar — nunca suba em móveis. 3 leituras.',
          measureRole: 'ceiling',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Pé-dir. sob Rebaixo ${n}`,
        },
        {
          dimKey: 'drop_depth',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/ceiling_height.svg',
          title: (n) => `Rebaixo ${n} — altura do rebaixo (profundidade do “degrau”)`,
          why: (n) => `Quanto o Rebaixo ${n} desce em relação ao teto mais alto / estrutural.`,
          how: () =>
            `Diferença entre o teto alto (ou laje) e a face inferior do rebaixo — meça o “degrau” vertical do rebaixo, ou meça os dois pés-direitos e anote a diferença. 3 leituras do mesmo vão vertical.`,
          toolTip: () =>
            'Se acessível: D9 Pro do forro rebaixado até o teto alto (degrau). Senão: meça os dois pés-direitos e anote a diferença nas notas.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: false,
          measureLabel: (n) => `Prof. Rebaixo ${n}`,
        },
        {
          dimKey: 'plan_length',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/ceiling_plan.svg',
          title: (n) => `Rebaixo ${n} — comprimento em planta`,
          why: (n) =>
            `Tamanho do Rebaixo ${n} no sentido longo (ex.: ao longo da mesa ou do corredor) — necessário para o projeto de gesso, não só a queda.`,
          how: () =>
            'No piso, meça o comprimento do contorno do forro rebaixado (marque com fita se o gesso não coincidir com uma parede). 3 leituras.',
          toolTip: () =>
            'Trena no piso, projetando o contorno do rebaixo. Se o forro for irregular, meça o maior trecho contínuo e anote nas notas.',
          measureRole: 'length',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Comp. em planta Rebaixo ${n}`,
        },
        {
          dimKey: 'plan_width',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/ceiling_plan.svg',
          title: (n) => `Rebaixo ${n} — largura em planta`,
          why: () =>
            'Largura do trecho de forro (perpendicular ao comprimento) — fecha o retângulo do gesso em planta.',
          how: () =>
            'No piso, meça a largura do contorno do forro rebaixado (parede a borda do rebaixo, ou borda a borda). 3 leituras.',
          toolTip: () =>
            'Trena no piso, perpendicular ao comprimento. Rebaixo só numa faixa (ex. sobre a mesa): largura = essa faixa, não o cômodo inteiro.',
          measureRole: 'width',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Larg. em planta Rebaixo ${n}`,
        },
        ...[1, 2, 3, 4].map((corner) => ({
          dimKey: `underside_corner_${corner}`,
          kind: /** @type {const} */ ('measure'),
          required: () => false,
          image: 'assets/guide/ceiling_height.svg',
          title: (n) => `Rebaixo ${n} — cantos da face inferior, canto ${corner}`,
          why: (n) =>
            `Altura do piso acabado até o canto ${corner} da face inferior do Rebaixo ${n}. O mínimo e o máximo usam só os cantos medidos e não mudam o corpo rígido do nicho.`,
          how: () =>
            'Meça este canto. Não copie a altura única do rebaixo para os quatro cantos. Canto ausente fica de fora e não entra como zero.',
          toolTip: () =>
            'D9 Pro na vertical, do piso acabado até a face inferior neste canto. Três leituras do mesmo ponto.',
          measureRole: /** @type {const} */ ('ceiling'),
          measureAxis: /** @type {const} */ ('Y'),
          measureFromNPA: true,
          measureLabel: (n) => `Canto ${corner} da face inferior, Rebaixo ${n}`,
        })),
        {
          dimKey: 'notes',
          kind: 'note',
          required: () => false,
          image: 'assets/guide/generic_note.svg',
          title: (n) => `Rebaixo ${n} — tipo e observações`,
          why: () => 'Formato, iluminação e interferências não cabem só no número.',
          how: () =>
            'Anote: gesso liso ou sanca; spots/fita LED; se o trilho de cortina entra no rebaixo; se o rebaixo é ilha (solto) ou encosta na parede.',
          toolTip: () => 'Texto livre: “rebaixo sobre a mesa, 4 spots, trilho no forro alto”.',
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// counter
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const COUNTER_SPEC = {
  typeId: 'counter',
  moduleId: 'counter',
  defaultSection: 'D. Bancadas e fixos',
  fixedSteps: [],
  components: [
    {
      componentId: 'counter',
      countKey: 'counter',
      maxInstances: MAX_STANDARD,
      countLabel: (n) => `Bancada ${n}`,
      dims: [
        {
          dimKey: 'length',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/counter_length.svg',
          title: (n) => `Bancada ${n} — comprimento (Cint)`,
          why: (n) => `Comprimento do trecho da Bancada ${n}.`,
          how: (n) =>
            `Ao longo do trecho ${n} (anti-horário no croqui, faces internas). Trechos em L = bancadas separadas se qtd > 1.`,
          toolTip: () =>
            'D9 Pro ao longo da parede (ou trena em trechos curtos): comprimento do trecho de tampo face a face. Em L, meça só este trecho N.',
          measureRole: 'length',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Comprimento Bancada ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'counter' : undefined),
        },
        {
          dimKey: 'depth',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/counter_depth.svg',
          title: (n) => `Bancada ${n} — profundidade (Pint)`,
          why: () => 'Profundidade de marcenaria e cuba.',
          how: (n) => `Da parede até a borda frontal da Bancada ${n} (Int).`,
          toolTip: () =>
            'Trena de 5 m (ou D9 Pro em vão curto): parede de fundo → borda frontal do tampo. Inclui a projeção da pedra se houver.',
          measureRole: 'depth',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Profundidade Bancada ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'counter' : undefined),
        },
        {
          dimKey: 'height',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/countertop_height.svg',
          title: (n) => `Bancada ${n} — altura (NPA → tampo)`,
          why: () => 'Altura do tampo para módulos e ergonomia (sem Int/Ext — referência NPA).',
          how: (n) => `Do piso acabado até a face superior da Bancada ${n}.`,
          toolTip: () =>
            'Trena ou D9 Pro vertical: NPA → face superior do tampo. Se o piso desnivelar, use o ponto mais baixo sob a bancada (seguro).',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Altura Bancada ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'counter' : undefined),
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// fridge
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const FRIDGE_SPEC = {
  typeId: 'fridge',
  moduleId: 'fridge',
  defaultSection: 'D. Eletros',
  fixedSteps: [],
  components: [
    {
      componentId: 'fridge',
      countKey: 'fridge',
      maxInstances: REDUCED_MAX,
      countLabel: (n) => `Geladeira ${n}`,
      dims: [
        {
          dimKey: 'width',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/fridge_width.svg',
          title: (n) => `Geladeira ${n} — largura (Lint)`,
          why: (n) => `Nicho da Geladeira ${n}.`,
          how: () =>
            'Largura máxima do corpo (portas fechadas). Face Int = cota do vão/nicho no ambiente.',
          toolTip: () =>
            'Trena de 5 m na largura máxima do corpo (portas fechadas) ou no vão do nicho se o aparelho ainda não estiver. 3 leituras.',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura Geladeira ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'fridge' : undefined),
        },
        {
          dimKey: 'depth',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/fridge_depth.svg',
          title: (n) => `Geladeira ${n} — profundidade (Pint)`,
          why: () => 'Alinhamento e circulação.',
          how: () => 'Da traseira/parede até a parte mais saliente da frente (Int).',
          toolTip: () =>
            'Trena: parede/traseira → ponto mais saliente da frente (puxador conta). Define se a porta do móvel ao lado abre sem bater.',
          measureRole: 'depth',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Profundidade Geladeira ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'fridge' : undefined),
        },
        {
          dimKey: 'height',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/fridge_height.svg',
          title: (n) => `Geladeira ${n} — altura (NPA)`,
          why: () => 'Armários altos e ventilação (sem Int/Ext).',
          how: () => 'Do piso até o topo do aparelho.',
          toolTip: () =>
            'D9 Pro vertical ou trena: NPA → topo do aparelho. Reserve folga de ventilação no croqui se o projeto pedir.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Altura Geladeira ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'fridge' : undefined),
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// stove
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const STOVE_SPEC = {
  typeId: 'stove',
  moduleId: 'stove',
  defaultSection: 'D. Eletros',
  fixedSteps: [],
  components: [
    {
      componentId: 'stove',
      countKey: 'stove',
      maxInstances: REDUCED_MAX,
      countLabel: (n) => `Fogão ${n}`,
      dims: [
        {
          dimKey: 'width',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/stove_width.svg',
          title: (n) => `Fogão ${n} — largura (Lint)`,
          why: (n) => `Vão do Fogão ${n}.`,
          how: () =>
            'Largura total no lugar de uso (Int). Localize gás visualmente (não force conexões).',
          toolTip: () =>
            'Trena de 5 m na largura total do fogão/cooktop no lugar de uso. Cuidado se o fogão estiver quente — espere esfriar. Localize o gás visualmente (não force conexões).',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura Fogão ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'stove' : undefined),
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// sink
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const SINK_SPEC = {
  typeId: 'sink',
  moduleId: 'sink_tank',
  defaultSection: 'D. Pia / tanque',
  fixedSteps: [],
  components: [
    {
      componentId: 'sink',
      countKey: 'sink',
      maxInstances: REDUCED_MAX,
      countLabel: (n) => `Pia/tanque ${n}`,
      dims: [
        {
          dimKey: 'outer',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/sink_outer.svg',
          title: (n) => `Pia/tanque ${n} — largura externa (Lint)`,
          why: (n) => `Dimensão externa da cuba/tanque ${n}.`,
          how: () => 'Largura externa principal (Int). Notas: cozinha ou serviço.',
          toolTip: () =>
            'Trena de 5 m na largura externa principal da cuba/tanque (borda a borda). Anote se é cozinha ou área de serviço.',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura externa Pia ${n}`,
        },
        {
          dimKey: 'height',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/tank_height.svg',
          title: (n) => `Pia/tanque ${n} — altura (NPA → borda)`,
          why: () => 'Alinha marcenaria e tampo (sem Int/Ext).',
          how: () => 'Do piso até a borda superior.',
          toolTip: () =>
            'Trena: NPA → borda superior. Piso seco (área molhada escorrega). Se o piso desnivelar, use o ponto mais baixo sob a pia.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Altura Pia ${n}`,
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// mep (2 componentes: outlet + switch, intercalados por instância)
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const MEP_SPEC = {
  typeId: 'mep',
  moduleId: 'mep',
  defaultSection: 'E. Instalações',
  fixedSteps: [
    {
      position: 'after',
      image: 'assets/guide/water_note.svg',
      step: {
        id: 'water_point_note',
        section: 'E. Instalações',
        kind: 'note',
        title: 'Pontos de água, esgoto e gás (descritivo)',
        why: 'MEP é essencial para as-built seguro.',
        how: 'Nas notas: localize água, esgoto, ralos e gás (altura aproximada se visível). Não desconecte registros sem necessidade.',
        toolTip:
          'Etapa descritiva: escreva onde ficam água, esgoto e gás. Só meça altura com trena se o ponto for acessível e seguro — nunca force registros.',
        unit: null,
        required: false,
      },
    },
  ],
  components: [
    {
      componentId: 'outlet',
      countKey: 'outlet',
      maxInstances: MAX_OUTLET,
      countLabel: (n) => `Tomada ${n}`,
      dims: [
        {
          dimKey: 'position_x',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/outlet_height.svg',
          title: (n) => `Tomada ${n} — centro a partir do canto esquerdo`,
          why: (n) => `Posição horizontal do centro da Tomada ${n} ao longo da parede.`,
          how: (n) => `Do canto esquerdo da parede, visto de frente, até o centro da Tomada ${n}.`,
          toolTip: () => 'Trena ao longo da parede até o centro da placa. Não use a borda.',
          measureRole: 'length',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Centro X Tomada ${n}`,
        },
        {
          dimKey: 'height',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/outlet_height.svg',
          title: (n) => `Tomada ${n} — altura do centro ao piso acabado`,
          why: (n) => `Altura do centro da Tomada ${n} a partir do piso acabado.`,
          how: (n) => `Do piso acabado (NPA) ao centro da Tomada ${n}.`,
          toolTip: () => 'Trena de 5 m: piso acabado → centro da tomada. Não force plugues.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Altura Tomada ${n}`,
        },
        {
          dimKey: 'plate_width',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/outlet_height.svg',
          title: (n) => `Tomada ${n} — largura da placa`,
          why: (n) => `Largura da placa da Tomada ${n}. O centro já medido não muda.`,
          how: () => 'De uma borda lateral da placa à outra.',
          toolTip: () => '3 leituras da largura da própria placa.',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura da placa Tomada ${n}`,
        },
        {
          dimKey: 'plate_height',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/outlet_height.svg',
          title: (n) => `Tomada ${n} — altura da placa`,
          why: (n) => `Altura da placa da Tomada ${n}, da base ao topo da peça.`,
          how: () => 'Da base ao topo da própria placa, não até o piso.',
          toolTip: () => '3 leituras da altura da placa.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: false,
          measureLabel: (n) => `Altura da placa Tomada ${n}`,
        },
        {
          dimKey: 'plate_depth',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/outlet_height.svg',
          title: (n) => `Tomada ${n} — profundidade da placa`,
          why: (n) => `Quanto a placa da Tomada ${n} avança a partir da face da parede.`,
          how: () => 'Da face da parede até a face frontal da placa.',
          toolTip: () => '3 leituras da projeção da placa.',
          measureRole: 'depth',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Profundidade da placa Tomada ${n}`,
        },
        {
          dimKey: 'service',
          kind: 'note',
          required: () => false,
          image: 'assets/guide/generic_note.svg',
          title: (n) => `Tomada ${n} — tipo de serviço`,
          why: () => 'O serviço distingue energia, rede, coaxial, HDMI e ar-condicionado.',
          how: () => 'Escreva um destes: energia, rede, coaxial, HDMI ou ar-condicionado.',
          toolTip: () => 'Texto do serviço. Não invente milímetro.',
        },
      ],
    },
    {
      componentId: 'switch',
      countKey: 'switch',
      maxInstances: MAX_SWITCH,
      countLabel: (n) => `Interruptor ${n}`,
      dims: [
        {
          dimKey: 'position_x',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/switch_height.svg',
          title: (n) => `Interruptor ${n} — centro a partir do canto esquerdo`,
          why: (n) => `Posição horizontal do centro do Interruptor ${n} ao longo da parede.`,
          how: (n) =>
            `Do canto esquerdo da parede, visto de frente, até o centro do Interruptor ${n}.`,
          toolTip: () => 'Trena ao longo da parede até o centro. Não use a borda.',
          measureRole: 'length',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Centro X Interruptor ${n}`,
        },
        {
          dimKey: 'height',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/switch_height.svg',
          title: (n) => `Interruptor ${n} — altura do centro ao piso acabado`,
          why: (n) => `Altura do centro do Interruptor ${n} a partir do piso acabado.`,
          how: (n) => `Do piso acabado (NPA) ao centro do Interruptor ${n}.`,
          toolTip: () =>
            'Trena de 5 m: piso acabado → centro do interruptor. Marque no croqui qual é o N.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Altura Interruptor ${n}`,
        },
        {
          dimKey: 'plate_width',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/switch_height.svg',
          title: (n) => `Interruptor ${n} — largura da placa`,
          why: (n) => `Largura da placa do Interruptor ${n}. O centro já medido não muda.`,
          how: () => 'De uma borda lateral da placa à outra.',
          toolTip: () => '3 leituras da largura da própria placa.',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura da placa Interruptor ${n}`,
        },
        {
          dimKey: 'plate_height',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/switch_height.svg',
          title: (n) => `Interruptor ${n} — altura da placa`,
          why: (n) => `Altura da placa do Interruptor ${n}.`,
          how: () => 'Da base ao topo da própria placa, não até o piso.',
          toolTip: () => '3 leituras da altura da placa.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: false,
          measureLabel: (n) => `Altura da placa Interruptor ${n}`,
        },
        {
          dimKey: 'plate_depth',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/switch_height.svg',
          title: (n) => `Interruptor ${n} — profundidade da placa`,
          why: (n) => `Quanto a placa do Interruptor ${n} avança a partir da face da parede.`,
          how: () => 'Da face da parede até a face frontal da placa.',
          toolTip: () => '3 leituras da projeção da placa.',
          measureRole: 'depth',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Profundidade da placa Interruptor ${n}`,
        },
        {
          dimKey: 'service',
          kind: 'note',
          required: () => false,
          image: 'assets/guide/generic_note.svg',
          title: (n) => `Interruptor ${n} — tipo de serviço`,
          why: () => 'O serviço distingue energia, rede, coaxial, HDMI e ar-condicionado.',
          how: () => 'Escreva um destes: energia, rede, coaxial, HDMI ou ar-condicionado.',
          toolTip: () => 'Texto do serviço. Não invente milímetro.',
        },
      ],
    },
    {
      componentId: 'panel',
      countKey: 'panel',
      maxInstances: MAX_PANEL,
      countLabel: (n) => `Quadro elétrico ${n}`,
      dims: [
        {
          dimKey: 'width',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/generic_note.svg',
          title: (n) => `Quadro elétrico ${n} — largura`,
          why: () =>
            'Largura do quadro: tem de continuar acessível — restringe onde o armário pode ir.',
          how: () =>
            'Largura externa do quadro (ou da caixa de medidor). Notas: parede e se a porta abre para o cômodo.',
          toolTip: () => 'Trena: largura da caixa. Não abra o quadro se não for eletricista.',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura quadro ${n}`,
        },
        {
          dimKey: 'height',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/generic_note.svg',
          title: (n) => `Quadro elétrico ${n} — altura da caixa`,
          why: () => 'Altura da caixa (não a cota ao piso).',
          how: () => 'Da base ao topo da caixa do quadro.',
          toolTip: () => 'Trena na vertical sobre a caixa.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: false,
          measureLabel: (n) => `Altura caixa quadro ${n}`,
        },
        {
          dimKey: 'height_npa',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/outlet_height.svg',
          title: (n) => `Quadro elétrico ${n} — altura da base ao piso (NPA)`,
          why: () => 'Posiciona o quadro no croqui e na zona de armário.',
          how: () => 'Do NPA até a base da caixa.',
          toolTip: () => 'Trena: NPA → base do quadro.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Base quadro ${n} (NPA)`,
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// baseboard
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const BASEBOARD_SPEC = {
  typeId: 'baseboard',
  moduleId: 'baseboard',
  // aiScope.js's ELEMENT_TO_QTY não tem chave "baseboard" hoje (assimetria
  // pré-existente preservada — brief F2 resolução 25).
  excludeFromAiQty: true,
  defaultSection: 'B. Alturas / Rodapé',
  fixedSteps: [
    {
      position: 'before',
      image: 'assets/guide/baseboard_note.svg',
      step: {
        id: 'baseboard_intro',
        section: 'B. Alturas / Rodapé',
        kind: 'note',
        title: 'Rodapé — trechos e onde existe',
        why: 'Nem todas as paredes têm o mesmo rodapé (ou rodapé nenhum). Marcenaria precisa de altura e projeção por trecho distinto.',
        how: 'No intake você escolhe quantos trechos medir (1 se tudo for igual; 2+ se alturas/espessuras mudarem). Para cada trecho: anote nas notas quais paredes (ex. “P1–P3”) e meça altura + espessura. Trecho sem rodapé: N/A — não invente zero. Material (PVC/madeira/cerâmica) nas notas.',
        toolTip:
          'Foto com trena ao lado do rodapé ajuda. 1 trecho típico em cozinha retangular; suba a qtd se a projeção ou altura mudar entre paredes.',
        unit: null,
        required: false,
      },
    },
  ],
  components: [
    {
      componentId: 'baseboard',
      countKey: 'baseboard',
      maxInstances: MAX_STANDARD,
      countLabel: (n) => `Rodapé ${n}`,
      dims: [
        {
          dimKey: 'height',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/baseboard_height.svg',
          title: (n) => `Rodapé ${n} — altura (NPA → topo)`,
          why: (n) => `Altura do trecho ${n} define sapata e recorte de módulo baixo nesse trecho.`,
          how: (n) =>
            `Só meça onde o trecho ${n} existe. Do NPA até o topo. Nas notas: quais paredes (ex. “P1 e P2”). Sem rodapé neste trecho? Botão N/A — não digite zero.`,
          toolTip: () =>
            'Trena ou régua: NPA → topo do rodapé neste trecho. Sem rodapé? N/A. Preferência: menor altura se variar no mesmo trecho.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Altura Rodapé ${n}`,
          measureRoleGroup: (n) => `baseboard_${n}`,
        },
        {
          dimKey: 'thickness',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/baseboard_thickness.svg',
          title: (n) => `Rodapé ${n} — espessura / projeção`,
          why: (n) => `Projeção do trecho ${n} reduz profundidade útil do móvel junto à parede.`,
          how: (n) =>
            `Só se houver rodapé no trecho ${n}: da face da parede acabada até a face mais saliente. Nas notas: paredes cobertas. Ausente? N/A.`,
          toolTip: () =>
            'Trena: face da parede → face saliente do rodapé (trecho N). Ausente? N/A.',
          measureRole: 'depth',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Espessura Rodapé ${n}`,
          measureRoleGroup: (n) => `baseboard_${n}`,
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// floor_level
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const FLOOR_LEVEL_SPEC = {
  typeId: 'floor_level',
  moduleId: 'floor_levelness',
  aiElementKey: 'floor_levelness',
  defaultSection: 'Desnível de piso',
  fixedSteps: [
    {
      position: 'before',
      // D-C1: arte dedicada (não reuso genérico de slope/datum/janela).
      image: 'assets/guide/floor_level.svg',
      step: {
        id: 'floor_level_intro',
        section: 'Desnível de piso',
        kind: 'setup',
        title: 'Desnível de piso — o que é um “par” (2 pontos no chão)',
        why: 'Se o piso “anda” (inclina), porta e marcenaria sofrem. Um par mostra quanto sobe/desce entre dois pontos.',
        how: 'Em linguagem simples: 1) marque o ponto A no chão e leia a cota (h1); 2) marque o ponto B e leia h2; 3) meça no PISO a distância L entre A e B (linha reta horizontal — não a diagonal no ar). O app calcula a inclinação. 1 par costuma bastar; 2 se o piso anda em direções diferentes. Ref. práticas NBR 9050 (transversal ≤2%, etc.).',
        toolTip:
          '1 par = A + B + L no chão. Ferramentas: nível a laser (ou bolha) + trena/D9 Pro no piso para L. Nunca meça L no ar na diagonal.',
        unit: null,
        required: false,
      },
    },
  ],
  components: [
    {
      componentId: 'floor_level',
      countKey: 'floor_pair',
      maxInstances: MAX_STANDARD,
      countLabel: (n) => `Par no piso ${n}`,
      dims: [
        {
          dimKey: 'h1',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/floor_level.svg',
          title: (n) => `Par no piso ${n} — ponto A (cota h1)`,
          why: (n) => `Primeiro dos dois pontos do par ${n} no chão.`,
          how: (n) =>
            `Ponto A do par ${n}: leia a cota de nível (ou altura de referência) e marque A no croqui com fita crepe. 3 leituras se usar trena; se laser de piso, repita a leitura 3×.`,
          toolTip: () =>
            'Laser de linha/nível no ponto A; se usar trena vertical, 3 leituras. Marque “A” no croqui com fita crepe.',
          measureRole: 'level',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Cota piso h1 (par ${n})`,
        },
        {
          dimKey: 'h2',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/floor_level.svg',
          title: (n) => `Par no piso ${n} — ponto B (cota h2)`,
          why: (n) => `Segundo ponto do par ${n} no chão (o “par” é A + B + distância).`,
          how: (n) =>
            `Ponto B do mesmo par ${n}, com o mesmo método de A. A diferença |h1 − h2| é quanto o piso sobe/desce entre A e B.`,
          toolTip: () =>
            'Mesmo método e mesma referência de h1, no ponto B do par. Marque “B” no croqui. Δh = |h1 − h2|.',
          measureRole: 'level',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Cota piso h2 (par ${n})`,
        },
        {
          dimKey: 'L',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/floor_level.svg',
          title: (n) => `Par no piso ${n} — distância no chão (L)`,
          why: () =>
            'Sem a distância no chão o app não calcula a inclinação (quanto sobe por metro).',
          how: (n) =>
            `Meça no PISO a distância em linha reta entre A e B do par ${n}. Não meça na diagonal no ar. Com h1, h2 e L o app calcula se o piso “anda”.`,
          toolTip: () =>
            'Trena de 5 m ou D9 Pro no PISO entre A e B (linha reta horizontal). Não meça no ar na diagonal. i = Δh/L.',
          measureRole: 'length',
          measureAxis: null,
          measureFromNPA: false,
          measureLabel: (n) => `Distância L par piso ${n}`,
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// wall_plumb
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const WALL_PLUMB_SPEC = {
  typeId: 'wall_plumb',
  moduleId: 'wall_plumb',
  defaultSection: 'Desnível de parede (desaprumo)',
  fixedSteps: [
    {
      position: 'before',
      // D-C1: arte dedicada (não reuso genérico de slope/datum/janela).
      image: 'assets/guide/wall_plumb.svg',
      step: {
        id: 'wall_plumb_intro',
        section: 'Desnível de parede (desaprumo)',
        kind: 'setup',
        title: 'Prumo da parede — se a parede “cai” (não é “pano de prato”)',
        why: 'Parede fora de prumo (desaprumo) atrapalha armário alto, revestimento e esquadria.',
        how: 'Em linguagem simples: em cada trecho de parede (1 “prumo” no intake), meça (1) quanto a face se afasta da vertical (Δx, em mm) com fio de prumo ou laser, e (2) a altura H em que você mediu. O app vira isso em mm por metro. Priorize paredes onde vai marcenaria alta. Anote se “cai” para dentro ou para fora. Ref. prática marcenaria: até 5 mm/m ou 15 mm.',
        toolTip:
          'Não é pano de prato: é trecho de parede. Ferramentas: laser/fio de prumo + trena. Meça Δx (afastamento da vertical) e H (altura).',
        unit: null,
        required: false,
      },
    },
  ],
  components: [
    {
      componentId: 'wall_plumb',
      countKey: 'wall_plumb',
      maxInstances: MAX_STANDARD,
      countLabel: (n) => `Prumo parede ${n}`,
      dims: [
        {
          dimKey: 'delta_x',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/wall_plumb.svg',
          title: (n) => `Prumo parede ${n} — quanto a parede “cai” (Δx)`,
          why: (n) => `Afastamento horizontal da vertical no trecho ${n} (numere no croqui).`,
          how: () =>
            `Com fio de prumo ou laser, meça quantos mm a face da parede se afasta da linha vertical. 3 leituras. Nas notas: qual parede e se cai para dentro ou para fora.`,
          toolTip: () =>
            'Fio de prumo ou laser de prumo; trena no afastamento horizontal Δx entre a linha de prumo e a face da parede. Notas: para dentro ou para fora.',
          measureRole: 'plumb',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Δx desaprumo ${n}`,
        },
        {
          dimKey: 'height',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/wall_plumb.svg',
          title: (n) => `Prumo parede ${n} — altura da leitura (H)`,
          why: () => 'Sem a altura, o app não calcula “quantos mm por metro” a parede cai.',
          how: () =>
            `Altura vertical entre a base (piso ou marca) e o ponto onde mediu o afastamento Δx. 3 leituras. Com Δx e H o app calcula o desaprumo.`,
          toolTip: () =>
            'D9 Pro vertical ou trena: altura H entre a base de referência e o ponto onde leu Δx. i (mm/m) = (Δx/H)×1000.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `H desaprumo ${n}`,
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// curtain
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const CURTAIN_SPEC = {
  typeId: 'curtain',
  moduleId: 'curtains',
  defaultSection: 'Cortinas / persianas',
  fixedSteps: [
    {
      position: 'before',
      // D-C1: arte dedicada (não reuso genérico de slope/datum/janela).
      image: 'assets/guide/curtain.svg',
      step: {
        id: 'curtain_intro',
        section: 'Cortinas / persianas',
        kind: 'setup',
        title: 'Cortinas / persianas — o que medir (vão + laterais + folga)',
        why: 'Cortina, persiana, rolo ou blackout precisa do vão livre, laterais para stack/painel e folga de profundidade (prateleira, ripado, puxador). Ex.: porta de vidro da sala para a varanda. Este módulo não substitui “Porta” no croqui de marcenaria — se quiser batente e distância ao canto, ligue também o módulo Porta.',
        how: 'Para cada vão no croqui (Cortina 1, 2…): (1) largura e altura do vão de vidro/esquadria; (2) altura de queda desejada (piso a piso ou peitoril); (3) laterais livres esquerda/direita até a parede ou painel; (4) folga de profundidade se houver prateleira/móvel na frente do trilho (ex.: “5 cm críticos”); (5) altura do ponto de fixação do trilho (teto ou parede). Nas notas: tipo (cortina / persiana / rolo) e se o trilho é no teto ou na parede. Porta de vidro: pode medir a porta no módulo Porta e o pacote cortina aqui — ou só cortina se a porta já estiver documentada.',
        toolTip:
          'Pense no croqui da sala: porta de vidro + laterais + folga da prateleira. D9 Pro ou trena de 5 m; 3 leituras por ponto. Prefira mm.',
        unit: null,
        required: false,
      },
    },
  ],
  components: [
    {
      componentId: 'curtain',
      countKey: 'curtain',
      maxInstances: MAX_DOOR_WINDOW_CURTAIN,
      countLabel: (n) => `Cortina/persiana ${n}`,
      dims: [
        {
          dimKey: 'opening_width',
          kind: 'measure',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/curtain.svg',
          title: (n) => `Cortina/persiana ${n} — largura do vão (Lint)`,
          why: (n) =>
            `Largura livre do vão ${n} (porta de vidro, janela ou abertura) — base para tecido, lâminas ou rolo.`,
          how: () =>
            `Face a face do vão INTERNO (Lint): batente a batente ou vidro a vidro, o que a cortina/persiana “enxerga”. Marque no croqui (ex.: “porta sala→varanda”). 3 leituras.`,
          toolTip: () =>
            'D9 Pro ou trena no vão livre interno (porta de vidro / janela). Metal ofusca laser? Use a trena. 3 leituras no mesmo vão.',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura vão cortina ${n}`,
        },
        {
          dimKey: 'opening_height',
          kind: 'measure',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/curtain.svg',
          title: (n) => `Cortina/persiana ${n} — altura do vão (Aint)`,
          why: (n) => `Altura livre do vão ${n} (peitoril/piso → verga) para a peça e o trilho.`,
          how: () =>
            `Do peitoril (ou do NPA se for porta piso a teto) até a face inferior da verga / batente superior, pelo lado INTERNO. Porta de vidro de piso: NPA → verga. 3 leituras.`,
          toolTip: () =>
            'D9 Pro vertical no vão (piso ou peitoril → verga). Porta de varanda costuma ser NPA → verga. 3 leituras.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: false,
          measureLabel: (n) => `Altura vão cortina ${n}`,
        },
        {
          dimKey: 'drop_height',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/curtain.svg',
          title: (n) => `Cortina/persiana ${n} — altura de queda (NPA → bainha)`,
          why: () =>
            'Define o comprimento do tecido/lâmina: do trilho (ou do teto) até onde a peça termina no piso ou peitoril.',
          how: () =>
            `Do NPA até o ponto onde a cortina/persiana deve terminar (piso acabado, soleira ou peitoril). Se o trilho for no teto, compare com o pé-direito. Notas: “toca o piso” ou “2 cm acima”. 3 leituras.`,
          toolTip: () =>
            'Trena ou D9 Pro: NPA → ponto da bainha desejada (quase sempre o piso em cortina de sala). Folga de 1–2 cm se não quiser arrastar.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Queda cortina ${n}`,
        },
        {
          dimKey: 'track_height',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/curtain.svg',
          title: (n) => `Cortina/persiana ${n} — altura do trilho / fixação (NPA)`,
          why: () =>
            'Onde o trilho, suporte de persiana ou rolo será fixado (teto ou parede alta).',
          how: () =>
            `Do NPA até o ponto de fixação (face do teto/forro se for trilho no teto; ou marca na parede). 3 leituras. Notas: “trilho no teto” ou “suporte na parede”.`,
          toolTip: () =>
            'D9 Pro vertical: NPA → teto (trilho embutido/aparente) ou marca na parede. Prefira o mesmo ponto em que o instalador vai furar.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Altura trilho cortina ${n}`,
        },
        {
          dimKey: 'side_left',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/curtain.svg',
          title: (n) => `Cortina/persiana ${n} — lateral esquerda livre (Int)`,
          why: () =>
            'Espaço à esquerda do vão para stack de cortina, painel ripado ou retorno do trilho (ex. painel 30 cm no croqui).',
          how: () =>
            `Do batente/esquadria do lado ESQUERDO até a parede, canto ou face do painel. Marque “E” no croqui. Se não houver lateral (vão de canto a canto), N/A. 3 leituras.`,
          toolTip: () =>
            'Trena: batente esquerdo do vão → parede/painel. Serve para stack e para painel/ripado ao lado da porta de vidro.',
          measureRole: 'length',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Lateral E cortina ${n}`,
        },
        {
          dimKey: 'side_right',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/curtain.svg',
          title: (n) => `Cortina/persiana ${n} — lateral direita livre (Int)`,
          why: () => 'Espaço à direita do vão (mesmo papel da lateral esquerda).',
          how: () =>
            `Do batente/esquadria do lado DIREITO até a parede, canto ou painel. Marque “D” no croqui. Sem lateral? N/A. 3 leituras.`,
          toolTip: () =>
            'Trena: batente direito do vão → parede/painel. No croqui da sala, costuma ser o lado do painel/prateleira.',
          measureRole: 'length',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Lateral D cortina ${n}`,
        },
        {
          dimKey: 'depth_clearance',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/curtain.svg',
          title: (n) => `Cortina/persiana ${n} — folga de profundidade (parede → obstáculo)`,
          why: () =>
            'Folga crítica entre a parede/trilho e prateleira, móvel ou ripado na frente — se for pequena, a cortina/persiana bate (ex. “5 cm gap” no croqui).',
          how: () =>
            `Da face da parede (ou do plano do trilho) até a borda mais próxima do obstáculo à frente (prateleira, nicho, puxador). Se não houver obstáculo, N/A e anote “vão livre”. 3 leituras. Notas: “folga prateleira 5 cm”.`,
          toolTip: () =>
            'Trena curta: parede/trilho → borda da prateleira ou painel. Este é o “gap crítico” do croqui — meça com calma.',
          measureRole: 'depth',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Folga profundidade cortina ${n}`,
        },
        {
          dimKey: 'notes',
          kind: 'note',
          required: () => false,
          image: 'assets/guide/curtain.svg',
          title: (n) => `Cortina/persiana ${n} — tipo e observações`,
          why: () => 'Tipo de peça e restrições não cabem só no número.',
          how: () =>
            `Anote: cortina / persiana / rolo / blackout; trilho no teto ou parede; se há painel ripado, AC, interruptor no caminho; sentido de abertura da porta de vidro; se precisa cobrir só o vão ou parede inteira.`,
          toolTip: () =>
            'Texto livre: “persiana rolo blackout, trilho no teto, painel 30 cm à direita, folga prateleira 5 cm”.',
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// niche (F3.b)
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const NICHE_SPEC = {
  typeId: 'niche',
  moduleId: 'niche',
  aiElementKey: 'niche',
  defaultSection: 'D. Nichos e marcenaria',
  fixedSteps: [],
  components: [
    {
      componentId: 'niche',
      countKey: 'niche',
      maxInstances: MAX_NICHE,
      countLabel: (n) => `Nicho ${n}`,
      dims: [
        {
          dimKey: 'width',
          kind: 'measure',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/generic_note.svg',
          title: (n) => `Nicho ${n} — largura interna (Lint)`,
          why: (n) =>
            `Largura livre do Nicho ${n}: é o que a prateleira ou o módulo vai ter que caber.`,
          how: () =>
            'Face a face INTERNA do nicho, no ponto mais estreito. Se o revestimento variar, meça no topo, no meio e na base e registre a menor nas notas.',
          toolTip: () =>
            'D9 Pro ou trena de 5 m, face a face interna. Se o nicho for revestido, meça sobre o revestimento acabado. 3 leituras.',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura Nicho ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'niche' : undefined),
        },
        {
          dimKey: 'height',
          kind: 'measure',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/generic_note.svg',
          title: (n) => `Nicho ${n} — altura interna`,
          why: (n) => `Altura livre do Nicho ${n} (fundo/teto do vão).`,
          how: () =>
            'Do fundo do nicho (ou base interna) até o teto interno do vão, no ponto mais baixo se houver irregularidade.',
          toolTip: () => 'Trena ou laser na vertical dentro do nicho. 3 leituras.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: false,
          measureLabel: (n) => `Altura Nicho ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'niche' : undefined),
        },
        {
          dimKey: 'depth',
          kind: 'measure',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/generic_note.svg',
          title: (n) => `Nicho ${n} — profundidade interna`,
          why: (n) => `Profundidade útil do Nicho ${n} para prateleira/gaveta.`,
          how: () =>
            'Da face da parede (ou borda do vão) até o fundo do nicho, no ponto mais raso.',
          toolTip: () => 'Trena curta ou laser: boca → fundo. 3 leituras.',
          measureRole: 'depth',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Profundidade Nicho ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'niche' : undefined),
        },
        {
          dimKey: 'floor_height',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/ceiling_height.svg',
          title: (n) => `Nicho ${n} — altura da base ao piso (NPA)`,
          why: (n) => `Posiciona a base do Nicho ${n} em relação ao NPA (prateleira/armário).`,
          how: () => 'Do NPA até a base interna (fundo) do nicho.',
          toolTip: () => 'Laser ou trena: NPA → base do nicho.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Base Nicho ${n} (NPA)`,
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// cabinet_run (F3.b) — corrida de marcenaria / zona de armário
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const CABINET_RUN_SPEC = {
  typeId: 'cabinet_run',
  moduleId: 'cabinet_run',
  aiElementKey: 'cabinet_run',
  defaultSection: 'D. Nichos e marcenaria',
  fixedSteps: [],
  components: [
    {
      componentId: 'cabinet_run',
      countKey: 'cabinet_run',
      maxInstances: MAX_CABINET_RUN,
      countLabel: (n) => `Corrida de armário ${n}`,
      dims: [
        {
          dimKey: 'width_top',
          kind: 'measure',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/wall_length.svg',
          title: (n) => `Corrida ${n} — largura no topo (vão)`,
          why: () =>
            'As 3 larguras (topo/meio/base) mostram se a parede “abre” ou fecha — coração da marcenaria.',
          how: () =>
            'Parede a parede (ou canto a canto) na altura do topo do planejado. Face interna.',
          toolTip: () => 'Trena/laser horizontal no topo do vão. 3 leituras no mesmo nível.',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura topo corrida ${n}`,
        },
        {
          dimKey: 'width_mid',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/wall_length.svg',
          title: (n) => `Corrida ${n} — largura no meio (vão)`,
          why: () => 'Meio do vão: compara com topo e base para detectar paredes não paralelas.',
          how: () => 'Mesma linha de vão, na meia-altura da peça prevista.',
          toolTip: () => 'Trena/laser na meia-altura do planejado.',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura meio corrida ${n}`,
        },
        {
          dimKey: 'width_bottom',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/wall_length.svg',
          title: (n) => `Corrida ${n} — largura na base (vão)`,
          why: () => 'Base do vão (perto do rodapé/NPA). Controla a largura do módulo baixo.',
          how: () => 'Parede a parede junto ao piso/rodapé, na linha do planejado.',
          toolTip: () => 'Trena na base. Cuidado com rodapé/projeção.',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura base corrida ${n}`,
        },
        {
          dimKey: 'height_left',
          kind: 'measure',
          required: (n) => n === 1,
          image: 'assets/guide/ceiling_height.svg',
          title: (n) => `Corrida ${n} — altura útil à esquerda (NPA → topo)`,
          why: () => 'Altura controlante do lado esquerdo (teto, sanca ou viga).',
          how: () =>
            'Do NPA até o obstáculo superior (teto/sanca/viga) no extremo esquerdo da corrida.',
          toolTip: () => 'Laser vertical no canto esquerdo da corrida.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Altura esq. corrida ${n}`,
        },
        {
          dimKey: 'height_right',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/ceiling_height.svg',
          title: (n) => `Corrida ${n} — altura útil à direita (NPA → topo)`,
          why: () =>
            'Altura controlante do lado direito — se diferir da esquerda, o teto/sanca não é nivelado.',
          how: () => 'Do NPA até o obstáculo superior no extremo direito da corrida.',
          toolTip: () => 'Laser vertical no canto direito da corrida.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Altura dir. corrida ${n}`,
        },
        {
          dimKey: 'depth_clear',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/clearance.svg',
          title: (n) => `Corrida ${n} — profundidade livre`,
          why: () =>
            'Profundidade útil até o primeiro obstáculo (porta abrindo, circulação, prumada).',
          how: () => 'Da parede de fundo até o limite livre à frente (circulação ou obstáculo).',
          toolTip: () => 'Trena: parede de fundo → limite livre. Notas: o que limita.',
          measureRole: 'depth',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Profundidade livre corrida ${n}`,
        },
        ...openingDiagonalDims('Corrida'),
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// beam (F3.b)
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const BEAM_SPEC = {
  typeId: 'beam',
  moduleId: 'beam',
  aiElementKey: 'beam',
  defaultSection: 'B. Alturas / Estrutura',
  fixedSteps: [],
  components: [
    {
      componentId: 'beam',
      countKey: 'beam',
      maxInstances: MAX_STANDARD,
      countLabel: (n) => `Viga ${n}`,
      dims: [
        {
          dimKey: 'width',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/beam_width.svg',
          title: (n) => `Viga ${n} — largura (seção)`,
          why: () => 'Largura da viga aparente em planta.',
          how: () => 'Largura da face inferior da viga (ou seção visível).',
          toolTip: () => 'Trena na seção da viga.',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura Viga ${n}`,
        },
        {
          dimKey: 'drop',
          kind: 'measure',
          required: (n) => n === 1,
          image: 'assets/guide/beam_drop.svg',
          title: (n) => `Viga ${n} — queda do teto (drop)`,
          why: () =>
            'Quanto a viga desce do teto — define altura útil de armário alto e caminho de trilho.',
          how: () => 'Do forro/teto até a face inferior da viga.',
          toolTip: () => 'Trena ou laser: teto → fundo da viga.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: false,
          measureLabel: (n) => `Queda Viga ${n}`,
        },
        {
          dimKey: 'to_wall',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/beam_to_wall.svg',
          title: (n) => `Viga ${n} — distância à parede de referência`,
          why: () => 'Posiciona a viga no croqui e na zona de armário/cortina.',
          how: () =>
            'Da face da parede de referência até a face da viga. Anote qual parede nas notas.',
          toolTip: () => 'Trena: parede → viga.',
          measureRole: 'length',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Posição Viga ${n}`,
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// cornice — reusa módulo ceiling_drop (F3.b)
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const CORNICE_SPEC = {
  typeId: 'cornice',
  moduleId: 'ceiling_drop',
  aiElementKey: 'cornice',
  defaultSection: 'B. Alturas / Rebaixo',
  fixedSteps: [],
  components: [
    {
      componentId: 'cornice',
      countKey: 'cornice',
      maxInstances: MAX_STANDARD,
      countLabel: (n) => `Sanca ${n}`,
      dims: [
        {
          dimKey: 'projection',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/ceiling_plan.svg',
          title: (n) => `Sanca ${n} — projeção horizontal`,
          why: () => 'Projeção da moldura/sanca a partir da parede — distinta de rebaixo pleno.',
          how: () => 'Da face da parede até a borda da sanca (projeção em planta).',
          toolTip: () => 'Trena na projeção da sanca.',
          measureRole: 'depth',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Projeção Sanca ${n}`,
        },
        {
          dimKey: 'drop',
          kind: 'measure',
          required: (n) => n === 1,
          image: 'assets/guide/ceiling_height.svg',
          title: (n) => `Sanca ${n} — queda / altura da moldura`,
          why: () => 'Queda da sanca em relação ao forro — altura útil sob a moldura.',
          how: () => 'Do forro principal até a face inferior da sanca/moldura.',
          toolTip: () => 'Trena: forro → fundo da sanca.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: false,
          measureLabel: (n) => `Queda Sanca ${n}`,
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// threshold — reusa módulo door (F3.b)
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const THRESHOLD_SPEC = {
  typeId: 'threshold',
  moduleId: 'door',
  aiElementKey: 'threshold',
  defaultSection: 'C. Aberturas',
  fixedSteps: [],
  components: [
    {
      componentId: 'threshold',
      countKey: 'threshold',
      maxInstances: MAX_STANDARD,
      countLabel: (n) => `Soleira ${n}`,
      dims: [
        {
          dimKey: 'height',
          kind: 'measure',
          required: (n) => n === 1,
          image: 'assets/guide/door_height.svg',
          title: (n) => `Soleira ${n} — altura do degrau`,
          why: () => 'Desnível da soleira: afeta folha, barra de cortina e transição de piso.',
          how: () => 'Do piso acabado mais baixo até o topo da soleira/degrau.',
          toolTip: () => 'Trena no degrau da soleira.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Altura Soleira ${n}`,
        },
        {
          dimKey: 'width',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/door_width.svg',
          title: (n) => `Soleira ${n} — largura do vão`,
          why: () => 'Largura da soleira no vão da porta.',
          how: () => 'Largura da peça de soleira ou do vão na base.',
          toolTip: () => 'Trena na soleira.',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura Soleira ${n}`,
        },
        {
          dimKey: 'depth',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/clearance.svg',
          title: (n) => `Soleira ${n} — profundidade / espessura`,
          why: () => 'Profundidade da soleira (espessura no sentido da passagem).',
          how: () => 'Da face interna à externa da soleira (profundidade da peça).',
          toolTip: () => 'Trena na profundidade da soleira.',
          measureRole: 'depth',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Profundidade Soleira ${n}`,
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// ac_unit (F3.b)
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const AC_UNIT_SPEC = {
  typeId: 'ac_unit',
  moduleId: 'ac_unit',
  aiElementKey: 'ac_unit',
  defaultSection: 'E. Instalações',
  fixedSteps: [],
  components: [
    {
      componentId: 'ac_unit',
      countKey: 'ac_unit',
      maxInstances: MAX_AC_UNIT,
      countLabel: (n) => `Split/AC ${n}`,
      dims: [
        {
          dimKey: 'width',
          kind: 'measure',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/generic_note.svg',
          title: (n) => `Split/AC ${n} — largura do aparelho`,
          why: () => 'Largura da evaporadora — conflita com trilho de cortina e armário alto.',
          how: () => 'Largura externa do aparelho (ou do vão se embutido).',
          toolTip: () => 'Trena na largura do split.',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura Split ${n}`,
        },
        {
          dimKey: 'depth',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/clearance.svg',
          title: (n) => `Split/AC ${n} — profundidade / projeção`,
          why: () => 'Projeção da parede — espaço ocupado na profundidade do cômodo.',
          how: () => 'Da parede até a face frontal do aparelho.',
          toolTip: () => 'Trena: parede → frente do split.',
          measureRole: 'depth',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Profundidade Split ${n}`,
        },
        {
          dimKey: 'height_npa',
          kind: 'measure',
          required: (n) => n === 1,
          image: 'assets/guide/outlet_height.svg',
          title: (n) => `Split/AC ${n} — altura da base ao piso (NPA)`,
          why: () => 'Posiciona o aparelho e a zona de manutenção.',
          how: () => 'Do NPA até a base do aparelho.',
          toolTip: () => 'Laser: NPA → base do split.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Base Split ${n} (NPA)`,
        },
        {
          dimKey: 'clearance_top',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/ceiling_height.svg',
          title: (n) => `Split/AC ${n} — folga até o teto`,
          why: () => 'Folga de manutenção até o teto/forro.',
          how: () => 'Do topo do aparelho até o teto ou forro.',
          toolTip: () => 'Trena: topo do split → teto.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: false,
          measureLabel: (n) => `Folga topo Split ${n}`,
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// shaft (F3.b)
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const SHAFT_SPEC = {
  typeId: 'shaft',
  moduleId: 'shaft',
  aiElementKey: 'shaft',
  defaultSection: 'E. Instalações',
  fixedSteps: [],
  components: [
    {
      componentId: 'shaft',
      countKey: 'shaft',
      maxInstances: MAX_STANDARD,
      countLabel: (n) => `Prumada ${n}`,
      dims: [
        {
          dimKey: 'width',
          kind: 'measure',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/pillar_width.svg',
          title: (n) => `Prumada ${n} — largura aparente`,
          why: () => 'Largura da prumada/tubulação aparente — rouba espaço de armário.',
          how: () => 'Largura da caixa ou do feixe de tubos visível.',
          toolTip: () => 'Trena na largura da prumada.',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura Prumada ${n}`,
        },
        {
          dimKey: 'depth',
          kind: 'measure',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/pillar_depth.svg',
          title: (n) => `Prumada ${n} — profundidade / projeção`,
          why: () => 'Projeção da parede — reduz profundidade útil do móvel.',
          how: () => 'Da face da parede até a face frontal da prumada.',
          toolTip: () => 'Trena: parede → face da prumada.',
          measureRole: 'depth',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Profundidade Prumada ${n}`,
        },
        {
          dimKey: 'to_corner',
          kind: 'measure',
          required: () => false,
          defaultFace: 'int',
          image: 'assets/guide/pillar_to_wall.svg',
          title: (n) => `Prumada ${n} — distância ao canto`,
          why: () => 'Posiciona a prumada no croqui.',
          how: () =>
            'Olhando de frente pelo interior, meça do canto esquerdo da parede até a borda esquerda da prumada. Se usar outra referência, identifique-a nas notas.',
          toolTip: () => 'Trena: canto → prumada.',
          measureRole: 'length',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Posição Prumada ${n}`,
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// appliance_column (2026-08-06 — torre quente: forno + micro-ondas embutidos)
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const APPLIANCE_COLUMN_SPEC = {
  typeId: 'appliance_column',
  moduleId: 'appliance_column',
  aiElementKey: 'appliance_column',
  defaultSection: 'D. Eletros',
  fixedSteps: [],
  components: [
    {
      componentId: 'appliance_column',
      countKey: 'appliance_column',
      maxInstances: MAX_APPLIANCE_COLUMN,
      countLabel: (n) => `Torre quente ${n}`,
      dims: [
        {
          dimKey: 'width',
          kind: 'measure',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/fridge_width.svg',
          title: (n) => `Torre quente ${n} — largura do vão`,
          why: () => 'Largura do vão onde a coluna (forno + micro-ondas) vai encaixar.',
          how: () => 'Face a face interna do vão, no ponto mais estreito.',
          toolTip: () => 'Trena ou D9 Pro, face a face interna. 3 leituras.',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura Torre ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'appliance_column' : undefined),
        },
        {
          dimKey: 'depth',
          kind: 'measure',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/fridge_depth.svg',
          title: (n) => `Torre quente ${n} — profundidade livre`,
          why: () => 'Profundidade livre do vão — limita o forno embutido.',
          how: () => 'Da face da parede até o fundo do vão (ou até o batente).',
          toolTip: () => 'Trena curta: boca → fundo do vão. 3 leituras.',
          measureRole: 'depth',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Profundidade Torre ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'appliance_column' : undefined),
        },
        {
          dimKey: 'height',
          kind: 'measure',
          required: (n) => n === 1,
          image: 'assets/guide/fridge_height.svg',
          title: (n) => `Torre quente ${n} — altura total do vão`,
          why: () => 'Altura livre do vão inteiro (NPA ao teto/rebaixo no alinhamento da torre).',
          how: () => 'Do NPA até o teto ou rebaixo, no mesmo alinhamento vertical da torre.',
          toolTip: () => 'D9 Pro na vertical: NPA → teto/rebaixo. 3 leituras.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Altura Torre ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'appliance_column' : undefined),
        },
        {
          dimKey: 'oven_base_h',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/outlet_height.svg',
          title: (n) => `Torre quente ${n} — altura da base do forno (NPA)`,
          why: () => 'Ergonomia e posição do nicho do forno dentro da torre.',
          how: () => 'Do NPA até onde a base do forno deve ficar.',
          toolTip: () => 'Laser ou trena: NPA → altura desejada da base do forno.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Base forno Torre ${n} (NPA)`,
        },
        {
          dimKey: 'outlet_h',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/outlet_height.svg',
          title: (n) => `Torre quente ${n} — altura do ponto elétrico (NPA)`,
          why: () => 'Tomada dedicada atrás da torre — evita furo errado na marcenaria.',
          how: () => 'Do NPA até o centro da tomada atrás da torre.',
          toolTip: () => 'Trena: NPA → centro da tomada.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Tomada Torre ${n} (NPA)`,
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// washer (2026-08-06 — máquina de lavar / secar, inclui empilhada)
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const WASHER_SPEC = {
  typeId: 'washer',
  moduleId: 'washer',
  aiElementKey: 'washer',
  defaultSection: 'D. Eletros',
  fixedSteps: [],
  components: [
    {
      componentId: 'washer',
      countKey: 'washer',
      maxInstances: MAX_WASHER,
      countLabel: (n) => `Máquina ${n}`,
      dims: [
        {
          dimKey: 'width',
          kind: 'measure',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/fridge_width.svg',
          title: (n) => `Máquina ${n} — largura do vão`,
          why: () => 'Largura do vão da lavadora/secadora (inclui empilhada, se for o caso).',
          how: () => 'Face a face interna do vão, no ponto mais estreito.',
          toolTip: () => 'Trena face a face interna. 3 leituras.',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura Máquina ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'washer' : undefined),
        },
        {
          dimKey: 'depth',
          kind: 'measure',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/fridge_depth.svg',
          title: (n) => `Máquina ${n} — profundidade (inclui folga de mangueira)`,
          why: () =>
            'Erro clássico: medir só o gabinete e esquecer a folga da mangueira atrás — a máquina não encosta na parede.',
          how: () => 'Da face da parede até o fundo do vão, já contando a folga da mangueira.',
          toolTip: () => 'Trena curta: parede → fundo do vão. 3 leituras.',
          measureRole: 'depth',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Profundidade Máquina ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'washer' : undefined),
        },
        {
          dimKey: 'height',
          kind: 'measure',
          required: (n) => n === 1,
          image: 'assets/guide/fridge_height.svg',
          title: (n) => `Máquina ${n} — altura livre até a bancada/prateleira`,
          why: () =>
            'Altura livre acima da máquina — define se cabe bancada ou prateleira em cima.',
          how: () => 'Do piso (NPA) até a bancada/prateleira/teto do vão.',
          toolTip: () => 'D9 Pro vertical: NPA → topo do vão. 3 leituras.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Altura Máquina ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'washer' : undefined),
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// hood (2026-08-06 — coifa / depurador)
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const HOOD_SPEC = {
  typeId: 'hood',
  moduleId: 'hood',
  aiElementKey: 'hood',
  defaultSection: 'D. Eletros',
  fixedSteps: [],
  components: [
    {
      componentId: 'hood',
      countKey: 'hood',
      maxInstances: MAX_HOOD,
      countLabel: (n) => `Coifa ${n}`,
      dims: [
        {
          dimKey: 'width',
          kind: 'measure',
          required: (n) => n === 1,
          image: 'assets/guide/hood_width.svg',
          title: (n) => `Coifa ${n} — largura`,
          why: () =>
            'Largura da coifa/depurador — junto com o fogão, define os armários superiores ao redor.',
          how: () => 'Largura externa do corpo da coifa (ou do vão, se embutida).',
          toolTip: () => 'Trena na largura da coifa. 3 leituras.',
          defaultFace: 'int',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura Coifa ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'hood' : undefined),
        },
        {
          dimKey: 'depth',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/clearance.svg',
          title: (n) => `Coifa ${n} — profundidade / projeção`,
          why: () => 'Projeção da coifa a partir da parede — limita o armário logo acima.',
          how: () => 'Da parede até a face frontal da coifa.',
          toolTip: () => 'Trena: parede → frente da coifa.',
          defaultFace: 'int',
          measureRole: 'depth',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Profundidade Coifa ${n}`,
        },
        {
          dimKey: 'base_h',
          kind: 'measure',
          required: (n) => n === 1,
          image: 'assets/guide/outlet_height.svg',
          title: (n) => `Coifa ${n} — altura da base ao NPA`,
          why: () =>
            'Altura da coifa acima do fogão — define o armário superior e a distância de segurança.',
          how: () => 'Do NPA até a base (parte mais baixa) da coifa.',
          toolTip: () => 'Trena vertical: NPA → base da coifa.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Base Coifa ${n} (NPA)`,
        },
        {
          dimKey: 'duct_note',
          kind: 'note',
          required: () => false,
          image: 'assets/guide/generic_note.svg',
          title: (n) => `Coifa ${n} — saída de duto`,
          why: () =>
            'Saber se a coifa tem duto para fora (ou é só filtro) evita recorte errado no armário/parede.',
          how: () =>
            'Anote: com duto (direção/diâmetro aproximado) ou sem duto (só filtro/recirculação).',
          toolTip: () => 'Sem medição — só observação.',
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// railing (2026-08-06 — guarda-corpo de varanda/sacada)
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const RAILING_SPEC = {
  typeId: 'railing',
  moduleId: 'railing',
  aiElementKey: 'railing',
  defaultSection: 'B. Alturas / Estrutura',
  fixedSteps: [],
  components: [
    {
      componentId: 'railing',
      countKey: 'railing',
      maxInstances: MAX_STANDARD,
      countLabel: (n) => `Guarda-corpo ${n}`,
      dims: [
        {
          dimKey: 'length',
          kind: 'measure',
          required: (n) => n === 1,
          image: 'assets/guide/wall_length.svg',
          title: (n) => `Guarda-corpo ${n} — comprimento do trecho`,
          why: () => 'Comprimento do trecho de guarda-corpo — limita bancada/armário na varanda.',
          how: () => 'De ponta a ponta do trecho reto (ou por segmento, se houver quina).',
          toolTip: () => 'Trena ou D9 Pro ao longo do guarda-corpo. 3 leituras.',
          defaultFace: 'int',
          measureRole: 'length',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Comprimento Guarda-corpo ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'railing' : undefined),
        },
        {
          dimKey: 'height',
          kind: 'measure',
          required: (n) => n === 1,
          image: 'assets/guide/ceiling_height.svg',
          title: (n) => `Guarda-corpo ${n} — altura ao NPA`,
          why: () =>
            'Altura do topo do guarda-corpo — limita a altura de bancada ou parapeito de marcenaria.',
          how: () => 'Do NPA até o topo (corrimão/vidro) do guarda-corpo.',
          toolTip: () => 'D9 Pro vertical: NPA → topo. 3 leituras.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Altura Guarda-corpo ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'railing' : undefined),
        },
        {
          dimKey: 'thickness',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/clearance.svg',
          title: (n) => `Guarda-corpo ${n} — espessura do vidro/alvenaria`,
          why: () => 'Espessura do peitoril/vidro — afeta o encaixe de bancada ou requadro.',
          how: () => 'Espessura do material no topo (vidro, alvenaria ou peitoril).',
          toolTip: () => 'Paquímetro ou trena curta.',
          defaultFace: 'int',
          measureRole: 'depth',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Espessura Guarda-corpo ${n}`,
        },
        {
          dimKey: 'notes',
          kind: 'note',
          required: () => false,
          image: 'assets/guide/generic_note.svg',
          title: (n) => `Guarda-corpo ${n} — tipo e observações`,
          why: () => 'Material e estado não cabem só no número.',
          how: () =>
            'Anote: vidro, alvenaria ou metal; fixação; se há reforço estrutural previsto.',
          toolTip: () => 'Texto livre.',
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// stair (2026-08-06 — vão sob escada)
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const STAIR_SPEC = {
  typeId: 'stair',
  moduleId: 'stair',
  aiElementKey: 'stair',
  defaultSection: 'D. Nichos e marcenaria',
  fixedSteps: [],
  components: [
    {
      componentId: 'stair',
      countKey: 'stair',
      maxInstances: MAX_STAIR,
      countLabel: (n) => `Vão sob escada ${n}`,
      dims: [
        {
          dimKey: 'width',
          kind: 'measure',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/wall_length.svg',
          title: (n) => `Vão sob escada ${n} — largura`,
          why: () => 'Largura do vão sob a escada — define o armário planejado que cabe ali.',
          how: () => 'Face a face interna do vão, no ponto mais estreito.',
          toolTip: () => 'Trena face a face interna. 3 leituras.',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura Vão escada ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'stair' : undefined),
        },
        {
          dimKey: 'depth',
          kind: 'measure',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/pillar_depth.svg',
          title: (n) => `Vão sob escada ${n} — profundidade`,
          why: () => 'Profundidade útil do vão sob o degrau de referência.',
          how: () => 'Da face da parede/guarda-corpo até o fundo do vão, no degrau de referência.',
          toolTip: () => 'Trena: boca → fundo do vão. 3 leituras.',
          measureRole: 'depth',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Profundidade Vão escada ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'stair' : undefined),
        },
        {
          dimKey: 'height_low',
          kind: 'measure',
          required: (n) => n === 1,
          image: 'assets/guide/ceiling_height.svg',
          title: (n) => `Vão sob escada ${n} — altura no ponto mais baixo`,
          why: () => 'O ponto mais baixo do vão é o que limita o armário mais alto que cabe ali.',
          how: () => 'Do piso até o fundo do degrau, no ponto mais baixo que ainda é útil.',
          toolTip: () => 'D9 Pro vertical no ponto mais baixo do vão. 3 leituras.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Altura baixa Vão escada ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'stair' : undefined),
        },
        {
          dimKey: 'notes',
          kind: 'note',
          required: () => false,
          image: 'assets/guide/generic_note.svg',
          title: (n) => `Vão sob escada ${n} — degraus e observações`,
          why: () =>
            'Número de degraus e o desenho da escada ajudam a planejar as gavetas/portas do armário.',
          how: () =>
            'Anote: quantos degraus cobre o vão, se a escada é reta ou tem lance, altura de cada degrau se variar.',
          toolTip: () => 'Texto livre.',
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// shower_box (2026-08-06 — box de vidro)
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const SHOWER_BOX_SPEC = {
  typeId: 'shower_box',
  moduleId: 'shower_box',
  aiElementKey: 'shower_box',
  defaultSection: 'D. Box e vidros',
  fixedSteps: [],
  components: [
    {
      componentId: 'shower_box',
      countKey: 'shower_box',
      maxInstances: REDUCED_MAX,
      countLabel: (n) => `Box ${n}`,
      dims: [
        {
          dimKey: 'width',
          kind: 'measure',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/window_width.svg',
          title: (n) => `Box ${n} — largura do vão`,
          why: () => 'Largura do vão do box — restringe o gabinete/porta ao lado.',
          how: () =>
            'Face a face do vão onde o box vai encaixar (parede a parede, ou até a borda da base).',
          toolTip: () => 'Trena face a face. 3 leituras.',
          measureRole: 'width',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Largura Box ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'shower_box' : undefined),
        },
        {
          dimKey: 'depth',
          kind: 'measure',
          required: (n) => n === 1,
          defaultFace: 'int',
          image: 'assets/guide/counter_depth.svg',
          title: (n) => `Box ${n} — profundidade do vão`,
          why: () => 'Profundidade do nicho do box — junto com a largura, fecha a área do banho.',
          how: () => 'Da parede de fundo até a linha do box (batente ou face do vidro).',
          toolTip: () => 'Trena curta: fundo → linha do box. 3 leituras.',
          measureRole: 'depth',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Profundidade Box ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'shower_box' : undefined),
        },
        {
          dimKey: 'height',
          kind: 'measure',
          required: (n) => n === 1,
          image: 'assets/guide/ceiling_height.svg',
          title: (n) => `Box ${n} — altura do vidro (NPA)`,
          why: () => 'Altura do box — confere com o pé-direito e o requadro de acabamento.',
          how: () => 'Do NPA até o topo do vidro/estrutura do box.',
          toolTip: () => 'D9 Pro vertical: NPA → topo do box. 3 leituras.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Altura Box ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'shower_box' : undefined),
        },
        {
          dimKey: 'notes',
          kind: 'note',
          required: () => false,
          image: 'assets/guide/generic_note.svg',
          title: (n) => `Box ${n} — tipo e observações`,
          why: () => 'Tipo de abertura e vidro não cabem só no número.',
          how: () =>
            'Anote: correr, articulado ou fixo; vidro incolor ou jateado; novo ou existente.',
          toolTip: () => 'Texto livre.',
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// table (2026-09-07 — interiores: mesa de jantar / centro / lateral)
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const TABLE_SPEC = {
  typeId: 'table',
  moduleId: 'table',
  aiElementKey: 'table',
  defaultSection: 'E. Interiores (móveis soltos)',
  fixedSteps: [],
  components: [
    {
      componentId: 'table',
      countKey: 'table',
      maxInstances: MAX_STANDARD,
      countLabel: (n) => `Mesa ${n}`,
      dims: [
        {
          dimKey: 'length',
          kind: 'measure',
          required: (n) => n === 1,
          image: 'assets/guide/table.svg',
          title: (n) => `Mesa ${n} — comprimento do tampo`,
          why: () =>
            'Comprimento do tampo (eixo maior) — define lugares, passagem e tapete sob a mesa.',
          how: () =>
            'Borda a borda no sentido longo do tampo (não inclua cadeiras). Mesa redonda: diâmetro neste ponto e anote “redonda” nas notas. 3 leituras.',
          toolTip: () =>
            'Trena no tampo, sentido longo. Redonda: diâmetro. 3 leituras no mesmo par de bordas.',
          measureRole: 'length',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Comprimento Mesa ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'table' : undefined),
        },
        {
          dimKey: 'width',
          kind: 'measure',
          required: (n) => n === 1,
          image: 'assets/guide/table.svg',
          title: (n) => `Mesa ${n} — largura do tampo`,
          why: () => 'Largura do tampo (eixo menor) — com o comprimento fecha a planta da mesa.',
          how: () =>
            'Borda a borda no sentido curto. Mesa redonda: N/A (já mediu o diâmetro no comprimento) e anote. 3 leituras.',
          toolTip: () => 'Trena no tampo, sentido curto. Redonda: N/A. 3 leituras.',
          measureRole: 'width',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Largura Mesa ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'table' : undefined),
        },
        {
          dimKey: 'height',
          kind: 'measure',
          required: (n) => n === 1,
          image: 'assets/guide/table.svg',
          title: (n) => `Mesa ${n} — altura do tampo (NPA)`,
          why: () =>
            'Altura do tampo ao piso acabado — jantar ~750 mm; centro/lateral costuma ser mais baixo.',
          how: () => 'Do NPA até a face superior do tampo (não até o pé). 3 leituras.',
          toolTip: () => 'D9 Pro ou trena vertical: NPA → topo do tampo. 3 leituras.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Altura Mesa ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'table' : undefined),
        },
        {
          dimKey: 'clearance',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/clearance.svg',
          title: (n) => `Mesa ${n} — circulação ao redor`,
          why: () =>
            'Vão livre da borda do tampo até a parede ou móvel mais próximo — passagem de cadeira (cerca de 900 mm é o alvo típico).',
          how: () =>
            'Da borda do tampo até o obstáculo mais apertado (parede, aparador, sofá). Se os quatro lados diferem, meça o menor e anote os outros nas notas. 3 leituras.',
          toolTip: () =>
            'Trena: borda do tampo → parede/móvel no trecho mais estreito. Anote se um lado é passagem e o outro encosta.',
          measureRole: 'length',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Circulação Mesa ${n}`,
        },
        {
          dimKey: 'notes',
          kind: 'note',
          required: () => false,
          image: 'assets/guide/generic_note.svg',
          title: (n) => `Mesa ${n} — tipo e observações`,
          why: () => 'Uso, forma e se a peça já existe não cabem só no número.',
          how: () =>
            'Anote: jantar / centro / lateral / escritório; retangular, redonda ou oval; existente ou a comprar; quantos lugares.',
          toolTip: () => 'Texto livre: “jantar 8 lugares, retangular, existente”.',
        },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// rug (2026-09-07 — interiores: tapete no piso)
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
const RUG_SPEC = {
  typeId: 'rug',
  moduleId: 'rug',
  aiElementKey: 'rug',
  defaultSection: 'E. Interiores (móveis soltos)',
  fixedSteps: [],
  components: [
    {
      componentId: 'rug',
      countKey: 'rug',
      maxInstances: MAX_STANDARD,
      countLabel: (n) => `Tapete ${n}`,
      dims: [
        {
          dimKey: 'length',
          kind: 'measure',
          required: (n) => n === 1,
          image: 'assets/guide/rug.svg',
          title: (n) => `Tapete ${n} — comprimento`,
          why: () => 'Eixo maior do tapete (ou do vão que ele deve cobrir).',
          how: () =>
            'No piso, meça o comprimento desejado (ou o tapete existente, borda a borda no sentido longo). 3 leituras.',
          toolTip: () =>
            'Trena no piso. Existente: borda a borda. A comprar: marque com fita o retângulo e meça. 3 leituras.',
          measureRole: 'length',
          measureAxis: 'X',
          measureFromNPA: false,
          measureLabel: (n) => `Comprimento Tapete ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'rug' : undefined),
        },
        {
          dimKey: 'width',
          kind: 'measure',
          required: (n) => n === 1,
          image: 'assets/guide/rug.svg',
          title: (n) => `Tapete ${n} — largura`,
          why: () => 'Eixo menor — com o comprimento fecha o retângulo no piso.',
          how: () =>
            'No piso, meça a largura (perpendicular ao comprimento). Redondo: N/A e anote o diâmetro no comprimento. 3 leituras.',
          toolTip: () => 'Trena no piso, sentido curto. Redondo: N/A. 3 leituras.',
          measureRole: 'width',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Largura Tapete ${n}`,
          measureRoleGroup: (n) => (n === 1 ? 'rug' : undefined),
        },
        {
          dimKey: 'thickness',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/rug.svg',
          title: (n) => `Tapete ${n} — espessura`,
          why: () =>
            'Altura do tapete (pelo) — porta de vai-e-vem e rodízio de cadeira podem bater se for alto.',
          how: () =>
            'Da face do piso acabado até o topo do tapete no ponto mais alto do pelo. Sem peça no local: N/A e anote o tipo (flatweave, felpudo). 3 leituras.',
          toolTip: () =>
            'Trena curta ou paquímetro: piso → topo do pelo. Só precisa se a porta raspa ou se houver cadeira com rodízio.',
          measureRole: 'height',
          measureAxis: 'Y',
          measureFromNPA: true,
          measureLabel: (n) => `Espessura Tapete ${n}`,
        },
        {
          dimKey: 'wall_offset',
          kind: 'measure',
          required: () => false,
          image: 'assets/guide/rug.svg',
          title: (n) => `Tapete ${n} — distância à parede de referência`,
          why: () =>
            'Posição em planta: quanto o tapete afasta da parede de referência (entrada, sofá, mesa).',
          how: () =>
            'Da face da parede de referência até a borda mais próxima do tapete (ou da fita que marca o retângulo). Anote qual parede. Sem posição definida: N/A. 3 leituras.',
          toolTip: () =>
            'Trena no piso: parede → borda do tapete. Marque no croqui a parede de referência.',
          measureRole: 'length',
          measureAxis: 'Z',
          measureFromNPA: false,
          measureLabel: (n) => `Offset Tapete ${n}`,
        },
        {
          dimKey: 'notes',
          kind: 'note',
          required: () => false,
          image: 'assets/guide/generic_note.svg',
          title: (n) => `Tapete ${n} — tipo e observações`,
          why: () => 'Uso e forma não cabem só no número.',
          how: () =>
            'Anote: sala / jantar / quarto; retangular ou redondo; existente ou a comprar; se fica sob a mesa/sofá.',
          toolTip: () => 'Texto livre: “jantar, sob a mesa + 60 cm cada lado, a comprar”.',
        },
      ],
    },
  ],
};

/**
 * Ordem canônica (arbitrária, mas fixa — ver brief F2 caveat C3).
 * F3.b acrescenta niche, cabinet_run, beam, cornice, threshold, ac_unit, shaft
 * (panel é componente de mep). 2026-08-06 acrescenta appliance_column, washer,
 * hood, railing, stair, shower_box (PLANO-PERFIS-MODOS-ELEMENTOS.md F4).
 * 2026-09-07 acrescenta table e rug (interiores).
 * @type {ElementTypeSpec[]}
 */
const ELEMENT_TYPE_SPECS = [
  DOOR_SPEC,
  WINDOW_SPEC,
  PILLAR_SPEC,
  CEILING_DROP_SPEC,
  COUNTER_SPEC,
  FRIDGE_SPEC,
  STOVE_SPEC,
  SINK_SPEC,
  MEP_SPEC,
  BASEBOARD_SPEC,
  FLOOR_LEVEL_SPEC,
  WALL_PLUMB_SPEC,
  CURTAIN_SPEC,
  NICHE_SPEC,
  CABINET_RUN_SPEC,
  BEAM_SPEC,
  CORNICE_SPEC,
  THRESHOLD_SPEC,
  AC_UNIT_SPEC,
  SHAFT_SPEC,
  APPLIANCE_COLUMN_SPEC,
  WASHER_SPEC,
  HOOD_SPEC,
  RAILING_SPEC,
  STAIR_SPEC,
  SHOWER_BOX_SPEC,
  TABLE_SPEC,
  RUG_SPEC,
];

/** @type {Record<string, ElementTypeSpec>} */
const SPECS_BY_TYPE_ID = {};
for (const spec of ELEMENT_TYPE_SPECS) {
  SPECS_BY_TYPE_ID[spec.typeId] = spec;
}

/**
 * Monta um GuideStep-shaped a partir de um dim + instância n. Nunca inclui
 * `module` nem `image` (resoluções 32/33 do brief F2 — quem adiciona essas
 * chaves é guide.js/profiles.js, depois de ligar este catálogo).
 * @param {ElementTypeSpec} typeSpec
 * @param {ElementDimSpec} dim
 * @param {number} n
 * @param {string} id
 * @returns {import('./guide.js').GuideStep}
 */
function buildDimStep(typeSpec, dim, n, id) {
  /** @type {import('./guide.js').GuideStep} */
  const step = {
    id,
    section: dim.sectionOverride || typeSpec.defaultSection || '',
    kind: dim.kind,
    title: dim.title(n),
    why: dim.why(n),
    how: dim.how(n),
    toolTip: dim.toolTip(n),
    unit: dim.kind === 'measure' ? 'mm' : null,
    required: dim.required(n),
  };
  if (dim.defaultFace) step.defaultFace = dim.defaultFace;
  return step;
}

/**
 * Gera as etapas (GuideStep-shaped) de um dos 13 tipos canônicos.
 * @param {string} typeId
 * @returns {import('./guide.js').GuideStep[]}
 */
export function buildStepsForType(typeId) {
  const spec = SPECS_BY_TYPE_ID[typeId];
  if (!spec) return [];

  /** @type {import('./guide.js').GuideStep[]} */
  const out = [];
  for (const fixed of spec.fixedSteps) {
    if (fixed.position === 'before')
      out.push(/** @type {import('./guide.js').GuideStep} */ ({ ...fixed.step }));
  }

  if (spec.components.length > 1) {
    // Multi-componente (só mep hoje): intercala outlet_N / switch_N por instância.
    const maxInstances = Math.max(...spec.components.map((c) => c.maxInstances));
    for (let n = 1; n <= maxInstances; n++) {
      for (const component of spec.components) {
        if (n > component.maxInstances) continue;
        for (const dim of component.dims) {
          out.push(buildDimStep(spec, dim, n, `${component.componentId}_${n}_${dim.dimKey}`));
        }
      }
    }
  } else {
    const component = spec.components[0];
    for (let n = 1; n <= component.maxInstances; n++) {
      for (const dim of component.dims) {
        out.push(buildDimStep(spec, dim, n, `${component.componentId}_${n}_${dim.dimKey}`));
      }
    }
  }

  for (const fixed of spec.fixedSteps) {
    if (fixed.position === 'after')
      out.push(/** @type {import('./guide.js').GuideStep} */ ({ ...fixed.step }));
  }

  return out;
}

/**
 * Variante de buildStepsForType() para consumidores que precisam de um
 * namespace de id próprio (Modo Profissional: `pro_<typeId>_<order>_<dimKey>`
 * em vez de `<componentId>_<n>_<dimKey>`) e/ou querem excluir dims
 * específicos (ex.: a dimensão de posicionamento antiga de uma porta,
 * substituída pelo deslocamento na parede-anfitriã). Só cobre tipos de
 * componente único (todo tipo hoje exceto mep) — `n` alimenta os geradores
 * de texto (title(n)/why(n)/…) tal qual buildStepsForType() já faz.
 * @param {string} typeId
 * @param {number} n
 * @param {(dimKey: string) => string} idFor
 * @param {{ excludeDimKeys?: string[] }} [opts]
 * @returns {{ dimKey: string, step: GuideStepLike }[]}
 */
export function buildDimStepsForInstance(typeId, n, idFor, opts = {}) {
  const spec = SPECS_BY_TYPE_ID[typeId];
  const component = spec?.components?.[0];
  if (!spec || !component) return [];
  const exclude = new Set(opts.excludeDimKeys || []);
  const out = [];
  for (const dim of component.dims) {
    if (exclude.has(dim.dimKey)) continue;
    out.push({ dimKey: dim.dimKey, step: buildDimStep(spec, dim, n, idFor(dim.dimKey)) });
  }
  return out;
}

/**
 * Concatenação de buildStepsForType() para os 13 tipos, na ordem canônica
 * (não é a ordem usada em guide.js's GUIDE_STEPS — ver brief F2 resolução 31).
 * @returns {import('./guide.js').GuideStep[]}
 */
function buildAllElementSteps() {
  /** @type {import('./guide.js').GuideStep[]} */
  const out = [];
  for (const spec of ELEMENT_TYPE_SPECS) {
    out.push(...buildStepsForType(spec.typeId));
  }
  return out;
}

/**
 * Papéis dimensionais (dimensions.js MEASURE_ROLES) de todo dim "measure"
 * gerado pelos 13 tipos. Pula dims "note" (ex.: curtain_N_notes) e fixedSteps.
 * @returns {Record<string, { role: string, label: string, axis: 'X'|'Y'|'Z'|null, fromNPA: boolean, group?: string }>}
 */
export function buildMeasureRoles() {
  /** @type {Record<string, { role: string, label: string, axis: 'X'|'Y'|'Z'|null, fromNPA: boolean, group?: string }>} */
  const roles = {};
  for (const spec of ELEMENT_TYPE_SPECS) {
    for (const component of spec.components) {
      for (let n = 1; n <= component.maxInstances; n++) {
        for (const dim of component.dims) {
          if (dim.kind !== 'measure') continue;
          const id = `${component.componentId}_${n}_${dim.dimKey}`;
          /** @type {{ role: string, label: string, axis: 'X'|'Y'|'Z'|null, fromNPA: boolean, group?: string }} */
          const entry = {
            role: dim.measureRole || '',
            label: dim.measureLabel ? dim.measureLabel(n) : id,
            axis: dim.measureAxis ?? null,
            fromNPA: Boolean(dim.measureFromNPA),
          };
          const group = dim.measureRoleGroup ? dim.measureRoleGroup(n) : undefined;
          if (group !== undefined) entry.group = group;
          roles[id] = entry;
        }
      }
    }
  }
  return roles;
}

/**
 * COUNTABLE_KINDS (profiles.js) para os 14 componentes dos 13 tipos.
 * idPattern é derivado de componentId (id prefix), não de countKey — ver
 * resolução 9 do brief F2 (ex.: floor_pair usa idPattern ^floor_level_(\d+)_).
 * @returns {Record<string, { max: number, idPattern: RegExp, label: (n: number) => string }>}
 */
export function buildCountableKinds() {
  /** @type {Record<string, { max: number, idPattern: RegExp, label: (n: number) => string }>} */
  const kinds = {};
  for (const spec of ELEMENT_TYPE_SPECS) {
    for (const component of spec.components) {
      kinds[component.countKey] = {
        max: component.maxInstances,
        idPattern: new RegExp(`^${component.componentId}_(\\d+)_`),
        label: component.countLabel,
      };
    }
  }
  return kinds;
}

/**
 * Mapa id de etapa → caminho do SVG (guideImages.js's GUIDE_STEP_IMAGES),
 * para todo id gerado pelos 13 tipos (dims "measure"/"note" via
 * ElementDimSpec.image, e fixedSteps via FixedStepSpec.image — o `image` de
 * FixedStepSpec é irmão de `step`, nunca lido de dentro de `step`, então
 * nunca aparece no GuideStep bruto devolvido por buildStepsForType()).
 * Entradas sem `image` definido no spec são simplesmente omitidas — quem
 * chama decide o fallback (guideImages.js's getStepImage usa `|| null`).
 * @returns {Record<string, string>}
 */
export function buildImageMap() {
  /** @type {Record<string, string>} */
  const map = {};
  for (const spec of ELEMENT_TYPE_SPECS) {
    for (const fixed of spec.fixedSteps) {
      if (fixed.image) map[fixed.step.id] = fixed.image;
    }
    for (const component of spec.components) {
      for (let n = 1; n <= component.maxInstances; n++) {
        for (const dim of component.dims) {
          if (dim.image) map[`${component.componentId}_${n}_${dim.dimKey}`] = dim.image;
        }
      }
    }
  }
  return map;
}

/**
 * Lista ordenada { prefix, moduleId } — uma por componente (14 entradas, na
 * ordem canônica de ELEMENT_TYPE_SPECS). prefix é sempre componentId + "_"
 * (ex.: "outlet_", "floor_level_"). Usada por profiles.js's
 * inferModuleFromId como primeira tentativa (prefix match), antes do
 * fallback hardcoded para ids fora do sistema de catálogo de elementos
 * (wall_, width_, custom_, ceiling_ genérico, tile_note, water_point_note,
 * prefixos alternativos "mortos" countertop_/tank_, etc.).
 * @returns {{ prefix: string, moduleId: string }[]}
 */
export function buildModuleIdPrefixes() {
  const out = [];
  for (const spec of ELEMENT_TYPE_SPECS) {
    for (const component of spec.components) {
      out.push({ prefix: `${component.componentId}_`, moduleId: spec.moduleId });
    }
  }
  return out;
}

/**
 * ELEMENT_TO_MODULE (aiScope.js) para os 14 componentes dos 13 tipos — mep
 * contribui 2 chaves ("outlet"/"switch"), nunca uma chave "mep" combinada.
 * @returns {Record<string, string>}
 */
export function buildAiElementToModule() {
  /** @type {Record<string, string>} */
  const out = {};
  for (const spec of ELEMENT_TYPE_SPECS) {
    if (spec.typeId === 'mep') {
      for (const component of spec.components) {
        out[component.countKey] = spec.moduleId;
      }
      continue;
    }
    const key = spec.aiElementKey || spec.typeId;
    out[key] = spec.moduleId;
  }
  return out;
}

/**
 * ELEMENT_TO_QTY (aiScope.js) — mesmas chaves de buildAiElementToModule(),
 * exceto tipos com excludeFromAiQty (só baseboard hoje).
 * @returns {Record<string, string>}
 */
export function buildAiElementToQty() {
  /** @type {Record<string, string>} */
  const out = {};
  for (const spec of ELEMENT_TYPE_SPECS) {
    if (spec.typeId === 'mep') {
      for (const component of spec.components) {
        out[component.countKey] = component.countKey;
      }
      continue;
    }
    if (spec.excludeFromAiQty) continue;
    const key = spec.aiElementKey || spec.typeId;
    out[key] = spec.components[0].countKey;
  }
  return out;
}

/**
 * Lookup estreito: defaultFace literal do dim que gerou `measureId`, ou
 * undefined se o id não vem de nenhum dos 13 tipos, ou se o dim não declara
 * defaultFace. NÃO decide se Int/Ext "se aplica" ao id — isso continua sendo
 * responsabilidade exclusiva de intExt.js (ver resolução 24 do brief F2).
 * @type {Map<string, 'int'|'ext'>}
 */
const DEFAULT_FACE_BY_ID = new Map();
for (const step of buildAllElementSteps()) {
  if (step.defaultFace) DEFAULT_FACE_BY_ID.set(step.id, step.defaultFace);
}

/**
 * @param {string} measureId
 * @returns {'int'|'ext'|undefined}
 */
export function defaultFaceForMeasure(measureId) {
  return DEFAULT_FACE_BY_ID.get(measureId);
}

/** Registro interno (uso em testes deste módulo) — não é API pública dos consumidores. */
export { ELEMENT_TYPE_SPECS };
