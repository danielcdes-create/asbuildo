// @ts-check
/**
 * Controller testável: rascunho do intake (debounce + dirty fields).
 */

import { setBasicDescription, setRoomName, setSessionSettings } from '../../domain/session.js';
import { setResponsibleName } from '../../domain/fieldPrefs.js';
import { SURVEYOR_NAME_MAX, clampSurveyText } from '../../domain/textLimits.js';
import { readSettingsFromForm } from '../sessionHelpers.js';
import { patchSurveyDocument, PENDING_FINISH_IDS } from '../../domain/surveyDocument.js';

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

  /** @param {string | null} [fieldId] */
  function syncIntakeFormToSession(fieldId = null) {
    const state = store.getState();
    let session = state.session;
    const isCfgOnly = typeof fieldId === 'string' && fieldId.startsWith('cfg-');
    if (!isCfgOnly) {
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
        const clampedSurveyor = clampSurveyText(surveyor.value, SURVEYOR_NAME_MAX);
        session = { ...session, surveyorName: clampedSurveyor };
        if (fieldId === 'surveyor') setResponsibleName(clampedSurveyor);
      }
      const typeEl = /** @type {HTMLSelectElement|null} */ ($('survey-type'));
      const floorEl = /** @type {HTMLSelectElement|null} */ ($('work-floor'));
      const statusEl = /** @type {HTMLSelectElement|null} */ ($('finished-floor-status'));
      const thickEl = /** @type {HTMLInputElement|null} */ ($('finished-floor-thickness'));
      const pending = [];
      for (const id of PENDING_FINISH_IDS) {
        const cb = /** @type {HTMLInputElement|null} */ ($(`pending-finish-${id}`));
        if (cb && cb.checked) pending.push(id);
      }
      session = patchSurveyDocument(session, {
        surveyType: typeEl?.value || '',
        workCondition: {
          floor: floorEl?.value || '',
          pendingFinishes: pending,
          notes: session.workCondition?.notes || '',
        },
        finishedFloorStatus: statusEl?.value || '',
        finishedFloorThicknessMm: thickEl?.value ?? '',
      });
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
