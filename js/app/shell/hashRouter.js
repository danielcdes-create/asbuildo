// @ts-check
/**
 * Hash Router + History API (F-05): sincroniza o estado de navegação da SPA
 * com location.hash sem recarregar a página nem perder dados offline:
 *   #/projects
 *   #/settings
 *   #/room/:id/scope
 *   #/room/:id/measure
 *   #/room/:id/measure/:stepId
 *   #/room/:id/review/:tab
 *
 * Também intercepta o botão Voltar (popstate) para fechar modais abertos
 * antes de recuar de subvista ou de estágio.
 */

import { closeActiveAppModal, hasActiveAppModal } from '../../ui/appModal.js';
import { activeReviewGroup, normalizeReviewGroup } from '../../ui/reviewGroups.js';

/**
 * @typedef {{
 *   view: 'projects'|'settings'|'room',
 *   homeLevel?: 'works'|'rooms'|'projects',
 *   workId?: string|null,
 *   roomId?: string,
 *   stage?: 'scope'|'measure'|'review',
 *   stepId?: string|null,
 *   reviewTab?: 'check'|'drawings'|'measures'|'export',
 * }} RouteState
 */

/**
 * Interpreta um hash de URL em RouteState estruturado.
 * @param {string|null|undefined} rawHash
 * @returns {RouteState|null}
 */
export function parseAppHash(rawHash) {
  const clean = String(rawHash || '')
    .trim()
    .replace(/^#/, '');
  if (!clean || clean === '/') return null;
  const pathPart = clean.split('?')[0];
  const segs = pathPart
    .split('/')
    .filter(Boolean)
    .map((s) => {
      try {
        return decodeURIComponent(s);
      } catch {
        return s;
      }
    });

  if (segs[0] === 'projects') {
    if (segs[1] === 'work' && segs[2]) {
      if (segs[3] === 'room' && segs[4]) {
        return {
          view: 'projects',
          homeLevel: 'projects',
          workId: segs[2],
          roomId: segs[4],
        };
      }
      return {
        view: 'projects',
        homeLevel: 'rooms',
        workId: segs[2],
      };
    }
    if (segs[1] === 'loose') {
      if (segs[2] === 'room' && segs[3]) {
        return {
          view: 'projects',
          homeLevel: 'projects',
          workId: '',
          roomId: segs[3],
        };
      }
      return {
        view: 'projects',
        homeLevel: 'rooms',
        workId: '',
      };
    }
    return { view: 'projects', homeLevel: 'works' };
  }
  if (segs[0] === 'settings') {
    return { view: 'settings' };
  }
  if (segs[0] === 'room' && segs[1]) {
    const roomId = segs[1];
    const stageRaw = segs[2] || 'scope';
    if (stageRaw === 'measure') {
      return {
        view: 'room',
        roomId,
        stage: 'measure',
        stepId: segs[3] || null,
      };
    }
    if (stageRaw === 'review') {
      return {
        view: 'room',
        roomId,
        stage: 'review',
        reviewTab: normalizeReviewGroup(segs[3] || 'check'),
      };
    }
    return {
      view: 'room',
      roomId,
      stage: 'scope',
    };
  }
  return null;
}

/**
 * Gera o hash canônico para o estado atual.
 * @param {RouteState} state
 * @returns {string}
 */
export function formatAppHash(state) {
  if (state.view === 'projects') {
    if (state.homeLevel === 'projects' && state.roomId) {
      if (state.workId) {
        return `#/projects/work/${encodeURIComponent(state.workId)}/room/${encodeURIComponent(state.roomId)}`;
      }
      return `#/projects/loose/room/${encodeURIComponent(state.roomId)}`;
    }
    if (state.homeLevel === 'rooms') {
      if (state.workId) {
        return `#/projects/work/${encodeURIComponent(state.workId)}`;
      }
      return '#/projects/loose';
    }
    return '#/projects';
  }
  if (state.view === 'settings') return '#/settings';
  const id = encodeURIComponent(state.roomId || 'active');
  if (state.stage === 'measure') {
    if (state.stepId) {
      return `#/room/${id}/measure/${encodeURIComponent(state.stepId)}`;
    }
    return `#/room/${id}/measure`;
  }
  if (state.stage === 'review') {
    const tab = normalizeReviewGroup(state.reviewTab || 'check');
    return `#/room/${id}/review/${tab}`;
  }
  return `#/room/${id}/scope`;
}

/**
 * Liga o roteador bidirecional ao shell DOM.
 * @param {{
 *   $: (id: string) => HTMLElement|null,
 *   getSession: () => import('../../domain/session.js').Session,
 *   store: import('../store.js').AppStore,
 *   isHomeOpen: () => boolean,
 *   isSettingsOpen: () => boolean,
 *   openHomeView: (nav?: { level?: 'works'|'rooms'|'projects', workId?: string|null, roomId?: string|null }) => void,
 *   closeHomeView: () => void,
 *   getHomeRoute?: () => { level?: 'works'|'rooms'|'projects', homeLevel?: 'works'|'rooms'|'projects', workId?: string|null, roomId?: string|null }|undefined,
 *   stepUpHomeHierarchy?: () => boolean,
 *   stepBackColdStartStage?: () => boolean,
 *   openSettingsPanel: () => void,
 *   closeSettingsPanel: () => void,
 *   onStageTabDom: (target: 'intake'|'guided_measure'|'review') => void,
 *   openRoomById?: (id: string) => boolean,
 *   openGuideAtStepId?: (stepId: string) => void,
 *   backToGuideMenu?: () => void,
 *   setReviewTab?: (tab: string) => void,
 *   closeOpenShellOverlays?: () => boolean,
 * }} deps
 */
export function createHashRouter(deps) {
  if (typeof window === 'undefined' || !window.history || !window.location) {
    return {
      syncHashFromState: () => {},
      applyCurrentHash: () => false,
    };
  }

  let suppressSync = false;
  let initialized = false;

  function computeCurrentRoute() {
    if (deps.isSettingsOpen()) return /** @type {RouteState} */ ({ view: 'settings' });
    if (deps.isHomeOpen()) {
      const homeNav = deps.getHomeRoute?.() || {};
      return /** @type {RouteState} */ ({
        view: 'projects',
        homeLevel: homeNav.level || homeNav.homeLevel || 'works',
        workId: homeNav.workId ?? null,
        roomId: homeNav.roomId || undefined,
      });
    }
    const session = deps.getSession();
    const roomId = session?.id || 'active';
    if (session?.stage === 'guided_measure') {
      const state = deps.store.getState();
      const inStep = state.guideListSubview === 'form' && session.currentStepId;
      return /** @type {RouteState} */ ({
        view: 'room',
        roomId,
        stage: 'measure',
        stepId: inStep ? session.currentStepId : null,
      });
    }
    if (session?.stage === 'review') {
      const reviewPanel = deps.$('panel-review');
      return /** @type {RouteState} */ ({
        view: 'room',
        roomId,
        stage: 'review',
        reviewTab: activeReviewGroup(reviewPanel),
      });
    }
    return /** @type {RouteState} */ ({
      view: 'room',
      roomId,
      stage: 'scope',
    });
  }

  /**
   * @param {{ replace?: boolean }} [opts]
   */
  function syncHashFromState(opts = {}) {
    if (suppressSync || !initialized) return;
    const targetHash = formatAppHash(computeCurrentRoute());
    const currentHash = window.location.hash || '';
    if (currentHash === targetHash) return;
    try {
      if (opts.replace) {
        window.history.replaceState(null, '', targetHash);
      } else {
        window.history.pushState(null, '', targetHash);
      }
    } catch {
      /* file:// or restricted history */
    }
  }

  function applyRoute(route, opts = {}) {
    if (!route) return false;
    const requestedHash = formatAppHash(route);
    suppressSync = true;
    try {
      if (route.view === 'settings') {
        if (!deps.isSettingsOpen()) deps.openSettingsPanel();
        return true;
      }
      if (
        route.view === 'room' &&
        route.roomId &&
        route.roomId !== 'active' &&
        route.roomId !== deps.getSession()?.id &&
        !deps.openRoomById?.(route.roomId)
      ) {
        return false;
      }
      if (deps.isSettingsOpen()) deps.closeSettingsPanel();

      if (route.view === 'projects') {
        deps.openHomeView({
          level: route.homeLevel || 'works',
          workId: route.workId ?? null,
          roomId: route.roomId || null,
        });
        return true;
      }
      if (deps.isHomeOpen()) deps.closeHomeView();

      if (route.stage === 'scope') {
        deps.onStageTabDom('intake');
      } else if (route.stage === 'measure') {
        deps.onStageTabDom('guided_measure');
        if (route.stepId) {
          deps.openGuideAtStepId?.(route.stepId);
        } else if (deps.store.getState().guideListSubview === 'form') {
          deps.backToGuideMenu?.();
        }
      } else if (route.stage === 'review') {
        deps.onStageTabDom('review');
        if (route.reviewTab) deps.setReviewTab?.(route.reviewTab);
      }
      return true;
    } finally {
      suppressSync = false;
      const actualHash = formatAppHash(computeCurrentRoute());
      const wasBlockedOnPop = Boolean(opts.fromPopstate) && actualHash !== requestedHash;
      syncHashFromState({ replace: !wasBlockedOnPop });
    }
  }

  function applyCurrentHash() {
    initialized = true;
    const parsed = parseAppHash(window.location.hash);
    if (!parsed) {
      syncHashFromState({ replace: true });
      return false;
    }
    return applyRoute(parsed);
  }

  function closeOverlayForBack() {
    return (
      (hasActiveAppModal() && closeActiveAppModal()) || Boolean(deps.closeOpenShellOverlays?.())
    );
  }

  window.addEventListener('asbuildo:android-back', (event) => {
    if (closeOverlayForBack()) {
      event.preventDefault();
      return;
    }
    if (deps.isHomeOpen() && deps.stepUpHomeHierarchy?.()) {
      event.preventDefault();
      syncHashFromState({ replace: true });
      return;
    }
    if (!deps.isHomeOpen() && window.history.length <= 1 && deps.stepBackColdStartStage?.()) {
      event.preventDefault();
      syncHashFromState({ replace: true });
    }
  });

  window.addEventListener('popstate', () => {
    if (closeOverlayForBack()) {
      syncHashFromState({ replace: false });
      return;
    }
    const parsed = parseAppHash(window.location.hash);
    if (parsed) {
      applyRoute(parsed, { fromPopstate: true });
    }
  });

  return {
    syncHashFromState,
    applyCurrentHash,
  };
}
