// @ts-check
/**
 * Desnível de parede (desaprumo / verticalidade) e flags de desnível de piso.
 * Fórmulas alinhadas a práticas as-built / NBR 15961-2 (desaprumo) e NBR 9050 (piso).
 *
 * Parede: Δx = deslocamento horizontal; H = altura vertical.
 *   i (mm/m) = Δx / H * 1000  (se Δx e H em mm)
 *   i (%) = (Δx / H) * 100
 *   razão 1 : (H / Δx)
 *
 * Piso: usa computeSlope (Δh/L) — limites de atenção NBR 9050.
 */

import { parseReadingMm, roundMm } from './consensus.js';
import { computeSlope, roundDegrees } from './slope.js';

/** Desaprumo de alerta para as-built de marcenaria/interiores: 5 mm/m (1:200). */
export const WALL_PLUMB_LIMIT_MM_PER_M = 5;
/** Limite absoluto de alerta por pano/pavimento para marcenaria: 15 mm (até 15 mm absorvido em régua/ajuste). */
export const WALL_PLUMB_LIMIT_ABS_MM = 15;

/**
 * Desvio de prumo publicado (catálogo Δx, Pro, ou alvo de projeto focado).
 * @param {string|null|undefined} id
 */
export function isPlumbDeviationMeasureId(id) {
  return (
    typeof id === 'string' &&
    (/^wall_plumb_\d+_delta_x$/.test(id) ||
      /^pro_wall_\d+_plumb_delta(?:_x)?$/.test(id) ||
      /^target_[A-Za-z0-9_-]+_plumb$/.test(id) ||
      /^target_[A-Za-z0-9_-]+::plumb$/.test(id))
  );
}

/**
 * Prumo de projeto focado é um único mm; a posição (baixo/meio/alto) vem da UI.
 * @param {string|null|undefined} id
 */
export function plumbMeasureCollectsMinPosition(id) {
  return (
    typeof id === 'string' &&
    (/^target_[A-Za-z0-9_-]+_plumb$/.test(id) || /^target_[A-Za-z0-9_-]+::plumb$/.test(id))
  );
}

/**
 * Resolve o comprimento vertical efetivo da medição de desaprumo (§10.2–§10.3).
 * Nunca copia automaticamente a altura da parede/vão quando o trecho medido não foi informado.
 * @param {import('./session.js').MeasureEntry|null|undefined} measure
 * @param {{ measureId?: string, session?: import('./session.js').Session|null, baseHeightMm?: number|null }} [opts]
 * @returns {number|null}
 */
export function resolveEffectivePlumbSpanMm(measure, opts = {}) {
  if (
    typeof opts.baseHeightMm === 'number' &&
    Number.isFinite(opts.baseHeightMm) &&
    opts.baseHeightMm > 0
  ) {
    return opts.baseHeightMm;
  }
  const own = measure?.plumbBaseHeightMm;
  if (typeof own === 'number' && Number.isFinite(own) && own > 0) {
    return own;
  }
  const start = measure?.plumbStartHeightMm;
  const end = measure?.plumbEndHeightMm;
  if (
    typeof start === 'number' &&
    typeof end === 'number' &&
    Number.isFinite(start) &&
    Number.isFinite(end) &&
    Math.abs(end - start) > 0
  ) {
    return roundMm(Math.abs(end - start));
  }
  const id = String(opts.measureId || measure?.id || '');
  const measures = opts.session?.measures;
  if (measures) {
    const cat = id.match(/^wall_plumb_(\d+)_delta_x$/);
    const pro = id.match(/^pro_wall_(\d+)_plumb_delta(?:_x)?$/);
    if (cat) {
      const h = measures[`wall_plumb_${cat[1]}_height`]?.asBuiltMm;
      return typeof h === 'number' && Number.isFinite(h) && h > 0 ? h : null;
    }
    if (pro) {
      const h = measures[`pro_wall_${pro[1]}_plumb_height`]?.asBuiltMm;
      return typeof h === 'number' && Number.isFinite(h) && h > 0 ? h : null;
    }
  }
  return null;
}

/**
 * Publicação de prumo: proveniência obrigatória + faixa prática as-built (5 mm/m, 15 mm abs).
 * Não altera consenso as-built/seguro.
 * @param {import('./session.js').MeasureEntry|null|undefined} measure
 * @param {{ measureId?: string, session?: import('./session.js').Session|null }} [opts]
 */
export function evaluatePlumbPublication(measure, opts = {}) {
  const id = opts.measureId || measure?.id;
  if (!isPlumbDeviationMeasureId(id)) return { applies: false };
  const provenanceOk =
    Boolean(measure?.instrument) &&
    Boolean(measure?.plumbDirection) &&
    measure?.plumbDirection !== 'unknown';
  const dx =
    typeof measure?.asBuiltMm === 'number' && Number.isFinite(measure.asBuiltMm)
      ? measure.asBuiltMm
      : null;
  const observedMags = [
    measure?.reading1,
    measure?.reading2,
    measure?.reading3,
    measure?.maxMm,
    measure?.minMm,
    measure?.asBuiltMm,
  ]
    .filter((v) => typeof v === 'number' && Number.isFinite(v))
    .map((v) => Math.abs(/** @type {number} */ (v)));
  const maxMag = observedMags.length ? Math.max(...observedMags) : null;
  const heightMm = resolveEffectivePlumbSpanMm(measure, opts);
  const result = dx != null && heightMm != null ? computeWallPlumb(dx, heightMm) : null;
  const maxRateResult =
    maxMag != null && heightMm != null ? computeWallPlumb(maxMag, heightMm) : null;
  const exceedsAbs = maxMag != null && maxMag > WALL_PLUMB_LIMIT_ABS_MM;
  const outOfRange =
    exceedsAbs ||
    Boolean(result?.exceedsMmPerM) ||
    Boolean(result?.exceedsAbs) ||
    Boolean(maxRateResult?.exceedsMmPerM);
  /** @type {string|null} */
  let statusLabel = null;
  if (!provenanceOk) statusLabel = 'Conferir proveniência';
  else if (outOfRange) statusLabel = 'Fora da ref. (desaprumo)';
  return {
    applies: true,
    provenanceOk,
    outOfRange,
    heightMm,
    result,
    statusLabel,
  };
}

/** Inclinação transversal máx. acessibilidade (NBR 9050): 2 %. */
export const FLOOR_TRANSVERSE_LIMIT_PERCENT = 2;
/** Inclinação longitudinal: abaixo de 5 % (senão rampa). */
const FLOOR_LONGITUDINAL_LIMIT_PERCENT = 5;
/** Desnível abrupto sem tratamento especial: ≤ 5 mm. */
const FLOOR_ABRUPT_OK_MM = 5;
/** Desnível abrupto com rampa 1:2: até 20 mm. */
const FLOOR_ABRUPT_RAMP_MM = 20;

/**
 * @typedef {object} WallPlumbResult
 * @property {boolean} ok
 * @property {string} [reason]
 * @property {number|null} deltaXMm
 * @property {number|null} heightMm
 * @property {number|null} mmPerM
 * @property {number|null} percent
 * @property {number|null} ratioX
 * @property {string|null} ratioLabel
 * @property {number|null} degrees
 * @property {boolean} exceedsMmPerM
 * @property {boolean} exceedsAbs
 * @property {string|null} directionNote
 */

/**
 * Desaprumo de parede: Δx (mm, com ou sem sinal) em altura de referência H (mm).
 * @param {number|string} deltaXMm - deslocamento horizontal (aceita sinal: + avanço, - recuo)
 * @param {number|string} heightMm - altura vertical efetiva da referência
 * @returns {WallPlumbResult & { signedDeltaXMm?: number|null, mmPerMPrecise?: number|null, percentPrecise?: number|null, degreesPrecise?: number|null }}
 */
export function computeWallPlumb(deltaXMm, heightMm) {
  const signedDx = parseReadingMm(deltaXMm, { allowNegative: true });
  const H = parseReadingMm(heightMm);
  if (signedDx === null) {
    return emptyWallFail('Deslocamento horizontal Δx numérico válido é obrigatório.');
  }
  if (H === null || H <= 0) {
    return emptyWallFail('Altura H deve ser > 0 mm.');
  }
  const dx = Math.abs(signedDx);
  if (dx === 0) {
    return {
      ok: true,
      deltaXMm: 0,
      signedDeltaXMm: 0,
      heightMm: H,
      mmPerM: 0,
      mmPerMPrecise: 0,
      percent: 0,
      percentPrecise: 0,
      ratioX: null,
      ratioLabel: 'a prumo (Δx = 0)',
      degrees: 0,
      degreesPrecise: 0,
      exceedsMmPerM: false,
      exceedsAbs: false,
      directionNote: null,
    };
  }
  const round2 = (v) => Math.round(v * 100) / 100;
  // mm por metro: (dx / H) * 1000
  const mmPerM = roundMm((dx / H) * 1000);
  const mmPerMPrecise = round2((dx / H) * 1000);
  const percent = Math.round((dx / H) * 1000) / 10;
  const percentPrecise = round2((dx / H) * 100);
  const ratioX = Math.round(H / dx);
  const degRaw = Math.atan(dx / H) * (180 / Math.PI);
  const degrees = roundDegrees(degRaw);
  const degreesPrecise = round2(degRaw);
  return {
    ok: true,
    deltaXMm: dx,
    signedDeltaXMm: signedDx,
    heightMm: H,
    mmPerM,
    mmPerMPrecise,
    percent,
    percentPrecise,
    ratioX,
    ratioLabel: `1:${ratioX}`,
    degrees,
    degreesPrecise,
    exceedsMmPerM: mmPerMPrecise > WALL_PLUMB_LIMIT_MM_PER_M,
    exceedsAbs: dx > WALL_PLUMB_LIMIT_ABS_MM,
    directionNote: signedDx < 0 ? 'recuo em relação à referência (−)' : null,
  };
}

/**
 * Desnível de piso entre dois pontos (mesmas fórmulas de inclinação).
 * @param {number|string} h1Mm
 * @param {number|string} h2Mm
 * @param {number|string} lengthMm
 */
export const MIN_FLOOR_LEVEL_SPAN_MM = 50;

export function computeFloorLevelness(h1Mm, h2Mm, lengthMm) {
  const r = computeSlope(h1Mm, h2Mm, lengthMm);
  if (!r.ok)
    return { ...r, exceedsTransverse: false, exceedsLongitudinal: false, abruptClass: null };
  if (r.lengthMm < MIN_FLOOR_LEVEL_SPAN_MM) {
    return {
      ok: false,
      reason: `Distância horizontal L entre os pontos de piso deve ser ≥ ${MIN_FLOOR_LEVEL_SPAN_MM} mm.`,
      h1Mm: null,
      h2Mm: null,
      lengthMm: null,
      deltaHMm: null,
      percent: null,
      ratioX: null,
      ratioLabel: null,
      degrees: null,
      mmPerM: null,
      whichHigher: null,
      isLevel: false,
      isNotable: false,
      isHigh: false,
      exceedsTransverse: false,
      exceedsLongitudinal: false,
      abruptClass: null,
    };
  }
  const abruptClass =
    r.deltaHMm <= FLOOR_ABRUPT_OK_MM
      ? 'ok_sem_tratamento'
      : r.deltaHMm <= FLOOR_ABRUPT_RAMP_MM
        ? 'inclinar_1_2'
        : 'tratar_como_degrau';
  return {
    ...r,
    exceedsTransverse: r.percent > FLOOR_TRANSVERSE_LIMIT_PERCENT,
    exceedsLongitudinal: r.percent >= FLOOR_LONGITUDINAL_LIMIT_PERCENT,
    abruptClass,
  };
}

/**
 * Formata sinal físico (`+`/`−`) e descrição explícita de direção do desaprumo (`in`/`out`/`unknown`).
 * @param {string|null|undefined} direction
 * @param {number|null|undefined} magnitudeMm
 * @param {string} [locale]
 */
export function formatPlumbDirectionInfo(direction, magnitudeMm, locale = 'pt-BR') {
  const absVal =
    typeof magnitudeMm === 'number' && Number.isFinite(magnitudeMm) ? Math.abs(magnitudeMm) : null;
  const fmtNum = (n) =>
    n == null ? '—' : locale === 'en-US' ? String(n) : String(n).replace('.', ',');
  if (direction === 'in') {
    return {
      direction: /** @type {const} */ ('in'),
      sign: '+',
      signedMm: absVal != null ? absVal : null,
      signedText: absVal != null ? `+${fmtNum(absVal)} mm` : '+—',
      labelPtBr: 'avanço +Z (topo para dentro do ambiente)',
      shortPtBr: 'avanço +Z',
      cadTag: 'PLUMB_DIR=in(+Z)',
    };
  }
  if (direction === 'out') {
    return {
      direction: /** @type {const} */ ('out'),
      sign: '−',
      signedMm: absVal != null ? -absVal : null,
      signedText: absVal != null ? `−${fmtNum(absVal)} mm` : '−—',
      labelPtBr: 'recuo −Z (topo para fora do ambiente)',
      shortPtBr: 'recuo −Z',
      cadTag: 'PLUMB_DIR=out(-Z)',
    };
  }
  return {
    direction: /** @type {const} */ ('unknown'),
    sign: '',
    signedMm: absVal,
    signedText: absVal != null ? `${fmtNum(absVal)} mm` : '—',
    labelPtBr: 'direção não informada',
    shortPtBr: 'direção não informada',
    cadTag: 'PLUMB_DIR=unknown',
  };
}

/**
 * @param {WallPlumbResult} r
 * @param {{ wallLabel?: string, directionNote?: string, direction?: string|null }} [meta]
 */
export function formatWallPlumbReport(r, meta = {}) {
  if (!r?.ok) return r?.reason || 'Desaprumo não calculado.';
  const wall = meta.wallLabel || 'Parede';
  const dirInfo = formatPlumbDirectionInfo(meta.direction, r.deltaXMm);
  const deltaText =
    meta.direction === 'in' || meta.direction === 'out'
      ? `${dirInfo.signedText} (${dirInfo.labelPtBr})`
      : `${r.deltaXMm} mm`;
  const lines = [
    `Desaprumo — ${wall}`,
    `  Δz = ${deltaText} · H = ${r.heightMm} mm`,
    `  i = ${r.mmPerM} mm/m · ${r.percent}% · razão ${r.ratioLabel} · θ ≈ ${r.degrees}°`,
  ];
  const noteText =
    meta.directionNote ||
    (meta.direction === 'in' || meta.direction === 'out'
      ? dirInfo.labelPtBr
      : r.directionNote || '');
  if (noteText) lines.push(`  Sentido: ${noteText}`);
  if (r.exceedsMmPerM) {
    lines.push(
      `  ⚠ Acima de ${WALL_PLUMB_LIMIT_MM_PER_M} mm/m (referência prática as-built / marcenaria).`
    );
  }
  if (r.exceedsAbs) {
    lines.push(
      `  ⚠ Desvio absoluto > ${WALL_PLUMB_LIMIT_ABS_MM} mm (limite prático por pano para ajuste padrão).`
    );
  }
  return lines.join('\n');
}

/**
 * @param {ReturnType<typeof computeFloorLevelness>} r
 * @param {{ point1Label?: string, point2Label?: string, directionNote?: string }} [meta]
 */
export function formatFloorLevelReport(r, meta = {}) {
  if (!r?.ok) return r?.reason || 'Desnível de piso não calculado.';
  const p1 = meta.point1Label || 'Ponto 1';
  const p2 = meta.point2Label || 'Ponto 2';
  const lines = [
    `Desnível de piso — ${p1} ↔ ${p2}`,
    `  h1 = ${r.h1Mm} mm · h2 = ${r.h2Mm} mm · L = ${r.lengthMm} mm`,
    `  Δh = ${r.deltaHMm} mm · i = ${r.mmPerM} mm/m · ${r.percent}% · ${r.ratioLabel} · θ ≈ ${r.degrees}°`,
  ];
  if (meta.directionNote) lines.push(`  Direção: ${meta.directionNote}`);
  if (r.exceedsTransverse) {
    lines.push(`  ⚠ Inclinação > ${FLOOR_TRANSVERSE_LIMIT_PERCENT}% (transversal NBR 9050).`);
  }
  if (r.exceedsLongitudinal) {
    lines.push(
      `  ⚠ Inclinação ≥ ${FLOOR_LONGITUDINAL_LIMIT_PERCENT}% — tratar como rampa (NBR 9050).`
    );
  }
  if (r.abruptClass === 'inclinar_1_2') {
    lines.push('  Desnível abrupto 5–20 mm: inclinação máx. 1:2 (NBR 9050).');
  } else if (r.abruptClass === 'tratar_como_degrau') {
    lines.push('  Desnível abrupto > 20 mm: tratar como degrau (NBR 9050).');
  }
  return lines.join('\n');
}

function emptyWallFail(reason) {
  return {
    ok: false,
    reason,
    deltaXMm: null,
    heightMm: null,
    mmPerM: null,
    percent: null,
    ratioX: null,
    ratioLabel: null,
    degrees: null,
    exceedsMmPerM: false,
    exceedsAbs: false,
    directionNote: null,
  };
}
