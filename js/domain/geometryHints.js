// @ts-check
/**
 * Dicas geométricas de campo (D-G2 / D-G3 / D-G5).
 * Só usa asBuiltMm reais — nunca inventa cotas.
 */

import { computeFloorLevelness } from './plumb.js';
import { ROOM_DIM_ORDERS } from './settings.js';
import { wallQuantity } from './profiles.js';
import { publishableMeasure } from './measureAvailability.js';

/**
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {{ id: string, mm: number, label: string }[]}
 */
export function listWallAsBuiltForSuggest(session) {
  /** @type {{ id: string, mm: number, label: string }[]} */
  const out = [];
  for (let n = 1; n <= 6; n++) {
    const id = `wall_${n}_length`;
    const m = publishableMeasure(session, id);
    if (!m || m.asBuiltMm == null || !Number.isFinite(m.asBuiltMm) || m.asBuiltMm <= 0) continue;
    out.push({
      id,
      mm: m.asBuiltMm,
      label: `Parede ${n} (${m.asBuiltMm} mm)`,
    });
  }
  return out;
}

/**
 * D-G2: sugere L horizontal a partir de paredes já medidas (as-built).
 * Usuário aceita/edita — não grava sozinho.
 * @param {import('./session.js').Session|null|undefined} session
 * @param {{ preferWallN?: number|null }} [opts]
 * @returns {{
 *   ok: boolean,
 *   suggestions: { wallId: string, mm: number, label: string, reason: string }[],
 *   primaryMm: number|null,
 *   primaryWallId: string|null,
 *   message: string,
 * }}
 */
export function suggestHorizontalLFromWalls(session, opts = {}) {
  const walls = listWallAsBuiltForSuggest(session);
  if (!walls.length) {
    return {
      ok: false,
      suggestions: [],
      primaryMm: null,
      primaryWallId: null,
      message: 'Nenhuma parede com as-built ainda — meça P1…Pn no guia antes de sugerir L.',
    };
  }
  const prefer =
    typeof opts.preferWallN === 'number' && opts.preferWallN >= 1
      ? walls.find((w) => w.id === `wall_${opts.preferWallN}_length`)
      : null;
  const ordered = prefer ? [prefer, ...walls.filter((w) => w.id !== prefer.id)] : walls;
  const suggestions = ordered.map((w) => ({
    wallId: w.id,
    mm: w.mm,
    label: w.label,
    reason: 'as-built da parede (não inventado)',
  }));
  const primary = suggestions[0];
  return {
    ok: true,
    suggestions,
    primaryMm: primary.mm,
    primaryWallId: primary.wallId,
    message: `Sugerir L = ${primary.label} (edite se o vão do par for outro trecho).`,
  };
}

/**
 * Inferência simples de C e L do ambiente a partir de paredes/larguras medidas.
 * Comprimento ≈ maior parede (ou média de opostos); largura ≈ width_1 ou paredes pares.
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {{
 *   lengthMm: number|null,
 *   widthMm: number|null,
 *   heightMm: number|null,
 *   sources: { length?: string, width?: string, height?: string },
 *   complete: boolean,
 * }}
 */
export function deriveRoomExtents(session) {
  const measures = session?.measures || {};
  const expectedWalls = wallQuantity(session?.surveyScope);
  /** @type {Map<number, { id: string, mm: number }>} */
  const wallsByNumber = new Map();
  for (let n = 1; n <= expectedWalls; n++) {
    const id = `wall_${n}_length`;
    const m = measures[id];
    if (
      m?.asBuiltMm != null &&
      Number.isFinite(m.asBuiltMm) &&
      !m.needsRecollect &&
      !m.notApplicable &&
      m.status !== 'absent'
    ) {
      wallsByNumber.set(n, { id, mm: m.asBuiltMm });
    }
  }
  /** @type {number|null} */
  let widthMm = null;
  /** @type {string|undefined} */
  let widthSrc;
  for (let n = 1; n <= 3; n++) {
    const id = `width_${n}`;
    const m = measures[id];
    if (
      m?.asBuiltMm != null &&
      Number.isFinite(m.asBuiltMm) &&
      !m.needsRecollect &&
      !m.notApplicable
    ) {
      widthMm = m.asBuiltMm;
      widthSrc = id;
      break;
    }
  }
  // C×L só é derivável com segurança para a topologia retangular declarada.
  if (widthMm == null && expectedWalls === 4) {
    const wall2 = wallsByNumber.get(2);
    const wall4 = wallsByNumber.get(4);
    if (wall2 && wall4) {
      widthMm = Math.round((wall2.mm + wall4.mm) / 2);
      widthSrc = `${wall2.id}+${wall4.id} (média)`;
    }
  }

  /** @type {number|null} */
  let lengthMm = null;
  /** @type {string|undefined} */
  let lengthSrc;
  if (expectedWalls === 4) {
    const wall1 = wallsByNumber.get(1);
    const wall3 = wallsByNumber.get(3);
    if (wall1 && wall3) {
      lengthMm = Math.round((wall1.mm + wall3.mm) / 2);
      lengthSrc = `${wall1.id}+${wall3.id} (média)`;
    }
  }

  let heightMm = null;
  /** @type {string|undefined} */
  let heightSrc;
  const center = publishableMeasure(session, 'ceiling_center');
  if (center?.asBuiltMm != null && Number.isFinite(center.asBuiltMm) && center.asBuiltMm > 0) {
    heightMm = center.asBuiltMm;
    heightSrc = 'ceiling_center';
  } else {
    for (let n = 1; n <= 6; n++) {
      const id = `ceiling_corner_${n}`;
      const m = publishableMeasure(session, id);
      if (m?.asBuiltMm != null && Number.isFinite(m.asBuiltMm) && m.asBuiltMm > 0) {
        heightMm = m.asBuiltMm;
        heightSrc = id;
        break;
      }
    }
  }

  return {
    lengthMm,
    widthMm,
    heightMm,
    sources: { length: lengthSrc, width: widthSrc, height: heightSrc },
    complete: lengthMm != null && widthMm != null,
  };
}

/**
 * D-G3: caixa do ambiente C×L (ou L×C) honrando roomDimOrder.
 * @param {import('./session.js').Session|null|undefined} session
 * @param {{ roomDimOrder?: string, formatMm?: (n: number) => string }} [opts]
 * @returns {{
 *   ok: boolean,
 *   order: 'CL'|'LC',
 *   compact: string,
 *   labeled: string[],
 *   lengthMm: number|null,
 *   widthMm: number|null,
 *   heightMm: number|null,
 *   sources: object,
 *   summaryLine: string,
 * }}
 */
export function formatRoomBox(session, opts = {}) {
  const orderRaw = opts.roomDimOrder === 'LC' ? 'LC' : 'CL';
  const fmt = typeof opts.formatMm === 'function' ? opts.formatMm : (n) => `${n} mm`;
  const ext = deriveRoomExtents(session);
  const orderDef = ROOM_DIM_ORDERS[orderRaw] || ROOM_DIM_ORDERS.CL;

  /** @type {string[]} */
  const labeled = [];
  let compact = '—';
  if (ext.complete && ext.lengthMm != null && ext.widthMm != null) {
    if (orderRaw === 'LC') {
      compact = `${fmt(ext.widthMm)} × ${fmt(ext.lengthMm)}`;
      labeled.push(
        `Largura: ${fmt(ext.widthMm)}${ext.sources.width ? ` (${ext.sources.width})` : ''}`
      );
      labeled.push(
        `Comprimento: ${fmt(ext.lengthMm)}${ext.sources.length ? ` (${ext.sources.length})` : ''}`
      );
    } else {
      compact = `${fmt(ext.lengthMm)} × ${fmt(ext.widthMm)}`;
      labeled.push(
        `Comprimento: ${fmt(ext.lengthMm)}${ext.sources.length ? ` (${ext.sources.length})` : ''}`
      );
      labeled.push(
        `Largura: ${fmt(ext.widthMm)}${ext.sources.width ? ` (${ext.sources.width})` : ''}`
      );
    }
  }
  if (ext.heightMm != null) {
    labeled.push(
      `Pé-direito (ref.): ${fmt(ext.heightMm)}${ext.sources.height ? ` (${ext.sources.height})` : ''}`
    );
  }

  const summaryLine = ext.complete
    ? `Caixa do ambiente (${orderDef.labelPt.split('(')[0].trim()}): ${compact}`
    : 'Caixa C×L incompleta — meça paredes e/ou larguras no guia.';

  return {
    ok: ext.complete,
    order: orderRaw,
    compact,
    labeled,
    lengthMm: ext.lengthMm,
    widthMm: ext.widthMm,
    heightMm: ext.heightMm,
    sources: ext.sources,
    summaryLine,
  };
}

/**
 * Extrai n do id floor_level_N_* .
 * @param {string} stepId
 * @returns {number|null}
 */
export function parseFloorLevelPairN(stepId) {
  const m = String(stepId || '').match(/^floor_level_(\d+)_/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n >= 1 ? n : null;
}

/**
 * D-G5: preview i% / Δh do par de piso no guia (mesma math de computeFloorLevelness).
 * @param {import('./session.js').Session|null|undefined} session
 * @param {number|string} pairNOrStepId - número do par ou step id
 * @returns {{
 *   ok: boolean,
 *   complete: boolean,
 *   pairN: number|null,
 *   h1Mm: number|null,
 *   h2Mm: number|null,
 *   lengthMm: number|null,
 *   result: ReturnType<typeof computeFloorLevelness>|null,
 *   previewLine: string,
 *   missing: string[],
 * }}
 */
export function previewFloorPairLevelness(session, pairNOrStepId) {
  let pairN =
    typeof pairNOrStepId === 'number' ? pairNOrStepId : parseFloorLevelPairN(String(pairNOrStepId));
  if (pairN == null && typeof pairNOrStepId === 'string' && pairNOrStepId === 'floor_level_intro') {
    pairN = 1;
  }
  if (pairN == null || pairN < 1) {
    return {
      ok: false,
      complete: false,
      pairN: null,
      h1Mm: null,
      h2Mm: null,
      lengthMm: null,
      result: null,
      previewLine: '',
      missing: ['par inválido'],
    };
  }
  const measures = session?.measures || {};
  const h1 = measures[`floor_level_${pairN}_h1`]?.asBuiltMm;
  const h2 = measures[`floor_level_${pairN}_h2`]?.asBuiltMm;
  const L = measures[`floor_level_${pairN}_L`]?.asBuiltMm;
  /** @type {string[]} */
  const missing = [];
  if (h1 == null || !Number.isFinite(h1)) missing.push('h1');
  if (h2 == null || !Number.isFinite(h2)) missing.push('h2');
  if (L == null || !Number.isFinite(L) || L <= 0) missing.push('L');

  if (missing.length) {
    return {
      ok: true,
      complete: false,
      pairN,
      h1Mm: h1 ?? null,
      h2Mm: h2 ?? null,
      lengthMm: L ?? null,
      result: null,
      previewLine: `Par piso ${pairN}: faltam ${missing.join(', ')} para preview de i%.`,
      missing,
    };
  }

  const result = computeFloorLevelness(
    /** @type {number} */ (h1),
    /** @type {number} */ (h2),
    /** @type {number} */ (L)
  );
  const previewLine = result.ok
    ? `Par piso ${pairN}: Δh ${result.deltaHMm} mm · i = ${result.percent}% · ${result.ratioLabel} · θ ≈ ${result.degrees}°`
    : `Par piso ${pairN}: ${result.reason || 'não calculável'}`;

  return {
    ok: true,
    complete: true,
    pairN,
    h1Mm: h1,
    h2Mm: h2,
    lengthMm: L,
    result,
    previewLine,
    missing: [],
  };
}
