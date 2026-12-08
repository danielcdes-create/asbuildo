// @ts-check
/**
 * Tratamento de 3 leituras — as-built real + dimensionamento seguro.
 *
 * Boas práticas (marcenaria / as-built):
 * 1. Sempre registrar as 3 leituras e o intervalo (mín–máx).
 * 2. Valor representativo do as-built “real” = média aritmética;
 *    mediana só se houver outlier claro (erro de leitura / reflexo).
 * 3. Valor controlante “seguro” (encaixe/clearance) = mínimo das 3.
 * 4. Nunca descartar a variação — ela faz parte do as-built confiável.
 * 5. Repeat (mesmo ponto): spread > tolerância → recoleta (possível erro).
 *    Spatial (3 pontos distintos): variação é dado de obra; recoleta só se
 *    um ponto ficar isolado E o spread for grande demais para geometria.
 *
 * Unidades: milímetros (mm).
 */

import { SAMPLE_SPATIAL, spatialNeedsRecollect } from './sampleStrategy.js';

/**
 * @typedef {object} TripleStats
 * @property {number[]} readingsMm
 * @property {number} minMm
 * @property {number} maxMm
 * @property {number} meanMm
 * @property {number} medianMm
 * @property {number} spreadMm
 * @property {boolean} usedMedianForOutlier
 * @property {number} asBuiltMm   - representativo (média ou mediana se outlier)
 * @property {number} safeMm      - controlante = mínimo
 * @property {number} finalMm     - alias de asBuiltMm (compat / progresso)
 * @property {number} toleranceMm
 * @property {number} outlierGapMm
 * @property {'repeat'|'spatial'} [sampleMode]
 * @property {boolean} [variationExpected]
 */

/**
 * @typedef {{ ok: true, needsRecollect: false, suspectSpread: boolean, reason?: string, sampleMode?: 'repeat'|'spatial', variationExpected?: boolean, stdDevMm?: number } & TripleStats
 *          | { ok: false, needsRecollect: true, suspectSpread: boolean, reason: string, finalMm: null, asBuiltMm: null, safeMm: number|null, minMm: number|null, maxMm: number|null, meanMm: number|null, medianMm: number|null, spreadMm: number, stdDevMm?: number, readingsMm: number[], usedMedianForOutlier: boolean, toleranceMm: number, outlierGapMm: number, sampleMode?: 'repeat'|'spatial', variationExpected?: boolean }} TripleResult
 */

/** Spread acima deste valor → alerta de recoleta (possível erro de leitura). */
export const DEFAULT_TOLERANCE_MM = 5;

/** Gap assimétrico que caracteriza outlier em um dos extremos (mm). */
const DEFAULT_OUTLIER_GAP_MM = 3;

/**
 * Tolerância efetiva de spread por instrumento. A trena de 5 m nas mãos de um
 * leigo dispersa bem mais que o laser (D9 Pro) — exigir dela a tolerância do
 * laser (default 5 mm) deixa o ponto preso em "recoleta" para sempre numa
 * parede de 3 m (achado N4 do PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE).
 * 'tape' → max(base×3, 15 mm); 'd9', null ou desconhecido → base (o
 * comportamento de sempre — sem instrumento declarado não se afrouxa nada).
 * @param {number|null|undefined} baseToleranceMm
 * @param {string|null|undefined} instrument - 'd9' | 'tape' | null
 * @returns {number}
 */
export function resolveSpreadToleranceMm(baseToleranceMm, instrument) {
  const base =
    typeof baseToleranceMm === 'number' && Number.isFinite(baseToleranceMm) && baseToleranceMm >= 0
      ? baseToleranceMm
      : DEFAULT_TOLERANCE_MM;
  return instrument === 'tape' ? Math.max(base * 3, 15) : base;
}

export const MAX_SAFE_READING_MM = 900_719_925_474_099;

/**
 * Valida e normaliza uma leitura numérica em mm.
 * @param {unknown} value
 * @param {{ allowNegative?: boolean }} [opts]
 * @returns {number|null}
 */
export function parseReadingMm(value, opts = {}) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  let n;
  if (typeof value === 'number') {
    n = value;
  } else {
    const s = value.replace(',', '.').trim();
    if (!s || !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s)) return null;
    n = Number(s);
  }
  if (!Number.isFinite(n) || Math.abs(n) > MAX_SAFE_READING_MM || (!opts.allowNegative && n < 0))
    return null;
  return Object.is(n, -0) ? 0 : n;
}

/**
 * Arredonda mm para 1 casa quando necessário (média); mantém inteiro se .0.
 * @param {number} n
 * @returns {number}
 */
export function roundMm(n) {
  const r = Math.round(n * 10) / 10;
  return Object.is(r, -0) ? 0 : r;
}

/**
 * Quantiza mm conservadoramente (piso) na grade de 0,1 mm sem jamais arredondar para cima.
 * @param {number} n
 * @returns {number}
 */
export function floorTenthMm(n) {
  const r = roundMm(n);
  return r <= n + 1e-12 ? r : roundMm(r - 0.1);
}

/**
 * Detecta outlier claro: um extremo isolado e o par restante “colado”.
 * @param {number[]} sorted - 3 valores já ordenados
 * @param {number} outlierGapMm
 * @returns {boolean}
 */
export function hasClearOutlier(sorted, outlierGapMm = DEFAULT_OUTLIER_GAP_MM) {
  if (!sorted || sorted.length !== 3) return false;
  const gap =
    typeof outlierGapMm === 'number' && Number.isFinite(outlierGapMm) && outlierGapMm >= 0
      ? outlierGapMm
      : DEFAULT_OUTLIER_GAP_MM;
  const gapLow = roundMm(sorted[1] - sorted[0]);
  const gapHigh = roundMm(sorted[2] - sorted[1]);
  // Extremo baixo outlier: gap baixo grande e alto pequeno
  if (gapLow > gap && gapHigh <= gap) return true;
  // Extremo alto outlier
  if (gapHigh > gap && gapLow <= gap) return true;
  return false;
}

/**
 * Desvio-padrão amostral (Bessel n-1) quando n >= 2 (§7.1).
 * Medição única (n < 2) retorna null (não permite avaliar repetibilidade).
 * @param {Array<number|null|undefined>} values
 * @returns {number|null}
 */
export function computeSampleStdDev(values) {
  const finite = (Array.isArray(values) ? values : []).filter(
    /** @returns {v is number} */ (v) => typeof v === 'number' && Number.isFinite(v)
  );
  if (finite.length < 2) return null;
  const mean = finite.reduce((acc, v) => acc + v, 0) / finite.length;
  const sumSq = finite.reduce((acc, v) => acc + (v - mean) * (v - mean), 0);
  const std = Math.sqrt(sumSq / (finite.length - 1));
  const rounded = Math.round(std * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Estatísticas puras de 3 números (já validados).
 * @param {number} a
 * @param {number} b
 * @param {number} c
 * @param {{ outlierGapMm?: number }} [opts]
 * @returns {Omit<TripleStats, 'toleranceMm'|'outlierGapMm'> & { outlierGapMm: number, stdDevMm: number }}
 */
export function computeTripleStats(a, b, c, opts = {}) {
  const outlierGapMm =
    typeof opts.outlierGapMm === 'number' &&
    Number.isFinite(opts.outlierGapMm) &&
    opts.outlierGapMm >= 0
      ? opts.outlierGapMm
      : DEFAULT_OUTLIER_GAP_MM;

  const readingsMm = [a, b, c];
  const sorted = [...readingsMm].sort((x, y) => x - y);
  // min/max/median crus (evidência); média na grade de 0,1 mm (roundMm).
  const minMm = sorted[0];
  const maxMm = sorted[2];
  const medianMm = sorted[1];
  const meanMm = roundMm((a + b + c) / 3);
  const spreadMm = roundMm(maxMm - minMm);
  const stdDevMm = computeSampleStdDev(readingsMm) ?? 0;
  const usedMedianForOutlier = hasClearOutlier(sorted, outlierGapMm);
  // asBuilt na mesma grade de 0,1 mm (média ou mediana arredondada).
  const asBuiltMm = usedMedianForOutlier ? roundMm(medianMm) : meanMm;
  // safe = mínimo observado na grade canônica de 0,1 mm, NUNCA arredondado para cima
  // e NUNCA acima do as-built (ex.: 1000.26 -> 1000.2, satisfazendo multipleOf: 0.1).
  const safeMm = Math.min(floorTenthMm(minMm), asBuiltMm);

  return {
    readingsMm,
    minMm,
    maxMm,
    meanMm,
    medianMm,
    spreadMm,
    stdDevMm,
    usedMedianForOutlier,
    asBuiltMm,
    safeMm,
    finalMm: asBuiltMm,
    outlierGapMm,
  };
}

/**
 * Finaliza 3 leituras: média (ou mediana se outlier) + min controlante + intervalo.
 * `a`/`b`/`c` aceitam null/undefined (leitura ainda não preenchida) — repassados
 * a `parseReadingMm`, que já trata esses casos como leitura inválida.
 * @param {number|string|null|undefined} a
 * @param {number|string|null|undefined} b
 * @param {number|string|null|undefined} c
 * @param {number} [toleranceMm=DEFAULT_TOLERANCE_MM] - spread acima → recoleta (repeat)
 * @param {number} [outlierGapMm=DEFAULT_OUTLIER_GAP_MM]
 * @param {{ sampleMode?: 'repeat'|'spatial', allowNegative?: boolean }} [opts]
 * @returns {TripleResult}
 */
export function finalizeTriple(
  a,
  b,
  c,
  toleranceMm = DEFAULT_TOLERANCE_MM,
  outlierGapMm = DEFAULT_OUTLIER_GAP_MM,
  opts = {}
) {
  const tol =
    typeof toleranceMm === 'number' && Number.isFinite(toleranceMm) && toleranceMm >= 0
      ? toleranceMm
      : DEFAULT_TOLERANCE_MM;
  const gap =
    typeof outlierGapMm === 'number' && Number.isFinite(outlierGapMm) && outlierGapMm >= 0
      ? outlierGapMm
      : DEFAULT_OUTLIER_GAP_MM;

  const sampleMode = opts?.sampleMode === SAMPLE_SPATIAL ? SAMPLE_SPATIAL : 'repeat';

  const ra = parseReadingMm(a, opts);
  const rb = parseReadingMm(b, opts);
  const rc = parseReadingMm(c, opts);

  if (ra === null || rb === null || rc === null) {
    return {
      ok: false,
      finalMm: null,
      asBuiltMm: null,
      safeMm: null,
      minMm: null,
      maxMm: null,
      meanMm: null,
      medianMm: null,
      readingsMm: [ra, rb, rc].filter((x) => x !== null),
      spreadMm: 0,
      toleranceMm: tol,
      outlierGapMm: gap,
      usedMedianForOutlier: false,
      needsRecollect: true,
      suspectSpread: false,
      sampleMode,
      variationExpected: sampleMode === SAMPLE_SPATIAL,
      reason: opts.allowNegative
        ? 'Três leituras numéricas válidas são obrigatórias.'
        : 'Três leituras numéricas válidas (≥ 0 mm) são obrigatórias.',
    };
  }

  const stats = computeTripleStats(ra, rb, rc, { outlierGapMm: gap });
  const suspectSpread = stats.spreadMm > tol;

  if (sampleMode === SAMPLE_SPATIAL) {
    const recollect = spatialNeedsRecollect(stats, tol);
    if (recollect) {
      return {
        ok: false,
        needsRecollect: true,
        suspectSpread: true,
        sampleMode,
        variationExpected: true,
        reason: `Um dos 3 pontos ficou isolado (spread ${stats.spreadMm} mm). Confira se não apontou para viga, furo ou o lugar errado. Se a variação for real da obra, aceite. Intervalo: ${stats.minMm}–${stats.maxMm} mm.`,
        ...stats,
        finalMm: null,
        asBuiltMm: null,
        safeMm: stats.safeMm,
        toleranceMm: tol,
        outlierGapMm: gap,
      };
    }
    const variationNote =
      stats.spreadMm > 0
        ? `Variação de ${stats.spreadMm} mm entre pontos distintos — esperada em obra. As-built ${stats.asBuiltMm} mm (média); seguro para o móvel ${stats.safeMm} mm (mínimo da corrida).`
        : undefined;
    return {
      ok: true,
      needsRecollect: false,
      suspectSpread: false,
      sampleMode,
      variationExpected: true,
      reason: variationNote,
      ...stats,
      toleranceMm: tol,
      outlierGapMm: gap,
    };
  }

  // Repeat (mesmo ponto): spread excessivo = possível erro de leitura.
  if (suspectSpread) {
    return {
      ok: false,
      needsRecollect: true,
      suspectSpread: true,
      sampleMode,
      variationExpected: false,
      reason: `Spread ${stats.spreadMm} mm excede a tolerância de ${tol} mm (possível erro de leitura). Refaça as 3 leituras. Intervalo observado: ${stats.minMm}–${stats.maxMm} mm.`,
      ...stats,
      finalMm: null,
      asBuiltMm: null,
      safeMm: stats.safeMm, // mínimo ainda útil como alerta de faixa
      toleranceMm: tol,
      outlierGapMm: gap,
    };
  }

  return {
    ok: true,
    needsRecollect: false,
    suspectSpread: false,
    sampleMode,
    variationExpected: false,
    ...stats,
    toleranceMm: tol,
    outlierGapMm: gap,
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
  const mmStr = Number.isInteger(mm) ? String(mm) : String(mm);
  return `${mmStr} mm (${cm.toFixed(1)} cm)`;
}
