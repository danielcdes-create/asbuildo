/**
 * Helpers de sessão/escopo partilhados pelos controllers (sem DOM).
 */

import { createProjectSettings } from '../domain/settings.js';
import { getAllSteps, getMeasureSteps } from '../domain/guide.js';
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
import { hasOnboardingCompleted } from '../domain/fieldPrefs.js';
import { projectSteps } from '../domain/surveyProjects.js';

/**
 * Sessão nova com o default de campo certo para quem está começando: antes do
 * onboarding (primeiro uso deste navegador) o guia nasce no modo Guiado — o
 * passo-a-passo ilustrado feito para leigo. Depois do onboarding, vale o
 * default de domínio ('list', Lista livre), o comportamento de sempre para
 * quem já conhece o app. O default de createSession() em si não muda (puro,
 * testado, e sessões legadas hidratam como antes).
 * @param {Storage|null|undefined} [store] — injetável em teste; default localStorage
 * @returns {import('../domain/session.js').Session}
 */
export function createSessionWithFirstRunDefaults(store) {
  const session = createSession();
  if (hasOnboardingCompleted(store)) return session;
  return { ...session, guideViewMode: 'wizard' };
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
 * Funil único de "quais etapas estão ativas agora" — Guiado/Lista livre
 * derivam do catálogo estático (getAllSteps/getMeasureSteps, perfil+módulos+
 * quantidades); Modo Profissional substitui a fatia posicional do catálogo
 * (paredes/larguras/aberturas hospedadas — ver proSequence.js's
 * isProPositionalCatalogId) pelas etapas derivadas da sequência livre. O
 * resto do catálogo (fotos, segurança, MEP solto, acabamentos, pilar,
 * extras) continua vindo do escopo normal nos 3 modos.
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
  if (scoped.guideViewMode !== 'pro') return base;
  const kept = base.filter((s) => !isProPositionalCatalogId(s.id));
  const proSteps = [...stepsFromProSequence(scoped), ...stepsFromSpatialLayout(scoped)];
  return [...kept, ...(opts.measureOnly ? proSteps.filter((s) => s.kind === 'measure') : proSteps)];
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
 * @param {import('../domain/units.js').FormatLinearOptions} [overrides]
 */
export function fmtSession(session, mm, overrides = {}) {
  const s = ensureSettings(session);
  return formatLinear(mm, {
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

/**
 * @param {import('../domain/session.js').Session} session
 * @param {number} stepIndex
 */
export function restoreStepIndexFromSession(session, stepIndex = 0) {
  const scoped = ensureScope(session);
  const clamped = clampCurrentStepId(scoped, stepsForSession(scoped));
  const all = stepsForSession(clamped);
  const id = clamped.currentStepId;
  let nextIndex = stepIndex;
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
  const step = all[stepIndex];
  const id = step?.id || null;
  return setCurrentStepId(session, id);
}

/**
 * Progresso do levantamento — separa medido de N/A de recoleta (§4 da UX
 * spec: "Concluídos 12/25 · 2 N/A · 1 recoletar" substitui um único número
 * que misturava medido+N/A, escondendo o estado real). `done`/`total`
 * continuam com a mesma semântica de antes (compat com quem só lê os dois).
 * @param {import('../domain/session.js').Session} session
 * @returns {{ done: number, total: number, measured: number, na: number, recollect: number }}
 */
export function measureProgressForSession(session) {
  const ms = measureStepsForSession(session);
  let measured = 0;
  let na = 0;
  let recollect = 0;
  let total = 0;
  for (const m of ms) {
    if (!isSurveyDebtStep(session, m.id)) continue;
    total += 1;
    const e = session.measures[m.id];
    if (!e) continue;
    const status = classifyMeasureForChecklist(e);
    if (status === 'recollect') recollect++;
    else if (status === 'absent') na++;
    else if (status === 'ok') measured++;
  }
  return { done: measured + na, total, measured, na, recollect };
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
  const matRaw = Number(/** @type {HTMLInputElement|null} */ ($('cfg-material-thickness'))?.value);
  const edgeRaw = Number(/** @type {HTMLInputElement|null} */ ($('cfg-edge-band'))?.value);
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
    toleranceMm: Math.max(
      0,
      Number(/** @type {HTMLInputElement|null} */ ($('tolerance'))?.value) || DEFAULT_TOLERANCE_MM
    ),
    materialThicknessMm: Number.isFinite(matRaw) && matRaw >= 0 ? matRaw : undefined,
    edgeBandMm: Number.isFinite(edgeRaw) && edgeRaw >= 0 ? edgeRaw : undefined,
    exportUnit: 'mm',
    heightsFromNPA: true,
  };
}
