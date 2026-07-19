/**
 * Sessão de as-built: gate foto ampla + descrição → guia de medidas.
 */

/**
 * @typedef {'intake'|'guided_measure'|'review'} SessionStage
 * @typedef {'ok'|'recollect'|'absent'|'pending'} MeasureStatus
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
 *   notApplicable: boolean,
 *   status: MeasureStatus,
 *   notes: string,
 *   customLabel: string|null,
 * }} MeasureEntry
 * @typedef {{
 *   id: string,
 *   createdAt: string,
 *   stage: SessionStage,
 *   widePhotoDataUrl: string|null,
 *   widePhotoName: string|null,
 *   basicDescription: string,
 *   roomType: string,
 *   surveyScope: import('./profiles.js').SurveyScope,
 *   measures: Record<string, MeasureEntry>,
 *   slopes: SlopeEntry[],
 *   settings: import('./settings.js').ProjectSettings,
 *   toleranceMm: number,
 *   surveyorName: string,
 *   unitWarnings: string[],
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

import { finalizeTriple } from './consensus.js';
import { computeSlope, formatSlopeReport } from './slope.js';
import { createProjectSettings, updateProjectSettings } from './settings.js';
import { parseTripleToMm, parseUserLinear, roundToPrecision } from './units.js';
import { exportHumanReport } from './export.js';
import {
  createSurveyScope,
  applyProfile,
  setModuleEnabled,
  setQuantity,
  normalizeSurveyScope,
} from './profiles.js';
import { migrateMeasureIds, isCustomMeasureId } from './measureIds.js';

/**
 * Cria uma nova sessão vazia em estágio de intake.
 * @param {{ toleranceMm?: number, surveyorName?: string, settings?: Partial<import('./settings.js').ProjectSettings>, profileId?: string }} [opts]
 * @returns {Session}
 */
export function createSession(opts = {}) {
  const settings = createProjectSettings({
    ...opts.settings,
    toleranceMm:
      typeof opts.toleranceMm === 'number' ? opts.toleranceMm : opts.settings?.toleranceMm,
  });
  const surveyScope = createSurveyScope(opts.profileId || 'generic');
  return {
    id: `sess_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
    createdAt: new Date().toISOString(),
    stage: 'intake',
    widePhotoDataUrl: null,
    widePhotoName: null,
    basicDescription: '',
    roomType: surveyScope.profileId,
    surveyScope,
    measures: {},
    slopes: [],
    settings,
    toleranceMm: settings.toleranceMm,
    surveyorName: opts.surveyorName || '',
    unitWarnings: [],
  };
}

/**
 * Define perfil do cômodo e pré-liga módulos (ainda editáveis).
 * @param {Session} session
 * @param {string} profileId
 * @returns {Session}
 */
export function setSurveyProfile(session, profileId) {
  const surveyScope = applyProfile(session.surveyScope, profileId);
  return {
    ...session,
    surveyScope,
    roomType: surveyScope.profileId,
  };
}

/**
 * Liga/desliga um módulo de checklist (ex.: geladeira, pilar).
 * @param {Session} session
 * @param {string} moduleId
 * @param {boolean} enabled
 * @returns {Session}
 */
export function setSurveyModule(session, moduleId, enabled) {
  const base = normalizeSurveyScope(session.surveyScope);
  return {
    ...session,
    surveyScope: setModuleEnabled(base, moduleId, enabled),
  };
}

/**
 * Quantidade de portas / janelas / rebaixos (1–3).
 * @param {Session} session
 * @param {string} kind
 * @param {number} qty
 * @returns {Session}
 */
export function setSurveyQuantity(session, kind, qty) {
  const base = normalizeSurveyScope(session.surveyScope);
  return {
    ...session,
    surveyScope: setQuantity(base, kind, qty),
  };
}

/**
 * Normaliza sessão restaurada do storage (settings, scope, slopes, measures).
 * @param {Partial<Session>} raw
 * @returns {Session}
 */
export function hydrateSession(raw) {
  const base = createSession();
  if (!raw || typeof raw !== 'object') return base;
  const settings = createProjectSettings({
    ...(raw.settings || {}),
    toleranceMm:
      typeof raw.toleranceMm === 'number' ? raw.toleranceMm : raw.settings?.toleranceMm,
  });
  const surveyScope = normalizeSurveyScope(raw.surveyScope || { profileId: raw.roomType });
  const measures = migrateMeasureIds(
    raw.measures && typeof raw.measures === 'object' ? raw.measures : {}
  );
  return {
    ...base,
    ...raw,
    settings,
    surveyScope,
    roomType: surveyScope.profileId,
    toleranceMm: settings.toleranceMm,
    measures,
    slopes: Array.isArray(raw.slopes) ? raw.slopes : [],
    unitWarnings: Array.isArray(raw.unitWarnings) ? raw.unitWarnings : [],
    stage: raw.stage === 'guided_measure' || raw.stage === 'review' ? raw.stage : 'intake',
  };
}

/**
 * Entrada vazia / de anotação com campos completos.
 * @param {string} measureId
 * @param {string} [notes]
 * @param {Partial<MeasureEntry>} [extra]
 * @returns {MeasureEntry}
 */
export function emptyMeasureEntry(measureId, notes = '', extra = {}) {
  return {
    id: measureId,
    reading1: null,
    reading2: null,
    reading3: null,
    minMm: null,
    maxMm: null,
    meanMm: null,
    medianMm: null,
    asBuiltMm: null,
    safeMm: null,
    finalMm: null,
    spreadMm: null,
    usedMedianForOutlier: false,
    needsRecollect: false,
    notApplicable: false,
    status: 'pending',
    notes: notes || '',
    customLabel: null,
    ...extra,
  };
}

/**
 * Título de exibição: label customizado (extras) ou título do step.
 * @param {{ id: string, title: string }} step
 * @param {MeasureEntry|null|undefined} entry
 * @returns {string}
 */
export function displayMeasureTitle(step, entry) {
  if (entry?.customLabel && String(entry.customLabel).trim()) {
    return String(entry.customLabel).trim();
  }
  if (isCustomMeasureId(step?.id)) {
    return step?.title || step?.id || 'Medida extra';
  }
  return step?.title || step?.id || 'Medida';
}

/**
 * Define o nome livre de uma medida extra.
 * @param {Session} session
 * @param {string} measureId
 * @param {string} customLabel
 * @returns {Session}
 */
export function setMeasureCustomLabel(session, measureId, customLabel) {
  const prev = session.measures[measureId] || emptyMeasureEntry(measureId);
  return {
    ...session,
    measures: {
      ...session.measures,
      [measureId]: {
        ...prev,
        id: measureId,
        customLabel: typeof customLabel === 'string' ? customLabel.trim() || null : null,
      },
    },
  };
}

/**
 * Salva anotação de etapa não-numérica (setup/note/check).
 * @param {Session} session
 * @param {string} stepId
 * @param {string} notes
 * @returns {Session}
 */
export function recordStepNote(session, stepId, notes) {
  return {
    ...session,
    measures: {
      ...session.measures,
      [stepId]: emptyMeasureEntry(stepId, notes, { status: 'ok' }),
    },
  };
}

/**
 * Atualiza configurações do projeto na sessão (unidade, precisão, locale, tolerância…).
 * @param {Session} session
 * @param {Partial<import('./settings.js').ProjectSettings>} patch
 * @returns {Session}
 */
export function setSessionSettings(session, patch) {
  const settings = updateProjectSettings(session.settings || createProjectSettings(), patch);
  return {
    ...session,
    settings,
    toleranceMm: settings.toleranceMm,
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
 * Registra 3 leituras para um ponto de medida e aplica consenso as-built + seguro.
 * Entradas na unidade do projeto (ou com sufixo mm/cm/m); armazenamento sempre em mm.
 * @param {Session} session
 * @param {string} measureId
 * @param {number|string} r1
 * @param {number|string} r2
 * @param {number|string} r3
 * @param {string} [notes]
 * @returns {{ session: Session, result: import('./consensus.js').TripleResult, warnings: string[] }}
 */
/**
 * @param {Session} session
 * @param {string} measureId
 * @param {number|string} r1
 * @param {number|string} r2
 * @param {number|string} r3
 * @param {string} [notes]
 * @param {string} [customLabel]
 */
export function recordTripleMeasure(session, measureId, r1, r2, r3, notes = '', customLabel) {
  const settings = session.settings || createProjectSettings();
  const tol = session.toleranceMm ?? settings.toleranceMm;
  const parsed = parseTripleToMm(r1, r2, r3, settings);
  const warnings = parsed.warnings || [];
  const prev = session.measures[measureId];
  const label =
    typeof customLabel === 'string'
      ? customLabel.trim() || null
      : prev?.customLabel || null;

  if (!parsed.ok) {
    const result = finalizeTriple(null, null, null, tol);
    result.reason = parsed.reason;
    /** @type {MeasureEntry} */
    const entry = {
      id: measureId,
      reading1: null,
      reading2: null,
      reading3: null,
      minMm: null,
      maxMm: null,
      meanMm: null,
      medianMm: null,
      asBuiltMm: null,
      safeMm: null,
      finalMm: null,
      spreadMm: null,
      usedMedianForOutlier: false,
      needsRecollect: true,
      notApplicable: false,
      status: /** @type {const} */ ('recollect'),
      notes: notes || '',
      customLabel: label,
    };
    return {
      session: {
        ...session,
        measures: { ...session.measures, [measureId]: entry },
        unitWarnings: warnings,
      },
      result,
      warnings,
    };
  }

  const [p1, p2, p3] = parsed.mm.map((v) => roundToPrecision(v, settings.precisionMm));
  const result = finalizeTriple(p1, p2, p3, tol);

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
    notApplicable: false,
    status: result.ok ? 'ok' : 'recollect',
    notes: notes || '',
    customLabel: label,
  };

  return {
    session: {
      ...session,
      measures: { ...session.measures, [measureId]: entry },
      unitWarnings: warnings,
    },
    result,
    warnings,
  };
}

/**
 * Marca ponto como ausente / N/A (ex.: sem rodapé nesta parede).
 * Não inventa valor numérico — registra só o fato da ausência.
 * @param {Session} session
 * @param {string} measureId
 * @param {string} [notes]
 * @returns {Session}
 */
export function markMeasureAbsent(session, measureId, notes = '') {
  const prev = session.measures[measureId];
  const noteText =
    (notes || prev?.notes || '').trim() ||
    'Elemento ausente neste trecho/ambiente (N/A).';
  /** @type {MeasureEntry} */
  const entry = {
    id: measureId,
    reading1: null,
    reading2: null,
    reading3: null,
    minMm: null,
    maxMm: null,
    meanMm: null,
    medianMm: null,
    asBuiltMm: null,
    safeMm: null,
    finalMm: null,
    spreadMm: null,
    usedMedianForOutlier: false,
    needsRecollect: false,
    notApplicable: true,
    status: 'absent',
    notes: noteText,
    customLabel: prev?.customLabel || null,
  };
  return {
    ...session,
    measures: { ...session.measures, [measureId]: entry },
  };
}

/**
 * Remove marcação N/A e volta o ponto a pendente (para medir de verdade).
 * @param {Session} session
 * @param {string} measureId
 * @returns {Session}
 */
export function clearMeasureAbsent(session, measureId) {
  const prev = session.measures[measureId];
  if (!prev?.notApplicable) return session;
  const { [measureId]: _removed, ...rest } = session.measures;
  return { ...session, measures: rest };
}

/**
 * Ponto resolvido para progresso: medido OK ou explicitamente ausente.
 * @param {MeasureEntry|undefined|null} entry
 * @returns {boolean}
 */
export function isMeasureResolved(entry) {
  if (!entry) return false;
  if (entry.notApplicable || entry.status === 'absent') return true;
  return entry.asBuiltMm != null && !entry.needsRecollect && entry.status !== 'recollect';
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
  const settings = session.settings || createProjectSettings();
  // Alturas já em mm (vindas dos pontos); L pode vir na unidade do projeto
  let lengthMm = input.lengthMm;
  if (input.lengthAlreadyMm !== true) {
    const p = parseUserLinear(input.lengthMm, settings);
    if (!p.ok) {
      return { ok: false, session, error: p.reason || 'L inválido.' };
    }
    lengthMm = p.mm;
  }
  const result = computeSlope(input.h1Mm, input.h2Mm, lengthMm);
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
 * Exporta resumo textual (delegado ao módulo de export com SI/labels).
 * @param {Session} session
 * @param {import('./guide.js').GuideStep[]} steps
 * @returns {string}
 */
export function exportSummaryText(session, steps) {
  return exportHumanReport(hydrateSession(session), steps || []);
}
