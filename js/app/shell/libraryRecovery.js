// @ts-check
import { restoreSessionSnapshot } from '../../domain/sessionHistory.js';
import { renderRevisitDiffHtml } from '../../ui/recoveryView.js';
import { diffSessionMeasures, summarizeRevisitDiff } from '../../domain/sessionRevisit.js';
import { measureStepsForSession } from '../sessionHelpers.js';
import { closePhotoOverlayEditors as closePhotoAnnotator } from '../../ui/photoOverlayEditor.js';
import { t, localizeGuideStep } from '../../domain/i18n.js';
import { systemError, uiText } from '../../domain/uiSystemText.js';
import { setLastBackupAt } from '../../domain/fieldPrefs.js';
import { confirmDialog, confirmThen } from '../../ui/appModal.js';

export function createLibraryRecovery({
  api,
  $,
  store,
  library,
  intakeDraft,
  banners,
  getSession,
  fmt,
  locale,
  showStorageError,
  renderLibraryPanel,
}) {
  /**
   * Compara um snapshot (visita antiga) com a coleta atual e renderiza o
   * diff em #recovery-diff-panel (revisita — DATA-04/sessionRevisit.js).
   * @param {string} snapshotId
   */
  function onCompareSnapshot(snapshotId) {
    const oldSession = restoreSessionSnapshot(snapshotId, undefined);
    if (!oldSession) {
      showStorageError('Snapshot corrompido ou ausente.');
      return;
    }
    const newSession = getSession();
    const steps = measureStepsForSession(newSession);
    const toleranceMm = newSession?.settings?.designToleranceMm ?? 5;
    const rows = diffSessionMeasures(oldSession, newSession, steps, toleranceMm).map((row) => {
      const step = steps.find((item) => item.id === row.id);
      const customLabel =
        newSession.measures?.[row.id]?.customLabel || oldSession.measures?.[row.id]?.customLabel;
      return step && !customLabel
        ? { ...row, title: localizeGuideStep(step, locale()).title }
        : row;
    });
    const summary = summarizeRevisitDiff(rows);
    const panel = $('recovery-diff-panel');
    if (panel) panel.innerHTML = renderRevisitDiffHtml(rows, summary, { fmt, locale: locale() });
  }

  async function onRestoreSnapshotAsNew(snapshotId) {
    intakeDraft.persistIntakeDraftNow();
    const r = await library.onRestoreSnapshotAsNew(snapshotId);
    if (!r.ok) {
      if (!r.cancelled) showStorageError(r.error);
      return;
    }
    api.resetIllustratedReportState?.();
    // Fecha o anotador de fotos ao trocar de sessão: diferente do lightbox,
    // o overlay do anotador não trava o fundo (inert) enquanto aberto — se
    // ficasse aberto com um onSave pendente e o usuário trocasse de sessão
    // (o fundo continua clicável), "Salvar marcação" gravaria a foto anotada
    // na sessão NOVA em vez da sessão de origem (vazamento entre clientes,
    // achado real da revisão final). Fechar aqui invalida esse onSave.
    closePhotoAnnotator();
    api.renderIntake();
    api.setStageVisibility();
    renderLibraryPanel();
    const msg = $('intake-session-msg');
    if (msg) {
      msg.className = r.partial || r.warning ? 'alert warn' : 'alert success';
      msg.textContent =
        r.partial || r.warning
          ? t('library.msg.partialMedia', locale())
          : t('library.msg.snapshotRestored', locale(), { title: r.title });
      msg.classList.remove('hidden');
    }
  }

  function onReindexLibrary() {
    intakeDraft.persistIntakeDraftNow();
    const loc = locale();
    return confirmThen(
      uiText(
        'Reindexar biblioteca?\n\nCorpos órfãos voltam ao índice; entradas sem corpo são removidas. Um backup do índice é gravado antes.',
        'Reindex library?\n\nOrphan bodies return to the index; entries without a body are removed. The index is backed up first.',
        loc
      ),
      (ok) => {
        if (!ok) return;
        const raw = library.onReindexLibrary({ confirmed: true });
        const applyResult = (r) => {
          if (!r?.ok) {
            if (!r?.cancelled) showStorageError(r?.error);
            return;
          }
          api.renderIntake();
          api.setStageVisibility();
          renderLibraryPanel();
          const msg = $('intake-session-msg');
          if (msg) {
            msg.className = 'alert success';
            msg.textContent = r.message || '';
            msg.classList.remove('hidden');
          }
        };
        if (raw && typeof (/** @type {any} */ (raw).then) === 'function') {
          return /** @type {Promise<any>} */ (raw).then(applyResult);
        }
        applyResult(raw);
      }
    );
  }

  function onStorageSync(ev) {
    const beforeSessionId = getSession()?.id || null;
    const beforeMeasureId =
      store.getState().guideListSubview === 'form'
        ? $('guide-step-view')?.dataset?.measureId || null
        : null;
    const domDrafts =
      beforeMeasureId && typeof api.captureUnsavedDomDrafts === 'function'
        ? api.captureUnsavedDomDrafts()
        : null;
    const activeEl = /** @type {HTMLInputElement|HTMLTextAreaElement|null} */ (
      typeof document !== 'undefined' ? document.activeElement : null
    );
    const activeId = activeEl?.id || '';
    const isEditingMeasureField =
      store.getState().guideListSubview === 'form' &&
      [
        'r1',
        'r2',
        'r3',
        'design-mm',
        'measure-notes',
        'station-mm',
        'plumb-base-height',
        'plumb-position-x',
        'plumb-start-height',
        'plumb-end-height',
      ].includes(activeId);
    const savedActiveVal = isEditingMeasureField ? activeEl?.value : null;
    const savedMeasureId = isEditingMeasureField
      ? activeEl?.dataset?.measureId || $('guide-step-view')?.dataset?.measureId || null
      : null;

    const r = library.onStorageSync(ev);
    if (!r) return;
    if (r.kind === 'same_session') {
      banners.showMultiTabBanner(r.banner);
      if (r.session.stage !== r.prevStage) api.setStageVisibility();
      else if (r.session.stage === 'intake') api.renderIntake();
      else if (r.session.stage === 'guided_measure') {
        api.renderGuideStep();
        const afterMeasureId = $('guide-step-view')?.dataset?.measureId || null;
        if (
          domDrafts &&
          r.session.id === beforeSessionId &&
          beforeMeasureId &&
          afterMeasureId === beforeMeasureId &&
          typeof api.restoreUnsavedDomDrafts === 'function'
        ) {
          api.restoreUnsavedDomDrafts(domDrafts);
        } else if (isEditingMeasureField && typeof savedActiveVal === 'string') {
          const restoredEl = /** @type {HTMLInputElement|HTMLTextAreaElement|null} */ ($(activeId));
          const currentMeasureId =
            restoredEl?.dataset?.measureId || $('guide-step-view')?.dataset?.measureId || null;
          if (restoredEl && (!savedMeasureId || savedMeasureId === currentMeasureId)) {
            restoredEl.value = savedActiveVal;
          }
        }
      } else if (r.session.stage === 'review') api.renderReview();
    } else {
      renderLibraryPanel();
    }
  }

  /**
   * @param {File|null|undefined} file
   * @param {'new'|'replace'|'merge'} [mode]
   */
  async function onImportSessionFile(file, mode = 'new') {
    if (!file) return;
    const r = await library.importSessionFile(file, {
      mode,
      persistIntakeDraftNow: () => intakeDraft.persistIntakeDraftNow(),
    });
    const msg = $('session-file-msg') || $('intake-session-msg') || $('copy-msg');
    const loc = locale();
    if (!r.ok) {
      if (r.cancelled) return;
      if (msg) {
        msg.className = 'alert error';
        msg.textContent = systemError(r.error || t('library.msg.importFail', loc), loc);
        msg.classList.remove('hidden');
      }
      return;
    }
    api.resetIllustratedReportState?.();
    // Fecha o anotador de fotos ao trocar de sessão: diferente do lightbox,
    // o overlay do anotador não trava o fundo (inert) enquanto aberto — se
    // ficasse aberto com um onSave pendente e o usuário trocasse de sessão
    // (o fundo continua clicável), "Salvar marcação" gravaria a foto anotada
    // na sessão NOVA em vez da sessão de origem (vazamento entre clientes,
    // achado real da revisão final). Fechar aqui invalida esse onSave.
    closePhotoAnnotator();
    api.renderIntake();
    api.setStageVisibility();
    if (msg) {
      msg.className = r.partial || r.warning ? 'alert warn' : 'alert success';
      const summary = r.summary || '';
      msg.textContent =
        r.mode === 'merge'
          ? t('library.msg.importMerge', loc, { summary })
          : r.mode === 'replace'
            ? t('library.msg.importReplace', loc, { summary })
            : t('library.msg.importNew', loc);
      if (r.partial || r.warning) msg.textContent += ' ' + t('library.msg.partialMedia', loc);
      msg.classList.remove('hidden');
    }
    renderLibraryPanel();
  }

  /** Mensagem inline da área de backup (Central de recuperação). */
  function showBackupMsg(kind, text) {
    const msg = $('backup-msg');
    if (!msg) return;
    msg.className = kind === 'success' ? 'alert success' : 'alert error';
    msg.textContent = kind === 'success' ? text : systemError(text, locale());
    msg.classList.remove('hidden');
  }

  let backupBusy = false;
  async function onDownloadLibraryBackup() {
    if (backupBusy) return { ok: false, busy: true };
    backupBusy = true;
    const backupBtn = /** @type {HTMLButtonElement|null} */ (
      $('btn-backup-download') || $('btn-download-library-backup')
    );
    if (backupBtn) {
      backupBtn.disabled = true;
      backupBtn.setAttribute('aria-busy', 'true');
    }
    try {
      const includeMedia =
        /** @type {HTMLInputElement|null} */ ($('backup-include-media'))?.checked === true;
      let r = await library.downloadLibraryBackup({ includeMedia });
      if (!r?.ok && r?.partialAvailable) {
        const confirmMsg = uiText(
          `${r.error}\n\nDeseja exportar um backup parcial apenas com os ambientes legíveis? O carimbo de backup completo anterior será mantido.`,
          `${r.error}\n\nDo you want to export a partial backup with only readable rooms? The previous full backup timestamp will be preserved.`,
          locale()
        );
        if (!(await confirmDialog(confirmMsg))) {
          showBackupMsg('error', r.error || 'Falha ao gerar o backup.');
          return r;
        }
        r = await library.downloadLibraryBackup({ includeMedia, allowPartial: true });
      }
      if (!r?.ok) {
        if (r?.cancelled) return r;
        showBackupMsg('error', r?.error || 'Falha ao gerar o backup.');
        return r;
      }
      if (r.partial) {
        showBackupMsg(
          'error',
          r.warning ||
            uiText(
              `Backup parcial com ${r.count} ambiente(s). Ambientes ilegíveis ficaram de fora.`,
              `Partial backup with ${r.count} room(s). Unreadable rooms were omitted.`,
              locale()
            )
        );
        return r;
      }
      setLastBackupAt(new Date().toISOString());
      $('backup-reminder')?.classList.add('hidden');
      showBackupMsg(
        'success',
        uiText(
          `Backup com ${r.count} ambiente(s) baixado${includeMedia ? ' (com fotos)' : ' (sem fotos)'}. Guarde o arquivo fora deste aparelho.`,
          `Backup with ${r.count} room(s) downloaded${includeMedia ? ' (with photos)' : ' (without photos)'}. Keep the file outside this device.`,
          locale()
        )
      );
      return r;
    } finally {
      backupBusy = false;
      if (backupBtn) {
        backupBtn.disabled = false;
        backupBtn.removeAttribute('aria-busy');
      }
    }
  }

  /** @param {File|null|undefined} file */
  async function onRestoreLibraryBackup(file) {
    if (!file) return;
    const r = await library.restoreLibraryBackup(file);
    if (!r.ok) {
      showBackupMsg('error', r.error || 'Falha ao restaurar o backup.');
      return r;
    }
    if (r.background) {
      renderLibraryPanel();
      showBackupMsg(
        'success',
        uiText(
          `${r.restored} ambiente(s) restaurados na biblioteca.`,
          `${r.restored} room(s) restored in the library.`,
          locale()
        )
      );
      return r;
    }
    api.resetIllustratedReportState?.();
    closePhotoAnnotator();
    api.renderIntake();
    api.setStageVisibility();
    renderLibraryPanel();
    const base = uiText(
      `${r.restored} de ${r.total} ambiente(s) restaurados como novos — nada foi sobrescrito.`,
      `${r.restored} of ${r.total} room(s) restored as new — nothing was overwritten.`,
      locale()
    );
    if ((r.photoStripped ?? 0) > 0) {
      // Cota do navegador estourou no meio: os ambientes entraram, mas sem as
      // fotos. Dizer "restaurado" em verde e omitir isso seria enganoso.
      showBackupMsg(
        'error',
        base +
          ' ' +
          uiText(
            `Atenção: em ${r.photoStripped} deles as FOTOS não couberam no espaço do navegador e foram removidas. Libere espaço (apague ambientes antigos) e restaure de novo se precisar das fotos.`,
            `Warning: photos in ${r.photoStripped} room(s) exceeded browser storage and were removed. Free space (delete old rooms) and restore again if you need the photos.`,
            locale()
          )
      );
      return r;
    }
    showBackupMsg('success', base);
    return r;
  }

  async function onDownloadSession(includePhoto = false) {
    const loc = locale();
    if (includePhoto && !(await confirmDialog(t('library.confirm.downloadMedia', loc)))) {
      return;
    }
    const r = await library.downloadSessionFile({ includePhoto });
    return finish(r);
    function finish(r) {
      if (r?.cancelled) return r;
      const msg = $('session-file-msg') || $('intake-session-msg') || $('copy-msg');
      if (!msg) return r;
      msg.className = r?.ok ? 'alert success' : 'alert error';
      msg.textContent = r?.ok
        ? includePhoto
          ? t('library.msg.downloadedMedia', loc)
          : t('library.msg.downloadedSafe', loc)
        : systemError(r?.error || t('library.msg.downloadFail', loc), loc);
      msg.classList.remove('hidden');
      return r;
    }
  }
  return {
    onCompareSnapshot,
    onRestoreSnapshotAsNew,
    onReindexLibrary,
    onStorageSync,
    onImportSessionFile,
    onDownloadLibraryBackup,
    onRestoreLibraryBackup,
    onDownloadSession,
  };
}
