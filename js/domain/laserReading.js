// @ts-check
/**
 * DP da trena Tuya → mm canônicos. Espelha voiceInput.js: só a parte
 * determinística (número + faixa). BLE fica no adapter.
 *
 * Spec nuvem (cjy / xvs52x15, 2026-08-30):
 *   DP 8  unit_switch  enum
 *   DP 9  dis_current  integer unit=m scale=3  → mm, 0…200000
 *   DP 10 laser        bool (não vem na spec; visto no ar)
 */

export const LASER_DP = Object.freeze({
  UNIT: 8,
  DISTANCE: 9,
  LASER: 10,
});

/** Spec Tuya `dis_current`: min=0 max=200000 scale=3 unit=m. */
export const DIS_CURRENT_MIN_MM = 0;
export const DIS_CURRENT_MAX_MM = 200000;

/**
 * @typedef {{ id: number, type?: number, value: unknown }} LaserDatapoint
 * @typedef {{ ok: true, mm: number } | { ok: false, reason: string }} LaserMmResult
 */

/**
 * Interpreta o valor bruto do DP 9. 0 mm é um valor legal da spec (estado
 * inicial sem MEASURE) — quem preenche r1/r2/r3 deve usar
 * `measureMmFromDistanceDp`, que recusa zero.
 * @param {unknown} value
 * @returns {LaserMmResult}
 */
export function distanceFromDpValue(value) {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    return { ok: false, reason: 'DP 9 não é um inteiro.' };
  }
  if (value < DIS_CURRENT_MIN_MM || value > DIS_CURRENT_MAX_MM) {
    return {
      ok: false,
      reason: `DP 9 fora da faixa (${value} mm; spec 0…${DIS_CURRENT_MAX_MM}).`,
    };
  }
  return { ok: true, mm: value };
}

/**
 * Distância usável num campo r1/r2/r3: recusa 0 (ainda não mediu).
 * @param {unknown} value
 * @returns {LaserMmResult}
 */
export function measureMmFromDistanceDp(value) {
  const parsed = distanceFromDpValue(value);
  if (!parsed.ok) return parsed;
  if (parsed.mm === 0) {
    return { ok: false, reason: 'Trena ainda sem medida (0 mm).' };
  }
  return parsed;
}

/**
 * @param {LaserDatapoint[] | Iterable<LaserDatapoint>} points
 * @returns {{ distanceMm: number | null, laserOn: boolean | null, unitRaw: number | null }}
 */
export function summarizeLaserDatapoints(points) {
  /** @type {number | null} */
  let distanceMm = null;
  /** @type {boolean | null} */
  let laserOn = null;
  /** @type {number | null} */
  let unitRaw = null;
  for (const point of points) {
    if (point.id === LASER_DP.DISTANCE) {
      const parsed = distanceFromDpValue(point.value);
      if (parsed.ok) distanceMm = parsed.mm;
    } else if (point.id === LASER_DP.LASER) {
      laserOn = Boolean(point.value);
    } else if (point.id === LASER_DP.UNIT && typeof point.value === 'number') {
      unitRaw = point.value;
    }
  }
  return { distanceMm, laserOn, unitRaw };
}

/**
 * Se o lote tiver um DP 9 medido (≠ 0), devolve os mm para preencher o campo.
 * @param {LaserDatapoint[] | Iterable<LaserDatapoint>} points
 * @returns {LaserMmResult}
 */
export function measureReadingFromDatapoints(points) {
  const { distanceMm } = summarizeLaserDatapoints(points);
  if (distanceMm == null) {
    return { ok: false, reason: 'Lote sem DP 9 (dis_current).' };
  }
  return measureMmFromDistanceDp(distanceMm);
}

/**
 * Eco do mesmo DP 9 (handshake / reenvio) não deve preencher r2/r3.
 * @param {number | null | undefined} lastMm
 * @param {number} nextMm
 */
export function isNewLaserMeasure(lastMm, nextMm) {
  if (typeof nextMm !== 'number' || !Number.isFinite(nextMm)) return false;
  return lastMm !== nextMm;
}

/**
 * Alvo da trena: etapa de medida visível. Menu Lista/Pro esconde
 * `#guide-step-view` sem marcar `#measure-form.hidden`.
 * @param {{
 *   freeListMenuShowing?: boolean,
 *   guideStepViewHidden?: boolean,
 *   measureFormHidden?: boolean,
 * }} [opts]
 */
export function isLaserMeasureTargetActive(opts = {}) {
  if (opts.freeListMenuShowing) return false;
  if (opts.guideStepViewHidden) return false;
  if (opts.measureFormHidden) return false;
  return true;
}
