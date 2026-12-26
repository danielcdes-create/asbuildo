// @ts-check
import { closePhotoOverlayEditors as closePhotoAnnotator } from '../../ui/photoOverlayEditor.js';
import { t } from '../../domain/i18n.js';
import { systemError } from '../../domain/uiSystemText.js';
import { confirmDialog } from '../../ui/appModal.js';

export function createLibrarySyncUi({
  api,
  $,
  library,
  locale,
  updateOperationalSyncIndicator,
  renderLibraryPanel,
}) {
  function showSyncMsg(kind, text) {
    const msg = $('sync-msg') || $('home-session-msg');
    if (!msg) return;
    msg.className =
      kind === 'success' ? 'alert success' : kind === 'warn' ? 'alert warn' : 'alert error';
    msg.textContent = kind === 'error' ? systemError(text, locale()) : text;
    msg.classList.remove('hidden');
    msg.removeAttribute('hidden');
  }

  function includePhotoChecked() {
    return /** @type {HTMLInputElement|null} */ ($('sync-include-photo'))?.checked === true;
  }

  function selectedRemoteId() {
    return String(/** @type {HTMLSelectElement|null} */ ($('sync-remote-id'))?.value || '').trim();
  }

  /**
   * @param {{ entries?: Array<{ id: string, title?: string, projectName?: string }> }|null|undefined} libraryPayload
   */
  function fillRemoteSelect(libraryPayload) {
    const sel = /** @type {HTMLSelectElement|null} */ ($('sync-remote-id'));
    if (!sel) return;
    const prev = sel.value;
    const entries = libraryPayload?.entries || [];
    sel.innerHTML = '';
    if (entries.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = t('sync.remoteEmpty', locale());
      sel.appendChild(opt);
      return;
    }
    for (const e of entries) {
      const opt = document.createElement('option');
      opt.value = e.id;
      const title = e.title || e.id;
      opt.textContent = e.projectName ? `${title} · ${e.projectName}` : title;
      sel.appendChild(opt);
    }
    if (prev && [...sel.options].some((o) => o.value === prev)) sel.value = prev;
  }

  /**
   * @param {HTMLInputElement|null} tokenInput
   * @returns {{ ok: boolean, error?: string }}
   */
  function persistManualSyncToken(tokenInput) {
    if (!tokenInput) return { ok: true };
    const raw = tokenInput.value.trim();
    if (!raw) {
      const existing = library.loadSyncToken?.() || '';
      if (existing) tokenInput.value = existing;
      else library.saveSyncToken?.('');
      return { ok: true };
    }
    const res = library.saveSyncToken?.(raw);
    if (res && res.ok === false) return res;
    return { ok: true };
  }

  /**
   * @param {{ quiet?: boolean, silentIfUnauthenticated?: boolean }} [opts]
   */
  async function onSyncStatus(opts = {}) {
    const quiet = opts.quiet === true;
    const silentIfUnauthenticated = opts.silentIfUnauthenticated === true;
    const tokenInput = /** @type {HTMLInputElement|null} */ ($('sync-token'));
    const savedBefore = persistManualSyncToken(tokenInput);
    if (!savedBefore.ok) {
      const statusEl = $('sync-status');
      const errText = savedBefore.error || t('sync.msg.fail', locale());
      if (statusEl) statusEl.textContent = systemError(errText, locale());
      updateOperationalSyncIndicator('error');
      if (!quiet) showSyncMsg('error', errText);
      return { ok: false, error: errText };
    }
    const statusEl = $('sync-status');
    const r = await library.fetchSyncStatus();
    if (!r.ok) {
      if (!silentIfUnauthenticated) updateOperationalSyncIndicator('error');
      if (silentIfUnauthenticated) return r;
      if (statusEl)
        statusEl.textContent = systemError(r.error || t('sync.msg.fail', locale()), locale());
      if (!quiet) showSyncMsg('error', r.error || t('sync.msg.fail', locale()));
      return r;
    }
    if (silentIfUnauthenticated && !r.syncEnabled) {
      updateOperationalSyncIndicator('saved');
      return r;
    }
    const loc = locale();
    if (tokenInput && r.syncEnabled && r.sessionAuth && !tokenInput.value) {
      tokenInput.placeholder = t('sync.tokenAutoPlaceholder', loc);
    }
    const statusText = r.syncEnabled
      ? t(r.sessionAuth ? 'sync.status.sessionAuth' : 'sync.status.on', loc, {
          count: String(r.entryCount ?? 0),
        })
      : t('sync.status.off', loc);
    if (statusEl) statusEl.textContent = statusText;
    updateOperationalSyncIndicator(r.syncEnabled ? 'synced' : 'saved');
    if (r.syncEnabled) {
      const listed = await library.fetchSyncLibrary();
      if (listed.ok) fillRemoteSelect(listed.library);
      if (quiet && library.syncOnlineNow) {
        const online = await library.syncOnlineNow({ includePhoto: false });
        if (online?.ok && online.syncEnabled) {
          updateOperationalSyncIndicator('synced');
          if (online.pulled > 0) renderLibraryPanel();
          if (statusEl) {
            statusEl.textContent = t('sync.status.online', loc, {
              count: String(online.entryCount ?? r.entryCount ?? 0),
              pushed: String(online.pushed ?? 0),
              pulled: String(online.pulled ?? 0),
            });
          }
          const listedAfter = await library.fetchSyncLibrary();
          if (listedAfter.ok) fillRemoteSelect(listedAfter.library);
        } else if (online && !online.ok) {
          updateOperationalSyncIndicator('error');
        }
      }
    }
    if (!quiet) showSyncMsg('success', r.listenHint || statusText);
    return r;
  }

  let syncActionBusy = false;
  function setSyncButtonsDisabled(disabled) {
    for (const id of [
      'btn-sync-status',
      'btn-sync-push',
      'btn-sync-pull-new',
      'btn-sync-pull-merge',
    ]) {
      const btn = /** @type {HTMLButtonElement|null} */ ($(id));
      if (btn) btn.disabled = disabled;
    }
  }

  async function onSyncPush() {
    if (syncActionBusy) return { ok: false, busy: true };
    syncActionBusy = true;
    setSyncButtonsDisabled(true);
    try {
      const tokenInput = /** @type {HTMLInputElement|null} */ ($('sync-token'));
      const savedToken = persistManualSyncToken(tokenInput);
      if (!savedToken.ok) {
        const errText = savedToken.error || t('sync.msg.fail', locale());
        updateOperationalSyncIndicator('error');
        showSyncMsg('error', errText);
        return { ok: false, error: errText };
      }
      const r = await library.pushActiveToSync({ includePhoto: includePhotoChecked() });
      if (!r.ok) {
        updateOperationalSyncIndicator('error');
        showSyncMsg('error', r.error || t('sync.msg.fail', locale()));
        return r;
      }
      updateOperationalSyncIndicator('synced');
      showSyncMsg(
        r.partial ? 'warn' : 'success',
        t(r.partial ? 'sync.msg.partialMedia' : 'sync.msg.pushed', locale())
      );
      void onSyncStatus({ quiet: true });
      return r;
    } finally {
      syncActionBusy = false;
      setSyncButtonsDisabled(false);
    }
  }

  /**
   * @param {'new'|'merge'} mode
   */
  async function onSyncPull(mode) {
    if (syncActionBusy) return { ok: false, busy: true };
    syncActionBusy = true;
    setSyncButtonsDisabled(true);
    try {
      const tokenInput = /** @type {HTMLInputElement|null} */ ($('sync-token'));
      const savedToken = persistManualSyncToken(tokenInput);
      if (!savedToken.ok) {
        const errText = savedToken.error || t('sync.msg.fail', locale());
        updateOperationalSyncIndicator('error');
        showSyncMsg('error', errText);
        return { ok: false, error: errText };
      }
      if (mode === 'merge' && !(await confirmDialog(t('sync.confirm.merge', locale())))) {
        return { ok: false, cancelled: true };
      }
      const r = await library.pullFromSync({
        mode,
        remoteId: selectedRemoteId(),
        includePhoto: includePhotoChecked(),
      });
      if (!r.ok) {
        updateOperationalSyncIndicator('error');
        showSyncMsg('error', r.error || t('sync.msg.fail', locale()));
        return r;
      }
      updateOperationalSyncIndicator('synced');
      api.resetIllustratedReportState?.();
      closePhotoAnnotator();
      api.renderIntake();
      api.setStageVisibility();
      renderLibraryPanel();
      showSyncMsg(
        r.partial ? 'warn' : 'success',
        r.partial
          ? t('sync.msg.partialMedia', locale())
          : mode === 'merge'
            ? t('sync.msg.pulledMerge', locale())
            : t('sync.msg.pulledNew', locale())
      );
      return r;
    } finally {
      syncActionBusy = false;
      setSyncButtonsDisabled(false);
    }
  }

  /**
   * @param {{ runInitialSync?: boolean }} [panelOpts]
   */
  function bindSyncPanel(panelOpts = {}) {
    const openSyncBtn = $('btn-home-open-sync-settings');
    if (openSyncBtn && openSyncBtn.dataset.bound !== '1') {
      openSyncBtn.dataset.bound = '1';
      openSyncBtn.addEventListener('click', () => {
        if (api.openSettingsToSync) api.openSettingsToSync();
        else api.openSettingsPanel?.();
      });
    }
    const tokenInput = /** @type {HTMLInputElement|null} */ ($('sync-token'));
    if (!tokenInput || tokenInput.dataset.syncBound === '1') return;
    tokenInput.dataset.syncBound = '1';
    const saved = library.loadSyncToken?.() || '';
    if (saved && !tokenInput.value) tokenInput.value = saved;
    const persistToken = () => library.saveSyncToken?.(tokenInput.value);
    tokenInput.addEventListener('change', persistToken);
    tokenInput.addEventListener('blur', persistToken);
    $('btn-sync-status')?.addEventListener('click', () => {
      void onSyncStatus();
    });
    if (panelOpts.runInitialSync !== false) {
      if (saved) {
        void onSyncStatus({ quiet: true });
      } else if (
        typeof window !== 'undefined' &&
        (window.location?.protocol === 'http:' || window.location?.protocol === 'https:')
      ) {
        void onSyncStatus({ quiet: true, silentIfUnauthenticated: true });
      }
    }
    $('btn-sync-push')?.addEventListener('click', () => {
      void onSyncPush();
    });
    $('btn-sync-pull-new')?.addEventListener('click', () => {
      void onSyncPull('new');
    });
    $('btn-sync-pull-merge')?.addEventListener('click', () => {
      void onSyncPull('merge');
    });
    const libSearch = $('library-search');
    if (libSearch && libSearch.dataset.bound !== '1') {
      libSearch.dataset.bound = '1';
      libSearch.addEventListener('input', () => renderLibraryPanel());
    }
    const libFilter = $('library-status-filter');
    if (libFilter && libFilter.dataset.bound !== '1') {
      libFilter.dataset.bound = '1';
      libFilter.addEventListener('change', () => renderLibraryPanel());
    }
  }
  return { onSyncStatus, onSyncPush, onSyncPull, bindSyncPanel };
}
