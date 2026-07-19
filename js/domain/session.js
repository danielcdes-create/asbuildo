/**
 * Sessão de as-built: gate foto ampla + descrição → guia de medidas.
 */

/**
 * @typedef {'intake'|'guided_measure'|'review'} SessionStage
 * @typedef {{
 *   id: string,
 *   reading1: number|null,
 *   reading2: number|null,
 *   reading3: number|null,
 *   minMm: number|null,
 *   maxMm: number|null,
 *   meanMm: number|null,
 *   medianMm: number|null,
 *   asBuiltMm: number|null,
 *   safeMm: number|null,
 *   finalMm: number|null,
 *   spreadMm: number|null,
 *   usedMedianForOutlier: boolean,
 *   needsRecollect: boolean,
 *   notes: string,
 * }} MeasureEntry
 * @typedef {{
 *   id: string,
 *   createdAt: string,
 *   stage: SessionStage,
 *   widePhotoDataUrl: string|null,
 *   widePhotoName: string|null,
 *   basicDescription: string,
 *   roomType: string,
 *   measures: Record<string, MeasureEntry>,
 *   slopes: SlopeEntry[],
 *   toleranceMm: number,
 *   surveyorName: string,
 * }} Session
 * @typedef {{
 *   id: string,
 *   point1Id: string,
 *   point2Id: string,
 *   point1Label: string,
 *   point2Label: string,
 *   h1Mm: number,
 *   h2Mm: number,
 *   lengthMm: number,
 *   deltaHMm: number,
 *   percent: number,
 *   ratioLabel: string,
 *   degrees: number,
 *   directionNote: string,
 *   whichHigher: string|null,
 *   isNotable: boolean,
 *   isHigh: boolean,
 * }} SlopeEntry
 */

import { DEFAULT_TOLERANCE_MM, finalizeTriple } from './consensus.js';
import { computeSlope, formatSlopeReport } from './slope.js';

/**
 * Cria uma nova sessão vazia em estágio de intake.
 * @param {{ toleranceMm?: number, surveyorName?: string }} [opts]
 * @returns {Session}
 */
export function createSession(opts = {}) {
  return {
    id: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    createdAt: new Date().toISOString(),
    stage: 'intake',
    widePhotoDataUrl: null,
    widePhotoName: null,
    basicDescription: '',
    roomType: 'cozinha_area_servico',
    measures: {},
    slopes: [],
    toleranceMm:
      typeof opts.toleranceMm === 'number' && opts.toleranceMm >= 0
        ? opts.toleranceMm
        : DEFAULT_TOLERANCE_MM,
    surveyorName: opts.surveyorName || '',
  };
}

/**
 * Foto ampla válida: string data URL ou referência não vazia.
 * @param {Session} session
 * @returns {boolean}
 */
export function hasWidePhoto(session) {
  if (!session) return false;
  const url = session.widePhotoDataUrl;
  return typeof url === 'string' && url.trim().length > 0;
}

/**
 * Descrição básica: texto não vazio (após trim).
 * @param {Session} session
 * @returns {boolean}
 */
export function hasBasicDescription(session) {
  if (!session) return false;
  return typeof session.basicDescription === 'string' && session.basicDescription.trim().length > 0;
}

/**
 * Gate: foto ampla + descrição básica registrados.
 * @param {Session} session
 * @returns {boolean}
 */
export function canAccessMeasureGuide(session) {
  return hasWidePhoto(session) && hasBasicDescription(session);
}

/**
 * Define foto ampla na sessão (sem avançar estágio).
 * @param {Session} session
 * @param {string} dataUrl
 * @param {string} [fileName]
 * @returns {Session}
 */
export function setWidePhoto(session, dataUrl, fileName = null) {
  return {
    ...session,
    widePhotoDataUrl: typeof dataUrl === 'string' ? dataUrl : null,
    widePhotoName: fileName || session.widePhotoName,
  };
}

/**
 * Define descrição básica.
 * @param {Session} session
 * @param {string} description
 * @returns {Session}
 */
export function setBasicDescription(session, description) {
  return {
    ...session,
    basicDescription: typeof description === 'string' ? description : '',
  };
}

/**
 * Tenta avançar do intake para o guia de medidas.
 * @param {Session} session
 * @returns {{ ok: true, session: Session } | { ok: false, session: Session, error: string }}
 */
export function advanceFromIntake(session) {
  if (!hasWidePhoto(session) && !hasBasicDescription(session)) {
    return {
      ok: false,
      session,
      error: 'Envie uma foto ampla do local e preencha a descrição básica antes de continuar.',
    };
  }
  if (!hasWidePhoto(session)) {
    return {
      ok: false,
      session,
      error: 'A foto ampla do local é obrigatória antes das orientações de medida.',
    };
  }
  if (!hasBasicDescription(session)) {
    return {
      ok: false,
      session,
      error: 'A descrição básica do ambiente é obrigatória antes das orientações de medida.',
    };
  }
  return {
    ok: true,
    session: { ...session, stage: 'guided_measure' },
  };
}

/**
 * Obtém steps de medida apenas se o gate estiver satisfeito.
 * @param {Session} session
 * @param {import('./guide.js').GuideStep[]} allSteps
 * @returns {{ ok: true, steps: import('./guide.js').GuideStep[] } | { ok: false, steps: [], error: string }}
 */
export function getMeasureStepsIfAllowed(session, allSteps) {
  if (!canAccessMeasureGuide(session)) {
    return {
      ok: false,
      steps: [],
      error:
        'Orientações de medidas e ângulos só ficam disponíveis após registrar foto ampla e descrição básica.',
    };
  }
  return { ok: true, steps: allSteps };
}

/**
 * @param {string|number} raw
 * @returns {number|null}
 */
function parseInputOrder(raw) {
  const n = Number(String(raw).replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Registra 3 leituras para um ponto de medida e aplica consenso as-built + seguro.
 * @param {Session} session
 * @param {string} measureId
 * @param {number|string} r1
 * @param {number|string} r2
 * @param {number|string} r3
 * @param {string} [notes]
 * @returns {{ session: Session, result: import('./consensus.js').TripleResult }}
 */
export function recordTripleMeasure(session, measureId, r1, r2, r3, notes = '') {
  const result = finalizeTriple(r1, r2, r3, session.toleranceMm);

  const p1 = parseInputOrder(r1);
  const p2 = parseInputOrder(r2);
  const p3 = parseInputOrder(r3);

  /** @type {MeasureEntry} */
  const entry = {
    id: measureId,
    reading1: p1,
    reading2: p2,
    reading3: p3,
    minMm: result.minMm,
    maxMm: result.maxMm,
    meanMm: result.meanMm,
    medianMm: result.medianMm,
    asBuiltMm: result.ok ? result.asBuiltMm : null,
    safeMm: result.safeMm,
    finalMm: result.ok ? result.finalMm : null,
    spreadMm: result.spreadMm,
    usedMedianForOutlier: Boolean(result.usedMedianForOutlier),
    needsRecollect: result.needsRecollect,
    notes: notes || '',
  };

  return {
    session: {
      ...session,
      measures: { ...session.measures, [measureId]: entry },
    },
    result,
  };
}

/**
 * Avança para revisão.
 * @param {Session} session
 * @returns {Session}
 */
export function goToReview(session) {
  if (!canAccessMeasureGuide(session)) return session;
  return { ...session, stage: 'review' };
}

/**
 * Volta ao guia de medidas a partir da revisão.
 * @param {Session} session
 * @returns {Session}
 */
export function backToGuide(session) {
  if (!canAccessMeasureGuide(session)) return session;
  return { ...session, stage: 'guided_measure' };
}

/**
 * Pontos de pé-direito já coletados (as-built aceito) para cálculo de inclinação.
 * @param {Session} session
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
 * @param {Session} session
 * @param {{
 *   point1Id: string,
 *   point2Id: string,
 *   point1Label?: string,
 *   point2Label?: string,
 *   h1Mm: number|string,
 *   h2Mm: number|string,
 *   lengthMm: number|string,
 *   directionNote?: string,
 * }} input
 * @returns {{ ok: true, session: Session, entry: SlopeEntry, report: string }
 *          | { ok: false, session: Session, error: string }}
 */
export function addSlope(session, input) {
  const result = computeSlope(input.h1Mm, input.h2Mm, input.lengthMm);
  if (!result.ok) {
    return { ok: false, session, error: result.reason || 'Não foi possível calcular a inclinação.' };
  }
  /** @type {SlopeEntry} */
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
  return {
    ok: true,
    session: { ...session, slopes: [...(session.slopes || []), entry] },
    entry,
    report,
  };
}

/**
 * Remove uma inclinação pelo id.
 * @param {Session} session
 * @param {string} slopeId
 * @returns {Session}
 */
export function removeSlope(session, slopeId) {
  return {
    ...session,
    slopes: (session.slopes || []).filter((s) => s.id !== slopeId),
  };
}

/**
 * Exporta resumo textual das medidas (as-built + seguro + intervalo + inclinações).
 * @param {Session} session
 * @param {import('./guide.js').GuideStep[]} steps
 * @returns {string}
 */
export function exportSummaryText(session, steps) {
  const lines = [
    'ASBUILDO — Resumo de as-built',
    `Sessão: ${session.id}`,
    `Data: ${session.createdAt}`,
    `Responsável: ${session.surveyorName || '(não informado)'}`,
    `Descrição: ${session.basicDescription}`,
    `Tolerância de recoleta (spread máx.): ${session.toleranceMm} mm`,
    '',
    'Regra: 3 leituras → as-built = média (mediana se outlier); seguro/encaixe = mínimo; sempre min–máx.',
    '',
  ];
  for (const step of steps) {
    if (step.kind !== 'measure') continue;
    const m = session.measures[step.id];
    if (!m) {
      lines.push(`- [${step.id}] ${step.title}: (não coletada)`);
      continue;
    }
    if (m.needsRecollect || m.asBuiltMm === null) {
      const band =
        m.minMm != null && m.maxMm != null ? ` intervalo observado ${m.minMm}–${m.maxMm} mm` : '';
      lines.push(`- [${step.id}] ${step.title}: RECOLETA NECESSÁRIA${band}`);
    } else {
      const method = m.usedMedianForOutlier ? 'mediana/outlier' : 'média';
      lines.push(
        `- [${step.id}] ${step.title}: as-built ${m.asBuiltMm} mm (${method}); ` +
          `seguro(mín) ${m.safeMm} mm; intervalo ${m.minMm}–${m.maxMm} mm`
      );
    }
    if (m.notes) lines.push(`  Notas: ${m.notes}`);
  }

  lines.push('', 'Inclinações de pé-direito (Δh/L):', '');
  const slopes = session.slopes || [];
  if (slopes.length === 0) {
    lines.push('(nenhuma inclinação calculada)');
  } else {
    for (const s of slopes) {
      const rep = formatSlopeReport(
        {
          ok: true,
          h1Mm: s.h1Mm,
          h2Mm: s.h2Mm,
          lengthMm: s.lengthMm,
          deltaHMm: s.deltaHMm,
          percent: s.percent,
          ratioLabel: s.ratioLabel,
          degrees: s.degrees,
          whichHigher: s.whichHigher,
          isLevel: s.deltaHMm === 0,
          isNotable: s.isNotable,
          isHigh: s.isHigh,
        },
        {
          point1Label: s.point1Label,
          point2Label: s.point2Label,
          directionNote: s.directionNote,
        }
      );
      lines.push(rep, '');
    }
  }
  return lines.join('\n');
}
