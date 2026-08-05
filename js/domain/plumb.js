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

/** Desaprumo típico de referência: 2 mm por metro (NBR 15961-2 / práticas). */
export const WALL_PLUMB_LIMIT_MM_PER_M = 2;
/** Limite absoluto usual por pavimento: 10 mm. */
export const WALL_PLUMB_LIMIT_ABS_MM = 10;

/** Inclinação transversal máx. acessibilidade (NBR 9050): 2 %. */
export const FLOOR_TRANSVERSE_LIMIT_PERCENT = 2;
/** Inclinação longitudinal: abaixo de 5 % (senão rampa). */
export const FLOOR_LONGITUDINAL_LIMIT_PERCENT = 5;
/** Desnível abrupto sem tratamento especial: ≤ 5 mm. */
export const FLOOR_ABRUPT_OK_MM = 5;
/** Desnível abrupto com rampa 1:2: até 20 mm. */
export const FLOOR_ABRUPT_RAMP_MM = 20;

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
 * Desaprumo de parede: Δx (mm) em altura H (mm).
 * @param {number|string} deltaXMm - deslocamento horizontal absoluto
 * @param {number|string} heightMm - altura vertical entre leituras
 * @returns {WallPlumbResult}
 */
export function computeWallPlumb(deltaXMm, heightMm) {
  const dx = parseReadingMm(deltaXMm);
  const H = parseReadingMm(heightMm);
  if (dx === null) {
    return emptyWallFail('Deslocamento horizontal Δx válido (≥ 0 mm) é obrigatório.');
  }
  if (H === null || H <= 0) {
    return emptyWallFail('Altura H deve ser > 0 mm.');
  }
  if (dx === 0) {
    return {
      ok: true,
      deltaXMm: 0,
      heightMm: H,
      mmPerM: 0,
      percent: 0,
      ratioX: null,
      ratioLabel: 'a prumo (Δx = 0)',
      degrees: 0,
      exceedsMmPerM: false,
      exceedsAbs: false,
      directionNote: null,
    };
  }
  // mm por metro: (dx / H) * 1000
  const mmPerM = roundMm((dx / H) * 1000);
  const percent = Math.round((dx / H) * 1000) / 10;
  const ratioX = Math.round(H / dx);
  const degrees = roundDegrees(Math.atan(dx / H) * (180 / Math.PI));
  return {
    ok: true,
    deltaXMm: dx,
    heightMm: H,
    mmPerM,
    percent,
    ratioX,
    ratioLabel: `1:${ratioX}`,
    degrees,
    exceedsMmPerM: mmPerM > WALL_PLUMB_LIMIT_MM_PER_M,
    exceedsAbs: dx > WALL_PLUMB_LIMIT_ABS_MM,
    directionNote: null,
  };
}

/**
 * Desnível de piso entre dois pontos (mesmas fórmulas de inclinação).
 * @param {number|string} h1Mm
 * @param {number|string} h2Mm
 * @param {number|string} lengthMm
 */
export function computeFloorLevelness(h1Mm, h2Mm, lengthMm) {
  const r = computeSlope(h1Mm, h2Mm, lengthMm);
  if (!r.ok)
    return { ...r, exceedsTransverse: false, exceedsLongitudinal: false, abruptClass: null };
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
 * @param {WallPlumbResult} r
 * @param {{ wallLabel?: string, directionNote?: string }} [meta]
 */
export function formatWallPlumbReport(r, meta = {}) {
  if (!r?.ok) return r?.reason || 'Desaprumo não calculado.';
  const wall = meta.wallLabel || 'Parede';
  const lines = [
    `Desaprumo — ${wall}`,
    `  Δx = ${r.deltaXMm} mm · H = ${r.heightMm} mm`,
    `  i = ${r.mmPerM} mm/m · ${r.percent}% · razão ${r.ratioLabel} · θ ≈ ${r.degrees}°`,
  ];
  if (meta.directionNote) lines.push(`  Sentido: ${meta.directionNote}`);
  if (r.exceedsMmPerM) {
    lines.push(`  ⚠ Acima de ${WALL_PLUMB_LIMIT_MM_PER_M} mm/m (ref. NBR 15961-2 / práticas).`);
  }
  if (r.exceedsAbs) {
    lines.push(`  ⚠ Desvio absoluto > ${WALL_PLUMB_LIMIT_ABS_MM} mm (limite usual por pavimento).`);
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
    `  Δh = ${r.deltaHMm} mm · i = ${r.percent}% · ${r.ratioLabel} · θ ≈ ${r.degrees}°`,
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
