// @ts-check
/**
 * Funil visível do Escopo. As regras puras estão em scopeFunnel.js.
 */

import { getResponsibleName, setResponsibleName } from '../../domain/fieldPrefs.js';
import { t } from '../../domain/i18n.js';
import { inferProfileFromRoomName } from '../../domain/profiles.js';
import {
  keepRoomChecklist,
  scopeStrategyPatch,
  showsFinishedFloorThickness,
  strategyOptionsForExtent,
} from '../../domain/scopeFunnel.js';
import { activeSurveyProject, isRealSurveyProject } from '../../domain/surveyProjects.js';

/**
 * @param {unknown} value
 */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * @param {HTMLElement|null|undefined} el
 * @param {boolean} hidden
 */
function setHidden(el, hidden) {
  if (!el) return;
  el.hidden = hidden;
  el.classList.toggle('hidden', hidden);
}

export function createScopeFunnelUi(api) {
  const { $ } = api;
  let wired = false;

  function locale() {
    return api.getSession()?.settings?.locale;
  }

  function authorLabel(name) {
    const shown = String(name || '').trim();
    return shown || t('scope.author.unknown', locale());
  }

  function paintAuthor(name) {
    const shown = String(name || '').trim();
    const el = $('scope-author-name');
    if (el) el.textContent = authorLabel(shown);
    const editBtn = $('btn-edit-author');
    if (editBtn) {
      const loc = locale();
      editBtn.textContent = shown
        ? loc === 'en-US'
          ? 'Edit'
          : 'Editar'
        : loc === 'en-US'
          ? 'Set'
          : 'Definir';
    }
  }

  /**
   * @param {string} extent
   */
  function syncExtentControls(extent) {
    const room = /** @type {HTMLButtonElement|null} */ ($('scope-extent-room'));
    const work = /** @type {HTMLButtonElement|null} */ ($('scope-extent-work'));
    room?.setAttribute('aria-pressed', String(extent === 'room'));
    work?.setAttribute('aria-pressed', String(extent === 'work'));
    const focus = $('scope-strategy-focus');
    const grouping = $('scope-strategy-grouping');
    // Project types are offered only inside the explicit creation form.
    setHidden(focus, true);
    setHidden(grouping, extent !== 'work');
    setHidden($('scope-place-tags'), extent !== 'room');
    const host = $('scope-level-strategy');
    setHidden(host, extent !== 'work');
    const chosen = host?.dataset.strategy || '';
    const allowed = strategyOptionsForExtent(extent);
    if (host && chosen && !allowed.includes(chosen)) host.dataset.strategy = '';
    for (const id of ['wall', 'perimeter', 'niche', 'room_queue', 'continuous_plan']) {
      const btn = document.querySelector(`[data-scope-strategy="${id}"]`);
      btn?.setAttribute('aria-pressed', String(host?.dataset.strategy === id));
    }
    const showQueue = extent === 'work' && host?.dataset.strategy === 'room_queue';
    setHidden($('scope-room-checklist'), !showQueue);
    if (showQueue) renderRoomChecklist();
  }

  function syncScopeFunnel() {
    const extent = $('location-kind')?.value === 'work' ? 'work' : 'room';
    syncExtentControls(extent);
    const floor = /** @type {HTMLSelectElement|null} */ ($('work-floor'))?.value || '';
    syncFinishedFloorThickness(floor);
    const sessionName = String(api.getSession()?.surveyorName || '').trim();
    const cached = getResponsibleName();
    const shown = sessionName || cached;
    const surveyor = /** @type {HTMLInputElement|null} */ ($('surveyor'));
    if (surveyor && document.activeElement !== surveyor && !surveyor.value.trim() && shown)
      surveyor.value = shown;
    paintAuthor(surveyor?.value.trim() || shown);
  }

  function syncFinishedFloorThickness(floorState) {
    const field = $('finished-floor-thickness-field');
    setHidden(field, !showsFinishedFloorThickness(floorState));
  }

  function renderRoomChecklist() {
    const list = $('scope-room-checklist');
    if (!list) return;
    const session = api.getSession();
    const workId =
      /** @type {HTMLSelectElement|null} */ ($('intake-project-select'))?.value ||
      session?.workId ||
      '';
    const entries = api.store.getState().library?.entries || [];
    const existing = workId
      ? entries
          .filter((entry) => entry?.projectId === workId)
          .map((entry) => ({ id: entry.id, title: entry.title || '' }))
      : [];
    const checklist = keepRoomChecklist(existing, {
      id: session?.id,
      title: session?.roomName || '',
    });
    const lead = t('scope.checklist.lead', locale());
    const items = checklist.rooms
      .map((room) => {
        const title = room.title || t('scope.checklist.unnamed', locale());
        return `<li data-room-id="${escapeHtml(room.id)}">${escapeHtml(title)}</li>`;
      })
      .join('');
    list.innerHTML = `<p class="scope-checklist-lead">${escapeHtml(lead)}</p><ul>${items}</ul>`;
  }

  /**
   * @param {string} strategy
   */
  function applyStrategy(strategy) {
    const extent = $('location-kind')?.value === 'work' ? 'work' : 'room';
    const patch = scopeStrategyPatch(extent, strategy);
    if (!patch) return;
    const host = $('scope-level-strategy');
    if (host) host.dataset.strategy = strategy;
    try {
      let session = api.getSession();
      const active = activeSurveyProject(session);
      if (!isRealSurveyProject(session, active) || active.kind !== patch.projectKind) {
        const details = /** @type {HTMLDetailsElement|null} */ ($('survey-project-create'));
        const kind = /** @type {HTMLSelectElement|null} */ ($('survey-project-kind'));
        if (details) details.open = true;
        if (kind) {
          const option = [...kind.options].find((row) => row.value === patch.projectKind);
          if (option && !option.disabled) kind.value = patch.projectKind;
        }
        $('survey-project-new-name')?.focus();
        return;
      }
      if (api.prepareLeaveMeasure?.().blocked) return;
      if (api.intakeDraft.persistIntakeDraftNow()?.ok === false) return;
      const previous = api.store.getState();
      session = { ...session, locationKind: patch.locationKind };
      api.store.setState({
        session,
        stepIndex: 0,
        guideListSubview: 'menu',
        proPendingAction: null,
        proActiveCreationQueue: null,
      });
      const saved = api.persist();
      if (saved?.ok === false) {
        api.store.setState(previous);
        return;
      }
      api.renderIntake();
      if (patch.checklist) renderRoomChecklist();
      if (strategy === 'continuous_plan') api.onStartGuide?.();
    } catch (error) {
      const msg = $('intake-error');
      if (msg) {
        msg.textContent = error instanceof Error ? error.message : String(error);
        msg.classList.remove('hidden');
      }
    }
  }

  /**
   * @param {'room'|'work'} extent
   */
  function chooseExtent(extent) {
    const host = $('scope-level-strategy');
    const chosen = host?.dataset.strategy || '';
    if (host && chosen && !strategyOptionsForExtent(extent).includes(chosen)) {
      host.dataset.strategy = '';
    }
    const sel = /** @type {HTMLSelectElement|null} */ ($('location-kind'));
    if (!sel) {
      syncExtentControls(extent);
      return;
    }
    if (sel.value !== extent) {
      sel.value = extent;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    syncExtentControls(extent);
  }

  function wireScopeFunnel() {
    if (wired) return;
    wired = true;
    $('scope-extent-room')?.addEventListener('click', () => chooseExtent('room'));
    $('scope-extent-work')?.addEventListener('click', () => chooseExtent('work'));
    document.querySelectorAll('[data-scope-strategy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const strategy = btn.getAttribute('data-scope-strategy') || '';
        applyStrategy(strategy);
      });
    });
    $('scope-place-tags')?.addEventListener('click', (event) => {
      const target = /** @type {HTMLElement} */ (event.target);
      const btn = target.closest?.('[data-place-tag]');
      const tag = btn?.getAttribute('data-place-tag') || '';
      const input = /** @type {HTMLInputElement|null} */ ($('room-name'));
      if (!tag || !input) return;
      input.value = tag;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      const inferred = inferProfileFromRoomName(tag);
      const profileSel = /** @type {HTMLSelectElement|null} */ ($('cfg-profile'));
      const hasMeasures = Object.keys(api.getSession()?.measures || {}).length > 0;
      if (
        inferred &&
        profileSel &&
        (!hasMeasures || profileSel.value === 'essential' || profileSel.value === 'generic')
      ) {
        profileSel.value = inferred;
        profileSel.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    $('surveyor')?.addEventListener('input', () => {
      const value = /** @type {HTMLInputElement|null} */ ($('surveyor'))?.value || '';
      setResponsibleName(value);
      paintAuthor(value);
    });
    $('work-floor')?.addEventListener('change', () => {
      const floor = /** @type {HTMLSelectElement|null} */ ($('work-floor'))?.value || '';
      syncFinishedFloorThickness(floor);
    });
    $('btn-edit-author')?.addEventListener('click', () => {
      const details = /** @type {HTMLDetailsElement|null} */ ($('intake-adjust-later'));
      if (details) details.open = true;
      const surveyor = /** @type {HTMLInputElement|null} */ ($('surveyor'));
      surveyor?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      surveyor?.focus();
    });
    $('btn-scope-adjust')?.addEventListener('click', () => {
      const details = /** @type {HTMLDetailsElement|null} */ ($('intake-adjust-later'));
      if (!details) return;
      details.open = !details.open;
      if (details.open) details.scrollIntoView({ block: 'nearest' });
    });
    syncScopeFunnel();
  }

  return { wireScopeFunnel, syncScopeFunnel, syncFinishedFloorThickness, renderRoomChecklist };
}
