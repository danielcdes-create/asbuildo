/**
 * Catálogo completo de etapas as-built (biblioteca).
 * O que aparece na sessão depende do SurveyScope (perfil + módulos),
 * NÃO da foto automaticamente — a foto é evidência/contexto.
 *
 * Linguagem para leigo; ferramentas: Mileseey D9 Pro + trena de 5 m.
 *
 * @typedef {'safety'|'setup'|'measure'|'check'|'note'} StepKind
 * @typedef {{
 *   id: string,
 *   section: string,
 *   kind: StepKind,
 *   title: string,
 *   why: string,
 *   how: string,
 *   toolTip: string,
 *   unit: 'mm'|null,
 *   required: boolean,
 *   image?: string|null,
 * }} GuideStep
 */

import { getStepImage } from './guideImages.js';
import { filterStepsByScope, MAX_INSTANCE } from './profiles.js';

/**
 * Gera etapas de porta 1..MAX (quantidade no intake filtra).
 * @returns {GuideStep[]}
 */
function buildDoorSteps() {
  /** @type {GuideStep[]} */
  const out = [];
  for (let n = 1; n <= MAX_INSTANCE; n++) {
    out.push(
      {
        id: `door_${n}_width`,
        section: 'C. Aberturas',
        kind: 'measure',
        title: `Porta ${n} — largura do vão`,
        why: `Largura da Porta ${n}. No croqui, marque qual porta é a ${n} (ex.: entrada, despensa).`,
        how: `Identifique a Porta ${n} no croqui. Meça a largura livre do vão (entre batentes). Prefira vão livre. Nas notas: sentido de abertura e nome da porta (ex.: “Porta 2 = banheiro”).`,
        toolTip: 'Trena de 5 m no vão. D9 Pro se preferir, com alvo no batente oposto.',
        unit: 'mm',
        required: n === 1,
      },
      {
        id: `door_${n}_height`,
        section: 'C. Aberturas',
        kind: 'measure',
        title: `Porta ${n} — altura do vão`,
        why: `Altura da Porta ${n} (piso → verga).`,
        how: `Na mesma Porta ${n}: do piso acabado até a face inferior da verga / batente superior.`,
        toolTip: 'D9 Pro vertical ou trena de 5 m.',
        unit: 'mm',
        required: n === 1,
      },
      {
        id: `door_${n}_to_corner`,
        section: 'C. Aberturas',
        kind: 'measure',
        title: `Porta ${n} — distância até canto/pilar`,
        why: `Posiciona a Porta ${n} no croqui e nos módulos laterais.`,
        how: `Da face do batente da Porta ${n} até o canto de parede ou pilar de referência. Anote qual lado (esquerdo/direito no croqui).`,
        toolTip: 'Trena de 5 m ou D9 Pro.',
        unit: 'mm',
        required: n === 1,
      }
    );
  }
  return out;
}

/**
 * Gera etapas de janela 1..MAX.
 * @returns {GuideStep[]}
 */
function buildWindowSteps() {
  /** @type {GuideStep[]} */
  const out = [];
  for (let n = 1; n <= MAX_INSTANCE; n++) {
    out.push(
      {
        id: `window_${n}_sill_height`,
        section: 'B. Alturas / C. Aberturas',
        kind: 'measure',
        title: `Janela ${n} — altura do peitoril`,
        why: `Peitoril da Janela ${n}. Marque no croqui qual é a Janela ${n} (ex.: sobre a pia, fachada).`,
        how: `Do NPA até a face superior do peitoril da Janela ${n}. Nas notas: localização (ex.: “Janela 2 = parede do fundo”).`,
        toolTip: 'D9 Pro ou trena de 5 m. Meça no centro do peitoril.',
        unit: 'mm',
        required: n === 1,
      },
      {
        id: `window_${n}_opening_height`,
        section: 'B. Alturas / C. Aberturas',
        kind: 'measure',
        title: `Janela ${n} — altura do vão`,
        why: `Altura total do vão da Janela ${n}.`,
        how: `Na Janela ${n}: do peitoril até a parte inferior da verga / topo do vão.`,
        toolTip: 'Mileseey D9 Pro na vertical; trena de 5 m se o laser refletir no alumínio.',
        unit: 'mm',
        required: n === 1,
      },
      {
        id: `window_${n}_width`,
        section: 'C. Aberturas',
        kind: 'measure',
        title: `Janela ${n} — largura do vão`,
        why: `Largura da Janela ${n} para marcenaria sob/ao lado.`,
        how: `Largura total do vão da Janela ${n}. Anote nº de folhas se for deslizante.`,
        toolTip: 'D9 Pro horizontal; se o alumínio ofuscar, use trena de 5 m.',
        unit: 'mm',
        required: n === 1,
      }
    );
  }
  return out;
}

/**
 * Rebaixamento de teto (forro/gesso) — até 3 trechos distintos.
 * @returns {GuideStep[]}
 */
function buildCeilingDropSteps() {
  /** @type {GuideStep[]} */
  const out = [
    {
      id: 'ceiling_drop_intro',
      section: 'B. Alturas / Rebaixamento',
      kind: 'setup',
      title: 'Rebaixamento de teto — o que medir',
      why: 'Forro rebaixado muda o pé-direito útil e a marcenaria piso–teto / aéreos.',
      how: 'No intake você disse quantos trechos de rebaixo existem. Cada “Rebaixo N” deve ser identificado no croqui (ex.: Rebaixo 1 = sobre a ilha; Rebaixo 2 = corredor). Meça só os trechos que marcou. Sem rebaixo? Desligue o módulo ou use N/A.',
      toolTip: 'D9 Pro vertical + croqui com contorno do rebaixo. Trena de 5 m se o laser falhar no gesso escuro.',
      unit: null,
      required: false,
    },
  ];
  for (let n = 1; n <= MAX_INSTANCE; n++) {
    out.push(
      {
        id: `ceiling_drop_${n}_height_useful`,
        section: 'B. Alturas / Rebaixamento',
        kind: 'measure',
        title: `Rebaixo ${n} — pé-direito sob o rebaixo (piso → face inferior)`,
        why: `Altura útil sob o Rebaixo ${n} (o “teto” que se vê no forro).`,
        how: `No trecho do Rebaixo ${n}: do NPA até a face inferior do forro rebaixado. Nas notas: onde fica (ex.: “sobre a mesa”). 3 leituras no mesmo ponto.`,
        toolTip: 'Mileseey D9 Pro apontando ao forro. Escada se necessário — nunca suba em móveis.',
        unit: 'mm',
        required: false,
      },
      {
        id: `ceiling_drop_${n}_drop_depth`,
        section: 'B. Alturas / Rebaixamento',
        kind: 'measure',
        title: `Rebaixo ${n} — altura do rebaixo (profundidade do “degrau”)`,
        why: `Quanto o Rebaixo ${n} desce em relação ao teto mais alto / estrutural.`,
        how: `Diferença entre o teto alto (ou laje) e a face inferior do rebaixo — meça o “degrau” vertical do rebaixo, ou meça os dois pés-direitos e anote a diferença. 3 leituras do mesmo vão vertical.`,
        toolTip: 'D9 Pro: do forro rebaixado até o teto alto, se acessível; senão calcule com duas alturas de pé-direito.',
        unit: 'mm',
        required: false,
      }
    );
  }
  return out;
}

/** Biblioteca completa de etapas (filtrar com getAllSteps(scope)). */
/** @type {GuideStep[]} */
export const GUIDE_STEPS = [
  // —— Segurança e preparação ——
  {
    id: 'safety_shoes',
    section: 'Segurança',
    kind: 'safety',
    title: 'Calçado e piso',
    why: 'Piso perto de pia e tanque pode estar molhado e escorregadio.',
    how: 'Use calçado antiderrapante. Seque o piso se estiver molhado. Não obstrua portas de saída.',
    toolTip: 'Nenhuma trena ainda — só preparação.',
    unit: null,
    required: false,
  },
  {
    id: 'safety_pets_ladder',
    section: 'Segurança',
    kind: 'safety',
    title: 'Pets, escada e objetos',
    why: 'Tropeços e quedas são as principais causas de acidente em levantamento.',
    how: 'Coloque pets em outro cômodo. Nunca suba em móveis ou eletros — use escada estável, de preferência com ajuda. Cuidado com tomadas e, se houver, ponto de gás.',
    toolTip: 'Trabalhe em dupla quando possível: um mede, outro anota no app.',
    unit: null,
    required: false,
  },
  {
    id: 'setup_photos',
    section: 'Preparação',
    kind: 'setup',
    title: 'Fotos gerais e croqui',
    why: 'Fotos e croqui amarram as medidas aos cantos reais do ambiente.',
    how: 'Tire fotos de todos os ângulos. No papel, desenhe a planta baixa e numere as paredes (A, B, C…). Marque o que existir: porta, janela, pilar, móveis fixos relevantes.',
    toolTip: 'Nas fotos de detalhe, deixe a trena de 5 m ou o laser Mileseey D9 Pro visível como escala.',
    unit: null,
    required: false,
  },
  {
    id: 'setup_datum',
    section: 'Preparação',
    kind: 'setup',
    title: 'Ponto de origem (datum)',
    why: 'Todas as posições devem partir do mesmo ponto para o croqui fechar.',
    how: 'Escolha um canto fixo (ex.: canto da parede junto à porta ou face de um pilar). Marque com fita crepe se precisar. Sempre meça a partir das faces acabadas das paredes.',
    toolTip: 'Use o Mileseey D9 Pro do canto ao alvo (modo distância simples). Confirme com a trena de 5 m se o laser não “vê” bem o canto.',
    unit: null,
    required: false,
  },

  // —— A. Dimensões gerais ——
  {
    id: 'wall_A_length',
    section: 'A. Planta baixa',
    kind: 'measure',
    title: 'Comprimento da parede / trecho A (perímetro)',
    why: 'Define o contorno do ambiente no croqui (qualquer cômodo).',
    how: 'Do canto de origem, meça o primeiro trecho de parede no sentido horário. Anote 3 vezes o mesmo vão. Se o croqui tiver mais de 3 lados, use as notas para trechos D, E…',
    toolTip: 'Preferência: Mileseey D9 Pro (face a face, alvo na parede oposta ou canto). Trena de 5 m se o vão for curto ou houver obstáculo no laser.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'wall_B_length',
    section: 'A. Planta baixa',
    kind: 'measure',
    title: 'Comprimento da parede / trecho B',
    why: 'Fecha o perímetro com a parede adjacente.',
    how: 'Meça o próximo segmento de parede no mesmo sentido. Se houver recuo, meça cada face separadamente e anote.',
    toolTip: 'Mileseey D9 Pro: mantenha o aparelho nivelado. Em vão > 5 m, use só o laser (a trena de 5 m não alcança).',
    unit: 'mm',
    required: true,
  },
  {
    id: 'wall_C_length',
    section: 'A. Planta baixa',
    kind: 'measure',
    title: 'Comprimento da parede / trecho C',
    why: 'Completa o perímetro principal (ambientes retangulares típicos).',
    how: 'Continue no sentido horário. Ambientes com mais lados: registre trechos extras nas notas ou em fotos com croqui.',
    toolTip: 'D9 Pro em modo contínuo ajuda a “varrer” até achar o canto. Trave a leitura e confira com trena de 5 m quando couber.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'width_zone_1',
    section: 'A. Planta baixa',
    kind: 'measure',
    title: 'Largura do espaço — zona 1',
    why: 'Larguras em 3 pontos mostram se as paredes estão paralelas (válido em qualquer cômodo).',
    how: 'Meça parede a parede em um 1º ponto característico (ex.: perto de um móvel principal, da porta ou da cama). Anote nas notas qual ponto usou.',
    toolTip: 'Mileseey D9 Pro: aponte perpendicular à parede oposta. Evite medir em ângulo (aumenta o valor).',
    unit: 'mm',
    required: true,
  },
  {
    id: 'width_zone_2',
    section: 'A. Planta baixa',
    kind: 'measure',
    title: 'Largura do espaço — zona 2',
    why: 'Segundo ponto de largura para detectar afunilamento.',
    how: 'Outro ponto ao longo do ambiente (ex.: meio do cômodo ou outro móvel). Compare com a zona 1.',
    toolTip: 'Trena de 5 m se o laser bater em móveis ou obstáculos.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'width_zone_3',
    section: 'A. Planta baixa',
    kind: 'measure',
    title: 'Largura do espaço — zona 3',
    why: 'Terceiro ponto de largura (boa prática as-built).',
    how: 'Terceiro ponto distinto (ex.: perto da janela ou do fundo do cômodo). Anote o local nas notas.',
    toolTip: 'D9 Pro: se vidro refletir o laser, use alvo opaco ou a trena de 5 m.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'pillar_width',
    section: 'A. Planta baixa',
    kind: 'measure',
    title: 'Pilar estrutural — largura',
    why: 'Pilares definem módulos de marcenaria e circulação.',
    how: 'Meça a face mais larga do pilar (largura aparente na planta).',
    toolTip: 'Trena de 5 m ou D9 Pro em distâncias curtas (modo face frontal). Meça face acabada (pintura/revestimento).',
    unit: 'mm',
    required: true,
  },
  {
    id: 'pillar_depth',
    section: 'A. Planta baixa',
    kind: 'measure',
    title: 'Pilar estrutural — profundidade',
    why: 'Profundidade do pilar impacta profundidade de armários e vãos.',
    how: 'Meça a face perpendicular à largura (quanto o pilar “entra” no ambiente).',
    toolTip: 'Trena de 5 m costuma ser mais prática em pilares pequenos que o laser.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'pillar_to_wall_left',
    section: 'A. Planta baixa',
    kind: 'measure',
    title: 'Pilar — distância até parede adjacente (lado 1)',
    why: 'Posiciona o pilar no croqui a partir das paredes.',
    how: 'Do face do pilar até a parede mais próxima desse lado, em linha reta e paralela ao piso.',
    toolTip: 'Mileseey D9 Pro: apoie o aparelho na face do pilar, alvo na parede.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'pillar_to_wall_right',
    section: 'A. Planta baixa',
    kind: 'measure',
    title: 'Pilar — distância até parede adjacente (lado 2)',
    why: 'Fecha a posição do pilar nos dois lados.',
    how: 'Repita no outro lado do pilar até a outra parede ou elemento de referência do croqui.',
    toolTip: 'Confira: largura do vão + pilar + outro vão deve bater com a parede de fundo (tolerância de alguns mm).',
    unit: 'mm',
    required: true,
  },
  {
    id: 'clearance_to_room',
    section: 'A. Planta baixa',
    kind: 'measure',
    title: 'Vão livre de circulação (pilar → sala / passagem)',
    why: 'Garante passagem e abertura de portas de armários/geladeira.',
    how: 'Meça a menor largura livre de circulação no caminho principal (ex.: ao lado do pilar em direção à sala).',
    toolTip: 'D9 Pro ou trena de 5 m; use o menor vão real, não o “ideal” sem móveis.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'diagonal_1',
    section: 'A. Planta baixa / Esquadro',
    kind: 'measure',
    title: 'Diagonal 1 do ambiente',
    why: 'Diagonais iguais (ou quase) indicam esquadro; diferença grande = paredes fora de 90°.',
    how: 'Meça de um canto ao canto oposto (diagonal). Anote os 3 valores com cuidado — diagonais longas amplificam erro de ângulo.',
    toolTip: 'Preferência forte: Mileseey D9 Pro (vãos longos). Trena de 5 m só se a diagonal for ≤ 5 m.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'diagonal_2',
    section: 'A. Planta baixa / Esquadro',
    kind: 'measure',
    title: 'Diagonal 2 do ambiente',
    why: 'Compara com a diagonal 1 para verificar se o retângulo está “em esquadro”.',
    how: 'Meça a outra diagonal (os outros dois cantos opostos). Se a diferença for grande, anote na etapa de irregularidades.',
    toolTip: 'Mesma ferramenta e mesma altura do laser nas duas diagonais para comparar de forma justa.',
    unit: 'mm',
    required: true,
  },

  // —— B. Alturas (pé-direito: amostragem residencial) ——
  {
    id: 'ceiling_sampling_plan',
    section: 'B. Alturas',
    kind: 'setup',
    title: 'Plano de amostragem do pé-direito',
    why: 'Não é preciso medir a cada poucos cm; o objetivo é achar a maior e a menor altura e onde elas caem.',
    how: 'Obrigatório: todos os cantos, o centro do ambiente e, de preferência, junto ao pilar. Ao longo de cada parede, meça a cada 100–150 cm. Parede curta (&lt; ~2,5–3 m): só extremos + ponto médio. Se vir desnível, densifique para 50–100 cm no trecho suspeito (forro, piso nivelado, armários altos).',
    toolTip: 'Marque no croqui com fita crepe os pontos. Use o Mileseey D9 Pro na vertical; trena de 5 m se o laser falhar no teto escuro.',
    unit: null,
    required: false,
  },
  {
    id: 'ceiling_corner_1',
    section: 'B. Alturas',
    kind: 'measure',
    title: 'Pé-direito — canto 1',
    why: 'Cantos são obrigatórios: costumam concentrar desnível de laje/forro.',
    how: 'Do piso acabado ao teto no primeiro canto. Use escada se necessário — nunca suba em eletros. Faça 3 leituras no mesmo ponto.',
    toolTip: 'Mileseey D9 Pro apontando ao teto (modo vertical). Confira nível do aparelho; trena de 5 m se o laser falhar no teto escuro.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'ceiling_corner_2',
    section: 'B. Alturas',
    kind: 'measure',
    title: 'Pé-direito — canto 2',
    why: 'Segundo canto do perímetro.',
    how: 'Repita no próximo canto, no sentido do croqui (horário ou anti-horário).',
    toolTip: 'D9 Pro: mesmo procedimento; anote se o teto for rebaixado (gesso) em só parte do cômodo.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'ceiling_corner_3',
    section: 'B. Alturas',
    kind: 'measure',
    title: 'Pé-direito — canto 3',
    why: 'Terceiro canto — fecha a malha mínima de extremos.',
    how: 'Terceiro canto do ambiente. Compare mentalmente com os anteriores; se a diferença for grande, densifique depois ao longo da parede.',
    toolTip: 'Mileseey D9 Pro vertical; trena de 5 m como backup.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'ceiling_corner_4',
    section: 'B. Alturas',
    kind: 'measure',
    title: 'Pé-direito — canto 4',
    why: 'Quarto canto (ambientes retangulares típicos de cozinha/área de serviço).',
    how: 'Último canto principal. Ambientes com mais cantos (reentrâncias): repita a lógica em cada canto extra e anote nas notas.',
    toolTip: 'D9 Pro; mantenha a mesma base de apoio do laser entre cantos para comparar de forma justa.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'ceiling_center',
    section: 'B. Alturas',
    kind: 'measure',
    title: 'Pé-direito — centro do ambiente',
    why: 'O centro costuma revelar flecha de laje ou forro que os cantos sozinhos não mostram.',
    how: 'Meça no centro geométrico aproximado da cozinha/área de serviço (ou centro da área de trabalho principal).',
    toolTip: 'Laser vertical do D9 Pro; se o piso for irregular, apoie sobre uma base estável e plana.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'ceiling_near_pillar',
    section: 'B. Alturas',
    kind: 'measure',
    title: 'Pé-direito — próximo ao pilar estrutural',
    why: 'Junto ao pilar a laje/forro e a circulação mudam; essencial para armários altos e painéis.',
    how: 'Meça o mais perto possível do pilar (sem encostar o laser de forma instável). Se não houver pilar, anote “N/A” nas notas e repita no ponto mais crítico visualmente.',
    toolTip: 'Mileseey D9 Pro; trena de 5 m se o vão vertical for curto e o laser “pular” no pilar.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'ceiling_wall_mid_A',
    section: 'B. Alturas',
    kind: 'measure',
    title: 'Pé-direito — meio da parede A (amostra ao longo)',
    why: 'Ao longo de cada parede: intervalo 100–150 cm; em parede curta, o meio já cobre a regra “extremos + médio”.',
    how: 'No meio do comprimento da parede A (ou a cada 1,0–1,5 m se a parede for longa — anote posições extras nas notas). Se notar desnível, densifique para 50–100 cm nesse trecho.',
    toolTip: 'D9 Pro vertical; marque a posição no croqui (ex.: “A @ 1,25 m do canto 1”).',
    unit: 'mm',
    required: true,
  },
  {
    id: 'ceiling_wall_mid_B',
    section: 'B. Alturas',
    kind: 'measure',
    title: 'Pé-direito — meio da parede B (amostra ao longo)',
    why: 'Segunda parede: mesma lógica de amostragem residencial compacta.',
    how: 'Meio da parede B (ou grade 100–150 cm se longa). Objetivo: localizar máx/mín e a inclinação aproximada.',
    toolTip: 'Mileseey D9 Pro; trena de 5 m como verificação pontual.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'ceiling_extremes_note',
    section: 'B. Alturas',
    kind: 'note',
    title: 'Registrar maior e menor pé-direito observados',
    why: 'Com o conjunto de pontos dá para calcular inclinação aproximada e dimensionar marcenaria piso–teto com o mínimo controlante.',
    how: 'Nas notas: anote qual ponto teve a menor altura (valor seguro para encaixe) e a maior. Se densificou algum trecho (50–100 cm), diga onde e por quê.',
    toolTip: 'Use os valores “seguro (mín)” de cada ponto já calculados pelo app a partir das 3 leituras.',
    unit: null,
    required: false,
  },
  {
    id: 'ceiling_slope_howto',
    section: 'B. Alturas / Inclinação',
    kind: 'setup',
    title: 'Como calcular a inclinação do pé-direito',
    why: 'Quantifica desnível de forma objetiva (%, razão 1:X e graus) para o croqui as-built e marcenaria piso–teto.',
    how: 'Escolha dois pontos na direção de interesse (ex.: ao longo de uma parede). Prefira o de maior e o de menor altura para a inclinação máxima nessa direção. Meça a distância horizontal L no piso (realmente horizontal). Δh = |h1 − h2|; i(%) = (Δh/L)×100; razão 1:(L/Δh); θ = arctan(Δh/L). Repita em outros pares. Anote a direção (ex.: “desce em direção à janela”). Valores ≥ 0,5–1% merecem registro detalhado. Se o piso também desnivelar, o Δh do pé-direito combina teto+piso.',
    toolTip: 'L com Mileseey D9 Pro ou trena de 5 m no piso. O cálculo fica na etapa de Revisão do app (selecione dois pé-direitos já medidos + L).',
    unit: null,
    required: false,
  },
  {
    id: 'baseboard_note',
    section: 'B. Alturas / Rodapé',
    kind: 'note',
    title: 'Rodapé — onde existe? (flexível por parede)',
    why: 'Nem todas as paredes têm rodapé. Em cozinha/área de serviço é comum faltar atrás da geladeira, sob pia, no vão da porta ou em trechos só com azulejo. Marcenaria precisa saber onde HÁ e onde NÃO HÁ.',
    how: 'Antes de medir: percorra o croqui e anote parede a parede (A/B/C…). Ex.: “A e B com rodapé 10 cm; C sem; trecho atrás da geladeira sem”. Material (madeira/PVC/cerâmica). Se será mantido ou removido. Não invente medida onde não existe — nas etapas numéricas use o botão “Sem rodapé / N/A”.',
    toolTip: 'Foto de detalhe com a trena de 5 m ajuda. Se o ambiente inteiro não tem rodapé, marque as duas medidas numéricas como N/A e descreva aqui.',
    unit: null,
    required: false,
  },
  {
    id: 'baseboard_height',
    section: 'B. Alturas / Rodapé',
    kind: 'measure',
    title: 'Rodapé — altura (piso → topo) — só onde existir',
    why: 'Onde há rodapé, a altura define sapatas e recortes de módulos baixos. Onde não há, não meça: use N/A.',
    how: 'Só meça trechos COM rodapé. Do NPA até o topo. Se alturas forem diferentes entre paredes, use as notas ou repita mentalmente o menor valor controlante. Sem rodapé neste ponto? Botão “Sem este elemento / N/A” — não digite zero fingindo medida.',
    toolTip: 'Trena de 5 m ou régua; D9 Pro em distância curta. Opcional: se não houver rodapé em lugar nenhum, N/A e siga.',
    unit: 'mm',
    required: false,
  },
  {
    id: 'baseboard_thickness',
    section: 'B. Alturas / Rodapé',
    kind: 'measure',
    title: 'Rodapé — espessura / projeção — só onde existir',
    why: 'Onde o rodapé existe, a projeção da parede impacta profundidade de armários. Sem rodapé = N/A, sem número inventado.',
    how: 'Só se houver rodapé: da face da parede acabada até a face mais saliente. Se só algumas paredes tiverem, meça um trecho típico e detalhe nas notas quais paredes. Ausente? Marque N/A.',
    toolTip: 'Trena de 5 m ou régua. Etapa opcional e flexível por trecho.',
    unit: 'mm',
    required: false,
  },
  {
    id: 'countertop_height',
    section: 'B. Alturas',
    kind: 'measure',
    title: 'Altura da bancada (piso → face superior)',
    why: 'Altura padrão de bancada e alinhamento de módulos baixos.',
    how: 'Do piso acabado até a face superior da bancada (não a saia inferior).',
    toolTip: 'Trena de 5 m ou D9 Pro em distância curta. Meça em 3 pontos ao longo da bancada se ela for longa (use o menor se for para portas de módulo).',
    unit: 'mm',
    required: true,
  },
  {
    id: 'tank_height',
    section: 'B. Alturas',
    kind: 'measure',
    title: 'Altura do tanque (piso → borda superior)',
    why: 'Alinha marcenaria e tampo com o tanque existente.',
    how: 'Do piso até a borda superior do tanque de lavar.',
    toolTip: 'Trena de 5 m é ideal. Evite medir com a borda molhada escorregadia.',
    unit: 'mm',
    required: false,
  },
  // —— Rebaixamento de teto (módulo ceiling_drop; qtd no intake) ——
  ...buildCeilingDropSteps(),

  // —— Janelas e portas: instâncias 1..3 (quantidade no intake) ——
  ...buildWindowSteps(),
  ...buildDoorSteps(),

  // —— D. Fixos e eletros ——
  {
    id: 'fridge_width',
    section: 'D. Eletros e fixos',
    kind: 'measure',
    title: 'Geladeira — largura',
    why: 'Nicho e laterais de marcenaria dependem da largura real do aparelho.',
    how: 'Largura máxima do corpo (incluindo puxadores se entrarem no vão). Meça com portas fechadas.',
    toolTip: 'Trena de 5 m. Reserve espaço extra nas notas para abertura total das portas.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'fridge_depth',
    section: 'D. Eletros e fixos',
    kind: 'measure',
    title: 'Geladeira — profundidade',
    why: 'Profundidade define alinhamento com balcão e circulação.',
    how: 'Da face traseira (ou parede) até a parte mais saliente da frente (porta/puxador).',
    toolTip: 'Trena de 5 m entre parede e frente. D9 Pro se houver espaço atrás.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'fridge_height',
    section: 'D. Eletros e fixos',
    kind: 'measure',
    title: 'Geladeira — altura',
    why: 'Armários altos e duto de ventilação superior.',
    how: 'Do piso até o topo do aparelho (incluindo eventuais suportes).',
    toolTip: 'D9 Pro vertical ou trena de 5 m.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'stove_width',
    section: 'D. Eletros e fixos',
    kind: 'measure',
    title: 'Fogão — largura',
    why: 'Vão do fogão e continuidade da bancada.',
    how: 'Largura total do fogão/cooktop no lugar de uso. Localize visualmente o ponto de gás (não force conexões).',
    toolTip: 'Trena de 5 m. Cuidado com grades quentes se o fogão tiver sido usado.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'counter_length',
    section: 'D. Eletros e fixos',
    kind: 'measure',
    title: 'Bancada — comprimento do trecho principal',
    why: 'Comprimento de tampo e módulos baixos.',
    how: 'Ao longo da face frontal ou da parede de apoio — use o mesmo critério no croqui. Meça cada trecho em L separadamente se houver.',
    toolTip: 'Mileseey D9 Pro ao longo da parede; trena de 5 m em trechos curtos ou com obstáculo.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'counter_depth',
    section: 'D. Eletros e fixos',
    kind: 'measure',
    title: 'Bancada — profundidade',
    why: 'Profundidade padrão de marcenaria e encaixe de cuba.',
    how: 'Da parede (ou frente do fundo) até a borda frontal do tampo.',
    toolTip: 'Trena de 5 m é a mais simples aqui.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'sink_outer',
    section: 'D. Eletros e fixos',
    kind: 'measure',
    title: 'Tanque/cuba — dimensão externa principal (largura)',
    why: 'Corta do tampo e posição sob a janela.',
    how: 'Largura externa do tanque ou da cuba da pia. Anote nas notas se é tanque de serviço ou cuba de cozinha.',
    toolTip: 'Trena de 5 m. Inclua flanges se forem do modelo atual a manter.',
    unit: 'mm',
    required: false,
  },

  // —— E. Instalações (MEP) ——
  {
    id: 'outlet_height_main',
    section: 'E. Instalações',
    kind: 'measure',
    title: 'Tomada principal da bancada — altura ao piso',
    why: 'Altura de tomadas define recortes e posição de eletros de bancada.',
    how: 'Do piso acabado até o centro (ou base) da tomada — use o mesmo critério em todas. Meça também a distância horizontal ao canto no croqui (anote nas notas).',
    toolTip: 'Trena de 5 m. Não force plugues; desligue se for mexer no circuito.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'switch_height',
    section: 'E. Instalações',
    kind: 'measure',
    title: 'Interruptor (ou interfone de parede) — altura ao piso',
    why: 'Posição de interruptores e aparelhos de parede no projeto.',
    how: 'Altura do piso ao centro do dispositivo. Inclua interfone ou aparelho próximo ao pilar se existir.',
    toolTip: 'Trena de 5 m.',
    unit: 'mm',
    required: false,
  },
  {
    id: 'water_point_note',
    section: 'E. Instalações',
    kind: 'note',
    title: 'Pontos de água, esgoto e gás (registro descritivo)',
    why: 'MEP é essencial para as-built seguro; nem tudo é “só número”.',
    how: 'Nas notas: localize visualmente água fria/quente, sifão/esgoto da pia e tanque, ralo de piso e ponto de gás do fogão (altura aproximada se visível). Não desconecte registros sem necessidade.',
    toolTip: 'Use a trena de 5 m ou o D9 Pro só para distâncias horizontais/altura quando o ponto estiver acessível e seguro.',
    unit: null,
    required: false,
  },

  // —— F. Acabamentos e irregularidades ——
  {
    id: 'tile_note',
    section: 'F. Acabamentos',
    kind: 'note',
    title: 'Piso, azulejo e irregularidades',
    why: 'Acabamento e desníveis explicam por que medidas “não fecham” no croqui.',
    how: 'Anote: tamanho aproximado do piso/azulejo, altura do revestimento se não for total, rachaduras, desníveis, desalinhamentos e o que é fixo vs móvel (bolsas, panos, utensílios).',
    toolTip: 'Para um azulejo de amostra, trena de 5 m ou régua; D9 Pro não é necessário.',
    unit: null,
    required: false,
  },
  {
    id: 'esquadro_check',
    section: 'Verificação final',
    kind: 'check',
    title: 'Conferir esquadro e consistência',
    why: 'Antes de encerrar, valide se perímetro + diagonais fazem sentido.',
    how: 'Compare diagonal 1 e 2. Some trechos de parede e confira com medidas opostas. Se o spread das 3 leituras de algum ponto passou da tolerância, refaça esse ponto.',
    toolTip: 'Releia com Mileseey D9 Pro os vãos longos e com trena de 5 m os detalhes curtos. Prefira milímetros no app.',
    unit: null,
    required: false,
  },

  // —— Medidas extras (livres: o que o código não pré-definiu) ——
  {
    id: 'extras_intro',
    section: 'Medidas extras',
    kind: 'setup',
    title: 'Medidas extras (o que não está no checklist)',
    why: 'Nenhum catálogo cobre 100% dos ambientes. Use os slots abaixo para vãos, recortes, nichos, soleiras, prateleiras existentes, etc.',
    how: 'Em cada “Medida extra N”, digite um nome claro do que está medindo (ex.: “vão do nicho sob a escada”) e as 3 leituras. Se não precisar de um slot, marque N/A ou pule. Ative/desative o módulo “Medidas extras” no início se quiser esconder tudo.',
    toolTip: 'Trena D9 Pro ou de 5 m, conforme o vão. Prefira mm.',
    unit: null,
    required: false,
  },
  {
    id: 'custom_1',
    section: 'Medidas extras',
    kind: 'measure',
    title: 'Medida extra 1',
    why: 'Slot livre para algo importante que não está nas etapas anteriores.',
    how: 'Dê um nome no campo “O que está medindo?” e faça 3 leituras do mesmo vão. Ex.: “altura do peitoril do ar-condicionado”, “largura do nicho”.',
    toolTip: 'Mesma regra das outras medidas: 3 leituras → média / mín / seguro.',
    unit: 'mm',
    required: false,
  },
  {
    id: 'custom_2',
    section: 'Medidas extras',
    kind: 'measure',
    title: 'Medida extra 2',
    why: 'Segundo slot livre.',
    how: 'Nomeie o que está medindo e colete 3 leituras. N/A se não usar.',
    toolTip: 'Mileseey D9 Pro ou trena de 5 m.',
    unit: 'mm',
    required: false,
  },
  {
    id: 'custom_3',
    section: 'Medidas extras',
    kind: 'measure',
    title: 'Medida extra 3',
    why: 'Terceiro slot livre.',
    how: 'Nomeie e meça 3 vezes o mesmo ponto. N/A se não usar.',
    toolTip: 'Mileseey D9 Pro ou trena de 5 m.',
    unit: 'mm',
    required: false,
  },
  {
    id: 'custom_4',
    section: 'Medidas extras',
    kind: 'measure',
    title: 'Medida extra 4',
    why: 'Quarto slot livre.',
    how: 'Nomeie e meça 3 vezes. N/A se não usar.',
    toolTip: 'Mileseey D9 Pro ou trena de 5 m.',
    unit: 'mm',
    required: false,
  },
  {
    id: 'custom_5',
    section: 'Medidas extras',
    kind: 'measure',
    title: 'Medida extra 5',
    why: 'Quinto slot livre — último do guia padrão.',
    how: 'Nomeie e meça 3 vezes. Se ainda faltar algo, anote no croqui/foto e use as notas da revisão.',
    toolTip: 'Mileseey D9 Pro ou trena de 5 m.',
    unit: 'mm',
    required: false,
  },
];

/**
 * Enriquece o passo com caminho da ilustração de exemplo (SVG em assets/guide).
 * @param {GuideStep} step
 * @returns {GuideStep}
 */
function withImage(step) {
  return { ...step, image: getStepImage(step.id) };
}

/**
 * Biblioteca completa (sem filtro de perfil).
 * @returns {GuideStep[]}
 */
export function getCatalogSteps() {
  return GUIDE_STEPS.map(withImage);
}

/**
 * Etapas ativas para o escopo da sessão (perfil + módulos).
 * @param {import('./profiles.js').SurveyScope|null|undefined} [scope]
 * @returns {GuideStep[]}
 */
export function getAllSteps(scope) {
  const all = getCatalogSteps();
  if (!scope) return all;
  return filterStepsByScope(all, scope);
}

/**
 * @param {import('./profiles.js').SurveyScope|null|undefined} [scope]
 * @returns {GuideStep[]}
 */
export function getMeasureSteps(scope) {
  return getAllSteps(scope).filter((s) => s.kind === 'measure');
}

/**
 * @param {string} id
 * @param {import('./profiles.js').SurveyScope|null|undefined} [scope]
 * @returns {GuideStep|undefined}
 */
export function getStepById(id, scope) {
  const step = getAllSteps(scope).find((s) => s.id === id);
  return step;
}

/**
 * Seções únicas na ordem de aparição.
 * @returns {string[]}
 */
export function getSections() {
  const seen = new Set();
  const out = [];
  for (const s of GUIDE_STEPS) {
    if (!seen.has(s.section)) {
      seen.add(s.section);
      out.push(s.section);
    }
  }
  return out;
}

/**
 * Confirma menções às ferramentas oficiais do projeto.
 * @returns {{ hasD9: boolean, hasTape5m: boolean }}
 */
export function toolMentionsPresent() {
  const blob = GUIDE_STEPS.map((s) => `${s.toolTip} ${s.how}`).join(' ');
  return {
    hasD9: /Mileseey D9 Pro/i.test(blob),
    hasTape5m: /trena de 5\s*m/i.test(blob),
  };
}
