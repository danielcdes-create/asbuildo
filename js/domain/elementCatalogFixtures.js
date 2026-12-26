// @ts-check
import {
  MAX_DOOR_WINDOW_CURTAIN,
  MAX_OUTLET,
  MAX_SWITCH,
  MAX_STANDARD,
  REDUCED_MAX,
  MAX_PANEL,
  MAX_NICHE,
  MAX_CABINET_RUN,
  MAX_AC_UNIT,
  MAX_APPLIANCE_COLUMN,
  MAX_WASHER,
  MAX_HOOD,
  openingDiagonalDims,
} from './elementCatalogShared.js';

/** @typedef {import('./elementCatalogShared.js').ElementTypeSpec} ElementTypeSpec */

// ---------------------------------------------------------------------------
// counter
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
export const COUNTER_SPEC = {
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
export const FRIDGE_SPEC = {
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
export const STOVE_SPEC = {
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
export const SINK_SPEC = {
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
export const MEP_SPEC = {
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
// curtain
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
export const CURTAIN_SPEC = {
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
export const NICHE_SPEC = {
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
export const CABINET_RUN_SPEC = {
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
// ac_unit (F3.b)
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
export const AC_UNIT_SPEC = {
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
export const SHAFT_SPEC = {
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
export const APPLIANCE_COLUMN_SPEC = {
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
export const WASHER_SPEC = {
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
export const HOOD_SPEC = {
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
// table (2026-09-07 — interiores: mesa de jantar / centro / lateral)
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
export const TABLE_SPEC = {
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
export const RUG_SPEC = {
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
