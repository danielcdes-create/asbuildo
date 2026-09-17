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

/** Spec Tuya `unit_switch` no D9 Pro: 0x76 = mm (captura 2026-08-30). */
export const LASER_UNIT_MM_ENUM = 0x76;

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
    if (point.id === LASER_DP.DISTANCE && (point.type == null || point.type === 2)) {
      const parsed = distanceFromDpValue(point.value);
      if (parsed.ok) distanceMm = parsed.mm;
    } else if (point.id === LASER_DP.LASER) {
      if (typeof point.value === 'boolean' && (point.type == null || point.type === 1))
        laserOn = point.value;
    } else if (point.id === LASER_DP.UNIT && typeof point.value === 'number') {
      unitRaw = point.value;
    }
  }
  return { distanceMm, laserOn, unitRaw };
}

/**
 * Recusa DP 8 que não seja o enum conhecido de mm. Sem DP 8 no lote,
 * assume mm (MEASURE costuma mandar só DP 9).
 * @param {number | null | undefined} unitRaw
 * @returns {LaserMmResult | { ok: true, assumed?: boolean }}
 */
export function laserUnitIsKnownMm(unitRaw) {
  if (unitRaw == null) return { ok: true, assumed: true };
  if (unitRaw === LASER_UNIT_MM_ENUM) return { ok: true, assumed: false };
  return {
    ok: false,
    reason: `Trena não está em mm (DP 8 = ${unitRaw}). Volte o aparelho para milímetros — o app não converte ft/inch.`,
  };
}

/**
 * Se o lote tiver um DP 9 medido (≠ 0), devolve os mm para preencher o campo.
 * Recusa DP 8 desconhecido (C8) — não converte ft/inch no chute.
 * @param {LaserDatapoint[] | Iterable<LaserDatapoint>} points
 * @returns {LaserMmResult}
 */
export function measureReadingFromDatapoints(points) {
  const { distanceMm, unitRaw } = summarizeLaserDatapoints(points);
  const unit = laserUnitIsKnownMm(unitRaw);
  if (!unit.ok) return unit;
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
