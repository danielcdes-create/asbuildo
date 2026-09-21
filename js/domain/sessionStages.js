// @ts-check
/**
 * Estágios da sessão: gates de navegação (intake→guia→revisão), settings,
 * step atual e auditoria sob demanda.
 * Extraído de session.js (achado baixo "god module" da auditoria 2026-07-25).
 */

import { updateProjectSettings, createProjectSettings } from './settings.js';
import { auditAndRepairSession } from './audit.js';
import { hasWidePhoto } from './sessionPhotos.js';
import { isFocusedProject } from './surveyProjects.js';
import { BASIC_DESCRIPTION_MAX, ROOM_NAME_MAX, clampSurveyText } from './textLimits.js';

/**
 * Grava o id da etapa ativa do guia (sobrevive a F5 / reabrir ambiente).
 * @param {import('./session.js').Session} session
 * @param {string|null|undefined} stepId
 * @returns {import('./session.js').Session}
 */
export function setCurrentStepId(session, stepId) {
  const id = typeof stepId === 'string' && stepId.trim() ? stepId.trim() : null;
  return { ...session, currentStepId: id };
}

/**
 * D2: captura canónica é `list` (Medir unificado) ou `pro`.
 * `wizard` (Guiado linear) é alias legado de `list` — hydrate e writers
 * nunca voltam a gravar wizard.
 *
 * @param {unknown} mode
 * @param {import('./session.js').Session|null|undefined} [session]
 * @returns {'list'|'pro'}
 */
export function normalizeGuideViewMode(mode, session) {
  if (mode === 'pro' && session && !isFocusedProject(session)) return 'pro';
  if (mode === 'pro' && !session) return 'pro';
  return 'list';
}

/**
 * Alterna Medir (`list`) e Profissional (`pro`) — mesma sessão, mesmas
 * medidas. `wizard` grava `list`. Sair de `pro` com percurso já inserido é
 * decisão da UI (scopeControls.js); esta função só grava o valor.
 * @param {import('./session.js').Session} session
 * @param {'wizard'|'list'|'pro'} mode
 * @returns {import('./session.js').Session}
 */
export function setGuideViewMode(session, mode) {
  return { ...session, guideViewMode: normalizeGuideViewMode(mode, session) };
}

/**
 * Se currentStepId não está nas etapas ativas, zera (ou mantém se lista vazia).
 * @param {import('./session.js').Session} session
 * @param {{ id: string }[]|string[]|null|undefined} activeSteps
 * @returns {import('./session.js').Session}
 */
export function clampCurrentStepId(session, activeSteps) {
  const cur = session?.currentStepId;
  if (!cur) return { ...session, currentStepId: null };
  const ids = Array.isArray(activeSteps)
    ? activeSteps.map((s) => (typeof s === 'string' ? s : s?.id)).filter(Boolean)
    : [];
  if (!ids.length) return { ...session, currentStepId: cur };
  if (ids.includes(cur)) return session;
  return { ...session, currentStepId: null };
}

/**
 * Roda auditoria (com auto-fix) e devolve sessão + findings.
 * @param {import('./session.js').Session} session
 * @returns {{ session: import('./session.js').Session, findings: import('./audit.js').AuditFinding[], fixedCount: number }}
 */
export function runSessionAudit(session) {
  const audited = auditAndRepairSession(session, { autoFix: true });
  /** @type {import('./session.js').Session} */
  const next = {
    .../** @type {import('./session.js').Session} */ (audited.session),
    auditLog: audited.findings,
  };
  return {
    session: next,
    findings: audited.findings,
    fixedCount: audited.fixedCount,
  };
}

/**
 * Atualiza configurações do projeto na sessão (unidade, precisão, locale, tolerância…).
 * @param {import('./session.js').Session} session
 * @param {Partial<import('./settings.js').ProjectSettings>} patch
 * @returns {import('./session.js').Session}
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
 * Descrição/notas do local: texto não vazio (após trim).
 * @param {import('./session.js').Session} session
 * @returns {boolean}
 */
export function hasBasicDescription(session) {
  if (!session) return false;
  return typeof session.basicDescription === 'string' && session.basicDescription.trim().length > 0;
}

/**
 * Nome do cômodo canônico: `roomName` explícito; se vazio, legado usa
 * `basicDescription` (antes o nome era a descrição).
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {string}
 */
export function resolveRoomName(session) {
  const named = typeof session?.roomName === 'string' ? session.roomName.trim() : '';
  if (named) return named;
  const desc = typeof session?.basicDescription === 'string' ? session.basicDescription.trim() : '';
  return desc;
}

/**
 * Identidade do cômodo (nome) presente — gate de intake.
 * @param {import('./session.js').Session|null|undefined} session
 * @returns {boolean}
 */
export function hasRoomIdentity(session) {
  return resolveRoomName(session).length > 0;
}

/**
 * Gate para **entrar** no guia a partir do intake: foto ampla + nome do cômodo
 * (ou descrição legada que ainda funciona como identidade).
 * @param {import('./session.js').Session} session
 * @returns {boolean}
 */
export function canAccessMeasureGuide(session) {
  return hasWidePhoto(session) && hasRoomIdentity(session);
}

/**
 * Pode permanecer / navegar no guia ou revisão após já ter avançado.
 * Após strip de cota (sem foto), não expulsa o usuário se a identidade
 * permanece e o estágio já era guided_measure|review.
 * @param {import('./session.js').Session} session
 * @returns {boolean}
 */
export function canContinueSurvey(session) {
  if (!hasRoomIdentity(session)) return false;
  if (hasWidePhoto(session)) return true;
  const stage = session?.stage;
  return stage === 'guided_measure' || stage === 'review';
}

/**
 * Define descrição/notas do local (não é o nome do cômodo).
 * @param {import('./session.js').Session} session
 * @param {string} description
 * @returns {import('./session.js').Session}
 */
export function setBasicDescription(session, description) {
  return {
    ...session,
    basicDescription: clampSurveyText(description, BASIC_DESCRIPTION_MAX),
  };
}

/**
 * Define o nome do cômodo (identidade na lista e no topo).
 * @param {import('./session.js').Session} session
 * @param {string} roomName
 * @returns {import('./session.js').Session}
 */
export function setRoomName(session, roomName) {
  return {
    ...session,
    roomName: clampSurveyText(roomName, ROOM_NAME_MAX),
  };
}

/**
 * Coleta geral do imóvel não usa a palavra «cômodo» no erro do gate.
 * @param {import('./session.js').Session|null|undefined} session
 */
function isWorkCollection(session) {
  return session?.locationKind === 'work';
}

/**
 * Tenta avançar do intake para o guia de medidas.
 * @param {import('./session.js').Session} session
 * @returns {{ ok: true, session: import('./session.js').Session } | { ok: false, session: import('./session.js').Session, reason: string }}
 */
export function advanceFromIntake(session) {
  const work = isWorkCollection(session);
  if (!hasWidePhoto(session) && !hasRoomIdentity(session)) {
    return {
      ok: false,
      session,
      reason: work
        ? 'Envie uma foto ampla do local e diga o nome desta coleta antes de continuar.'
        : 'Envie uma foto ampla do local e diga o nome do cômodo (ex.: Cozinha, Salinha) antes de continuar.',
    };
  }
  if (!hasWidePhoto(session)) {
    return {
      ok: false,
      session,
      reason: 'A foto ampla do local é obrigatória antes das orientações de medida.',
    };
  }
  if (!hasRoomIdentity(session)) {
    return {
      ok: false,
      session,
      reason: work
        ? 'O nome desta coleta é obrigatório.'
        : 'O nome do cômodo é obrigatório (ex.: Cozinha, Banheiro, Salinha).',
    };
  }
  return {
    ok: true,
    session: { ...session, stage: 'guided_measure' },
  };
}

/**
 * Obtém steps de medida apenas se o gate estiver satisfeito.
 * @param {import('./session.js').Session} session
 * @param {import('./guide.js').GuideStep[]} allSteps
 * @returns {{ ok: true, steps: import('./guide.js').GuideStep[] } | { ok: false, steps: [], reason: string }}
 */
export function getMeasureStepsIfAllowed(session, allSteps) {
  if (!canAccessMeasureGuide(session)) {
    return {
      ok: false,
      steps: [],
      reason:
        'Orientações de medidas e ângulos só ficam disponíveis após registrar foto ampla e descrição básica.',
    };
  }
  return { ok: true, steps: allSteps };
}

/**
 * Avança para revisão.
 * @param {import('./session.js').Session} session
 * @returns {import('./session.js').Session}
 */
export function goToReview(session) {
  if (!canContinueSurvey(session)) return session;
  const audited = runSessionAudit({ ...session, stage: 'review' });
  return audited.session;
}

/**
 * Aba Revisar a partir do Escopo não pula segurança/convenção (C6).
 * @param {'intake'|'guided_measure'|'review'|string|null|undefined} stage
 * @returns {'guided_measure'|'review'}
 */
export function reviewTabTargetFromStage(stage) {
  return stage === 'intake' ? 'guided_measure' : 'review';
}

/**
 * Volta ao guia de medidas a partir da revisão.
 * @param {import('./session.js').Session} session
 * @returns {import('./session.js').Session}
 */
export function backToGuide(session) {
  if (!canContinueSurvey(session)) return session;
  return { ...session, stage: 'guided_measure' };
}
