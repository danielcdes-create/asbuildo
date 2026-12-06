// @ts-check
import { sinkAssemblyMeasureRole } from './sinkAssembly.js';
import { WALL_TECHNICAL_TYPES } from './wallPosition.js';
/**
 * Ordem e notação de dimensões (nunca implícita).
 * Separador “×”; eixos X/Y/Z; grupos L × P × A ou C × L × A.
 * IDs multi-instância: wall_1_*, door_1_*, fridge_1_*, etc.
 */

import { formatLinear, formatNumber, fromMm } from './units.js';
import { OBJECT_DIM_ORDERS } from './settings.js';
import { resolveCanonicalMeasureId } from './measureIds.js';
import { faceSymbol, normalizeFace } from './intExt.js';
import { buildMeasureRoles, buildCountableKinds } from './elementCatalog.js';
import { isActiveMeasure } from './measureAvailability.js';

/**
 * Max de instâncias de um countKey (do catálogo). Fallback 1 se desconhecido.
 * @param {string} countKey
 * @param {number} [fallback=1]
 */
function maxOf(countKey, fallback = 1) {
  const m = buildCountableKinds()[countKey]?.max;
  return typeof m === 'number' && m >= 1 ? m : fallback;
}

/**
 * @typedef {{
 *   id: string,
 *   label: string,
 *   kind: string,
 *   module: string,
 *   width: string|null,
 *   depth: string|null,
 *   height: string|null,
 *   length: string|null,
 *   frontNote: string,
 *   dimLabels?: Record<string, string>,
 * }} ElementGroupSpec
 */

/**
 * Monta grupos L×P×A multi-instância a partir dos tetos do catálogo (F3.a).
 * @returns {Record<string, ElementGroupSpec>}
 */
function buildElementGroups() {
  /** @type {Record<string, ElementGroupSpec>} */
  const g = {};
  const maxFridge = maxOf('fridge', 2);
  for (let n = 1; n <= maxFridge; n++) {
    const fId = n === 1 ? 'fridge' : `fridge_${n}`;
    g[fId] = {
      id: fId,
      label: `Geladeira ${n}`,
      kind: 'object',
      module: 'fridge',
      width: `fridge_${n}_width`,
      depth: `fridge_${n}_depth`,
      height: `fridge_${n}_height`,
      length: null,
      frontNote: 'Frente = face das portas',
    };
    if (n > 1) g[`fridge_${n}`] = g[fId];
    const sId = n === 1 ? 'stove' : `stove_${n}`;
    g[sId] = {
      id: sId,
      label: `Fogão ${n}`,
      kind: 'object',
      module: 'stove',
      width: `stove_${n}_width`,
      depth: null,
      height: null,
      length: null,
      frontNote: 'Frente = face do painel/manípulos',
    };
    if (n > 1) g[`stove_${n}`] = g[sId];
    const kId = n === 1 ? 'sink' : `sink_${n}`;
    g[kId] = {
      id: kId,
      label: `Pia/tanque ${n}`,
      kind: 'object',
      module: 'sink_tank',
      width: `sink_${n}_outer`,
      depth: null,
      height: `sink_${n}_height`,
      length: null,
      frontNote: 'Largura externa da cuba',
    };
    if (n > 1) g[`sink_${n}`] = g[kId];
  }
  for (let n = 1; n <= maxOf('counter', 4); n++) {
    const cId = n === 1 ? 'counter' : `counter_${n}`;
    g[cId] = {
      id: cId,
      label: `Bancada ${n}`,
      kind: 'object',
      module: 'counter',
      width: null,
      depth: `counter_${n}_depth`,
      height: `counter_${n}_height`,
      length: `counter_${n}_length`,
      frontNote: 'Frente = borda frontal do tampo',
    };
    if (n > 1) g[`counter_${n}`] = g[cId];
  }
  for (let n = 1; n <= maxOf('door', 6); n++) {
    const dId = n === 1 ? 'door' : `door_${n}`;
    g[dId] = {
      id: dId,
      label: `Porta ${n}`,
      kind: 'opening',
      module: 'door',
      width: `door_${n}_width`,
      depth: null,
      height: `door_${n}_height`,
      length: null,
      frontNote: `Vão (Porta ${n})`,
    };
    if (n > 1) g[`door_${n}`] = g[dId];
  }
  for (let n = 1; n <= maxOf('window', 6); n++) {
    const wId = n === 1 ? 'window' : `window_${n}`;
    g[wId] = {
      id: wId,
      label: `Janela ${n}`,
      kind: 'opening',
      module: 'window',
      width: `window_${n}_width`,
      depth: null,
      height: `window_${n}_opening_height`,
      length: null,
      frontNote: `Vão (Janela ${n})`,
    };
    if (n > 1) g[`window_${n}`] = g[wId];
  }
  for (let n = 1; n <= maxOf('pillar', 4); n++) {
    const pId = n === 1 ? 'pillar' : `pillar_${n}`;
    g[pId] = {
      id: pId,
      label: `Pilar ${n}`,
      kind: 'object',
      module: 'pillar',
      width: `pillar_${n}_width`,
      depth: `pillar_${n}_depth`,
      height: null,
      length: null,
      frontNote: `Seções em planta (Pilar ${n})`,
    };
    if (n > 1) g[`pillar_${n}`] = g[pId];
  }
  for (let n = 1; n <= maxOf('curtain', 6); n++) {
    const crId = n === 1 ? 'curtain' : `curtain_${n}`;
    g[crId] = {
      id: crId,
      label: `Cortina/persiana ${n}`,
      kind: 'opening',
      module: 'curtains',
      width: `curtain_${n}_opening_width`,
      depth: `curtain_${n}_depth_clearance`,
      height: `curtain_${n}_opening_height`,
      length: null,
      frontNote: `Vão + folga (cortina/persiana ${n})`,
    };
    if (n > 1) g[`curtain_${n}`] = g[crId];
  }
  for (let n = 1; n <= maxOf('hood', 2); n++) {
    const id = n === 1 ? 'hood' : `hood_${n}`;
    g[id] = {
      id,
      label: `Coifa ${n}`,
      kind: 'object',
      module: 'hood',
      width: `hood_${n}_width`,
      depth: `hood_${n}_depth`,
      height: `hood_${n}_base_h`,
      length: null,
      frontNote: 'Frente = face frontal da coifa',
    };
    if (n > 1) g[`hood_${n}`] = g[id];
  }
  for (let n = 1; n <= maxOf('railing', 4); n++) {
    const id = n === 1 ? 'railing' : `railing_${n}`;
    g[id] = {
      id,
      label: `Guarda-corpo ${n}`,
      kind: 'object',
      module: 'railing',
      width: null,
      depth: `railing_${n}_thickness`,
      height: `railing_${n}_height`,
      length: `railing_${n}_length`,
      frontNote: 'Trecho em planta (comprimento × espessura)',
    };
    if (n > 1) g[`railing_${n}`] = g[id];
  }
  for (let n = 1; n <= maxOf('table', 4); n++) {
    const id = n === 1 ? 'table' : `table_${n}`;
    g[id] = {
      id,
      label: `Mesa ${n}`,
      kind: 'object',
      module: 'table',
      width: `table_${n}_width`,
      depth: `table_${n}_clearance`,
      height: `table_${n}_height`,
      length: `table_${n}_length`,
      frontNote: 'Tampo em planta (comprimento × largura); altura ao NPA',
    };
    if (n > 1) g[`table_${n}`] = g[id];
  }
  for (let n = 1; n <= maxOf('rug', 4); n++) {
    const id = n === 1 ? 'rug' : `rug_${n}`;
    g[id] = {
      id,
      label: `Tapete ${n}`,
      kind: 'object',
      module: 'rug',
      width: `rug_${n}_width`,
      depth: `rug_${n}_thickness`,
      height: null,
      length: `rug_${n}_length`,
      frontNote: 'Retângulo no piso (comprimento × largura)',
    };
    if (n > 1) g[`rug_${n}`] = g[id];
  }
  for (let n = 1; n <= maxOf('baseboard', 4); n++) {
    const id = `baseboard_${n}`;
    g[id] = {
      id,
      label: `Rodapé ${n}`,
      kind: 'finish',
      module: 'baseboard',
      width: null,
      depth: `baseboard_${n}_thickness`,
      height: `baseboard_${n}_height`,
      length: null,
      frontNote:
        'Altura (NPA → topo) define sapata/recorte; espessura = projeção da parede. Anote quais paredes este trecho cobre.',
      dimLabels: {
        height: `Altura rodapé ${n}`,
        depth: `Espessura / projeção ${n}`,
      },
    };
  }
  // F3.b — nichos L×P×A
  for (let n = 1; n <= maxOf('niche', 6); n++) {
    const id = n === 1 ? 'niche' : `niche_${n}`;
    g[id] = {
      id,
      label: `Nicho ${n}`,
      kind: 'object',
      module: 'niche',
      width: `niche_${n}_width`,
      depth: `niche_${n}_depth`,
      height: `niche_${n}_height`,
      length: null,
      frontNote: 'L × P × A internos do vão embutido',
    };
    if (n > 1) g[`niche_${n}`] = g[id];
  }
  // Corrida de armário — larguras de vão + profundidade
  for (let n = 1; n <= maxOf('cabinet_run', 4); n++) {
    const id = n === 1 ? 'cabinet_run' : `cabinet_run_${n}`;
    g[id] = {
      id,
      label: `Corrida de armário ${n}`,
      kind: 'object',
      module: 'cabinet_run',
      width: `cabinet_run_${n}_width_top`,
      depth: `cabinet_run_${n}_depth_clear`,
      height: `cabinet_run_${n}_height_left`,
      length: null,
      frontNote: 'Vão de marcenaria (largura topo + profundidade livre + altura esq.)',
      dimLabels: {
        width: `Largura topo corrida ${n}`,
        depth: `Profundidade livre ${n}`,
        height: `Altura esq. ${n}`,
      },
    };
    if (n > 1) g[`cabinet_run_${n}`] = g[id];
  }
  for (let n = 1; n <= maxOf('ac_unit', 3); n++) {
    const id = n === 1 ? 'ac_unit' : `ac_unit_${n}`;
    g[id] = {
      id,
      label: `Split/AC ${n}`,
      kind: 'object',
      module: 'ac_unit',
      width: `ac_unit_${n}_width`,
      depth: `ac_unit_${n}_depth`,
      height: null,
      length: null,
      frontNote: 'Evaporadora (largura × projeção)',
    };
    if (n > 1) g[`ac_unit_${n}`] = g[id];
  }
  for (let n = 1; n <= maxOf('shaft', 4); n++) {
    const id = n === 1 ? 'shaft' : `shaft_${n}`;
    g[id] = {
      id,
      label: `Prumada ${n}`,
      kind: 'object',
      module: 'shaft',
      width: `shaft_${n}_width`,
      depth: `shaft_${n}_depth`,
      height: null,
      length: null,
      frontNote: 'Prumada/tubulação aparente',
    };
    if (n > 1) g[`shaft_${n}`] = g[id];
  }
  // alias legado: "baseboard" = trecho 1 (não duplicar no listFilled — ver filtro)
  g.baseboard = g.baseboard_1;
  return g;
}

/**
 * Grupos de elementos com dimensões nomeadas (instâncias 1..N).
 * keys apontam para measure ids do guia.
 */
export const ELEMENT_GROUPS = buildElementGroups();

/**
 * Papéis dimensionais que NÃO pertencem a nenhum dos 13 tipos de elemento do
 * catálogo (js/domain/elementCatalog.js): paredes/zonas de largura, diagonais,
 * medidas extras, pé-direito (cantos/centro/perto do pilar/meio de parede) e
 * os dois aliases legados de rodapé (baseboard_height/thickness — apontam
 * para o trecho 1, mas nenhum id gerado pelo catálogo é "baseboard_height"
 * sem número de instância, então não colidem com buildMeasureRoles()).
 * @type {Record<string, { role: string, label: string, axis: 'X'|'Y'|'Z'|null, fromNPA: boolean, group?: string }>}
 */
const ROLES_AVULSOS = {
  // paredes / larguras
  wall_1_length: { role: 'length', label: 'Comprimento Parede 1', axis: 'X', fromNPA: false },
  wall_2_length: { role: 'length', label: 'Comprimento Parede 2', axis: 'X', fromNPA: false },
  wall_3_length: { role: 'length', label: 'Comprimento Parede 3', axis: 'X', fromNPA: false },
  wall_4_length: { role: 'length', label: 'Comprimento Parede 4', axis: 'X', fromNPA: false },
  wall_5_length: { role: 'length', label: 'Comprimento Parede 5', axis: 'X', fromNPA: false },
  wall_6_length: { role: 'length', label: 'Comprimento Parede 6', axis: 'X', fromNPA: false },
  width_1: { role: 'width', label: 'Largura zona 1', axis: 'X', fromNPA: false },
  width_2: { role: 'width', label: 'Largura zona 2', axis: 'X', fromNPA: false },
  width_3: { role: 'width', label: 'Largura zona 3', axis: 'X', fromNPA: false },
  diagonal_1: { role: 'diagonal', label: 'Diagonal 1', axis: null, fromNPA: false },
  diagonal_2: { role: 'diagonal', label: 'Diagonal 2', axis: null, fromNPA: false },
  // extras (custom_1…10 — F3.a)
  custom_1: { role: 'custom', label: 'Medida extra', axis: null, fromNPA: false },
  custom_2: { role: 'custom', label: 'Medida extra', axis: null, fromNPA: false },
  custom_3: { role: 'custom', label: 'Medida extra', axis: null, fromNPA: false },
  custom_4: { role: 'custom', label: 'Medida extra', axis: null, fromNPA: false },
  custom_5: { role: 'custom', label: 'Medida extra', axis: null, fromNPA: false },
  custom_6: { role: 'custom', label: 'Medida extra', axis: null, fromNPA: false },
  custom_7: { role: 'custom', label: 'Medida extra', axis: null, fromNPA: false },
  custom_8: { role: 'custom', label: 'Medida extra', axis: null, fromNPA: false },
  custom_9: { role: 'custom', label: 'Medida extra', axis: null, fromNPA: false },
  custom_10: { role: 'custom', label: 'Medida extra', axis: null, fromNPA: false },
  // aliases legados (roles) — resolveCanonical migra storage
  baseboard_height: {
    role: 'height',
    label: 'Altura Rodapé 1',
    axis: 'Y',
    fromNPA: true,
    group: 'baseboard_1',
  },
  baseboard_thickness: {
    role: 'depth',
    label: 'Espessura Rodapé 1',
    axis: 'Z',
    fromNPA: false,
    group: 'baseboard_1',
  },
  ceiling_corner_1: { role: 'ceiling', label: 'Pé-direito canto 1', axis: 'Y', fromNPA: true },
  ceiling_corner_2: { role: 'ceiling', label: 'Pé-direito canto 2', axis: 'Y', fromNPA: true },
  ceiling_corner_3: { role: 'ceiling', label: 'Pé-direito canto 3', axis: 'Y', fromNPA: true },
  ceiling_corner_4: { role: 'ceiling', label: 'Pé-direito canto 4', axis: 'Y', fromNPA: true },
  ceiling_corner_5: { role: 'ceiling', label: 'Pé-direito canto 5', axis: 'Y', fromNPA: true },
  ceiling_corner_6: { role: 'ceiling', label: 'Pé-direito canto 6', axis: 'Y', fromNPA: true },
  ceiling_center: { role: 'ceiling', label: 'Pé-direito', axis: 'Y', fromNPA: true },
  ceiling_near_pillar: { role: 'ceiling', label: 'Pé-direito', axis: 'Y', fromNPA: true },
  ceiling_wall_mid_1: { role: 'ceiling', label: 'Pé-direito meio P1', axis: 'Y', fromNPA: true },
  ceiling_wall_mid_2: { role: 'ceiling', label: 'Pé-direito meio P2', axis: 'Y', fromNPA: true },
  ceiling_wall_mid_3: { role: 'ceiling', label: 'Pé-direito meio P3', axis: 'Y', fromNPA: true },
  ceiling_wall_mid_4: { role: 'ceiling', label: 'Pé-direito meio P4', axis: 'Y', fromNPA: true },
  ceiling_wall_mid_5: { role: 'ceiling', label: 'Pé-direito meio P5', axis: 'Y', fromNPA: true },
  ceiling_wall_mid_6: { role: 'ceiling', label: 'Pé-direito meio P6', axis: 'Y', fromNPA: true },
};

/**
 * Papel dimensional de cada measure id (rótulos explícitos).
 *
 * Combina ROLES_AVULSOS (acima) com os papéis dos 13 tipos de elemento do
 * catálogo dirigido por dados (pilar, porta, janela, rebaixo, bancada,
 * geladeira, fogão, pia, tomada/interruptor, rodapé, desnível de piso,
 * desaprumo de parede, cortina/persiana), derivados de
 * js/domain/elementCatalog.js's buildMeasureRoles() — fonte única de
 * verdade para esses ids, nenhum dos quais colide com ROLES_AVULSOS.
 * @type {Record<string, { role: string, label: string, axis: 'X'|'Y'|'Z'|null, fromNPA: boolean, group?: string }>}
 */
export const MEASURE_ROLES = {
  ...ROLES_AVULSOS,
  ...buildMeasureRoles(),
};

/**
 * Rótulos de dimKey usados só pelo Modo Profissional (ids `pro_<typeId>_N_
 * <dimKey>`, N = ordem própria do tipo, nunca casa com nenhum id do
 * catálogo estático). role/axis/fromNPA são reaproveitados do MEASURE_ROLES
 * já derivado do catálogo (instância 1 como referência — esses 3 campos não
 * variam por instância, só o texto do label).
 * @type {Record<string, string>}
 */
const PRO_DIM_LABEL_WORDS = {
  width: 'largura',
  height: 'altura',
  depth: 'profundidade',
  sill_height: 'peitoril',
  opening_height: 'altura do vão',
  opening_width: 'largura do vão',
  floor_height: 'altura da base',
  drop_height: 'queda',
  track_height: 'altura do trilho',
  side_left: 'folga esquerda',
  side_right: 'folga direita',
  depth_clearance: 'folga de profundidade',
};

/** @type {Record<string, string>} */
const PRO_OPENING_TYPE_LABELS = {
  door: 'Porta',
  window: 'Janela',
  niche: 'Nicho',
  curtain: 'Cortina/persiana',
};

const PRO_WALL_LENGTH_RE = /^pro_wall_(\d+)_length$/;
const PRO_WALL_HEIGHT_RE = /^pro_wall_(\d+)_height$/;
const PRO_WALL_DROP_RE = /^pro_wall_(\d+)_ceiling_drop_(start|end|depth|projection)$/;
const PRO_WALL_SOFFIT_CORNER_RE = /^pro_wall_(\d+)_ceiling_drop_underside_corner_([1-4])$/;
const PRO_WALL_PLUMB_RE = /^pro_wall_(\d+)_plumb_(delta_x|height)$/;
const PRO_OPENING_OFFSET_RE = /^pro_([a-z]+)_(\d+)_offset$/;
const PRO_OPENING_END_OFFSET_RE = /^pro_([a-z]+)_(\d+)_end_offset$/;
const PRO_OPENING_DIM_RE = /^pro_([a-z]+)_(\d+)_(.+)$/;

/**
 * Fallback de rótulo pros ids do Modo Profissional — antes deste fallback,
 * qualquer `pro_*` caía no genérico "Dimensão" (funcionalmente correto, só
 * feio). Só cobre rótulo/eixo/NPA; não afeta resolução de id nem storage.
 * @param {string} id
 * @returns {{ role: string, label: string, axis: string|null, fromNPA: boolean, group?: string }|null}
 */
function proMeasureRoleFallback(id) {
  const vertical = id.match(/^pro_([a-z_]+)_(\d+)_(body_height|slab_thickness|top_gap)$/);
  if (vertical)
    return {
      role: 'height',
      label:
        (PRO_OPENING_TYPE_LABELS[vertical[1]] || 'Elemento') +
        ' ' +
        vertical[2] +
        ' — ' +
        {
          body_height: 'altura do corpo',
          slab_thickness: 'espessura do tampo',
          top_gap: 'topo ao teto / gesso',
        }[vertical[3]],
      axis: 'Y',
      fromNPA: false,
    };

  const physical = id.match(/^pro_([a-z_]+)_(\d+)_(width|height|depth|body_depth)$/);
  if (physical && (WALL_TECHNICAL_TYPES[physical[1]] || physical[3] === 'body_depth')) {
    const key = physical[3],
      label =
        WALL_TECHNICAL_TYPES[physical[1]]?.label ||
        PRO_OPENING_TYPE_LABELS[physical[1]] ||
        'Elemento';
    return {
      role: key,
      label:
        label +
        ' ' +
        physical[2] +
        ' — ' +
        {
          width: 'largura da peça',
          height: 'altura da peça',
          depth: 'profundidade da peça',
          body_depth: 'profundidade da peça',
        }[key],
      axis: key === 'width' ? 'X' : key === 'height' ? 'Y' : 'Z',
      fromNPA: false,
    };
  }
  const position = id.match(/^pro_[a-z_]+_\d+(?:_[a-z_]+)?_position_([xyz])$/);
  if (position)
    return {
      role: 'position',
      label: 'Posição ' + position[1].toUpperCase() + ' por referência',
      axis: position[1].toUpperCase(),
      fromNPA: false,
    };
  let m = id.match(PRO_WALL_LENGTH_RE);
  if (m) return { role: 'length', label: `Comprimento Parede ${m[1]}`, axis: 'X', fromNPA: false };

  m = id.match(PRO_WALL_HEIGHT_RE);
  if (m) return { role: 'height', label: `Pé-direito Parede ${m[1]}`, axis: 'Y', fromNPA: true };

  m = id.match(PRO_WALL_SOFFIT_CORNER_RE);
  if (m)
    return {
      role: 'ceiling',
      label: `Rebaixo Parede ${m[1]} — canto ${m[2]} da face inferior`,
      axis: 'Y',
      fromNPA: true,
    };

  m = id.match(PRO_WALL_DROP_RE);
  if (m) {
    const part = {
      start: 'início desde o canto',
      end: 'fim desde o mesmo canto',
      depth: 'queda (teto → gesso)',
      projection: 'profundidade (parede → borda)',
    }[m[2]];
    const isDepth = m[2] === 'depth';
    return {
      role: isDepth ? 'height' : m[2] === 'projection' ? 'depth' : 'length',
      label: `Rebaixo Parede ${m[1]} — ${part}`,
      axis: isDepth ? 'Y' : m[2] === 'projection' ? 'Z' : 'X',
      fromNPA: false,
    };
  }

  m = id.match(/^pro_wall_(\d+)_baseboard_(height|thickness)$/);
  if (m) {
    const isH = m[2] === 'height';
    return {
      role: isH ? 'height' : 'depth',
      label: isH ? `Rodapé Parede ${m[1]} — altura` : `Rodapé Parede ${m[1]} — projeção`,
      axis: isH ? 'Y' : 'Z',
      fromNPA: isH,
    };
  }

  m = id.match(PRO_WALL_PLUMB_RE);
  if (m) {
    const isDelta = m[2] === 'delta_x';
    return {
      role: isDelta ? 'length' : 'height',
      label: isDelta ? `Desaprumo Parede ${m[1]} (Δx)` : `Desaprumo Parede ${m[1]} — altura ref.`,
      axis: isDelta ? 'X' : 'Y',
      fromNPA: !isDelta,
    };
  }

  if (id === 'pro_ceiling_height_default') {
    return { role: 'height', label: 'Pé-direito padrão do ambiente', axis: 'Y', fromNPA: true };
  }

  m = id.match(PRO_OPENING_END_OFFSET_RE);
  if (m && PRO_OPENING_TYPE_LABELS[m[1]]) {
    return {
      role: 'length',
      label: `${PRO_OPENING_TYPE_LABELS[m[1]]} ${m[2]} — trecho até o outro canto`,
      axis: 'X',
      fromNPA: false,
    };
  }

  m = id.match(PRO_OPENING_OFFSET_RE);
  if (m && PRO_OPENING_TYPE_LABELS[m[1]]) {
    return {
      role: 'length',
      label: `${PRO_OPENING_TYPE_LABELS[m[1]]} ${m[2]} — posição`,
      axis: 'X',
      fromNPA: false,
    };
  }

  m = id.match(PRO_OPENING_DIM_RE);
  if (m && PRO_OPENING_TYPE_LABELS[m[1]]) {
    const [, typeId, n, dimKey] = m;
    const base = MEASURE_ROLES[`${typeId}_1_${dimKey}`];
    if (base) {
      const word = PRO_DIM_LABEL_WORDS[dimKey] || dimKey.replace(/_/g, ' ');
      return {
        role: base.role,
        axis: base.axis,
        fromNPA: base.fromNPA,
        label: `${PRO_OPENING_TYPE_LABELS[typeId]} ${n} — ${word}`,
      };
    }
  }

  return null;
}

/**
 * Rótulos de eixo (X / Y / Z e NPA) para medidas de projetos focados (`target_<id>::<campo>`).
 * @param {string} measureId
 * @returns {{ role: string, label: string, axis: string|null, fromNPA: boolean }|null}
 */
function focusedProjectMeasureRole(measureId) {
  const m = String(measureId || '').match(/^target_[a-zA-Z0-9_-]+(?:::|_)(.+)$/);
  if (!m) return null;
  const field = m[1];
  if (/^width_[123]$/.test(field)) {
    return { role: 'width', label: 'Largura disponível', axis: 'X', fromNPA: false };
  }
  if (/^height_[123]$/.test(field)) {
    return { role: 'height', label: 'Altura disponível', axis: 'Y', fromNPA: true };
  }
  if (
    /^depth_[123]$/.test(field) ||
    /^back_depth_(?:lower|upper)_(?:left|center|right)$/.test(field)
  ) {
    return { role: 'depth', label: 'Profundidade livre', axis: 'Z', fromNPA: false };
  }
  if (/^stone_underside_[123]$/.test(field)) {
    return { role: 'height', label: 'Altura sob a pedra', axis: 'Y', fromNPA: true };
  }
  if (/^lining_height_[123]$/.test(field)) {
    return { role: 'height', label: 'Altura do piso ao forro', axis: 'Y', fromNPA: true };
  }
  if (field === 'rail_height') {
    return { role: 'height', label: 'Altura do trilho/suporte', axis: 'Y', fromNPA: true };
  }
  if (/^recess_length_[123]$/.test(field)) {
    return { role: 'width', label: 'Comprimento do cortineiro', axis: 'X', fromNPA: false };
  }
  if (/^recess_width_[123]$/.test(field)) {
    return { role: 'depth', label: 'Abertura livre do cortineiro', axis: 'Z', fromNPA: false };
  }
  if (/^recess_depth_[123]$/.test(field)) {
    return { role: 'height', label: 'Altura interna do cortineiro', axis: 'Y', fromNPA: false };
  }
  if (/^retraction_(left|right)$/.test(field)) {
    return {
      role: 'width',
      label: field.endsWith('left')
        ? 'Transpasse/recolhimento esquerdo'
        : 'Transpasse/recolhimento direito',
      axis: 'X',
      fromNPA: false,
    };
  }
  if (/^diagonal_[ab]$/.test(field)) {
    return { role: 'diagonal', label: 'Diagonal de conferência', axis: null, fromNPA: false };
  }
  if (/^flatness_[1-9]$/.test(field) || field === 'surface_regularity') {
    return { role: 'depth', label: 'Desvio de planicidade', axis: 'Z', fromNPA: false };
  }
  if (field === 'support_level') {
    return { role: 'height', label: 'Desnível de apoio/piso', axis: 'Y', fromNPA: false };
  }
  const sinkSub = field.match(/^(bowl|trap|pipe|support)_(x|y|width|depth)$/);
  if (sinkSub) {
    const names = { bowl: 'Cuba', trap: 'Sifão', pipe: 'Tubulação', support: 'Apoio/mão-francesa' };
    const subName = names[sinkSub[1]] || sinkSub[1];
    const dim = sinkSub[2];
    if (dim === 'x')
      return { role: 'position', label: `${subName} — posição X`, axis: 'X', fromNPA: false };
    if (dim === 'y')
      return { role: 'height', label: `${subName} — altura Y`, axis: 'Y', fromNPA: true };
    if (dim === 'width')
      return { role: 'width', label: `${subName} — largura`, axis: 'X', fromNPA: false };
    return { role: 'depth', label: `${subName} — profundidade`, axis: 'Z', fromNPA: false };
  }
  const pipePt = field.match(/^pipe_pt_([1-3])_(x|y|z|width|depth)$/);
  if (pipePt) {
    const idx = pipePt[1];
    const dim = pipePt[2];
    if (dim === 'x')
      return {
        role: 'position',
        label: `Ponto de tubulação ${idx} — X`,
        axis: 'X',
        fromNPA: false,
      };
    if (dim === 'y')
      return { role: 'height', label: `Ponto de tubulação ${idx} — Y`, axis: 'Y', fromNPA: true };
    if (dim === 'z')
      return { role: 'depth', label: `Ponto de tubulação ${idx} — Z`, axis: 'Z', fromNPA: false };
    if (dim === 'width')
      return {
        role: 'width',
        label: `Ponto de tubulação ${idx} — largura`,
        axis: 'X',
        fromNPA: false,
      };
    return {
      role: 'depth',
      label: `Ponto de tubulação ${idx} — avanço`,
      axis: 'Z',
      fromNPA: false,
    };
  }
  let em = field.match(/^electrical_(?:(\d+)_)?(position|height|plate|plate_height|function)$/);
  if (em) {
    const idx = ` ${em[1] || '1'}`;
    const kind = em[2];
    if (kind === 'position') {
      return {
        role: 'position',
        label: `Ponto elétrico${idx} — posição horizontal`,
        axis: 'X',
        fromNPA: false,
      };
    }
    if (kind === 'height') {
      return {
        role: 'height',
        label: `Ponto elétrico${idx} — altura do piso ao centro`,
        axis: 'Y',
        fromNPA: true,
      };
    }
    if (kind === 'plate') {
      return {
        role: 'width',
        label: `Ponto elétrico${idx} — largura do espelho`,
        axis: 'X',
        fromNPA: false,
      };
    }
    if (kind === 'plate_height') {
      return {
        role: 'height',
        label: `Ponto elétrico${idx} — altura do espelho`,
        axis: 'Y',
        fromNPA: false,
      };
    }
    return {
      role: 'other',
      label: `Ponto elétrico${idx} — função`,
      axis: null,
      fromNPA: false,
    };
  }
  em = field.match(/^(opening|obstacle)_(\d+)_(x|y|sill|bottom|width|height|depth|projection)$/);
  if (em) {
    const prefix = em[1] === 'opening' ? `Porta/janela ${em[2]}` : `Obstáculo ${em[2]}`;
    const dim = em[3];
    if (dim === 'x') {
      return {
        role: 'position',
        label: `${prefix} — distância à esquerda`,
        axis: 'X',
        fromNPA: false,
      };
    }
    if (dim === 'y' || dim === 'sill' || dim === 'bottom') {
      return {
        role: 'height',
        label: `${prefix} — altura do piso à base`,
        axis: 'Y',
        fromNPA: true,
      };
    }
    if (dim === 'width') {
      return { role: 'width', label: `${prefix} — largura`, axis: 'X', fromNPA: false };
    }
    if (dim === 'height') {
      return { role: 'height', label: `${prefix} — altura da peça`, axis: 'Y', fromNPA: false };
    }
    return {
      role: 'depth',
      label: `${prefix} — projeção / avanço`,
      axis: 'Z',
      fromNPA: false,
    };
  }
  if (field === 'baseboard_height') {
    return { role: 'height', label: 'Altura do rodapé', axis: 'Y', fromNPA: true };
  }
  if (field === 'baseboard_depth') {
    return { role: 'depth', label: 'Projeção do rodapé', axis: 'Z', fromNPA: false };
  }
  if (field === 'plumb') {
    return { role: 'length', label: 'Desvio de prumo', axis: 'Z', fromNPA: false };
  }
  if (field === 'clearance_front' || field === 'clearance') {
    return { role: 'depth', label: 'Espaço à frente', axis: 'Z', fromNPA: false };
  }
  return null;
}

/**
 * @param {string} measureId
 * @returns {{ role: string, label: string, axis: string|null, fromNPA: boolean, group?: string }}
 */
export function getMeasureRole(measureId) {
  const sinkRole = sinkAssemblyMeasureRole(measureId);
  if (sinkRole) return sinkRole;
  const focusedRole = focusedProjectMeasureRole(measureId);
  if (focusedRole) return focusedRole;
  const panelAxis = measureId.match(/^pro_ceiling_panel_.*_(x|z)$/);
  if (panelAxis)
    return {
      role: 'position',
      label: 'Posição do pano de forro',
      axis: panelAxis[1].toUpperCase(),
      fromNPA: false,
    };
  const id = resolveCanonicalMeasureId(measureId);
  const proFallback = proMeasureRoleFallback(id);
  if (proFallback) return proFallback;
  return (
    MEASURE_ROLES[id] ||
    MEASURE_ROLES[measureId] || {
      role: 'linear',
      label: 'Dimensão',
      axis: null,
      fromNPA: false,
    }
  );
}

/**
 * Rótulo explícito para UI: "Largura (eixo X) [Lint]: 800 mm"
 *
 * `MEASURE_ROLES.label`/a palavra "eixo" são PT-BR fixos (dimensions.js fica
 * livre do catálogo i18n de propósito — função pura de formatação). Para
 * localizar em en-US, quem chama passa `opts.labelOverride`/`opts.axisWord`
 * já traduzidos (ex. via `tMeasureLabel()`/`t('measure.axisWord', locale)`
 * de js/domain/i18n.js) — achado médio #9 da auditoria 2026-07-25.
 * @param {string} measureId
 * @param {number|null|undefined} mm
 * @param {import('./settings.js').ProjectSettings & { applyPrecision?: boolean, preserveSubMm?: boolean }} settings
 * @param {{ face?: import('./intExt.js').MeasureFace, labelOverride?: string, axisWord?: string }} [opts]
 * @returns {string}
 */
export function formatLabeledMeasure(measureId, mm, settings, opts = {}) {
  const role = getMeasureRole(measureId);
  const label = typeof opts.labelOverride === 'string' ? opts.labelOverride : role.label;
  const axisWord = typeof opts.axisWord === 'string' ? opts.axisWord : 'eixo';
  const val = formatLinear(mm ?? 0, {
    unit: settings.unit,
    locale: settings.locale,
    precisionMm: settings.precisionMm,
    applyPrecision: /** @type {any} */ (settings).applyPrecision,
    preserveSubMm: /** @type {any} */ (settings).preserveSubMm,
  });
  const axis = role.axis ? ` (${axisWord} ${role.axis})` : '';
  const npa = role.fromNPA && settings.heightsFromNPA ? ' [NPA]' : '';
  const face = normalizeFace(opts.face);
  const sym = face ? faceSymbol(face, { role: role.role }) : '';
  const faceTag = sym ? ` [${sym}]` : '';
  return `${label}${axis}${npa}${faceTag}: ${val}`;
}

/**
 * Formata três dimensões com labels e símbolo ×.
 * @param {{ widthMm?: number|null, depthMm?: number|null, heightMm?: number|null, lengthMm?: number|null }} dims
 * @param {import('./settings.js').ProjectSettings} settings
 * @param {{ order?: 'LPA'|'CLA', frontFace?: string, dimLabels?: Record<string, string> }} [opts]
 * @returns {{ compact: string, labeled: string[], legend: string }}
 */
export function formatObjectBox(dims, settings, opts = {}) {
  const orderId = opts.order || settings.objectDimOrder || 'LPA';
  const order = OBJECT_DIM_ORDERS[orderId] || OBJECT_DIM_ORDERS.LPA;
  const custom = opts.dimLabels && typeof opts.dimLabels === 'object' ? opts.dimLabels : {};
  const map = {
    width: { mm: dims.widthMm, label: custom.width || 'Largura', axis: 'X' },
    depth: { mm: dims.depthMm, label: custom.depth || 'Profundidade', axis: 'Z' },
    height: { mm: dims.heightMm, label: custom.height || 'Altura', axis: 'Y' },
    length: { mm: dims.lengthMm, label: custom.length || 'Comprimento', axis: 'X' },
  };

  const parts = [];
  const labeled = [];
  for (let i = 0; i < order.keys.length; i++) {
    const key = order.keys[i];
    const meta = map[key];
    if (!meta || meta.mm == null || !Number.isFinite(meta.mm)) continue;
    const fmt = formatLinear(meta.mm, {
      unit: settings.unit,
      locale: settings.locale,
      precisionMm: settings.precisionMm,
      applyPrecision: /** @type {any} */ (settings).applyPrecision,
      preserveSubMm: /** @type {any} */ (settings).preserveSubMm,
      showUnit: false,
    });
    parts.push(fmt);
    labeled.push(
      `${meta.label} (eixo ${meta.axis}): ${formatLinear(meta.mm, {
        unit: settings.unit,
        locale: settings.locale,
        precisionMm: settings.precisionMm,
        applyPrecision: /** @type {any} */ (settings).applyPrecision,
        preserveSubMm: /** @type {any} */ (settings).preserveSubMm,
      })}`
    );
  }

  const unit = settings.unit || 'mm';
  const compact = parts.length > 0 ? `${parts.join(' × ')} ${unit}` : '— (dimensões incompletas)';

  let legend = `Ordem: ${order.labelPt}. Separador “×”. Unidade: ${unit}.`;
  if (opts.frontFace) legend += ` Frente: ${opts.frontFace}.`;
  if (settings.heightsFromNPA) legend += ' Alturas a partir do NPA.';

  return { compact, labeled, legend };
}

/**
 * Monta caixa dimensional a partir das medidas da sessão + grupo.
 * @param {Record<string, { asBuiltMm?: number|null }>} measures
 * @param {keyof typeof ELEMENT_GROUPS} groupId
 * @param {import('./settings.js').ProjectSettings} settings
 */
/**
 * asBuiltMm válido (não N/A / ausente / a recoletar). Não inventa mm.
 * @param {Record<string, { asBuiltMm?: number|null, notApplicable?: boolean, status?: string, needsRecollect?: boolean }>} measures
 * @param {string|null|undefined} id
 * @returns {number|null}
 */
export function getMeasureAsBuiltMm(measures, id) {
  if (!id || !measures || typeof measures !== 'object') return null;
  const m = measures[id];
  if (!isActiveMeasure(m)) return null;
  if (m.asBuiltMm == null || !Number.isFinite(m.asBuiltMm)) return null;
  return m.asBuiltMm;
}

/**
 * @param {Record<string, { asBuiltMm?: number|null, maxMm?: number|null }>} measures
 * @param {string} id
 * @returns {number|null}
 */
function getConservativeObstacleMm(measures, id) {
  const asBuilt = getMeasureAsBuiltMm(measures, id);
  if (asBuilt == null) return null;
  const maxMm = measures?.[id]?.maxMm;
  return typeof maxMm === 'number' && Number.isFinite(maxMm) ? Math.max(asBuilt, maxMm) : asBuilt;
}

/**
 * Derivados de marcenaria a partir do rodapé (só mm reais).
 * Aceita trecho N (baseboard_N_*) ou legado (baseboard_height/thickness → trecho 1).
 * - toeKickHeightMm = altura do rodapé (sapata / recorte de módulo baixo)
 * - usableDepthReductionMm = espessura/projeção (reduz profundidade útil do móvel)
 * @param {Record<string, { asBuiltMm?: number|null, maxMm?: number|null, notApplicable?: boolean, status?: string }>} measures
 * @param {{ n?: number }} [opts] trecho 1..3 (default: agrega todos os preenchidos; se n setado, só esse)
 * @returns {{
 *   heightMm: number|null,
 *   projectionMm: number|null,
 *   toeKickHeightMm: number|null,
 *   usableDepthReductionMm: number|null,
 *   segments: { n: number, heightMm: number|null, projectionMm: number|null }[],
 *   lines: string[],
 * }}
 */
export function deriveBaseboardCabinetryHints(measures, opts = {}) {
  /** @type {{ n: number, heightMm: number|null, projectionMm: number|null }[]} */
  const segments = [];
  const onlyN = typeof opts.n === 'number' && opts.n >= 1 ? opts.n : null;
  const maxBb = maxOf('baseboard', 4);
  for (let n = 1; n <= maxBb; n++) {
    if (onlyN != null && n !== onlyN) continue;
    const heightMm =
      getConservativeObstacleMm(measures, `baseboard_${n}_height`) ??
      (n === 1 ? getConservativeObstacleMm(measures, 'baseboard_height') : null);
    const projectionMm =
      getConservativeObstacleMm(measures, `baseboard_${n}_thickness`) ??
      (n === 1 ? getConservativeObstacleMm(measures, 'baseboard_thickness') : null);
    if (heightMm == null && projectionMm == null) continue;
    segments.push({ n, heightMm, projectionMm });
  }
  /** @type {string[]} */
  const lines = [];
  for (const seg of segments) {
    const tag = segments.length > 1 ? ` (trecho ${seg.n})` : '';
    if (seg.heightMm != null) {
      lines.push(
        `Sapata / recorte de módulo baixo${tag}: ${seg.heightMm} mm (altura do rodapé, NPA → topo).`
      );
    }
    if (seg.projectionMm != null) {
      lines.push(
        `Projeção do rodapé${tag}: ${seg.projectionMm} mm (reduz profundidade útil do móvel junto à parede).`
      );
    }
    if (seg.heightMm != null && seg.projectionMm != null) {
      lines.push(
        `Rodapé${tag} (resumo marcenaria): H=${seg.heightMm} mm · projeção=${seg.projectionMm} mm.`
      );
    }
  }
  const first = segments[0] || { heightMm: null, projectionMm: null };
  return {
    heightMm: first.heightMm,
    projectionMm: first.projectionMm,
    toeKickHeightMm: first.heightMm,
    usableDepthReductionMm: first.projectionMm,
    segments,
    lines,
  };
}

export function formatElementGroup(measures, groupId, settings) {
  const g = ELEMENT_GROUPS[groupId];
  if (!g) return null;
  const get = (id) => getMeasureAsBuiltMm(measures, id);
  const box = formatObjectBox(
    {
      widthMm: get(g.width),
      depthMm: get(g.depth),
      heightMm: get(g.height),
      lengthMm: get(g.length),
    },
    settings,
    { frontFace: g.frontNote, dimLabels: g.dimLabels }
  );
  /** @type {Record<string, any> & { cabinetryHints?: any, derivedLines?: string[] }} */
  const extra = {};
  const bbMatch = String(g.id || groupId).match(/^baseboard(?:_(\d+))?$/);
  if (bbMatch || g.module === 'baseboard') {
    const n = bbMatch?.[1] ? Number(bbMatch[1]) : g.id === 'baseboard' ? 1 : null;
    const hints = deriveBaseboardCabinetryHints(measures, n != null ? { n } : {});
    extra.cabinetryHints = hints;
    if (hints.lines.length) {
      extra.derivedLines = hints.lines;
    }
  }
  return {
    id: g.id,
    label: g.label,
    frontNote: g.frontNote,
    module: g.module,
    ...box,
    ...extra,
  };
}

/**
 * Lista todos os grupos com ao menos uma dimensão preenchida.
 * @param {Record<string, { asBuiltMm?: number|null, notApplicable?: boolean }>} measures
 * @param {import('./settings.js').ProjectSettings & { applyPrecision?: boolean, preserveSubMm?: boolean }} settings
 * @param {{
 *   allowedMeasureIds?: Set<string>|string[]|null,
 *   enabledModules?: Set<string>|Record<string, boolean>|null,
 * }} [opts]
 * @returns {NonNullable<ReturnType<typeof formatElementGroup>>[]}
 */
export function listFilledElementGroups(measures, settings, opts = {}) {
  const allowed = opts.allowedMeasureIds
    ? opts.allowedMeasureIds instanceof Set
      ? opts.allowedMeasureIds
      : new Set(opts.allowedMeasureIds)
    : null;
  /** @type {Set<string>|null} */
  let modules = null;
  if (opts.enabledModules) {
    if (opts.enabledModules instanceof Set) {
      modules = opts.enabledModules;
    } else {
      modules = new Set(
        Object.entries(opts.enabledModules)
          .filter(([, on]) => on)
          .map(([id]) => id)
      );
      modules.add('core');
    }
  }

  /** Evita duplicar aliases (ex.: baseboard === baseboard_1) */
  const seenGroupIds = new Set();
  return Object.keys(ELEMENT_GROUPS)
    .map((id) => {
      const g = ELEMENT_GROUPS[id];
      if (!g) return null;
      // só a chave canônica do grupo (id do objeto); pula alias de mapa
      if (id !== g.id && ELEMENT_GROUPS[g.id] === g) return null;
      if (seenGroupIds.has(g.id)) return null;
      if (modules && g.module && !modules.has(g.module)) return null;
      if (allowed) {
        const dimIds = [g.width, g.depth, g.height, g.length].filter(
          /** @returns {d is string} */ (d) => Boolean(d)
        );
        if (!dimIds.some((d) => allowed.has(d))) return null;
      }
      const formatted = formatElementGroup(measures, id, settings);
      if (formatted?.id) seenGroupIds.add(formatted.id);
      return formatted;
    })
    .filter(
      /** @returns {g is NonNullable<ReturnType<typeof formatElementGroup>>} */ (g) =>
        Boolean(g && g.labeled.length > 0)
    );
}

/**
 * Estatísticas de 3 leituras formatadas (média, mín, máx).
 * @param {{ meanMm?: number|null, minMm?: number|null, maxMm?: number|null, asBuiltMm?: number|null, safeMm?: number|null, medianMm?: number|null, adoptionMethod?: string|null, uncertaintyStatus?: string|null }} entry
 * @param {import('./settings.js').ProjectSettings & { applyPrecision?: boolean, preserveSubMm?: boolean }} settings
 * @returns {string}
 */
export function formatTripleStats(entry, settings) {
  if (!entry) return '—';
  const f = (mm) =>
    formatLinear(mm, {
      unit: settings.unit,
      locale: settings.locale,
      precisionMm: settings.precisionMm,
      applyPrecision: settings.applyPrecision,
      preserveSubMm: settings.preserveSubMm,
    });
  const evidence = (mm) =>
    `${formatNumber(fromMm(mm, settings.unit), settings.locale, {
      maxFractionDigits: 6,
    })} ${settings.unit}`;
  const parts = [];
  if (entry.asBuiltMm != null) parts.push(`as-built ${f(entry.asBuiltMm)}`);
  const method = entry.adoptionMethod;
  if (method) parts.push(`adoção ${method}`);
  if (entry.meanMm != null) parts.push(`média estatística ${evidence(entry.meanMm)}`);
  if (entry.minMm != null) parts.push(`mínimo observado ${evidence(entry.minMm)}`);
  if (entry.maxMm != null) parts.push(`máximo observado ${evidence(entry.maxMm)}`);
  if (entry.safeMm != null) parts.push(`mínimo (legado “seguro”) ${evidence(entry.safeMm)}`);
  if (entry.medianMm != null) parts.push(`mediana ${evidence(entry.medianMm)}`);
  if (entry.uncertaintyStatus !== 'evaluated') parts.push('incerteza não avaliada');
  return parts.join(' · ') || '—';
}
