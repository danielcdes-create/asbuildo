/**
 * Sessão de as-built: gate foto ampla + descrição → guia de medidas.
 */

/**
 * @typedef {'intake'|'guided_measure'|'review'} SessionStage
 * @typedef {{ id: string, reading1: number|null, reading2: number|null, reading3: number|null, finalMm: number|null, needsRecollect: boolean, notes: string }} MeasureEntry
 * @typedef {{
 *   id: string,
 *   createdAt: string,
 *   stage: SessionStage,
 *   widePhotoDataUrl: string|null,
 *   widePhotoName: string|null,
 *   basicDescription: string,
 *   roomType: string,
 *   measures: Record<string, MeasureEntry>,
 *   toleranceMm: number,
 *   surveyorName: string,
 * }} Session
 */

import { DEFAULT_TOLERANCE_MM, finalizeTriple } from './consensus.js';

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
 * Registra 3 leituras para um ponto de medida e aplica consenso.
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
  const entry = {
    id: measureId,
    reading1: result.readingsMm[0] ?? null,
    reading2: result.readingsMm[1] ?? null,
    reading3: result.readingsMm[2] ?? null,
    finalMm: result.ok ? result.finalMm : null,
    needsRecollect: result.needsRecollect,
    notes: notes || '',
  };
  // Preserve original order of inputs for display when all three parsed
  if (result.readingsMm.length === 3) {
    const p1 = Number(String(r1).replace(',', '.'));
    const p2 = Number(String(r2).replace(',', '.'));
    const p3 = Number(String(r3).replace(',', '.'));
    if (Number.isFinite(p1) && Number.isFinite(p2) && Number.isFinite(p3)) {
      entry.reading1 = p1;
      entry.reading2 = p2;
      entry.reading3 = p3;
    }
  }
  return {
    session: {
      ...session,
      measures: { ...session.measures, [measureId]: entry },
    },
    result,
  };
}

/**
 * Avança para revisão se houver ao menos um final aceito (ou permite revisão a qualquer momento no guia).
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
 * Exporta resumo textual das medidas finais.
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
    `Tolerância de consenso: ${session.toleranceMm} mm`,
    '',
    'Medidas finais (mediana de 3 leituras, spread ≤ tolerância):',
    '',
  ];
  for (const step of steps) {
    if (step.kind !== 'measure') continue;
    const m = session.measures[step.id];
    if (!m) {
      lines.push(`- [${step.id}] ${step.title}: (não coletada)`);
      continue;
    }
    if (m.needsRecollect || m.finalMm === null) {
      lines.push(`- [${step.id}] ${step.title}: RECOLETA NECESSÁRIA`);
    } else {
      lines.push(`- [${step.id}] ${step.title}: ${m.finalMm} mm`);
    }
    if (m.notes) lines.push(`  Notas: ${m.notes}`);
  }
  return lines.join('\n');
}
