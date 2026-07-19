/**
 * Escopo do levantamento: o guia NÃO é adivinhado pela foto (sem ML).
 * Foto + descrição = contexto e evidência.
 * O que medir = perfil + módulos + quantidades (ex.: 2 janelas → Janela 1 e Janela 2).
 */

/** @typedef {Record<string, boolean>} ModuleFlags */
/** @typedef {Record<string, number>} QuantityMap */
/**
 * @typedef {{
 *   profileId: string,
 *   modules: ModuleFlags,
 *   quantities: QuantityMap,
 * }} SurveyScope
 */

/** Máximo de instâncias por tipo contável. */
export const MAX_INSTANCE = 3;

/**
 * Módulos contáveis: usuário diz quantos existem; o guia gera Porta 1..N, Janela 1..N, etc.
 * @type {Record<string, { max: number, idPattern: RegExp, label: (n: number) => string }>}
 */
export const COUNTABLE_KINDS = {
  door: {
    max: MAX_INSTANCE,
    idPattern: /^door_(\d+)_/,
    label: (n) => `Porta ${n}`,
  },
  window: {
    max: MAX_INSTANCE,
    idPattern: /^window_(\d+)_/,
    label: (n) => `Janela ${n}`,
  },
  ceiling_drop: {
    max: MAX_INSTANCE,
    idPattern: /^ceiling_drop_(\d+)_/,
    label: (n) => `Rebaixo ${n}`,
  },
};

/** Módulos de checklist (core sempre entra). */
export const MODULE_DEFS = {
  core: {
    id: 'core',
    label: 'Núcleo (sempre)',
    hint: 'Segurança, croqui, paredes A–C, larguras, diagonais, pé-direito básico.',
    locked: true,
  },
  pillar: {
    id: 'pillar',
    label: 'Pilar estrutural',
    hint: 'Só se houver pilar ou coluna no ambiente.',
  },
  baseboard: {
    id: 'baseboard',
    label: 'Rodapé',
    hint: 'Opcional e flexível: nem toda parede tem.',
  },
  door: {
    id: 'door',
    label: 'Porta(s)',
    hint: 'Informe quantas portas — cada uma vira “Porta 1”, “Porta 2”… no guia.',
    countable: true,
    countKey: 'door',
  },
  window: {
    id: 'window',
    label: 'Janela(s)',
    hint: 'Informe quantas janelas — medidas separadas por “Janela 1”, “Janela 2”…',
    countable: true,
    countKey: 'window',
  },
  ceiling_drop: {
    id: 'ceiling_drop',
    label: 'Rebaixamento de teto',
    hint: 'Forro/gesso rebaixado. Quantos trechos/rebaixos distintos (ex.: ilha + corredor).',
    countable: true,
    countKey: 'ceiling_drop',
  },
  counter: {
    id: 'counter',
    label: 'Bancada / tampo',
    hint: 'Cozinha, lavanderia, banheiro com bancada.',
  },
  kitchen_appliances: {
    id: 'kitchen_appliances',
    label: 'Geladeira e fogão',
    hint: 'Específico de cozinha.',
  },
  sink_tank: {
    id: 'sink_tank',
    label: 'Pia / tanque / cuba',
    hint: 'Cozinha, área de serviço ou banheiro.',
  },
  mep: {
    id: 'mep',
    label: 'Tomadas, interruptores e instalações',
    hint: 'Pontos elétricos/hidráulicos relevantes ao projeto.',
  },
  slope: {
    id: 'slope',
    label: 'Inclinação do teto (avançado)',
    hint: 'Explicação de Δh/L; cálculo na revisão.',
  },
  finishes: {
    id: 'finishes',
    label: 'Acabamentos e irregularidades',
    hint: 'Notas de piso, azulejo, desnível.',
  },
  extras: {
    id: 'extras',
    label: 'Medidas extras (livres)',
    hint: '5 slots no fim do guia para o que não está no checklist.',
  },
};

export const MODULE_IDS = Object.keys(MODULE_DEFS);

/**
 * Perfis pré-montados (o usuário ainda pode ligar/desligar módulos).
 */
export const PROFILES = {
  generic: {
    id: 'generic',
    label: 'Ambiente genérico (qualquer cômodo)',
    description:
      'Lista enxuta: paredes, larguras, diagonais, pé-direito, porta, janela, rodapé e tomadas. Ideal quando for medir vários lugares diferentes.',
    modules: [
      'core',
      'door',
      'window',
      'baseboard',
      'mep',
      'slope',
      'finishes',
      'extras',
    ],
  },
  kitchen_service: {
    id: 'kitchen_service',
    label: 'Cozinha / área de serviço',
    description:
      'Template completo: geladeira, fogão, bancada, tanque, pilar, rebaixo se marcar, etc.',
    modules: [
      'core',
      'pillar',
      'baseboard',
      'door',
      'window',
      'ceiling_drop',
      'counter',
      'kitchen_appliances',
      'sink_tank',
      'mep',
      'slope',
      'finishes',
      'extras',
    ],
  },
  bathroom: {
    id: 'bathroom',
    label: 'Banheiro / lavabo',
    description: 'Núcleo + porta/janela + bancada/cuba + rodapé + MEP + extras.',
    modules: [
      'core',
      'door',
      'window',
      'baseboard',
      'counter',
      'sink_tank',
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
      'Núcleo + aberturas + rodapé + MEP + extras. Pilar/rebaixo desligados por padrão (ative se houver).',
    modules: ['core', 'door', 'window', 'baseboard', 'mep', 'slope', 'finishes', 'extras'],
  },
};

/** Quantidades padrão (1 de cada tipo contável). */
export function defaultQuantities() {
  return { door: 1, window: 1, ceiling_drop: 1 };
}

/**
 * Quais módulos cada etapa do guia exige (basta um módulo ativo).
 * @type {Record<string, string[]>}
 */
export const STEP_MODULES = {
  safety_shoes: ['core'],
  safety_pets_ladder: ['core'],
  setup_photos: ['core'],
  setup_datum: ['core'],
  wall_A_length: ['core'],
  wall_B_length: ['core'],
  wall_C_length: ['core'],
  width_zone_1: ['core'],
  width_zone_2: ['core'],
  width_zone_3: ['core'],
  pillar_width: ['pillar'],
  pillar_depth: ['pillar'],
  pillar_to_wall_left: ['pillar'],
  pillar_to_wall_right: ['pillar'],
  clearance_to_room: ['pillar'],
  diagonal_1: ['core'],
  diagonal_2: ['core'],
  ceiling_sampling_plan: ['core'],
  ceiling_corner_1: ['core'],
  ceiling_corner_2: ['core'],
  ceiling_corner_3: ['core'],
  ceiling_corner_4: ['core'],
  ceiling_center: ['core'],
  ceiling_near_pillar: ['pillar'],
  ceiling_wall_mid_A: ['core'],
  ceiling_wall_mid_B: ['core'],
  ceiling_extremes_note: ['core'],
  ceiling_slope_howto: ['slope'],
  baseboard_note: ['baseboard'],
  baseboard_height: ['baseboard'],
  baseboard_thickness: ['baseboard'],
  countertop_height: ['counter'],
  tank_height: ['sink_tank'],
  // portas 1–3
  door_1_width: ['door'],
  door_1_height: ['door'],
  door_1_to_corner: ['door'],
  door_2_width: ['door'],
  door_2_height: ['door'],
  door_2_to_corner: ['door'],
  door_3_width: ['door'],
  door_3_height: ['door'],
  door_3_to_corner: ['door'],
  // janelas 1–3
  window_1_sill_height: ['window'],
  window_1_opening_height: ['window'],
  window_1_width: ['window'],
  window_2_sill_height: ['window'],
  window_2_opening_height: ['window'],
  window_2_width: ['window'],
  window_3_sill_height: ['window'],
  window_3_opening_height: ['window'],
  window_3_width: ['window'],
  // rebaixamento 1–3
  ceiling_drop_intro: ['ceiling_drop'],
  ceiling_drop_1_height_useful: ['ceiling_drop'],
  ceiling_drop_1_drop_depth: ['ceiling_drop'],
  ceiling_drop_2_height_useful: ['ceiling_drop'],
  ceiling_drop_2_drop_depth: ['ceiling_drop'],
  ceiling_drop_3_height_useful: ['ceiling_drop'],
  ceiling_drop_3_drop_depth: ['ceiling_drop'],
  fridge_width: ['kitchen_appliances'],
  fridge_depth: ['kitchen_appliances'],
  fridge_height: ['kitchen_appliances'],
  stove_width: ['kitchen_appliances'],
  counter_length: ['counter'],
  counter_depth: ['counter'],
  sink_outer: ['sink_tank'],
  outlet_height_main: ['mep'],
  switch_height: ['mep'],
  water_point_note: ['mep'],
  tile_note: ['finishes'],
  esquadro_check: ['core'],
  extras_intro: ['extras'],
  custom_1: ['extras'],
  custom_2: ['extras'],
  custom_3: ['extras'],
  custom_4: ['extras'],
  custom_5: ['extras'],
};

/**
 * @param {number} n
 * @param {number} max
 * @returns {number}
 */
export function clampQty(n, max = MAX_INSTANCE) {
  const v = Math.floor(Number(n));
  if (!Number.isFinite(v) || v < 1) return 1;
  if (v > max) return max;
  return v;
}

/**
 * @param {string} [profileId='generic']
 * @returns {SurveyScope}
 */
export function createSurveyScope(profileId = 'generic') {
  const profile = PROFILES[profileId] || PROFILES.generic;
  /** @type {ModuleFlags} */
  const modules = {};
  for (const id of MODULE_IDS) {
    modules[id] = id === 'core' || profile.modules.includes(id);
  }
  return { profileId: profile.id, modules, quantities: defaultQuantities() };
}

/**
 * Normaliza escopo vindo de sessionStorage antigo.
 * @param {Partial<SurveyScope>|null|undefined} raw
 * @returns {SurveyScope}
 */
export function normalizeSurveyScope(raw) {
  const profileId =
    raw && typeof raw.profileId === 'string' && PROFILES[raw.profileId]
      ? raw.profileId
      : 'generic';
  const base = createSurveyScope(profileId);
  if (!raw || typeof raw !== 'object') return base;

  /** @type {ModuleFlags} */
  const modules = { ...base.modules };
  if (raw.modules && typeof raw.modules === 'object') {
    for (const id of MODULE_IDS) {
      if (typeof raw.modules[id] === 'boolean') {
        modules[id] = raw.modules[id];
      }
    }
  }
  modules.core = true;

  /** @type {QuantityMap} */
  const quantities = { ...base.quantities };
  if (raw.quantities && typeof raw.quantities === 'object') {
    for (const kind of Object.keys(COUNTABLE_KINDS)) {
      if (raw.quantities[kind] != null) {
        quantities[kind] = clampQty(raw.quantities[kind], COUNTABLE_KINDS[kind].max);
      }
    }
  }
  // se módulo off, qty ainda existe mas steps filtrados
  return { profileId, modules, quantities };
}

/**
 * @param {SurveyScope} _scope
 * @param {string} profileId
 * @returns {SurveyScope}
 */
export function applyProfile(_scope, profileId) {
  return createSurveyScope(profileId);
}

/**
 * @param {SurveyScope} scope
 * @param {string} moduleId
 * @param {boolean} enabled
 * @returns {SurveyScope}
 */
export function setModuleEnabled(scope, moduleId, enabled) {
  if (moduleId === 'core') {
    return { ...scope, modules: { ...scope.modules, core: true } };
  }
  return {
    ...scope,
    modules: { ...scope.modules, [moduleId]: Boolean(enabled) },
  };
}

/**
 * Define quantidade de um tipo contável (portas, janelas, rebaixos).
 * @param {SurveyScope} scope
 * @param {string} kind
 * @param {number} qty
 * @returns {SurveyScope}
 */
export function setQuantity(scope, kind, qty) {
  if (!COUNTABLE_KINDS[kind]) return scope;
  const max = COUNTABLE_KINDS[kind].max;
  return {
    ...scope,
    quantities: {
      ...(scope.quantities || defaultQuantities()),
      [kind]: clampQty(qty, max),
    },
  };
}

/**
 * @param {SurveyScope|null|undefined} scope
 * @returns {Set<string>}
 */
export function enabledModuleSet(scope) {
  const s = scope?.modules || createSurveyScope().modules;
  const set = new Set(['core']);
  for (const [id, on] of Object.entries(s)) {
    if (on) set.add(id);
  }
  return set;
}

/**
 * Se o step é instância contável, retorna { kind, instance } ou null.
 * @param {string} stepId
 * @returns {{ kind: string, instance: number }|null}
 */
export function parseCountableStep(stepId) {
  for (const [kind, def] of Object.entries(COUNTABLE_KINDS)) {
    const m = String(stepId).match(def.idPattern);
    if (m) return { kind, instance: Number(m[1]) };
  }
  return null;
}

/**
 * @param {string} stepId
 * @param {SurveyScope|null|undefined} scope
 * @returns {boolean}
 */
export function isStepActive(stepId, scope) {
  const need = STEP_MODULES[stepId] || ['core'];
  const enabled = enabledModuleSet(scope);
  if (!need.some((m) => enabled.has(m))) return false;

  const inst = parseCountableStep(stepId);
  if (!inst) return true;

  const qty = clampQty(
    scope?.quantities?.[inst.kind] ?? 1,
    COUNTABLE_KINDS[inst.kind]?.max || MAX_INSTANCE
  );
  return inst.instance >= 1 && inst.instance <= qty;
}

/**
 * @template T
 * @param {T[]} steps
 * @param {SurveyScope|null|undefined} scope
 * @param {(s: T) => string} getId
 * @returns {T[]}
 */
export function filterStepsByScope(steps, scope, getId = (s) => /** @type {{id:string}} */ (s).id) {
  return steps.filter((s) => isStepActive(getId(s), scope));
}

/**
 * @param {{ id: string, kind: string }[]} steps
 * @param {SurveyScope|null|undefined} scope
 */
export function countActiveMeasures(steps, scope) {
  return filterStepsByScope(
    steps.filter((s) => s.kind === 'measure'),
    scope
  ).length;
}
