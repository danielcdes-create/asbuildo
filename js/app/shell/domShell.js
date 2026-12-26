// @ts-check
import { prepareLegacyMedia } from '../adapters/legacyMediaAdapter.js';
/**
 * Fábrica do shell DOM — orquestra módulos (ARCH-01 / split).
 */

import {
  setSurveyProfile,
  setSessionSettings,
  reviewTabTargetFromStage,
} from '../../domain/session.js';
import { renderStorageQuotaBanner } from '../../ui/reviewPanels.js';
import {
  renderIntakeStage,
  fillSettingsFormFromSession,
  renderStandardsChip,
} from '../../ui/intakeView.js';
import { wireInfoTips } from '../../ui/infoTips.js';
import { BREEZE_ICONS } from '../../ui/icons.js';
import { wireSessionNotices } from '../../ui/sessionNotices.js';
import { createDialogController } from '../../ui/dialogController.js';
import { closePhotoLightbox, wirePhotoLightbox } from '../../ui/lightboxController.js';
import { setActiveReviewGroup } from '../../ui/reviewGroups.js';
import { collapseAllReviewSections } from '../../ui/reviewCollapsible.js';
import { createHashRouter } from './hashRouter.js';
import { applyChromeI18n, t } from '../../domain/i18n.js';
import { alertDialog } from '../../ui/appModal.js';
import { systemError, uiText } from '../../domain/uiSystemText.js';
import { APP_VERSION, formatAppVersionBadge } from '../../domain/appVersion.js';
import {
  ensureScope,
  ensureSettings,
  fmtSession,
  fmtAreaSession,
  measureProgressForSession,
  readSettingsFromForm,
} from '../sessionHelpers.js';
import { deriveSessionTitle } from '../../domain/sessionLibrary.js';
import { renderGlossary } from '../../ui/glossary.js';
import { renderHelpContent } from '../../ui/helpView.js';
import { createBanners } from './banners.js';
import { createPwaShell } from './pwa.js';
import { createToastHost } from './toast.js';
import { createPhotoGalleries } from './photoGalleries.js';
import { createScopeControls } from './scopeControls.js';
import { createSurveyProjectUi } from './surveyProjectUi.js';
import { createScopeFunnelUi } from './scopeFunnelUi.js';
import {
  activeSurveyProject,
  canUseProfessionalProject,
  isRealSurveyProject,
  listSurveyProjects,
} from '../../domain/surveyProjects.js';
import { createLibraryUi } from './libraryUi.js';
import { createReviewUi } from './reviewUi.js';
import { createGuideHandlers } from './guideHandlers.js';
import { createAiHandlers } from './aiHandlers.js';
import { createNewEnvConfirmHandler } from '../controllers/newEnvConfirmHandler.js';
import {
  isExpertModeEnabled,
  setExpertModeEnabled,
  isWakeLockPreferred,
  setWakeLockPreferred,
  requestWakeLock,
  releaseWakeLock,
  markExpertModeSuggestionShown,
  isSunModeEnabled,
  setSunModeEnabled,
  getThemeMode,
  setThemeMode,
  nextThemeMode,
  applyDocumentTheme,
  hasOnboardingCompleted,
  markOnboardingCompleted,
} from '../../domain/fieldPrefs.js';
import {
  estimateAsbuildoStorage,
  evaluateStoragePressure,
  formatStorageBytes,
} from '../../domain/storageQuota.js';
import {
  isAndroidNativeApk,
  isTauriNativeRuntime,
  tauriCheckOtaUpdate,
  tauriDownloadAndInstallOtaApk,
  tauriGetRuntimeInfo,
  tauriSaveNativeConfig,
  tauriToggleFullscreen,
  syncNativeThemePreference,
} from '../adapters/tauriNativeBridge.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Formato do "api" mutável compartilhado entre os 6 módulos do split de
 * domShell (achado baixo da auditoria 2026-07-25: `Record<string, any>` não
 * tipado). Cada módulo recebe este objeto já com as chaves anteriores no
 * pipeline de `Object.assign` (photoGalleries → scopeControls → libraryUi →
 * reviewUi → guideHandlers → aiHandlers) e devolve um subconjunto de novas
 * chaves — por isso o tipo aqui é a UNIÃO de tudo que qualquer módulo lê ou
 * escreve, não o que um módulo específico já tem no momento em que roda.
 *
 * @typedef {object} ShellApi
 * @property {import('../createAppContext.js').AppContext} ctx
 * @property {import('../createAppContext.js').AppContext['store']} store
 * @property {import('../createAppContext.js').AppContext['library']} library
 * @property {import('../createAppContext.js').AppContext['guide']} guide
 * @property {import('../createAppContext.js').AppContext['proSequence']} proSequence
 * @property {import('../createAppContext.js').AppContext['intakeDraft']} intakeDraft
 * @property {import('../createAppContext.js').AppContext['privacyAi']} privacyAi
 * @property {import('../createAppContext.js').AppContext['laser']} [laser]
 * @property {import('../createAppContext.js').AppContext['$']} $
 * @property {() => import('../../domain/session.js').Session} getSession
 * @property {ReturnType<typeof import('./banners.js').createBanners>} banners
 * @property {ReturnType<typeof import('./pwa.js').createPwaShell>} pwa
 * @property {ReturnType<typeof import('./toast.js').createToastHost>} toast
 * @property {(str: unknown) => string} escapeHtml
 * @property {(mm: number|null|undefined) => string} fmt
 * @property {(m2: number|null|undefined) => string} fmtArea
 * @property {() => void} [flushNoteAutosave]
 * @property {() => import('../../domain/session.js').Session} syncEnsure
 * @property {() => void} refreshStorageQuotaBanners
 * @property {() => void} [renderStorageMeter]
 * @property {() => void} [syncOfflineBanner]
 * @property {(opts?: { online?: boolean, lightweight?: boolean }) => { ok: boolean, warning?: string, error?: string, photoStripped?: boolean, storageResult?: object, skipped?: boolean }} persist
 * @property {() => void} [showStorageFailedMsg]
 * @property {() => Array<{ src: string, caption: string }>} buildWideLightboxItems
 * @property {() => Array<{ src: string, caption: string }>} buildClarifiedLightboxItems
 * @property {() => void} renderWidePhotoGallery
 * @property {(galleryId: string, opts?: { countId?: string, emptyHtml?: string }) => void} fillClarifiedGallery
 * @property {() => void} renderClarifiedGalleries
 * @property {(galleryId: string) => void} fillWideGalleryCompact
 * @property {() => void} renderSessionPhotoStrips
 * @property {(stepId: string) => void} renderStepAttachments
 * @property {(openPicker?: () => void) => void} captureStepPhotoContext
 * @property {(files: FileList|File[]|null|undefined) => Promise<void>} onAddStepPhotos
 * @property {() => void} [resumePendingPhotos]
 * @property {(containerId: string, scope: object, idPrefix: string) => void} renderSurveySketch
 * @property {() => void} renderScopeControls
 * @property {(mode: 'list'|'pro') => void} applyCaptureModeToIntake
 * @property {() => void} [onSaveCustomProfile]
 * @property {() => void} [onDeleteCustomProfile]
 * @property {() => import('../../domain/profiles.js').CustomProfileDef[]} [listCustomProfiles]
 * @property {(selectedId?: string) => void} [fillProfileSelect]
 * @property {() => void} renderRecoveryCenter
 * @property {() => void} renderLibraryPanel
 * @property {(id: string) => void} openLibrarySession
 * @property {(snapshotId: string) => void} onRestoreSnapshotAsNew
 * @property {() => void} onReindexLibrary
 * @property {(ev: StorageEvent|null) => ({ kind: string, [key: string]: any }|null)} onStorageSync
 * @property {(file: File|null|undefined, mode?: string) => Promise<void>} onImportSessionFile
 * @property {(includePhoto?: boolean) => void} onDownloadSession
 * @property {() => any} [onDownloadLibraryBackup]
 * @property {(file?: File|null) => Promise<any>} [onRestoreLibraryBackup]
 * @property {(opts?: { quiet?: boolean }) => Promise<any>} [onSyncStatus]
 * @property {() => Promise<any>} [onSyncPush]
 * @property {(mode: 'new'|'merge') => Promise<any>} [onSyncPull]
 * @property {() => void} onSignatureClear
 * @property {() => Promise<void> | void} [onPreviewIllustratedReport]
 * @property {() => void} onDownloadIllustratedReport
 * @property {() => void} resetIllustratedReportState
 * @property {() => void} resetPlanningZoneDraft
 * @property {() => void} onNewSession
 * @property {(stepId: string) => void} openGuideAtStepId
 * @property {() => void} renderMissingChecklist
 * @property {() => string} buildExportText
 * @property {() => void} renderAuditPanel
 * @property {() => void} renderSlopeUi
 * @property {() => void} renderReview
 * @property {() => void} onAddSlope
 * @property {() => void} onSuggestExtremes
 * @property {(mm: number) => string} displayReadingInWorkUnit
 * @property {(entry: object|null|undefined) => void} renderFinalBox
 * @property {() => void} renderGuideStep
 * @property {() => void} renderGuidePanel
 * @property {(stepId: string) => void} onOpenStepFromList
 * @property {(fieldId: string) => void} [openIntakeField]
 * @property {(countKey: string) => void} onAddElementDom
 * @property {() => void} onBackToListDom
 * @property {() => void} [onRemoveWallExtraDom]
 * @property {() => void} [onAdvanceSequenceDom]
 * @property {() => void} onSaveMeasureDom
 * @property {() => void} [onAcceptSpreadDom]
 * @property {() => void} [onVoiceReadingDom]
 * @property {() => void} [onVoiceConfirmDom]
 * @property {() => void} [onVoiceCancelDom]
 * @property {() => void} [onClearLastReadingDom]
 * @property {() => void} [refreshVoiceReadingAvailability]
 * @property {() => void} [onLaserReadingDom]
 * @property {() => void} [onLaserRemoteMeasureDom]
 * @property {() => void} [onLaserRemoteCancelDom]
 * @property {() => void} [refreshLaserReadingAvailability]
 * @property {(ev?: Event) => void} [onFieldConfirmDom]
 * @property {() => void} onMarkAbsentDom
 * @property {(reason: 'absent'|'inaccessible'|'later') => void} [onNaReasonDom]
 * @property {() => void} onClearAbsentDom
 * @property {() => void} [onRedoMeasureDom]
 * @property {(instrument: 'd9'|'tape'|string|null) => void} [onInstrumentChipDom]
 * @property {() => void} [updateLivePreviewFromForm]
 * @property {(ev: KeyboardEvent, id: 'r1'|'r2'|'r3') => void} [onReadingKeydown]
 * @property {() => void} onSaveNoteDom
 * @property {() => void} [queueNoteAutosave]
 * @property {(ev?: Event) => void} [onTradeExtraInputDom]
 * @property {(ev?: Event) => void} [onTradeExtraChangeDom]
 * @property {(individual?: boolean) => void} [onSurveyPackDom]
 * @property {() => void} [onSurveyRevisionDom]
 * @property {() => boolean} [allowSurveyEdit]
 * @property {() => void} onNextDom
 * @property {() => void} onPrevDom
 * @property {() => void} [syncWakeLockForStage]
 * @property {() => void} onStartGuide
 * @property {() => void} goToReviewDom
 * @property {() => void} backToIntakeDom
 * @property {() => void} backToGuideDom
 * @property {() => { blocked: boolean }} [autoSaveCurrentMeasureIfNeeded]
 * @property {() => void} [flushCompleteUnsavedMeasure]
 * @property {() => { blocked: boolean }} [prepareLeaveMeasure]
 * @property {() => void} [onProAddWallDom]
 * @property {() => void} [onProAddOpeningStartDom]
 * @property {() => void} [onProToggleCloseDom]
 * @property {() => void} [onProFinishOpenDom]
 * @property {() => void} renderPrivacyCenter
 * @property {() => Promise<void>} refreshAiStatus
 * @property {() => boolean} isAiAutoPipelineEnabled
 * @property {() => void} loadAiAutoPref
 * @property {() => void} saveAiAutoPref
 * @property {() => boolean} shouldAutoRunAiPipeline
 * @property {(opts?: { confirmed?: boolean }) => object} applyAiSuggestedScope
 * @property {(applyBtn: HTMLButtonElement|null, ready: boolean) => void} setApplySuggestionReady
 * @property {() => Promise<void>} onAiPipeline
 * @property {() => void} onAiApplyScope
 * @property {() => void} onAiDiffApply
 * @property {() => void} onAiDiffCancel
 * @property {(files: FileList|File[]|null|undefined) => Promise<void>} onPhotoChange
 * @property {() => Promise<void>} onClearAllLocalData
 * @property {() => void} setStageVisibility
 * @property {() => void} renderIntake
 * @property {() => void} renderSurveyProjects
 * @property {() => void} [wireScopeFunnel]
 * @property {() => void} [syncScopeFunnel]
 * @property {() => void} scrollToTop
 * @property {(status: 'saved'|'saving'|'error') => void} [setSaveStatus]
 * @property {() => void} [updateAppChrome]
 * @property {() => void} [openSettingsPanel]
 * @property {() => void} [openSettingsToSync]
 * @property {() => void} [closeSettingsPanel]
 * @property {(nav?: { level?: 'works'|'rooms'|'projects', workId?: string|null, roomId?: string|null }) => void} openHomeView
 * @property {() => void} [openHomeAtCurrentRoom]
 * @property {() => void} closeHomeView
 * @property {() => { level: 'works'|'rooms'|'projects', workId: string|null, roomId: string|null }} [getHomeRoute]
 * @property {(nav: { level?: 'works'|'rooms'|'projects', workId?: string|null, roomId?: string|null }, opts?: { render?: boolean }) => void} [setHomeRoute]
 * @property {() => boolean} [stepUpHomeHierarchy]
 * @property {(sessionId: string|null, projectId: string|null, opts?: { forceStage?: 'intake'|'guided_measure'|'review' }) => void} [openRoomOnProject]
 * @property {(target: 'intake'|'guided_measure'|'review') => void} onStageTabDom
 * @property {() => any} [captureUnsavedDomDrafts]
 * @property {(snapshot: any) => void} [restoreUnsavedDomDrafts]
 * @property {(opts?: { projectId?: string, projectName?: string }|null) => void} [openNewEnvironmentDialog]
 * @property {() => void} [openNewProjectDialog]
 * @property {(name: string, opts?: { projectId?: string|null, projectName?: string|null }) => { ok: boolean, reason?: string }} [createNewEnvironmentWithName]
 * @property {(opts?: { name?: string }|null) => void} [beginNewProjectFlow]
 * @property {(projectName: string) => { ok: boolean, reason?: string, project?: { id: string, name: string } }} [confirmNewProjectName]
 * @property {(projectId: string, projectName?: string) => void} [assignActiveRoomToProject]
 * @property {(selectedId?: string|null) => void} [fillProjectSelects]
 * @property {() => { id: string|null, name: string }} [activeProjectMeta]
 * @property {() => { id: string, name: string }|null} [getPendingNewProject]
 * @property {(p: { id: string, name: string }|null) => void} [setPendingNewProject]
 * @property {() => void} [commitPendingNewProject]
 * @property {() => void} [openHelpDrawer]
 * @property {() => void} [closeHelpDrawer]
 * @property {() => void} [syncHashFromState]
 * @property {(opts?: { redraw?: boolean }) => void} [applyThemeAndSync]
 */

/**
 * @param {import('../createAppContext.js').AppContext} ctx
 */
export function createDomShell(ctx) {
  const dialogs = createDialogController(document);
  const { store, library, guide, proSequence, intakeDraft, privacyAi, laser, $ } = ctx;
  const getSession = () => store.getState().session;
  const banners = createBanners($, getSession);
  const pwa = createPwaShell($, banners, {
    pendingMessage: () => t('pwa.preparing', getSession()?.settings?.locale),
    onDeferred: () => {
      const banner = $('pwa-update-banner');
      const message = banner?.querySelector('.multi-tab-banner-text');
      if (message) message.textContent = t('pwa.updateDeferred', getSession()?.settings?.locale);
      if (banner) {
        banner.setAttribute('role', 'status');
        banners.requestTopBanner('pwa-update-banner');
      }
    },
    beforeUpdate: () => {
      if (store.getState().aiPipelineRunning) return false;
      const activeLaserPhase = laser?.getDeviceState?.()?.acquisitionPhase || 'idle';
      if (activeLaserPhase !== 'idle') return false;
      const hasPendingPhotoJob = Object.values(getSession()?.measurementPhotos || {}).some((p) =>
        Boolean(p?.pendingImagineRequestId)
      );
      if (hasPendingPhotoJob) return false;
      const visibleModal = Array.from(
        document.querySelectorAll('dialog[open], [role="dialog"][aria-modal="true"]')
      ).some((modal) => {
        const style = window.getComputedStyle(modal);
        return (
          modal.getClientRects().length > 0 &&
          style.visibility !== 'hidden' &&
          style.visibility !== 'collapse'
        );
      });
      if (
        visibleModal ||
        document.querySelector(
          '[data-ui-pending="true"], button[aria-busy="true"], #btn-voice-reading[aria-pressed="true"], #btn-laser-reading[aria-pressed="true"], .laser-remote-capabilities[data-busy="true"]'
        )
      )
        return false;
      if (intakeDraft.persistIntakeDraftNow()?.ok === false) return false;
      if (api.prepareLeaveMeasure?.().blocked) return false;
      return api.persist()?.ok === true;
    },
  });
  const toast = createToastHost($);
  /** @type {() => void} */
  let syncNativeOtaLabels = () => {};

  // Cast (não checagem estrutural): as chaves restantes de ShellApi só
  // existem depois dos Object.assign abaixo — a garantia é temporal, não
  // do literal em si (ver comentário no typedef).
  const api = /** @type {ShellApi} */ ({
    ctx,
    store,
    library,
    guide,
    proSequence,
    intakeDraft,
    privacyAi,
    laser,
    $,
    getSession,
    banners,
    pwa,
    toast,
    escapeHtml,
  });

  store.subscribe((state, previous) => {
    if (state.session?.settings?.locale !== previous.session?.settings?.locale)
      syncNativeOtaLabels();
    if (
      state.wipeInProgress ||
      (state.wipeEpoch || 0) !== (previous.wipeEpoch || 0) ||
      state.session?.id !== previous.session?.id ||
      state.sessionEpoch !== previous.sessionEpoch
    ) {
      toast.clear?.();
    }
  });

  api.fmt = (mm) => fmtSession(getSession(), mm);
  api.allowSurveyEdit = () => {
    const session = getSession();
    if (session.documentStatus !== 'frozen') return true;
    void alertDialog(
      uiText(
        'Este levantamento está congelado. Abra uma nova revisão para editar.',
        'This survey is frozen. Open a new revision to edit it.',
        session.settings?.locale
      )
    );
    return false;
  };
  api.fmtArea = (m2) => fmtAreaSession(getSession(), m2);
  api.syncEnsure = () => {
    const session = ensureScope(ensureSettings(getSession()));
    store.setState({ session });
    return session;
  };
  function renderStorageMeter() {
    const text = $('storage-meter-text');
    const fill = $('storage-meter-fill');
    const warn = $('storage-meter-warn');
    try {
      const est = estimateAsbuildoStorage();
      const pressure = evaluateStoragePressure(est.bytes);
      const hard = pressure.hard || Math.floor(5 * 1024 * 1024 * 0.9);
      const pct = hard ? Math.min(100, Math.round((est.bytes / hard) * 100)) : 0;
      if (text) {
        text.textContent = `Uso de armazenamento: ${formatStorageBytes(est.bytes)} (~${pct}% do limite típico)`;
      }
      if (fill) {
        fill.style.width = `${pct}%`;
        fill.classList.toggle('warn', pressure.level === 'soft' || pct >= 80);
        fill.classList.toggle('hard', pressure.level === 'hard');
      }
      if (warn) {
        const show = pct >= 80 || pressure.level !== 'ok';
        warn.classList.toggle('hidden', !show);
        if (show) {
          warn.removeAttribute('hidden');
          warn.textContent =
            pressure.message ||
            'Armazenamento acima de 80% — exporte sessões com mídia e limpe fotos antigas.';
        } else {
          warn.setAttribute('hidden', '');
        }
      }
    } catch {
      if (text) text.textContent = 'Uso de armazenamento: indisponível';
    }
  }
  api.renderStorageMeter = renderStorageMeter;

  api.refreshStorageQuotaBanners = () => {
    renderStorageQuotaBanner($('storage-quota-banner'));
    renderStorageQuotaBanner($('storage-quota-banner-review'));
    renderStorageMeter();
  };

  function syncOfflineBanner() {
    const banner = $('offline-banner');
    if (!banner) return;
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    banner.classList.toggle('hidden', !offline);
    if (offline) banner.removeAttribute('hidden');
    else banner.setAttribute('hidden', '');
  }
  api.syncOfflineBanner = syncOfflineBanner;
  /** @type {'saved'|'saving'|'error'} */
  let saveStatus = 'saved';
  /** @type {boolean} */
  let settingsPanelOpen = false;
  /** @type {string|null} */
  let settingsSessionId = null;
  /** @type {boolean} */
  let homeOpen = false;

  api.setSaveStatus = (status) => {
    saveStatus = status === 'saving' || status === 'error' ? status : 'saved';
    const el = $('topbar-save-status');
    if (!el) return;
    const loc = getSession()?.settings?.locale;
    el.dataset.status = saveStatus;
    if (saveStatus === 'saving') el.textContent = t('chrome.saveStatus.saving', loc);
    else if (saveStatus === 'error') el.textContent = t('chrome.saveStatus.error', loc);
    else el.textContent = t('chrome.saveStatus.saved', loc);
  };

  let detectedBuildId = '';
  if (typeof caches !== 'undefined' && typeof caches.keys === 'function') {
    caches
      .keys()
      .then((keys) => {
        const match = keys.find((k) => k.startsWith('asbuildo-shell-'));
        if (match) {
          detectedBuildId = match.slice('asbuildo-shell-'.length, 'asbuildo-shell-'.length + 8);
          renderAppVersionMeta();
        }
      })
      .catch(() => {});
  }

  function renderAppVersionMeta() {
    const loc = getSession()?.settings?.locale;
    const badge = $('topbar-app-version');
    if (badge) {
      badge.textContent = formatAppVersionBadge(APP_VERSION);
      badge.removeAttribute('title');
    }
    const label = detectedBuildId
      ? t('chrome.appVersionBuild', loc, { version: APP_VERSION, build: detectedBuildId })
      : t('chrome.appVersion', loc, { version: APP_VERSION });
    for (const id of ['sync-app-version', 'settings-app-version']) {
      const el = $(id);
      if (el) el.textContent = label;
    }
  }

  api.updateAppChrome = () => {
    renderAppVersionMeta();
    syncThemeUi();
    const session = getSession();
    const loc = session?.settings?.locale;
    document.body.classList.toggle(
      'focused-survey-project',
      activeSurveyProject(session).kind !== 'room'
    );
    document.body.classList.toggle('professional-capable', canUseProfessionalProject(session));
    const title = deriveSessionTitle(session, { locale: loc });
    const envEl = $('topbar-env-name');
    if (envEl) {
      envEl.textContent = title || t('chrome.noActiveEnv', loc);
    }
    const targetEl = $('topbar-survey-project-name');
    if (targetEl) {
      const project = activeSurveyProject(session);
      targetEl.textContent = project.name;
      targetEl.hidden = !isRealSurveyProject(session, project);
    }
    const projEl = $('topbar-project-name');
    if (projEl) {
      const meta =
        typeof api.activeProjectMeta === 'function'
          ? api.activeProjectMeta()
          : { id: null, name: 'Avulso' };
      projEl.textContent = meta?.name || 'Avulso';
    }
    const ctxBtn = $('btn-open-home-context');
    if (ctxBtn) {
      const work = (projEl?.textContent || '').trim() || 'Avulso';
      const room = (envEl?.textContent || '').trim() || '—';
      const project = (targetEl?.textContent || '').trim();
      const trail = [work, room, !targetEl?.hidden && project ? project : '']
        .filter(Boolean)
        .join(' › ');
      ctxBtn.setAttribute('aria-label', `${trail} — abrir lista`);
      ctxBtn.classList.toggle('is-active', Boolean(homeOpen && !settingsPanelOpen));
    }
    const settingsBtn = $('btn-open-settings');
    if (settingsBtn) {
      settingsBtn.classList.toggle('is-active', Boolean(settingsPanelOpen));
    }
    const progressWrap = $('topbar-progress-wrap');
    const progressBar = $('topbar-progress-bar');
    const progressText = $('topbar-progress-text');
    const { done, total } = measureProgressForSession(session);
    if (progressWrap) {
      const show =
        !homeOpen &&
        !settingsPanelOpen &&
        (total > 0 || session?.stage === 'guided_measure' || session?.stage === 'review');
      progressWrap.hidden = !show;
      if (show) {
        const pct = total ? Math.round((done / total) * 100) : 0;
        if (progressBar) progressBar.style.width = `${pct}%`;
        if (progressText) {
          progressText.textContent = total
            ? t('chrome.progressShort', loc, { done: String(done), total: String(total) })
            : '—';
          progressText.removeAttribute('title');
        }
      }
    }
    api.setSaveStatus?.(saveStatus);
  };

  api.persist = (opts) => {
    api.setSaveStatus?.('saving');
    const r = library.persist(opts);
    if (!r.ok) {
      banners.showStorageError(r.error, 'error');
      api.refreshStorageQuotaBanners();
      api.setSaveStatus?.('error');
      api.updateAppChrome?.();
      return r;
    }
    if (r.warning) {
      banners.showStorageError(r.warning, 'warn');
    } else if (!opts?.lightweight) {
      try {
        const est = ctx.storage.estimateAsbuildoStorage();
        const pressure = ctx.storage.evaluateStoragePressure(est.bytes);
        if (pressure.level === 'hard') banners.showStorageError(pressure.message, 'error');
        else if (pressure.level === 'soft') banners.showStorageError(pressure.message, 'warn');
      } catch {
        /* private mode */
      }
    }
    if (!opts?.lightweight) {
      api.refreshStorageQuotaBanners();
      api.renderLibraryPanel();
    }
    api.setSaveStatus?.('saved');
    api.updateAppChrome?.();
    return r;
  };

  Object.assign(api, createPhotoGalleries(api, { deferInitialResume: true }));
  Object.assign(api, createScopeControls(api));
  Object.assign(api, createSurveyProjectUi(api));
  Object.assign(api, createLibraryUi(api, { deferInitialSync: true }));
  Object.assign(api, createReviewUi(api));
  Object.assign(api, createGuideHandlers(api));
  Object.assign(api, createScopeFunnelUi(api));
  Object.assign(api, createAiHandlers(api));

  function restoreStepIndexFromSession() {
    guide.restoreStepIndex();
  }

  // Achado #1 da auditoria de fluidez: nenhuma transição de estágio/etapa/
  // modo rolava a página — como o app inteiro é um único documento rolável
  // (sem scroll interno por painel), trocar de tela deixava o usuário
  // olhando pro meio da tela anterior (confirmado ao vivo: título ~800px
  // acima da área visível após "Próxima etapa"). Um helper único, chamado
  // em toda troca de tela/etapa/modo.
  let lastPageKey = '';
  if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';

  function scrollToTop() {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }
  api.scrollToTop = scrollToTop;

  function setStageVisibility() {
    const frozenNotice = $('guide-frozen-notice');
    const frozen = getSession().documentStatus === 'frozen';
    frozenNotice?.classList.toggle('hidden', !frozen);
    if (frozenNotice) frozenNotice.hidden = !frozen;
    const stage = getSession().stage;
    const showSettings = settingsPanelOpen;
    // Home (Ambientes) e o levantamento (Escopo/Medir/Revisar) são
    // mutuamente exclusivos — Ajustes some tudo, igual antes.
    const showHome = !showSettings && homeOpen;
    const showSurvey = !showSettings && !homeOpen;
    document.body.dataset.view = showSettings ? 'settings' : showHome ? 'home' : stage;
    $('panel-settings')?.classList.toggle('hidden', !showSettings);
    if ($('panel-settings')) {
      if (showSettings) $('panel-settings')?.removeAttribute('hidden');
      else $('panel-settings')?.setAttribute('hidden', '');
    }
    $('panel-home')?.classList.toggle('hidden', !showHome);
    if ($('panel-home')) {
      if (showHome) $('panel-home')?.removeAttribute('hidden');
      else $('panel-home')?.setAttribute('hidden', '');
    }
    $('panel-intake')?.classList.toggle('hidden', !showSurvey || stage !== 'intake');
    $('panel-guide')?.classList.toggle('hidden', !showSurvey || stage !== 'guided_measure');
    $('panel-review')?.classList.toggle('hidden', !showSurvey || stage !== 'review');
    for (const [id, on] of /** @type {Array<[string, boolean]>} */ ([
      ['panel-intake', showSurvey && stage === 'intake'],
      ['panel-guide', showSurvey && stage === 'guided_measure'],
      ['panel-review', showSurvey && stage === 'review'],
    ])) {
      if (on) $(id)?.removeAttribute('hidden');
      else $(id)?.setAttribute('hidden', '');
    }
    $('app-stage-tabs')?.classList.toggle('hidden', !showSurvey);
    const intakeOn = showSurvey && stage === 'intake';
    const guideOn = showSurvey && stage === 'guided_measure';
    const reviewOn = showSurvey && stage === 'review';
    $('badge-intake')?.classList.toggle('active', intakeOn);
    $('badge-guide')?.classList.toggle('active', guideOn);
    $('badge-review')?.classList.toggle('active', reviewOn);
    $('badge-intake')?.setAttribute('aria-selected', intakeOn ? 'true' : 'false');
    $('badge-guide')?.setAttribute('aria-selected', guideOn ? 'true' : 'false');
    $('badge-review')?.setAttribute('aria-selected', reviewOn ? 'true' : 'false');
    $('badge-intake')?.setAttribute('tabindex', intakeOn ? '0' : '-1');
    $('badge-guide')?.setAttribute('tabindex', guideOn ? '0' : '-1');
    $('badge-review')?.setAttribute('tabindex', reviewOn ? '0' : '-1');
    if (showSurvey && stage === 'guided_measure') {
      // renderGuidePanel decide barra de polegar (oculta no menu Lista livre)
      api.renderGuidePanel();
    } else {
      // Fora do guia: barra de polegar sempre oculta
      const fieldBar = $('field-action-bar');
      if (fieldBar) {
        fieldBar.classList.add('hidden');
        fieldBar.setAttribute('hidden', '');
      }
    }
    const nextPageKey = getSession().id + '|' + document.body.dataset.view;
    const enteringPage = nextPageKey !== lastPageKey;
    if (showSurvey && stage === 'review') {
      if (enteringPage) collapseAllReviewSections($('panel-review'));
      api.renderReview();
    }
    api.syncWakeLockForStage?.();
    api.updateAppChrome?.();
    hashRouter.syncHashFromState();
    const pageKey = getSession().id + '|' + document.body.dataset.view;
    if (pageKey !== lastPageKey) {
      lastPageKey = pageKey;
      const panel = $(
        showSettings
          ? 'panel-settings'
          : showHome
            ? 'panel-home'
            : guideOn
              ? 'panel-guide'
              : reviewOn
                ? 'panel-review'
                : 'panel-intake'
      );
      panel?.setAttribute('tabindex', '-1');
      panel?.focus({ preventScroll: true });
      scrollToTop();
    }
  }
  api.setStageVisibility = setStageVisibility;

  /**
   * Abre a Home (Obras › Cômodos › Projetos) — fora do fluxo de Levantamento.
   * @param {{ level?: 'works'|'rooms'|'projects', workId?: string|null, roomId?: string|null }} [nav]
   */
  function openHomeView(nav) {
    if (api.prepareLeaveMeasure?.().blocked) return;
    if (settingsPanelOpen) closeSettingsPanel();
    intakeDraft.persistIntakeDraftNow();
    if (nav) api.setHomeRoute?.(nav, { render: false });
    homeOpen = true;
    api.renderLibraryPanel();
    setStageVisibility();
    void api.onSyncStatus?.({ quiet: true });
  }
  api.openHomeView = openHomeView;

  /**
   * Abre diretamente a lista de projetos de coleta do cômodo atualmente aberto
   * (mantendo breadcrumb completo Obras › Obra › Cômodo).
   */
  function openHomeAtCurrentRoom() {
    const sess = getSession();
    const lib = store.getState().library || ctx.storage.loadLibrary();
    const existsInLib = Boolean(sess?.id && (lib.entries || []).some((e) => e.id === sess.id));
    if (!existsInLib) {
      openHomeView({ level: 'works', workId: null, roomId: null });
      return;
    }
    const meta = api.activeProjectMeta?.() || { id: null, name: '' };
    openHomeView({
      level: 'projects',
      workId: meta.id || '',
      roomId: sess.id,
    });
  }
  api.openHomeAtCurrentRoom = openHomeAtCurrentRoom;

  /**
   * Fecha a Home e volta para o levantamento (Escopo/Medir/Revisar) do
   * ambiente ativo — chamada ao abrir/criar um ambiente a partir da Home.
   */
  function closeHomeView() {
    homeOpen = false;
    setStageVisibility();
  }
  api.closeHomeView = closeHomeView;

  /**
   * Dispatcher das abas do topo (Escopo/Medir/Revisar): reusa exatamente a
   * navegação já validada (gate de foto+descrição, autosave da leitura
   * pendente) — as abas são só uma forma nova de disparar o que "Continuar",
   * "Ir à revisão" e "Anterior" já faziam.
   * @param {'intake'|'guided_measure'|'review'} target
   */
  function onStageTabDom(target) {
    if (homeOpen || settingsPanelOpen) return;
    const stage = getSession().stage;
    if (target === stage) return;
    if (target === 'intake') {
      api.backToIntakeDom?.();
      return;
    }
    if (target === 'guided_measure') {
      if (stage === 'review') api.backToGuideDom?.();
      else api.onStartGuide?.();
      return;
    }
    if (target === 'review') {
      if (stage === 'intake') intakeDraft.persistIntakeDraftNow();
      if (reviewTabTargetFromStage(stage, getSession()) === 'guided_measure') {
        api.onStartGuide?.();
        return;
      }
      api.goToReviewDom?.();
    }
  }
  api.onStageTabDom = onStageTabDom;

  function closeOpenShellOverlays() {
    const openDialogs = document.querySelectorAll('dialog[open]');
    const dialog = openDialogs[openDialogs.length - 1];
    if (dialog) {
      // Os editores usam cancel para limpar gestos e impedir o fechamento durante gravação.
      if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) {
        /** @type {HTMLDialogElement} */ (dialog).close();
      }
      return true;
    }
    const lightbox = $('photo-lightbox');
    if (lightbox && !lightbox.hidden && !lightbox.classList.contains('hidden')) {
      closePhotoLightbox();
      return true;
    }
    const help = $('help-drawer');
    if (help && !help.hidden) {
      closeHelpDrawer();
      return true;
    }
    const newEnv = $('new-env-dialog');
    if (newEnv && !newEnv.hidden && !newEnv.classList.contains('hidden')) {
      closeNewEnvironmentDialog();
      return true;
    }
    const newProj = $('new-project-dialog');
    if (newProj && !newProj.hidden && !newProj.classList.contains('hidden')) {
      closeNewProjectDialog();
      return true;
    }
    const onboard = $('onboarding-dialog');
    if (onboard && !onboard.hidden && !onboard.classList.contains('hidden')) {
      onOnboardingCancel();
      return true;
    }
    const exportMenu = $('export-session-menu');
    if (exportMenu && !exportMenu.hidden && !exportMenu.classList.contains('hidden')) {
      exportMenu.classList.add('hidden');
      exportMenu.setAttribute('hidden', '');
      $('btn-export-session-toggle')?.setAttribute('aria-expanded', 'false');
      return true;
    }
    const openCardMenu = document.querySelector(
      'details.library-card-menu[open], .library-card-menu-list:not(.hidden)'
    );
    if (openCardMenu) {
      if (openCardMenu.tagName === 'DETAILS') {
        /** @type {HTMLDetailsElement} */ (openCardMenu).open = false;
      } else {
        openCardMenu.classList.add('hidden');
        openCardMenu.setAttribute('hidden', '');
      }
      return true;
    }
    const openTips = document.querySelectorAll('.info-tip-panel:not(.hidden)');
    const lastTip = openTips[openTips.length - 1];
    if (lastTip) {
      lastTip.classList.add('hidden');
      lastTip.setAttribute('hidden', '');
      if (lastTip.id) {
        document
          .querySelectorAll(`[aria-controls="${lastTip.id}"][aria-expanded="true"]`)
          .forEach((btn) => btn.setAttribute('aria-expanded', 'false'));
      }
      return true;
    }
    const proCancel = /** @type {HTMLElement|null} */ (
      document.querySelector(
        '#pro-guide-view:not(.hidden) .pro-picker-cancel, #pro-guide-view:not(.hidden) .pro-turn-continue'
      )
    );
    if (proCancel) {
      proCancel.click();
      return true;
    }
    return false;
  }

  function stepBackColdStartStage() {
    if (homeOpen || settingsPanelOpen) return false;
    const sess = getSession();
    const stage = sess?.stage || 'intake';
    if (stage === 'guided_measure') {
      if (
        store.getState().guideListSubview === 'form' &&
        (sess?.guideViewMode === 'list' || sess?.guideViewMode === 'pro')
      ) {
        api.onBackToListDom?.();
        return true;
      }
      onStageTabDom('intake');
      return true;
    }
    if (stage === 'review') {
      onStageTabDom('guided_measure');
      return true;
    }
    return false;
  }

  const hashRouter = createHashRouter({
    $,
    getSession,
    store,
    isHomeOpen: () => homeOpen,
    isSettingsOpen: () => settingsPanelOpen,
    getHomeRoute: () => api.getHomeRoute?.(),
    stepUpHomeHierarchy: () => Boolean(api.stepUpHomeHierarchy?.()),
    stepBackColdStartStage,
    openHomeView,
    closeHomeView,
    openSettingsPanel,
    closeSettingsPanel,
    onStageTabDom,
    openRoomById: (id) => {
      if (!id || id === getSession()?.id) return true;
      if (api.prepareLeaveMeasure?.().blocked) return false;
      const entries = store.getState().library?.entries || [];
      if (entries.some((e) => e.id === id)) {
        api.openLibrarySession?.(id);
        return getSession()?.id === id;
      }
      return false;
    },
    openGuideAtStepId: (stepId) => api.openGuideAtStepId?.(stepId),
    backToGuideMenu: () => api.onBackToListDom?.(),
    setReviewTab: (tab) => {
      setActiveReviewGroup($('panel-review'), tab);
    },
    closeOpenShellOverlays,
  });
  api.syncHashFromState = () => hashRouter.syncHashFromState();

  function syncThemeUi() {
    const mode = getThemeMode();
    const sunOn = isSunModeEnabled();
    const loc = getSession()?.settings?.locale;
    const isEn = loc === 'en-US';
    const modeLabel =
      mode === 'system'
        ? isEn
          ? 'System'
          : 'Sistema'
        : mode === 'light'
          ? isEn
            ? 'Light'
            : 'Claro'
          : isEn
            ? 'Dark'
            : 'Escuro';
    const glyph = sunOn ? '☀' : mode === 'system' ? '◐' : mode === 'light' ? '☀' : '☾';
    const iconSvg = sunOn
      ? BREEZE_ICONS.themeSun
      : mode === 'system'
        ? BREEZE_ICONS.themeSystem
        : mode === 'light'
          ? BREEZE_ICONS.themeLight
          : BREEZE_ICONS.themeDark;
    const toggleBtn = $('btn-theme-toggle');
    if (toggleBtn) {
      if (typeof toggleBtn.innerHTML === 'string') toggleBtn.innerHTML = iconSvg;
      else toggleBtn.textContent = glyph;
      toggleBtn.dataset.themeMode = mode;
      toggleBtn.dataset.sunMode = sunOn ? '1' : '0';
      const tip = isEn
        ? `Theme: ${modeLabel}${sunOn ? ' (Sun mode)' : ''} — tap to switch, hold/Shift-click for Sun mode`
        : `Tema: ${modeLabel}${sunOn ? ' (Modo sol)' : ''} — toque para alternar, segure/Shift-clique para Modo sol`;
      toggleBtn.setAttribute('aria-label', tip);
    }
    const activeRadio = sunOn ? 'light' : mode;
    const themeOptionsHost = $('cfg-theme-mode');
    if (themeOptionsHost && typeof themeOptionsHost.querySelectorAll === 'function') {
      themeOptionsHost.querySelectorAll('[data-theme-option]').forEach((btn) => {
        const opt = /** @type {HTMLElement} */ (btn).dataset?.themeOption;
        const checked = opt === activeRadio;
        btn.setAttribute('aria-checked', checked ? 'true' : 'false');
        btn.setAttribute('tabindex', checked ? '0' : '-1');
      });
    }
    const sun = /** @type {HTMLInputElement|null} */ ($('cfg-sun-mode'));
    if (sun) sun.checked = sunOn;
  }

  function captureUnsavedDomDrafts() {
    /** @type {Array<{ id: string, value: string, checked: boolean, isCheckbox: boolean }>} */
    const fields = [];
    const draftIds = [
      'r1',
      'r2',
      'r3',
      'design-mm',
      'measure-notes',
      'custom-label',
      'station-mm',
      'unmeasured-reason',
      'unmeasured-evidence',
      'face-int',
      'face-ext',
      'point-function',
      'point-function-label',
      'free-notes',
      'datum-origin-note',
      'datum-level-label',
      'datum-level-mm',
      'sink-note-evidence',
      'plumb-base-height',
      'plumb-position-x',
      'plumb-start-height',
      'plumb-end-height',
      'plumb-direction',
      'plumb-min-position',
      'host-wall-id',
      'door-swing',
      'plane-kind',
      'laser-reference',
      'survey-project-kind',
      'survey-project-new-name',
      'zone-label',
      'zone-notes',
      'slope-L',
      'slope-dir',
      'review-table-search',
      'signature-signer-name',
    ];
    for (const id of draftIds) {
      const el = /** @type {HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement|null} */ ($(id));
      if (!el) continue;
      const isCheckbox = 'type' in el && (el.type === 'checkbox' || el.type === 'radio');
      if (!isCheckbox && typeof el.value !== 'string') continue;
      fields.push({
        id,
        value: typeof el.value === 'string' ? el.value : '',
        checked: isCheckbox ? Boolean(/** @type {HTMLInputElement} */ (el).checked) : false,
        isCheckbox,
      });
    }
    const createDetails = /** @type {HTMLDetailsElement|null} */ ($('survey-project-create'));
    const createOpen = createDetails ? Boolean(createDetails.open) : null;
    const activeId = typeof document !== 'undefined' ? document.activeElement?.id || '' : '';
    return { fields, createOpen, activeId };
  }
  api.captureUnsavedDomDrafts = captureUnsavedDomDrafts;

  function restoreUnsavedDomDrafts(snapshot) {
    if (!snapshot) return;
    let readingsTouched = false;
    for (const item of snapshot.fields) {
      const el = /** @type {HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement|null} */ (
        $(item.id)
      );
      if (!el) continue;
      if (item.isCheckbox && 'checked' in el) {
        /** @type {HTMLInputElement} */ (el).checked = item.checked;
      } else if (typeof el.value === 'string' && el.value !== item.value) {
        el.value = item.value;
        if (item.id === 'r1' || item.id === 'r2' || item.id === 'r3' || item.id === 'design-mm') {
          readingsTouched = true;
        } else if (item.id === 'survey-project-kind') {
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }
    }
    if (snapshot.createOpen !== null) {
      const createDetails = /** @type {HTMLDetailsElement|null} */ ($('survey-project-create'));
      if (createDetails) createDetails.open = snapshot.createOpen;
    }
    if (readingsTouched) {
      api.updateLivePreviewFromForm?.();
    }
    if (
      snapshot.activeId &&
      snapshot.activeId !== 'btn-theme-toggle' &&
      !snapshot.activeId.startsWith('cfg-')
    ) {
      $(snapshot.activeId)?.focus?.();
    }
  }
  api.restoreUnsavedDomDrafts = restoreUnsavedDomDrafts;

  /**
   * Aplica tema no DOM, atualiza controles visuais, sincroniza Android/Windows nativo e redesenha SVGs.
   * @param {{ redraw?: boolean }} [opts]
   */
  function applyThemeAndSync(opts = {}) {
    const draftSnapshot = opts.redraw ? captureUnsavedDomDrafts() : null;
    const resolved = applyDocumentTheme();
    syncThemeUi();
    syncNativeThemePreference(resolved.themeMode, resolved.sunMode);
    if (opts.redraw) {
      if (getSession().stage === 'intake') renderIntake();
      else if (getSession().stage === 'guided_measure') api.renderGuidePanel();
      else if (getSession().stage === 'review') api.renderReview();
      restoreUnsavedDomDrafts(draftSnapshot);
    }
    return resolved;
  }
  api.applyThemeAndSync = applyThemeAndSync;

  function openSettingsPanel() {
    if (api.prepareLeaveMeasure?.().blocked) return;
    intakeDraft.persistIntakeDraftNow();
    settingsPanelOpen = true;
    settingsSessionId = getSession().id;
    const session = ensureSettings(getSession());
    fillSettingsFormFromSession($, session);
    renderStandardsChip($, session);
    const expert = /** @type {HTMLInputElement|null} */ ($('cfg-expert-mode'));
    if (expert) expert.checked = isExpertModeEnabled();
    const wake = /** @type {HTMLInputElement|null} */ ($('cfg-wake-lock'));
    if (wake) wake.checked = isWakeLockPreferred();
    const sun = /** @type {HTMLInputElement|null} */ ($('cfg-sun-mode'));
    if (sun) sun.checked = isSunModeEnabled();
    syncThemeUi();
    renderStorageMeter();
    const gloss = $('glossary-settings');
    if (gloss) renderGlossary(gloss, { compact: false, locale: session.settings?.locale });
    api.renderPrivacyCenter?.();
    api.renderRecoveryCenter?.();
    setStageVisibility();
  }
  api.openSettingsPanel = openSettingsPanel;

  function openSettingsToSync() {
    openSettingsPanel();
    const syncPanel = $('sync-lan-panel');
    if (syncPanel) {
      syncPanel.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      const focusTarget = $('btn-sync-status') || $('sync-token');
      focusTarget?.focus?.({ preventScroll: true });
    }
  }
  api.openSettingsToSync = openSettingsToSync;

  function closeSettingsPanel() {
    // Aplicar settings do form ao fechar Ajustes
    const session =
      settingsSessionId === getSession().id
        ? setSessionSettings(getSession(), readSettingsFromForm($))
        : getSession();
    store.setState({ session });
    api.persist();
    settingsPanelOpen = false;
    settingsSessionId = null;
    renderStandardsChip($, session);
    setStageVisibility();
    if (getSession().stage === 'intake') api.renderIntake();
  }
  api.closeSettingsPanel = closeSettingsPanel;

  store.subscribe((state, previous) => {
    if (!settingsPanelOpen || state.session === previous.session) return;
    settingsSessionId = state.session.id;
    const syncedSession = ensureSettings(state.session);
    fillSettingsFormFromSession($, syncedSession);
    renderStandardsChip($, syncedSession);
    syncThemeUi();
  });

  /**
   * @param {{ projectId?: string, projectName?: string }|null} [opts]
   */
  function openNewEnvironmentDialog(opts = null) {
    const dlg = $('new-env-dialog');
    if (!dlg) return;
    const loc = getSession()?.settings?.locale;
    const input = /** @type {HTMLInputElement|null} */ ($('new-env-name'));
    if (input) input.value = '';
    const err = $('new-env-error');
    if (err) {
      err.classList.add('hidden');
      err.textContent = '';
    }
    api.fillProjectSelects?.(opts?.projectId || api.getPendingNewProject?.()?.id || '');
    if (opts?.projectId != null) {
      const sel = /** @type {HTMLSelectElement|null} */ ($('new-env-project'));
      if (sel) sel.value = opts.projectId || '';
    }
    const kindSel = /** @type {HTMLSelectElement|null} */ ($('new-env-kind'));
    if (kindSel) kindSel.value = '';
    const projectName = /** @type {HTMLInputElement|null} */ ($('new-env-project-name'));
    if (projectName) projectName.value = '';
    syncNewEnvKindWithMode();
    applyChromeI18n(dlg, loc);
    dialogs.show(dlg, {
      initialFocus: input,
      onCancel: () => {
        api.setPendingNewProject?.(null);
        closeNewEnvironmentDialog();
      },
    });
  }
  function syncNewEnvKindWithMode() {
    const kind = /** @type {HTMLSelectElement|null} */ ($('new-env-kind'))?.value;
    const nameField = $('new-env-project-name-field');
    if (nameField) nameField.hidden = !kind;
  }
  api.openNewEnvironmentDialog = openNewEnvironmentDialog;

  function closeNewEnvironmentDialog() {
    dialogs.close($('new-env-dialog'));
  }

  function openNewProjectDialog() {
    const dlg = $('new-project-dialog');
    if (!dlg) return;
    const input = /** @type {HTMLInputElement|null} */ ($('new-project-name'));
    if (input) input.value = '';
    const err = $('new-project-error');
    if (err) {
      err.classList.add('hidden');
      err.textContent = '';
    }
    dialogs.show(dlg, { initialFocus: input, onCancel: closeNewProjectDialog });
  }
  api.openNewProjectDialog = openNewProjectDialog;

  function closeNewProjectDialog() {
    dialogs.close($('new-project-dialog'));
  }

  function openOnboardingBanner() {
    banners.requestTopBanner('onboarding-banner');
  }

  function closeOnboardingBanner() {
    banners.releaseTopBanner('onboarding-banner');
  }

  function openOnboardingDialog() {
    closeOnboardingBanner();
    const dlg = $('onboarding-dialog');
    if (!dlg) return;
    // Semeia com os padrões ATUAIS da sessão: os campos nasciam nos valores
    // fixos do HTML (mm/5/18/0,4) e "Começar" os aplicava por cima, apagando
    // em silêncio o que o usuário já tivesse ajustado em ⚙ Ajustes (achado da
    // revisão adversarial 2026-08-05).
    const s = ensureSettings(getSession()).settings;
    const unitEl = /** @type {HTMLSelectElement|null} */ ($('onboarding-unit'));
    if (unitEl && s.unit) unitEl.value = s.unit;
    const set = (id, value) => {
      const el = /** @type {HTMLInputElement|null} */ ($(id));
      if (el && typeof value === 'number' && Number.isFinite(value)) el.value = String(value);
    };
    set('onboarding-tolerance', s.toleranceMm);
    set('onboarding-material-thickness', s.materialThicknessMm);
    set('onboarding-edge-band', s.edgeBandMm);
    dialogs.show(dlg, { initialFocus: unitEl, onCancel: onOnboardingCancel });
  }

  /** Fecha o onboarding sem aplicar nada e sem reabrir o banner na sessão. */
  function onOnboardingCancel() {
    closeOnboardingDialog();
    markOnboardingCompleted();
  }

  function closeOnboardingDialog() {
    dialogs.close($('onboarding-dialog'));
  }

  // Banner não bloqueante (mesmo padrão do aviso de Modo experiente) — uma
  // modal em tela cheia no boot travaria os testes E2E que interagem com o
  // intake logo após page.goto() (achado ao medir: 21 specs quebrados).
  function openOnboardingIfNeeded() {
    if (hasOnboardingCompleted()) return;
    openOnboardingBanner();
  }

  function onOnboardingSkip() {
    markOnboardingCompleted();
    closeOnboardingBanner();
  }

  function onOnboardingStart() {
    const unit = /** @type {HTMLSelectElement|null} */ ($('onboarding-unit'))?.value;
    const toleranceMm = Number(
      /** @type {HTMLInputElement|null} */ ($('onboarding-tolerance'))?.value
    );
    const materialThicknessMm = Number(
      /** @type {HTMLInputElement|null} */ ($('onboarding-material-thickness'))?.value
    );
    const edgeBandMm = Number(
      /** @type {HTMLInputElement|null} */ ($('onboarding-edge-band'))?.value
    );
    /** @type {Record<string, unknown>} */
    const patch = {};
    if (unit === 'mm' || unit === 'cm' || unit === 'm') patch.unit = unit;
    if (Number.isFinite(toleranceMm) && toleranceMm >= 0) patch.toleranceMm = toleranceMm;
    if (Number.isFinite(materialThicknessMm) && materialThicknessMm >= 0)
      patch.materialThicknessMm = materialThicknessMm;
    if (Number.isFinite(edgeBandMm) && edgeBandMm >= 0) patch.edgeBandMm = edgeBandMm;
    const session = setSessionSettings(getSession(), patch);
    store.setState({ session });
    api.persist();
    markOnboardingCompleted();
    closeOnboardingDialog();
    if (getSession().stage === 'intake') api.renderIntake();
  }

  function wireExportMenu(toggleId, menuId) {
    const toggle = $(toggleId);
    const menu = $(menuId);
    if (!toggle || !menu) return;
    const close = () => {
      menu.classList.add('hidden');
      menu.setAttribute('hidden', '');
      toggle.setAttribute('aria-expanded', 'false');
    };
    toggle.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const willOpen = menu.classList.contains('hidden') || menu.hasAttribute('hidden');
      if (willOpen) {
        menu.classList.remove('hidden');
        menu.removeAttribute('hidden');
        toggle.setAttribute('aria-expanded', 'true');
      } else {
        close();
      }
    });
    menu.addEventListener('click', (ev) => {
      if (/** @type {HTMLElement} */ (ev.target)?.closest?.('button')) close();
    });
    document.addEventListener('click', (ev) => {
      if (menu.classList.contains('hidden')) return;
      const t = /** @type {HTMLElement} */ (ev.target);
      if (t === toggle || toggle.contains(t) || menu.contains(t)) return;
      close();
    });
    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && !menu.classList.contains('hidden')) close();
    });
  }

  function openHelpDrawer() {
    const drawer = $('help-drawer');
    if (!drawer || !drawer.hidden) return;
    renderHelpContent($('help-content'), getSession()?.settings?.locale);
    dialogs.show(drawer, {
      initialFocus: $('help-drawer-heading'),
      onCancel: () => closeHelpDrawer(),
    });
    drawer.querySelector('.help-drawer-panel')?.scrollTo(0, 0);
  }
  api.openHelpDrawer = openHelpDrawer;

  function closeHelpDrawer() {
    const drawer = $('help-drawer');
    if (!drawer || drawer.hidden) return;
    dialogs.close(drawer);
  }
  api.closeHelpDrawer = closeHelpDrawer;

  function renderIntake() {
    // guideListSubview é efêmero (não vive em session, ver comentário em
    // store.js) — sem resetar aqui, trocar de ambiente (abrir outro da
    // biblioteca, restaurar snapshot, importar arquivo, "+ Novo ambiente",
    // "← Voltar ao início") enquanto estava em 'form' (um passo aberto pela
    // Lista livre) deixava o AMBIENTE SEGUINTE pousar direto no formulário
    // do primeiro passo do catálogo em vez da lista — mesmo sendo um
    // ambiente novo/diferente sem nenhuma etapa escolhida de propósito
    // (achado ao revisar a troca de sessão depois dos fixes do guia). Todo
    // "pular pra uma etapa específica" (openGuideAtStepId) passa por
    // setStageVisibility(), não por renderIntake(), então não conflita.
    // Modo Profissional: proPendingAction (escolha de tipo/parede-anfitriã/
    // ângulo em andamento) e proActiveCreationQueue (campos ainda faltando
    // no item recém-criado) são igualmente efêmeros — mesmo risco de
    // vazamento entre ambientes que guideListSubview já documentava aqui.
    store.setState({
      guideListSubview: 'menu',
      proPendingAction: null,
      proActiveCreationQueue: null,
    });
    // Achado: trocar de ambiente (abrir outro da biblioteca, restaurar
    // snapshot, importar arquivo, "+ Novo ambiente", reindexar) NÃO
    // limpava lastAiAnalysis/lastAiSuggestedScope nem o visual "pronto"
    // (azul/habilitado) do botão "Aplicar sugestão" — clicar Aplicar no
    // ambiente NOVO aplicaria a sugestão de IA do ambiente ANTERIOR nele,
    // um vazamento entre ambientes da mesma classe do já corrigido pro
    // anotador de fotos. aiProxyAvailable fica de fora do reset (é fato do
    // ambiente/servidor, não da sessão) — refreshAiStatus() já recarrega a
    // contagem de fotos certa pro ambiente atual.
    store.setState({
      lastAiAnalysis: null,
      lastAiSuggestedScope: null,
      aiPipelineQueued: false,
    });
    // F4: rascunho do formulário de zonas não pode vazar entre ambientes.
    api.resetPlanningZoneDraft?.();
    api.setApplySuggestionReady?.(/** @type {HTMLButtonElement|null} */ ($('btn-ai-apply')), false);
    const summary = $('ai-scope-summary');
    if (summary) {
      summary.textContent = '';
      summary.classList.add('hidden');
    }
    void api.refreshAiStatus?.();
    const session = api.syncEnsure();
    renderIntakeStage({
      $,
      session,
      fmt: api.fmt,
      ensureSettings: () => ensureSettings(session),
      ensureScope: () => ensureScope(session),
      renderScopeControls: api.renderScopeControls,
      renderLibraryPanel: api.renderLibraryPanel,
      renderWidePhotoGallery: api.renderWidePhotoGallery,
      renderClarifiedGalleries: api.renderClarifiedGalleries,
      renderSessionPhotoStrips: api.renderSessionPhotoStrips,
      refreshStorageQuotaBanners: api.refreshStorageQuotaBanners,
    });
    applyChromeI18n(document, session?.settings?.locale);
    api.applyCaptureModeToIntake('pro');
    api.renderSurveyProjects();
    api.syncScopeFunnel?.();
    const start = $('btn-start');
    if (start) {
      const hasExistingProjects = listSurveyProjects(session, { includeArchived: true }).length > 0;
      start.textContent = isRealSurveyProject(session)
        ? t('form.btn.continueGuide', session.settings?.locale)
        : hasExistingProjects
          ? session.settings?.locale === 'en-US'
            ? 'Select or create a project above'
            : 'Selecione ou crie um projeto acima'
          : session.settings?.locale === 'en-US'
            ? 'Start full survey'
            : 'Iniciar levantamento completo';
    }
  }
  api.renderIntake = renderIntake;

  function wireNativeOtaSettings() {
    const badgeEl = $('native-runtime-badge');
    const urlWrap = $('native-server-url-wrap');
    const urlInput = /** @type {HTMLInputElement|null} */ ($('cfg-native-server-url'));
    const saveUrlBtn = $('btn-native-save-url');
    const fullscreenBtn = $('btn-native-fullscreen');
    const checkBtn = /** @type {HTMLButtonElement|null} */ ($('btn-ota-check'));
    const installBtn = /** @type {HTMLButtonElement|null} */ ($('btn-ota-install'));
    const apkLink = $('link-download-apk');
    const exeLink = $('link-download-exe');
    const statusEl = $('native-ota-status');
    const native = isTauriNativeRuntime();
    const android = isAndroidNativeApk();
    /** @type {Awaited<ReturnType<typeof tauriGetRuntimeInfo>> | null} */
    let runtimeInfo = null;
    syncNativeOtaLabels = () => {
      const locale = getSession()?.settings?.locale;
      if (fullscreenBtn) {
        fullscreenBtn.textContent = android
          ? uiText('Tela cheia imersiva', 'Immersive fullscreen', locale)
          : t('settings.nativeOta.fullscreen', locale);
      }
      if (installBtn) {
        installBtn.textContent =
          native && !android
            ? uiText(
                'Baixar atualização verificada (.exe)',
                'Download verified update (.exe)',
                locale
              )
            : t('settings.nativeOta.installBtn', locale);
      }
      if (badgeEl && runtimeInfo) {
        const { arch, platform } = runtimeInfo;
        badgeEl.textContent =
          platform === 'android'
            ? uiText(
                `Modo nativo Android APK (${arch}) · BLE nativo Rust ativo`,
                `Native Android APK mode (${arch}) · Rust native BLE active`,
                locale
              )
            : uiText(
                `Modo nativo Windows EXE (${arch}) · BLE nativo WinRT/Rust ativo`,
                `Native Windows EXE mode (${arch}) · WinRT/Rust native BLE active`,
                locale
              );
      } else if (badgeEl) {
        badgeEl.textContent = native
          ? t('settings.nativeOta.runtimeChecking', locale)
          : uiText(
              'Modo navegador — baixe abaixo o APK Android ou o executável nativo Windows (.exe) para operar sem Chrome.',
              'Browser mode — download the Android APK or native Windows (.exe) below to operate without Chrome.',
              locale
            );
      }
    };
    syncNativeOtaLabels();

    const setStatus = (msg) => {
      if (statusEl) statusEl.textContent = String(msg || '');
    };

    if (native) {
      urlWrap?.classList.remove('hidden');
      urlWrap?.removeAttribute('hidden');
      saveUrlBtn?.classList.remove('hidden');
      saveUrlBtn?.removeAttribute('hidden');
      fullscreenBtn?.classList.remove('hidden');
      fullscreenBtn?.removeAttribute('hidden');
      apkLink?.classList.add('hidden');
      apkLink?.setAttribute('hidden', '');
      exeLink?.classList.add('hidden');
      exeLink?.setAttribute('hidden', '');

      installBtn?.classList.add('hidden');
      installBtn?.setAttribute('hidden', '');

      void tauriGetRuntimeInfo()
        .then((info) => {
          if (!info) return;
          runtimeInfo = info;
          syncNativeOtaLabels();
          if (urlInput && info.serverUrl) {
            urlInput.value = info.serverUrl;
            currentNativeOrigin = parseOriginSafe(info.serverUrl);
          }
        })
        .catch(() => {});
    } else if (typeof document !== 'undefined' && document.fullscreenEnabled && fullscreenBtn) {
      fullscreenBtn.classList.remove('hidden');
      fullscreenBtn.removeAttribute('hidden');
    }

    /** @type {{ sha256?: string | null, versionCode?: number | null } | null} */
    let lastOtaCheck = null;
    let saveUrlBusy = false;
    let currentNativeOrigin = '';
    const parseOriginSafe = (raw) => {
      try {
        return raw ? new URL(String(raw)).origin : '';
      } catch {
        return '';
      }
    };
    if (urlInput?.value) {
      currentNativeOrigin = parseOriginSafe(urlInput.value);
    }

    saveUrlBtn?.addEventListener('click', async () => {
      if (saveUrlBusy) return;
      saveUrlBusy = true;
      if (saveUrlBtn instanceof HTMLButtonElement) saveUrlBtn.disabled = true;
      const nextUrl = String(urlInput?.value || '').trim();
      const prevOrigin = currentNativeOrigin || parseOriginSafe(urlInput?.defaultValue || '');
      const nextOrigin = parseOriginSafe(nextUrl);
      try {
        const res = await tauriSaveNativeConfig(nextUrl);
        const savedUrl = res?.serverUrl || nextUrl;
        const savedOrigin = parseOriginSafe(savedUrl) || nextOrigin;
        const originChanged =
          Boolean(res?.tokenCleared) ||
          Boolean(prevOrigin && savedOrigin && prevOrigin !== savedOrigin);
        if (urlInput && res?.serverUrl) urlInput.value = res.serverUrl;
        if (savedOrigin) currentNativeOrigin = savedOrigin;
        if (originChanged) {
          library.saveSyncToken?.('');
          const syncTokenEl = /** @type {HTMLInputElement|null} */ ($('sync-token'));
          if (syncTokenEl) syncTokenEl.value = '';
          setStatus(
            uiText(
              `Servidor nativo alterado para ${savedUrl}. Informe o token de sync deste servidor.`,
              `Native server changed to ${savedUrl}. Enter the sync token for this server.`,
              getSession()?.settings?.locale
            )
          );
        } else {
          setStatus(
            uiText(
              `Servidor nativo salvo: ${savedUrl}`,
              `Native server saved: ${savedUrl}`,
              getSession()?.settings?.locale
            )
          );
        }
        void api.refreshAiStatus();
      } catch (err) {
        setStatus(err instanceof Error ? err.message : String(err));
      } finally {
        saveUrlBusy = false;
        if (saveUrlBtn instanceof HTMLButtonElement) saveUrlBtn.disabled = false;
      }
    });

    fullscreenBtn?.addEventListener('click', async () => {
      try {
        const isFull = await tauriToggleFullscreen();
        setStatus(
          isAndroidNativeApk()
            ? 'Tela cheia imersiva reforçada no Android.'
            : isFull
              ? 'Modo tela cheia ativado (F11 para alternar).'
              : 'Modo janela ativado (F11 para tela cheia).'
        );
      } catch (err) {
        setStatus(err instanceof Error ? err.message : String(err));
      }
    });

    let otaBusy = false;
    checkBtn?.addEventListener('click', async () => {
      if (otaBusy) return;
      otaBusy = true;
      if (checkBtn) checkBtn.disabled = true;
      setStatus('Consultando manifesto OTA na VPS…');
      try {
        const res = await tauriCheckOtaUpdate();
        if (!res?.ok || !res.available) {
          lastOtaCheck = null;
          setStatus(res?.error || 'Nenhum pacote OTA publicado no servidor no momento.');
          return;
        }
        lastOtaCheck = {
          sha256: res.sha256 || null,
          versionCode: typeof res.remoteVersionCode === 'number' ? res.remoteVersionCode : null,
        };
        const mb = res.sizeBytes ? (res.sizeBytes / (1024 * 1024)).toFixed(1) : '?';
        const shaShort = String(res.sha256 || '').slice(0, 12);
        if (res.updateAvailable) {
          setStatus(
            `Nova versão OTA disponível: v${res.remoteVersionName} (build ${res.remoteVersionCode}, ${mb} MB, SHA-256 ${shaShort}…).`
          );
          if (isTauriNativeRuntime()) {
            installBtn?.classList.remove('hidden');
            installBtn?.removeAttribute('hidden');
          }
        } else {
          setStatus(
            `Aplicativo atualizado: servidor publica v${res.remoteVersionName} (${mb} MB, SHA-256 ${shaShort}…).`
          );
        }
      } catch (err) {
        setStatus(err instanceof Error ? err.message : String(err));
      } finally {
        otaBusy = false;
        if (checkBtn) checkBtn.disabled = false;
      }
    });

    installBtn?.addEventListener('click', async () => {
      if (otaBusy) return;
      otaBusy = true;
      if (installBtn) installBtn.disabled = true;
      setStatus('Baixando pacote OTA e validando integridade SHA-256…');
      try {
        const res = await tauriDownloadAndInstallOtaApk(lastOtaCheck || {});
        if (res?.ok) {
          setStatus(
            isAndroidNativeApk()
              ? `APK v${res.staged?.versionName || ''} verificado (SHA-256 OK). Confirme a instalação no Android.`
              : `Instalador v${res.staged?.versionName || ''} verificado (SHA-256 OK): ${res.staged?.fullPath || ''}`
          );
        } else {
          setStatus(res?.error || 'Não foi possível iniciar a instalação do pacote OTA.');
        }
      } catch (err) {
        setStatus(err instanceof Error ? err.message : String(err));
      } finally {
        otaBusy = false;
        if (installBtn) installBtn.disabled = false;
      }
    });
  }

  function wire() {
    $('btn-guide-reopen-survey')?.addEventListener('click', () => api.onSurveyRevisionDom?.());
    if (document.body?.hasAttribute('data-app-loading')) {
      document.body.removeAttribute('inert');
      document.body.removeAttribute('data-app-loading');
    }
    banners.showFileProtocolBanner();
    library.restore();
    guide.restoreStepIndex();
    api.resumePendingPhotos?.();
    if (library.loadSyncToken?.()) void api.onSyncStatus?.({ quiet: true });
    api.wireScopeFunnel?.();
    renderIntake();
    setStageVisibility();
    hashRouter.applyCurrentHash();
    api.updateAppChrome?.();
    document.body?.classList.toggle('expert-mode', isExpertModeEnabled());
    applyThemeAndSync({ redraw: false });
    try {
      const mql =
        typeof window !== 'undefined' && typeof window.matchMedia === 'function'
          ? window.matchMedia('(prefers-color-scheme: dark)')
          : null;
      if (mql && typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', () => {
          if (getThemeMode() === 'system' && !isSunModeEnabled()) {
            applyThemeAndSync({ redraw: true });
          }
        });
      }
    } catch {
      /* matchMedia listener opcional */
    }
    syncOfflineBanner();
    openOnboardingIfNeeded();
    try {
      window.addEventListener('online', () => {
        syncOfflineBanner();
        // IA enfileirada offline (§7.7 da UX spec) roda sozinha 1× ao
        // voltar a rede — sem precisar que o usuário clique de novo.
        if (store.getState().aiPipelineQueued) void api.onAiPipeline?.();
        const prevSessionId = getSession()?.id;
        void library.syncOnlineNow?.({ includePhoto: false }).then((r) => {
          if (r?.ok && (r.pulled > 0 || getSession()?.id !== prevSessionId)) {
            api.renderLibraryPanel?.();
            if (!homeOpen) {
              if (getSession()?.stage === 'intake') renderIntake();
              else if (
                getSession()?.stage === 'guided_measure' &&
                store.getState().guideListSubview === 'menu'
              )
                api.renderGuidePanel?.();
              else if (getSession()?.stage === 'review') api.renderReview?.();
            }
          }
        });
      });
      document.addEventListener('visibilitychange', () => {
        if (store.getState().wipeInProgress) return;
        if (document.visibilityState === 'hidden') {
          intakeDraft.persistIntakeDraftNow();
          api.flushNoteAutosave?.();
          api.flushCompleteUnsavedMeasure?.();
          return;
        }
        const prevSessionId = getSession()?.id;
        void library.syncOnlineNow?.({ includePhoto: false }).then((r) => {
          if (r?.ok && (r.pulled > 0 || getSession()?.id !== prevSessionId)) {
            api.renderLibraryPanel?.();
            if (!homeOpen) {
              if (getSession()?.stage === 'intake') renderIntake();
              else if (
                getSession()?.stage === 'guided_measure' &&
                store.getState().guideListSubview === 'menu'
              )
                api.renderGuidePanel?.();
              else if (getSession()?.stage === 'review') api.renderReview?.();
            }
          }
        });
      });
      window.addEventListener('offline', () => syncOfflineBanner());
    } catch {
      /* ignore */
    }
    wireInfoTips(document);
    wireSessionNotices(document);
    try {
      window.addEventListener('storage', async (ev) => {
        try {
          const startWipe = store.getState().wipeEpoch || 0;
          const isWiped = () =>
            (store.getState().wipeEpoch || 0) !== startWipe ||
            Boolean(store.getState().wipeInProgress);
          if (isWiped()) return;
          if (ev.key !== null && !ctx.storage.shouldReconcileStorageKey(ev.key)) return;
          if (ev.newValue) {
            let value;
            try {
              value = JSON.parse(ev.newValue);
            } catch {}
            if (value) await prepareLegacyMedia(value);
          }
          if (isWiped()) return;
          api.onStorageSync(ev);
        } catch (error) {
          banners.showStorageError(error instanceof Error ? error.message : String(error), 'warn');
        }
      });
      window.addEventListener('pagehide', () => {
        if (store.getState().wipeInProgress) return;
        intakeDraft.persistIntakeDraftNow();
        api.flushNoteAutosave?.();
        api.flushCompleteUnsavedMeasure?.();
      });
    } catch {
      /* ignore */
    }
    $('photo-input')?.addEventListener('change', (ev) => {
      api.onPhotoChange(/** @type {HTMLInputElement} */ (ev.target).files);
    });
    // Câmera primeiro + galeria secundária (achado §7.2 da UX spec — igual
    // ao padrão já usado nas fotos de etapa do guia).
    $('photo-input-gallery')?.addEventListener('change', (ev) => {
      api.onPhotoChange(/** @type {HTMLInputElement} */ (ev.target).files);
    });
    $('btn-photo-camera')?.addEventListener('click', () => $('photo-input')?.click());
    $('btn-photo-gallery')?.addEventListener('click', () => $('photo-input-gallery')?.click());
    $('btn-ai-pipeline')?.addEventListener('click', () => void api.onAiPipeline());
    $('btn-ai-apply')?.addEventListener('click', () => api.onAiApplyScope());
    $('btn-ai-diff-apply')?.addEventListener('click', () => api.onAiDiffApply());
    $('btn-ai-diff-cancel')?.addEventListener('click', () => api.onAiDiffCancel());
    $('multi-tab-banner-dismiss')?.addEventListener('click', () => banners.dismissMultiTabBanner());
    api.loadAiAutoPref();
    api.renderPrivacyCenter();
    api.renderRecoveryCenter();
    $('btn-reindex-library')?.addEventListener('click', () => api.onReindexLibrary());
    $('ai-auto-pipeline')?.addEventListener('change', () => api.saveAiAutoPref());
    $('ai-photo-consent')?.addEventListener('change', (event) => {
      const checked = Boolean(/** @type {HTMLInputElement} */ (event.currentTarget).checked);
      const result = checked ? privacyAi.grantAiPhotoConsent() : privacyAi.revokeAiPhotoConsent();
      api.renderPrivacyCenter();
      if (!result.ok) {
        const status = $('privacy-status');
        if (status) {
          status.textContent =
            result.error || t('chrome.prefSaveFail', getSession()?.settings?.locale);
        }
      }
    });
    $('btn-revoke-ai-consent')?.addEventListener('click', () => {
      privacyAi.revokeAiPhotoConsent();
      api.renderPrivacyCenter();
    });
    $('btn-revoke-voice-consent')?.addEventListener('click', () => {
      privacyAi.revokeVoiceCloudConsent();
      api.renderPrivacyCenter();
    });
    $('btn-clear-all-data')?.addEventListener('click', () => void api.onClearAllLocalData());
    wireNativeOtaSettings();
    wirePhotoLightbox(document);
    pwa.registerPwa();
    void api.refreshAiStatus();
    api.renderClarifiedGalleries();
    api.renderSessionPhotoStrips();
    /** @type {'home'|'intake'} */
    let newProjectOrigin = 'home';
    $('btn-new-environment')?.addEventListener('click', () => {
      if (homeOpen && api.getHomeRoute?.().level === 'rooms') {
        const wid = api.getHomeRoute().workId || '';
        api.openNewEnvironmentDialog?.({ projectId: wid });
        return;
      }
      api.onNewSession?.();
    });
    $('btn-new-project')?.addEventListener('click', () => {
      newProjectOrigin = 'home';
      api.beginNewProjectFlow?.();
    });
    $('btn-intake-new-project')?.addEventListener('click', () => {
      newProjectOrigin = 'intake';
      api.beginNewProjectFlow?.();
    });
    $('btn-start')?.addEventListener('click', api.onStartGuide);
    for (const id of [
      'room-name',
      'description',
      'surveyor',
      'tolerance',
      'finished-floor-thickness',
    ]) {
      $(id)?.addEventListener('input', () => intakeDraft.queueIntakeDraftPersist(id));
    }
    for (const id of ['survey-type', 'work-floor', 'finished-floor-status']) {
      $(id)?.addEventListener('change', () => intakeDraft.queueIntakeDraftPersist(id));
    }
    for (const id of [
      'pending-finish-floor_finish',
      'pending-finish-stone',
      'pending-finish-electrical',
      'pending-finish-tile',
      'pending-finish-paint',
    ]) {
      $(id)?.addEventListener('change', () => intakeDraft.queueIntakeDraftPersist(id));
    }
    $('room-name')?.addEventListener('change', () => {
      intakeDraft.persistIntakeDraftNow();
      api.updateAppChrome?.();
    });
    $('intake-project-select')?.addEventListener('change', () => {
      const sel = /** @type {HTMLSelectElement|null} */ ($('intake-project-select'));
      const pid = sel?.value || '';
      const pname = sel?.selectedOptions?.[0]?.textContent || '';
      api.assignActiveRoomToProject?.(pid, pid ? pname : '');
    });
    for (const id of ['cfg-unit', 'cfg-precision', 'cfg-object-order', 'cfg-room-order']) {
      $(id)?.addEventListener('change', () => intakeDraft.queueIntakeDraftPersist(id));
    }
    $('cfg-locale')?.addEventListener('change', () => {
      intakeDraft.syncIntakeFormToSession('cfg-locale');
      intakeDraft.persistIntakeDraftNow();
      const nextLoc = /** @type {HTMLSelectElement|null} */ ($('cfg-locale'))?.value;
      applyChromeI18n(document, nextLoc);
      syncNativeOtaLabels();
      // module-checks/qty labels não têm data-i18n (são montados via JS a
      // partir do catálogo de perfil/módulo — achado médio #8 da auditoria
      // 2026-07-25); sem este re-render, o checklist de perfil/módulos
      // ficava preso no locale de quando a tela abriu até o próximo toggle.
      api.renderScopeControls();
      const gloss = $('glossary-settings');
      if (gloss) renderGlossary(gloss, { compact: false, locale: nextLoc });
      api.renderPrivacyCenter?.();
      api.renderRecoveryCenter?.();
      api.renderLibraryPanel?.();
      renderStandardsChip($, getSession());
      api.updateAppChrome?.();
      void api.refreshAiStatus();
    });
    $('cfg-profile')?.addEventListener('change', () => {
      intakeDraft.persistIntakeDraftNow();
      const customProfiles = api.listCustomProfiles?.() || ctx.customProfiles?.list?.() || [];
      store.setState({
        session: setSurveyProfile(
          getSession(),
          /** @type {HTMLSelectElement} */ ($('cfg-profile')).value,
          { customProfiles }
        ),
      });
      api.persist();
      api.renderScopeControls();
    });
    $('btn-save-custom-profile')?.addEventListener('click', () => api.onSaveCustomProfile?.());
    $('btn-delete-custom-profile')?.addEventListener('click', () => api.onDeleteCustomProfile?.());
    $('btn-save-measure')?.addEventListener('click', () => api.onSaveMeasureDom());
    $('btn-field-confirm')?.addEventListener('click', (ev) => api.onFieldConfirmDom?.(ev));
    $('btn-field-prev')?.addEventListener('click', () => api.onPrevDom());
    $('btn-field-next')?.addEventListener('click', () => api.onNextDom());
    // Barra fixa do Modo Profissional (#pro-action-bar) — HTML estático,
    // wiring único aqui (mesmo padrão de #field-action-bar acima);
    // visibilidade/estado são sincronizados a cada render em
    // guideHandlers.js's renderGuidePanel().
    $('pro-btn-add-wall')?.addEventListener('click', () => api.onProAddWallDom?.());
    $('pro-btn-add-opening')?.addEventListener('click', () => api.onProAddOpeningStartDom?.());
    $('pro-btn-toggle-close')?.addEventListener('click', () => api.onProToggleCloseDom?.());
    $('pro-btn-finish-open')?.addEventListener('click', () => api.onProFinishOpenDom?.());
    $('btn-accept-spread')?.addEventListener('click', () => api.onAcceptSpreadDom?.());
    $('btn-voice-reading')?.addEventListener('click', () => api.onVoiceReadingDom?.());
    $('btn-voice-confirm')?.addEventListener('click', () => api.onVoiceConfirmDom?.());
    $('btn-voice-cancel')?.addEventListener('click', () => api.onVoiceCancelDom?.());
    $('btn-clear-last-reading')?.addEventListener('click', () => api.onClearLastReadingDom?.());
    api.refreshVoiceReadingAvailability?.();
    $('btn-laser-reading')?.addEventListener('click', () => api.onLaserReadingDom?.());
    $('btn-laser-measure')?.addEventListener('click', () => api.onLaserRemoteMeasureDom?.());
    $('btn-laser-cancel')?.addEventListener('click', () => api.onLaserRemoteCancelDom?.());
    api.refreshLaserReadingAvailability?.();
    $('btn-measure-na')?.addEventListener('click', () => api.onMarkAbsentDom());
    $('btn-measure-redo')?.addEventListener('click', () => api.onRedoMeasureDom?.());
    $('btn-clear-na')?.addEventListener('click', () => api.onClearAbsentDom());
    $('na-reason-chips')?.addEventListener('click', (ev) => {
      const btn = /** @type {HTMLElement|null} */ (
        /** @type {HTMLElement} */ (ev.target).closest?.('[data-na-reason]')
      );
      const reason = btn?.getAttribute('data-na-reason');
      if (reason === 'absent' || reason === 'inaccessible' || reason === 'later') {
        api.onNaReasonDom?.(reason);
      }
    });
    $('inst-d9')?.addEventListener('click', () => api.onInstrumentChipDom?.('d9'));
    $('inst-tape')?.addEventListener('click', () => api.onInstrumentChipDom?.('tape'));
    for (const id of ['r1', 'r2', 'r3']) {
      $(id)?.addEventListener('input', () => api.updateLivePreviewFromForm?.());
      $(id)?.addEventListener('keydown', (ev) =>
        api.onReadingKeydown?.(
          /** @type {KeyboardEvent} */ (ev),
          /** @type {'r1'|'r2'|'r3'} */ (id)
        )
      );
    }
    $('btn-step-understand')?.addEventListener('click', () => {
      const extra = $('step-didactic-extra');
      const btn = $('btn-step-understand');
      if (!extra || !btn) return;
      const open = extra.classList.contains('hidden');
      extra.classList.toggle('hidden', !open);
      if (open) extra.removeAttribute('hidden');
      else extra.setAttribute('hidden', '');
      btn.setAttribute('aria-expanded', String(open));
    });
    // Autosave de anotações (sem botão "Salvar anotação")
    $('free-notes')?.addEventListener('input', () => api.queueNoteAutosave?.());
    $('sink-note-evidence')?.addEventListener('input', () => api.queueNoteAutosave?.());
    $('btn-sink-note-continue')?.addEventListener('click', (ev) => api.onFieldConfirmDom?.(ev));
    $('btn-save-unmeasured')?.addEventListener('click', () => api.onNaReasonDom?.('inaccessible'));
    for (const id of ['datum-origin-note', 'datum-level-label', 'datum-level-mm']) {
      $(id)?.addEventListener('input', () => api.queueNoteAutosave?.());
      $(id)?.addEventListener('change', () => api.onSaveNoteDom?.());
    }
    $('measure-trade-extras')?.addEventListener('input', (ev) => api.onTradeExtraInputDom?.(ev));
    $('measure-trade-extras')?.addEventListener('change', (ev) => api.onTradeExtraChangeDom?.(ev));
    $('btn-step-wide-photo')?.addEventListener('click', () => $('photo-input-gallery')?.click());
    $('btn-add-step-photo')?.addEventListener('click', () => {
      api.captureStepPhotoContext(() => $('step-photo-input')?.click());
    });
    $('btn-step-photo-camera')?.addEventListener('click', () => {
      api.captureStepPhotoContext(() => $('step-photo-input')?.click());
    });
    $('btn-step-photo-gallery')?.addEventListener('click', () =>
      api.captureStepPhotoContext(() => $('step-photo-input-gallery')?.click())
    );
    $('step-photo-input-gallery')?.addEventListener('change', (ev) => {
      void api.onAddStepPhotos(/** @type {HTMLInputElement} */ (ev.target).files);
    });
    $('btn-open-settings')?.addEventListener('click', () => api.openSettingsPanel?.());
    $('btn-open-settings-from-chip')?.addEventListener('click', () => api.openSettingsPanel?.());
    $('btn-settings-back')?.addEventListener('click', () => api.closeSettingsPanel?.());
    $('btn-open-home')?.addEventListener('click', () =>
      api.openHomeView?.({ level: 'works', workId: null, roomId: null })
    );
    $('btn-open-home-context')?.addEventListener('click', () => {
      if (api.openHomeAtCurrentRoom) api.openHomeAtCurrentRoom();
      else api.openHomeView?.();
    });
    $('btn-home-back')?.addEventListener('click', () => {
      if (api.stepUpHomeHierarchy?.()) return;
      api.closeHomeView?.();
    });
    $('expert-mode-suggest-enable')?.addEventListener('click', () => {
      setExpertModeEnabled(true);
      markExpertModeSuggestionShown();
      banners.dismissExpertModeSuggestBanner();
      const cb = /** @type {HTMLInputElement|null} */ ($('cfg-expert-mode'));
      if (cb) cb.checked = true;
    });
    $('expert-mode-suggest-dismiss')?.addEventListener('click', () => {
      markExpertModeSuggestionShown();
      banners.dismissExpertModeSuggestBanner();
    });
    $('badge-intake')?.addEventListener('click', () => api.onStageTabDom?.('intake'));
    $('badge-guide')?.addEventListener('click', () => api.onStageTabDom?.('guided_measure'));
    $('badge-review')?.addEventListener('click', () => api.onStageTabDom?.('review'));
    $('app-stage-tabs')?.addEventListener('keydown', (event) => {
      const ev = /** @type {KeyboardEvent} */ (event);
      if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
      const tabs = ['badge-intake', 'badge-guide', 'badge-review'].map($).filter(Boolean);
      const current = tabs.indexOf(/** @type {HTMLElement} */ (ev.target));
      if (current < 0) return;
      let next;
      if (ev.key === 'ArrowRight') next = (current + 1) % tabs.length;
      else if (ev.key === 'ArrowLeft') next = (current + tabs.length - 1) % tabs.length;
      else if (ev.key === 'Home') next = 0;
      else if (ev.key === 'End') next = tabs.length - 1;
      else return;
      ev.preventDefault();
      tabs.forEach((tab, index) => tab?.setAttribute('tabindex', index === next ? '0' : '-1'));
      tabs[next]?.focus();
    });
    $('btn-open-help')?.addEventListener('click', () => api.openHelpDrawer?.());
    document.querySelectorAll('[data-help-close]').forEach((el) => {
      el.addEventListener('click', () => api.closeHelpDrawer?.());
    });
    // Diálogos Nova obra / Novo cômodo
    document.querySelectorAll('[data-new-env-cancel]').forEach((el) => {
      el.addEventListener('click', () => {
        api.setPendingNewProject?.(null);
        closeNewEnvironmentDialog();
      });
    });
    document.querySelectorAll('[data-new-project-cancel]').forEach((el) => {
      el.addEventListener('click', () => closeNewProjectDialog());
    });
    /** @param {{ openRoomAfter: boolean }} opts */
    const submitNewProjectDialog = ({ openRoomAfter }) => {
      const input = /** @type {HTMLInputElement|null} */ ($('new-project-name'));
      const name = input?.value?.trim() || '';
      const err = $('new-project-error');
      const r = api.confirmNewProjectName?.(name);
      if (!r?.ok) {
        if (err) {
          err.textContent = t('library.newProject.nameRequired', getSession()?.settings?.locale);
          err.classList.remove('hidden');
        }
        return;
      }
      closeNewProjectDialog();
      const proj = r.project;
      if (!proj) return;
      if (openRoomAfter) {
        api.renderLibraryPanel?.();
        openNewEnvironmentDialog({
          projectId: proj.id,
          projectName: proj.name,
        });
        return;
      }
      if (newProjectOrigin === 'intake') {
        api.commitPendingNewProject?.();
        api.assignActiveRoomToProject?.(proj.id, proj.name);
        api.fillProjectSelects?.(proj.id);
        return;
      }
      api.commitPendingNewProject?.();
      api.setHomeRoute?.({ level: 'rooms', workId: proj.id, roomId: null });
    };
    $('btn-new-project-confirm')?.addEventListener('click', () =>
      submitNewProjectDialog({ openRoomAfter: false })
    );
    $('btn-new-project-with-room')?.addEventListener('click', () =>
      submitNewProjectDialog({ openRoomAfter: true })
    );
    $('new-project-name')?.addEventListener('keydown', (ev) => {
      if (/** @type {KeyboardEvent} */ (ev).key === 'Enter') {
        ev.preventDefault();
        if (newProjectOrigin === 'intake') $('btn-new-project-confirm')?.click();
        else $('btn-new-project-with-room')?.click();
      }
    });
    $('new-env-kind')?.addEventListener('change', () => syncNewEnvKindWithMode());
    $('new-env-chips')?.addEventListener('click', (ev) => {
      const btn = /** @type {HTMLElement|null} */ (
        /** @type {HTMLElement} */ (ev.target).closest?.('.new-env-chip')
      );
      if (!btn) return;
      const suggestion = btn.getAttribute('data-name') || '';
      const name =
        suggestion && getSession()?.settings?.locale === 'en-US'
          ? btn.textContent?.trim() || suggestion
          : suggestion;
      const input = /** @type {HTMLInputElement|null} */ ($('new-env-name'));
      if (input) {
        input.value = name;
        input.focus();
      }
    });
    const newEnvConfirm = createNewEnvConfirmHandler({
      getButton: () => /** @type {HTMLButtonElement|null} */ ($('btn-new-env-confirm')),
      getName: () => /** @type {HTMLInputElement|null} */ ($('new-env-name'))?.value || '',
      getCreateOpts: () => {
        const projSel = /** @type {HTMLSelectElement|null} */ ($('new-env-project'));
        const projectId = projSel?.value || '';
        const pending = api.getPendingNewProject?.();
        const projectName =
          pending && pending.id === projectId
            ? pending.name
            : projSel?.selectedOptions?.[0]?.textContent || '';
        const kindSel = /** @type {HTMLSelectElement|null} */ ($('new-env-kind'));
        const projectKind = kindSel?.value || null;
        return {
          projectId: projectId || null,
          projectName: projectId ? projectName : null,
          projectKind,
          surveyProjectName:
            /** @type {HTMLInputElement|null} */ ($('new-env-project-name'))?.value || null,
        };
      },
      create: (name, opts) => api.createNewEnvironmentWithName?.(name, opts),
      onMissingName: () => {
        const err = $('new-env-error');
        if (err) {
          err.textContent = t('library.msg.envNameRequired', getSession()?.settings?.locale);
          err.classList.remove('hidden');
        }
      },
      onCreateFailed: (res) => {
        const err = $('new-env-error');
        if (err) {
          const loc = getSession()?.settings?.locale;
          err.textContent =
            res?.reason === 'storage_failed'
              ? systemError(res?.error || t('err.storageSave', loc), loc)
              : t('library.msg.envNameRequired', loc);
          err.classList.remove('hidden');
        }
      },
      onSuccess: () => closeNewEnvironmentDialog(),
    });
    $('btn-new-env-confirm')?.addEventListener('click', (ev) => newEnvConfirm.handleClick(ev));
    $('new-env-name')?.addEventListener('keydown', (ev) => {
      if (/** @type {KeyboardEvent} */ (ev).key === 'Enter') {
        ev.preventDefault();
        $('btn-new-env-confirm')?.click();
      }
    });
    $('btn-onboarding-start')?.addEventListener('click', () => onOnboardingStart());
    $('btn-onboarding-cancel')?.addEventListener('click', () => onOnboardingCancel());
    document.querySelectorAll('[data-onboarding-cancel]').forEach((el) => {
      el.addEventListener('click', () => onOnboardingCancel());
    });
    $('btn-onboarding-open')?.addEventListener('click', () => openOnboardingDialog());
    $('btn-onboarding-skip')?.addEventListener('click', () => onOnboardingSkip());
    // Settings form changes: queue draft + refresh chip when applicable
    for (const id of ['cfg-material-thickness', 'cfg-edge-band']) {
      $(id)?.addEventListener('input', () => intakeDraft.queueIntakeDraftPersist(id));
      $(id)?.addEventListener('change', () => {
        intakeDraft.queueIntakeDraftPersist(id);
        const session = setSessionSettings(getSession(), readSettingsFromForm($));
        store.setState({ session });
        renderStandardsChip($, session);
        api.updateAppChrome?.();
      });
    }
    $('cfg-expert-mode')?.addEventListener('change', (ev) => {
      const on = Boolean(/** @type {HTMLInputElement} */ (ev.currentTarget).checked);
      setExpertModeEnabled(on);
      document.body?.classList.toggle('expert-mode', on);
    });
    if (typeof window !== 'undefined') {
      window.addEventListener('asbuildo:native-storage-error', (ev) => {
        const detail = /** @type {CustomEvent} */ (ev)?.detail;
        api.setSaveStatus?.('error');
        banners.showStorageError?.(
          detail?.error ||
            'Falha ao gravar armazenamento local nativo. Exporte um backup antes de fechar.'
        );
      });
    }
    $('btn-theme-toggle')?.addEventListener('click', (ev) => {
      const mEv = /** @type {MouseEvent} */ (ev);
      if (mEv?.shiftKey || mEv?.altKey) {
        setSunModeEnabled(!isSunModeEnabled());
        applyThemeAndSync({ redraw: true });
        return;
      }
      const base = isSunModeEnabled() ? 'light' : getThemeMode();
      const next = nextThemeMode(base);
      setThemeMode(next);
      applyThemeAndSync({ redraw: true });
    });
    $('btn-theme-toggle')?.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      setSunModeEnabled(!isSunModeEnabled());
      applyThemeAndSync({ redraw: true });
    });
    const themeOptionsHost = $('cfg-theme-mode');
    if (themeOptionsHost && typeof themeOptionsHost.querySelectorAll === 'function') {
      const themeBtns = /** @type {HTMLElement[]} */ ([
        ...themeOptionsHost.querySelectorAll('[data-theme-option]'),
      ]);
      themeBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          const raw = btn.dataset?.themeOption;
          if (raw === 'system' || raw === 'light' || raw === 'dark') {
            setThemeMode(raw);
            applyThemeAndSync({ redraw: true });
          }
        });
      });
      themeOptionsHost.addEventListener('keydown', (ev) => {
        const key = /** @type {KeyboardEvent} */ (ev).key;
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) {
          return;
        }
        ev.preventDefault();
        const curIdx = Math.max(
          0,
          themeBtns.findIndex((b) => b.getAttribute('aria-checked') === 'true')
        );
        const nextIdx =
          key === 'Home'
            ? 0
            : key === 'End'
              ? themeBtns.length - 1
              : key === 'ArrowRight' || key === 'ArrowDown'
                ? (curIdx + 1) % themeBtns.length
                : (curIdx - 1 + themeBtns.length) % themeBtns.length;
        const target = themeBtns[nextIdx];
        const raw = target?.dataset?.themeOption;
        if (raw === 'system' || raw === 'light' || raw === 'dark') {
          setThemeMode(raw);
          applyThemeAndSync({ redraw: true });
          target.focus();
        }
      });
    }
    $('cfg-sun-mode')?.addEventListener('change', (ev) => {
      const on = Boolean(/** @type {HTMLInputElement} */ (ev.currentTarget).checked);
      setSunModeEnabled(on);
      applyThemeAndSync({ redraw: true });
    });
    $('cfg-wake-lock')?.addEventListener('change', (ev) => {
      const on = Boolean(/** @type {HTMLInputElement} */ (ev.currentTarget).checked);
      setWakeLockPreferred(on);
      const status = $('wake-lock-status');
      if (on) {
        void requestWakeLock().then((r) => {
          if (status) {
            status.textContent = r.active
              ? 'Tela acesa ativa durante a coleta.'
              : r.error === 'unsupported'
                ? 'Wake Lock não suportado neste navegador.'
                : `Wake Lock indisponível: ${r.error || 'erro'}`;
          }
        });
      } else {
        void releaseWakeLock();
        if (status) status.textContent = '';
      }
    });
    $('step-photo-input')?.addEventListener('change', (ev) => {
      void api.onAddStepPhotos(/** @type {HTMLInputElement} */ (ev.target).files);
    });
    $('btn-next')?.addEventListener('click', () => api.onNextDom());
    $('btn-prev')?.addEventListener('click', () => api.onPrevDom());
    $('btn-to-review')?.addEventListener('click', () => api.goToReviewDom());
    $('btn-back-intake')?.addEventListener('click', () => api.backToIntakeDom());
    $('btn-back-to-list')?.addEventListener('click', () => api.onBackToListDom());
    $('btn-step-top-back')?.addEventListener('click', () => api.onBackToListDom());
    $('btn-remove-wall-extra')?.addEventListener('click', () => {
      if (typeof api.onRemoveWallExtraDom === 'function') api.onRemoveWallExtraDom();
    });
    $('btn-advance-sequence')?.addEventListener('click', () => api.onAdvanceSequenceDom?.());
    $('btn-back-guide')?.addEventListener('click', () => api.backToGuideDom());
    $('btn-new')?.addEventListener('click', api.onNewSession);
    $('btn-download-session')?.addEventListener('click', () => api.onDownloadSession(false));
    $('btn-download-session-with-media')?.addEventListener('click', () =>
      api.onDownloadSession(true)
    );
    $('btn-download-session-intake')?.addEventListener('click', () => api.onDownloadSession(false));
    $('btn-download-session-media-intake')?.addEventListener('click', () =>
      api.onDownloadSession(true)
    );
    wireExportMenu('btn-export-session-toggle', 'export-session-menu');
    wireExportMenu('btn-export-session-toggle-intake', 'export-session-menu-intake');
    $('session-file-input')?.addEventListener('change', (ev) => {
      const f = /** @type {HTMLInputElement} */ (ev.target).files?.[0];
      void api.onImportSessionFile(
        f,
        /** @type {HTMLSelectElement|null} */ ($('import-mode-review'))?.value || 'new'
      );
      /** @type {HTMLInputElement} */ (ev.target).value = '';
    });
    $('session-file-input-intake')?.addEventListener('change', (ev) => {
      const f = /** @type {HTMLInputElement} */ (ev.target).files?.[0];
      void api.onImportSessionFile(
        f,
        /** @type {HTMLSelectElement|null} */ ($('import-mode-intake'))?.value || 'new'
      );
      /** @type {HTMLInputElement} */ (ev.target).value = '';
    });
    // Backup da biblioteca inteira (F4.1)
    $('btn-backup-download')?.addEventListener('click', () => api.onDownloadLibraryBackup?.());
    $('btn-backup-restore')?.addEventListener('click', () =>
      /** @type {HTMLInputElement|null} */ ($('backup-restore-input'))?.click()
    );
    $('backup-restore-input')?.addEventListener('change', (ev) => {
      const f = /** @type {HTMLInputElement} */ (ev.target).files?.[0];
      void api.onRestoreLibraryBackup?.(f);
      /** @type {HTMLInputElement} */ (ev.target).value = '';
    });
    $('btn-copy-export')?.addEventListener('click', async () => {
      const area = /** @type {HTMLTextAreaElement|null} */ ($('export-text'));
      if (!area) return;
      area.select();
      const loc = getSession()?.settings?.locale;
      const copyMsg = $('copy-msg');
      try {
        await navigator.clipboard.writeText(area.value);
        if (copyMsg) {
          copyMsg.style.color = 'var(--ok)';
          copyMsg.textContent = t('chrome.copied', loc);
          copyMsg.classList.remove('hidden');
          copyMsg.removeAttribute('hidden');
        }
      } catch {
        document.execCommand('copy');
        if (copyMsg) {
          copyMsg.style.color = 'var(--ok)';
          copyMsg.textContent = t('chrome.copiedFallback', loc);
          copyMsg.classList.remove('hidden');
          copyMsg.removeAttribute('hidden');
        }
      }
    });
    $('btn-refresh-export')?.addEventListener('click', () => {
      const t = /** @type {HTMLTextAreaElement|null} */ ($('export-text'));
      if (t) t.value = api.buildExportText();
    });
    $('btn-survey-pack')?.addEventListener('click', () => api.onSurveyPackDom?.());
    $('btn-download-export')?.addEventListener('click', () => api.onSurveyPackDom?.(true));
    $('btn-survey-revision')?.addEventListener('click', () => api.onSurveyRevisionDom?.());
    $('export-mode')?.addEventListener('change', () => {
      const t = /** @type {HTMLTextAreaElement|null} */ ($('export-text'));
      if (t) t.value = api.buildExportText();
    });
    $('btn-signature-clear')?.addEventListener('click', () => api.onSignatureClear());
    $('btn-preview-report-pdf')?.addEventListener('click', () =>
      api.onPreviewIllustratedReport?.()
    );
    $('btn-download-report-pdf')?.addEventListener('click', () =>
      api.onDownloadIllustratedReport()
    );
    $('btn-add-slope')?.addEventListener('click', api.onAddSlope);
    $('btn-suggest-extremes')?.addEventListener('click', api.onSuggestExtremes);
  }

  return {
    wire,
    persist: api.persist,
    refreshStorageQuotaBanners: api.refreshStorageQuotaBanners,
    showMultiTabBanner: banners.showMultiTabBanner,
    dismissMultiTabBanner: banners.dismissMultiTabBanner,
    restoreStepIndexFromSession,
    openGuideAtStepId: api.openGuideAtStepId,
    renderMissingChecklist: api.renderMissingChecklist,
    renderLibraryPanel: api.renderLibraryPanel,
    renderWidePhotoGallery: api.renderWidePhotoGallery,
    renderSessionPhotoStrips: api.renderSessionPhotoStrips,
    onAiPipeline: api.onAiPipeline,
    applyAiSuggestedScope: api.applyAiSuggestedScope,
    shouldAutoRunAiPipeline: api.shouldAutoRunAiPipeline,
    isAiAutoPipelineEnabled: api.isAiAutoPipelineEnabled,
    onRestoreSnapshotAsNew: api.onRestoreSnapshotAsNew,
    onStorageSync: api.onStorageSync,
    renderIntake,
    setStageVisibility,
    renderGuideStep: api.renderGuideStep,
    renderReview: api.renderReview,
  };
}
