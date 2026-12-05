// @ts-check
/**
 * Inclinação (declividade) a partir de dois pé-direitos e distância horizontal L.
 *
 * Dados: h1, h2 (mm), L (mm) no piso / projeção horizontal.
 * Δh = |h1 − h2|
 * i(%) = (Δh / L) × 100
 * Razão 1 : (L / Δh)
 * θ = arctan(Δh / L) em graus
 *
 * Observação: se o piso também desnivelar, Δh do pé-direito combina teto+piso.
 */

import { parseReadingMm, roundMm } from './consensus.js';

/** Acima deste valor (%) o as-built deve registrar com detalhe (ambientes residenciais). */
export const NOTABLE_SLOPE_PERCENT = 0.5;
/** Limiar alto — atenção especial. */
export const HIGH_SLOPE_PERCENT = 1.0;

/**
 * @typedef {{
 *   ok: true,
 *   h1Mm: number,
 *   h2Mm: number,
 *   lengthMm: number,
 *   deltaHMm: number,
 *   percent: number,
 *   ratioX: number|null,
 *   ratioExact?: number|null,
 *   ratioLabel: string,
 *   degrees: number,
 *   mmPerM: number,
 *   whichHigher: 'h1_higher'|'h2_higher'|'level',
 *   isLevel: boolean,
 *   isNotable: boolean,
 *   isHigh: boolean,
 * } | {
 *   ok: false,
 *   reason: string,
 *   h1Mm: null,
 *   h2Mm: null,
 *   lengthMm: null,
 *   deltaHMm: null,
 *   percent: null,
 *   ratioX: null,
 *   ratioLabel: null,
 *   degrees: null,
 *   mmPerM: null,
 *   whichHigher: null,
 *   isLevel: boolean,
 *   isNotable: boolean,
 *   isHigh: boolean,
 * }} SlopeResult
 */

/**
 * Calcula inclinação entre dois pontos de pé-direito.
 * @param {number|string} h1Mm
 * @param {number|string} h2Mm
 * @param {number|string} lengthMm - distância horizontal real entre os pontos
 * @returns {SlopeResult}
 */
export function computeSlope(h1Mm, h2Mm, lengthMm) {
  const h1 = parseReadingMm(h1Mm);
  const h2 = parseReadingMm(h2Mm);
  const L = parseReadingMm(lengthMm);

  if (h1 === null || h2 === null) {
    return emptyFail('Alturas h1 e h2 válidas (≥ 0 mm) são obrigatórias.');
  }
  if (L === null || L <= 0) {
    return emptyFail('Distância horizontal L deve ser um número > 0 mm.');
  }

  const deltaHMm = roundMm(Math.abs(h1 - h2));
  const isLevel = deltaHMm === 0;

  if (isLevel) {
    return {
      ok: true,
      h1Mm: h1,
      h2Mm: h2,
      lengthMm: L,
      deltaHMm: 0,
      percent: 0,
      mmPerM: 0,
      ratioX: null,
      ratioLabel: 'nível (Δh = 0)',
      degrees: 0,
      whichHigher: 'level',
      isLevel: true,
      isNotable: false,
      isHigh: false,
    };
  }

  // 1 casa em % (obras/as-built); razão 1:X arredondada ao inteiro mais próximo
  const percent = Math.round((deltaHMm / L) * 1000) / 10; // 0.1 %
  const mmPerM = roundMm((deltaHMm / L) * 1000);
  const ratioExact = L / deltaHMm;
  const ratioX = Math.round(ratioExact);
  const ratioLabel = `1:${ratioX}`;
  const degrees = roundDegrees(Math.atan(deltaHMm / L) * (180 / Math.PI));
  const whichHigher = h1 > h2 ? 'h1_higher' : 'h2_higher';

  return {
    ok: true,
    h1Mm: h1,
    h2Mm: h2,
    lengthMm: L,
    deltaHMm,
    percent,
    mmPerM,
    ratioX,
    ratioExact: roundMm(ratioExact),
    ratioLabel,
    degrees,
    whichHigher,
    isLevel: false,
    isNotable: percent >= NOTABLE_SLOPE_PERCENT,
    isHigh: percent >= HIGH_SLOPE_PERCENT,
  };
}

/**
 * Graus com 2 casas (inclinações residenciais são pequenas).
 * @param {number} deg
 * @returns {number}
 */
export function roundDegrees(deg) {
  return Math.round(deg * 100) / 100;
}

/**
 * @param {string} reason
 * @returns {SlopeResult}
 */
function emptyFail(reason) {
  return {
    ok: false,
    reason,
    h1Mm: null,
    h2Mm: null,
    lengthMm: null,
    deltaHMm: null,
    percent: null,
    mmPerM: null,
    ratioX: null,
    ratioLabel: null,
    degrees: null,
    whichHigher: null,
    isLevel: false,
    isNotable: false,
    isHigh: false,
  };
}

/**
 * Entre um conjunto de pontos com altura, escolhe o par (maior, menor)
 * para a inclinação máxima *naquela malha* — ainda precisa de L medido entre eles.
 *
 * @param {{ id: string, label?: string, heightMm: number }[]} points
 * @returns {{ ok: true, high: { id: string, label?: string, heightMm: number }, low: { id: string, label?: string, heightMm: number }, deltaHMm: number } | { ok: false, reason: string }}
 */
export function pickMaxDeltaHeightPair(points) {
  const valid = (points || []).filter(
    (p) => p && typeof p.heightMm === 'number' && Number.isFinite(p.heightMm) && p.heightMm >= 0
  );
  if (valid.length < 2) {
    return { ok: false, reason: 'São necessários pelo menos dois pontos com altura válida.' };
  }
  let high = valid[0];
  let low = valid[0];
  for (const p of valid) {
    if (p.heightMm > high.heightMm) high = p;
    if (p.heightMm < low.heightMm) low = p;
  }
  if (high.id === low.id || high.heightMm === low.heightMm) {
    return {
      ok: true,
      high,
      low,
      deltaHMm: 0,
    };
  }
  return {
    ok: true,
    high,
    low,
    deltaHMm: roundMm(high.heightMm - low.heightMm),
  };
}

/**
 * Calcula inclinação máxima sugerida: par min/max de alturas + L medido entre eles.
 * @param {{ id: string, label?: string, heightMm: number }[]} points
 * @param {number|string} lengthBetweenExtremesMm
 * @returns {SlopeResult & { highId?: string, lowId?: string, highLabel?: string, lowLabel?: string }}
 */
export function computeMaxSlopeFromPoints(points, lengthBetweenExtremesMm) {
  const pair = pickMaxDeltaHeightPair(points);
  if (!pair.ok) {
    return { ...emptyFail(pair.reason), highId: undefined, lowId: undefined };
  }
  const slope = computeSlope(pair.high.heightMm, pair.low.heightMm, lengthBetweenExtremesMm);
  return {
    ...slope,
    highId: pair.high.id,
    lowId: pair.low.id,
    highLabel: pair.high.label || pair.high.id,
    lowLabel: pair.low.label || pair.low.id,
  };
}

/**
 * Revalida um slope persistido via computeSlope. Entradas inválidas → null.
 * Nunca publica null mm / undefined % no corpo normalizado.
 * @param {Record<string, any>|null|undefined} raw
 * @returns {{
 *   ok: true,
 *   entry: Record<string, any>,
 * } | {
 *   ok: false,
 *   reason: string,
 *   rawId?: string,
 * }}
 */
export function normalizeSlopeEntry(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, reason: 'entrada de inclinação ausente' };
  }
  const computed = computeSlope(raw.h1Mm, raw.h2Mm, raw.lengthMm);
  if (!computed.ok) {
    return {
      ok: false,
      reason: computed.reason || 'inclinação inválida',
      rawId: typeof raw.id === 'string' ? raw.id : undefined,
    };
  }
  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim()
      : `slope_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  return {
    ok: true,
    entry: {
      id,
      point1Id: String(raw.point1Id || 'p1'),
      point2Id: String(raw.point2Id || 'p2'),
      point1Label: String(raw.point1Label || raw.point1Id || 'Ponto 1'),
      point2Label: String(raw.point2Label || raw.point2Id || 'Ponto 2'),
      h1Mm: computed.h1Mm,
      h2Mm: computed.h2Mm,
      lengthMm: computed.lengthMm,
      deltaHMm: computed.deltaHMm,
      percent: computed.percent,
      ratioLabel: computed.ratioLabel,
      degrees: computed.degrees,
      directionNote: typeof raw.directionNote === 'string' ? raw.directionNote.trim() : '',
      whichHigher: computed.whichHigher,
      isNotable: computed.isNotable,
      isHigh: computed.isHigh,
    },
  };
}

/**
 * Normaliza lista de slopes; descarta inválidos e reporta findings.
 * @param {unknown} slopes
 * @returns {{
 *   slopes: Record<string, any>[],
 *   findings: { code: string, severity: 'info'|'warn'|'error', message: string, detail?: string, fixed?: boolean }[],
 * }}
 */
export function normalizeSessionSlopes(slopes) {
  /** @type {{ code: string, severity: 'info'|'warn'|'error', message: string, detail?: string, fixed?: boolean }[]} */
  const findings = [];
  if (!Array.isArray(slopes)) {
    findings.push({
      code: 'slopes_array',
      severity: 'info',
      message: 'Lista de inclinações de teto inicializada.',
      fixed: true,
    });
    return { slopes: [], findings };
  }
  /** @type {Record<string, any>[]} */
  const out = [];
  for (const raw of slopes) {
    const n = normalizeSlopeEntry(raw);
    if (n.ok) {
      out.push(n.entry);
      continue;
    }
    findings.push({
      code: 'slope_invalid_removed',
      severity: 'warn',
      message: `Inclinação inválida removida: ${n.reason}`,
      detail: n.rawId ? `id=${n.rawId}` : undefined,
      fixed: true,
    });
  }
  return { slopes: out, findings };
}

/**
 * Texto legível para croqui / export.
 * @param {SlopeResult} r
 * @param {{ point1Label?: string, point2Label?: string, directionNote?: string }} [meta]
 * @returns {string}
 */
export function formatSlopeReport(r, meta = {}) {
  if (!r || !r.ok) return r?.reason || 'Inclinação não calculada.';
  const p1 = meta.point1Label || 'Ponto 1';
  const p2 = meta.point2Label || 'Ponto 2';
  const lines = [
    `Inclinação ${p1} ↔ ${p2}`,
    `  h1 = ${r.h1Mm} mm · h2 = ${r.h2Mm} mm · L = ${r.lengthMm} mm`,
    `  Δh = ${r.deltaHMm} mm`,
    `  i = ${r.mmPerM} mm/m · ${r.percent}% · razão ${r.ratioLabel} · θ ≈ ${r.degrees}°`,
  ];
  if (r.whichHigher === 'h1_higher') {
    lines.push(`  Mais alto: ${p1} (desce em direção a ${p2})`);
  } else if (r.whichHigher === 'h2_higher') {
    lines.push(`  Mais alto: ${p2} (desce em direção a ${p1})`);
  } else {
    lines.push('  Nível (sem desnível de pé-direito entre os pontos)');
  }
  if (meta.directionNote) {
    lines.push(`  Direção anotada: ${meta.directionNote}`);
  }
  if (r.isHigh) {
    lines.push('  ⚠ Inclinação ≥ 1% — registrar com detalhe no croqui.');
  } else if (r.isNotable) {
    lines.push('  ⚠ Inclinação ≥ 0,5% — merece registro detalhado (residencial).');
  }
  lines.push('  Nota: se o piso também desnivelar, Δh do pé-direito combina teto+piso.');
  return lines.join('\n');
}
