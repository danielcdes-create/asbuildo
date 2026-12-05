// @ts-check
/**
 * Helpers de sessão/escopo partilhados pelos controllers (sem DOM).
 */

import { createProjectSettings } from '../domain/settings.js';
import { GUIDE_STEPS, getAllSteps, getMeasureSteps } from '../domain/guide.js';
import { formatLinear, formatArea } from '../domain/units.js';
import { normalizeSurveyScope } from '../domain/profiles.js';
import {
  clampCurrentStepId,
  createSession,
  setCurrentStepId,
  isSurveyDebtStep,
  classifyMeasureForChecklist,
} from '../domain/session.js';
import { DEFAULT_TOLERANCE_MM } from '../domain/consensus.js';
import { stepsFromProSequence, isProPositionalCatalogId } from '../domain/proSequence.js';
import { stepsFromSpatialLayout } from '../domain/spatialLayout.js';
import { activeSurveyProject, PROJECT_KINDS, projectSteps } from '../domain/surveyProjects.js';

/**
 * Sessão nova em Profissional. O argumento `store` fica para compatibilidade.
 * @param {Storage|null|undefined} [_store]
 * @returns {import('../domain/session.js').Session}
 */
export function createSessionWithFirstRunDefaults(_store) {
  return createSession();
}

/**
 * @param {import('../domain/session.js').Session} session
 */
export function ensureSettings(session) {
  const next = {
    ...session,
    settings: createProjectSettings({
      ...(session.settings || {}),
      toleranceMm:
        typeof session.toleranceMm === 'number'
          ? session.toleranceMm
          : session.settings?.toleranceMm,
    }),
    toleranceMm:
      typeof session.toleranceMm === 'number'
        ? session.toleranceMm
        : createProjectSettings(session.settings || {}).toleranceMm,
  };
  return {
    ...next,
    toleranceMm: next.settings.toleranceMm,
  };
}

/**
 * @param {import('../domain/session.js').Session} session
 */
export function ensureScope(session) {
  const surveyScope = normalizeSurveyScope(
    session.surveyScope || { profileId: session.roomType || 'generic' }
  );
  return {
    ...session,
    surveyScope,
    roomType: surveyScope.profileId,
  };
}

/**
 * @param {import('../domain/session.js').Session} session
 */
function sessionHasProWall(session) {
  return (
    Array.isArray(session?.proSequence) &&
    session.proSequence.some((it) => it && it.kind === 'wall')
  );
}

/**
 * Funil único das etapas ativas. O percurso Profissional substitui a fatia
 * posicional do catálogo quando já existe parede na sequência. Sem percurso,
 * pontos do catálogo que já têm leitura continuam na lista — nada é
 * sintetizado. O restante (fotos, segurança, MEP, acabamentos, pilar,
 * extras) permanece. Projeto focado usa só os campos daquele alvo.
 * @param {import('../domain/session.js').Session} session
 * @param {{ measureOnly?: boolean }} [opts]
 */
function resolveStepsForSession(session, opts = {}) {
  const focused = projectSteps(session);
  if (focused) return /** @type {import('../domain/guide.js').GuideStep[]} */ (focused);
  const scoped = ensureScope(session);
  const base = opts.measureOnly
    ? getMeasureSteps(scoped.surveyScope)
    : getAllSteps(scoped.surveyScope);
  const hasWall = sessionHasProWall(scoped);
  const kept = base.filter((s) => !isProPositionalCatalogId(s.id));
  const recordedLegacy = hasWall
    ? []
    : base.filter(
        (s) => isProPositionalCatalogId(s.id) && scoped.measures && scoped.measures[s.id]
      );
  const proSteps = [...stepsFromProSequence(scoped), ...stepsFromSpatialLayout(scoped)];
  return [
    ...kept,
    ...recordedLegacy,
    ...(opts.measureOnly ? proSteps.filter((s) => s.kind === 'measure') : proSteps),
  ];
}

/**
 * @param {import('../domain/session.js').Session} session
 */
export function stepsForSession(session) {
  return resolveStepsForSession(session, { measureOnly: false });
}

/**
 * @param {import('../domain/session.js').Session} session
 */
export function measureStepsForSession(session) {
  return resolveStepsForSession(session, { measureOnly: true });
}

/**
 * @param {import('../domain/session.js').Session} session
 * @param {number|null|undefined} mm
 * @param {Parameters<typeof formatLinear>[1]} [overrides]
 */
export function fmtSession(session, mm, overrides = {}) {
  const s = ensureSettings(session);
  return formatLinear(/** @type {any} */ (mm), {
    unit: s.settings.unit,
    locale: s.settings.locale,
    precisionMm: s.settings.precisionMm,
    ...overrides,
  });
}

/**
 * Formata área (m²) respeitando o locale do projeto — usado pela linha de
 * perímetro/área do Modo Profissional (walkProSequence's areaMm2).
 * @param {import('../domain/session.js').Session} session
 * @param {number|null|undefined} m2
 * @returns {string}
 */
export function fmtAreaSession(session, m2) {
  if (m2 == null) return '—';
  const s = ensureSettings(session);
  return formatArea(m2, s.settings.locale);
}

const AUXILIARY_GUIDE_STEP_IDS = new Set(['setup_datum', 'setup_photos']);

/**
 * Resolve etapas auxiliares compartilhadas (como `setup_datum` / `setup_photos`)
 * mesmo quando o projeto focado usa apenas IDs `target_<id>::*` em `stepsForSession`.
 * @param {string|null|undefined} stepId
 * @returns {import('../domain/guide.js').GuideStep|null}
 */
export function resolveAuxiliaryGuideStep(stepId) {
  if (!stepId || !AUXILIARY_GUIDE_STEP_IDS.has(stepId)) return null;
  return GUIDE_STEPS.find((s) => s.id === stepId) || null;
}

/**
 * Resolve a etapa ativa atual, preservando etapas auxiliares abertas por deep-link.
 * @param {import('../domain/session.js').Session} session
 * @param {number} stepIndex
 * @returns {import('../domain/guide.js').GuideStep|undefined}
 */
export function resolveActiveGuideStep(session, stepIndex = 0) {
  const all = stepsForSession(session);
  if (session?.currentStepId && !all.some((s) => s.id === session.currentStepId)) {
    const aux = resolveAuxiliaryGuideStep(session.currentStepId);
    if (aux) return aux;
  }
  return all[stepIndex];
}

/**
 * @param {import('../domain/session.js').Session} session
 * @param {number} [_stepIndex]
 */
export function restoreStepIndexFromSession(session, _stepIndex = 0) {
  const scoped = ensureScope(session);
  const all = stepsForSession(scoped);
  if (scoped.currentStepId && !all.some((s) => s.id === scoped.currentStepId)) {
    if (resolveAuxiliaryGuideStep(scoped.currentStepId)) {
      return { session: scoped, stepIndex: 0 };
    }
  }
  const clamped = clampCurrentStepId(scoped, all);
  const id = clamped.currentStepId;
  let nextIndex;
  if (id) {
    const idx = all.findIndex((s) => s.id === id);
    nextIndex = idx >= 0 ? idx : 0;
  } else {
    nextIndex = 0;
  }
  return { session: clamped, stepIndex: nextIndex };
}

/**
 * @param {import('../domain/session.js').Session} session
 * @param {number} stepIndex
 */
export function persistCurrentStepFromIndex(session, stepIndex) {
  const all = stepsForSession(session);
  if (session?.currentStepId && !all.some((s) => s.id === session.currentStepId)) {
    if (resolveAuxiliaryGuideStep(session.currentStepId)) {
      return session;
    }
  }
  const step = all[stepIndex];
  const id = step?.id || null;
  return setCurrentStepId(session, id);
}

/**
 * Progresso do levantamento — separa medido de N/A de recoleta (§4 da UX
 * spec: "Concluídos 12/25 · 2 N/A · 1 recoletar" substitui um único número
 * que misturava medido+N/A, escondendo o estado real). `done`/`total`
 * continuam com a mesma semântica de antes (compat com quem só lê os dois),
 * e `extraDone` contabiliza coletas recomendadas/bônus já concluídas.
 * @param {import('../domain/session.js').Session} session
 * @returns {{ done: number, total: number, measured: number, na: number, recollect: number, extraDone: number, projectObjective: string|null }}
 */
export function measureProgressForSession(session) {
  const focused = projectSteps(session);
  const ms = focused || measureStepsForSession(session);
  const projectObjective = focused
    ? PROJECT_KINDS[activeSurveyProject(session).kind] || null
    : null;
  let measured = 0;
  let na = 0;
  let recollect = 0;
  let total = 0;
  let extraDone = 0;
  const seenGroups = new Set();
  for (const m of ms) {
    if (m.countsInProgress === false || m.required === false) {
      if (!m.dispensed && !m.stale && session.measures?.[m.id]) {
        const status = classifyMeasureForChecklist(session.measures[m.id]);
        if (status === 'ok' || status === 'absent') extraDone += 1;
      }
      continue;
    }
    if (!isSurveyDebtStep(session, m.id)) continue;
    if (m.progressGroup) {
      if (seenGroups.has(m.progressGroup)) continue;
      seenGroups.add(m.progressGroup);
    }
    total += 1;
    const e = session.measures[m.id];
    if (!e) continue;
    if (m.stale) {
      recollect += 1;
      continue;
    }
    if (m.blocksNa && (e.notApplicable || e.status === 'absent')) continue;
    const status = classifyMeasureForChecklist(e);
    if (status === 'recollect') recollect++;
    else if (status === 'absent') na++;
    else if (status === 'ok') measured++;
  }
  return { done: measured + na, total, measured, na, recollect, extraDone, projectObjective };
}

/**
 * Próxima / anterior medida coletável na lista ativa da sessão (pula notas
 * e setup — `measureStepsForSession` já devolve só kind==='measure').
 * @param {import('../domain/session.js').Session} session
 * @param {string} currentId
 * @param {1|-1} direction
 * @returns {string|null}
 */
export function adjacentCollectableMeasureId(session, currentId, direction) {
  const dir = direction === -1 ? -1 : 1;
  const steps = measureStepsForSession(session);
  const idx = steps.findIndex((s) => s.id === currentId);
  if (idx < 0) return null;
  const next = steps[idx + dir];
  return next ? next.id : null;
}

/**
 * Lê configurações do formulário de intake (injectável para testes).
 * @param {(id: string) => HTMLElement|null} $
 * @returns {Partial<import('../domain/settings.js').ProjectSettings>}
 */
export function readSettingsFromForm($) {
  const precision = Number(/** @type {HTMLSelectElement|null} */ ($('cfg-precision'))?.value);
  const matText = String(
    /** @type {HTMLInputElement|null} */ ($('cfg-material-thickness'))?.value ?? ''
  ).trim();
  const edgeText = String(
    /** @type {HTMLInputElement|null} */ ($('cfg-edge-band'))?.value ?? ''
  ).trim();
  const tolText = String(/** @type {HTMLInputElement|null} */ ($('tolerance'))?.value ?? '').trim();
  const matRaw = matText === '' ? NaN : Number(matText.replace(',', '.'));
  const edgeRaw = edgeText === '' ? NaN : Number(edgeText.replace(',', '.'));
  const tolRaw = tolText === '' ? NaN : Number(tolText.replace(',', '.'));
  return {
    unit: /** @type {import('../domain/settings.js').LinearUnit} */ (
      /** @type {HTMLSelectElement|null} */ ($('cfg-unit'))?.value
    ),
    precisionMm: precision === 5 || precision === 10 ? precision : 1,
    locale:
      /** @type {HTMLSelectElement|null} */ ($('cfg-locale'))?.value === 'en-US'
        ? 'en-US'
        : 'pt-BR',
    objectDimOrder:
      /** @type {HTMLSelectElement|null} */ ($('cfg-object-order'))?.value === 'CLA'
        ? 'CLA'
        : 'LPA',
    roomDimOrder:
      /** @type {HTMLSelectElement|null} */ ($('cfg-room-order'))?.value === 'LC' ? 'LC' : 'CL',
    toleranceMm: Number.isFinite(tolRaw) ? Math.max(0, tolRaw) : DEFAULT_TOLERANCE_MM,
    materialThicknessMm: Number.isFinite(matRaw) && matRaw >= 0 ? matRaw : undefined,
    edgeBandMm: Number.isFinite(edgeRaw) && edgeRaw >= 0 ? edgeRaw : undefined,
    exportUnit: 'mm',
    heightsFromNPA: true,
  };
}
