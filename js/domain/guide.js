// @ts-check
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
 *   unit: 'mm'|''|null,
 *   required: boolean,
 *   image?: string|null,
 *   guidanceKey?: string,
 *   guidanceVariant?: string,
 *   guidanceAnchor?: string,
 *   defaultFace?: 'int'|'ext'|null,
 *   sinkComponentId?: string,
 *   sinkComponentKind?: string,
 *   sinkFieldKey?: string,
 *   sinkRole?: string,
 *   measurementReference?: string,
 *   countsInProgress?: boolean,
 *   emptyIsAttention?: boolean,
 *   collectionTier?: string|null,
 *   resolvedRequirement?: string|null,
 *   dispensed?: boolean,
 *   stale?: boolean,
 *   blocksNa?: boolean,
 *   progressGroup?: string|null,
 *   reason?: string,
 *   module?: string,
 *   station?: { axis: string, mm?: number|null }|null,
 * }} GuideStep
 */

import { PLAN_REFERENCE, DIAGONAL_REFERENCE } from './coordinateAxes.js';
import { WALL_FRONT_HELP } from './wallFrame.js';
import { buildStepsForType } from './elementCatalog.js';
import { getStepImage } from './guideImages.js';
import {
  filterStepsByScope,
  countActiveMeasures,
  createSurveyScope,
  MAX_INSTANCE,
  MAX_WALLS,
  registerCatalogStepModules,
} from './profiles.js';
import { isProPositionalCatalogId } from './proSequence.js';

/** Cantos de pé-direito 1..MAX_WALLS (filtro por qtd de paredes no escopo). */
function buildCeilingCornerSteps() {
  /** @type {GuideStep[]} */
  const out = [];
  for (let n = 1; n <= MAX_WALLS; n++) {
    out.push({
      id: `ceiling_corner_${n}`,
      section: 'B. Alturas',
      kind: 'measure',
      title: `Pé-direito — canto ${n}`,
      why:
        n <= 4
          ? `Canto ${n} do perímetro (malha mínima de extremos).`
          : `Canto ${n} — ativo quando o intake tem ${n}+ paredes (cômodo não retangular).`,
      how: `Do NPA ao teto no canto ${n} (ordem anti-horária no croqui). 3 leituras. Se este canto não existir (qtd de paredes menor): o guia oculta o passo.`,
      toolTip:
        'D9 Pro na vertical no canto (NPA → teto). Se o teto escuro “engolir” o laser, use trena de 5 m com ajuda. Marque o canto no croqui.',
      unit: 'mm',
      required: n <= 4,
    });
  }
  return out;
}

/** Meio de cada parede 1..MAX_WALLS para amostragem de pé-direito. */
function buildCeilingWallMidSteps() {
  /** @type {GuideStep[]} */
  const out = [];
  for (let n = 1; n <= MAX_WALLS; n++) {
    out.push({
      id: `ceiling_wall_mid_${n}`,
      section: 'B. Alturas',
      kind: 'measure',
      title: `Pé-direito — meio da Parede ${n} (amostra)`,
      why: `Amostra ao longo da Parede ${n} (escala com a quantidade de paredes).`,
      how: `No meio da Parede ${n} (anti-horário). Densifique 50–100 cm se notar desnível. Objetivo: achar máx/mín de pé-direito.`,
      toolTip:
        'D9 Pro vertical no meio da parede (NPA → teto). Marque o ponto no croqui; se notar desnível, densifique a cada 50–100 cm.',
      unit: 'mm',
      required: n <= 2,
    });
  }
  return out;
}

/** Paredes 1..6 — numeradas no sentido ANTI-HORÁRIO desde a entrada. */
function buildWallSteps() {
  /** @type {GuideStep[]} */
  const out = [];
  for (let n = 1; n <= MAX_WALLS; n++) {
    out.push({
      id: `wall_${n}_length`,
      section: 'A. Planta baixa',
      kind: 'measure',
      title: `Parede ${n} — comprimento (Cint / perímetro)`,
      why: `Segmento ${n} do perímetro. Numeração anti-horária desde a entrada. Cota padrão = Int (Cint): face a face de DENTRO.`,
      how: `Olhe a Parede ${n} de frente pelo interior. Meça do canto esquerdo ao direito, nas faces ACABADAS INTERNAS (Cint/Lint). Se precisar da cota de fora (fachada), marque Ext (Cext) no seletor Int/Ext. 3 leituras. Notas: o que a parede contém.`,
      toolTip:
        'D9 Pro de face interna a face interna do trecho (Cint). Mire o canto de chegada; se o laser não “ver” o canto, confira com trena de 5 m. 3 leituras no mesmo alinhamento.',
      unit: 'mm',
      required: n <= 3,
      defaultFace: 'int',
    });
  }
  return out;
}

/** Larguras em zonas 1..3 (paralelas). */
function buildWidthSteps() {
  /** @type {GuideStep[]} */
  const out = [];
  for (let n = 1; n <= MAX_INSTANCE; n++) {
    out.push({
      id: `width_${n}`,
      section: 'A. Planta baixa',
      kind: 'measure',
      title: `Largura do espaço — zona ${n} (Lint)`,
      why: 'Várias larguras (Lint) mostram se as paredes estão paralelas — cota interna livre.',
      how: `Zona ${n} no percurso anti-horário. Meça parede a parede, perpendicular, nas faces INTERNAS (Lint). Ext só se o projeto pedir largura externa.`,
      toolTip:
        'D9 Pro perpendicular à parede oposta (não na diagonal). Mantém a trena/laser no mesmo nível. 3 leituras; se as paredes “abrem”, anote na zona.',
      unit: 'mm',
      required: n === 1,
      defaultFace: 'int',
    });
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
    toolTip:
      'Ainda sem trena: só confira calçado e piso seco. Área de pia/tanque escorrega — seque antes de medir.',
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
    toolTip:
      'Ideal em dupla: um mede com D9 Pro/trena, outro digita no app. Nunca suba em geladeira, fogão ou cadeira.',
    unit: null,
    required: false,
  },
  {
    id: 'setup_photos',
    section: 'Preparação',
    kind: 'setup',
    title: 'Fotos gerais e croqui',
    why: 'Fotos e croqui amarram as medidas aos cantos e aos elementos numerados (Porta 1, Janela 2…). As fotos amplas do Escopo (1–5, anti-horário) são o gate de entrada; aqui você anexa croqui e detalhes.',
    how: 'Use “+ Anexar foto(s)” abaixo para o croqui no papel e os ângulos do cômodo (até 6). Planta à mão: numere Parede 1, 2, 3… e cada porta/janela/pilar na mesma ordem do percurso (no Profissional: a ordem do percurso que você criou). Marque a entrada. Anote o que falta no campo de anotações da etapa — o nome do cômodo já está no Escopo.',
    toolTip:
      'Anexe croqui e detalhes aqui. Nas de detalhe, deixe a trena de 5 m ou o D9 Pro no quadro (escala). Numeração = convenção do app (ou percurso Pro).',
    unit: null,
    required: false,
  },
  {
    id: 'setup_survey_convention',
    section: 'Preparação',
    kind: 'setup',
    title: 'Convenção de levantamento (ordem padrão)',
    why: 'O percurso numera as paredes e a vista de frente define o zero das coordenadas. Eixos e sentidos valem em todo o levantamento.',
    how: '1) INÍCIO DO PERCURSO: batente INTERNO da porta de entrada (ou canto marcado). 2) PLANTA: perímetro ANTI-HORÁRIO na ordem do percurso, com ângulo real em cada canto — Parede 1, Porta 1, Janela 1…. 3) ORIGEM LOCAL: olhando cada parede de frente pelo interior, X cresce da esquerda para a direita. 4) Y sobe do piso e Z sai da parede em direção à pessoa. O percurso não define o lado da medida. 5) Int vs Ext: padrão = Int (Lint/Cint/Aint = cotas de DENTRO, vão livre). Ext (Lext…) = fora/fachada — só se o projeto pedir; use o seletor Int/Ext em cada medida. 6) PISO: grade cantos + 1,0–1,5 m. 7) PRUMO: quinas e meio do pano. 8) 3 leituras por ponto.',
    toolTip:
      'Fita crepe na origem e setas anti-horárias no croqui. Marque a origem e ande o perímetro na ordem real. Seletor Int/Ext em cada medida. Ferramentas: D9 Pro + trena de 5 m.',
    unit: null,
    required: false,
  },
  {
    id: 'setup_datum',
    section: 'Preparação',
    kind: 'setup',
    title: 'Origem das medidas e início do percurso',
    why: 'A origem do percurso numera o ambiente. Cada parede tem sua própria origem de posicionamento na vista de frente.',
    how:
      'Marque a entrada para iniciar o percurso e numerar as paredes. ' +
      WALL_FRONT_HELP +
      ' ' +
      PLAN_REFERENCE,
    toolTip:
      'Marque o início do percurso na entrada e o zero local no canto inferior esquerdo da vista. Depois: D9 Pro do canto ao alvo; confira com trena de 5 m se o laser não “ver” o canto.',
    unit: null,
    required: false,
  },

  // —— A. Planta: paredes, larguras, pilares (qtd no intake) ——
  ...buildWallSteps(),
  ...buildWidthSteps(),
  ...buildStepsForType('pillar'),
  {
    id: 'diagonal_1',
    section: 'A. Planta baixa / Esquadro',
    kind: 'measure',
    title: 'Diagonal 1 do ambiente (Dint)',
    why: 'A comparação entre as diagonais ajuda a conferir a geometria. Confira também os lados e os ângulos dos cantos.',
    how:
      DIAGONAL_REFERENCE[1] +
      ' Na vista de cima do croqui, meça entre estes cantos internos na mesma altura. Faça 3 leituras. Em ambientes irregulares, identifique os cantos usados no croqui.',
    toolTip:
      'Prefira Mileseey D9 Pro (diagonais costumam passar de 5 m). Trena de 5 m só se a diagonal couber nela. Mire canto interno a canto oposto; 3 leituras.',
    unit: 'mm',
    required: true,
    defaultFace: 'int',
  },
  {
    id: 'diagonal_2',
    section: 'A. Planta baixa / Esquadro',
    kind: 'measure',
    title: 'Diagonal 2 do ambiente (Dint)',
    why: 'Compare com a diagonal 1, com os lados e com os ângulos dos cantos.',
    how:
      DIAGONAL_REFERENCE[2] +
      ' Mantenha a orientação do croqui e a altura da diagonal 1. Faça 3 leituras. Em ambientes irregulares, identifique os cantos usados no croqui.',
    toolTip:
      'Use a mesma ferramenta e a mesma altura do laser da diagonal 1 para comparar os valores.',
    unit: 'mm',
    required: true,
    defaultFace: 'int',
  },

  // —— B. Alturas (pé-direito: amostragem residencial) ——
  {
    id: 'ceiling_sampling_plan',
    section: 'B. Alturas',
    kind: 'setup',
    title: 'Plano de amostragem do pé-direito',
    why: 'Não é preciso medir a cada poucos cm; o objetivo é achar a maior e a menor altura e onde elas caem.',
    how: 'Cantos: tantos quantas paredes (mín. 4, até 6). Centro + meio de cada parede (escala com a qtd de paredes do intake). Ao longo da parede: 100–150 cm; parede curta: extremos + meio. Densifique 50–100 cm se notar desnível.',
    toolTip:
      'Marque os pontos no croqui com fita crepe. Ferramenta: Mileseey D9 Pro na vertical (NPA → teto); trena de 5 m se o teto escuro engolir o laser.',
    unit: null,
    required: false,
  },
  ...buildCeilingCornerSteps(),
  {
    id: 'ceiling_center',
    section: 'B. Alturas',
    kind: 'measure',
    title: 'Pé-direito — centro do ambiente',
    why: 'O centro costuma revelar flecha de laje ou forro que os cantos sozinhos não mostram.',
    how: 'Meça no centro geométrico aproximado da cozinha/área de serviço (ou centro da área de trabalho principal).',
    toolTip:
      'D9 Pro vertical no centro aproximado. Se o piso for irregular, apoie o laser em base estável e plana. 3 leituras no mesmo ponto.',
    unit: 'mm',
    required: true,
  },
  {
    id: 'ceiling_near_pillar',
    section: 'B. Alturas',
    kind: 'measure',
    title: 'Pé-direito — próximo ao pilar (se houver)',
    why: 'Junto ao pilar a laje/forro muda; útil para armários altos.',
    how: 'Perto do Pilar 1 (ou principal). Se não houver pilar: N/A.',
    toolTip:
      'D9 Pro vertical perto do pilar (NPA → teto). Se o laser “pular” no pilar, use trena de 5 m. Sem pilar? N/A e siga.',
    unit: 'mm',
    required: false,
  },
  ...buildCeilingWallMidSteps(),
  {
    id: 'ceiling_extremes_note',
    section: 'B. Alturas',
    kind: 'note',
    title: 'Registrar maior e menor pé-direito observados',
    why: 'Com o conjunto de pontos dá para calcular inclinação aproximada e dimensionar marcenaria piso–teto com o mínimo controlante.',
    how: 'Nas notas: anote qual ponto teve a menor altura (valor seguro para encaixe) e a maior. Se densificou algum trecho (50–100 cm), diga onde e por quê.',
    toolTip:
      'Olhe os valores “seguro (mín)” já calculados pelo app em cada ponto. Anote aqui o menor e o maior pé-direito e onde caem no croqui.',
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
    toolTip:
      'L no piso com D9 Pro ou trena (horizontal real). O cálculo numérico fica na Revisão: escolha dois pés-direitos já medidos + digite L.',
    unit: null,
    required: false,
  },
  // —— Rodapé multi-trecho (quantidade no intake) ——
  ...buildStepsForType('baseboard'),
  // —— Desnível de piso e desaprumo (módulos dedicados) ——
  ...buildStepsForType('floor_level'),
  ...buildStepsForType('wall_plumb'),

  // —— Rebaixamento / janelas / portas ——
  ...buildStepsForType('ceiling_drop'),
  ...buildStepsForType('window'),
  ...buildStepsForType('door'),

  // —— Bancadas, eletros, pia, MEP (com quantidade) ——
  ...buildStepsForType('counter'),
  ...buildStepsForType('fridge'),
  ...buildStepsForType('stove'),
  ...buildStepsForType('sink'),
  // —— 2026-08-06: torre quente, coifa, máquina de lavar (F4) ——
  ...buildStepsForType('appliance_column'),
  ...buildStepsForType('hood'),
  ...buildStepsForType('washer'),
  ...buildStepsForType('mep'),

  // —— Cortinas / persianas / rolo (vãos + laterais + folga) ——
  ...buildStepsForType('curtain'),

  // —— F3.b: nichos, marcenaria, estrutura e instalações extras ——
  ...buildStepsForType('niche'),
  ...buildStepsForType('cabinet_run'),
  ...buildStepsForType('beam'),
  ...buildStepsForType('cornice'),
  ...buildStepsForType('threshold'),
  ...buildStepsForType('ac_unit'),
  ...buildStepsForType('shaft'),
  // —— 2026-08-06: guarda-corpo, vão sob escada, box de vidro (F4) ——
  ...buildStepsForType('railing'),
  ...buildStepsForType('stair'),
  ...buildStepsForType('shower_box'),
  // —— 2026-09-07: interiores (mesa solta, tapete) ——
  ...buildStepsForType('table'),
  ...buildStepsForType('rug'),

  // —— Acabamentos (só visual / material — sem misturar desnível geométrico) ——
  {
    id: 'tile_note',
    section: 'F. Acabamentos',
    kind: 'note',
    title: 'Acabamentos (piso, azulejo, materiais)',
    why: 'Material e irregularidades visuais (desnível geométrico fica nos módulos Desnível de piso / Desaprumo).',
    how: 'Anote: tipo e tamanho aproximado de piso/azulejo, altura de revestimento, rachaduras, o que é fixo vs móvel. Não use esta etapa para calcular inclinação — use Desnível de piso/parede.',
    toolTip:
      'Etapa de texto: material e irregularidades visuais. Se quiser amostra de azulejo, régua ou trena de 5 m. Inclinação geométrica = módulos de desnível.',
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
    toolTip:
      'Releia com Mileseey D9 Pro os vãos longos e com trena de 5 m os detalhes. Compare diagonais e soma das paredes. Pontos em recoleta: meça de novo.',
    unit: null,
    required: false,
  },

  // —— Medidas extras (livres: o que o código não pré-definiu) ——
  {
    id: 'extras_intro',
    section: 'Medidas extras',
    kind: 'setup',
    title: 'Medidas extras (o que não está no checklist)',
    why: 'Nenhum catálogo cobre 100% dos ambientes. Use os slots abaixo para uma dimensão avulsa com nome livre. Nichos, soleiras e splits têm módulos próprios — prefira-os quando couber.',
    how: 'Em cada “Medida extra N”, digite um nome claro do que está medindo e as 3 leituras. Se não precisar de um slot, marque N/A ou pule. Ative/desative o módulo “Medidas extras” no início se quiser esconder tudo.',
    toolTip:
      'Slots livres (até 10): nomeie o vão e meça 3 vezes (D9 Pro ou trena). Prefira mm. Se não usar um slot, N/A ou pule.',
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
    toolTip:
      'Primeiro nomeie o que é (ex.: “nicho sob escada”). Depois 3 leituras do mesmo vão com D9 Pro ou trena → média / mín / seguro.',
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
    toolTip:
      'Nomeie o vão e meça 3 vezes (D9 Pro ou trena de 5 m). N/A se este slot não for necessário.',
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
    toolTip:
      'Nomeie o vão e meça 3 vezes (D9 Pro ou trena de 5 m). N/A se este slot não for necessário.',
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
    toolTip:
      'Nomeie o vão e meça 3 vezes (D9 Pro ou trena de 5 m). N/A se este slot não for necessário.',
    unit: 'mm',
    required: false,
  },
  {
    id: 'custom_5',
    section: 'Medidas extras',
    kind: 'measure',
    title: 'Medida extra 5',
    why: 'Quinto slot livre.',
    how: 'Nomeie e meça 3 vezes. N/A se não usar.',
    toolTip:
      'Nomeie o vão e meça 3 vezes (D9 Pro ou trena de 5 m). N/A se este slot não for necessário.',
    unit: 'mm',
    required: false,
  },
  {
    id: 'custom_6',
    section: 'Medidas extras',
    kind: 'measure',
    title: 'Medida extra 6',
    why: 'Sexto slot livre.',
    how: 'Nomeie e meça 3 vezes. N/A se não usar.',
    toolTip:
      'Nomeie o vão e meça 3 vezes (D9 Pro ou trena de 5 m). N/A se este slot não for necessário.',
    unit: 'mm',
    required: false,
  },
  {
    id: 'custom_7',
    section: 'Medidas extras',
    kind: 'measure',
    title: 'Medida extra 7',
    why: 'Sétimo slot livre.',
    how: 'Nomeie e meça 3 vezes. N/A se não usar.',
    toolTip:
      'Nomeie o vão e meça 3 vezes (D9 Pro ou trena de 5 m). N/A se este slot não for necessário.',
    unit: 'mm',
    required: false,
  },
  {
    id: 'custom_8',
    section: 'Medidas extras',
    kind: 'measure',
    title: 'Medida extra 8',
    why: 'Oitavo slot livre.',
    how: 'Nomeie e meça 3 vezes. N/A se não usar.',
    toolTip:
      'Nomeie o vão e meça 3 vezes (D9 Pro ou trena de 5 m). N/A se este slot não for necessário.',
    unit: 'mm',
    required: false,
  },
  {
    id: 'custom_9',
    section: 'Medidas extras',
    kind: 'measure',
    title: 'Medida extra 9',
    why: 'Nono slot livre.',
    how: 'Nomeie e meça 3 vezes. N/A se não usar.',
    toolTip:
      'Nomeie o vão e meça 3 vezes (D9 Pro ou trena de 5 m). N/A se este slot não for necessário.',
    unit: 'mm',
    required: false,
  },
  {
    id: 'custom_10',
    section: 'Medidas extras',
    kind: 'measure',
    title: 'Medida extra 10',
    why: 'Décimo slot livre — teto do módulo extras (F3.a).',
    how: 'Nomeie e meça 3 vezes. Se ainda faltar algo, anote no croqui/foto e use as notas da revisão — ou adicione um tipo de elemento no intake.',
    toolTip:
      'Último slot: nomeie e meça 3 vezes. Preferir tipos dedicados (nicho, corrida, split, mesa, tapete) quando couber.',
    unit: 'mm',
    required: false,
  },
];

// Mapeia cada step → módulo para o filtro de escopo
registerCatalogStepModules(GUIDE_STEPS);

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
function getCatalogSteps() {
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
 * Catálogo estático menos o que o Modo Profissional já cobre pela sequência
 * livre (paredes, aberturas, prumo, rebaixo, diagonais, pé-direito
 * posicional — ver isProPositionalCatalogId em proSequence.js). É o que
 * sobra do escopo (perfil + módulos) pra contar em modo pro: pilar, MEP,
 * bancada, eletros, acabamentos, extras — tudo que NÃO nasce de percorrer o
 * ambiente (PLANO-PERFIS-MODOS-ELEMENTOS.md F1).
 *
 * Fica aqui (não em proSequence.js) porque proSequence.js é módulo-folha —
 * só importa elementCatalog.js, nunca guide.js/profiles.js, pra evitar
 * ciclo de import (ver cabeçalho de proSequence.js). guide.js já é a camada
 * de topo que combina os dois, então é o lugar certo pra essa junção.
 * @returns {GuideStep[]}
 */
export function proExtraCatalog() {
  return GUIDE_STEPS.filter((s) => !isProPositionalCatalogId(s.id));
}

/**
 * Pontos numéricos que um escopo acrescenta FORA da sequência livre, em modo
 * Profissional. 0 = o perfil não contribui com nada nesse modo (achado que
 * originou este helper: o perfil default "essential" rende 0 em pro).
 * @param {import('./profiles.js').SurveyScope|null|undefined} scope
 * @returns {number}
 */
export function countProExtraPoints(scope) {
  return countActiveMeasures(proExtraCatalog(), scope);
}

/**
 * @param {string|null|undefined} profileId
 * @param {{ customProfiles?: Iterable<unknown>|null }} [opts]
 * @returns {boolean} true se o perfil render 0 pontos em modo pro — inclui
 *   perfis personalizados (ex.: um custom core+door+window cai no mesmo
 *   buraco do essential builtin).
 */
export function profileIsInertInPro(profileId, opts = {}) {
  return countProExtraPoints(createSurveyScope(profileId || 'essential', opts)) === 0;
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
