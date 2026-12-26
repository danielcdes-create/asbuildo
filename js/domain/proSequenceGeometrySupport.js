// @ts-check
/** @typedef {import('./proSequence.js').ProSequenceItem} ProSequenceItem */
/** @typedef {import('./proSequence.js').ProWallItem} ProWallItem */
import { publishableMeasure } from './measureAvailability.js';
import { WALL_TECHNICAL_TYPES } from './wallPosition.js';

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {ProSequenceItem[]}
 */
export function sequenceOf(session) {
  return Array.isArray(session?.proSequence) ? session.proSequence : [];
}

/**
 * Leitura as-built de um measureId, respeitando N/A e "precisa recoletar" —
 * mesmo critério de perimeter.js's listWallSlots, pra não tratar uma medida
 * marcada pra recoleta como se fosse um comprimento confiável.
 * @param {import('./session.js').Session|null|undefined} session
 * @param {string|null|undefined} measureId
 * @returns {number|null}
 */
export function resolveMm(session, measureId) {
  if (!measureId) return null;
  const measure = publishableMeasure(session, measureId);
  if (!measure) return null;
  const absent = Boolean(measure.notApplicable || measure.status === 'absent');
  if (absent || measure.needsRecollect) return null;
  return measure.asBuiltMm != null && Number.isFinite(measure.asBuiltMm) ? measure.asBuiltMm : null;
}

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @param {string|null|undefined} measureId
 * @returns {number|null}
 */
export function resolveMinMm(session, measureId) {
  if (!measureId) return null;
  const measure = publishableMeasure(session, measureId);
  if (!measure || measure.notApplicable || measure.status === 'absent' || measure.needsRecollect)
    return null;
  const caps = [
    measure.safeMm,
    measure.minMm,
    measure.asBuiltMm,
    measure.reading1,
    measure.reading2,
    measure.reading3,
  ].filter((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0);
  return caps.length ? Math.min(...caps) : null;
}

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @param {string|null|undefined} measureId
 * @returns {number|null}
 */
export function resolveMaxMm(session, measureId) {
  if (!measureId) return null;
  const measure = publishableMeasure(session, measureId);
  if (!measure || measure.notApplicable || measure.status === 'absent' || measure.needsRecollect)
    return null;
  const caps = [
    measure.maxMm,
    measure.asBuiltMm,
    measure.reading1,
    measure.reading2,
    measure.reading3,
  ].filter((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0);
  return caps.length ? Math.max(...caps) : null;
}

// ---------------------------------------------------------------------------
// Funil de integração — GuideStep-shaped objects derivados de proSequence,
// pro js/app/sessionHelpers.js's stepsForSession()/measureStepsForSession()
// concatenarem com o resto (export, progresso, checklist, auditoria) sem
// cada um desses módulos precisar saber que o Modo Profissional existe.
// ---------------------------------------------------------------------------

/** @type {Record<string, string>} */
export const OPENING_LABEL = {
  ...Object.fromEntries(
    Object.entries(WALL_TECHNICAL_TYPES).map(([key, value]) => [key, value.label])
  ),
  door: 'Porta',
  window: 'Janela',
  niche: 'Nicho',
  curtain: 'Cortina/persiana',
  sink: 'Pia/tanque',
  counter: 'Bancada',
};

/** Pé-direito padrão do ambiente — sempre ativo em modo pro, não ligado a nenhuma parede específica (fallback de resolveWallHeightMm). */
export const PRO_GLOBAL_CEILING_HEIGHT_ID = 'pro_ceiling_height_default';

/**
 * Origem de uma cota de envelope (NT-IA-001): medida local na face,
 * herdada do padrão do espaço, ou incompleta (variação declarada sem
 * leitura). Não inventa mm.
 * @typedef {'local'|'inherited'|'incomplete'} EnvelopeOrigin
 * @typedef {{
 *   valueMm: number|null,
 *   origin: EnvelopeOrigin,
 *   measureId: string|null,
 * }} EnvelopeResolution
 */

/**
 * Pé-direito da face. Se a parede tem `heightMeasureId` (variação
 * declarada), só vale a leitura local — ausente ⇒ incompleto, nunca o
 * padrão do espaço em silêncio. Sem variação declarada, herda
 * `pro_ceiling_height_default`.
 * @param {import('./session.js').Session|null|undefined} session
 * @param {ProWallItem|null|undefined} wall
 * @param {{ conservative?: boolean }} [opts]
 * @returns {EnvelopeResolution}
 */
export function resolveFaceHeight(session, wall, opts = {}) {
  const readHeight = opts.conservative ? resolveMinMm : resolveMm;
  if (wall && typeof wall.heightMeasureId === 'string' && wall.heightMeasureId) {
    const local = readHeight(session, wall.heightMeasureId);
    if (local != null) {
      return { valueMm: local, origin: 'local', measureId: wall.heightMeasureId };
    }
    return { valueMm: null, origin: 'incomplete', measureId: wall.heightMeasureId };
  }
  const inherited = readHeight(session, PRO_GLOBAL_CEILING_HEIGHT_ID);
  if (inherited != null) {
    return {
      valueMm: inherited,
      origin: 'inherited',
      measureId: PRO_GLOBAL_CEILING_HEIGHT_ID,
    };
  }
  return { valueMm: null, origin: 'incomplete', measureId: PRO_GLOBAL_CEILING_HEIGHT_ID };
}

/**
 * Queda de forro na face. `ceilingDrop` ligado = variação declarada: sem
 * profundidade medida ⇒ incompleto (não usa `ceiling_drop_N_*` do cômodo).
 * Sem rebaixo local, origem inherited e valor null (teto contínuo).
 * @param {import('./session.js').Session|null|undefined} session
 * @param {ProWallItem|null|undefined} wall
 * @param {{ conservative?: boolean }} [opts]
 * @returns {EnvelopeResolution}
 */
export function resolveFaceDrop(session, wall, opts = {}) {
  const drop = wall?.ceilingDrop;
  if (!drop || typeof drop.depthMeasureId !== 'string' || !drop.depthMeasureId) {
    return { valueMm: null, origin: 'inherited', measureId: null };
  }
  const readDrop = opts.conservative ? resolveMaxMm : resolveMm;
  const local = readDrop(session, drop.depthMeasureId);
  if (local != null) {
    return { valueMm: local, origin: 'local', measureId: drop.depthMeasureId };
  }
  return { valueMm: null, origin: 'incomplete', measureId: drop.depthMeasureId };
}

/**
 * Resolve o pé-direito efetivo de uma parede para desenho/resumo.
 * Respeita variação declarada: se a face pediu altura própria e ela está
 * vazia, devolve null em vez de copiar o padrão do espaço.
 * @param {import('./session.js').Session} session
 * @param {ProWallItem} wall
 * @returns {number|null}
 */
export function resolveWallHeightMm(session, wall) {
  return resolveFaceHeight(session, wall).valueMm;
}

/**
 * Altura livre da face (NT-IA-002 §3.1):
 * altura da face − queda da face.
 * Altura da face = própria se declarada; senão o padrão do espaço.
 * Se altura ou queda estiver declarada e vazia ⇒ incompleto (A3: não
 * devolver o padrão cru para a intervenção).
 *
 * @typedef {EnvelopeResolution & { heightMm: number|null, dropMm: number }} FaceFreeHeight
 * @param {import('./session.js').Session|null|undefined} session
 * @param {ProWallItem|null|undefined} wall
 * @param {{ conservative?: boolean }} [opts]
 * @returns {FaceFreeHeight}
 */
export function resolveFaceFreeHeight(session, wall, opts = {}) {
  const height = resolveFaceHeight(session, wall, opts);
  const drop = resolveFaceDrop(session, wall, opts);
  if (height.origin === 'incomplete') {
    return {
      valueMm: null,
      origin: 'incomplete',
      measureId: height.measureId,
      heightMm: null,
      dropMm: drop.origin === 'local' && drop.valueMm != null ? drop.valueMm : 0,
    };
  }
  if (drop.origin === 'incomplete') {
    return {
      valueMm: null,
      origin: 'incomplete',
      measureId: drop.measureId,
      heightMm: height.valueMm,
      dropMm: 0,
    };
  }
  const heightMm = height.valueMm;
  const dropMm = drop.valueMm ?? 0;
  if (heightMm == null) {
    return {
      valueMm: null,
      origin: 'incomplete',
      measureId: height.measureId,
      heightMm: null,
      dropMm,
    };
  }
  const origin = height.origin === 'local' || drop.origin === 'local' ? 'local' : 'inherited';
  return {
    valueMm: heightMm - dropMm,
    origin,
    measureId: height.measureId,
    heightMm,
    dropMm,
  };
}
