/**
 * Controller testável: rascunho do intake (debounce + dirty fields).
 */

import { setBasicDescription, setRoomName, setSessionSettings } from '../../domain/session.js';
import { readSettingsFromForm } from '../sessionHelpers.js';

const INTAKE_PERSIST_DEBOUNCE_MS = 350;

/**
 * @param {import('../store.js').AppStore} store
 * @param {{
 *   persist: () => { ok: boolean },
 *   $?: (id: string) => HTMLElement|null,
 *   setTimeout?: typeof globalThis.setTimeout,
 *   clearTimeout?: typeof globalThis.clearTimeout,
 * }} deps
 */
export function createIntakeDraftController(store, deps) {
  const $ = deps.$ ?? ((id) => document.getElementById(id));
  const setTimeoutFn = deps.setTimeout ?? globalThis.setTimeout;
  const clearTimeoutFn = deps.clearTimeout ?? globalThis.clearTimeout;
  /** @type {ReturnType<typeof setTimeout>|null} */
  let intakePersistTimer = null;

  function syncIntakeFormToSession(fieldId = null) {
    const state = store.getState();
    let session = state.session;
    const roomNameEl = /** @type {HTMLInputElement|null} */ ($('room-name'));
    const description = /** @type {HTMLTextAreaElement|null} */ ($('description'));
    const surveyor = /** @type {HTMLInputElement|null} */ ($('surveyor'));
    if (roomNameEl) {
      session = setRoomName(session, roomNameEl.value);
    }
    if (description) {
      session = setBasicDescription(session, description.value);
    }
    if (surveyor) {
      session = { ...session, surveyorName: surveyor.value };
    }
    session = setSessionSettings(session, readSettingsFromForm($));
    const intakeDirtyFields = new Set(state.intakeDirtyFields);
    if (fieldId) intakeDirtyFields.add(fieldId);
    store.setState({ session, intakeDirtyFields });
  }

  function persistIntakeDraftNow() {
    if (intakePersistTimer != null) {
      clearTimeoutFn(intakePersistTimer);
      intakePersistTimer = null;
    }
    const { intakeDirtyFields } = store.getState();
    if (!intakeDirtyFields.size) return { ok: true };
    const saved = deps.persist();
    if (saved.ok) store.setState({ intakeDirtyFields: new Set() });
    return saved;
  }

  function queueIntakeDraftPersist(fieldId) {
    syncIntakeFormToSession(fieldId);
    if (intakePersistTimer != null) clearTimeoutFn(intakePersistTimer);
    intakePersistTimer = setTimeoutFn(() => {
      intakePersistTimer = null;
      const { intakeDirtyFields } = store.getState();
      if (!intakeDirtyFields.size) return;
      const saved = deps.persist();
      if (saved.ok) store.setState({ intakeDirtyFields: new Set() });
    }, INTAKE_PERSIST_DEBOUNCE_MS);
  }

  function clearIntakeTimer() {
    if (intakePersistTimer != null) {
      clearTimeoutFn(intakePersistTimer);
      intakePersistTimer = null;
    }
    store.setState({ intakeDirtyFields: new Set() });
  }

  return {
    syncIntakeFormToSession,
    persistIntakeDraftNow,
    queueIntakeDraftPersist,
    clearIntakeTimer,
    INTAKE_PERSIST_DEBOUNCE_MS,
  };
}
