// @ts-check
/**
 * Parser da análise IA + merge no SurveyScope (omite grupos ausentes).
 * Funções puras — testáveis sem rede.
 */

import {
  MODULE_IDS,
  COUNTABLE_KINDS,
  createSurveyScope,
  normalizeSurveyScope,
  clampQty,
  PROFILES,
} from './profiles.js';
import { buildAiElementToModule, buildAiElementToQty } from './elementCatalog.js';
import { invalidateFrozenDocument } from './documentState.js';

/**
 * @typedef {{
 *   present: boolean,
 *   count?: number,
 *   notes?: string,
 * }} ElementHint
 * @typedef {{
 *   summary?: string,
 *   confidence?: number,
 *   elements?: Record<string, ElementHint>,
 *   omitModules?: string[],
 *   suggestedProfileId?: string|null,
 * }} ScopeAnalysis
 */

/**
 * Mapeia chave de elemento da análise → módulo do app.
 * wall/width → core não têm ElementTypeSpec próprio (não são um dos 13 tipos
 * do catálogo — ver brief F2 resolução 26), por isso ficam hardcoded aqui;
 * os demais 14 vêm de elementCatalog.js's buildAiElementToModule().
 */
export const ELEMENT_TO_MODULE = {
  wall: 'core',
  width: 'core',
  ...buildAiElementToModule(),
};

/**
 * Mapeia elemento → chave de quantity (COUNTABLE_KINDS). wall/width
 * hardcoded pelo mesmo motivo de ELEMENT_TO_MODULE acima; os demais 13 vêm
 * de elementCatalog.js's buildAiElementToQty() (baseboard fica de fora —
 * excludeFromAiQty, assimetria pré-existente preservada).
 */
export const ELEMENT_TO_QTY = {
  wall: 'wall',
  width: 'width',
  ...buildAiElementToQty(),
};

/**
 * Valida JSON puro do modelo; recusa texto livre e fences.
 * @param {string} text
 * @returns {unknown}
 */
export function extractJsonObject(text) {
  const raw = String(text || '').trim();
  if (!raw) throw new Error('Resposta de análise vazia.');
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('Resposta IA inválida: esperado somente JSON, sem texto ou markdown.');
  }
}

// The same schema is sent to the provider and enforced here before any proposal
// reaches the manual acceptance path. Unknown fields (including mm/IDs) fail closed.
export const SCOPE_ANALYSIS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['summary', 'confidence', 'elements', 'omitModules', 'suggestedProfileId'],
  properties: {
    summary: { type: 'string', maxLength: 1000 },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
    elements: {
      type: 'object',
      additionalProperties: false,
      properties: Object.fromEntries(
        Object.keys(ELEMENT_TO_MODULE).map((key) => [
          key,
          {
            type: 'object',
            additionalProperties: false,
            required: ['present', 'count', 'notes'],
            properties: {
              present: { type: 'boolean' },
              count: {
                type: 'integer',
                minimum: 0,
                maximum: COUNTABLE_KINDS[ELEMENT_TO_QTY[key]]?.max || 6,
              },
              notes: { type: 'string', maxLength: 1000 },
            },
          },
        ])
      ),
    },
    omitModules: {
      type: 'array',
      maxItems: MODULE_IDS.length,
      items: { type: 'string', enum: MODULE_IDS },
    },
    suggestedProfileId: {
      type: ['string', 'null'],
      enum: [null, ...Object.keys(PROFILES).filter((key) => key !== 'essential')],
    },
  },
};

export function validateScopeAnalysis(value) {
  const check = (v, schema, path) => {
    const fail = () => {
      throw new Error(`Contrato da análise IA inválido: ${path}`);
    };
    if (schema.enum && !schema.enum.includes(v)) fail();
    const types = [].concat(schema.type);
    const kind = v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v;
    if (!(types.includes(kind) || (types.includes('integer') && Number.isSafeInteger(v)))) fail();
    if (kind === 'number' && (!Number.isFinite(v) || v < schema.minimum || v > schema.maximum))
      fail();
    if (kind === 'string' && v.length > schema.maxLength) fail();
    if (kind === 'array') {
      if (v.length > schema.maxItems) fail();
      v.forEach((item, i) => check(item, schema.items, `${path}[${i}]`));
    }
    if (kind === 'object') {
      if (schema.required?.some((key) => !Object.hasOwn(v, key))) fail();
      for (const key of Object.keys(v)) {
        if (!Object.hasOwn(schema.properties, key)) fail();
        check(v[key], schema.properties[key], `${path}.${key}`);
      }
    }
  };
  check(value, SCOPE_ANALYSIS_SCHEMA, 'analysis');
  return value;
}

/**
 * Normaliza resposta do modelo para ScopeAnalysis estável.
 * @param {unknown} raw
 * @returns {ScopeAnalysis}
 */
export function normalizeScopeAnalysis(raw) {
  const o = raw && typeof raw === 'object' ? /** @type {Record<string, unknown>} */ (raw) : {};
  /** @type {Record<string, ElementHint>} */
  const elements = {};
  const src =
    o.elements && typeof o.elements === 'object'
      ? /** @type {Record<string, unknown>} */ (o.elements)
      : {};
  // Evidence-based: only keys the model returned with usable evidence.
  // - present:true / present:false only when STRICTLY boolean (or "true"/"false" strings)
  // - present omitted + count>0 → treat as present (qty update / force on)
  // - present omitted + no positive count → skip (do NOT Boolean(undefined)→forceOff)
  for (const key of Object.keys(ELEMENT_TO_MODULE)) {
    const e = src[key];
    if (!e || typeof e !== 'object') continue;
    const rec = /** @type {Record<string, unknown>} */ (e);
    const rawPresent = rec.present;
    /** @type {boolean|null} */
    let present;
    if (rawPresent === true || rawPresent === 'true') present = true;
    else if (rawPresent === false || rawPresent === 'false') present = false;
    else {
      // present field omitted/ambiguous — only positive count is positive evidence
      const c = Number(rec.count);
      if (Number.isFinite(c) && c > 0) present = true;
      else continue; // incomplete element object: no forceOn/forceOff
    }
    let count = Number(rec.count);
    if (!Number.isFinite(count) || count < 0) count = present ? 1 : 0;
    elements[key] = {
      present,
      count: Math.floor(count),
      notes: typeof rec.notes === 'string' ? rec.notes : '',
    };
  }
  // Core remains enabled by the manual scope; a photograph cannot fabricate a wall count.
  // Only explicit omitModules — do NOT invent omit list from missing element keys.
  const omitModules = Array.isArray(o.omitModules)
    ? o.omitModules.filter((x) => typeof x === 'string')
    : [];

  let suggestedProfileId = o.suggestedProfileId;
  if (suggestedProfileId != null && typeof suggestedProfileId === 'string') {
    if (!PROFILES[suggestedProfileId]) suggestedProfileId = null;
  } else {
    suggestedProfileId = null;
  }

  const confidence = Number(o.confidence);
  return {
    summary: typeof o.summary === 'string' ? o.summary : '',
    confidence: Number.isFinite(confidence) ? Math.min(1, Math.max(0, confidence)) : 0.5,
    elements,
    omitModules: [...new Set(omitModules)],
    suggestedProfileId: typeof suggestedProfileId === 'string' ? suggestedProfileId : null,
  };
}

/**
 * Parse texto do chat de análise.
 * @param {string} text
 * @returns {ScopeAnalysis & { source: 'ai', accepted: boolean }}
 */
export function parseAnalysisResponse(text) {
  return {
    ...normalizeScopeAnalysis(validateScopeAnalysis(extractJsonObject(text))),
    source: 'ai',
    accepted: false,
  };
}

/**
 * Texto para o campo “Descrição básica” a partir da análise IA (só string; sem mm inventados).
 * Preferência: summary em português; se vazio, monta frase curta dos elementos presentes.
 * @param {ScopeAnalysis|null|undefined} analysis
 * @param {{ maxLen?: number }} [opts]
 * @returns {string}
 */
export function descriptionFromAnalysis(analysis, opts = {}) {
  const maxLen = typeof opts.maxLen === 'number' && opts.maxLen > 20 ? opts.maxLen : 280;
  const a = analysis ? normalizeScopeAnalysis(analysis) : { summary: '', elements: {} };
  let text = String(a.summary || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!text && a.elements && typeof a.elements === 'object') {
    /** @type {string[]} */
    const bits = [];
    const els = a.elements;
    const doors = els.door?.present ? els.door.count || 1 : 0;
    const windows = els.window?.present ? els.window.count || 1 : 0;
    if (els.fridge?.present) bits.push('geladeira');
    if (els.stove?.present) bits.push('fogão');
    if (els.sink?.present) bits.push('pia');
    if (els.counter?.present) bits.push('bancada');
    if (doors) bits.push(doors === 1 ? '1 porta' : `${doors} portas`);
    if (windows) bits.push(windows === 1 ? '1 janela' : `${windows} janelas`);
    if (bits.length) {
      text = `Ambiente com ${bits.join(', ')} (sugerido pela IA a partir das fotos).`;
    }
  }
  if (!text) return '';
  if (text.length > maxLen) return `${text.slice(0, maxLen - 1)}…`;
  return text;
}

/**
 * Aplica análise ao escopo (evidência explícita apenas).
 * - Chave omitida no JSON: não altera o módulo da base.
 * - present:false (explícito) desliga o módulo mapeado.
 * - present:true força o módulo ON (vence omit parcial).
 * - omitModules explícito desliga (exceto se present:true forçou on; core imutável).
 * - fridge e stove são módulos 1:1 com elementos fridge/stove (separados).
 * - mep = outlet OR switch (só se chaves citadas).
 * - core sempre on.
 * - omitModules legados “kitchen_appliances” desligam fridge + stove.
 *
 * @param {import('./profiles.js').SurveyScope|null|undefined} baseScope
 * @param {ScopeAnalysis} analysis
 * @param {{ applyProfile?: boolean }} [opts]
 * @returns {import('./profiles.js').SurveyScope}
 */
export function mergeAnalysisIntoScope(baseScope, analysis, opts = {}) {
  const a = normalizeScopeAnalysis(analysis);
  let profileId = baseScope?.profileId || 'generic';
  if (opts.applyProfile && a.suggestedProfileId && PROFILES[a.suggestedProfileId]) {
    profileId = a.suggestedProfileId;
  }
  const base = normalizeSurveyScope(baseScope || createSurveyScope(profileId));
  if (opts.applyProfile && a.suggestedProfileId && PROFILES[a.suggestedProfileId]) {
    Object.assign(base, normalizeSurveyScope(createSurveyScope(a.suggestedProfileId)));
  }

  /** @type {Record<string, boolean>} */
  const modules = { ...base.modules, core: true };
  const els = a.elements || {};

  /** @type {Set<string>} */
  const forceOn = new Set(['core']);
  /** @type {Set<string>} */
  const forceOff = new Set();

  for (const [el, hint] of Object.entries(els)) {
    const mod = ELEMENT_TO_MODULE[el];
    if (!mod || mod === 'core') continue;
    // mep multi-key resolved below
    if (mod === 'mep') continue;
    if (hint.present) {
      forceOn.add(mod);
      forceOff.delete(mod);
    } else {
      forceOff.add(mod);
      forceOn.delete(mod);
    }
  }

  // mep: only if outlet/switch keys were in the analysis
  if (
    Object.prototype.hasOwnProperty.call(els, 'outlet') ||
    Object.prototype.hasOwnProperty.call(els, 'switch')
  ) {
    if (els.outlet?.present || els.switch?.present) {
      forceOn.add('mep');
      forceOff.delete('mep');
    } else {
      forceOff.add('mep');
      forceOn.delete('mep');
    }
  }

  // Explicit omitModules only (legado kitchen_appliances → fridge + stove)
  for (const mid of a.omitModules || []) {
    if (mid === 'core') continue;
    if (mid === 'kitchen_appliances') {
      if (!forceOn.has('fridge')) forceOff.add('fridge');
      if (!forceOn.has('stove')) forceOff.add('stove');
      continue;
    }
    if (!forceOn.has(mid)) forceOff.add(mid);
  }

  for (const mid of forceOff) {
    if (mid !== 'core' && MODULE_IDS.includes(mid)) modules[mid] = false;
  }
  for (const mid of forceOn) {
    if (MODULE_IDS.includes(mid)) modules[mid] = true;
  }
  modules.core = true;

  // quantities: only for present elements that were stated
  /** @type {Record<string, number>} */
  const quantities = { ...base.quantities };
  for (const [el, hint] of Object.entries(els)) {
    const qk = ELEMENT_TO_QTY[el];
    if (!qk || !COUNTABLE_KINDS[qk]) continue;
    if (!hint.present) continue;
    const max = COUNTABLE_KINDS[qk].max;
    quantities[qk] = clampQty(hint.count ?? 1, max);
  }
  if (els.wall?.present) {
    quantities.wall = clampQty(Math.max(els.wall.count || 4, 1), COUNTABLE_KINDS.wall.max);
  }

  return normalizeSurveyScope({
    profileId: base.profileId,
    modules,
    quantities,
  });
}

/**
 * Aplica análise IA à sessão (módulos + quantidades) via mergeAnalysisIntoScope.
 * Não inventa mm / medidas as-built — só escopo do guia.
 * Também preenche `basicDescription` a partir do summary da análise quando vazio
 * (ou sempre se fillDescription === 'always').
 * @param {import('./session.js').Session|null|undefined} session
 * @param {ScopeAnalysis|null|undefined} analysis
 * @param {{
 *   applyProfile?: boolean,
 *   suggestedScope?: import('./profiles.js').SurveyScope|null,
 *   fillDescription?: boolean|'always'|'if_empty'|'never',
 * }} [opts]
 *   suggestedScope — se o pipeline já calculou o escopo, usa-o; senão merge da análise.
 *   fillDescription — default 'if_empty': grava summary IA se a descrição estiver vazia.
 * @returns {{
 *   session: import('./session.js').Session,
 *   before: import('./profiles.js').SurveyScope,
 *   after: import('./profiles.js').SurveyScope,
 *   diff: ReturnType<typeof diffSurveyScopes>,
 *   applied: boolean,
 *   descriptionFilled: boolean,
 *   descriptionText: string,
 * }}
 */
export function applyAnalysisToSession(session, analysis, opts = {}) {
  const baseSession =
    session && typeof session === 'object'
      ? session
      : /** @type {import('./session.js').Session} */ ({
          surveyScope: createSurveyScope('essential'),
        });
  const before = normalizeSurveyScope(baseSession.surveyScope);
  let after;
  if (opts.suggestedScope) {
    after = normalizeSurveyScope(opts.suggestedScope);
  } else if (analysis) {
    after = mergeAnalysisIntoScope(before, analysis, {
      applyProfile: Boolean(opts.applyProfile),
    });
  } else {
    after = before;
  }
  const diff = diffSurveyScopes(before, after);
  const applied =
    diff.turnedOn.length > 0 ||
    diff.turnedOff.length > 0 ||
    diff.qtyChanged.length > 0 ||
    before.profileId !== after.profileId;

  const fillMode = opts.fillDescription === undefined ? 'if_empty' : opts.fillDescription;
  const descFromAi = analysis ? descriptionFromAnalysis(analysis) : '';
  const currentDesc = String(baseSession.basicDescription || '').trim();
  let basicDescription = baseSession.basicDescription || '';
  let descriptionFilled = false;
  if (fillMode !== false && fillMode !== 'never' && descFromAi) {
    const always = fillMode === 'always' || fillMode === true;
    if (always || !currentDesc) {
      basicDescription = descFromAi;
      descriptionFilled = basicDescription !== currentDesc;
    }
  }

  const nextRaw = {
    ...baseSession,
    surveyScope: after,
    roomType: after.profileId || baseSession.roomType,
    basicDescription,
    measures: baseSession.measures,
    technicalReviewStatus: baseSession.technicalReviewStatus || 'not_done',
  };
  return {
    session: applied
      ? invalidateFrozenDocument(nextRaw, 'ai_scope_applied', { projectId: 'whole' })
      : nextRaw,
    before,
    after,
    diff,
    applied,
    descriptionFilled,
    descriptionText: descriptionFilled ? descFromAi : currentDesc,
  };
}

/**
 * Diff legível entre dois escopos (o que a IA ligou/desligou ao aplicar).
 * @param {import('./profiles.js').SurveyScope|null|undefined} before
 * @param {import('./profiles.js').SurveyScope|null|undefined} after
 * @returns {{ turnedOn: string[], turnedOff: string[], qtyChanged: string[], lines: string[] }}
 */
export function diffSurveyScopes(before, after) {
  const b = normalizeSurveyScope(before || createSurveyScope('generic'));
  const a = normalizeSurveyScope(after || createSurveyScope('generic'));
  /** @type {string[]} */
  const turnedOn = [];
  /** @type {string[]} */
  const turnedOff = [];
  /** @type {string[]} */
  const qtyChanged = [];

  for (const id of MODULE_IDS) {
    const was = Boolean(b.modules[id]);
    const now = Boolean(a.modules[id]);
    if (!was && now) turnedOn.push(id);
    if (was && !now) turnedOff.push(id);
  }
  for (const k of Object.keys(COUNTABLE_KINDS)) {
    const qb = b.quantities?.[k];
    const qa = a.quantities?.[k];
    if (qb != null && qa != null && qb !== qa) {
      qtyChanged.push(`${k}: ${qb}→${qa}`);
    } else if (qb == null && qa != null) {
      qtyChanged.push(`${k}: →${qa}`);
    }
  }

  /** @type {string[]} */
  const lines = [];
  if (b.profileId !== a.profileId) {
    lines.push(`Perfil: ${b.profileId} → ${a.profileId}`);
  }
  if (turnedOn.length) lines.push(`Ligados: ${turnedOn.join(', ')}`);
  if (turnedOff.length) lines.push(`Desligados: ${turnedOff.join(', ')}`);
  if (qtyChanged.length) lines.push(`Quantidades: ${qtyChanged.join('; ')}`);
  if (!lines.length)
    lines.push('Nenhuma mudança de módulos/quantidades em relação ao escopo atual.');
  return { turnedOn, turnedOff, qtyChanged, lines };
}

/**
 * Escopo parcial: começa do `after` sugerido pela IA e reverte para o valor
 * de `before` cada item de diff (módulo ligado/desligado, quantidade, perfil)
 * que NÃO estiver em `selected` — base do diff com checkbox por item (§10 da
 * UX spec), em vez de tudo-ou-nada.
 * @param {import('./profiles.js').SurveyScope|null|undefined} before
 * @param {import('./profiles.js').SurveyScope|null|undefined} after
 * @param {Set<string>|string[]} selected chaves: "module:<id>", "qty:<kind>", "profile"
 * @returns {import('./profiles.js').SurveyScope}
 */
export function buildPartialSuggestedScope(before, after, selected) {
  const b = normalizeSurveyScope(before || createSurveyScope('generic'));
  const a = normalizeSurveyScope(after || createSurveyScope('generic'));
  const sel = selected instanceof Set ? selected : new Set(selected || []);

  const modules = { ...a.modules };
  for (const id of MODULE_IDS) {
    const was = Boolean(b.modules[id]);
    const now = Boolean(a.modules[id]);
    if (was !== now && !sel.has(`module:${id}`)) modules[id] = was;
  }

  const quantities = { ...a.quantities };
  for (const k of Object.keys(COUNTABLE_KINDS)) {
    const qb = b.quantities?.[k];
    const qa = a.quantities?.[k];
    if (qb != null && qa != null && qb !== qa && !sel.has(`qty:${k}`)) quantities[k] = qb;
  }

  const profileId = sel.has('profile') || b.profileId === a.profileId ? a.profileId : b.profileId;

  return { profileId, modules, quantities };
}
