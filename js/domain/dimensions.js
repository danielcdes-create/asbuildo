/**
 * Ordem e notação de dimensões (nunca implícita).
 * Separador “×”; eixos X/Y/Z; grupos L × P × A ou C × L × A.
 */

import { formatLinear } from './units.js';
import { OBJECT_DIM_ORDERS } from './settings.js';

/**
 * Grupos de elementos com dimensões nomeadas (cozinha / área de serviço).
 * keys apontam para measure ids do guia.
 */
export const ELEMENT_GROUPS = {
  fridge: {
    id: 'fridge',
    label: 'Geladeira',
    kind: 'object',
    module: 'kitchen_appliances',
    width: 'fridge_width',
    depth: 'fridge_depth',
    height: 'fridge_height',
    length: null,
    frontNote: 'Frente = face das portas',
  },
  stove: {
    id: 'stove',
    label: 'Fogão',
    kind: 'object',
    module: 'kitchen_appliances',
    width: 'stove_width',
    depth: null,
    height: null,
    length: null,
    frontNote: 'Frente = face do painel/manípulos',
  },
  counter: {
    id: 'counter',
    label: 'Bancada',
    kind: 'object',
    module: 'counter',
    width: null,
    depth: 'counter_depth',
    height: 'countertop_height',
    length: 'counter_length',
    frontNote: 'Frente = borda frontal do tampo',
  },
  door: {
    id: 'door',
    label: 'Porta 1',
    kind: 'opening',
    module: 'door',
    width: 'door_1_width',
    depth: null,
    height: 'door_1_height',
    length: null,
    frontNote: 'Vão de passagem (instância 1; há Porta 2/3 se quantidade > 1)',
  },
  window: {
    id: 'window',
    label: 'Janela 1',
    kind: 'opening',
    module: 'window',
    width: 'window_1_width',
    depth: null,
    height: 'window_1_opening_height',
    length: null,
    frontNote: 'Vão (instância 1; há Janela 2/3 se quantidade > 1)',
  },
};

/**
 * Papel dimensional de cada measure id (rótulos explícitos).
 * @type {Record<string, { role: string, label: string, axis: 'X'|'Y'|'Z'|null, fromNPA: boolean, group?: string }>}
 */
export const MEASURE_ROLES = {
  wall_A_length: { role: 'length', label: 'Comprimento', axis: 'X', fromNPA: false },
  wall_B_length: { role: 'length', label: 'Comprimento', axis: 'X', fromNPA: false },
  wall_C_length: { role: 'length', label: 'Comprimento', axis: 'X', fromNPA: false },
  width_zone_1: { role: 'width', label: 'Largura zona 1', axis: 'Y', fromNPA: false },
  width_zone_2: { role: 'width', label: 'Largura zona 2', axis: 'Y', fromNPA: false },
  width_zone_3: { role: 'width', label: 'Largura zona 3', axis: 'Y', fromNPA: false },
  custom_1: { role: 'custom', label: 'Medida extra', axis: null, fromNPA: false },
  custom_2: { role: 'custom', label: 'Medida extra', axis: null, fromNPA: false },
  custom_3: { role: 'custom', label: 'Medida extra', axis: null, fromNPA: false },
  custom_4: { role: 'custom', label: 'Medida extra', axis: null, fromNPA: false },
  custom_5: { role: 'custom', label: 'Medida extra', axis: null, fromNPA: false },
  pillar_width: { role: 'width', label: 'Largura', axis: 'X', fromNPA: false },
  pillar_depth: { role: 'depth', label: 'Profundidade', axis: 'Y', fromNPA: false },
  fridge_width: { role: 'width', label: 'Largura', axis: 'X', fromNPA: false, group: 'fridge' },
  fridge_depth: { role: 'depth', label: 'Profundidade', axis: 'Y', fromNPA: false, group: 'fridge' },
  fridge_height: { role: 'height', label: 'Altura', axis: 'Z', fromNPA: true, group: 'fridge' },
  stove_width: { role: 'width', label: 'Largura', axis: 'X', fromNPA: false, group: 'stove' },
  counter_length: { role: 'length', label: 'Comprimento', axis: 'X', fromNPA: false, group: 'counter' },
  counter_depth: { role: 'depth', label: 'Profundidade', axis: 'Y', fromNPA: false, group: 'counter' },
  countertop_height: { role: 'height', label: 'Altura', axis: 'Z', fromNPA: true, group: 'counter' },
  door_width: { role: 'width', label: 'Largura', axis: 'X', fromNPA: false, group: 'door' },
  door_height: { role: 'height', label: 'Altura', axis: 'Z', fromNPA: true, group: 'door' },
  window_width: { role: 'width', label: 'Largura', axis: 'X', fromNPA: false, group: 'window' },
  window_opening_height: { role: 'height', label: 'Altura', axis: 'Z', fromNPA: true, group: 'window' },
  tank_height: { role: 'height', label: 'Altura', axis: 'Z', fromNPA: true },
  outlet_height_main: { role: 'height', label: 'Altura tomada', axis: 'Z', fromNPA: true },
  switch_height: { role: 'height', label: 'Altura interruptor', axis: 'Z', fromNPA: true },
  baseboard_height: { role: 'height', label: 'Altura do rodapé', axis: 'Z', fromNPA: true },
  baseboard_thickness: { role: 'depth', label: 'Espessura do rodapé', axis: 'Y', fromNPA: false },
  ceiling_corner_1: { role: 'ceiling', label: 'Pé-direito', axis: 'Z', fromNPA: true },
  ceiling_corner_2: { role: 'ceiling', label: 'Pé-direito', axis: 'Z', fromNPA: true },
  ceiling_corner_3: { role: 'ceiling', label: 'Pé-direito', axis: 'Z', fromNPA: true },
  ceiling_corner_4: { role: 'ceiling', label: 'Pé-direito', axis: 'Z', fromNPA: true },
  ceiling_center: { role: 'ceiling', label: 'Pé-direito', axis: 'Z', fromNPA: true },
  ceiling_near_pillar: { role: 'ceiling', label: 'Pé-direito', axis: 'Z', fromNPA: true },
  ceiling_wall_mid_A: { role: 'ceiling', label: 'Pé-direito', axis: 'Z', fromNPA: true },
  ceiling_wall_mid_B: { role: 'ceiling', label: 'Pé-direito', axis: 'Z', fromNPA: true },
  // portas / janelas / rebaixos (instâncias)
  door_1_width: { role: 'width', label: 'Largura Porta 1', axis: 'X', fromNPA: false, group: 'door' },
  door_1_height: { role: 'height', label: 'Altura Porta 1', axis: 'Z', fromNPA: true, group: 'door' },
  door_1_to_corner: { role: 'length', label: 'Posição Porta 1', axis: 'X', fromNPA: false },
  door_2_width: { role: 'width', label: 'Largura Porta 2', axis: 'X', fromNPA: false },
  door_2_height: { role: 'height', label: 'Altura Porta 2', axis: 'Z', fromNPA: true },
  door_2_to_corner: { role: 'length', label: 'Posição Porta 2', axis: 'X', fromNPA: false },
  door_3_width: { role: 'width', label: 'Largura Porta 3', axis: 'X', fromNPA: false },
  door_3_height: { role: 'height', label: 'Altura Porta 3', axis: 'Z', fromNPA: true },
  door_3_to_corner: { role: 'length', label: 'Posição Porta 3', axis: 'X', fromNPA: false },
  window_1_sill_height: { role: 'height', label: 'Peitoril Janela 1', axis: 'Z', fromNPA: true },
  window_1_opening_height: {
    role: 'height',
    label: 'Altura vão Janela 1',
    axis: 'Z',
    fromNPA: true,
    group: 'window',
  },
  window_1_width: { role: 'width', label: 'Largura Janela 1', axis: 'X', fromNPA: false, group: 'window' },
  window_2_sill_height: { role: 'height', label: 'Peitoril Janela 2', axis: 'Z', fromNPA: true },
  window_2_opening_height: { role: 'height', label: 'Altura vão Janela 2', axis: 'Z', fromNPA: true },
  window_2_width: { role: 'width', label: 'Largura Janela 2', axis: 'X', fromNPA: false },
  window_3_sill_height: { role: 'height', label: 'Peitoril Janela 3', axis: 'Z', fromNPA: true },
  window_3_opening_height: { role: 'height', label: 'Altura vão Janela 3', axis: 'Z', fromNPA: true },
  window_3_width: { role: 'width', label: 'Largura Janela 3', axis: 'X', fromNPA: false },
  ceiling_drop_1_height_useful: {
    role: 'ceiling',
    label: 'Pé-dir. sob Rebaixo 1',
    axis: 'Z',
    fromNPA: true,
  },
  ceiling_drop_1_drop_depth: { role: 'height', label: 'Prof. Rebaixo 1', axis: 'Z', fromNPA: false },
  ceiling_drop_2_height_useful: {
    role: 'ceiling',
    label: 'Pé-dir. sob Rebaixo 2',
    axis: 'Z',
    fromNPA: true,
  },
  ceiling_drop_2_drop_depth: { role: 'height', label: 'Prof. Rebaixo 2', axis: 'Z', fromNPA: false },
  ceiling_drop_3_height_useful: {
    role: 'ceiling',
    label: 'Pé-dir. sob Rebaixo 3',
    axis: 'Z',
    fromNPA: true,
  },
  ceiling_drop_3_drop_depth: { role: 'height', label: 'Prof. Rebaixo 3', axis: 'Z', fromNPA: false },
};

/**
 * @param {string} measureId
 * @returns {{ role: string, label: string, axis: string|null, fromNPA: boolean, group?: string }}
 */
export function getMeasureRole(measureId) {
  return (
    MEASURE_ROLES[measureId] || {
      role: 'linear',
      label: 'Dimensão',
      axis: null,
      fromNPA: false,
    }
  );
}

/**
 * Rótulo explícito para UI: "Largura (eixo X): 800 mm"
 * @param {string} measureId
 * @param {number|null} mm
 * @param {import('./settings.js').ProjectSettings} settings
 * @returns {string}
 */
export function formatLabeledMeasure(measureId, mm, settings) {
  const role = getMeasureRole(measureId);
  const val = formatLinear(mm, {
    unit: settings.unit,
    locale: settings.locale,
    precisionMm: settings.precisionMm,
  });
  const axis = role.axis ? ` (eixo ${role.axis})` : '';
  const npa = role.fromNPA && settings.heightsFromNPA ? ' [NPA]' : '';
  return `${role.label}${axis}${npa}: ${val}`;
}

/**
 * Formata três dimensões com labels e símbolo ×.
 * @param {{ widthMm?: number|null, depthMm?: number|null, heightMm?: number|null, lengthMm?: number|null }} dims
 * @param {import('./settings.js').ProjectSettings} settings
 * @param {{ order?: 'LPA'|'CLA', frontFace?: string }} [opts]
 * @returns {{ compact: string, labeled: string[], legend: string }}
 */
export function formatObjectBox(dims, settings, opts = {}) {
  const orderId = opts.order || settings.objectDimOrder || 'LPA';
  const order = OBJECT_DIM_ORDERS[orderId] || OBJECT_DIM_ORDERS.LPA;
  const map = {
    width: { mm: dims.widthMm, label: 'Largura', axis: 'X' },
    depth: { mm: dims.depthMm, label: 'Profundidade', axis: 'Y' },
    height: { mm: dims.heightMm, label: 'Altura', axis: 'Z' },
    length: { mm: dims.lengthMm, label: 'Comprimento', axis: 'X' },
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
      showUnit: false,
    });
    parts.push(fmt);
    labeled.push(
      `${meta.label} (eixo ${meta.axis}): ${formatLinear(meta.mm, {
        unit: settings.unit,
        locale: settings.locale,
        precisionMm: settings.precisionMm,
      })}`
    );
  }

  const unit = settings.unit || 'mm';
  const compact =
    parts.length > 0 ? `${parts.join(' × ')} ${unit}` : '— (dimensões incompletas)';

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
export function formatElementGroup(measures, groupId, settings) {
  const g = ELEMENT_GROUPS[groupId];
  if (!g) return null;
  const get = (id) => {
    if (!id) return null;
    const m = measures[id];
    return m && m.asBuiltMm != null ? m.asBuiltMm : null;
  };
  const box = formatObjectBox(
    {
      widthMm: get(g.width),
      depthMm: get(g.depth),
      heightMm: get(g.height),
      lengthMm: get(g.length),
    },
    settings,
    { frontFace: g.frontNote }
  );
  return {
    id: g.id,
    label: g.label,
    frontNote: g.frontNote,
    ...box,
  };
}

/**
 * Lista todos os grupos com ao menos uma dimensão preenchida.
 * @param {Record<string, { asBuiltMm?: number|null, notApplicable?: boolean }>} measures
 * @param {import('./settings.js').ProjectSettings} settings
 * @param {{
 *   allowedMeasureIds?: Set<string>|string[]|null,
 *   enabledModules?: Set<string>|Record<string, boolean>|null,
 * }} [opts]
 */
export function listFilledElementGroups(measures, settings, opts = {}) {
  const allowed = opts.allowedMeasureIds
    ? opts.allowedMeasureIds instanceof Set
      ? opts.allowedMeasureIds
      : new Set(opts.allowedMeasureIds)
    : null;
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

  return Object.keys(ELEMENT_GROUPS)
    .map((id) => {
      const g = ELEMENT_GROUPS[id];
      if (modules && g.module && !modules.has(g.module)) return null;
      if (allowed) {
        const dimIds = [g.width, g.depth, g.height, g.length].filter(Boolean);
        if (!dimIds.some((d) => allowed.has(d))) return null;
      }
      return formatElementGroup(measures, id, settings);
    })
    .filter((g) => g && g.labeled.length > 0);
}

/**
 * Estatísticas de 3 leituras formatadas (média, mín, máx).
 * @param {{ meanMm?: number|null, minMm?: number|null, maxMm?: number|null, asBuiltMm?: number|null, safeMm?: number|null, medianMm?: number|null }} entry
 * @param {import('./settings.js').ProjectSettings} settings
 * @returns {string}
 */
export function formatTripleStats(entry, settings) {
  if (!entry) return '—';
  const f = (mm) =>
    formatLinear(mm, {
      unit: settings.unit,
      locale: settings.locale,
      precisionMm: settings.precisionMm,
    });
  const parts = [];
  if (entry.asBuiltMm != null) parts.push(`as-built ${f(entry.asBuiltMm)}`);
  if (entry.meanMm != null) parts.push(`média ${f(entry.meanMm)}`);
  if (entry.minMm != null) parts.push(`mín ${f(entry.minMm)}`);
  if (entry.maxMm != null) parts.push(`máx ${f(entry.maxMm)}`);
  if (entry.safeMm != null) parts.push(`seguro ${f(entry.safeMm)}`);
  if (entry.medianMm != null) parts.push(`mediana ${f(entry.medianMm)}`);
  return parts.join(' · ') || '—';
}
