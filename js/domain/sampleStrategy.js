// @ts-check
/**
 * Estratégia de amostragem das 3 leituras.
 *
 * Dois modos:
 * - `repeat` — 3 leituras do mesmo ponto (pega erro de mira/instrumento).
 *   Spread acima da tolerância → recoleta. Portas de aparelho, offsets,
 *   espessuras, prumo Δx.
 * - `spatial` — 3 pontos distintos ao longo da corrida / vão / altura.
 *   Variação é dado de obra (laje, piso, parede fora de prumo), não erro.
 *   As-built = média (mediana se outlier); seguro para o móvel = mínimo.
 *   Recoleta só se um ponto ficar isolado E o spread for grande demais
 *   para ser geometria (provável viga, furo ou leitura no lugar errado).
 *
 * Folha: só measureIds (aliases). Não importa consensus/session/guide.
 */

import { resolveCanonicalMeasureId } from './measureIds.js';

/** @typedef {'repeat'|'spatial'} SampleMode */
/** @typedef {'ceiling'|'wall-length'|'opening-width'|'opening-height'|'span'} SpatialFamily */

export const SAMPLE_REPEAT = /** @type {const} */ ('repeat');
export const SAMPLE_SPATIAL = /** @type {const} */ ('spatial');

/**
 * Família espacial (onde medir os 3 pontos) ou null se for repetição.
 * @param {string|null|undefined} measureId
 * @returns {SpatialFamily|null}
 */
export function spatialFamilyForMeasureId(measureId) {
  if (typeof measureId !== 'string' || !measureId) return null;
  const id = resolveCanonicalMeasureId(measureId);
  if (typeof id !== 'string' || !id) return null;

  if (
    id === 'pro_ceiling_height_default' ||
    id === 'ceiling_center' ||
    id === 'ceiling_near_pillar' ||
    /^ceiling_corner_\d+$/.test(id) ||
    /^ceiling_wall_mid_\d+$/.test(id) ||
    /^pro_wall_\d+_height$/.test(id)
  ) {
    return 'ceiling';
  }

  if (/^wall_\d+_length$/.test(id) || /^pro_wall_\d+_length$/.test(id)) {
    return 'wall-length';
  }

  if (/^pro_(door|window|niche|curtain|sink|counter)_\d+_(offset|end_offset)$/.test(id)) {
    return 'wall-length';
  }

  if (
    /^(door|window|niche|curtain)_\d+_(width|opening_width)$/.test(id) ||
    /^pro_(door|window|niche|curtain|sink|counter)_\d+_(width|opening_width)$/.test(id) ||
    /^target_[a-zA-Z0-9_-]+(?:::|_)opening_\d+_width$/.test(id)
  ) {
    return 'opening-width';
  }

  if (
    /^(door|window|niche|curtain)_\d+_(height|opening_height)$/.test(id) ||
    /^pro_(door|window|niche|curtain|sink|counter)_\d+_(height|opening_height)$/.test(id) ||
    /^curtain_\d+_drop$/.test(id) ||
    /^target_[a-zA-Z0-9_-]+(?:::|_)opening_\d+_height$/.test(id)
  ) {
    return 'opening-height';
  }

  if (/^width_\d+$/.test(id) || /^counter_\d+_(length|depth|height)$/.test(id)) {
    return 'span';
  }

  return null;
}

/**
 * @param {string|null|undefined} measureId
 * @returns {SampleMode}
 */
export function sampleModeForMeasureId(measureId) {
  return spatialFamilyForMeasureId(measureId) ? SAMPLE_SPATIAL : SAMPLE_REPEAT;
}

/**
 * Recoleta em modo espacial: só outlier claro + spread grande demais para
 * ser geometria de obra. 30 mm (ou 1,5 % da mediana, o que for maior; e
 * pelo menos 4× a tolerância de instrumento) — um pé-direito 2680/2710/2740
 * passa; 2700/2702/2550 (apontou para viga) não.
 * @param {{ usedMedianForOutlier?: boolean, spreadMm?: number, medianMm?: number }} stats
 * @param {number} toleranceMm
 * @returns {boolean}
 */
export function spatialNeedsRecollect(stats, toleranceMm) {
  if (!stats || !stats.usedMedianForOutlier) return false;
  const spread = Number(stats.spreadMm);
  const median = Number(stats.medianMm);
  if (!Number.isFinite(spread)) return false;
  const base =
    typeof toleranceMm === 'number' && Number.isFinite(toleranceMm) && toleranceMm >= 0
      ? toleranceMm
      : 5;
  const pctGate = Number.isFinite(median) ? Math.abs(median) * 0.015 : 0;
  const gate = Math.max(base * 4, 30, pctGate);
  return spread > gate;
}

/**
 * Chave i18n do texto "Como" espacial (sem o prefixo `guide.spatial.`).
 * @param {SpatialFamily} family
 * @returns {string}
 */
export function spatialHowKey(family) {
  switch (family) {
    case 'ceiling':
      return 'howCeiling';
    case 'wall-length':
      return 'howWallLength';
    case 'opening-width':
      return 'howOpeningWidth';
    case 'opening-height':
      return 'howOpeningHeight';
    default:
      return 'howSpan';
  }
}

/**
 * Chaves i18n dos 3 pontos (hint curto embaixo do rótulo).
 * @param {SpatialFamily} family
 * @returns {[string, string, string]}
 */
export function spatialPointHintKeys(family) {
  switch (family) {
    case 'ceiling':
      return ['hintCeiling1', 'hintCeiling2', 'hintCeiling3'];
    case 'wall-length':
      return ['hintWall1', 'hintWall2', 'hintWall3'];
    case 'opening-width':
      return ['hintOpenW1', 'hintOpenW2', 'hintOpenW3'];
    case 'opening-height':
      return ['hintOpenH1', 'hintOpenH2', 'hintOpenH3'];
    default:
      return ['hintSpan1', 'hintSpan2', 'hintSpan3'];
  }
}
