// @ts-check
import {
  MAX_DOOR_WINDOW_CURTAIN,
  MAX_STANDARD,
  REDUCED_MAX,
  MAX_STAIR,
  openingDiagonalDims,
} from './elementCatalogShared.js';

/** @typedef {import('./elementCatalogShared.js').ElementTypeSpec} ElementTypeSpec */

// ---------------------------------------------------------------------------
// door
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
export const DOOR_SPEC = {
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
export const WINDOW_SPEC = {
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
export const PILLAR_SPEC = {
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
export const CEILING_DROP_SPEC = {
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
// baseboard
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
export const BASEBOARD_SPEC = {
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
export const FLOOR_LEVEL_SPEC = {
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
export const WALL_PLUMB_SPEC = {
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
// beam (F3.b)
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
export const BEAM_SPEC = {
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
export const CORNICE_SPEC = {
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
export const THRESHOLD_SPEC = {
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
// railing (2026-08-06 — guarda-corpo de varanda/sacada)
// ---------------------------------------------------------------------------

/** @type {ElementTypeSpec} */
export const RAILING_SPEC = {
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
export const STAIR_SPEC = {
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
export const SHOWER_BOX_SPEC = {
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
