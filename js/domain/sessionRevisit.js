// @ts-check
/**
 * Revisita: diff entre dois as-built da MESMA sala, capturados em visitas
 * diferentes (ex.: levantamento pré-instalação vs. reconferência pós-obra).
 *
 * Estruturalmente parecido com designCompare.js (que compara projeto vs.
 * as-built dentro de UMA sessão), mas aqui comparamos dois valores as-built
 * — um de cada sessão — então a lógica é escrita à parte (não reaproveita
 * computeDesignDelta, cuja assinatura é para designMm vs asBuiltMm de uma
 * única entrada).
 */

/**
 * @typedef {{
 *   id: string,
 *   title: string,
 *   oldMm: number|null,
 *   newMm: number|null,
 *   deltaMm: number|null,
 *   kind: 'same'|'changed'|'new'|'removed',
 * }} RevisitDiffRow
 */

/**
 * Valor as-built "presente" para fins de diff: entrada existe, não está
 * marcada N/A, e asBuiltMm é um número finito. `needsRecollect` sozinho
 * NÃO torna a entrada ausente (é apenas um alerta, não zera o valor).
 * @param {import('./session.js').MeasureEntry|undefined} entry
 * @returns {boolean}
 */
function isPresent(entry) {
  return !!entry && entry.notApplicable !== true && Number.isFinite(entry.asBuiltMm);
}

/**
 * @param {number} mm
 * @returns {number}
 */
function roundMm(mm) {
  return Math.round(mm * 1000) / 1000;
}

/**
 * Título preferindo customLabel (do lado presente), caindo para step.title.
 * @param {import('./session.js').MeasureEntry|undefined} oldEntry
 * @param {import('./session.js').MeasureEntry|undefined} newEntry
 * @param {import('./guide.js').GuideStep} step
 * @returns {string}
 */
function resolveTitle(oldEntry, newEntry, step) {
  const fromNew =
    newEntry?.customLabel && String(newEntry.customLabel).trim()
      ? String(newEntry.customLabel).trim()
      : null;
  if (fromNew) return fromNew;
  const fromOld =
    oldEntry?.customLabel && String(oldEntry.customLabel).trim()
      ? String(oldEntry.customLabel).trim()
      : null;
  if (fromOld) return fromOld;
  return step.title;
}

/**
 * Diferença entre as-built de duas sessões da mesma sala (visitas distintas).
 * @param {import('./session.js').Session} oldSession
 * @param {import('./session.js').Session} newSession
 * @param {import('./guide.js').GuideStep[]} measureSteps
 * @param {number} toleranceMm
 * @returns {RevisitDiffRow[]}
 */
export function diffSessionMeasures(oldSession, newSession, measureSteps, toleranceMm) {
  /** @type {RevisitDiffRow[]} */
  const rows = [];
  const steps = Array.isArray(measureSteps)
    ? measureSteps.filter((s) => s?.kind === 'measure')
    : [];
  const tol =
    typeof toleranceMm === 'number' && Number.isFinite(toleranceMm) && toleranceMm >= 0
      ? toleranceMm
      : 0;

  for (const step of steps) {
    const oldEntry = oldSession?.measures?.[step.id];
    const newEntry = newSession?.measures?.[step.id];
    const oldOk = isPresent(oldEntry);
    const newOk = isPresent(newEntry);

    if (!oldOk && !newOk) continue;

    const title = resolveTitle(oldEntry, newEntry, step);

    if (!oldOk && newOk) {
      rows.push({
        id: step.id,
        title,
        oldMm: null,
        newMm: roundMm(/** @type {number} */ (newEntry?.asBuiltMm)),
        deltaMm: null,
        kind: 'new',
      });
      continue;
    }

    if (oldOk && !newOk) {
      rows.push({
        id: step.id,
        title,
        oldMm: roundMm(/** @type {number} */ (oldEntry?.asBuiltMm)),
        newMm: null,
        deltaMm: null,
        kind: 'removed',
      });
      continue;
    }

    const oldMm = roundMm(/** @type {number} */ (oldEntry?.asBuiltMm));
    const newMm = roundMm(/** @type {number} */ (newEntry?.asBuiltMm));
    const deltaMm = roundMm(newMm - oldMm);
    rows.push({
      id: step.id,
      title,
      oldMm,
      newMm,
      deltaMm,
      kind: Math.abs(deltaMm) > tol ? 'changed' : 'same',
    });
  }

  return rows;
}

/**
 * Contagens por tipo de resultado do diff.
 * @param {RevisitDiffRow[]} rows
 * @returns {{ total: number, sameCount: number, changedCount: number, newCount: number, removedCount: number }}
 */
export function summarizeRevisitDiff(rows) {
  const list = Array.isArray(rows) ? rows : [];
  let sameCount = 0;
  let changedCount = 0;
  let newCount = 0;
  let removedCount = 0;
  for (const row of list) {
    if (row?.kind === 'same') sameCount += 1;
    else if (row?.kind === 'changed') changedCount += 1;
    else if (row?.kind === 'new') newCount += 1;
    else if (row?.kind === 'removed') removedCount += 1;
  }
  return { total: list.length, sameCount, changedCount, newCount, removedCount };
}

/**
 * Linha legível para uma linha do diff. `fmt` é fornecido pelo chamador
 * (formatação de unidade/locale não é responsabilidade deste módulo).
 * @param {RevisitDiffRow} row
 * @param {(mm: number) => string} fmt
 * @returns {string}
 */
export function formatRevisitRow(row, fmt) {
  const oldStr = row.oldMm == null ? '—' : fmt(row.oldMm);
  const newStr = row.newMm == null ? '—' : fmt(row.newMm);
  let line = `${row.title}: ${oldStr} → ${newStr}`;
  if (row.kind === 'changed' && row.deltaMm != null) {
    const sign = row.deltaMm > 0 ? '+' : '';
    line += ` (Δ ${sign}${fmt(row.deltaMm)})`;
  }
  return line;
}
