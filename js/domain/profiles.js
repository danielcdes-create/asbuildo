// @ts-check
/**
 * Escopo: perfil + módulos + quantidades (todo elemento contável 1..N).
 * Convenção de percurso documentada no guia (anti-horário desde a entrada, NPA↑).
 */
import { buildCountableKinds, buildModuleIdPrefixes } from './elementCatalog.js';

/** @typedef {Record<string, boolean>} ModuleFlags */
/** @typedef {Record<string, number>} QuantityMap */
/**
 * @typedef {{
 *   profileId: string,
 *   modules: ModuleFlags,
 *   quantities: QuantityMap,
 * }} SurveyScope
 */

export const MAX_INSTANCE = 3;
export const MAX_WALLS = 6;

/**
 * Tipos "avulsos" fora do catálogo de elementos dirigido por dados: wall/width
 * são geometria estrutural do núcleo (perímetro — ver STRUCTURAL_COUNT_KEYS
 * abaixo), custom são os slots livres do módulo "Medidas extras". Os demais
 * 14 tipos contáveis (pillar, door, window, ceiling_drop, counter, fridge,
 * stove, sink, outlet, switch, floor_pair, wall_plumb, curtain, baseboard)
 * vêm de js/domain/elementCatalog.js's buildCountableKinds() — fonte única de
 * verdade compartilhada com guide.js/dimensions.js.
 * @type {Record<string, { max: number, idPattern: RegExp, label: (n: number) => string }>}
 */
const KINDS_AVULSOS = {
  wall: { max: MAX_WALLS, idPattern: /^wall_(\d+)_/, label: (n) => `Parede ${n}` },
  width: { max: MAX_INSTANCE, idPattern: /^width_(\d+)$/, label: (n) => `Largura zona ${n}` },
  /** Slots livres custom_1…custom_10 (módulo Medidas extras; F3.a) */
  custom: {
    max: 10,
    idPattern: /^custom_(\d+)$/,
    label: (n) => `Medida extra ${n}`,
  },
};

/**
 * Tipos contáveis: idPattern extrai o número da instância.
 * @type {Record<string, { max: number, idPattern: RegExp, label: (n: number) => string }>}
 */
export const COUNTABLE_KINDS = {
  wall: KINDS_AVULSOS.wall,
  width: KINDS_AVULSOS.width,
  ...buildCountableKinds(),
  custom: KINDS_AVULSOS.custom,
};

/**
 * Rótulos e tooltips dos seletores de quantidade (UI leiga).
 * shortHelp = resumo curto; title = texto do painel “i” (nunca visível na linha).
 * @type {Record<string, { label: string, title: string, shortHelp?: string }>}
 */
export const QTY_UI = {
  wall: {
    label: 'Paredes',
    shortHelp:
      'Retângulo típico = 4. Em L ou reentrância, conte cada face (até 6). Vira Parede 1, 2… anti-horário desde a entrada.',
    title:
      'Quantos trechos de parede no perímetro? Retângulo = 4. Em L ou com reentrâncias, conte cada face (até 6). No guia vira Parede 1, 2, 3… no sentido anti-horário desde a entrada. Ex. cozinha retangular: 4.',
  },
  width: {
    label: 'Larguras',
    shortHelp:
      '1 = um vão parede a parede. 2–3 se a largura muda (ex. geladeira vs pia) ou para checar se as paredes são paralelas.',
    title:
      'Quantas vezes medir a “largura do vão” (parede a parede, perpendicular)? 1 = um vão típico. 2–3 = se a largura muda (ex.: zona da geladeira e da pia) ou para checar se as paredes estão paralelas.',
  },
  pillar: {
    label: 'Pilares',
    shortHelp:
      'Quantos pilares/colunas. Sem pilar: desligue o módulo. Cada um pede largura, profundidade e distância às paredes.',
    title:
      'Quantos pilares/colunas estruturais neste cômodo? Cada um gera Pilar 1, 2… com largura, profundidade e distância às paredes. Sem pilar: deixe 0 ou desligue o módulo.',
  },
  door: {
    label: 'Portas',
    shortHelp:
      'Vãos de porta (inclui entrada). Cada uma: largura, altura e distância ao canto. Porta de vidro + cortina: veja também o módulo Cortinas.',
    title:
      'Quantas portas (vãos) medir? Cada uma pede largura, altura e distância ao canto. Numeração anti-horária desde a entrada (Porta 1, 2…). Inclua a porta de entrada se for medir o vão. Se for planejar cortina/persiana no mesmo vão de vidro, use também o módulo Cortinas (não substitui esta porta — é o pacote do tecido/trilho).',
  },
  window: {
    label: 'Janelas',
    shortHelp:
      'Quantas janelas no croqui (peitoril + altura + largura). Só as que importam para o móvel. Cortina na janela: módulo Cortinas.',
    title:
      'Quantas janelas medir? Cada uma pede peitoril, altura e largura do vão. Numeração anti-horária (Janela 1, 2…). Conte só as que importam para o móvel/croqui. Persiana/cortina no mesmo vão: módulo Cortinas em separado.',
  },
  ceiling_drop: {
    label: 'Rebaixos',
    shortHelp:
      'Trechos de forro/gesso rebaixado distintos (ex.: 1 sobre a mesa + 1 no corredor = 2).',
    title:
      'Quantos trechos distintos de teto/forro rebaixado? Ex.: 1 sobre a mesa + 1 no corredor = 2. Cada rebaixo pede pé-direito sob o forro e “degrau” do rebaixo.',
  },
  floor_pair: {
    label: 'Pares no piso',
    shortHelp:
      '1 par = dois pontos no chão (A e B) + a distância entre eles. Serve para ver se o piso “anda” (inclina).',
    title:
      'Quantos pares no piso? Cada par = ponto A + ponto B + distância L no chão (não no ar). O app calcula se o chão sobe/desce entre A e B. 1 costuma bastar; 2 se o piso “anda” em direções diferentes (ex.: para a pia e para a porta).',
  },
  wall_plumb: {
    label: 'Paredes p/ prumo',
    shortHelp:
      '1 = um trecho de parede para ver se está “em pé” ou se “cai” (desaprumo). Priorize onde vai móvel alto.',
    title:
      'Quantos trechos de parede medir o prumo? Em cada um o guia pede: (1) quanto a parede se afasta da vertical e (2) em que altura. Não é “pano de prato” — é face/trecho de parede. 1–2 costuma bastar (ex.: parede da bancada + parede do armário alto).',
  },
  counter: {
    label: 'Bancadas',
    shortHelp:
      'Trechos de tampo. Em L, use 2 se quiser cada perna separada (comprimento × profundidade × altura).',
    title:
      'Quantos trechos de bancada/tampo? Em “L”, conte 2 se quiser comprimento/profundidade/altura de cada perna separados. Cada trecho = Bancada 1, 2…',
  },
  fridge: {
    label: 'Geladeiras',
    shortHelp: 'Nichos de geladeira a medir (L × P × A). Só as que existem no local.',
    title:
      'Quantas geladeiras (ou nichos de geladeira) medir? Cada uma pede largura × profundidade × altura para o vão/nicho da marcenaria.',
  },
  stove: {
    label: 'Fogões',
    shortHelp: 'Largura do vão do fogão/cooktop no lugar de uso (útil para recorte da bancada).',
    title:
      'Quantos fogões ou cooktops medir a largura do vão? Inclui o espaço livre onde o aparelho senta — útil para o recorte da bancada.',
  },
  sink: {
    label: 'Cubas',
    shortHelp: 'Pias, tanques ou cubas (largura externa + altura da borda ao piso).',
    title:
      'Quantas pias, tanques ou cubas medir? Cada uma pede largura externa e altura da borda ao piso (NPA).',
  },
  outlet: {
    label: 'Tomadas',
    shortHelp:
      'Só as importantes para marcenaria (altura ao piso). As demais podem ficar só na foto.',
    title:
      'Quantas tomadas registrar em detalhe (altura do centro ao piso)? Só as importantes para marcenaria (atrás de geladeira, bancada, etc.).',
  },
  switch: {
    label: 'Interr.',
    shortHelp: 'Interruptores/interfone em detalhe (altura ao piso). Numeração no croqui.',
    title:
      'Quantos interruptores (ou interfone) registrar a altura ao piso? Numeração no croqui; as demais podem ficar só na foto/nota.',
  },
  curtain: {
    label: 'Vãos cortina',
    shortHelp:
      '1 vão = porta de vidro/janela/parede com cortina ou persiana. Não substitui o módulo Porta — é o pacote do tecido/trilho/folga.',
    title:
      'Quantos vãos de cortina, persiana, rolo ou blackout medir? Cada um pede largura e altura do vão, laterais livres (stack/painel), folga de profundidade (ex. prateleira) e altura do trilho. Ex. sala com porta de vidro para a varanda = 1. Se também quiser a porta no croqui de marcenaria (batente, distância ao canto), ligue o módulo Porta em paralelo — Cortinas não substitui Porta.',
  },
  baseboard: {
    label: 'Trechos rodapé',
    shortHelp:
      '1 trecho = um tipo de rodapé (ex. parede A+B iguais; trecho C diferente). Cada trecho pede altura + espessura. Sem rodapé: desligue o módulo ou use N/A.',
    title:
      'Quantos trechos distintos de rodapé medir? Ex.: paredes iguais = 1; se a cozinha tem 10 cm na sala e 8 cm só na parede da geladeira = 2. Cada trecho vira Rodapé 1, 2… com altura (NPA→topo) e espessura/projeção. Anote nas notas quais paredes o trecho cobre. Sem rodapé no cômodo: desligue o módulo.',
  },
  custom: {
    label: 'Extras',
    shortHelp:
      'Slots livres (1–10) para uma dimensão avulsa. Nichos, armários, split, mesas e tapetes têm módulos próprios — use extras só para o que ainda não tem tipo.',
    title:
      'Quantas medidas extras livres? Cada slot vira “Medida extra 1…N” (nome livre + 3 leituras). Máximo 10. Prefira Nicho, Corrida de armário ou Split quando couber. Sem extras: desligue o módulo.',
  },
  niche: {
    label: 'Nichos',
    shortHelp: 'Vãos embutidos (L×P×A + base ao piso) para prateleira/armário no vão.',
    title:
      'Quantos nichos/vãos embutidos medir? Cada um pede largura, altura, profundidade e altura da base ao NPA.',
  },
  cabinet_run: {
    label: 'Corridas de armário',
    shortHelp: 'Vãos de marcenaria: 3 larguras + 2 alturas + profundidade livre.',
    title:
      'Quantas corridas/zonas de armário planejado? Cada uma pede larguras (topo/meio/base), alturas esq./dir. e profundidade livre.',
  },
  beam: {
    label: 'Vigas aparentes',
    shortHelp:
      'Viga de concreto/aço com seção visível. Forro/gesso que desce = Rebaixo na parede, não viga.',
    title:
      'Quantas vigas estruturais (concreto/aço) relevantes para marcenaria/cortina? Forro de gesso não conta — use Rebaixo de teto na parede.',
  },
  cornice: {
    label: 'Sancas / molduras',
    shortHelp: 'Sanca de gesso: projeção + queda (módulo Rebaixamento).',
    title: 'Quantas sancas/molduras distintas? Entram no módulo de rebaixamento de teto.',
  },
  threshold: {
    label: 'Soleiras',
    shortHelp: 'Degraus/soleiras de porta (altura, largura, profundidade).',
    title: 'Quantas soleiras/degraus de porta medir? Entram no módulo de portas.',
  },
  ac_unit: {
    label: 'Splits / AC',
    shortHelp: 'Evaporadoras: largura, projeção, altura NPA, folga ao teto.',
    title: 'Quantos splits/evaporadoras no cômodo?',
  },
  shaft: {
    label: 'Prumadas',
    shortHelp: 'Prumadas/tubulações aparentes (roubam profundidade de armário).',
    title: 'Quantas prumadas ou caixas de tubulação aparentes?',
  },
  panel: {
    label: 'Quadros elétricos',
    shortHelp: 'Quadro de luz/medidor (largura, altura, base NPA). Módulo MEP.',
    title: 'Quantos quadros de luz/medidores acessíveis no cômodo?',
  },
  appliance_column: {
    label: 'Torres quentes',
    shortHelp: 'Coluna de forno + micro-ondas embutidos (largura, profundidade, altura do vão).',
    title:
      'Quantas torres quentes (coluna de forno + micro-ondas embutidos) medir? Cada uma vira Torre quente 1, 2… com largura, profundidade e altura do vão.',
  },
  washer: {
    label: 'Máquinas',
    shortHelp:
      'Máquina de lavar/secar (inclui empilhada). Lembre da folga de mangueira na profundidade.',
    title:
      'Quantas máquinas (lavar/secar) medir? Cada uma vira Máquina 1, 2… — a profundidade já deve incluir a folga da mangueira atrás.',
  },
  hood: {
    label: 'Coifas',
    shortHelp: 'Coifa/depurador (largura, profundidade, altura da base ao fogão).',
    title:
      'Quantas coifas/depuradores medir? Cada uma vira Coifa 1, 2… com largura, profundidade e altura da base.',
  },
  railing: {
    label: 'Guarda-corpos',
    shortHelp: 'Trechos de guarda-corpo de varanda/sacada (comprimento, altura, espessura).',
    title:
      'Quantos trechos de guarda-corpo medir? Cada um vira Guarda-corpo 1, 2… com comprimento, altura e espessura do vidro/alvenaria.',
  },
  stair: {
    label: 'Vãos sob escada',
    shortHelp: 'Vãos aproveitáveis sob a escada para armário planejado.',
    title:
      'Quantos vãos sob escada medir? Cada um vira Vão sob escada 1, 2… com largura, profundidade e altura no ponto mais baixo.',
  },
  shower_box: {
    label: 'Box de vidro',
    shortHelp: 'Vãos de box de banheiro (largura, profundidade, altura do vidro).',
    title: 'Quantos box de vidro medir? Cada um vira Box 1, 2… com largura, profundidade e altura.',
  },
  table: {
    label: 'Mesas',
    shortHelp:
      'Mesas soltas (jantar, centro, lateral): comprimento × largura × altura + circulação ao redor.',
    title:
      'Quantas mesas medir? Cada uma vira Mesa 1, 2… com comprimento e largura do tampo, altura ao NPA e, se importar, o vão de circulação até a parede/móvel. Nas notas: jantar / centro / lateral.',
  },
  rug: {
    label: 'Tapetes',
    shortHelp: 'Tapetes no piso (comprimento × largura; espessura e posição opcionais).',
    title:
      'Quantos tapetes medir? Cada um vira Tapete 1, 2… com comprimento e largura no piso. Espessura (porta/rodízio) e distância à parede de referência são opcionais.',
  },
};

export const MODULE_DEFS = {
  core: {
    id: 'core',
    label: 'Núcleo (sempre)',
    hint: 'Sempre ativo: segurança, croqui, paredes, larguras, diagonais e pé-direito. Use “Paredes” e “Larguras” ao lado para quantos trechos o guia pede (ex. cozinha retangular: Paredes 4, Larguras 1 ou 2).',
    locked: true,
    countKeys: ['wall', 'width'],
  },
  pillar: {
    id: 'pillar',
    label: 'Pilar estrutural',
    hint: 'Ligue se houver coluna/pilar. O número ao lado = quantos pilares no croqui; cada um pede largura, profundidade e distância às paredes.',
    countable: true,
    countKey: 'pillar',
  },
  baseboard: {
    id: 'baseboard',
    label: 'Rodapé',
    hint: 'Ligue se houver rodapé em algum trecho. O número “Trechos rodapé” = quantos tipos/trechos distintos medir (cada um: altura + espessura). Ex.: 1 se todo o cômodo é igual; 2 se a cozinha e a parede da geladeira diferem. Em trechos sem rodapé use N/A — não invente zero. Útil para sapatas e recortes de módulos baixos.',
    countable: true,
    countKey: 'baseboard',
  },
  door: {
    id: 'door',
    label: 'Porta(s)',
    hint: 'Largura, altura e posição de cada porta (anti-horário desde a entrada). Soleiras/degraus usam o seletor “Soleiras”. Porta de vidro com cortina: ligue também “Cortinas / persianas”.',
    countKeys: ['door', 'threshold'],
  },
  window: {
    id: 'window',
    label: 'Janela(s)',
    hint: 'Peitoril, altura e largura de cada janela (anti-horário). Se for planejar persiana/cortina no vão, use também o módulo Cortinas.',
    countable: true,
    countKey: 'window',
  },
  ceiling_drop: {
    id: 'ceiling_drop',
    label: 'Rebaixamento de teto',
    hint: 'Forro/gesso rebaixado em trechos e sancas/molduras. Cada rebaixo pede queda, pé-direito sob o forro e tamanho em planta (comprimento × largura). Quantidade de rebaixos + seletor de sancas.',
    countKeys: ['ceiling_drop', 'cornice'],
  },
  floor_levelness: {
    id: 'floor_levelness',
    label: 'Desnível de piso (se o chão “anda”)',
    hint: 'Liga medições no CHÃO: cada “par” = 2 pontos + a distância entre eles. O app calcula se o piso inclina (importante para porta e marcenaria). O número ao lado = quantos pares (1 costuma bastar).',
    countable: true,
    countKey: 'floor_pair',
  },
  wall_plumb: {
    id: 'wall_plumb',
    label: 'Prumo da parede (se a parede “cai”)',
    hint: 'Liga medições de prumo: em cada trecho, se a parede está vertical ou “cai” para dentro/fora. O número “Paredes p/ prumo” = quantos trechos medir (priorize onde vai móvel alto).',
    countable: true,
    countKey: 'wall_plumb',
  },
  counter: {
    id: 'counter',
    label: 'Bancada / tampo',
    hint: 'Comprimento, profundidade e altura de cada trecho de bancada. Em L, suba a quantidade para 2 se quiser cada perna separada.',
    countable: true,
    countKey: 'counter',
  },
  fridge: {
    id: 'fridge',
    label: 'Geladeira',
    hint: 'Nicho da geladeira (largura × profundidade × altura). Ligue só se houver geladeira no croqui. O número “Geladeiras” = quantas (cada uma vira Geladeira 1, 2…).',
    countable: true,
    countKey: 'fridge',
  },
  stove: {
    id: 'stove',
    label: 'Fogão / cooktop',
    hint: 'Largura do fogão ou cooktop. Ligue só se houver no croqui. O número “Fogões” = quantos (Fogão 1, 2…). Independente da geladeira.',
    countable: true,
    countKey: 'stove',
  },
  sink_tank: {
    id: 'sink_tank',
    label: 'Pia / tanque / cuba',
    hint: 'Largura externa e altura da borda (NPA) de cada pia/tanque/cuba. Quantidade = quantas cubas no croqui.',
    countable: true,
    countKey: 'sink',
  },
  mep: {
    id: 'mep',
    label: 'Tomadas, interruptores e instalações',
    hint: 'Altura de tomadas e interruptores, quadro elétrico e nota de água/gás. Ajuste as quantidades; o resto pode ficar só na foto.',
    countKeys: ['outlet', 'switch', 'panel'],
  },
  niche: {
    id: 'niche',
    label: 'Nicho / vão embutido',
    hint: 'Vãos embutidos com L×P×A e altura da base ao NPA — para prateleira ou módulo no vão (ex.: suíte, banheiro).',
    countable: true,
    countKey: 'niche',
  },
  cabinet_run: {
    id: 'cabinet_run',
    label: 'Corrida de armário / marcenaria',
    hint: 'Zona de planejado: 3 larguras do vão (topo/meio/base), alturas esq./dir. e profundidade livre. O mais importante para marcenaria de precisão.',
    countable: true,
    countKey: 'cabinet_run',
  },
  beam: {
    id: 'beam',
    label: 'Viga aparente',
    hint: 'Viga de concreto/aço com seção visível (largura, queda e posição). Forro/gesso que desce = módulo Rebaixo na parede, não viga.',
    countable: true,
    countKey: 'beam',
  },
  ac_unit: {
    id: 'ac_unit',
    label: 'Split / evaporadora',
    hint: 'Aparelho de ar-condicionado: largura, projeção, altura da base e folga ao teto. Conflita com cortina e armário alto.',
    countable: true,
    countKey: 'ac_unit',
  },
  shaft: {
    id: 'shaft',
    label: 'Prumada / tubulação aparente',
    hint: 'Caixa ou feixe de tubos aparente (prumada) que rouba profundidade de armário — meça largura e profundidade do volume; o número ao lado = quantas prumadas distintas.',
    countable: true,
    countKey: 'shaft',
  },
  curtains: {
    id: 'curtains',
    label: 'Cortinas / persianas / rolo',
    hint: 'Pacote do tecido/persiana: vão (ex. porta de vidro sala→varanda), laterais (stack/painel), folga de profundidade (prateleira/ripado) e altura do trilho. Não substitui o módulo Porta/Janela — se precisar do vão no croqui de marcenaria, ligue Porta ou Janela em paralelo. O número = quantos vãos de cortina distintos.',
    countable: true,
    countKey: 'curtain',
  },
  slope: {
    id: 'slope',
    label: 'Inclinação do teto (avançado)',
    hint: 'Explica o método e libera o bloco na revisão: escolha dois pés-direitos já medidos + L no chão para % / 1:X / graus. Marque se o teto “desce” de um lado para o outro. Vários pares se registram na revisão (sem seletor aqui).',
    fixedGuideLabel: 'cálculo na revisão',
  },
  finishes: {
    id: 'finishes',
    label: 'Acabamentos',
    hint: 'Só material e irregularidades visuais (piso, azulejo, rachadura). Inclinação geométrica fica em Desnível de piso/parede — não misture aqui. Um bloco de notas no guia (sem quantidade).',
    fixedGuideLabel: '1 nota de material',
  },
  extras: {
    id: 'extras',
    label: 'Medidas extras (livres)',
    hint: 'Até 10 slots de uma dimensão avulsa com nome livre. Nichos, soleiras, split, corridas de armário, mesas e tapetes têm módulos próprios — use extras só para o que ainda não tem tipo.',
    countable: true,
    countKey: 'custom',
  },
  appliance_column: {
    id: 'appliance_column',
    label: 'Torre quente (forno + micro-ondas)',
    hint: 'Coluna embutida de forno e micro-ondas. Ligue se houver (ou for prevista) no croqui. O número ao lado = quantas torres (cada uma vira Torre quente 1, 2…).',
    countable: true,
    countKey: 'appliance_column',
  },
  washer: {
    id: 'washer',
    label: 'Máquina de lavar / secar',
    hint: 'Nicho da máquina (inclui empilhada). A profundidade já deve contar a folga da mangueira atrás — erro comum é medir só o gabinete.',
    countable: true,
    countKey: 'washer',
  },
  hood: {
    id: 'hood',
    label: 'Coifa / depurador',
    hint: 'Coifa ou depurador acima do fogão. Largura, projeção e altura da base definem o armário superior ao redor.',
    countable: true,
    countKey: 'hood',
  },
  railing: {
    id: 'railing',
    label: 'Guarda-corpo',
    hint: 'Guarda-corpo de varanda/sacada (vidro, alvenaria ou metal). Comprimento, altura e espessura do topo — limita bancada ou parapeito de marcenaria.',
    countable: true,
    countKey: 'railing',
  },
  stair: {
    id: 'stair',
    label: 'Vão sob escada',
    hint: 'Vão aproveitável sob a escada para armário planejado. O ponto mais baixo do vão é o que limita a altura útil.',
    countable: true,
    countKey: 'stair',
  },
  shower_box: {
    id: 'shower_box',
    label: 'Box de vidro',
    hint: 'Vão do box de banheiro (largura, profundidade, altura do vidro) — restringe o gabinete/porta ao lado.',
    countable: true,
    countKey: 'shower_box',
  },
  table: {
    id: 'table',
    label: 'Mesas (jantar / centro / lateral)',
    hint: 'Móvel solto: comprimento × largura do tampo, altura ao NPA e circulação até a parede ou outro móvel. Nas notas diga se é jantar, centro, lateral ou escritório. Não é bancada embutida — essa continua no módulo Bancada.',
    countable: true,
    countKey: 'table',
  },
  rug: {
    id: 'rug',
    label: 'Tapetes',
    hint: 'Tapete no piso: comprimento × largura (o retângulo). Espessura só se a porta raspar ou houver cadeira com rodízio; distância à parede se a posição importar no projeto.',
    countable: true,
    countKey: 'rug',
  },
};

export const MODULE_IDS = Object.keys(MODULE_DEFS);

/**
 * Módulos do modo essencial (D-P1): checklist curto de campo.
 * Núcleo já inclui paredes, larguras, diagonais e amostragem de pé-direito.
 * Porta/janela ligadas; demais grupos off — o usuário pode religar nos checkboxes.
 */
export const ESSENTIAL_MODULES = ['core', 'door', 'window'];

/**
 * @param {string|null|undefined} profileId
 * @returns {boolean}
 */
export function isEssentialProfile(profileId) {
  return profileId === 'essential';
}

/**
 * Constrói escopo essencial (API pública testável = createSurveyScope('essential')).
 * @returns {SurveyScope}
 */
export function createEssentialScope() {
  return createSurveyScope('essential');
}

export const PROFILES = {
  essential: {
    id: 'essential',
    label: 'Essencial (campo rápido)',
    description:
      'Checklist curto: paredes, larguras, diagonais, portas e janelas. Pé-direito por amostra (centro e 2 cantos opostos). Desníveis, MEP, eletros, cortinas, extras e acabamentos ficam desligados — ligue o que precisar nos módulos.',
    modules: [...ESSENTIAL_MODULES],
  },
  generic: {
    id: 'generic',
    label: 'Ambiente genérico (qualquer cômodo)',
    description:
      'Núcleo + portas/janelas + rodapé + pilar + viga + nicho + vão sob escada + mesas + tapetes + desnível de piso/parede + MEP + extras. Quantidades ajustáveis.',
    modules: [
      'core',
      'door',
      'window',
      'baseboard',
      'floor_levelness',
      'wall_plumb',
      'mep',
      'slope',
      'finishes',
      'extras',
      'pillar',
      'beam',
      'niche',
      'stair',
      'table',
      'rug',
    ],
  },
  // 2026-08-06: cozinha ISOLADA (sem lavanderia) — ver kitchen_service abaixo
  // para a variante integrada. Split deliberado (PLANO-PERFIS-MODOS-
  // ELEMENTOS.md F3): o dono do produto pediu poder escolher separada vs
  // integrada em vez de um único perfil "cozinha" genérico.
  kitchen: {
    id: 'kitchen',
    label: 'Cozinha (isolada)',
    description:
      'Cozinha isolada: eletros, bancada, pia, torre quente, coifa, pilar, rebaixo, corrida de armário, desníveis, MEP, acabamentos, extras. Sem lavanderia integrada — para isso use o perfil área de serviço.',
    modules: [
      'core',
      'pillar',
      'baseboard',
      'door',
      'window',
      'ceiling_drop',
      'floor_levelness',
      'wall_plumb',
      'counter',
      'fridge',
      'stove',
      'sink_tank',
      'appliance_column',
      'hood',
      'cabinet_run',
      'shaft',
      'mep',
      'slope',
      'finishes',
      'extras',
    ],
  },
  // 2026-08-06 (F2 + F3): relabel de "Cozinha / área de serviço" — deixa
  // explícito que este é o perfil INTEGRADO (mesmo ambiente físico), em
  // contraste com "kitchen" (isolada) e "laundry" (área de serviço isolada).
  // Id mantido (kitchen_service) — sem sessões salvas para migrar, mas
  // renomear o id só para arrumar a casa não trazia benefício visível ao
  // usuário (o rótulo é o que ele vê) e tocaria ~10 arquivos à toa
  // (aiPrompts.js, testes, index.html, etc.).
  kitchen_service: {
    id: 'kitchen_service',
    label: 'Cozinha integrada com área de serviço',
    description:
      'Cozinha integrada com área de serviço: eletros completos (geladeira, fogão, coifa, torre quente), bancada, pia, tanque, máquina de lavar, pilar, rebaixo, corrida de armário, nicho, prumada, cortinas, split, desníveis, MEP, extras.',
    modules: [
      'core',
      'pillar',
      'baseboard',
      'door',
      'window',
      'ceiling_drop',
      'floor_levelness',
      'wall_plumb',
      'counter',
      'fridge',
      'stove',
      'sink_tank',
      'appliance_column',
      'hood',
      'washer',
      'cabinet_run',
      'niche',
      'ac_unit',
      'curtains',
      'shaft',
      'mep',
      'slope',
      'finishes',
      'extras',
    ],
  },
  // 2026-08-06 (F3): área de serviço/lavanderia como cômodo separado da
  // cozinha — caimento do piso (ralo) tratado como prioridade, não opcional.
  laundry: {
    id: 'laundry',
    label: 'Área de serviço / lavanderia',
    description:
      'Área de serviço isolada: tanque, máquina de lavar/secar, bancada, armário, prumada, MEP. Caimento do piso (ralo) entra como prioridade, não como opcional.',
    modules: [
      'core',
      'door',
      'window',
      'baseboard',
      'floor_levelness',
      'wall_plumb',
      'sink_tank',
      'counter',
      'washer',
      'cabinet_run',
      'niche',
      'shaft',
      'mep',
      'slope',
      'finishes',
      'extras',
    ],
  },
  bathroom: {
    id: 'bathroom',
    label: 'Banheiro / lavabo',
    description:
      'Núcleo + aberturas + bancada/cuba + nichos + corrida de armário + rebaixo + box de vidro + desníveis + MEP + extras.',
    modules: [
      'core',
      'door',
      'window',
      'baseboard',
      'floor_levelness',
      'wall_plumb',
      'counter',
      'sink_tank',
      'niche',
      'cabinet_run',
      'ceiling_drop',
      'curtains',
      'shower_box',
      'shaft',
      'mep',
      'slope',
      'finishes',
      'extras',
    ],
  },
  living: {
    id: 'living',
    label: 'Sala / quarto / circulação',
    description:
      'Núcleo + portas/janelas + cortinas + mesas + tapetes + nichos + corrida de armário + split + pilar + viga + rebaixo + desníveis + MEP + extras.',
    modules: [
      'core',
      'door',
      'window',
      'curtains',
      'baseboard',
      'floor_levelness',
      'wall_plumb',
      'niche',
      'cabinet_run',
      'ac_unit',
      'pillar',
      'beam',
      'ceiling_drop',
      'table',
      'rug',
      'mep',
      'slope',
      'finishes',
      'extras',
    ],
  },
  // 2026-08-06 (F3): cômodo majoritariamente marcenaria — corrida de
  // armário/nicho na frente, cortinas/split como secundários.
  closet_office: {
    id: 'closet_office',
    label: 'Closet / home office',
    description:
      'Marcenaria: corrida de armário, nichos, split, viga (limita altura útil) e MEP na altura da bancada.',
    modules: [
      'core',
      'door',
      'window',
      'curtains',
      'baseboard',
      'floor_levelness',
      'wall_plumb',
      'cabinet_run',
      'niche',
      'beam',
      'ac_unit',
      'mep',
      'slope',
      'finishes',
      'extras',
    ],
  },
  // 2026-08-06 (F3): varanda/sacada/área gourmet — guarda-corpo entra como
  // módulo próprio (perímetro externo, não é "parede" no sentido do núcleo).
  balcony: {
    id: 'balcony',
    label: 'Varanda / sacada / área gourmet',
    description:
      'Varanda/sacada: cortinas, bancada, pia, mesa, corrida de armário, guarda-corpo, pilar, viga, MEP, extras.',
    modules: [
      'core',
      'door',
      'window',
      'curtains',
      'baseboard',
      'floor_levelness',
      'wall_plumb',
      'counter',
      'sink_tank',
      'cabinet_run',
      'pillar',
      'beam',
      'railing',
      'table',
      'mep',
      'slope',
      'finishes',
      'extras',
    ],
  },
  // 2026-08-06 (F3): garagem/depósito — estrutura aparente + bancada de
  // trabalho, sem eletros de cozinha.
  garage_storage: {
    id: 'garage_storage',
    label: 'Garagem / depósito',
    description:
      'Estrutura aparente (pilar, viga), bancada de trabalho, armário, prumada, MEP — sem eletros de cozinha.',
    modules: [
      'core',
      'door',
      'window',
      'baseboard',
      'floor_levelness',
      'wall_plumb',
      'pillar',
      'beam',
      'counter',
      'cabinet_run',
      'shaft',
      'stair',
      'mep',
      'slope',
      'finishes',
      'extras',
    ],
  },
  // 2026-08-06 (F3): loja/sala comercial — mesma convenção de levantamento
  // (app já atende "residencial e comercial", ver docs/DOCUMENTACAO.md §1).
  commercial: {
    id: 'commercial',
    label: 'Loja / sala comercial',
    description:
      'Núcleo + aberturas + bancada + corrida de armário + mesas + tapetes + pilar + viga + prumada + rebaixo + MEP + acabamentos + extras. Para loja ou sala comercial.',
    modules: [
      'core',
      'door',
      'window',
      'baseboard',
      'floor_levelness',
      'wall_plumb',
      'counter',
      'cabinet_run',
      'table',
      'rug',
      'pillar',
      'beam',
      'shaft',
      'ceiling_drop',
      'mep',
      'slope',
      'finishes',
      'extras',
    ],
  },
  // 2026-09-07 — interiores: projeto de teto (gesso) como trabalho principal,
  // não só módulo extra numa cozinha/sala.
  gypsum: {
    id: 'gypsum',
    label: 'Rebaixo / forro de gesso',
    description:
      'Projeto de teto: rebaixos (queda + tamanho em planta), sancas, vigas, cortinas (trilho no forro), split, MEP e extras. Perfil para o forro, não para marcenaria.',
    modules: [
      'core',
      'door',
      'window',
      'ceiling_drop',
      'beam',
      'curtains',
      'ac_unit',
      'mep',
      'slope',
      'finishes',
      'extras',
    ],
  },
  // 2026-09-07 — interiores: projeto de cortina/persiana como trabalho principal.
  window_treatments: {
    id: 'window_treatments',
    label: 'Cortinas / persianas (projeto)',
    description:
      'Projeto de cortinas/persianas: vão, laterais, folga, trilho; portas/janelas; viga e rebaixo que interferem no trilho. Sem corrida de armário.',
    modules: [
      'core',
      'door',
      'window',
      'curtains',
      'beam',
      'ceiling_drop',
      'ac_unit',
      'finishes',
      'extras',
    ],
  },
};

/**
 * Sugestão de perfil relacionado ("smart nudge" — PLANO-PERFIS-MODOS-
 * ELEMENTOS.md, pedido do dono: "app mais esperto à medida que as escolhas
 * são feitas"). Cozinha/lavanderia isoladas x integrada são a mesma decisão
 * vista por dois lados — o app pergunta em vez de esperar o usuário achar o
 * perfil certo sozinho. Puramente informativo: nunca troca o perfil sozinho,
 * só sugere; a troca de fato passa por setSurveyProfile() como qualquer
 * troca manual.
 * @type {Record<string, { targetId: string, prompt: string, actionLabel: string }>}
 */
const PROFILE_RELATIONS = {
  kitchen: {
    targetId: 'kitchen_service',
    prompt: 'Esse ambiente também inclui a área de serviço (tanque, máquina de lavar)?',
    actionLabel: 'Sim, incluir área de serviço',
  },
  laundry: {
    targetId: 'kitchen_service',
    prompt: 'Essa área de serviço é integrada com a cozinha (mesmo ambiente)?',
    actionLabel: 'Sim, unir com a cozinha',
  },
  kitchen_service: {
    targetId: 'kitchen',
    prompt: 'A área de serviço é um cômodo separado (não faz parte deste levantamento)?',
    actionLabel: 'Sim, tirar os itens de área de serviço daqui',
  },
  gypsum: {
    targetId: 'living',
    prompt: 'Além do forro, vai medir o cômodo (mesas, tapete, cortinas da sala)?',
    actionLabel: 'Sim, usar perfil Sala',
  },
  window_treatments: {
    targetId: 'living',
    prompt: 'Além das cortinas, vai medir o cômodo (mesas, tapete, rebaixo)?',
    actionLabel: 'Sim, usar perfil Sala',
  },
};

/**
 * @param {string|null|undefined} profileId
 * @returns {{ targetId: string, targetLabel: string, prompt: string, actionLabel: string }|null}
 */
/**
 * Se o usuário ligou pilar, sugere viga e sanca/rebaixo (C3).
 * @param {SurveyScope|null|undefined} scope
 * @returns {{ moduleId: string, prompt: string, actionLabel: string }|null}
 */
export function getRelatedModuleSuggestion(scope) {
  const mods = scope?.modules && typeof scope.modules === 'object' ? scope.modules : {};
  if (mods.pillar && !mods.beam) {
    return {
      moduleId: 'beam',
      prompt: 'Há peito de viga neste cômodo? Pilar sozinho não cobre interferência superior.',
      actionLabel: 'Ligar módulo Viga',
    };
  }
  if (mods.pillar && !mods.ceiling_drop) {
    return {
      moduleId: 'ceiling_drop',
      prompt: 'Há sanca ou rebaixo de teto junto ao pilar?',
      actionLabel: 'Ligar rebaixo / sanca',
    };
  }
  return null;
}

export function getRelatedProfileSuggestion(profileId) {
  const rel = profileId ? PROFILE_RELATIONS[profileId] : null;
  const target = rel ? PROFILES[rel.targetId] : null;
  if (!rel || !target) return null;
  return { ...rel, targetLabel: target.label };
}

function defaultQuantities() {
  /** @type {QuantityMap} */
  const q = {};
  for (const kind of Object.keys(COUNTABLE_KINDS)) {
    q[kind] = 1;
  }
  // Cômodo retangular típico: 4 paredes no perímetro anti-horário
  q.wall = 4;
  // Extras: default 5 (comportamento legado; teto agora é 10)
  q.custom = 5;
  // Novos tipos F3: default 1 se o módulo estiver no perfil; qty 0 efetivo quando módulo off
  q.niche = 1;
  q.cabinet_run = 1;
  q.beam = 1;
  q.cornice = 1;
  q.threshold = 1;
  q.ac_unit = 1;
  q.shaft = 1;
  q.panel = 1;
  // Novos tipos F4 (2026-08-06): mesma convenção — default 1, qty 0 efetivo
  // quando o módulo estiver off (ver activeInstanceCount).
  q.appliance_column = 1;
  q.washer = 1;
  q.hood = 1;
  q.railing = 1;
  q.stair = 1;
  q.shower_box = 1;
  return q;
}

/** Preenchido por registerCatalogStepModules() a partir do guia. */
export const STEP_MODULES = /** @type {Record<string, string[]>} */ ({});

/**
 * Registra módulo de cada step (chamado ao carregar o guia).
 * @param {{ id: string, module?: string }[]} steps
 */
export function registerCatalogStepModules(steps) {
  for (const s of steps) {
    const mod = s.module || inferModuleFromId(s.id);
    STEP_MODULES[s.id] = [mod];
  }
  // steps sem módulo inferido
  for (const s of steps) {
    if (!STEP_MODULES[s.id]) STEP_MODULES[s.id] = ['core'];
  }
}

/**
 * Prefixo → moduleId dos 14 componentes do catálogo de elementos (ordem
 * canônica de elementCatalog.js's ELEMENT_TYPE_SPECS). Primeira tentativa de
 * inferModuleFromId, antes do fallback hardcoded abaixo.
 * @type {{ prefix: string, moduleId: string }[]}
 */
const ELEMENT_MODULE_PREFIXES = buildModuleIdPrefixes();

/**
 * @param {string} stepId
 * @returns {string}
 */
export function inferModuleFromId(stepId) {
  for (const { prefix, moduleId } of ELEMENT_MODULE_PREFIXES) {
    if (stepId.startsWith(prefix)) return moduleId;
  }
  // Fallback hardcoded — ids fora do sistema de catálogo de elementos dirigido
  // por dados: núcleo (wall_/width_, tratados só por STEP_MODULES/'core'
  // padrão), medidas extras, acabamentos, inclinação avançada, nota de
  // água/gás (id fixo sem prefixo próprio) e prefixos alternativos "mortos"
  // nunca produzidos por nenhum step (countertop_/tank_ — ver F2 resolução 13).
  if (stepId.startsWith('countertop_')) return 'counter';
  if (stepId.startsWith('tank_')) return 'sink_tank';
  if (stepId === 'water_point_note') return 'mep';
  if (stepId.startsWith('custom_') || stepId === 'extras_intro') return 'extras';
  if (stepId === 'tile_note') return 'finishes';
  if (stepId === 'ceiling_slope_howto') return 'slope';
  if (stepId === 'ceiling_near_pillar') return 'pillar';
  return 'core';
}

export function clampQty(n, max = MAX_INSTANCE) {
  const v = Math.floor(Number(n));
  if (!Number.isFinite(v) || v < 1) return 1;
  if (v > max) return max;
  return v;
}

/** Prefixo de id dos perfis personalizados (F3.c) — nunca colide com builtin. */
const CUSTOM_PROFILE_ID_PREFIX = 'custom:';

/**
 * @param {string|null|undefined} id
 * @returns {boolean}
 */
export function isBuiltinProfileId(id) {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(PROFILES, id);
}

/**
 * @param {string|null|undefined} id
 * @returns {boolean}
 */
export function isCustomProfileId(id) {
  return (
    typeof id === 'string' &&
    id.startsWith(CUSTOM_PROFILE_ID_PREFIX) &&
    id.length > CUSTOM_PROFILE_ID_PREFIX.length
  );
}

/**
 * Garante id no formato `custom:…` sem sobrescrever um id builtin.
 * @param {string} rawId
 * @returns {string}
 */
export const MAX_CUSTOM_PROFILES = 200;
export const MAX_CUSTOM_PROFILE_ID_LEN = 80;

/**
 * @param {string} rawId
 * @returns {string}
 */
export function ensureCustomProfileId(rawId) {
  const trimmed = String(rawId || '').trim();
  const stripped = trimmed.startsWith(CUSTOM_PROFILE_ID_PREFIX)
    ? trimmed.slice(CUSTOM_PROFILE_ID_PREFIX.length)
    : trimmed;
  const maxSuffix = MAX_CUSTOM_PROFILE_ID_LEN - CUSTOM_PROFILE_ID_PREFIX.length;
  const safeSuffix = stripped.replace(/[^A-Za-z0-9:._-]/g, '').slice(0, maxSuffix);
  if (!safeSuffix) {
    return `${CUSTOM_PROFILE_ID_PREFIX}${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }
  return `${CUSTOM_PROFILE_ID_PREFIX}${safeSuffix}`;
}

/**
 * @param {string[]|ModuleFlags|null|undefined} modules
 * @returns {string[]}
 */
function normalizeModulesList(modules) {
  /** @type {string[]} */
  let list = [];
  if (Array.isArray(modules)) {
    list = modules.filter((m) => typeof m === 'string' && MODULE_IDS.includes(m));
  } else if (modules && typeof modules === 'object') {
    list = MODULE_IDS.filter((id) => Boolean(/** @type {ModuleFlags} */ (modules)[id]));
  }
  if (!list.includes('core')) list = ['core', ...list];
  return list;
}

/**
 * @param {unknown} raw
 * @returns {QuantityMap|undefined}
 */
function normalizeQuantitiesMap(raw) {
  if (!raw || typeof raw !== 'object') return undefined;
  /** @type {QuantityMap} */
  const quantities = {};
  let any = false;
  for (const kind of Object.keys(COUNTABLE_KINDS)) {
    if (/** @type {Record<string, unknown>} */ (raw)[kind] != null) {
      quantities[kind] = clampQty(
        /** @type {Record<string, unknown>} */ (raw)[kind],
        COUNTABLE_KINDS[kind].max
      );
      any = true;
    }
  }
  return any ? quantities : undefined;
}

/**
 * @typedef {{
 *   id: string,
 *   label: string,
 *   description: string,
 *   modules: string[],
 *   quantities?: QuantityMap,
 *   updatedAt?: string,
 * }} CustomProfileDef
 */

/**
 * Normaliza um perfil personalizado cru (storage/UI). Retorna null se inválido.
 * Ids que colidem com builtin viram `custom:<id>` — nunca sobrescrevem o catálogo fixo.
 * @param {unknown} raw
 * @returns {CustomProfileDef|null}
 */
export function normalizeCustomProfile(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const r = /** @type {Record<string, unknown>} */ (raw);
  const idSource =
    typeof r.id === 'string' && r.id.trim()
      ? r.id.trim()
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const id = ensureCustomProfileId(idSource);
  const label =
    typeof r.label === 'string' && r.label.trim()
      ? r.label.trim().slice(0, 80)
      : 'Perfil personalizado';
  const modules = normalizeModulesList(
    /** @type {string[]|ModuleFlags|null|undefined} */ (r.modules)
  );
  const quantities = normalizeQuantitiesMap(r.quantities);
  const description =
    typeof r.description === 'string' && r.description.trim()
      ? r.description.trim().slice(0, 400)
      : `Perfil personalizado: ${label}`;
  const updatedAt =
    typeof r.updatedAt === 'string' && r.updatedAt.trim()
      ? r.updatedAt.trim().slice(0, 40)
      : new Date().toISOString();
  /** @type {CustomProfileDef} */
  const out = { id, label, description, modules, updatedAt };
  if (quantities) out.quantities = quantities;
  return out;
}

/**
 * União por id (D-S5): PC e celular somam perfis custom. Mesmo id → updatedAt mais recente.
 * @param {unknown} baseList
 * @param {unknown} otherList
 * @returns {CustomProfileDef[]}
 */
export function unionCustomProfiles(baseList, otherList) {
  /** @type {Map<string, CustomProfileDef>} */
  const byId = new Map();
  /** @param {unknown} item */
  function consider(item) {
    const n = normalizeCustomProfile(item);
    if (!n) return;
    const prev = byId.get(n.id);
    if (!prev) {
      byId.set(n.id, n);
      return;
    }
    const pt = Date.parse(prev.updatedAt || '') || 0;
    const nt = Date.parse(n.updatedAt || '') || 0;
    if (nt >= pt) byId.set(n.id, n);
  }
  for (const item of Array.isArray(baseList) ? baseList : []) consider(item);
  for (const item of Array.isArray(otherList) ? otherList : []) consider(item);
  let values = [...byId.values()];
  if (values.length > MAX_CUSTOM_PROFILES) {
    values.sort((a, b) => {
      const bt = Date.parse(b.updatedAt || '') || 0;
      const at = Date.parse(a.updatedAt || '') || 0;
      return bt - at || a.id.localeCompare(b.id);
    });
    values = values.slice(0, MAX_CUSTOM_PROFILES);
  }
  return values.sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Combina base builtin (ou parcial) com overrides de um perfil custom, sem mutar entradas.
 * @param {{ id?: string, label?: string, description?: string, modules?: string[], quantities?: QuantityMap }|null|undefined} builtin
 * @param {{ id?: string, label?: string, description?: string, modules?: string[]|ModuleFlags, quantities?: QuantityMap, updatedAt?: string }|null|undefined} custom
 * @returns {CustomProfileDef}
 */
export function mergeCustomProfile(builtin, custom) {
  const b = builtin && typeof builtin === 'object' ? builtin : {};
  const c = custom && typeof custom === 'object' ? custom : {};
  const id =
    typeof c.id === 'string' && c.id.trim()
      ? ensureCustomProfileId(c.id.trim())
      : typeof b.id === 'string' && b.id.trim()
        ? isBuiltinProfileId(b.id)
          ? ensureCustomProfileId(b.id)
          : b.id
        : ensureCustomProfileId('');
  const label =
    typeof c.label === 'string' && c.label.trim()
      ? c.label.trim().slice(0, 80)
      : typeof b.label === 'string' && b.label.trim()
        ? b.label.trim()
        : 'Perfil personalizado';
  const modules =
    c.modules != null
      ? normalizeModulesList(/** @type {string[]|ModuleFlags} */ (c.modules))
      : normalizeModulesList(b.modules);
  const quantities =
    c.quantities != null
      ? normalizeQuantitiesMap(c.quantities)
      : b.quantities
        ? { ...b.quantities }
        : undefined;
  const description =
    typeof c.description === 'string' && c.description.trim()
      ? c.description.trim()
      : typeof b.description === 'string' && b.description.trim()
        ? b.description.trim()
        : `Perfil personalizado: ${label}`;
  const baseRec = /** @type {Record<string, any>} */ (b);
  const updatedAt =
    typeof c.updatedAt === 'string' && c.updatedAt.trim()
      ? c.updatedAt.trim()
      : typeof baseRec.updatedAt === 'string'
        ? baseRec.updatedAt
        : new Date().toISOString();
  /** @type {CustomProfileDef} */
  const out = { id, label, description, modules, updatedAt };
  if (quantities) out.quantities = quantities;
  return out;
}

/**
 * Resolve definição de perfil (builtin ou custom da lista).
 * @param {string} profileId
 * @param {Iterable<unknown>|null|undefined} customList
 * @returns {{ id: string, label: string, description: string, modules: string[], quantities?: QuantityMap }|null}
 */
export function resolveProfileDef(profileId, customList) {
  if (isBuiltinProfileId(profileId)) {
    const p = PROFILES[profileId];
    return {
      id: p.id,
      label: p.label,
      description: p.description,
      modules: [...p.modules],
    };
  }
  if (!customList) return null;
  for (const entry of customList) {
    const norm = normalizeCustomProfile(entry);
    if (norm && norm.id === profileId) {
      return {
        id: norm.id,
        label: norm.label,
        description: norm.description,
        modules: [...norm.modules],
        quantities: norm.quantities ? { ...norm.quantities } : undefined,
      };
    }
  }
  return null;
}

/**
 * Monta SurveyScope a partir de uma definição já resolvida (builtin ou custom).
 * @param {{ id: string, modules: string[], quantities?: QuantityMap }} def
 * @returns {SurveyScope}
 */
export function createSurveyScopeFromDefinition(def) {
  const id = def && typeof def.id === 'string' ? def.id : 'generic';
  const moduleList = normalizeModulesList(def?.modules);
  /** @type {ModuleFlags} */
  const modules = {};
  for (const mid of MODULE_IDS) {
    modules[mid] = mid === 'core' || moduleList.includes(mid);
  }
  /** @type {QuantityMap} */
  const quantities = defaultQuantities();
  if (def?.quantities && typeof def.quantities === 'object') {
    for (const kind of Object.keys(COUNTABLE_KINDS)) {
      if (def.quantities[kind] != null) {
        quantities[kind] = clampQty(def.quantities[kind], COUNTABLE_KINDS[kind].max);
      }
    }
  }
  return { profileId: id, modules, quantities };
}

/**
 * @param {string} [profileId]
 * @param {{ customProfiles?: Iterable<unknown>|null }} [opts]
 * @returns {SurveyScope}
 */
export function createSurveyScope(profileId = 'essential', opts = {}) {
  const customProfiles = opts?.customProfiles ?? null;
  if (isBuiltinProfileId(profileId)) {
    return createSurveyScopeFromDefinition(PROFILES[profileId]);
  }
  const custom = resolveProfileDef(profileId, customProfiles);
  if (custom) {
    return createSurveyScopeFromDefinition(custom);
  }
  // Perfil custom ausente/apagado → generic (F3.c). Outros ids desconhecidos → essential (legado).
  if (isCustomProfileId(profileId)) {
    return createSurveyScopeFromDefinition(PROFILES.generic);
  }
  return createSurveyScopeFromDefinition(PROFILES.essential || PROFILES.generic);
}

/**
 * @param {unknown} raw
 * @param {{ customProfiles?: Iterable<unknown>|null }} [opts]
 * @returns {SurveyScope}
 */
export function normalizeSurveyScope(raw, opts = {}) {
  const customProfiles = opts?.customProfiles;
  let profileId = 'essential';
  if (
    raw &&
    typeof raw === 'object' &&
    typeof (/** @type {{profileId?: unknown}} */ (raw).profileId) === 'string'
  ) {
    const pid = /** @type {{profileId: string}} */ (raw).profileId;
    if (isBuiltinProfileId(pid)) {
      profileId = pid;
    } else if (isCustomProfileId(pid)) {
      if (customProfiles != null) {
        // Lista explícita: se não achar, cai para generic (perfil apagado).
        profileId = resolveProfileDef(pid, customProfiles) ? pid : 'generic';
      } else {
        // Sem lista: preserva o id custom para o escopo em memória (módulos vêm do raw);
        // a UI/hydrate com adapter aplica o fallback se o perfil sumiu do storage.
        profileId = pid;
      }
    } else {
      profileId = 'essential';
    }
  }

  const base = createSurveyScope(profileId, { customProfiles: customProfiles ?? null });
  // Se o id custom foi preservado sem definição, base é generic — repor o id custom.
  const baseWithId =
    isCustomProfileId(profileId) && base.profileId !== profileId ? { ...base, profileId } : base;

  if (!raw || typeof raw !== 'object') return baseWithId;

  /** @type {ModuleFlags} */
  const modules = { ...baseWithId.modules };
  const rawModules = /** @type {{ modules?: Record<string, unknown> }} */ (raw).modules;
  if (rawModules && typeof rawModules === 'object') {
    for (const id of MODULE_IDS) {
      if (typeof rawModules[id] === 'boolean') modules[id] = rawModules[id];
    }
    // Legado: um único “Geladeira e fogão” → módulos separados (só se fridge/stove ausentes no JSON)
    if (typeof rawModules.kitchen_appliances === 'boolean') {
      const on = rawModules.kitchen_appliances;
      if (!Object.prototype.hasOwnProperty.call(rawModules, 'fridge')) {
        modules.fridge = on;
      }
      if (!Object.prototype.hasOwnProperty.call(rawModules, 'stove')) {
        modules.stove = on;
      }
    }
  }
  modules.core = true;

  /** @type {QuantityMap} */
  const quantities = { ...baseWithId.quantities };
  const rawQty = /** @type {{ quantities?: Record<string, unknown> }} */ (raw).quantities;
  if (rawQty && typeof rawQty === 'object') {
    for (const kind of Object.keys(COUNTABLE_KINDS)) {
      if (rawQty[kind] != null) {
        quantities[kind] = clampQty(rawQty[kind], COUNTABLE_KINDS[kind].max);
      }
    }
  }
  return { profileId: baseWithId.profileId, modules, quantities };
}

/**
 * @param {SurveyScope|null|undefined} _scope
 * @param {string} profileId
 * @param {{ customProfiles?: Iterable<unknown>|null }} [opts]
 * @returns {SurveyScope}
 */
export function applyProfile(_scope, profileId, opts = {}) {
  return createSurveyScope(profileId, opts);
}

export function setModuleEnabled(scope, moduleId, enabled) {
  if (moduleId === 'core') {
    return { ...scope, modules: { ...scope.modules, core: true } };
  }
  return {
    ...scope,
    modules: { ...scope.modules, [moduleId]: Boolean(enabled) },
  };
}

export function setQuantity(scope, kind, qty) {
  if (!COUNTABLE_KINDS[kind]) return scope;
  return {
    ...scope,
    quantities: {
      ...(scope.quantities || defaultQuantities()),
      [kind]: clampQty(qty, COUNTABLE_KINDS[kind].max),
    },
  };
}

export function enabledModuleSet(scope) {
  const s = scope?.modules || createSurveyScope().modules;
  const set = new Set(['core']);
  for (const [id, on] of Object.entries(s)) {
    if (on) set.add(id);
  }
  return set;
}

export function parseCountableStep(stepId) {
  for (const [kind, def] of Object.entries(COUNTABLE_KINDS)) {
    const m = String(stepId).match(def.idPattern);
    if (m) return { kind, instance: Number(m[1]) };
  }
  return null;
}

/**
 * Quantidade efetiva de paredes (1..MAX_WALLS) no escopo.
 * @param {SurveyScope|null|undefined} scope
 */
export function wallQuantity(scope) {
  return clampQty(scope?.quantities?.wall ?? 4, MAX_WALLS);
}

/**
 * Cantos de pé-direito ativos: max(4, wallQty) até MAX_WALLS.
 * @param {SurveyScope|null|undefined} scope
 */
export function ceilingCornerCount(scope) {
  const w = wallQuantity(scope);
  return Math.min(MAX_WALLS, Math.max(4, w));
}

export function isStepActive(stepId, scope) {
  const need = STEP_MODULES[stepId] || [inferModuleFromId(stepId)];
  const enabled = enabledModuleSet(scope);
  if (!need.some((m) => enabled.has(m))) return false;

  // Pé-direito: cantos e meios de parede escalam com qtd de paredes.
  // Exceção do perfil ESSENCIAL (decisão D1, 2026-08-05): ele promete
  // "campo rápido" e pedia 9 pontos só de teto (4 cantos + centro + 4 meios)
  // — sobre-amostragem que fazia o novato desistir no meio. No essencial a
  // malha mínima é centro + 2 cantos OPOSTOS (1 e 3), que já revela teto
  // caído/inclinado; quem quer a malha completa escolhe outro perfil ou liga
  // os pontos como medida extra.
  const essential = isEssentialProfile(scope?.profileId);
  const corner = String(stepId).match(/^ceiling_corner_(\d+)$/);
  if (corner) {
    const n = Number(corner[1]);
    if (n < 1 || n > ceilingCornerCount(scope)) return false;
    return essential ? n === 1 || n === 3 : true;
  }
  const mid = String(stepId).match(/^ceiling_wall_mid_(\d+)$/);
  if (mid) {
    if (essential) return false;
    const n = Number(mid[1]);
    return n >= 1 && n <= wallQuantity(scope);
  }
  // aliases legados A/B = paredes 1 e 2
  if (stepId === 'ceiling_wall_mid_A') return !essential && wallQuantity(scope) >= 1;
  if (stepId === 'ceiling_wall_mid_B') return !essential && wallQuantity(scope) >= 2;

  // Diagonais de vão (porta/janela/corrida): prova de esquadro opcional.
  // Não substituem diagonal_1/diagonal_2 do ambiente. No essencial ficam
  // de fora para o "campo rápido" continuar em 22 pontos.
  if (/^(door|window|cabinet_run)_\d+_diagonal_[12]$/.test(String(stepId))) {
    if (essential) return false;
  }

  const inst = parseCountableStep(stepId);
  if (!inst) return true;

  const max = COUNTABLE_KINDS[inst.kind]?.max || MAX_INSTANCE;
  const qty = clampQty(scope?.quantities?.[inst.kind] ?? 1, max);
  return inst.instance >= 1 && inst.instance <= qty;
}

export function filterStepsByScope(steps, scope, getId = (s) => /** @type {{id:string}} */ (s).id) {
  return steps.filter((s) => isStepActive(getId(s), scope));
}

export function countActiveMeasures(steps, scope) {
  return filterStepsByScope(
    steps.filter((s) => s.kind === 'measure'),
    scope
  ).length;
}

/**
 * countKeys que NÃO são "elementos" avulsos, e sim geometria estrutural do
 * núcleo (perímetro) — editados só no escopo avançado do intake, nunca via
 * "+ Adicionar elemento" da Lista livre: mudar a quantidade de paredes no
 * meio da coleta reabre a convenção de numeração inteira (croqui, planta em
 * L/retângulo), diferente de simplesmente medir mais uma janela.
 * @type {Set<string>}
 */
const STRUCTURAL_COUNT_KEYS = new Set(['wall', 'width']);

/**
 * moduleId (em MODULE_DEFS) que liga/desliga um dado countKey, ou null se o
 * countKey pertencer ao núcleo (sempre ativo, ex. wall/width).
 * @param {string} countKey
 * @returns {string|null}
 */
export function moduleIdForCountKey(countKey) {
  for (const def of Object.values(MODULE_DEFS)) {
    const keys = def.countKeys || (def.countKey ? [def.countKey] : []);
    if (keys.includes(countKey)) return def.id;
  }
  return null;
}

/**
 * Quantas instâncias de `countKey` estão de fato ATIVAS no escopo — 0 se o
 * módulo estiver desligado, mesmo que quantities[countKey] guarde um número
 * de quando esteve ligado (setModuleEnabled nunca toca em quantities).
 * @param {SurveyScope} scope
 * @param {string} countKey
 * @returns {number}
 */
function activeInstanceCount(scope, countKey) {
  const kindDef = COUNTABLE_KINDS[countKey];
  if (!kindDef) return 0;
  const moduleId = moduleIdForCountKey(countKey);
  const isActive = moduleId ? Boolean(scope.modules?.[moduleId]) : true;
  return isActive ? clampQty(scope.quantities?.[countKey] ?? 1, kindDef.max) : 0;
}

/**
 * Tipos oferecidos pelo "+ Adicionar elemento" (Modo Livre): todo
 * COUNTABLE_KINDS exceto os estruturais do núcleo (ver STRUCTURAL_COUNT_KEYS).
 * `current` conta só instâncias ATIVAS — ver activeInstanceCount.
 * @param {SurveyScope|null|undefined} scope
 * @returns {{ countKey: string, moduleId: string|null, current: number, max: number, atMax: boolean }[]}
 */
export function listAddableElements(scope) {
  const base = scope && typeof scope === 'object' ? scope : createSurveyScope();
  const out = [];
  for (const countKey of Object.keys(COUNTABLE_KINDS)) {
    if (STRUCTURAL_COUNT_KEYS.has(countKey)) continue;
    const max = COUNTABLE_KINDS[countKey].max;
    const current = activeInstanceCount(base, countKey);
    out.push({
      countKey,
      moduleId: moduleIdForCountKey(countKey),
      current,
      max,
      atMax: current >= max,
    });
  }
  return out;
}

/**
 * Liga o módulo (se preciso) e soma 1 à quantidade ATIVA de um tipo
 * contável — usado por "+ Adicionar elemento" no Modo Livre: o usuário
 * decide o que medir olhando o cômodo, não adivinhando quantidades no
 * intake antes de entrar (PLANO-EVOLUCAO-PLANEJAMENTO.md F1.b).
 * Não muta `scope` quando no teto ou countKey inválido/estrutural.
 * @param {SurveyScope|null|undefined} scope
 * @param {string} countKey
 * @returns {{ scope: SurveyScope, addedInstance: number|null, atMax: boolean }}
 */
export function addScopeElement(scope, countKey) {
  const base = scope && typeof scope === 'object' ? scope : createSurveyScope();
  const kindDef = COUNTABLE_KINDS[countKey];
  if (!kindDef || STRUCTURAL_COUNT_KEYS.has(countKey)) {
    return { scope: base, addedInstance: null, atMax: false };
  }
  const current = activeInstanceCount(base, countKey);
  if (current >= kindDef.max) {
    return { scope: base, addedInstance: null, atMax: true };
  }
  const nextQty = current + 1;
  const moduleId = moduleIdForCountKey(countKey);
  let nextScope = setQuantity(base, countKey, nextQty);
  if (moduleId && !base.modules?.[moduleId]) {
    nextScope = setModuleEnabled(nextScope, moduleId, true);
  }
  return { scope: nextScope, addedInstance: nextQty, atMax: false };
}

/**
 * Infere um perfil embutido inicial a partir do nome/chip do cômodo (F-01).
 * @param {string|null|undefined} rawName
 * @returns {string|null}
 */
export function inferProfileFromRoomName(rawName) {
  const s = String(rawName || '')
    .trim()
    .toLowerCase();
  if (!s) return null;
  if (/cozinha|kitchen/.test(s) && /servi|lavand|laundry/.test(s)) {
    return 'kitchen_service';
  }
  if (/cozinha|kitchen|copa/.test(s)) return 'kitchen';
  if (/banheiro|lavabo|\bwc\b|bath/.test(s)) return 'bathroom';
  if (/servi[cç]o|lavand|laundry/.test(s)) return 'laundry';
  if (/varanda|sacada|gourmet|balcony|fachada/.test(s)) return 'balcony';
  if (/closet|escrit[oó]rio|home\s*office|\boffice\b/.test(s)) return 'closet_office';
  if (/garagem|dep[oó]sito|garage|storage/.test(s)) return 'garage_storage';
  if (/comercial|\bloja\b|commercial/.test(s)) return 'commercial';
  if (/gesso|forro|sanca/.test(s)) return 'gypsum';
  if (/cortina|persiana|curtain|blind/.test(s)) return 'window_treatments';
  if (/sala|quarto|su[ií]te|dormit|corredor|hall|living|bedroom/.test(s)) return 'living';
  return null;
}
