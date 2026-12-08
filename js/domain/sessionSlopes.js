// @ts-check
/**
 * Inclinações de teto: pontos de pé-direito coletados + registro/remoção.
 * Extraído de session.js (achado baixo "god module" da auditoria 2026-07-25).
 */

import { computeSlope, formatSlopeReport } from './slope.js';
import { createProjectSettings } from './settings.js';
import { parseUserLinear } from './units.js';
import { invalidateFrozenDocument } from './documentState.js';

/**
 * Pontos de pé-direito já coletados (as-built aceito) para cálculo de inclinação.
 * @param {import('./session.js').Session} session
 * @param {import('./guide.js').GuideStep[]} steps
 * @returns {{ id: string, label: string, heightMm: number }[]}
 */
export function listCeilingHeights(session, steps) {
  const out = [];
  for (const step of steps) {
    if (step.kind !== 'measure') continue;
    if (!String(step.id).startsWith('ceiling_')) continue;
    if (step.id === 'ceiling_sampling_plan' || step.id === 'ceiling_extremes_note') continue;
    const m = session.measures[step.id];
    if (!m || m.needsRecollect || m.asBuiltMm == null) continue;
    out.push({ id: step.id, label: step.title, heightMm: m.asBuiltMm });
  }
  return out;
}

/**
 * Registra uma inclinação entre dois pontos (h1, h2) com L horizontal.
 * @param {import('./session.js').Session} session
 * @param {{
 *   point1Id: string,
 *   point2Id: string,
 *   point1Label?: string,
 *   point2Label?: string,
 *   h1Mm: number|string,
 *   h2Mm: number|string,
 *   lengthMm: number|string,
 *   lengthAlreadyMm?: boolean,
 *   directionNote?: string,
 * }} input
 * @returns {{ ok: true, session: import('./session.js').Session, entry: import('./session.js').SlopeEntry, report: string }
 *          | { ok: false, session: import('./session.js').Session, reason: string }}
 */
export function addSlope(session, input) {
  const settings = session.settings || createProjectSettings();
  // Alturas já em mm (vindas dos pontos); L pode vir na unidade do projeto
  let lengthMm = input.lengthMm;
  if (input.lengthAlreadyMm !== true) {
    const p = parseUserLinear(input.lengthMm, settings);
    if (p.ok === false) {
      return { ok: false, session, reason: p.reason || 'L inválido.' };
    }
    lengthMm = p.mm;
  }
  const result = computeSlope(input.h1Mm, input.h2Mm, lengthMm);
  if (!result.ok) {
    return {
      ok: false,
      session,
      reason: result.reason || 'Não foi possível calcular a inclinação.',
    };
  }
  /** @type {import('./session.js').SlopeEntry} */
  const entry = {
    id: `slope_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    point1Id: input.point1Id || 'p1',
    point2Id: input.point2Id || 'p2',
    point1Label: input.point1Label || input.point1Id || 'Ponto 1',
    point2Label: input.point2Label || input.point2Id || 'Ponto 2',
    h1Mm: result.h1Mm,
    h2Mm: result.h2Mm,
    lengthMm: result.lengthMm,
    deltaHMm: result.deltaHMm,
    percent: result.percent,
    ratioLabel: result.ratioLabel,
    degrees: result.degrees,
    directionNote: (input.directionNote || '').trim(),
    whichHigher: result.whichHigher,
    isNotable: result.isNotable,
    isHigh: result.isHigh,
  };
  const report = formatSlopeReport(result, {
    point1Label: entry.point1Label,
    point2Label: entry.point2Label,
    directionNote: entry.directionNote,
  });
  const next = {
    ...session,
    slopes: [...(session.slopes || []), entry],
    slopeRemovedIds: (session.slopeRemovedIds || []).filter((id) => id !== entry.id),
  };
  return {
    ok: true,
    session: invalidateFrozenDocument(next, 'slope_added', { projectId: 'whole' }),
    entry,
    report,
  };
}

/**
 * Remove uma inclinação pelo id e registra tombstone para não ressuscitar na reconciliação.
 * @param {import('./session.js').Session} session
 * @param {string} slopeId
 * @returns {import('./session.js').Session}
 */
export function removeSlope(session, slopeId) {
  const cleanId = typeof slopeId === 'string' ? slopeId.trim() : '';
  const prevSlopes = Array.isArray(session.slopes) ? session.slopes : [];
  const nextSlopes = prevSlopes.filter((s) => s.id !== cleanId);
  const prevRemoved = Array.isArray(session.slopeRemovedIds)
    ? session.slopeRemovedIds.filter((id) => typeof id === 'string' && id)
    : [];
  const nextRemoved =
    cleanId && !prevRemoved.includes(cleanId) ? [...prevRemoved, cleanId] : prevRemoved;
  const next = {
    ...session,
    slopes: nextSlopes,
    slopeRemovedIds: nextRemoved,
  };
  return nextSlopes.length !== prevSlopes.length
    ? invalidateFrozenDocument(next, 'slope_removed', { projectId: 'whole' })
    : next;
}
