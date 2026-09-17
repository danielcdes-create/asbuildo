/**
 * Store mínimo de estado da aplicação (ARCH-01).
 * session · library · stepIndex · IA · flags de UI.
 */

import {
  createSessionWithFirstRunDefaults,
  restoreStepIndexFromSession,
} from './sessionHelpers.js';

/**
 * @typedef {import('../domain/session.js').Session} Session
 * @typedef {import('../domain/sessionLibrary.js').SessionLibrary} SessionLibrary
 * @typedef {import('../domain/aiScope.js').ScopeAnalysis} ScopeAnalysis
 * @typedef {import('../domain/profiles.js').SurveyScope} SurveyScope
 *
 * @typedef {null
 *   | { kind: 'openingType' }
 *   | { kind: 'hostWall', typeId: string }
 *   | { kind: 'turn', wallItemId: string }
 * } ProPendingAction
 *
 * @typedef {Object} AppState
 * @property {Session} session
 * @property {number} stepIndex
 * @property {'menu'|'form'} guideListSubview
 * @property {SessionLibrary} library
 * @property {ScopeAnalysis|null} lastAiAnalysis
 * @property {SurveyScope|null} lastAiSuggestedScope
 * @property {boolean} aiProxyAvailable
 * @property {boolean} aiPipelineRunning
 * @property {boolean} aiPipelineQueued
 * @property {string|null} lastStorageError
 * @property {{ reindexed: number, removed: number, repairedIds: number }|null} lastReindexSummary
 * @property {Set<string>} intakeDirtyFields
 * @property {ProPendingAction} proPendingAction
 * @property {string[]|null} proActiveCreationQueue
 */

/** @returns {AppState} */
function createInitialAppState() {
  return {
    // Primeiro uso do navegador (onboarding pendente) nasce no Guiado;
    // depois disso vale o default de domínio ('list') — ver sessionHelpers.
    session: createSessionWithFirstRunDefaults(),
    stepIndex: 0,
    // Efêmero (não persiste em session/localStorage, sempre 'menu' num F5
    // novo): qual sub-tela do Modo Livre (session.guideViewMode==='list')
    // está visível agora — a lista ou o formulário de uma medida aberta.
    // Só importa quando guideViewMode==='list'; ignorado em modo 'wizard'.
    guideListSubview: 'menu',
    library: { activeId: null, entries: [] },
    lastAiAnalysis: null,
    lastAiSuggestedScope: null,
    aiProxyAvailable: false,
    aiPipelineRunning: false,
    aiPipelineQueued: false,
    lastStorageError: null,
    lastReindexSummary: null,
    intakeDirtyFields: new Set(),
    // Efêmeros do Modo Profissional (não persistem em session/localStorage):
    // proPendingAction = escolha em andamento (tipo de abertura/parede-
    // anfitriã/ângulo de giro) antes de confirmar; proActiveCreationQueue =
    // measureIds ainda faltando no item que acabou de ser criado, pra
    // encadear os campos sem cair num step aleatório do catálogo. Resetados
    // em renderIntake() (js/app/shell/domShell.js) junto com
    // guideListSubview — mesmo ponto único já usado pra guideListSubview/
    // lastAiAnalysis/etc., evita reincidir na classe de bug de vazamento de
    // estado entre sessões já documentada neste projeto.
    proPendingAction: null,
    proActiveCreationQueue: null,
  };
}

/**
 * @param {Partial<AppState>} [seed]
 */
export function createAppStore(seed = {}) {
  /** @type {AppState} */
  let state = { ...createInitialAppState(), ...seed };

  /** @type {Set<(state: AppState, prev: AppState) => void>} */
  const listeners = new Set();

  /** @param {Partial<AppState>} patch */
  function setState(patch) {
    const prev = state;
    state = { ...state, ...patch };
    // Session identity is a navigation boundary, independent of which screen renders next.
    if (
      state.session.id !== prev.session.id ||
      state.session.activeProjectId !== prev.session.activeProjectId
    ) {
      const restored = restoreStepIndexFromSession(state.session);
      state = {
        ...state,
        session: restored.session,
        stepIndex: restored.stepIndex,
        guideListSubview: patch.guideListSubview || 'menu',
        proPendingAction: null,
        proActiveCreationQueue: null,
        lastAiAnalysis: null,
        lastAiSuggestedScope: null,
        aiPipelineQueued: false,
        intakeDirtyFields: new Set(),
      };
    } else if (
      state.session.guideViewMode !== prev.session.guideViewMode ||
      (prev.session.stage === 'guided_measure' && state.session.stage !== 'guided_measure')
    ) {
      state = {
        ...state,
        guideListSubview: 'menu',
        proPendingAction: null,
        proActiveCreationQueue: null,
      };
    }
    for (const fn of listeners) fn(state, prev);
  }

  /** @param {(state: AppState, prev: AppState) => void} fn */
  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return {
    getState: () => state,
    /** @param {keyof AppState} key */
    get: (key) => state[key],
    setState,
    /** @param {Session} session */
    setSession: (session) => setState({ session }),
    /** @param {SessionLibrary} library */
    setLibrary: (library) => setState({ library }),
    /** @param {number} stepIndex */
    setStepIndex: (stepIndex) => setState({ stepIndex }),
    subscribe,
    reset: () => {
      const prev = state;
      state = createInitialAppState();
      for (const fn of listeners) fn(state, prev);
    },
  };
}

/** @typedef {ReturnType<typeof createAppStore>} AppStore */
