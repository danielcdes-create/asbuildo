// @ts-check
/**
 * D-P8 — Comparação cota de projeto (design) vs as-built.
 * Valores em mm canônicos; não passa pelo consenso de 3 leituras.
 */

/**
 * @typedef {{
 *   designMm: number|null,
 *   asBuiltMm: number|null,
 *   deltaMm: number|null,
 *   absDeltaMm: number|null,
 *   exceedsTolerance: boolean,
 *   comparable: boolean,
 * }} DesignDelta
 */

/**
 * @param {unknown} mm
 * @returns {number|null}
 */
export function normalizeDesignMm(mm) {
  if (mm === null || mm === undefined || mm === '') return null;
  const n = typeof mm === 'number' ? mm : Number(String(mm).replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 1000) / 1000;
}

/**
 * Δ = asBuilt − design (positivo = as-built maior que o projeto).
 * @param {{ designMm?: number|null, asBuiltMm?: number|null, notApplicable?: boolean }|null|undefined} entry
 * @param {number} [toleranceMm]
 * @returns {DesignDelta}
 */
export function computeDesignDelta(entry, toleranceMm = 5) {
  const designMm = normalizeDesignMm(entry?.designMm);
  const asBuiltMm =
    entry?.notApplicable || entry?.asBuiltMm == null ? null : normalizeDesignMm(entry.asBuiltMm);
  const tol =
    typeof toleranceMm === 'number' && Number.isFinite(toleranceMm) && toleranceMm >= 0
      ? toleranceMm
      : 5;
  if (designMm == null || asBuiltMm == null) {
    return {
      designMm,
      asBuiltMm,
      deltaMm: null,
      absDeltaMm: null,
      exceedsTolerance: false,
      comparable: false,
    };
  }
  const deltaMm = Math.round((asBuiltMm - designMm) * 1000) / 1000;
  const absDeltaMm = Math.abs(deltaMm);
  return {
    designMm,
    asBuiltMm,
    deltaMm,
    absDeltaMm,
    exceedsTolerance: absDeltaMm > tol,
    comparable: true,
  };
}

/**
 * Une designMm do lado perdedor quando o vencedor não tem cota de projeto.
 * @param {import('./session.js').MeasureEntry|undefined} winner
 * @param {import('./session.js').MeasureEntry|undefined} other
 * @returns {import('./session.js').MeasureEntry|undefined}
 */
export function mergeDesignMmOntoWinner(winner, other) {
  if (!winner) return winner;
  if (normalizeDesignMm(winner.designMm) != null) return winner;
  const fromOther = normalizeDesignMm(other?.designMm);
  if (fromOther == null) return winner;
  return { ...winner, designMm: fromOther };
}
