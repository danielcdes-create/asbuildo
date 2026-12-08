// @ts-check
/** Current observations usable by geometry and publication. Historical rows stay in the session. */
import { computeTripleStats, roundMm } from './consensus.js';

/** Evidence consistency is checked at every numeric boundary, including direct API callers. */
export function measureEvidenceIssues(entry) {
  if (!entry || entry.notApplicable || ['absent', 'later', 'unmeasured'].includes(entry.status))
    return [];
  if (
    entry.asBuiltMm != null &&
    (typeof entry.asBuiltMm !== 'number' || !Number.isFinite(entry.asBuiltMm))
  ) {
    return ['asBuiltMm inválido'];
  }
  const observations = [entry?.reading1, entry?.reading2, entry?.reading3];
  const anyReadingPresent = observations.some((v) => v != null);
  const allReadingsFinite = observations.every((v) => typeof v === 'number' && Number.isFinite(v));
  if (!allReadingsFinite) {
    if (
      anyReadingPresent &&
      entry.asBuiltMm != null &&
      entry.observationLimitation !== 'summary_only'
    ) {
      return ['trio de leituras incompleto para asBuiltMm'];
    }
    return [];
  }
  const stats = computeTripleStats(observations[0], observations[1], observations[2]);
  const issues = [];
  const differs = (value, expected) =>
    value != null &&
    (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value - expected) > 0.000001);
  for (const key of ['minMm', 'maxMm', 'meanMm', 'medianMm', 'spreadMm'])
    if (differs(entry[key], stats[key])) issues.push(`${key} diverge das leituras`);
  const method =
    entry.adoptionMethod ||
    (entry.usedMedianForOutlier || entry.spreadAccepted ? 'median' : 'mean');
  if (!['mean', 'median', 'justified_selection'].includes(method))
    issues.push('método de adoção incompatível com o trio observado');
  const expected = method === 'mean' ? stats.meanMm : method === 'median' ? stats.medianMm : null;
  if (expected != null) {
    for (const key of ['asBuiltMm', 'adoptedValueMm'])
      if (
        differs(entry[key], expected) &&
        differs(entry[key], roundMm(expected)) &&
        differs(entry[key], Math.round(expected))
      )
        issues.push(`${key} diverge do método ${method}`);
  }
  if (entry.asBuiltMm != null && differs(entry.finalMm, entry.asBuiltMm))
    issues.push('finalMm diverge do valor adotado');
  if (entry.asBuiltMm != null && differs(entry.adoptedValueMm, entry.asBuiltMm))
    issues.push('adoptedValueMm diverge de asBuiltMm');
  if (method === 'justified_selection') {
    if (!String(entry.adoptionReason || '').trim()) issues.push('seleção sem justificativa');
    for (const key of ['asBuiltMm', 'adoptedValueMm'])
      if (
        entry[key] != null &&
        !observations.some(
          (value) =>
            typeof entry[key] === 'number' &&
            (Math.abs(entry[key] - value) <= 0.000001 ||
              Math.abs(entry[key] - roundMm(value)) <= 0.000001)
        )
      )
        issues.push(`${key} não corresponde a uma leitura selecionada`);
  }
  return issues;
}

/** @param {Record<string, any>|null|undefined} session @param {string} id */
export function measureConflictFor(session, id) {
  return (
    Object.values(session?.measureConflicts || {}).find((row) => row?.measureId === id) || null
  );
}

/** @param {Record<string, any>|null|undefined} entry */
export function isActiveMeasure(entry) {
  return Boolean(
    entry &&
    !entry.notApplicable &&
    !entry.measureLater &&
    !entry.needsRecollect &&
    !['absent', 'later', 'unmeasured', 'recollect'].includes(entry.status) &&
    !entry.evidenceIssues?.length &&
    !measureEvidenceIssues(entry).length
  );
}

/** @param {Record<string, any>|null|undefined} session @param {string} id */
export function publishableMeasure(session, id) {
  const entry = session?.measures?.[id];
  return isActiveMeasure(entry) && !measureConflictFor(session, id) ? entry : null;
}

/** Non-mutating view: disputed/quarantined numbers are never active conclusions. */
export function withPublicationMeasures(session) {
  if (session == null) return session;
  const measures = { ...session?.measures };
  for (const [id, entry] of Object.entries(measures)) {
    const conflict = measureConflictFor(session, id);
    const evidenceIssues = entry?.evidenceIssues?.length
      ? entry.evidenceIssues
      : measureEvidenceIssues(entry);
    const inconsistent = Boolean(evidenceIssues.length);
    if (!conflict && !inconsistent) continue;
    measures[id] = {
      ...entry,
      status: 'recollect',
      needsRecollect: true,
      notApplicable: false,
      measureLater: false,
      asBuiltMm: null,
      finalMm: null,
      safeMm: null,
      adoptedValueMm: null,
      meanMm: null,
      medianMm: null,
      minMm: null,
      maxMm: null,
      reading1: null,
      reading2: null,
      reading3: null,
      ...(inconsistent ? { evidenceIssues } : {}),
      notes:
        entry.notes?.startsWith('CONFLITO / CONFLICT:') ||
        entry.notes?.startsWith('EVIDÊNCIA INCONSISTENTE:')
          ? entry.notes
          : (conflict
              ? 'CONFLITO / CONFLICT: resolver versões antes de liberar a cota. '
              : 'EVIDÊNCIA INCONSISTENTE: conferir leituras, estatísticas e adoção antes de liberar a cota. ') +
            (entry.notes || ''),
    };
  }
  return { ...session, measures };
}
