// @ts-check
/**
 * Escopo da sessão: perfil, módulos ligados/desligados, quantidades.
 * Extraído de session.js (achado baixo "god module" da auditoria 2026-07-25).
 */

import {
  applyProfile,
  setModuleEnabled,
  setQuantity,
  normalizeSurveyScope,
  addScopeElement,
} from './profiles.js';

/**
 * Define perfil do cômodo e pré-liga módulos (ainda editáveis).
 * Perfis personalizados: passe `opts.customProfiles` (lista do adapter).
 * Id custom apagado/ausente → cai para `generic` (createSurveyScope).
 * @param {import('./session.js').Session} session
 * @param {string} profileId
 * @param {{ customProfiles?: Iterable<unknown>|null }} [opts]
 * @returns {import('./session.js').Session}
 */
export function setSurveyProfile(session, profileId, opts = {}) {
  const surveyScope = applyProfile(session.surveyScope, profileId, opts);
  return {
    ...session,
    surveyScope,
    roomType: surveyScope.profileId,
  };
}

/**
 * Liga/desliga um módulo de checklist (ex.: geladeira, pilar).
 * @param {import('./session.js').Session} session
 * @param {string} moduleId
 * @param {boolean} enabled
 * @returns {import('./session.js').Session}
 */
export function setSurveyModule(session, moduleId, enabled) {
  const base = normalizeSurveyScope(session.surveyScope);
  return {
    ...session,
    surveyScope: setModuleEnabled(base, moduleId, enabled),
  };
}

/**
 * Quantidade de um tipo contável (teto no catálogo: porta/janela 6, pilar 4…).
 * @param {import('./session.js').Session} session
 * @param {string} kind
 * @param {number} qty
 * @returns {import('./session.js').Session}
 */
export function setSurveyQuantity(session, kind, qty) {
  const base = normalizeSurveyScope(session.surveyScope);
  return {
    ...session,
    surveyScope: setQuantity(base, kind, qty),
  };
}

/**
 * Liga o módulo (se preciso) e soma 1 à quantidade ATIVA de um tipo
 * contável — usado por "+ Adicionar elemento" no Modo Livre (Lista livre):
 * o usuário decide o que medir durante a coleta, olhando o cômodo, em vez
 * de declarar quantidades no intake antes de entrar.
 * @param {import('./session.js').Session} session
 * @param {string} countKey chave em COUNTABLE_KINDS ('door', 'window', …)
 * @returns {{ session: import('./session.js').Session, addedInstance: number|null, atMax: boolean }}
 */
export function addElementInstance(session, countKey) {
  const base = normalizeSurveyScope(session.surveyScope);
  const { scope, addedInstance, atMax } = addScopeElement(base, countKey);
  return {
    session: { ...session, surveyScope: scope },
    addedInstance,
    atMax,
  };
}
