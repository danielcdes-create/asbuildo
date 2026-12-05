// @ts-check
/**
 * Composition root interno: store + adapters + controllers.
 */

import { createAppStore } from './store.js';
import { createStorageAdapter } from './adapters/storageAdapter.js';
import { createNetworkAdapter } from './adapters/networkAdapter.js';
import { createFileAdapter } from './adapters/fileAdapter.js';
import { createCustomProfilesAdapter } from './adapters/customProfilesAdapter.js';
import { createLaserAdapter } from './adapters/laserAdapter.js';
import {
  createTauriNativeLaserAdapter,
  isTauriNativeRuntime,
  tauriNativeFetch,
} from './adapters/tauriNativeBridge.js';
import { createIntakeDraftController } from './controllers/intakeDraftController.js';
import { createLibraryController } from './controllers/libraryController.js';
import { createPrivacyAiController } from './controllers/privacyAiController.js';
import { createGuideMeasuresController } from './controllers/guideMeasuresController.js';
import { createProSequenceController } from './controllers/proSequenceController.js';
import { ensureScope, ensureSettings } from './sessionHelpers.js';
import { confirmDialog } from '../ui/appModal.js';

/**
 * @param {{
 *   $?: (id: string) => HTMLElement|null,
 *   document?: Document,
 *   confirm?: (msg: string) => boolean,
 *   localStorage?: Storage,
 *   sessionStorage?: Storage|null,
 *   fetch?: typeof fetch,
 *   bluetooth?: { requestDevice: Function } | null,
 * }} [deps]
 */
export function createAppContext(deps = {}) {
  const store = createAppStore();
  const storage = createStorageAdapter({
    local: deps.localStorage,
    session: deps.sessionStorage,
  });
  const nativeRuntime = isTauriNativeRuntime();
  const effectiveFetch = deps.fetch ?? (nativeRuntime ? tauriNativeFetch : undefined);
  const network = createNetworkAdapter({
    ...deps,
    fetch: effectiveFetch,
    getActiveSession: () => store.getState().session,
  });
  const files = createFileAdapter(deps);
  const customProfiles = createCustomProfilesAdapter({
    local: deps.localStorage,
  });
  const laser =
    nativeRuntime && !deps.bluetooth
      ? createTauriNativeLaserAdapter({ localStorage: deps.localStorage })
      : createLaserAdapter({
          bluetooth: deps.bluetooth,
          fetch: effectiveFetch,
          localStorage: deps.localStorage,
        });
  const $ = deps.$ ?? ((id) => (deps.document ?? document).getElementById(id));

  function ensureSession(session) {
    return ensureScope(ensureSettings(session));
  }

  const library = createLibraryController(store, {
    storage,
    files,
    network,
    customProfiles,
    ensureSession,
    restoreStepIndex: () => guide.restoreStepIndex(),
    confirm:
      deps.confirm ??
      (typeof HTMLDialogElement !== 'undefined' ? (msg) => confirmDialog(msg) : undefined),
    sessionStorage:
      deps.localStorage !== undefined
        ? deps.localStorage
        : deps.sessionStorage !== undefined
          ? deps.sessionStorage
          : undefined,
  });

  const guide = createGuideMeasuresController(store, {
    persist: () => library.persist(),
    $,
  });

  const proSequence = createProSequenceController(store, {
    persist: () => library.persist(),
    openGuideAtStepId: (stepId) => guide.openGuideAtStepId(stepId),
  });

  const intakeDraft = createIntakeDraftController(store, {
    persist: () => library.persist(),
    $,
  });

  const privacyAi = createPrivacyAiController(store, {
    network,
    persist: () => library.persist(),
    storage,
    confirm:
      deps.confirm ??
      (typeof HTMLDialogElement !== 'undefined' ? (msg) => confirmDialog(msg) : undefined),
    localStorage: deps.localStorage,
  });

  return {
    store,
    storage,
    network,
    files,
    customProfiles,
    library,
    guide,
    proSequence,
    intakeDraft,
    privacyAi,
    laser,
    $,
    ensureSession,
  };
}

/** @typedef {ReturnType<typeof createAppContext>} AppContext */
