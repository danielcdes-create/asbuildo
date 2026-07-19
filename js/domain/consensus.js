/**
 * Consenso de 3 leituras para marcenaria de precisão.
 *
 * Regra (determinística, ordem-invariante):
 * 1. Ordena as 3 leituras.
 * 2. Valor final = mediana (2º valor ordenado).
 * 3. Se (máx − mín) > tolerância → recoleta obrigatória; não aceita média silenciosa.
 *
 * Unidades: milímetros (mm). Tolerância padrão: 2 mm (comum em marcenaria de precisão).
 */

/** @typedef {{ ok: true, finalMm: number, readingsMm: number[], spreadMm: number, toleranceMm: number, needsRecollect: false }
 *          | { ok: false, finalMm: null, readingsMm: number[], spreadMm: number, toleranceMm: number, needsRecollect: true, reason: string }} TripleResult */

export const DEFAULT_TOLERANCE_MM = 2;

/**
 * Valida e normaliza uma leitura numérica em mm.
 * @param {unknown} value
 * @returns {number|null}
 */
export function parseReadingMm(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).replace(',', '.').trim());
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

/**
 * Finaliza 3 leituras com regra de mediana + tolerância de spread.
 * @param {number|string} a
 * @param {number|string} b
 * @param {number|string} c
 * @param {number} [toleranceMm=DEFAULT_TOLERANCE_MM]
 * @returns {TripleResult}
 */
export function finalizeTriple(a, b, c, toleranceMm = DEFAULT_TOLERANCE_MM) {
  const tol =
    typeof toleranceMm === 'number' && Number.isFinite(toleranceMm) && toleranceMm >= 0
      ? toleranceMm
      : DEFAULT_TOLERANCE_MM;

  const ra = parseReadingMm(a);
  const rb = parseReadingMm(b);
  const rc = parseReadingMm(c);

  if (ra === null || rb === null || rc === null) {
    return {
      ok: false,
      finalMm: null,
      readingsMm: [ra, rb, rc].filter((x) => x !== null),
      spreadMm: 0,
      toleranceMm: tol,
      needsRecollect: true,
      reason: 'Três leituras numéricas válidas (≥ 0 mm) são obrigatórias.',
    };
  }

  const readingsMm = [ra, rb, rc];
  const sorted = [...readingsMm].sort((x, y) => x - y);
  const spreadMm = sorted[2] - sorted[0];
  const median = sorted[1];

  if (spreadMm > tol) {
    return {
      ok: false,
      finalMm: null,
      readingsMm,
      spreadMm,
      toleranceMm: tol,
      needsRecollect: true,
      reason: `Spread ${spreadMm} mm excede a tolerância de ${tol} mm. Refaça as 3 leituras (boa prática de marcenaria de precisão).`,
    };
  }

  return {
    ok: true,
    finalMm: median,
    readingsMm,
    spreadMm,
    toleranceMm: tol,
    needsRecollect: false,
  };
}

/**
 * Formata mm para exibição (mm e cm).
 * @param {number} mm
 * @returns {string}
 */
export function formatMm(mm) {
  if (!Number.isFinite(mm)) return '—';
  const cm = mm / 10;
  return `${mm} mm (${cm.toFixed(1)} cm)`;
}
