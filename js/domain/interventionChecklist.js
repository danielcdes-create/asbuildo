// @ts-check
/**
 * NT-ASB-LEV-001 — checklist adaptativo de parede e nicho.
 * Nomes da nota, no que já existe:
 *   InterventionContext → surveyProjects[].intervention
 *   TaskDefinition / exigência resolvida → evaluateIntervention + projectSteps
 *   Observation → session.measures (milímetros; zero não é ausência)
 *   Verification desatualizada → intervention.staleChecks + staleAt
 *   back_depth_* legado → intervention.legacyDepth[campo]
 *     unclassified | cavity | surface
 * Não sobe sessionSchemaVersion: a classe da profundidade cabe no projeto.
 * A grade 3×3 e as diagonais continuam métodos; não são a obrigação universal.
 * Não há ajuste de superfície por mínimos quadrados nesta entrega.
 */

const PLACEMENTS = ['overlay', 'cavity', 'mixed', 'unknown'];
const ROLES = ['panel', 'low_cabinet', 'column', 'shelves', 'other'];
const SUPPORTS = ['wall', 'floor', 'mixed', 'unknown'];
const EDGES = ['free', 'near', 'fit', 'unknown'];
const INSTALLS = [
  'adjustable',
  'direct_fix',
  'glue',
  'apparent_gap',
  'site_scribe',
  'precut',
  'unknown',
];
const TRIS = ['yes', 'no', 'unknown'];
const ACTIONS = ['keep', 'remove', 'alter', 'later'];
const LEGACY_DEPTH = /^back_depth_(lower|upper)_(left|center|right)$/;

export const SURFACE_CHECK_IDS = [
  'surface_regularity',
  ...Array.from({ length: 9 }, (_, i) => `flatness_${i + 1}`),
];
export const DATUM_CHECK_IDS = ['plumb', 'support_level', ...SURFACE_CHECK_IDS];

const oneOf = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
const cleanId = (value) =>
  typeof value === 'string' && /^[a-zA-Z0-9_-]{1,40}$/.test(value) ? value : '';

/** @returns {'true'|'false'|'unknown'} */
export function triAnd(values) {
  let unknown = false;
  for (const value of values || []) {
    if (value === false || value === 'false') return 'false';
    if (value !== true && value !== 'true') unknown = true;
  }
  return unknown ? 'unknown' : 'true';
}

export function normalizeIntervention(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const components = [];
  const rawComponents = Array.isArray(raw.components) ? raw.components.slice(0, 12) : [];
  for (const item of rawComponents) {
    if (!item || typeof item !== 'object') continue;
    const edges = item.edges && typeof item.edges === 'object' ? item.edges : {};
    components.push({
      id: cleanId(item.id) || `c${components.length + 1}`,
      role: oneOf(item.role, ROLES, 'other'),
      support: oneOf(item.support, SUPPORTS, 'unknown'),
      label: typeof item.label === 'string' ? item.label.trim().slice(0, 80) : '',
      edges: {
        left: oneOf(edges.left, EDGES, 'unknown'),
        right: oneOf(edges.right, EDGES, 'unknown'),
        top: oneOf(edges.top, EDGES, 'unknown'),
        base: oneOf(edges.base, EDGES, 'unknown'),
      },
    });
  }
  const bb = raw.baseboard && typeof raw.baseboard === 'object' ? raw.baseboard : {};
  const legacyDepth = {};
  const legacyIn = raw.legacyDepth && typeof raw.legacyDepth === 'object' ? raw.legacyDepth : {};
  for (const [key, value] of Object.entries(legacyIn)) {
    if (!LEGACY_DEPTH.test(key)) continue;
    if (value === 'unclassified' || value === 'cavity' || value === 'surface')
      legacyDepth[key] = value;
  }
  const staleChecks = Array.isArray(raw.staleChecks)
    ? [...new Set(raw.staleChecks.filter((id) => typeof id === 'string' && id.length < 80))].slice(
        0,
        40
      )
    : [];
  return {
    placement: oneOf(raw.placement, PLACEMENTS, 'unknown'),
    installMethod: oneOf(raw.installMethod, INSTALLS, 'unknown'),
    electrical: oneOf(raw.electrical, TRIS, 'unknown'),
    depthMeaning:
      raw.depthMeaning === 'surface' || raw.depthMeaning === 'cavity' ? raw.depthMeaning : null,
    components,
    baseboard: {
      present: oneOf(bb.present, TRIS, 'unknown'),
      action: ACTIONS.includes(bb.action) ? bb.action : null,
      interference: oneOf(bb.interference, TRIS, 'unknown'),
    },
    legacyDepth,
    staleChecks,
    staleAt: typeof raw.staleAt === 'string' ? raw.staleAt : '',
    referenceFrameId:
      typeof raw.referenceFrameId === 'string' ? raw.referenceFrameId.slice(0, 40) : '',
  };
}

export function mergeIntervention(prev, patch = {}) {
  const base = /** @type {NonNullable<ReturnType<typeof normalizeIntervention>>} */ (
    normalizeIntervention(prev) || normalizeIntervention({})
  );
  const nextRaw = {
    ...base,
    ...patch,
    baseboard: { ...base.baseboard, ...(patch.baseboard || {}) },
    components: Object.prototype.hasOwnProperty.call(patch, 'components')
      ? patch.components
      : base.components,
    legacyDepth: { ...base.legacyDepth, ...(patch.legacyDepth || {}) },
    staleChecks: base.staleChecks,
    staleAt: base.staleAt,
    referenceFrameId: base.referenceFrameId,
  };
  let next = /** @type {NonNullable<ReturnType<typeof normalizeIntervention>>} */ (
    normalizeIntervention(nextRaw) || base
  );
  const methodChanged =
    Object.prototype.hasOwnProperty.call(patch, 'installMethod') &&
    base.installMethod !== 'unknown' &&
    next.installMethod !== base.installMethod;
  const supportChanged =
    Object.prototype.hasOwnProperty.call(patch, 'components') &&
    base.components.some((c) => c.support !== 'unknown') &&
    JSON.stringify(base.components.map((c) => [c.id, c.support])) !==
      JSON.stringify(next.components.map((c) => [c.id, c.support]));
  if (methodChanged || supportChanged) {
    const stale = [...next.staleChecks];
    if (methodChanged) stale.push(...SURFACE_CHECK_IDS);
    if (supportChanged) stale.push('support_level');
    next = {
      ...next,
      staleChecks: [...new Set(stale)],
      staleAt: new Date().toISOString(),
    };
  }
  return next;
}

function relevantComponents(ctx) {
  return ctx.components.filter((c) => c.role !== 'shelves');
}

/** @returns {'yes'|'no'|'unknown'} */
function meetingState(components, pick) {
  if (!components.length) return 'unknown';
  let meet = false;
  let unknown = false;
  for (const component of components) {
    for (const value of pick(component)) {
      if (value === 'near' || value === 'fit') meet = true;
      else if (value !== 'free') unknown = true;
    }
  }
  if (meet) return 'yes';
  if (unknown) return 'unknown';
  return 'no';
}

function supportState(components) {
  if (!components.length) return 'unknown';
  let floor = false;
  let unknown = false;
  let wall = false;
  for (const component of components) {
    if (component.support === 'floor' || component.support === 'mixed') floor = true;
    else if (component.support === 'wall') wall = true;
    else unknown = true;
  }
  if (floor) return 'floor';
  if (unknown) return 'unknown';
  if (wall) return 'wall';
  return 'unknown';
}

function decision(partial) {
  return {
    ruleId: partial.ruleId,
    ruleVersion: 1,
    catalogRequirement: partial.catalogRequirement,
    resolvedRequirement: partial.resolvedRequirement,
    required: partial.required === true,
    countsInProgress: partial.countsInProgress !== false,
    dispensed: partial.dispensed === true,
    reason: partial.reason,
    stale: false,
    blocksNa: partial.blocksNa === true,
    blocksConclusion: partial.blocksConclusion === true,
    emptyIsAttention: false,
    progressGroup: partial.progressGroup || null,
  };
}

const req = (ruleId, reason, extra = {}) =>
  decision({
    ruleId,
    catalogRequirement: extra.catalog || 'required',
    resolvedRequirement: 'required',
    required: true,
    reason,
    blocksNa: extra.allowNa !== true,
    progressGroup: extra.progressGroup || null,
  });
const recommended = (ruleId, reason, extra = {}) =>
  decision({
    ruleId,
    catalogRequirement: 'recommended',
    resolvedRequirement: 'recommended',
    required: false,
    countsInProgress: false,
    reason,
    progressGroup: extra.progressGroup || null,
  });
const bonus = (ruleId, reason, extra = {}) =>
  decision({
    ruleId,
    catalogRequirement: 'bonus',
    resolvedRequirement: 'bonus',
    required: false,
    countsInProgress: false,
    reason,
    progressGroup: extra.progressGroup || null,
  });
const optional = (ruleId, reason, extra = {}) =>
  decision({
    ruleId,
    catalogRequirement: 'optional',
    resolvedRequirement: 'optional',
    required: false,
    countsInProgress: false,
    blocksConclusion: false,
    emptyIsAttention: false,
    reason,
    progressGroup: extra.progressGroup || null,
  });

/**
 * Etapas de refinamento geométrico SEMPRE opcionais e nunca bloqueantes (NT-ASB-ENG-2026-12-01 RN-01).
 * Cobre prumo, diagonais, planicidade 3×3, regularidade superficial e nível dos apoios
 * em projetos focados (`target_<id>::*`), etapas livres e Pro.
 * @param {string|null|undefined} idOrKey
 * @returns {boolean}
 */
export function isAlwaysOptionalRefinementId(idOrKey) {
  if (typeof idOrKey !== 'string' || !idOrKey) return false;
  return (
    /(?:^|::|_)(?:plumb|diagonal_a|diagonal_b|flatness_(?:[1-9]|\d+_\d+)|surface_regularity|support_level)$/.test(
      idOrKey
    ) ||
    /^wall_plumb_\d+_/.test(idOrKey) ||
    /^pro_wall_\d+_plumb_/.test(idOrKey) ||
    /^(?:pro_)?(?:door|window)_\d+_(?:diagonal|diag)_[12ab]$/.test(idOrKey)
  );
}
const na = (ruleId, reason) =>
  decision({
    ruleId,
    catalogRequirement: 'conditional',
    resolvedRequirement: 'not_applicable',
    required: false,
    countsInProgress: false,
    dispensed: true,
    reason,
  });
const confirm = (ruleId, reason) =>
  decision({
    ruleId,
    catalogRequirement: 'conditional',
    resolvedRequirement: 'confirm',
    required: false,
    countsInProgress: false,
    blocksConclusion: true,
    reason,
  });

function bandDecision(state, index, axis) {
  const third = index === 3;
  if (third) {
    return bonus(
      `nt-lev.${axis}.station3`,
      'Terceira estação de amostragem (bônus). Continua disponível e não entra no obrigatório.'
    );
  }
  if (state === 'yes') {
    return req(
      `nt-lev.${axis}.band`,
      axis === 'width'
        ? 'Limites laterais do trecho: largura nesta faixa, com a posição real.'
        : 'Encontro com o teto ou limite superior neste componente: altura nesta posição.'
    );
  }
  if (state === 'no') {
    if (index === 1) {
      return req(
        `nt-lev.${axis}.occupied`,
        axis === 'width'
          ? 'Bordas livres: só a largura da região ocupada, não três faixas do cômodo.'
          : 'Topo livre: altura da intervenção, não três alturas piso-teto.'
      );
    }
    return recommended(
      `nt-lev.${axis}.extra`,
      axis === 'width'
        ? 'Faixa extra. Bordas livres não exigem três larguras.'
        : 'Posição extra. Topo livre não exige três alturas integrais.'
    );
  }
  return confirm(
    `nt-lev.${axis}.unknown`,
    axis === 'width'
      ? 'Confirmar quais bordas encontram a obra antes de exigir as faixas de largura.'
      : 'Confirmar se algum componente encontra o teto antes de exigir as alturas.'
  );
}

function baseboardDecision(bb) {
  if (bb.present === 'no') return na('nt-lev.baseboard', 'Ausência de rodapé confirmada.');
  if (bb.interference === 'no')
    return na('nt-lev.baseboard', 'Ausência de interferência do rodapé confirmada.');
  if (bb.action === 'remove' || bb.action === 'later') {
    return confirm(
      'nt-lev.baseboard',
      'Remoção planejada não é remoção executada. Conferir o rodapé antes da instalação.'
    );
  }
  const keep =
    triAnd([
      bb.present === 'yes' ? 'true' : bb.present === 'no' ? 'false' : 'unknown',
      bb.action === 'keep' ? 'true' : 'unknown',
      bb.interference === 'yes' ? 'true' : bb.interference === 'no' ? 'false' : 'unknown',
    ]) === 'true';
  if (keep)
    return req('nt-lev.baseboard', 'O rodapé permanece e interfere no componente.', {
      catalog: 'conditional',
    });
  return confirm('nt-lev.baseboard', 'Confirmar se o rodapé permanece e interfere.');
}

function finiteRecordedMm(measure) {
  return Boolean(
    measure &&
    !measure.notApplicable &&
    measure.status !== 'absent' &&
    !measure.needsRecollect &&
    measure.status === 'ok' &&
    typeof measure.asBuiltMm === 'number' &&
    Number.isFinite(measure.asBuiltMm)
  );
}

function projectMeasureKey(id, field) {
  return `target_${id}::${field}`;
}

function recordedMeasure(measures, id, field) {
  if (!measures || !id) return undefined;
  return measures[projectMeasureKey(id, field)] ?? measures[`target_${id}_${field}`];
}

export function effectiveElectricalCount(project) {
  const ctx = normalizeIntervention(project?.intervention);
  if (ctx?.electrical !== 'yes') return 0;
  const raw = Number(project?.electricalCount);
  if (Number.isFinite(raw) && raw >= 1) return Math.min(12, Math.floor(raw));
  return 1;
}

export function electricalFieldKeys(index = 1) {
  const i = Math.max(1, Math.min(12, Math.floor(Number(index) || 1)));
  const prefix = i === 1 ? 'electrical' : `electrical_${i}`;
  return {
    index: i,
    position: `${prefix}_position`,
    height: `${prefix}_height`,
    function: `${prefix}_function`,
    plate: `${prefix}_plate`,
    plateHeight: `${prefix}_plate_height`,
  };
}

export function recordedElectricalHeightMm(index, position, height) {
  if (height != null) return finiteRecordedMm(height) ? height.asBuiltMm : null;
  return index === 1 &&
    typeof position?.stationMm === 'number' &&
    Number.isFinite(position.stationMm)
    ? position.stationMm
    : null;
}

function electricalCollectionRecorded(project, measures, count = 1) {
  const id = project?.id;
  if (!id || !measures) return false;
  const total = Math.max(1, Math.min(12, Math.floor(Number(count) || 1)));
  for (let i = 1; i <= total; i++) {
    const keys = electricalFieldKeys(i);
    const position = recordedMeasure(measures, id, keys.position);
    const heightEntry = recordedMeasure(measures, id, keys.height);
    if (!finiteRecordedMm(position) || recordedElectricalHeightMm(i, position, heightEntry) == null)
      return false;
  }
  return true;
}

function checkStale(project, key, measures) {
  const intervention = project?.intervention;
  const ids = intervention?.staleChecks || [];
  const surface = key === 'surface_regularity' || String(key).startsWith('flatness_');
  const listed = ids.includes(key) || (surface && ids.includes('surface_regularity'));
  if (!listed) return false;
  const at = intervention?.staleAt || '';
  const entry = recordedMeasure(measures, project.id, key);
  const atMs = typeof at === 'string' ? Date.parse(at) : NaN;
  const updMs = typeof entry?.updatedAt === 'string' ? Date.parse(entry.updatedAt) : NaN;
  if (Number.isFinite(updMs) && Number.isFinite(atMs) && updMs > atMs) return false;
  if (!Number.isFinite(updMs) || !Number.isFinite(atMs)) {
    if (entry?.updatedAt && at && String(entry.updatedAt) > at) return false;
  }
  return true;
}

/**
 * @param {{ kind?: string, id?: string, intervention?: object }|null|undefined} project
 * @param {Record<string, any>|null} [measures]
 */
export function evaluateIntervention(project, measures = null) {
  const adaptive = project?.kind === 'wall' || project?.kind === 'niche';
  if (!adaptive) {
    return {
      adaptive: false,
      decisions: {},
      scopeDefined: true,
      allowsTechnicalConclusion: true,
      fabricationRelease: false,
      scopeQuestion: null,
      staleChecks: [],
    };
  }
  const ctx = /** @type {NonNullable<ReturnType<typeof normalizeIntervention>>} */ (
    normalizeIntervention(project.intervention) || normalizeIntervention({})
  );
  const parts = relevantComponents(ctx);
  const sides = meetingState(parts, (c) => [c.edges.left, c.edges.right]);
  const top = meetingState(parts, (c) => [c.edges.top]);
  const support = supportState(parts);
  const cavity = ctx.placement === 'cavity' || ctx.placement === 'mixed';
  const overlay = ctx.placement === 'overlay' || ctx.placement === 'mixed';
  /** @type {Record<string, ReturnType<typeof decision>>} */
  const decisions = {};

  if (ctx.placement === 'unknown') {
    decisions.placement = confirm(
      'nt-lev.placement',
      'Onde a intervenção será instalada? À frente da parede, dentro de um vão, ou uma combinação. Nichos do móvel não respondem esta pergunta.'
    );
  }

  for (const [axis, count] of /** @type {const} */ ([
    ['width', 3],
    ['height', 3],
  ])) {
    const state = axis === 'width' ? sides : top;
    for (let i = 1; i <= count; i++) decisions[`${axis}_${i}`] = bandDecision(state, i, axis);
  }

  if (project.kind === 'niche') {
    for (let i = 1; i <= 3; i++) {
      if (i === 3) {
        decisions.depth_3 = bonus(
          'nt-lev.depth.station3',
          'Terceira profundidade livre (bônus). Não entra no obrigatório.'
        );
      } else if (cavity) {
        decisions[`depth_${i}`] = req(
          'nt-lev.depth',
          'Vão confirmado: profundidade livre nesta posição.'
        );
      } else if (ctx.placement === 'overlay') {
        decisions[`depth_${i}`] = na(
          'nt-lev.depth',
          'Sobreposição sem cavidade: profundidade livre de vão não se aplica.'
        );
      } else {
        decisions[`depth_${i}`] = confirm(
          'nt-lev.depth',
          'Confirmar se existe cavidade antes de exigir profundidade livre.'
        );
      }
    }
  }

  const surfaceCritical = ['glue', 'direct_fix', 'precut'].includes(ctx.installMethod);
  const gridReason =
    ctx.installMethod === 'glue'
      ? 'Etapa opcional de refinamento: em colagem direta, detalhar a superfície reduz risco de descolamento (grade 3×3 também opcional).'
      : surfaceCritical
        ? 'Etapa opcional de refinamento: em fixação direta ou contorno pré-cortado, conferir a regularidade da superfície auxilia o ajuste (grade 3×3 bônus).'
        : 'Etapa opcional de refinamento: regularidade da área e grade 3×3 permanecem complementares e não bloqueiam o levantamento.';
  decisions.surface_regularity = optional('nt-lev.surface', gridReason, {
    progressGroup: 'surface',
  });
  for (let cell = 1; cell <= 9; cell++) {
    decisions[`flatness_${cell}`] = bonus('nt-lev.flatness', gridReason, {
      progressGroup: 'surface',
    });
  }

  for (const band of ['lower', 'upper']) {
    for (const side of ['left', 'center', 'right']) {
      const key = `back_depth_${band}_${side}`;
      if (cavity) {
        decisions[key] = req(
          'nt-lev.back_depth',
          'Vão arquitetônico confirmado: profundidade de fundo nesta estação.'
        );
      } else if (ctx.placement === 'overlay') {
        decisions[key] = na(
          'nt-lev.back_depth',
          'Parede sobreposta sem cavidade. Profundidade de vão não se aplica. Nichos do móvel não ativam esta medida.'
        );
      } else {
        decisions[key] = confirm(
          'nt-lev.back_depth',
          'Confirmar se a intervenção entra num vão. Nichos do móvel não ativam profundidade de fundo.'
        );
      }
    }
  }

  decisions.diagonal_a = optional(
    'nt-lev.diagonal',
    'Etapa opcional de refinamento de esquadro. Diagonais iguais não aprovam esquadro isoladamente e ausência não bloqueia.'
  );
  decisions.diagonal_b = optional(
    'nt-lev.diagonal',
    'Etapa opcional de refinamento de esquadro. Use os mesmos limites da outra diagonal.'
  );
  const hasTightEdge = parts.some((c) =>
    [c.edges.left, c.edges.right, c.edges.top, c.edges.base].includes('fit')
  );
  const hasColumn = parts.some((c) => c.role === 'column');
  const plumbCritical = cavity || hasTightEdge || hasColumn || ctx.installMethod === 'precut';
  decisions.plumb = optional(
    'nt-lev.plumb',
    plumbCritical
      ? 'Etapa opcional de refinamento vertical (útil em vão, encaixe justo, coluna ou peça pré-cortada; informativa e não bloqueante).'
      : 'Etapa opcional de refinamento de prumo, informativa e não bloqueante.'
  );

  const board = baseboardDecision(ctx.baseboard);
  decisions.baseboard_height = board;
  decisions.baseboard_depth = { ...board, ruleId: 'nt-lev.baseboard' };

  const hasDeepComponent = parts.some(
    (c) => c.role === 'low_cabinet' || c.role === 'column' || c.role === 'other'
  );
  if (ctx.placement === 'unknown') {
    decisions.clearance_front = confirm(
      'nt-lev.clearance',
      'Confirmar se o móvel avança no ambiente antes de exigir o espaço à frente.'
    );
  } else if (overlay && hasDeepComponent) {
    decisions.clearance_front = req(
      'nt-lev.clearance',
      'Móvel profundo que avança no ambiente: distância até o obstáculo que limita o uso (ou N/A se livre).',
      { allowNa: true }
    );
  } else {
    decisions.clearance_front = recommended(
      'nt-lev.clearance',
      ctx.placement === 'cavity'
        ? 'Vão interno: o espaço à frente fica recomendável, não obrigatório.'
        : 'Painel/revestimento esbelto sem volume profundo: espaço à frente fica recomendável, não obrigatório.'
    );
  }

  const onlyFlatPanels = parts.length > 0 && parts.every((c) => c.role === 'panel');
  decisions.support_level = optional(
    'nt-lev.support',
    support === 'wall'
      ? 'Etapa opcional de refinamento do nível dos apoios (nenhum componente confirmado no piso).'
      : support === 'floor' && onlyFlatPanels
        ? 'Etapa opcional de refinamento: variação vertical já coberta pelas alturas; nível dianteiro/traseiro é complementar.'
        : 'Etapa opcional de refinamento do nível nos apoios previstos no piso.'
  );

  const electricalReason =
    'Há pontos afetados: registrar posição horizontal (X) e altura do piso ao centro (Y) de cada ponto (função é recomendável; largura/altura do espelho são bônus).';
  if (ctx.electrical === 'unknown') {
    decisions.electrical_points = confirm(
      'nt-lev.electrical',
      'Confirmar se há pontos elétricos afetados. Não concluir pela aparência da foto.'
    );
  } else if (ctx.electrical === 'no') {
    decisions.electrical_points = na(
      'nt-lev.electrical',
      'Sem pontos elétricos afetados, confirmado.'
    );
  } else {
    const elecCount = effectiveElectricalCount(project);
    const recorded = electricalCollectionRecorded(project, measures, elecCount);
    decisions.electrical_points = decision({
      ruleId: 'nt-lev.electrical',
      catalogRequirement: 'conditional',
      resolvedRequirement: 'required',
      required: false,
      countsInProgress: false,
      blocksConclusion: !recorded,
      blocksNa: !recorded,
      reason: recorded
        ? 'Posição horizontal (X) e altura (Y) dos pontos afetados registradas.'
        : electricalReason,
    });
    for (let i = 1; i <= elecCount; i++) {
      const keys = electricalFieldKeys(i);
      decisions[keys.position] = req(
        'nt-lev.electrical.position',
        'Posição horizontal (X) do ponto: distância do limite esquerdo até o centro.'
      );
      decisions[keys.height] = req(
        'nt-lev.electrical.height',
        'Altura vertical (Y) do ponto: distância do chão (piso acabado) até o centro.'
      );
      decisions[keys.plate] = bonus(
        'nt-lev.electrical.plate',
        'Largura do espelho (bônus): medida quando o recorte depender do espelho existente. Zero registrado não é ausência.'
      );
      decisions[keys.plateHeight] = bonus(
        'nt-lev.electrical.plate_height',
        'Altura do espelho (bônus): medida quando o recorte depender do espelho existente.'
      );
      decisions[keys.function] = recommended(
        'nt-lev.electrical.function',
        'Função conhecida ou não identificada (recomendável para diferenciar energia, TV/dados, passa-cabo ou interruptor).'
      );
    }
  }

  for (const [key, row] of Object.entries(decisions)) {
    row.stale = checkStale(project, key, measures);
  }
  const staleChecks = Object.entries(decisions)
    .filter(([, row]) => row.stale)
    .map(([key]) => key);
  const blocking = Object.values(decisions).some((row) => row.blocksConclusion && !row.dispensed);
  const scopeDefined = ctx.placement !== 'unknown' && !blocking;
  const allowsTechnicalConclusion = scopeDefined && staleChecks.length === 0;
  let scopeQuestion = null;
  if (ctx.placement === 'unknown') scopeQuestion = decisions.placement.reason;
  else if (sides === 'unknown') scopeQuestion = decisions.width_1.reason;
  else if (top === 'unknown') scopeQuestion = decisions.height_1.reason;
  else if (decisions.baseboard_height.resolvedRequirement === 'confirm')
    scopeQuestion = decisions.baseboard_height.reason;
  else if (decisions.electrical_points.blocksConclusion)
    scopeQuestion = decisions.electrical_points.reason;

  return {
    adaptive: true,
    decisions,
    scopeDefined,
    allowsTechnicalConclusion,
    fabricationRelease: false,
    scopeQuestion,
    staleChecks,
  };
}

/** @param {Record<string, any>|null|undefined} project @param {Record<string, any>|null} [measures] */
export function stageReadiness(project, measures = null) {
  return evaluateIntervention(project, measures);
}

/** @param {Record<string, any>|null|undefined} project @param {Record<string, any>|null} [measures] @param {{ fabricationApproved?: boolean }} [opts] */
export function interventionReportLines(project, measures = null, opts = {}) {
  const ready = stageReadiness(project, measures);
  if (!ready.adaptive) return [];
  const lines = [
    opts?.fabricationApproved
      ? 'Checklist adaptativo: a conclusão vale para as regiões e os métodos registrados (liberação formal para fabricação emitida nesta revisão).'
      : 'Checklist adaptativo: a conclusão vale para as regiões e os métodos registrados. Isto não libera fabricação.',
  ];
  if (!ready.allowsTechnicalConclusion) {
    lines.push(
      ready.scopeDefined
        ? 'Há verificação desatualizada ou condição pendente. A conclusão técnica fica com ressalvas.'
        : 'Escopo parcialmente definido.'
    );
  }
  if (ready.scopeQuestion) lines.push(ready.scopeQuestion);
  return lines;
}

export function legacyDepthReuse(project, field) {
  const klass = project?.intervention?.legacyDepth?.[field];
  if (klass === 'cavity' || klass === 'surface') return { reuse: true, as: klass };
  return { reuse: false, as: klass === 'unclassified' ? 'unclassified' : null };
}

/**
 * Marca back_depth_* sem sentido físico. Não altera milímetros nem duplica ids.
 * @param {Record<string, any>} session
 */
export function classifyLegacyDepths(session) {
  if (!session || typeof session !== 'object') return session;
  const projects = Array.isArray(session.surveyProjects) ? session.surveyProjects : null;
  if (!projects) return session;
  const measures = session.measures && typeof session.measures === 'object' ? session.measures : {};
  let changed = false;
  const surveyProjects = projects.map((project) => {
    if (!project || (project.kind !== 'wall' && project.kind !== 'niche')) return project;
    const prev =
      project.intervention && typeof project.intervention === 'object' ? project.intervention : {};
    const legacy = {
      ...(prev.legacyDepth && typeof prev.legacyDepth === 'object' ? prev.legacyDepth : {}),
    };
    let local = false;
    const prefixes = [`target_${project.id}::`, `target_${project.id}_`];
    for (const key of Object.keys(measures)) {
      const prefix = prefixes.find((item) => key.startsWith(item));
      if (!prefix) continue;
      const field = key.slice(prefix.length);
      if (!LEGACY_DEPTH.test(field)) continue;
      if (
        legacy[field] === 'unclassified' ||
        legacy[field] === 'cavity' ||
        legacy[field] === 'surface'
      )
        continue;
      if (prev.placement === 'cavity' || prev.placement === 'mixed') legacy[field] = 'cavity';
      else if (prev.placement === 'overlay' && prev.depthMeaning === 'surface')
        legacy[field] = 'surface';
      else legacy[field] = 'unclassified';
      local = true;
    }
    if (!local) return project;
    changed = true;
    return { ...project, intervention: { ...prev, legacyDepth: legacy } };
  });
  if (!changed) return session;
  return { ...session, surveyProjects };
}

export function withStaleChecks(session, ids, frameId = '') {
  if (!session || !Array.isArray(session.surveyProjects)) return session;
  const incoming = (Array.isArray(ids) ? ids : []).filter(
    (id) => typeof id === 'string' && id.length > 0 && id.length < 80
  );
  if (!incoming.length && !frameId) return session;
  let changed = false;
  const stamp = new Date().toISOString();
  const surveyProjects = session.surveyProjects.map((project) => {
    if (!project?.intervention) return project;
    if (project.kind !== 'wall' && project.kind !== 'niche') return project;
    const prev = Array.isArray(project.intervention.staleChecks)
      ? project.intervention.staleChecks
      : [];
    const staleChecks = [...new Set([...prev, ...incoming])];
    const referenceFrameId = frameId || project.intervention.referenceFrameId || '';
    const sameFrame = referenceFrameId === (project.intervention.referenceFrameId || '');
    if (!incoming.length && sameFrame) return project;
    changed = true;
    return {
      ...project,
      intervention: { ...project.intervention, staleChecks, staleAt: stamp, referenceFrameId },
    };
  });
  if (!changed) return session;
  return { ...session, surveyProjects };
}

/**
 * Presets rápidos de contexto para parede/nicho (1 toque, sem inventar milímetros).
 */
export const INTERVENTION_PRESETS = Object.freeze([
  {
    id: 'tv_panel',
    label: 'Painel / revestimento MDF + TV',
    hint: 'Sobreposto com estrutura regulável, pontos elétricos ativos, acima do rodapé.',
    controls: {
      placement: 'overlay',
      role: 'panel',
      sides: 'near',
      top: 'near',
      support: 'wall',
      installMethod: 'adjustable',
      electrical: 'yes',
      baseboardPresent: 'yes',
      baseboardAction: 'keep',
      baseboardInterference: 'no',
    },
  },
  {
    id: 'tv_panel_baseboard',
    label: 'Painel MDF piso-teto (recorta rodapé)',
    hint: 'Sobreposto de parede a parede descendo sobre/recortando o rodapé existente.',
    controls: {
      placement: 'overlay',
      role: 'panel',
      sides: 'near',
      top: 'near',
      support: 'wall',
      installMethod: 'adjustable',
      electrical: 'yes',
      baseboardPresent: 'yes',
      baseboardAction: 'keep',
      baseboardInterference: 'yes',
    },
  },
  {
    id: 'floating_panel',
    label: 'Painel suspenso (bordas livres)',
    hint: 'Painel ou cabeceira flutuante longe dos cantos, teto e rodapé.',
    controls: {
      placement: 'overlay',
      role: 'panel',
      sides: 'free',
      top: 'free',
      support: 'wall',
      installMethod: 'adjustable',
      electrical: 'yes',
      baseboardPresent: 'no',
      baseboardAction: null,
      baseboardInterference: 'no',
    },
  },
  {
    id: 'wall_cabinet',
    label: 'Armário / estante no piso',
    hint: 'Móvel profundo apoiado no piso, com conferência de apoios e circulação frontal.',
    controls: {
      placement: 'overlay',
      role: 'low_cabinet',
      sides: 'near',
      top: 'fit',
      support: 'floor',
      installMethod: 'adjustable',
      electrical: 'no',
      baseboardPresent: 'yes',
      baseboardAction: 'keep',
      baseboardInterference: 'yes',
    },
  },
  {
    id: 'built_in_niche',
    label: 'Embutido em vão / nicho',
    hint: 'Móvel dentro de cavidade existente (exige profundidades de fundo e prumo).',
    controls: {
      placement: 'cavity',
      role: 'other',
      sides: 'fit',
      top: 'fit',
      support: 'floor',
      installMethod: 'site_scribe',
      electrical: 'no',
      baseboardPresent: 'no',
      baseboardAction: null,
      baseboardInterference: 'no',
    },
  },
]);

/**
 * @param {string} presetId
 */
export function presetToIntervention(presetId) {
  const found = INTERVENTION_PRESETS.find((item) => item.id === presetId);
  if (!found) return null;
  return scopeControlsToIntervention(found.controls);
}

/**
 * Controles do Escopo → contexto da intervenção.
 * A coluna até o encontro superior tem topo próprio no teto; o painel conserva o topo escolhido.
 * @param {Record<string, any>} [controls]
 */
export function scopeControlsToIntervention(controls = {}) {
  const role = oneOf(controls.role, ROLES, 'panel');
  const support = oneOf(controls.support, SUPPORTS, 'unknown');
  const sides = oneOf(controls.sides, EDGES, 'unknown');
  const top = oneOf(controls.top, EDGES, 'unknown');
  const edges = { left: sides, right: sides, top, base: 'unknown' };
  const components = [{ id: 'main', role, support, label: '', edges }];
  if (controls.column) {
    components.push({
      id: 'column',
      role: 'column',
      support,
      label: '',
      edges: { left: sides, right: sides, top: 'fit', base: 'unknown' },
    });
  }
  if (controls.shelves) {
    components.push({
      id: 'shelves',
      role: 'shelves',
      support: 'wall',
      label: 'nichos do móvel',
      edges: { left: 'free', right: 'free', top: 'free', base: 'free' },
    });
  }
  return {
    placement: oneOf(controls.placement, PLACEMENTS, 'unknown'),
    installMethod: oneOf(controls.installMethod, INSTALLS, 'unknown'),
    electrical: oneOf(controls.electrical, TRIS, 'unknown'),
    components,
    baseboard: {
      present: oneOf(controls.baseboardPresent, TRIS, 'unknown'),
      action: ACTIONS.includes(controls.baseboardAction) ? controls.baseboardAction : null,
      interference: oneOf(controls.baseboardInterference, TRIS, 'unknown'),
    },
  };
}

export function separateReferenceFrame(session) {
  const frameId = `frame_${Date.now().toString(36)}`;
  return withStaleChecks(session, DATUM_CHECK_IDS, frameId);
}

/**
 * Mapeia o nível resolvido para as 5 classes canônicas de aplicabilidade (§17.3):
 * - mandatory (Obrigatória)
 * - recommended (Recomendada)
 * - conditional (Condicional)
 * - optional (Opcional)
 * - not_applicable (Não aplicável)
 * @param {Record<string, any>|null|undefined} step
 */
export function resolveApplicabilityClass(step) {
  if (isAlwaysOptionalRefinementId(step?.id)) {
    return {
      classification: 'optional',
      labelPtBr: 'Opcional',
      justification:
        step?.reason || 'Etapa complementar opcional de refinamento geométrico (não bloqueante).',
      activationRule: step?.ruleId || 'optional_refinement',
    };
  }
  if (step?.dispensed || step?.resolvedRequirement === 'not_applicable') {
    return {
      classification: 'not_applicable',
      labelPtBr: 'Não aplicável',
      justification: step?.reason || 'Medida dispensada para esta tipologia de intervenção.',
      activationRule: step?.ruleId || 'context_dispensed',
    };
  }
  if (step?.resolvedRequirement === 'confirm') {
    return {
      classification: 'conditional',
      labelPtBr: 'Condicional',
      justification: step?.reason || 'Depende da confirmação de condição física ou construtiva.',
      activationRule: step?.ruleId || 'pending_condition_confirmation',
    };
  }
  if (step?.required === true || step?.resolvedRequirement === 'required') {
    return {
      classification: 'mandatory',
      labelPtBr: 'Obrigatória',
      justification: step?.reason || 'Medida obrigatória para caracterizar a intervenção.',
      activationRule: step?.ruleId || 'mandatory_for_scope',
    };
  }
  if (
    step?.resolvedRequirement === 'optional' ||
    step?.collectionTier === 'optional' ||
    step?.resolvedRequirement === 'bonus' ||
    step?.collectionTier === 'bonus'
  ) {
    return {
      classification: 'optional',
      labelPtBr: 'Opcional',
      justification: step?.reason || 'Amostragem complementar para maior densidade geométrica.',
      activationRule: step?.ruleId || 'optional_refinement',
    };
  }
  return {
    classification: 'recommended',
    labelPtBr: 'Recomendada',
    justification: step?.reason || 'Recomendada para reduzir risco técnico na revisão.',
    activationRule: step?.ruleId || 'recommended_verification',
  };
}

/**
 * Avalia equivalência rastreável entre métodos de superfície (§17.5):
 * Quando >= 3 pontos da malha 3×3 (`flatness_1..9`) foram coletados com validade,
 * a irregularidade superficial pode reaproveitar a observação sem duplicar coleta.
 * @param {Record<string, any>|null|undefined} project
 * @param {Record<string, any>|null|undefined} measures
 */
export function evaluateSurfaceObservationReuse(project, measures) {
  if (!project?.id || !measures) return { canReuse: false, sourceIds: [], peakToPeakMm: null };
  const sourceIds = [];
  const values = [];
  for (let i = 1; i <= 9; i++) {
    const id = projectMeasureKey(project.id, `flatness_${i}`);
    const m = recordedMeasure(measures, project.id, `flatness_${i}`);
    if (finiteRecordedMm(m)) {
      sourceIds.push(id);
      values.push(m.asBuiltMm);
    }
  }
  if (values.length < 3) return { canReuse: false, sourceIds, peakToPeakMm: null };
  const peak = Math.round((Math.max(...values) - Math.min(...values)) * 10) / 10;
  return {
    canReuse: true,
    sourceIds,
    measuredPoints: values.length,
    peakToPeakMm: peak,
    provenanceNote: `Reaproveitado de ${values.length}/9 pontos medidos na malha de planicidade (amplitude ${peak} mm).`,
  };
}

/**
 * Classificação canônica em níveis de coleta (+ estados condicionais).
 * @param {Record<string, any>|null|undefined} step
 * @returns {'required'|'recommended'|'optional'|'bonus'|'confirm'|'not_applicable'}
 */
export function stepCollectionTier(step) {
  if (step?.dispensed || step?.resolvedRequirement === 'not_applicable') return 'not_applicable';
  if (step?.resolvedRequirement === 'confirm') return 'confirm';
  if (step?.resolvedRequirement === 'optional' || step?.collectionTier === 'optional')
    return 'optional';
  if (step?.resolvedRequirement === 'bonus' || step?.collectionTier === 'bonus') return 'bonus';
  if (isAlwaysOptionalRefinementId(step?.id)) return 'optional';
  if (step?.required === false) return 'recommended';
  return 'required';
}

export function collectionPresentation(step, state, pendingLabel = 'Pendente') {
  if (step?.dispensed) return { kind: 'note', label: 'Dispensado' };
  if (step?.stale) return { kind: 'stale', label: 'Desatualizada' };
  if (step?.blocksNa && (state === 'absent' || state === 'na'))
    return { kind: 'missing', label: pendingLabel };
  if (state === 'ok') return { kind: 'ok', label: 'OK' };
  if (state === 'absent') return { kind: 'absent', label: 'N/A' };
  if (state === 'recollect') return { kind: 'recollect', label: 'Recoleta' };
  if (state === 'partial') return { kind: 'partial', label: 'Parcial' };
  if (step?.resolvedRequirement === 'confirm') return { kind: 'note', label: 'Confirmar' };
  if (
    step?.resolvedRequirement === 'optional' ||
    step?.collectionTier === 'optional' ||
    isAlwaysOptionalRefinementId(step?.id)
  ) {
    if (step?.resolvedRequirement === 'bonus' || step?.collectionTier === 'bonus') {
      return { kind: 'bonus', label: 'Bônus' };
    }
    return { kind: 'note', label: 'Opcional' };
  }
  if (step?.resolvedRequirement === 'bonus' || step?.collectionTier === 'bonus')
    return { kind: 'bonus', label: 'Bônus' };
  if (step?.required === false && step.emptyIsAttention === false)
    return { kind: 'note', label: 'Recomendável' };
  if (step?.required === false) return { kind: 'attention', label: 'Atenção' };
  return { kind: 'missing', label: pendingLabel };
}

/** OK e N/A contam como feito. Desatualizado e N/A crítico não contam. */
export function collectionCountsAsDone(step, state) {
  const kind = collectionPresentation(step, state).kind;
  return kind === 'ok' || kind === 'absent';
}

/**
 * Pronto para a completude de ofício.
 * `measureReady` é o veredito da medida sozinha; stale e N/A crítico prevalecem.
 * @param {Record<string, any>|null|undefined} step
 * @param {Record<string, any>|null|undefined} measure
 * @param {boolean} [measureReady]
 */
export function collectionItemReady(step, measure, measureReady = false) {
  if (step?.dispensed) return true;
  if (step?.stale) return false;
  const absent = Boolean(measure?.notApplicable || measure?.status === 'absent');
  if (step?.blocksNa && absent) return false;
  return measureReady === true;
}

export function repeatedReadingSummary(readings, criterionMm = null) {
  const valid = (Array.isArray(readings) ? readings : []).filter(
    (n) => typeof n === 'number' && Number.isFinite(n)
  );
  if (!valid.length)
    return { medianMm: null, amplitudeMm: null, approved: null, inconclusive: true };
  const sorted = [...valid].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const medianMm = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const amplitudeMm = Math.max(...valid) - Math.min(...valid);
  const approved =
    typeof criterionMm === 'number' && Number.isFinite(criterionMm)
      ? amplitudeMm <= criterionMm
      : null;
  return { medianMm, amplitudeMm, approved, inconclusive: approved == null };
}

export function fitWidthFromStations(widths) {
  const valid = (Array.isArray(widths) ? widths : []).filter(
    (n) => typeof n === 'number' && Number.isFinite(n)
  );
  if (!valid.length) return { minObservedMm: null, averagedMm: null };
  return {
    minObservedMm: Math.min(...valid),
    averagedMm: null,
    reason: 'Posições diferentes não viram média de encaixe.',
  };
}

export function sampledWidthEnvelope(input) {
  const samples = Array.isArray(input?.samples) ? input.samples : [];
  if (!samples.length) return { ok: false, minObservedMm: null, envelopeMm: null };
  const widths = samples
    .map((s) =>
      Number.isFinite(s.widthMm)
        ? s.widthMm
        : Number.isFinite(s.leftMm) && Number.isFinite(s.rightMm)
          ? s.rightMm - s.leftMm
          : null
    )
    .filter((n) => Number.isFinite(n));
  const minObservedMm = widths.length ? Math.min(...widths) : null;
  const coords = samples.every((s) => Number.isFinite(s.leftMm) && Number.isFinite(s.rightMm));
  if (!coords) return { ok: false, minObservedMm, envelopeMm: null };
  const envelopeMm =
    Math.min(...samples.map((s) => s.rightMm)) - Math.max(...samples.map((s) => s.leftMm));
  return { ok: true, minObservedMm, envelopeMm };
}

/** @param {{ obstacleMm?: any, closedProjectionMm?: any, openProjectionMm?: any }} [opts] */
export function circulationClearance({ obstacleMm, closedProjectionMm, openProjectionMm } = {}) {
  if (![obstacleMm, closedProjectionMm, openProjectionMm].every((n) => Number.isFinite(n))) {
    return { ok: false, closedMm: null, openMm: null, countedProjectionTwice: false };
  }
  return {
    ok: true,
    closedMm: obstacleMm - closedProjectionMm,
    openMm: obstacleMm - openProjectionMm,
    countedProjectionTwice: false,
  };
}

/** @param {{ aMm?: any, bMm?: any }} [opts] */
export function diagonalSquareVerdict({ aMm, bMm } = {}) {
  const equal = Number.isFinite(aMm) && Number.isFinite(bMm) && aMm === bMm;
  return {
    equal,
    approvesSquare: false,
    reason: 'Diagonais iguais não aprovam esquadro de um quadrilátero.',
  };
}

export function zSpanVerdict(zValues) {
  const values = (Array.isArray(zValues) ? zValues : []).filter((n) => Number.isFinite(n));
  if (values.length < 2) return { spanMm: null, labeledFlatness: false, inconclusive: true };
  return {
    spanMm: Math.max(...values) - Math.min(...values),
    labeledFlatness: false,
    inconclusive: false,
    reason: 'Variação de afastamento pode incluir inclinação. Não é planicidade.',
  };
}

/** @param {{ zTopMm?: any, zBottomMm?: any, verticalMm?: any, reference?: any }} [opts] */
export function plumbVerdict({ zTopMm, zBottomMm, verticalMm, reference } = {}) {
  if (
    !Number.isFinite(verticalMm) ||
    verticalMm <= 0 ||
    !reference ||
    !Number.isFinite(zTopMm) ||
    !Number.isFinite(zBottomMm)
  ) {
    return { inconclusive: true, ok: false, deltaMm: null };
  }
  const deltaMm = zTopMm - zBottomMm;
  return {
    inconclusive: false,
    ok: false,
    deltaMm,
    mmPerM: (1000 * deltaMm) / verticalMm,
    approved: null,
  };
}

export function materialLoadVerdict(material) {
  return {
    material: typeof material === 'string' ? material : null,
    infersCapacity: false,
    infersFastener: false,
    reason: 'A categoria do material não define carga nem fixador.',
  };
}

export function toleranceVerdict(valueMm, criterionMm) {
  if (typeof valueMm !== 'number' || !Number.isFinite(valueMm)) {
    return { recorded: false, inconclusive: true, approved: null, valueMm: null };
  }
  if (typeof criterionMm !== 'number' || !Number.isFinite(criterionMm)) {
    return { recorded: true, inconclusive: true, approved: null, valueMm };
  }
  return {
    recorded: true,
    inconclusive: false,
    approved: Math.abs(valueMm) <= criterionMm,
    valueMm,
  };
}

/** @param {{ currentMm?: any, floorRiseMm?: any, ceilingDropMm?: any }} [opts] */
export function predictedOpeningHeight({ currentMm, floorRiseMm, ceilingDropMm } = {}) {
  const current = Number.isFinite(currentMm) ? currentMm : null;
  if (![currentMm, floorRiseMm, ceilingDropMm].every((n) => Number.isFinite(n))) {
    return { currentMm: current, predictedMm: null, separate: true };
  }
  return {
    currentMm,
    predictedMm: currentMm - floorRiseMm - ceilingDropMm,
    separate: true,
  };
}

export function imageUvToMm() {
  return {
    mm: null,
    reason: 'Coordenadas de imagem não viram milímetros sem calibração e método próprios.',
  };
}

export function swingCollisionVerdict() {
  return {
    approved: false,
    reason: 'A distância frontal não aprova ausência de colisão de uma porta de giro.',
  };
}

export function deviationRecordStatus(value) {
  if (value == null) return 'unrecorded';
  if (value === 0) return 'recorded_zero';
  return 'recorded';
}

/** @param {Record<string, any>} [facts] */
export function exportInterventionChecks(facts = {}) {
  const f = facts && typeof facts === 'object' ? facts : {};
  return {
    repeated: repeatedReadingSummary(f.repeatedMm, f.repeatedCriterionMm),
    stations: fitWidthFromStations(f.stationWidthsMm),
    envelope: sampledWidthEnvelope(f.envelope),
    circulation: circulationClearance(f.circulation || {}),
    diagonals: diagonalSquareVerdict(f.diagonals || {}),
    flatness: zSpanVerdict(f.zMm),
    plumb: plumbVerdict(f.plumb || {}),
    material: materialLoadVerdict(f.material),
    tolerance: toleranceVerdict(f.observedMm, f.toleranceCriterionMm),
    futureHeight: predictedOpeningHeight(f.futureHeight || {}),
    image: imageUvToMm(),
    swing: swingCollisionVerdict(),
    deviation: {
      missing: deviationRecordStatus(null),
      zero: deviationRecordStatus(0),
    },
    fabricationRelease: false,
    leastSquaresFlatness: false,
  };
}
