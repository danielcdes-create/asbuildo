// @ts-check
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
 * @typedef {import('../domain/proSequence.js').ProPendingAction} ProPendingAction
 *
 * @typedef {Object} AppState
 * @property {Session} session
 * @property {number} sessionEpoch Monotonic navigation identity, including returning to a prior ID.
 * @property {number} wipeEpoch Monotonic counter incremented when local data is wiped.
 * @property {boolean} [wipeInProgress] Blocks opportunistic persistence while an async wipe runs.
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
    session: createSessionWithFirstRunDefaults(),
    sessionEpoch: 0,
    wipeEpoch: 0,
    wipeInProgress: false,
    stepIndex: 0,
    // Efêmero: lista vs formulário do Medir unificado (`list`) e do Pro.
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
  let sessionEpoch = state.sessionEpoch;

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
      sessionEpoch += 1;
      const restored = restoreStepIndexFromSession(state.session);
      state = {
        ...state,
        sessionEpoch,
        session: restored.session,
        stepIndex: restored.stepIndex,
        guideListSubview: patch.guideListSubview || 'menu',
        proPendingAction: null,
        proActiveCreationQueue: null,
        lastAiAnalysis: null,
        lastAiSuggestedScope: null,
        aiPipelineRunning: false,
        aiPipelineQueued: false,
        intakeDirtyFields: new Set(),
      };
    } else if (
      prev.session.stage === 'guided_measure' &&
      state.session.stage !== 'guided_measure'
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

  /** @param {Partial<AppState>} [patch] */
  function bumpWipeEpoch(patch = {}) {
    setState({ ...patch, wipeEpoch: (state.wipeEpoch || 0) + 1 });
  }

  return {
    getState: () => state,
    /** @param {keyof AppState} key */
    get: (key) => state[key],
    setState,
    bumpWipeEpoch,
    /** @param {Session} session */
    setSession: (session) => setState({ session }),
    /** @param {SessionLibrary} library */
    setLibrary: (library) => setState({ library }),
    /** @param {number} stepIndex */
    setStepIndex: (stepIndex) => setState({ stepIndex }),
    subscribe,
    reset: () => {
      const prev = state;
      state = {
        ...createInitialAppState(),
        sessionEpoch: ++sessionEpoch,
        wipeEpoch: (prev.wipeEpoch || 0) + 1,
      };
      for (const fn of listeners) fn(state, prev);
    },
  };
}

/** @typedef {ReturnType<typeof createAppStore>} AppStore */
