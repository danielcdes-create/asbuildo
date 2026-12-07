// @ts-check
/**
 * Provas de esquadro por vão (porta/janela/corrida), catálogo e Modo Pro.
 * Módulo folha extraído de `audit.js` para manter `js/domain/` 100% acíclico.
 */

import { isActiveMeasure } from './measureAvailability.js';
import { activeSurveyProject, isFocusedProject } from './surveyProjects.js';

/** Limite de |D1 − D2| no vão (mais apertado que as diagonais do ambiente, 30 mm). */
export const OPENING_DIAGONAL_SPREAD_MM = 15;

const OPENING_DIAGONAL_RE = /^(?:pro_)?(door|window|cabinet_run)_(\d+)_diagonal_([12])$/;

/**
 * @typedef {{
 *   type: string,
 *   n: string,
 *   id: string,
 *   title: string,
 *   source: 'catalog'|'pro',
 *   d1Mm: number|null,
 *   d2Mm: number|null,
 *   spreadMm: number|null,
 *   spreadOk?: boolean|null,
 *   squareOk: boolean|null,
 *   geometryStatus?: string,
 *   hypothesis?: string,
 *   thresholdMm: number,
 *   d1Id: string,
 *   d2Id: string,
 *   pointsConfirmed?: boolean,
 *   planeConfirmed?: boolean,
 * }} OpeningSquareProof
 */

/**
 * @param {string} type
 * @param {string} n
 */
function titleForOpeningSquare(type, n) {
  const labels = { door: 'Porta', window: 'Janela', cabinet_run: 'Corrida de armário' };
  return `${labels[type] || type} ${n}`;
}

/**
 * Provas de esquadro por vão (porta/janela/corrida), catálogo e Modo Pro.
 * Não inclui as diagonais do ambiente (`diagonal_1` / `diagonal_2`).
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {OpeningSquareProof[]}
 */
export function listOpeningSquareProofs(session) {
  const measures =
    session?.measures && typeof session.measures === 'object' ? session.measures : {};
  if (session && isFocusedProject(session)) {
    const proj = activeSurveyProject(session);
    const d1Id = `target_${proj.id}::diagonal_a`;
    const d2Id = `target_${proj.id}::diagonal_b`;
    const e1 = measures[d1Id] || measures[`target_${proj.id}_diagonal_a`];
    const e2 = measures[d2Id] || measures[`target_${proj.id}_diagonal_b`];
    const d1Mm = e1 && isActiveMeasure(e1) && Number.isFinite(e1.asBuiltMm) ? e1.asBuiltMm : null;
    const d2Mm = e2 && isActiveMeasure(e2) && Number.isFinite(e2.asBuiltMm) ? e2.asBuiltMm : null;
    if (d1Mm == null && d2Mm == null) return [];
    const spreadMm = d1Mm != null && d2Mm != null ? Math.abs(d1Mm - d2Mm) : null;
    const spreadOk = spreadMm != null ? spreadMm <= OPENING_DIAGONAL_SPREAD_MM : null;
    const pointsConfirmed = Boolean(
      (e1 && isActiveMeasure(e1) && e1.pointsConfirmed) ||
      (e2 && isActiveMeasure(e2) && e2.pointsConfirmed)
    );
    const planeConfirmed = Boolean(
      (e1 && isActiveMeasure(e1) && e1.planeConfirmed) ||
      (e2 && isActiveMeasure(e2) && e2.planeConfirmed)
    );
    const geometryConfirmed = Boolean(pointsConfirmed && planeConfirmed);
    return [
      {
        type: proj.kind,
        n: '1',
        id: proj.id,
        title: proj.name || proj.id,
        source: 'catalog',
        d1Mm,
        d2Mm,
        spreadMm,
        spreadOk,
        squareOk: geometryConfirmed ? spreadOk === true : null,
        geometryStatus: geometryConfirmed
          ? spreadOk === false
            ? 'fail'
            : spreadOk === true
              ? 'pass'
              : 'insufficient_data'
          : 'insufficient_data',
        hypothesis: 'opening_rectangle',
        pointsConfirmed,
        planeConfirmed,
        thresholdMm: OPENING_DIAGONAL_SPREAD_MM,
        d1Id,
        d2Id,
      },
    ];
  }
  /** @type {Map<string, OpeningSquareProof>} */
  const byKey = new Map();
  for (const [id, entry] of Object.entries(measures)) {
    const m = id.match(OPENING_DIAGONAL_RE);
    if (!m || !entry || typeof entry !== 'object') continue;
    const active = isActiveMeasure(entry);
    const type = m[1];
    const n = m[2];
    const which = m[3];
    const source = id.startsWith('pro_') ? 'pro' : 'catalog';
    const key = `${source}:${type}_${n}`;
    const prev = byKey.get(key) || {
      type,
      n,
      id: `${type}_${n}`,
      title: titleForOpeningSquare(type, n),
      source,
      d1Mm: null,
      d2Mm: null,
      spreadMm: null,
      spreadOk: null,
      squareOk: null,
      geometryStatus: 'insufficient_data',
      hypothesis: 'opening_rectangle',
      pointsConfirmed: false,
      planeConfirmed: false,
      thresholdMm: OPENING_DIAGONAL_SPREAD_MM,
      d1Id: source === 'pro' ? `pro_${type}_${n}_diagonal_1` : `${type}_${n}_diagonal_1`,
      d2Id: source === 'pro' ? `pro_${type}_${n}_diagonal_2` : `${type}_${n}_diagonal_2`,
    };
    const val = active && Number.isFinite(entry.asBuiltMm) ? entry.asBuiltMm : null;
    if (which === '1') prev.d1Mm = val;
    else prev.d2Mm = val;
    if (active) {
      prev.pointsConfirmed = Boolean(prev.pointsConfirmed || entry.pointsConfirmed);
      prev.planeConfirmed = Boolean(prev.planeConfirmed || entry.planeConfirmed);
    }
    byKey.set(key, prev);
  }
  const out = [];
  for (const row of byKey.values()) {
    if (row.d1Mm == null && row.d2Mm == null) continue;
    if (row.d1Mm != null && row.d2Mm != null) {
      row.spreadMm = Math.abs(row.d1Mm - row.d2Mm);
      row.spreadOk = row.spreadMm <= OPENING_DIAGONAL_SPREAD_MM;
    }
    const geometryConfirmed = Boolean(row.pointsConfirmed && row.planeConfirmed);
    row.geometryStatus = geometryConfirmed
      ? row.spreadOk === false
        ? 'fail'
        : row.spreadOk === true
          ? 'pass'
          : 'insufficient_data'
      : 'insufficient_data';
    row.hypothesis = 'opening_rectangle';
    row.squareOk = geometryConfirmed ? row.spreadOk === true : null;
    out.push(row);
  }
  return out.sort((a, b) => a.id.localeCompare(b.id) || a.source.localeCompare(b.source));
}
