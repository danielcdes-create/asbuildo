/**
 * Escopo do levantamento: o guia NÃO é adivinhado pela foto (sem ML).
 * Foto + descrição = contexto e evidência.
 * O que medir = perfil do ambiente + módulos que o usuário marca como presentes.
 *
 * Assim o mesmo app serve cozinha, sala, quarto, banheiro, etc.
 */

/** @typedef {Record<string, boolean>} ModuleFlags */
/**
 * @typedef {{
 *   profileId: string,
 *   modules: ModuleFlags,
 * }} SurveyScope
 */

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
    hint: 'Vão de porta e posição.',
  },
  window: {
    id: 'window',
    label: 'Janela(s)',
    hint: 'Vão, peitoril e altura.',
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
    modules: ['core', 'door', 'window', 'baseboard', 'mep', 'slope', 'finishes', 'extras'],
  },
  kitchen_service: {
    id: 'kitchen_service',
    label: 'Cozinha / área de serviço',
    description:
      'Template completo do guia original: geladeira, fogão, bancada, tanque, pilar, etc.',
    modules: [
      'core',
      'pillar',
      'baseboard',
      'door',
      'window',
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
      'Núcleo + aberturas + rodapé + MEP + extras; sem eletros de cozinha. Pilar desligado por padrão (ative se houver).',
    modules: ['core', 'door', 'window', 'baseboard', 'mep', 'slope', 'finishes', 'extras'],
  },
};

/**
 * Quais módulos cada etapa do guia exige (basta um módulo ativo).
 * Etapas só-core = qualquer ambiente.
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
  window_sill_height: ['window'],
  window_opening_height: ['window'],
  door_width: ['door'],
  door_height: ['door'],
  door_to_corner: ['door'],
  window_width: ['window'],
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
  return { profileId: profile.id, modules };
}

/**
 * Normaliza escopo vindo de sessionStorage antigo (módulos faltando, core off, etc.).
 * @param {Partial<SurveyScope>|null|undefined} raw
 * @returns {SurveyScope}
 */
export function normalizeSurveyScope(raw) {
  const profileId =
    raw && typeof raw.profileId === 'string' && PROFILES[raw.profileId]
      ? raw.profileId
      : 'generic';
  const base = createSurveyScope(profileId);
  if (!raw || typeof raw !== 'object' || !raw.modules || typeof raw.modules !== 'object') {
    return base;
  }
  /** @type {ModuleFlags} */
  const modules = { ...base.modules };
  for (const id of MODULE_IDS) {
    if (typeof raw.modules[id] === 'boolean') {
      modules[id] = raw.modules[id];
    }
  }
  modules.core = true;
  return { profileId, modules };
}

/**
 * @param {SurveyScope} scope
 * @param {string} profileId
 * @returns {SurveyScope}
 */
export function applyProfile(scope, profileId) {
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
 * @param {string} stepId
 * @param {SurveyScope|null|undefined} scope
 * @returns {boolean}
 */
export function isStepActive(stepId, scope) {
  const need = STEP_MODULES[stepId] || ['core'];
  const enabled = enabledModuleSet(scope);
  return need.some((m) => enabled.has(m));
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
 * Contagem de etapas de medida ativas (para UI).
 * @param {{ id: string, kind: string }[]} steps
 * @param {SurveyScope|null|undefined} scope
 */
export function countActiveMeasures(steps, scope) {
  return filterStepsByScope(
    steps.filter((s) => s.kind === 'measure'),
    scope
  ).length;
}
