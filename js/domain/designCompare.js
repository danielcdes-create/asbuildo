// @ts-check
/**
 * D-P8 — Comparação cota de projeto (design) vs as-built.
 * Valores em mm canônicos; não passa pelo consenso de 3 leituras.
 */

import { defaultFaceForMeasure, faceAppliesToMeasure, normalizeFace } from './intExt.js';

/**
 * @typedef {{
 *   designMm: number|null,
 *   asBuiltMm: number|null,
 *   deltaMm: number|null,
 *   absDeltaMm: number|null,
 *   exceedsTolerance: boolean,
 *   comparable: boolean,
 *   faceMismatch?: boolean,
 * }} DesignDelta
 */

/**
 * @param {unknown} mm
 * @returns {number|null}
 */
export function normalizeDesignMm(mm) {
  if (mm === null || mm === undefined) return null;
  if (typeof mm !== 'number' && typeof mm !== 'string') return null;
  let n;
  if (typeof mm === 'number') {
    n = mm;
  } else {
    const s = mm.replace(',', '.').trim();
    if (!s || !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s)) return null;
    n = Number(s);
  }
  if (!Number.isFinite(n) || n < 0) return null;
  const r = Math.round(n * 1000) / 1000;
  return Object.is(r, -0) ? 0 : r;
}

/**
 * @param {unknown} raw
 * @returns {'int'|'ext'|null}
 */
export function normalizeDesignFace(raw) {
  return raw === 'int' || raw === 'ext' ? raw : null;
}

/**
 * Face em que a cota de projeto foi capturada. Preferir o campo persistido;
 * legado sem designFace + designMm → default Int (catálogo) do id.
 * @param {{ id?: string, designMm?: unknown, designFace?: unknown }|null|undefined} entry
 * @returns {'int'|'ext'|null}
 */
export function resolveEntryDesignFace(entry) {
  const stamped = normalizeDesignFace(entry?.designFace);
  if (stamped) return stamped;
  if (normalizeDesignMm(entry?.designMm) == null) return null;
  const id = typeof entry?.id === 'string' ? entry.id : '';
  if (!id || !faceAppliesToMeasure(id)) return null;
  const def = defaultFaceForMeasure(id);
  return def === 'int' || def === 'ext' ? def : null;
}

/**
 * Carimba a face atual (ou o default do ponto) quando a cota de projeto entra.
 * @param {string} measureId
 * @param {{ face?: unknown }|null|undefined} prev
 * @returns {'int'|'ext'|null}
 */
export function stampDesignFaceForMeasure(measureId, prev) {
  if (!faceAppliesToMeasure(measureId)) return null;
  const fromPrev = normalizeFace(prev?.face);
  if (fromPrev === 'int' || fromPrev === 'ext') return fromPrev;
  const def = defaultFaceForMeasure(measureId);
  return def === 'int' || def === 'ext' ? def : null;
}

/**
 * Ao gravar designMm: carimba face se é cota nova/alterada; se o mm não mudou,
 * preserva o carimbo (onSaveMeasure regrava o mesmo valor depois do trio).
 * @param {string} measureId
 * @param {{ designMm?: unknown, designFace?: unknown, face?: unknown }|null|undefined} prev
 * @param {unknown} nextDesignMm
 * @returns {'int'|'ext'|null}
 */
export function nextDesignFace(measureId, prev, nextDesignMm) {
  const mm = normalizeDesignMm(nextDesignMm);
  if (mm == null) return null;
  const prevMm = normalizeDesignMm(prev?.designMm);
  const existing = normalizeDesignFace(prev?.designFace);
  if (existing && prevMm === mm) return existing;
  return stampDesignFaceForMeasure(measureId, prev);
}

/**
 * Δ = asBuilt − design (positivo = as-built maior que o projeto).
 * @param {{ designMm?: number|null, asBuiltMm?: number|null, notApplicable?: boolean, face?: string|null, designFace?: string|null }|null|undefined} entry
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
  const face = entry?.face === 'int' || entry?.face === 'ext' ? entry.face : null;
  const designFace = resolveEntryDesignFace(entry);
  if (face && designFace && face !== designFace) {
    return {
      designMm,
      asBuiltMm,
      deltaMm: null,
      absDeltaMm: null,
      exceedsTolerance: false,
      comparable: false,
      faceMismatch: true,
    };
  }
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
  const designFace = nextDesignFace(winner.id || other?.id || '', other, fromOther);
  return { ...winner, designMm: fromOther, designFace };
}
