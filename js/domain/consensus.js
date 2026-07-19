/**
 * Tratamento de 3 leituras — as-built real + dimensionamento seguro.
 *
 * Boas práticas (marcenaria / as-built):
 * 1. Sempre registrar as 3 leituras e o intervalo (mín–máx).
 * 2. Valor representativo do as-built “real” = média aritmética;
 *    mediana só se houver outlier claro (erro de leitura / reflexo).
 * 3. Valor controlante “seguro” (encaixe/clearance) = mínimo das 3.
 * 4. Nunca descartar a variação — ela faz parte do as-built confiável.
 * 5. Se o spread for absurdamente alto (acima da tolerância de recoleta),
 *    sinaliza recoleta (possível erro), mas ainda expõe min/máx/média provisórios.
 *
 * Unidades: milímetros (mm).
 */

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
 */

/**
 * @typedef {{ ok: true, needsRecollect: false, suspectSpread: boolean, reason?: string } & TripleStats
 *          | { ok: false, needsRecollect: true, suspectSpread: boolean, reason: string, finalMm: null, asBuiltMm: null, safeMm: null, minMm: number|null, maxMm: number|null, meanMm: number|null, medianMm: number|null, spreadMm: number, readingsMm: number[], usedMedianForOutlier: boolean, toleranceMm: number, outlierGapMm: number }} TripleResult
 */

/** Spread acima deste valor → alerta de recoleta (possível erro de leitura). */
export const DEFAULT_TOLERANCE_MM = 5;

/** Gap assimétrico que caracteriza outlier em um dos extremos (mm). */
export const DEFAULT_OUTLIER_GAP_MM = 3;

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
 * Arredonda mm para 1 casa quando necessário (média); mantém inteiro se .0.
 * @param {number} n
 * @returns {number}
 */
export function roundMm(n) {
  const r = Math.round(n * 10) / 10;
  return Object.is(r, -0) ? 0 : r;
}

/**
 * Detecta outlier claro: um extremo isolado e o par restante “colado”.
 * @param {number[]} sorted - 3 valores já ordenados
 * @param {number} outlierGapMm
 * @returns {boolean}
 */
export function hasClearOutlier(sorted, outlierGapMm = DEFAULT_OUTLIER_GAP_MM) {
  if (!sorted || sorted.length !== 3) return false;
  const gap = typeof outlierGapMm === 'number' && outlierGapMm >= 0 ? outlierGapMm : DEFAULT_OUTLIER_GAP_MM;
  const gapLow = sorted[1] - sorted[0];
  const gapHigh = sorted[2] - sorted[1];
  // Extremo baixo outlier: gap baixo grande e alto pequeno
  if (gapLow > gap && gapHigh <= gap) return true;
  // Extremo alto outlier
  if (gapHigh > gap && gapLow <= gap) return true;
  return false;
}

/**
 * Estatísticas puras de 3 números (já validados).
 * @param {number} a
 * @param {number} b
 * @param {number} c
 * @param {{ outlierGapMm?: number }} [opts]
 * @returns {Omit<TripleStats, 'toleranceMm'|'outlierGapMm'> & { outlierGapMm: number }}
 */
export function computeTripleStats(a, b, c, opts = {}) {
  const outlierGapMm =
    typeof opts.outlierGapMm === 'number' && opts.outlierGapMm >= 0
      ? opts.outlierGapMm
      : DEFAULT_OUTLIER_GAP_MM;

  const readingsMm = [a, b, c];
  const sorted = [...readingsMm].sort((x, y) => x - y);
  const minMm = sorted[0];
  const maxMm = sorted[2];
  const medianMm = sorted[1];
  const meanMm = roundMm((a + b + c) / 3);
  const spreadMm = roundMm(maxMm - minMm);
  const usedMedianForOutlier = hasClearOutlier(sorted, outlierGapMm);
  const asBuiltMm = usedMedianForOutlier ? medianMm : meanMm;
  const safeMm = minMm;

  return {
    readingsMm,
    minMm,
    maxMm,
    meanMm,
    medianMm,
    spreadMm,
    usedMedianForOutlier,
    asBuiltMm,
    safeMm,
    finalMm: asBuiltMm,
    outlierGapMm,
  };
}

/**
 * Finaliza 3 leituras: média (ou mediana se outlier) + min controlante + intervalo.
 * @param {number|string} a
 * @param {number|string} b
 * @param {number|string} c
 * @param {number} [toleranceMm=DEFAULT_TOLERANCE_MM] - spread acima → recoleta
 * @param {number} [outlierGapMm=DEFAULT_OUTLIER_GAP_MM]
 * @returns {TripleResult}
 */
export function finalizeTriple(
  a,
  b,
  c,
  toleranceMm = DEFAULT_TOLERANCE_MM,
  outlierGapMm = DEFAULT_OUTLIER_GAP_MM
) {
  const tol =
    typeof toleranceMm === 'number' && Number.isFinite(toleranceMm) && toleranceMm >= 0
      ? toleranceMm
      : DEFAULT_TOLERANCE_MM;
  const gap =
    typeof outlierGapMm === 'number' && Number.isFinite(outlierGapMm) && outlierGapMm >= 0
      ? outlierGapMm
      : DEFAULT_OUTLIER_GAP_MM;

  const ra = parseReadingMm(a);
  const rb = parseReadingMm(b);
  const rc = parseReadingMm(c);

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
      reason: 'Três leituras numéricas válidas (≥ 0 mm) são obrigatórias.',
    };
  }

  const stats = computeTripleStats(ra, rb, rc, { outlierGapMm: gap });
  const suspectSpread = stats.spreadMm > tol;

  // Spread excessivo: possível erro — exige recoleta, mas não apaga a variação observada.
  if (suspectSpread) {
    return {
      ok: false,
      needsRecollect: true,
      suspectSpread: true,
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

/**
 * Resumo legível de um resultado de triple.
 * @param {TripleResult} r
 * @returns {string}
 */
export function describeTripleResult(r) {
  if (!r || r.readingsMm?.length !== 3) {
    return r?.reason || 'Leituras incompletas.';
  }
  const method = r.usedMedianForOutlier
    ? 'mediana (outlier detectado)'
    : 'média aritmética';
  if (r.needsRecollect) {
    return `Recoleta: spread ${r.spreadMm} mm. Intervalo ${r.minMm}–${r.maxMm} mm.`;
  }
  return (
    `As-built (${method}): ${formatMm(r.asBuiltMm)} · ` +
    `Seguro/mín: ${formatMm(r.safeMm)} · ` +
    `Intervalo: ${r.minMm}–${r.maxMm} mm (spread ${r.spreadMm} mm)`
  );
}

// ── Amostragem de pé-direito ──────────────────────────────────────────

/** Intervalo recomendado ao longo da parede (mm): 100–150 cm → default 125 cm. */
export const CEILING_SAMPLE_INTERVAL_MM = 1250;
/** Parede curta: até ~2,8 m → só extremos + meio. */
export const SHORT_WALL_MAX_MM = 2800;
/** Densificação em trecho suspeito: 50–100 cm → default 75 cm. */
export const CEILING_DENSE_INTERVAL_MM = 750;

/**
 * Sugere posições de medição de pé-direito ao longo de uma parede (distâncias do canto 0).
 * Não inclui o canto final se length for múltiplo do intervalo (evita duplicar o canto).
 *
 * Regras:
 * - Parede curta (≤ shortWallMaxMm): [0, mid, length] (extremos + ponto médio).
 * - Parede longa: pontos a cada intervalMm, sempre incluindo 0 e length.
 * - mode 'dense': interval menor (desnível visual / armários altos).
 *
 * @param {number} wallLengthMm
 * @param {{ intervalMm?: number, shortWallMaxMm?: number, mode?: 'normal'|'dense' }} [opts]
 * @returns {{ positionsMm: number[], rule: string, intervalUsedMm: number }}
 */
export function suggestWallCeilingSamples(wallLengthMm, opts = {}) {
  const length = parseReadingMm(wallLengthMm);
  if (length === null || length <= 0) {
    return { positionsMm: [], rule: 'comprimento inválido', intervalUsedMm: 0 };
  }

  const shortMax =
    typeof opts.shortWallMaxMm === 'number' && opts.shortWallMaxMm > 0
      ? opts.shortWallMaxMm
      : SHORT_WALL_MAX_MM;

  const dense = opts.mode === 'dense';
  const defaultInterval = dense ? CEILING_DENSE_INTERVAL_MM : CEILING_SAMPLE_INTERVAL_MM;
  const interval =
    typeof opts.intervalMm === 'number' && opts.intervalMm > 0
      ? opts.intervalMm
      : defaultInterval;

  if (length <= shortMax) {
    const mid = roundMm(length / 2);
    const positionsMm = mid === 0 || mid === length ? [0, length] : [0, mid, length];
    return {
      positionsMm,
      rule: 'parede curta: extremos (cantos) + ponto médio',
      intervalUsedMm: mid,
    };
  }

  const positions = [0];
  for (let d = interval; d < length - 1e-9; d += interval) {
    positions.push(roundMm(d));
  }
  if (positions[positions.length - 1] !== length) {
    positions.push(length);
  }

  return {
    positionsMm: positions,
    rule: dense
      ? 'densificado (50–100 cm) por desnível ou alta precisão'
      : 'ao longo da parede a cada 100–150 cm (cantos inclusos)',
    intervalUsedMm: interval,
  };
}

/**
 * Conjunto mínimo de pontos de pé-direito para ambiente residencial compacto.
 * @returns {{ id: string, label: string, required: boolean }[]}
 */
export function requiredCeilingPointTemplates() {
  return [
    { id: 'ceiling_corner_1', label: 'Canto 1', required: true },
    { id: 'ceiling_corner_2', label: 'Canto 2', required: true },
    { id: 'ceiling_corner_3', label: 'Canto 3', required: true },
    { id: 'ceiling_corner_4', label: 'Canto 4', required: true },
    { id: 'ceiling_center', label: 'Centro do ambiente', required: true },
    { id: 'ceiling_near_pillar', label: 'Próximo ao pilar estrutural', required: true },
  ];
}
