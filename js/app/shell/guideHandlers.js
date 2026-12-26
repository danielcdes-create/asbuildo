// @ts-check
import { formatLinear } from '../../domain/units.js';
import { formatSafeReadingLine } from '../../domain/export.js';
import { proWallForMeasure } from '../../domain/proSequence.js';
import { createFieldConfirmGuard } from '../controllers/fieldConfirmGuard.js';
import { infoTipPair, wireInfoTips } from '../../ui/infoTips.js';
import { confirmThen, promptDialog } from '../../ui/appModal.js';
import { isTauriNativeRuntime } from '../adapters/tauriNativeBridge.js';
/**
 * Guia de medidas: render da etapa + handlers DOM.
 */

import {
  recordStepNote,
  clampCurrentStepId,
  setCurrentStepId,
  canContinueSurvey,
  displayMeasureTitle,
  goToReview,
  patchMeasureMeta,
  backToGuide,
  setBasicDescription,
  setRoomName,
  setSurveyProfile,
  setSessionSettings,
  advanceFromIntake,
  addElementInstance,
  optIntoSurveyKind,
  markMeasureAbsent,
  markMeasureLater,
  markMeasureUnmeasured,
  discardMeasureReadings,
  setMeasureInstrument,
  hasOptedIntoSurveyKind,
} from '../../domain/session.js';
import { laserEmissionText } from '../../domain/laserEmissionText.js';
import { patchSurveyDocument } from '../../domain/surveyDocument.js';
import {
  formatLabeledMeasure,
  formatTripleStats,
  getMeasureRole,
} from '../../domain/dimensions.js';
import { parseCountableStep, listAddableElements } from '../../domain/profiles.js';
import { formatWorkUnitInput, parseUserLinear } from '../../domain/units.js';
import { resolveSpreadToleranceMm } from '../../domain/consensus.js';
import {
  LEGACY_REPEAT_CRITERION_MM,
  effectiveSafeMm,
  validateStationCoordinate,
} from '../../domain/validationEngine.js';
import { sampleModeForMeasureId } from '../../domain/sampleStrategy.js';
import {
  renderGuideStage,
  updateGuideProgress,
  renderLiveMeasurePreview,
} from '../../ui/guideView.js';
import { renderFreeGuideList } from '../../ui/freeGuideView.js';
import { renderProGuideView } from '../../ui/proGuideView.js';
import { renderFocusedProWallView } from '../../ui/focusedProWallView.js';
import {
  activeSurveyProject,
  addSurveyProject,
  adjustFocusedProjectCount,
  applyInterventionPreset,
  beginSurveyProject,
  isRealSurveyProject,
  listSurveyProjects,
  PROJECT_KINDS,
  updateSurveyProject,
} from '../../domain/surveyProjects.js';
import { effectiveElectricalCount } from '../../domain/interventionChecklist.js';
import {
  walkProSequence,
  isProSequenceItemStepId,
  PRO_EXCLUDED_COUNT_KEYS,
  proFieldPositionForStep,
  wallForDetailStep,
} from '../../domain/proSequence.js';
import { t, tMeasureLabel, tAxisWord } from '../../domain/i18n.js';
import { systemText, uiText } from '../../domain/uiSystemText.js';
import { SURVEYOR_NAME_MAX, clampSurveyText } from '../../domain/textLimits.js';
import { allowsSignedMeasure, isCustomMeasureId } from '../../domain/measureIds.js';
import { naReasonNote } from '../../domain/measureField.js';
import {
  speechToReading,
  fillNextEmptyReading,
  clearLastFilledReading,
} from '../../domain/voiceInput.js';
import { formatGuidePerimeterHint } from '../../domain/perimeter.js';
import {
  hasVoiceCloudConsent,
  grantVoiceCloudConsent,
  parseTuyaBleCredentialsPaste,
  saveTuyaBleCredentials,
} from '../../domain/privacy.js';
import { bindReadingEvidence } from '../controllers/readingEvidence.js';
import { createLaserRemoteController } from '../controllers/laserRemoteController.js';
import { isBluetoothAvailable } from '../adapters/laserAdapter.js';
import { isLaserMeasureTargetActive } from '../../domain/laserReading.js';
import {
  ensureSettings,
  ensureScope,
  stepsForSession,
  measureStepsForSession,
  measureProgressForSession,
  readSettingsFromForm,
  adjacentCollectableMeasureId,
  resolveActiveGuideStep,
} from '../sessionHelpers.js';
import {
  isWakeLockPreferred,
  requestWakeLock,
  releaseWakeLock,
  playConfirmSound,
} from '../../domain/fieldPrefs.js';

/**
 * @param {import('./domShell.js').ShellApi} api
 */
export function createGuideHandlers(api) {
  const { $, store, guide, proSequence, intakeDraft, getSession, escapeHtml, fmt, fmtArea } = api;
  const laser = api.laser ?? api.ctx?.laser;

  function locale() {
    return ensureSettings(getSession()).settings.locale;
  }

  function displayReadingInWorkUnit(mm) {
    const s = ensureSettings(getSession());
    return formatWorkUnitInput(mm, {
      unit: s.settings.unit,
      locale: s.settings.locale,
    });
  }

  function renderFinalBox(entry) {
    const box = $('final-box');
    if (!box) return;
    // Válvula de escape do spread (F2.2): visível só com o ponto preso em
    // recoleta E leituras registradas (mediana/mínimo existem) — parse
    // inválido continua sem saída além de refazer.
    const acceptBtn = $('btn-accept-spread');
    acceptBtn?.classList.toggle(
      'hidden',
      !(entry && entry.status === 'recollect' && entry.medianMm != null && entry.minMm != null)
    );
    const expectedMeasureId = box.dataset.measureId || '';
    if (!entry || (expectedMeasureId && entry.id !== expectedMeasureId)) {
      box.classList.add('hidden');
      return;
    }
    box.classList.remove('hidden');
    const s = ensureSettings(getSession());
    const loc = s.settings.locale;
    if (entry.status === 'unmeasured') {
      box.classList.remove('absent-box');
      box.classList.add('recollect');
      box.innerHTML =
        '<div class="value">' +
        escapeHtml(systemText('NÃO MEDIDO', loc)) +
        '</div><p>' +
        escapeHtml(entry.unmeasuredReason || '') +
        '</p><p>' +
        escapeHtml(uiText('Evidência: ', 'Evidence: ', loc)) +
        escapeHtml(
          entry.evidenceRef ||
            uiText('Foto anexada nesta etapa', 'Photo attached to this step', loc)
        ) +
        '</p><p>' +
        escapeHtml(
          uiText(
            'Restrição registrada. A medida permanece pendente.',
            'Restriction recorded. The measurement remains pending.',
            loc
          )
        ) +
        '</p>';
      return;
    }
    if (entry.notApplicable || entry.status === 'absent') {
      box.classList.remove('recollect');
      box.classList.add('absent-box');
      const notes = entry.notes
        ? `<div style="margin-top:0.35rem"><strong>${escapeHtml(t('guide.final.notes', loc))}</strong> ${escapeHtml(entry.notes)}</div>`
        : '';
      box.innerHTML = `<div class="value">${escapeHtml(t('guide.final.absentTitle', loc))}</div>
      <div>${escapeHtml(t('guide.final.absentBody', loc))}</div>
      ${notes}`;
      return;
    }
    box.classList.remove('absent-box');
    const step = resolveActiveGuideStep(getSession(), store.getState().stepIndex);
    if (entry.needsRecollect || entry.asBuiltMm == null) {
      box.classList.add('recollect');
      const band =
        entry.minMm != null && entry.maxMm != null
          ? t('guide.final.interval', loc, {
              min: fmt(entry.minMm),
              max: fmt(entry.maxMm),
            })
          : '';
      const spatialRecollect =
        (entry.sampleMode || (step ? sampleModeForMeasureId(step.id) : 'repeat')) === 'spatial';
      const body = spatialRecollect
        ? t('guide.final.recollectSpatial', loc)
        : t('guide.final.recollectBody', loc, {
            tol: String(
              entry.acquisitionCriterion?.toleranceMm ??
                resolveSpreadToleranceMm(s.toleranceMm, entry.instrument)
            ),
          });
      box.innerHTML = `<div class="value">${escapeHtml(t('guide.final.recollectTitle', loc))}</div>
      <div>${escapeHtml(body)}${escapeHtml(band)}</div>`;
    } else {
      box.classList.remove('recollect');
      const method = entry.usedMedianForOutlier
        ? t('guide.final.methodMedian', loc)
        : t('guide.final.methodMean', loc);
      const labeled =
        step && step.kind === 'measure'
          ? formatLabeledMeasure(step.id, entry.asBuiltMm, s.settings, {
              face: entry.face,
              // MEASURE_ROLES é domain layer (PT-BR fixo); labelOverride
              // injeta a versão localizada de fora — achado médio #9 da
              // auditoria 2026-07-25.
              labelOverride: tMeasureLabel(step.id, getMeasureRole(step.id).label, loc),
              axisWord: tAxisWord(loc),
            })
          : fmt(entry.asBuiltMm);
      const spatialNote =
        (entry.sampleMode || (step ? sampleModeForMeasureId(step.id) : 'repeat')) === 'spatial' &&
        entry.spreadMm != null
          ? `<div>${escapeHtml(
              t('guide.final.spatialNote', loc, { spread: String(entry.spreadMm) })
            )}</div>`
          : '';
      box.innerHTML = `
      <div class="value">${escapeHtml(labeled)}</div>
      <div><strong>${escapeHtml(t('guide.final.asBuilt', loc))}</strong> ${escapeHtml(method)} → ${fmt(entry.asBuiltMm)}</div>
      <div>${escapeHtml(formatSafeReadingLine(entry, step?.id || '', getSession().settings, loc))}</div>
      <div><strong>${escapeHtml(t('guide.final.stats', loc))}</strong> ${escapeHtml(formatTripleStats(entry, s.settings))}</div>
      ${spatialNote}`;
    }
    if (entry.sampleMode !== 'spatial' && entry.spreadMm != null) {
      const tolerance =
        entry.acquisitionCriterion?.toleranceMm ??
        resolveSpreadToleranceMm(s.toleranceMm, entry.instrument);
      const acquisition = t('review.acquisition', loc, {
        tol: String(tolerance),
        instrument: uiText(
          entry.instrument === 'tape' ? 'trena' : 'instrumento registrado',
          entry.instrument === 'tape' ? 'tape measure' : 'recorded instrument',
          loc
        ),
      });
      const verification = t('review.legacyCriterion', loc, {
        tol: String(LEGACY_REPEAT_CRITERION_MM),
      });
      const criteriaTip = infoTipPair(
        `info-final-criteria-${step?.id || 'cur'}`,
        t('review.criteria', loc),
        `${escapeHtml(acquisition)}<br>${escapeHtml(verification)}`
      );
      box.innerHTML += `<div class="label-with-info final-criteria-row"><span>${escapeHtml(t('review.criteria', loc))}</span>${criteriaTip.btn}</div>${criteriaTip.panel}`;
      if (entry.spreadMm > LEGACY_REPEAT_CRITERION_MM)
        box.innerHTML += `<p class="help-rule" role="status">${escapeHtml(t('review.repeatFail', loc, { spread: String(entry.spreadMm) }))}</p>`;
      wireInfoTips(box);
    }
  }

  function renderGuideStep() {
    guide.restoreStepIndex();
    if (isFreeListMenuShowing()) {
      renderGuidePanel();
      return;
    }
    clearPartialReadingWarning();
    pendingVoiceHit = null;
    showVoiceConfirmUi(false);
    const session = getSession();
    // Modo Profissional nunca teve "ponto N de M" com sentido (a lista não
    // é sequencial nem tem tamanho fixo) — computado ANTES de renderGuideStage
    // pra usar session.currentStepId já correto (setado por quem navegou
    // até aqui, mesma premissa de hideStepNav abaixo).
    const roomWalk = activeSurveyProject(session).kind === 'room';
    const proQueue = store.getState().proActiveCreationQueue;
    const proFieldPosition =
      roomWalk && session.currentStepId
        ? proFieldPositionForStep(session, session.currentStepId)
        : null;
    const proActiveChain =
      roomWalk && Array.isArray(proQueue) && proQueue[0] === session.currentStepId;
    const out = renderGuideStage({
      $,
      session,
      setSession: (s) => store.setState({ session: s }),
      stepIndex: store.getState().stepIndex,
      setStepIndex: (n) => store.setState({ stepIndex: n }),
      fmt,
      escapeHtml,
      displayReadingInWorkUnit,
      // Achado #3 da auditoria de fluidez: a faixa numerada 1..N (step-nav)
      // é outro "pular pra qualquer medida" — mostrá-la também quando a
      // etapa foi aberta pela Lista livre duplica a navegação que o usuário
      // acabou de usar. Some nesses casos; no Guiado continua normal. Modo
      // Profissional entra aqui também (achado P0-4 da auditoria de UX): as
      // faixas do catálogo estático não fazem sentido pra sequência livre.
      hideStepNav: true,
      proFieldPosition,
      proActiveChain,
      proNextFieldTitle:
        proActiveChain && proQueue.length > 1
          ? stepsForSession(session).find((step) => step.id === proQueue[1])?.title || null
          : null,
      steps: () => stepsForSession(getSession()),
      measureSteps: () => measureStepsForSession(getSession()),
      measureProgress: () => measureProgressForSession(getSession()),
      ensureSettings: () => ensureSettings(getSession()),
      ensureScope: () => ensureScope(getSession()),
      persist: () => api.persist(),
      persistCurrentStepFromIndex: () => guide.persistCurrentStep(),
      spreadToleranceMm: (instrument) =>
        resolveSpreadToleranceMm(getSession().toleranceMm, instrument),
      setStageVisibility: () => api.setStageVisibility(),
      renderFinalBox,
      renderStepAttachments: (id) => api.renderStepAttachments(id),
      renderSessionPhotoStrips: () => api.renderSessionPhotoStrips(),
      renderSurveySketch: (...args) => api.renderSurveySketch(...args),
      clampCurrentStepId,
      setCurrentStepId,
      canContinueSurvey,
      displayMeasureTitle,
      onPositionReferenceChange: (id, reference, anchor) => {
        if (api.allowSurveyEdit?.() === false) return;
        const previous = getSession();
        proSequence.onPositionReferenceChange(id, reference, anchor);
        if (getSession() !== previous) clearReadingDraft();
        renderGuideStep();
      },
      renderGuideStep,
      prepareLeaveMeasure,
    });
    store.setState({ session: out.session, stepIndex: out.stepIndex });
    const frozen = getSession().documentStatus === 'frozen';
    for (const id of ['r1', 'r2', 'r3', 'design-mm', 'measure-notes', 'free-notes']) {
      const input = /** @type {HTMLInputElement|HTMLTextAreaElement|null} */ ($(id));
      if (input) input.readOnly = frozen;
    }
    restoreReadingDraft();
    // Achado #4 da auditoria de fluidez: fica AQUI (depois do render acima),
    // não em renderGuidePanel() — onNextDom/onPrevDom chamam
    // renderGuideStep() direto, sem passar por renderGuidePanel(), então
    // store.getState().stepIndex só fica correto depois que
    // renderGuideStage já rodou (ela recalcula a partir de currentStepId).
    // Fase 1 UI: btn-next NÃO vira mais "Ir à revisão" no último passo
    // (fica desabilitado). Por isso #btn-to-review tem de permanecer
    // visível no Guiado — escondê-lo na última etapa deixava o usuário
    // sem caminho para a revisão. No Modo Livre (lista) o botão já é
    // forçado visível em renderGuidePanel().
    $('btn-to-review')?.classList.remove('hidden');
    const hint = $('guide-perimeter-hint');
    if (hint) {
      const card = formatGuidePerimeterHint(getSession());
      hint.classList.toggle('hidden', !card.show);
      hint.className = `alert${card.ok ? ' success' : ' warn'}${card.show ? '' : ' hidden'}`;
      hint.textContent = card.show ? card.text : '';
    }
    pinCollectField();
    refreshLaserReadingAvailability();
  }

  /**
   * Última tela de coleta aberta — evita puxar o scroll no meio
   * da digitação quando o painel só re-renderiza o mesmo passo.
   * @type {string}
   */
  let lastCollectPinKey = '';
  let voiceContextRevision = 0;
  /** @type {any} */
  let activeVoiceRecognition = null;
  const collectionKey = () => {
    const state = store.getState(),
      session = state.session;
    return [
      session.id,
      session.stage,
      session.guideViewMode,
      state.guideListSubview,
      session.currentStepId,
    ].join('|');
  };

  /** Entrada no topo em cada transição, sem abrir o teclado ao navegar. */
  function pinCollectField() {
    const session = getSession();
    const pending = store.getState().proPendingAction;
    const subview = store.getState().guideListSubview === 'form' ? 'form' : 'menu';
    const step = resolveActiveGuideStep(session, store.getState().stepIndex);
    const pinKey = [
      session.id,
      session.stage,
      session.guideViewMode,
      subview,
      pending
        ? pending.kind === 'turn'
          ? `turn:${pending.wallItemId}`
          : pending.kind === 'hostWall'
            ? `host:${pending.typeId}`
            : pending.kind
        : '',
      step?.id || '',
    ].join('|');
    if (pinKey === lastCollectPinKey) return;
    lastCollectPinKey = pinKey;

    const panel = $('panel-guide');
    const collecting = !isFreeListMenuShowing();
    panel?.classList.toggle('is-collecting', collecting);

    if (panel && !panel.classList.contains('hidden')) {
      panel.setAttribute('tabindex', '-1');
      const focusTarget = collecting ? panel : $('pro-picker-heading') || panel;
      focusTarget.setAttribute('tabindex', '-1');
      focusTarget.focus({ preventScroll: true });
      api.scrollToTop();
    }
  }

  /**
   * Barra de polegar só com formulário de **medida** visível (wizard ou
   * lista+form). No menu da Lista livre (showList) fica escondida — senão
   * Confirmar/‹/› gravam/avançam com o form oculto (achado skeptic Fase 2/3).
   * @param {boolean} show
   */
  function setFieldActionBarVisible(show) {
    const fieldBar = $('field-action-bar');
    if (!fieldBar) return;
    fieldBar.classList.toggle('hidden', !show);
    if (show) fieldBar.removeAttribute('hidden');
    else fieldBar.setAttribute('hidden', '');
  }

  /**
   * true quando a UI está na lista livre (menu), sem formulário de etapa.
   */
  function isFreeListMenuShowing() {
    return store.getState().guideListSubview !== 'form';
  }

  /**
   * Painel da coleta. O cômodo usa o percurso profissional mais os pontos
   * que não são parede/vão. A parede avulsa usa a vista do trecho. Nicho,
   * pia, cortina e persiana usam a lista de três leituras do próprio projeto.
   * Não há seletor de modo.
   */
  function renderGuidePanel() {
    guide.restoreStepIndex();
    const session = getSession();
    const kind = activeSurveyProject(session).kind;
    const focusedWall = kind === 'wall';
    const catalogFocus = kind !== 'room' && kind !== 'wall';
    const subview = store.getState().guideListSubview === 'form' ? 'form' : 'menu';
    const showRoom = kind === 'room' && subview === 'menu';
    const showWall = focusedWall && subview === 'menu';
    const showCatalog = catalogFocus && subview === 'menu';
    const showMenu = showRoom || showWall || showCatalog;
    const inForm = subview === 'form';
    const inRoomForm = kind === 'room' && inForm;
    const inWallForm = focusedWall && inForm;

    // O cômodo mostra a lista não-posicional junto do percurso. Parede
    // avulsa e projeto focado não montam o perímetro do ambiente.
    $('pro-other-measures-heading')?.classList.toggle('hidden', !showRoom);
    $('free-guide-prerequisites')?.classList.toggle('hidden', !(showRoom || showCatalog));
    $('free-guide-list')?.classList.toggle('hidden', !(showRoom || showCatalog));
    $('pro-guide-view')?.classList.toggle('hidden', !(showRoom || showWall));
    $('guide-step-view')?.classList.toggle('hidden', showMenu);

    // Barra fixa do Modo Profissional (#pro-action-bar) — só aparece no
    // menu do builder e nunca junto de um picker aberto (a única ação
    // válida ali é responder o picker) nem junto de #field-action-bar
    // (achado P0-1 da auditoria de UX: os 3 botões viviam dentro do fluxo
    // normal, a até 4 telas de rolagem com a timeline cheia).
    const pendingAction = showRoom ? store.getState().proPendingAction : null;
    $('panel-guide')?.classList.toggle('pro-wall-context', showRoom && Boolean(pendingAction));
    const showProActionBar = showRoom && !pendingAction;
    const proActionBar = $('pro-action-bar');
    proActionBar?.classList.toggle('hidden', !showProActionBar);
    if (showProActionBar) {
      const wallCount = (session.proSequence || []).filter((it) => it.kind === 'wall').length;
      const addWallBtn = /** @type {HTMLButtonElement|null} */ ($('pro-btn-add-wall'));
      if (addWallBtn) {
        addWallBtn.textContent = wallCount === 0 ? '+ Primeira parede' : '+ Próxima parede';
      }
      const addOpeningBtn = /** @type {HTMLButtonElement|null} */ ($('pro-btn-add-opening'));
      if (addOpeningBtn) addOpeningBtn.disabled = wallCount === 0;
      const finished = Boolean(session.proSequenceClosed || session.proSequenceOpen);
      const toggleCloseBtn = /** @type {HTMLButtonElement|null} */ ($('pro-btn-toggle-close'));
      if (toggleCloseBtn) {
        toggleCloseBtn.disabled = finished ? false : wallCount < 3;
        toggleCloseBtn.textContent = session.proSequenceClosed
          ? 'Reabrir perímetro'
          : session.proSequenceOpen
            ? 'Continuar percurso'
            : 'Fechar perímetro';
      }
      const finishOpenBtn = /** @type {HTMLButtonElement|null} */ ($('pro-btn-finish-open'));
      if (finishOpenBtn) {
        finishOpenBtn.classList.toggle('hidden', finished);
        finishOpenBtn.disabled = wallCount < 2;
      }
    }

    // #guide-progress fica FORA do wrapper que alterna lista/formulário
    // (visível nos dois), mas só renderGuideStage() (rodada abaixo, quando
    // nem lista nem pro) atualizava a barra — abrir a sessão já em Lista
    // livre deixava "Medidas aceitas: 0/0" travado. Atualiza aqui incondicional.
    const { done, total, measured, na, recollect, extraDone, projectObjective } =
      measureProgressForSession(session);
    updateGuideProgress($, {
      done,
      total,
      measured,
      na,
      recollect,
      extraDone,
      projectObjective,
      profileId: ensureScope(session).surveyScope.profileId,
      locale: ensureSettings(session).settings.locale,
    });

    // Achado #2 da auditoria de fluidez: Anterior/Próxima ficavam visíveis e
    // clicáveis por baixo da lista (não só quando um formulário estava
    // aberto pela lista) — tocar neles mudava a etapa atual sem nada
    // aparecer na tela. Escondidos em QUALQUER sub-tela do modo Lista
    // livre/Profissional, não só na de formulário — nos dois não existe
    // "próxima etapa" linear que faça sentido.
    $('btn-prev')?.classList.add('hidden');
    $('btn-next')?.classList.add('hidden');
    // Chevrons do percurso e da parede avulsa não existem. No projeto
    // focado (nicho, pia, cortina, persiana) a lista ainda avança o campo.
    const hideFieldChevrons = kind === 'room' || kind === 'wall';
    $('btn-field-prev')?.classList.toggle('hidden', hideFieldChevrons);
    $('btn-field-next')?.classList.toggle('hidden', hideFieldChevrons);
    const backBtn = $('btn-back-to-list');
    const topBackBtn = $('btn-step-top-back');
    backBtn?.classList.toggle('hidden', !inForm);
    topBackBtn?.classList.toggle('hidden', !inForm);
    const ownerWall = inRoomForm ? proWallForMeasure(session, session.currentStepId) : null;
    const isEn = locale() === 'en-US';
    const backText = ownerWall
      ? (isEn ? '←\u00A0Back to Wall ' : '←\u00A0Voltar à Parede ') + ownerWall.order
      : inWallForm
        ? isEn
          ? '←\u00A0Back to wall'
          : '←\u00A0Voltar à parede'
        : inRoomForm
          ? isEn
            ? '←\u00A0Back to sequence'
            : '←\u00A0Voltar à sequência'
          : isEn
            ? '←\u00A0Back to list'
            : '←\u00A0Voltar à lista';
    if (backBtn) backBtn.textContent = backText;
    if (topBackBtn) topBackBtn.textContent = backText;
    const currentForExtra = resolveActiveGuideStep(session, store.getState().stepIndex);
    const wallExtra = currentForExtra ? wallForDetailStep(session, currentForExtra.id) : null;
    $('btn-remove-wall-extra')?.classList.toggle('hidden', !(inRoomForm && wallExtra));
    const advanceBtn = /** @type {HTMLButtonElement|null} */ ($('btn-advance-sequence'));
    advanceBtn?.classList.toggle('hidden', !inForm);
    if (advanceBtn && inForm) {
      const loc = locale();
      advanceBtn.textContent = inRoomForm
        ? t('guide.nav.advanceSequence', loc)
        : t('guide.nav.advanceList', loc);
      const current = resolveActiveGuideStep(session, store.getState().stepIndex);
      const nextId = current ? adjacentCollectableMeasureId(session, current.id, 1) : null;
      advanceBtn.disabled = !nextId;
    }

    // Na lista (menu), "Ir à revisão" é sempre a única saída visível — o
    // cálculo de "última etapa do Guiado" (achado #4) fica em
    // renderGuideStep(), chamado abaixo no branch de formulário, que roda
    // de novo com o stepIndex já correto.
    if (showMenu) $('btn-to-review')?.classList.remove('hidden');

    function onAdjustFocusedCountDom(family, delta) {
      const prev = getSession();
      const next = adjustFocusedProjectCount(prev, family, delta);
      if (next === prev) return;
      store.setState({ session: next });
      if (api.persist()?.ok === false) {
        store.setState({ session: prev });
        showStorageFailedMsg();
        return;
      }
      api.renderSurveyProjects?.();
      api.updateAppChrome?.();
      renderGuidePanel();
    }

    if (showCatalog) {
      setFieldActionBarVisible(false);
      const activeProj = activeSurveyProject(session);
      renderFreeGuideList({
        $,
        session,
        steps: () => stepsForSession(getSession()),
        measureSteps: () => measureStepsForSession(getSession()),
        fmt,
        escapeHtml,
        onOpenStep: onOpenStepFromList,
        listAddable: () => listAddableElements(ensureScope(getSession()).surveyScope),
        onAddElement: onAddElementDom,
        focusedProjectCounts: {
          supportsElectrical: activeProj.kind === 'niche',
          electricalCount: effectiveElectricalCount(activeProj),
          obstacleCount: activeProj.obstacleCount,
          openingCount: activeProj.openingCount,
        },
        onAdjustProjectCount: onAdjustFocusedCountDom,
      });
    } else if (showWall) {
      setFieldActionBarVisible(false);
      renderFocusedProWallView({
        $,
        session,
        escapeHtml,
        fmt,
        onOpenMeasure: onOpenStepFromList,
        onReview: goToReviewDom,
        onApplyPreset: (presetId) => {
          const prev = getSession();
          const next = applyInterventionPreset(prev, presetId);
          if (next === prev) return;
          store.setState({ session: next });
          if (api.persist()?.ok === false) {
            store.setState({ session: prev });
            showStorageFailedMsg();
            return;
          }
          api.renderSurveyProjects?.();
          api.updateAppChrome?.();
          renderGuidePanel();
        },
        onAdjustCount: onAdjustFocusedCountDom,
        onOpenScope: () => openIntakeField('lev-placement'),
      });
    } else if (showRoom) {
      setFieldActionBarVisible(false);
      renderFreeGuideList({
        $,
        session,
        steps: () => stepsForSession(getSession()).filter((s) => !isProSequenceItemStepId(s.id)),
        measureSteps: () =>
          measureStepsForSession(getSession()).filter((s) => !isProSequenceItemStepId(s.id)),
        fmt,
        escapeHtml,
        onOpenStep: onOpenStepFromList,
        listAddable: () =>
          listAddableElements(ensureScope(getSession()).surveyScope).filter(
            (item) => !PRO_EXCLUDED_COUNT_KEYS.includes(item.countKey)
          ),
        onAddElement: onAddElementDom,
        proMode: true,
      });
      renderProGuideView({
        $,
        session,
        escapeHtml,
        fmt,
        fmtArea,
        pendingAction,
        walk: walkProSequence(session),
        onAddWall: onProAddWallDom,
        onInsertWallAfter: onProInsertWallAfterDom,
        onAddOpeningStart: onProAddOpeningStartDom,
        onOpeningTypeChosen: onProOpeningTypeChosenDom,
        onCancelPendingAction: onProCancelPendingActionDom,
        onHostWallChosen: onProHostWallChosenDom,
        onOpeningOnWall: onProHostWallChosenDom,
        onTurnChosen: onProTurnChosenDom,
        onEditTurn: onProEditTurnDom,
        onToggleWallDetail: onProToggleWallDetailDom,
        onRemoveOpening: onProRemoveOpeningDom,
        onUndoLast: onProUndoLastDom,
        onCloseSequence: onProCloseSequenceDom,
        onReopenSequence: onProReopenSequenceDom,
        onFinishOpen: onProFinishOpenDom,
        onEditField: (id) => {
          proSequence.onEditField(id);
          renderGuidePanel();
        },
        onReview: goToReviewDom,
        onSinkAction: (id, action, kind, value) => {
          if (api.allowSurveyEdit?.() === false) return;
          proSequence.onSinkAction(id, action, kind, value);
          renderGuidePanel();
        },
        onMeasureElementSize: (id) => {
          if (api.allowSurveyEdit?.() === false) return;
          proSequence.onMeasureElementSize(id);
          renderGuidePanel();
        },
        onAdoptFrontLeft: (id, detail) => {
          if (api.allowSurveyEdit?.() === false) return;
          proSequence.onAdoptFrontLeft(id, detail);
          renderGuidePanel();
        },
        onStartPosition: (id, detail) => {
          if (api.allowSurveyEdit?.() === false) return;
          proSequence.onStartPosition(id, detail);
          renderGuidePanel();
        },
        onResumeElement: (id) => {
          proSequence.onResumeElement(id);
          renderGuidePanel();
        },
        onMeasureWindowTopGap: (id) => {
          proSequence.onMeasureWindowTopGap(id);
          renderGuidePanel();
        },
        steps: stepsForSession(session),
      });
    } else {
      renderGuideStep();
    }
    pinCollectField();
    api.syncHashFromState?.();
  }

  function onOpenStepFromList(stepId) {
    if (prepareLeaveMeasure().blocked) return;
    const r = guide.openGuideAtStepId(stepId);
    if (r?.reason === 'storage_failed') {
      showStorageFailedMsg();
      return;
    }
    if (r.ok) {
      renderGuidePanel();
    }
  }

  /**
   * Abre o Escopo e foca o campo da conferência (tipo, piso, notas, fotos).
   * @param {string} fieldId
   */
  function focusIntakeField(fieldId) {
    if (!fieldId) return;
    const el = $(fieldId);
    if (!el) return;
    let node = /** @type {HTMLElement|null} */ (el);
    while (node) {
      if (node.tagName === 'DETAILS') /** @type {HTMLDetailsElement} */ (node).open = true;
      node = node.parentElement;
    }
    if (typeof el.focus === 'function') el.focus();
    if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center' });
  }

  /**
   * @param {string} fieldId
   */
  function openIntakeField(fieldId) {
    if (!fieldId) return;
    backToIntakeDom();
    if (getSession().stage !== 'intake') return;
    focusIntakeField(fieldId);
  }

  // --- Modo Profissional: handlers DOM finos sobre proSequenceController ---
  // Cada um só chama o controller (que já persiste/atualiza a store) e
  // re-renderiza; nenhuma lógica de domínio mora aqui.

  function onProAddWallDom() {
    if (api.allowSurveyEdit?.() === false) return;
    proSequence.onAddWall();
    renderGuidePanel();
  }

  /** @param {string} afterWallId */
  function onProInsertWallAfterDom(afterWallId) {
    if (api.allowSurveyEdit?.() === false) return;
    proSequence.onInsertWallAfter(afterWallId);
    renderGuidePanel();
  }

  function onProAddOpeningStartDom() {
    if (api.allowSurveyEdit?.() === false) return;
    proSequence.onAddOpeningStart();
    renderGuidePanel();
  }

  /** @param {string} typeId */
  function onProOpeningTypeChosenDom(typeId) {
    proSequence.onOpeningTypeChosen(typeId);
    renderGuidePanel();
  }

  function onProCancelPendingActionDom() {
    proSequence.onCancelPendingAction();
    renderGuidePanel();
  }

  /**
   * @param {string} typeId
   * @param {string} hostWallId
   */
  function onProHostWallChosenDom(typeId, hostWallId) {
    if (api.allowSurveyEdit?.() === false) return;
    proSequence.onHostWallChosen(typeId, hostWallId);
    renderGuidePanel();
  }

  /**
   * @param {string} wallItemId
   * @param {number} turnDeg
   * @param {'left'|'right'} turnDirection
   */
  function onProTurnChosenDom(wallItemId, turnDeg, turnDirection) {
    if (api.allowSurveyEdit?.() === false) return;
    proSequence.onTurnChosen(wallItemId, turnDeg, turnDirection);
    renderGuidePanel();
  }

  /** @param {string} wallItemId */
  function onProEditTurnDom(wallItemId) {
    store.setState({ proPendingAction: { kind: 'turn', wallItemId } });
    renderGuidePanel();
  }

  /**
   * @param {string} wallItemId
   * @param {'height'|'ceilingDrop'|'plumb'|'baseboard'} detail
   * @param {boolean} enabled
   */
  function onProToggleWallDetailDom(wallItemId, detail, enabled) {
    if (api.allowSurveyEdit?.() === false) return;
    proSequence.onToggleWallDetail(wallItemId, detail, enabled);
    renderGuidePanel();
  }

  /** @param {string} openingId */
  function onProRemoveOpeningDom(openingId) {
    if (api.allowSurveyEdit?.() === false) return;
    proSequence.onRemoveOpening(openingId);
    renderGuidePanel();
  }

  function onProUndoLastDom() {
    if (api.allowSurveyEdit?.() === false) return;
    proSequence.onUndoLast();
    renderGuidePanel();
  }

  function onProCloseSequenceDom() {
    if (api.allowSurveyEdit?.() === false) return;
    proSequence.onCloseSequence();
    renderGuidePanel();
  }

  function onProReopenSequenceDom() {
    if (api.allowSurveyEdit?.() === false) return;
    proSequence.onReopenSequence();
    renderGuidePanel();
  }

  /**
   * Um único botão estático (#pro-btn-toggle-close, em #pro-action-bar)
   * cobre as duas ações — o texto/estado já é sincronizado em
   * renderGuidePanel() a partir de session.proSequenceClosed.
   */
  function onProFinishOpenDom() {
    if (api.allowSurveyEdit?.() === false) return;
    proSequence.onFinishOpen();
    renderGuidePanel();
  }

  function onProToggleCloseDom() {
    const session = getSession();
    if (session.proSequenceClosed || session.proSequenceOpen) onProReopenSequenceDom();
    else onProCloseSequenceDom();
  }

  /**
   * Id da primeira etapa da instância recém-criada (ex.: "Janela 2 —
   * largura...") dentro do catálogo já filtrado pelo escopo ATUALIZADO —
   * usa parseCountableStep (mesmo parser que isStepActive já usa) em vez de
   * tentar reconstruir o id à mão, então funciona igual para qualquer tipo
   * contável sem precisar conhecer o padrão de sufixos de cada um.
   * @param {import('../../domain/session.js').Session} session
   * @param {string} countKey
   * @param {number} instance
   * @returns {string|null}
   */
  function firstStepIdForAddedInstance(session, countKey, instance) {
    const steps = stepsForSession(session);
    const found = steps.find((s) => {
      const parsed = parseCountableStep(s.id);
      return parsed && parsed.kind === countKey && parsed.instance === instance;
    });
    return found ? found.id : null;
  }

  /**
   * "+ Adicionar elemento" da Lista livre (F1.b,
   * PLANO-EVOLUCAO-PLANEJAMENTO.md): liga o módulo se preciso, soma 1
   * à quantidade ativa, e pula direto para o formulário da nova instância —
   * o usuário decide o que medir olhando o cômodo, sem voltar ao intake.
   * @param {string} countKey
   */
  function onAddElementDom(countKey) {
    if (api.allowSurveyEdit?.() === false) return;
    const before = getSession();
    // Perfis podem disponibilizar uma primeira instância (ex.: uma mesa),
    // mas disponibilizar não é o mesmo que o usuário ter pedido a medição.
    // No primeiro toque, abra essa instância. Só os toques seguintes somam
    // uma nova, evitando que "adicionar mesa" abra Mesa 2.
    if (!hasOptedIntoSurveyKind(before, countKey)) {
      let session = optIntoSurveyKind(before, countKey);
      if (!firstStepIdForAddedInstance(session, countKey, 1))
        session = addElementInstance(session, countKey).session;
      store.setState({ session });
      const stepId = firstStepIdForAddedInstance(session, countKey, 1);
      if (stepId) {
        const r = guide.openGuideAtStepId(stepId);
        if (r?.reason === 'storage_failed') {
          showStorageFailedMsg();
          return;
        }
        if (r.ok) {
          renderGuidePanel();
          return;
        }
      }
      api.persist();
      renderGuidePanel();
      return;
    }
    const result = addElementInstance(before, countKey);
    if (result.atMax || result.addedInstance == null) return;
    store.setState({ session: result.session });
    const stepId = firstStepIdForAddedInstance(result.session, countKey, result.addedInstance);
    if (!stepId) {
      api.persist();
      renderGuidePanel();
      return;
    }
    const r = guide.openGuideAtStepId(stepId);
    if (r?.reason === 'storage_failed') {
      showStorageFailedMsg();
      return;
    }
    if (r.ok) {
      renderGuidePanel();
    }
  }

  function onRemoveWallExtraDom() {
    if (api.allowSurveyEdit?.() === false) return;
    const session = getSession();
    const current = resolveActiveGuideStep(session, store.getState().stepIndex);
    const extra = current ? wallForDetailStep(session, current.id) : null;
    if (!extra) return;
    proSequence.onToggleWallDetail(extra.wall.id, extra.detail, false);
    renderGuidePanel();
  }

  function onBackToListDom() {
    // Mesma proteção do onNextDom (achado #10 + revisão adversarial): sem
    // isto, "Voltar à lista" com leituras digitadas mas não salvas perdia
    // esse dado em silêncio — mesmo risco de "Próxima etapa", só que sem
    // aviso nenhum antes desta correção.
    if (prepareLeaveMeasure().blocked) return;
    const session = getSession();
    const wall =
      activeSurveyProject(session).kind === 'room'
        ? proWallForMeasure(session, session.currentStepId)
        : null;
    store.setState({
      guideListSubview: 'menu',
      proActiveCreationQueue: null,
      proPendingAction: wall ? { kind: 'turn', wallItemId: wall.id } : null,
    });
    renderGuidePanel();
  }

  function onSaveMeasureDom() {
    if (api.allowSurveyEdit?.() === false) return { ok: false, reason: 'storage_failed' };
    // injeta instrumento selecionado no save via notes/opts — controller
    // já lê face; instrument é grampado pós-save se necessário.
    const r = guide.onSaveMeasure();
    const msg = $('measure-msg');
    const loc = locale();
    if (r.reason === 'missing_custom_label' && msg) {
      msg.className = 'alert warn';
      msg.textContent = t('guide.msg.missingCustomLabel', loc);
      msg.classList.remove('hidden');
      return r;
    }
    if (r.reason === 'missing_function' && msg) {
      msg.className = 'alert warn';
      msg.textContent =
        'Registre a função conhecida ou marque não identificada. Não invente a função.';
      msg.classList.remove('hidden');
      return r;
    }
    if (r.pointFunction && msg) {
      msg.className = 'alert success';
      msg.textContent =
        r.pointFunction === 'unidentified'
          ? 'Função registrada como não identificada.'
          : `Função registrada: ${r.pointFunction}.`;
      msg.classList.remove('hidden');
      renderFinalBox(r.entry);
      renderGuideStep();
      return r;
    }
    if (r.reason === 'storage_failed') {
      if (msg) {
        msg.className = 'alert error';
        msg.textContent =
          'Não foi possível gravar. Mantenha esta tela aberta e tente novamente ou exporte um backup.';
        msg.classList.remove('hidden');
      }
      return r;
    }
    // Persiste chip de instrumento no entry
    if (r.ok !== false && r.stepId) {
      const pressed = document.querySelector('.instrument-chip[aria-pressed="true"]');
      const inst = pressed?.getAttribute('data-instrument') || null;
      if (inst) {
        store.setState({
          session: setMeasureInstrument(getSession(), r.stepId, inst),
        });
        api.persist();
      }
    }
    if (r.entry) renderFinalBox(r.entry);
    if (msg && r.result) {
      const hasWarnings = Array.isArray(r.warnings) && r.warnings.length > 0;
      if (r.result.ok && !hasWarnings && r.entry) {
        msg.textContent = '';
        msg.classList.add('hidden');
      } else {
        const resolvedSafeMm =
          (r.entry ? effectiveSafeMm(r.entry, r.stepId || '') : null) ?? r.result.safeMm ?? 0;
        let text = r.result.ok
          ? t('guide.msg.asBuiltOk', loc, {
              asBuilt: fmt(r.result.asBuiltMm),
              safe: formatLinear(resolvedSafeMm, {
                ...getSession().settings,
                applyPrecision: false,
              }),
            })
          : r.result.reason || t('guide.msg.recollectNeeded', loc);
        if (hasWarnings) text += ' ' + r.warnings.join(' ');
        msg.className = r.result.ok && !hasWarnings ? 'alert success' : 'alert warn';
        msg.textContent = text;
        msg.classList.remove('hidden');
      }
    }
    // feedback tátil + sonoro best-effort (campo: olho no laser, não na tela)
    try {
      if (r.result?.ok && typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(30);
      }
      if (r.result?.ok) playConfirmSound();
    } catch {
      /* ignore */
    }
    renderGuideStep();
    return r;
  }

  /**
   * Aceitar o ponto preso em recoleta por spread alto (F2.2): grava mediana
   * como as-built + mínimo como seguro, com a ressalva spreadAccepted que a
   * revisão e os exports mostram. Texto literal pt-BR (regra do projeto:
   * sem chave de i18n nova).
   */
  function onAcceptSpreadDom() {
    if (api.allowSurveyEdit?.() === false) return;
    // O aceite age sobre o que está GRAVADO (mediana/mínimo da entry). Se o
    // usuário corrigiu um campo na tela e clicou "Aceitar" direto, aceitar a
    // leitura antiga seria gravar um número que ele acabou de descartar —
    // então salva primeiro e aceita o resultado novo (achado da revisão
    // adversarial 2026-08-05). Se o save já resolver o spread, nem há o que
    // aceitar e o botão some no render.
    const saved = autoSaveCurrentMeasureIfNeeded();
    if (saved.blocked) return { ok: false, reason: 'missing_custom_label' };
    const r = guide.onAcceptSpread();
    const msg = $('measure-msg');
    if (!r.ok) {
      if (r.reason === 'storage_failed') {
        showStorageFailedMsg();
        return r;
      }
      if (msg && r.reason === 'no_readings') {
        msg.className = 'alert warn';
        msg.textContent = 'Sem 3 leituras válidas registradas — refaça as leituras primeiro.';
        msg.classList.remove('hidden');
      }
      return r;
    }
    if (r.entry) renderFinalBox(r.entry);
    if (msg && r.entry && r.entry.asBuiltMm != null && r.entry.safeMm != null) {
      msg.className = 'alert warn';
      msg.textContent =
        `A repetição variou ${r.entry.spreadMm ?? '—'} mm. Confira a referência do instrumento e repita entre os mesmos pontos. ` +
        `Exceção registrada (regra permanece fail, não pass). As-built = mediana (${fmt(r.entry.asBuiltMm)}); mínimo observado = ${formatLinear(r.entry.safeMm, { ...getSession().settings, applyPrecision: false })}.`;
      msg.classList.remove('hidden');
    }
    renderGuideStep();
    return r;
  }

  /** Web Speech API quando disponível (Chrome Android/desktop) — senão null. */
  function speechRecognitionCtor() {
    if (typeof window === 'undefined') return null;
    return (
      /** @type {any} */ (window).SpeechRecognition ||
      /** @type {any} */ (window).webkitSpeechRecognition ||
      null
    );
  }

  /**
   * Por que o microfone não vai funcionar NESTA página — checado antes de
   * chamar a API. Motivo: os portões abaixo devolvem todos o mesmo
   * `error: 'not-allowed'` no onerror, e a mensagem única mandava o usuário
   * mexer nas configurações do site em casos onde não havia nada lá para
   * mexer (achado de campo 2026-08-10: primeiro a Permissions-Policy do
   * servidor, depois a origem insegura pelo IP da LAN).
   * @returns {'insecure'|'policy'|null}
   */
  function voiceBlockedReason() {
    if (typeof window === 'undefined') return null;
    // Web Speech API exige contexto seguro: https:// ou localhost. Pelo IP
    // da rede local (http://192.168.x.x) o Chrome recusa mesmo com a
    // permissão já concedida — e sem prompt nenhum.
    if (window.isSecureContext === false) return 'insecure';
    const doc = /** @type {any} */ (globalThis).document;
    const policy = doc?.permissionsPolicy || doc?.featurePolicy;
    if (
      policy &&
      typeof policy.allowsFeature === 'function' &&
      !policy.allowsFeature('microphone')
    ) {
      return 'policy';
    }
    return null;
  }

  /** Texto por motivo — pt-BR literal, sem chave de i18n nova. */
  const VOICE_BLOCKED_MSG = {
    insecure:
      'Voz indisponível nesta URL: o Chrome só libera o microfone em origem segura (https:// ou localhost). Pelo IP da rede local não funciona — abra a URL https://…ts.net do `npm start` (Tailscale) ou localhost via adb reverse.',
    policy:
      'Microfone barrado pela política da própria página (Permissions-Policy). Se o servidor acabou de ser atualizado, reinicie-o — o header antigo fica no processo em memória.',
  };

  /**
   * O botão de voz só existe onde a API existe (Chrome desktop/Android hoje;
   * Safari/Firefox variam) — em vez de oferecer um botão que erra, ele
   * simplesmente não aparece. Chamado no wiring inicial do shell.
   *
   * Origem insegura NÃO esconde o botão: ali a API existe e o botão some
   * sem explicação nenhuma, deixando o usuário procurando o recurso. Melhor
   * ele clicar e receber o motivo exato (voiceBlockedReason).
   */
  function refreshVoiceReadingAvailability() {
    const btn = $('btn-voice-reading');
    if (!btn) return;
    btn.classList.toggle('hidden', !speechRecognitionCtor());
  }

  /**
   * Leitura por voz (F6 / roadmap item 7 — experimento): preenche a primeira
   * leitura vazia (r1..r3) com o que o microfone reconheceu, via
   * speechToReading (domain, delega em parseUserLinear — nada de parsing
   * novo). Em campo as duas mãos estão ocupadas (trena + celular); digitar 3
   * leituras é o gesto mais repetido do fluxo inteiro.
   */
  /** @type {{ mm: number, fieldText: string } | null} */
  let pendingVoiceHit = null;

  function showVoiceConfirmUi(on) {
    $('btn-voice-confirm')?.classList.toggle('hidden', !on);
    $('btn-voice-cancel')?.classList.toggle('hidden', !on);
  }

  function onVoiceCancelDom() {
    voiceContextRevision++;
    try {
      activeVoiceRecognition?.abort();
    } catch {
      /* Already stopped. */
    }
    activeVoiceRecognition = null;
    $('btn-voice-reading')?.setAttribute('aria-pressed', 'false');
    pendingVoiceHit = null;
    showVoiceConfirmUi(false);
    const msg = $('voice-reading-msg');
    if (msg) {
      msg.textContent = systemText('Leitura por voz cancelada — nada foi gravado.', locale());
      msg.classList.remove('hidden');
    }
  }

  function onVoiceConfirmDom() {
    const msg = $('voice-reading-msg');
    const hit = pendingVoiceHit;
    pendingVoiceHit = null;
    showVoiceConfirmUi(false);
    if (!hit) return;
    const filled = fillNextEmptyReading(
      {
        r1: /** @type {HTMLInputElement|null} */ ($('r1'))?.value,
        r2: /** @type {HTMLInputElement|null} */ ($('r2'))?.value,
        r3: /** @type {HTMLInputElement|null} */ ($('r3'))?.value,
      },
      hit.fieldText
    );
    if (!filled.ok) {
      if (msg) {
        msg.textContent = 'As 3 leituras já estão preenchidas — apague uma para refazer por voz.';
        msg.classList.remove('hidden');
      }
      return;
    }
    const el = /** @type {HTMLInputElement|null} */ ($(filled.filled));
    if (el) {
      el.value = filled[filled.filled];
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (msg) {
      msg.textContent = uiText(
        `Leitura confirmada: ${hit.fieldText} (${fmt(hit.mm)}).`,
        `Reading confirmed: ${hit.fieldText} (${fmt(hit.mm)}).`,
        locale()
      );
      msg.classList.remove('hidden');
    }
  }

  function onClearLastReadingDom() {
    const filled = clearLastFilledReading({
      r1: /** @type {HTMLInputElement|null} */ ($('r1'))?.value,
      r2: /** @type {HTMLInputElement|null} */ ($('r2'))?.value,
      r3: /** @type {HTMLInputElement|null} */ ($('r3'))?.value,
    });
    if (!filled.ok) return;
    for (const id of ['r1', 'r2', 'r3']) {
      const el = /** @type {HTMLInputElement|null} */ ($(id));
      if (el) el.value = filled[id];
    }
    $('r1')?.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function onVoiceReadingDom() {
    const key = collectionKey(),
      revision = ++voiceContextRevision;
    const current = () => collectionKey() === key && voiceContextRevision === revision;
    try {
      activeVoiceRecognition?.abort();
    } catch {
      /* Already stopped. */
    }
    pendingVoiceHit = null;
    showVoiceConfirmUi(false);
    const msg = $('voice-reading-msg');
    const showVoiceMsg = (text) => {
      if (!msg || !current()) return;
      msg.textContent = systemText(text, locale());
      msg.classList.remove('hidden');
    };
    const Ctor = speechRecognitionCtor();
    if (!Ctor) {
      showVoiceMsg('Reconhecimento de voz indisponível neste navegador.');
      return;
    }
    const blocked = voiceBlockedReason();
    if (blocked) {
      showVoiceMsg(VOICE_BLOCKED_MSG[blocked]);
      return;
    }
    const proceedWithMic = () => {
      let rec;
      try {
        rec = new Ctor();
      } catch {
        showVoiceMsg('Não foi possível iniciar o microfone.');
        return;
      }
      activeVoiceRecognition = rec;
      rec.lang = locale() === 'en-US' ? 'en-US' : 'pt-BR';
      rec.interimResults = false;
      rec.maxAlternatives = 3;
      const btn = $('btn-voice-reading');
      btn?.setAttribute('aria-pressed', 'true');
      const done = () => {
        if (current()) btn?.setAttribute('aria-pressed', 'false');
      };
      showVoiceMsg('Ouvindo… fale só o número (ex.: “dois mil seiscentos e cinquenta”).');
      rec.onend = () => done();
      rec.onerror = (/** @type {any} */ e) => {
        if (!current()) return;
        done();
        if (e?.error !== 'not-allowed') {
          showVoiceMsg('Não deu para ouvir — tente de novo.');
          return;
        }
        // Só sobra a permissão de verdade se nenhum portão da página explica
        // o not-allowed. No Android o culpado costuma ser o Chrome não ter
        // microfone no nível do sistema, não o site.
        const why = voiceBlockedReason();
        showVoiceMsg(
          why
            ? VOICE_BLOCKED_MSG[why]
            : 'Microfone negado: permita o microfone para este site (cadeado na barra de endereço) e confira se o próprio Chrome tem permissão de microfone nas configurações do Android.'
        );
      };
      rec.onresult = (/** @type {any} */ ev) => {
        if (!current()) return;
        done();
        const settings = ensureSettings(getSession()).settings;
        const first = ev?.results?.[0];
        /** @type {string[]} */
        const alts = [];
        for (let i = 0; first && i < first.length; i += 1) {
          const t = first[i]?.transcript;
          if (typeof t === 'string') alts.push(t);
        }
        // Em obra com ruído a 1ª hipótese do reconhecedor erra com frequência:
        // vale a primeira alternativa que dê uma medida interpretável.
        /** @type {{ ok: true, mm: number, fieldText: string }|null} */
        let hit = null;
        for (const t of alts) {
          const r = speechToReading(t, settings);
          if (r.ok) {
            hit = r;
            break;
          }
        }
        if (!hit) {
          showVoiceMsg(
            uiText(
              `Não entendi “${alts[0] || ''}” como medida — fale só o número.`,
              `Could not understand “${alts[0] || ''}” as a measure — say only the number.`,
              locale()
            )
          );
          return;
        }
        pendingVoiceHit = { mm: hit.mm, fieldText: hit.fieldText };
        showVoiceConfirmUi(true);
        showVoiceMsg(
          uiText(
            `Entendi ${fmt(hit.mm)} (${hit.fieldText}). Confirme para gravar na leitura vazia.`,
            `Recognized ${fmt(hit.mm)} (${hit.fieldText}). Confirm to fill the empty reading.`,
            locale()
          )
        );
      };
      try {
        rec.start();
      } catch {
        done();
        showVoiceMsg('Não foi possível iniciar o microfone.');
      }
    };
    if (!hasVoiceCloudConsent()) {
      return confirmThen(
        systemText(
          'O reconhecimento de voz do Chrome envia o áudio à nuvem Google. Continuar?',
          locale()
        ),
        (ok) => {
          if (!ok) {
            showVoiceMsg('Voz cancelada — o áudio não sai do aparelho sem este consentimento.');
            return;
          }
          if (!current()) return;
          grantVoiceCloudConsent();
          proceedWithMic();
        }
      );
    }
    proceedWithMic();
  }

  const LASER_INSECURE_MSG =
    'Trena BLE indisponível nesta URL: o Chrome só libera Web Bluetooth em origem segura (https:// ou localhost). Pelo IP da rede local não funciona — abra a URL https://…ts.net do `npm start` (Tailscale) ou localhost via adb reverse.';

  let laserBusy = false;
  let laserListening = false;
  let laserIntent = 0;
  /** @type {null | (() => void)} */
  let laserUnsub = null;
  /** @type {null | (() => void)} */
  let laserDisconnectUnsub = null;

  /** @type {null | (() => void)} */
  let laserStateUnsub = null;
  let remoteMessage = '';
  let remoteDraftKey = '';
  let remoteDraftRevision = 0;
  const watchedRemoteInputs = new WeakSet();
  function remoteLaserContext() {
    const session = getSession();
    const step = resolveActiveGuideStep(session, store.getState().stepIndex);
    const target = nextEmptyReadingInput();
    const referenceMode =
      /** @type {HTMLSelectElement|null} */ ($('laser-reference'))?.value || 'unknown';
    const physicalContextFingerprint = JSON.stringify({
      stage: session.stage,
      mode: session.guideViewMode,
      subview: store.getState().guideListSubview,
      step,
      entry: step?.id ? session.measures?.[step.id] : undefined,
      datum: session.datum,
      items: session.proSequence,
      settings: session.settings,
      face: /** @type {HTMLInputElement|null} */ ($('face-ext'))?.checked ? 'ext' : 'int',
      referenceMode,
      readings: ['r1', 'r2', 'r3'].map(
        (id) => /** @type {HTMLInputElement|null} */ ($(id))?.value || ''
      ),
    });
    const key = session.id + physicalContextFingerprint;
    if (remoteDraftKey !== key) {
      remoteDraftKey = key;
      remoteDraftRevision += 1;
    }
    const reason =
      !isMeasureFormActive() || step?.kind !== 'measure'
        ? 'Abra uma etapa de medida para usar a trena.'
        : allowsSignedMeasure(step.id)
          ? 'Esta medida exige diferença entre referências; informe a leitura no campo.'
          : !target
            ? '3/3 preenchidas. Confirme a etapa ou limpe a leitura que deseja refazer.'
            : !['rear', 'front', 'tripod'].includes(referenceMode)
              ? 'Confira e selecione a referência no visor da trena.'
              : null;
    return {
      sessionId: session.id,
      measureId: step?.id,
      slot: target ? 'reading' + target.id.slice(1) : null,
      inputId: target?.id,
      draftRevisionId: 'draft_' + remoteDraftRevision,
      physicalContextFingerprint,
      connectionEpoch: laser?.getDeviceState?.().connectionEpoch,
      reference: {
        mode: referenceMode,
        source: 'userConfirmed',
        confirmedAt: new Date().toISOString(),
      },
      reason,
    };
  }
  const remoteAcquisition = createLaserRemoteController({
    laser,
    getContext: remoteLaserContext,
    applyReading: (target, reading) => {
      remoteMessage = '';
      applyLaserReading(reading, /** @type {HTMLInputElement|null} */ ($(target.inputId)));
    },
    onStatus: (text) => {
      remoteMessage = text;
      showLaserMsg(text);
    },
    onChanged: () => refreshRemoteLaserUi(),
  });
  let lastPassiveLaserAtMs = 0;
  let lastPassiveLaserMm = NaN;
  let lastStepTransitionAtMs = 0;

  store.subscribe((state, prev) => {
    const a = state.session,
      b = prev.session;
    if (
      a.id !== b.id ||
      a.stage !== b.stage ||
      a.currentStepId !== b.currentStepId ||
      a.guideViewMode !== b.guideViewMode ||
      state.guideListSubview !== prev.guideListSubview
    ) {
      if (laserListening) lastStepTransitionAtMs = Date.now();
      lastCollectPinKey = '';
      voiceContextRevision++;
      if (a.id !== b.id) stopLaserListen();
      pendingVoiceHit = null;
      showVoiceConfirmUi(false);
      const rec = activeVoiceRecognition;
      activeVoiceRecognition = null;
      try {
        rec?.abort();
      } catch {
        /* Recognition may already have ended. */
      }
      $('btn-voice-reading')?.setAttribute('aria-pressed', 'false');
      remoteMessage = '';
      for (const id of ['measure-msg', 'voice-reading-msg', 'laser-reading-msg']) {
        const el = $(id);
        if (el) {
          el.textContent = '';
          el.classList.add('hidden');
        }
      }
    }
    remoteAcquisition.checkContext();
    refreshRemoteLaserUi();
  });
  function onLaserRemoteMeasureDom() {
    watchRemoteInputs();
    return remoteAcquisition.measure();
  }
  function onLaserRemoteCancelDom() {
    remoteAcquisition.cancel();
  }
  function watchRemoteInputs() {
    for (const id of ['r1', 'r2', 'r3', 'face-ext', 'face-int', 'laser-reference']) {
      const input = $(id);
      if (!input || watchedRemoteInputs.has(input)) continue;
      watchedRemoteInputs.add(input);
      for (const event of ['input', 'change'])
        input.addEventListener?.(event, () => {
          remoteAcquisition.checkContext();
          refreshRemoteLaserUi();
        });
    }
    const pillsHost = $('laser-ref-pills');
    if (pillsHost && !watchedRemoteInputs.has(pillsHost)) {
      watchedRemoteInputs.add(pillsHost);
      pillsHost.querySelectorAll?.('[data-laser-ref]')?.forEach((pill) => {
        pill.addEventListener?.('click', () => {
          const val = pill.getAttribute('data-laser-ref') || 'unknown';
          const sel = /** @type {HTMLSelectElement|null} */ ($('laser-reference'));
          if (sel) {
            sel.value = sel.value === val ? 'unknown' : val;
            sel.dispatchEvent(new Event('change', { bubbles: true }));
          }
        });
      });
    }
  }
  if (typeof document !== 'undefined')
    document.addEventListener('visibilitychange', () => {
      if (document.hidden)
        remoteAcquisition.cancel(
          'Aplicativo em segundo plano. Aquisição cancelada; reconecte a trena.'
        );
    });
  if (typeof window !== 'undefined')
    window.addEventListener?.('pagehide', () => remoteAcquisition.cancel());
  function refreshRemoteLaserUi() {
    const button = /** @type {HTMLButtonElement|null} */ ($('btn-laser-measure'));
    if (!button) return;
    watchRemoteInputs();
    const context = remoteLaserContext();
    const device = laser?.getDeviceState?.() || {};
    const verified = laser?.getCapabilities?.().triggerSingleMeasure === 'verified';
    const busy = remoteAcquisition.isBusy();
    const connected = laser?.isConnected?.();
    const curRef = /** @type {HTMLSelectElement|null} */ ($('laser-reference'))?.value || 'unknown';
    $('laser-ref-pills')
      ?.querySelectorAll?.('[data-laser-ref]')
      ?.forEach((pill) => {
        const active = pill.getAttribute('data-laser-ref') === curRef;
        pill.setAttribute('aria-pressed', active ? 'true' : 'false');
        pill.classList.toggle('is-active', active);
      });
    const remotePanel = button.closest?.('.laser-remote-capabilities');
    if (remotePanel && 'dataset' in remotePanel) {
      /** @type {HTMLElement} */ (remotePanel).dataset.busy = busy ? 'true' : 'false';
      /** @type {HTMLElement} */ (remotePanel).dataset.connected = connected ? 'true' : 'false';
    }
    const reason = !connected
      ? 'Conecte a trena pelo botão 📡 Trena.'
      : device.requiresReconnect
        ? 'Reconecte pelo botão 📡 Trena para iniciar uma nova aquisição.'
        : !verified
          ? 'Firmware sem receita verificada para disparo remoto.'
          : device.unitRaw !== 118
            ? 'Aguarde a unidade da trena e confira milímetros no visor.'
            : context.reason;
    button.disabled = Boolean(busy || reason);
    const label = context.inputId ? $('label-' + context.inputId)?.textContent : '';
    button.textContent = busy
      ? 'Medindo…'
      : 'Medir pelo app' +
        (context.inputId ? ' · ' + (label || context.inputId.toUpperCase()) : '');
    const cancel = /** @type {HTMLButtonElement|null} */ ($('btn-laser-cancel'));
    if (cancel) {
      cancel.disabled = !busy;
      cancel.classList.toggle('hidden', !busy);
    }
    const help = $('laser-remote-help');
    if (help)
      help.textContent =
        sampleModeForMeasureId(context.measureId) === 'spatial'
          ? 'Posicione a trena no ponto desta leitura. Toque em medir quando estiver pronto.'
          : 'Mantenha o mesmo alvo para repetir a leitura. Toque em medir quando estiver pronto.';
    const status = $('laser-remote-status');
    if (status)
      status.textContent = busy
        ? 'Aguardando leitura…'
        : [remoteMessage, reason].filter(Boolean).join(' ') || 'Pronta para medir.';
  }

  function showLaserMsg(text) {
    const msg = $('laser-reading-msg');
    if (!msg) return;
    msg.textContent = systemText(text, locale());
    msg.classList.remove('hidden');
  }

  function setLaserListeningUi(on) {
    laserListening = on;
    const btn = $('btn-laser-reading');
    btn?.setAttribute('aria-pressed', String(on));
    if (btn) btn.textContent = systemText(on ? '📡 Trena · ligada' : '📡 Trena', locale());
  }

  function stopLaserListen() {
    laserIntent++;
    laserUnsub?.();
    laserUnsub = null;
    laserStateUnsub?.();
    laserStateUnsub = null;
    setLaserListeningUi(false);
  }

  function isMeasureFormActive() {
    const panel = $('panel-guide');
    const form = $('measure-form');
    const stepView = $('guide-step-view');
    const readingsGroup = form?.querySelector?.('.readings');
    const openDialog =
      typeof document !== 'undefined' && typeof document.querySelector === 'function'
        ? document.querySelector('dialog[open]')
        : null;
    const lightbox = $('photo-lightbox');
    const lightboxOpen = Boolean(
      lightbox && !lightbox.hidden && !lightbox.classList?.contains?.('hidden')
    );
    if (openDialog || lightboxOpen) return false;
    if (panel && (panel.hidden || panel.classList?.contains?.('hidden'))) return false;
    if (readingsGroup && readingsGroup.classList?.contains?.('hidden')) return false;
    return isLaserMeasureTargetActive({
      freeListMenuShowing: isFreeListMenuShowing(),
      guideStepViewHidden: Boolean(stepView?.classList.contains('hidden')),
      measureFormHidden: Boolean(form?.classList.contains('hidden')),
    });
  }

  /**
   * @returns {HTMLInputElement | null}
   */
  function nextEmptyReadingInput() {
    for (const id of ['r1', 'r2', 'r3']) {
      const el = /** @type {HTMLInputElement|null} */ ($(id));
      if (el && !el.value.trim()) return el;
    }
    return null;
  }

  /**
   * @param {{ ok: true, mm: number, eventId?:string,connectionEpoch?:string,frameSeq?:number,receivedAt?:string,unitEvidence?:object,trigger?:string,operationId?:string,correlation?:string,capabilityEvidenceId?:string,firmware?:string,protocolProfileId?:string,reference?:object }} reading
   * @param {HTMLInputElement|null} [reservedInput]
   */
  function applyLaserReading(reading, reservedInput = null) {
    if (reading && /** @type {any} */ (reading).ok === false) {
      showLaserMsg(
        /** @type {any} */ (reading).reason ||
          'Trena não está em milímetros — ajuste a unidade para mm no aparelho.'
      );
      return;
    }
    if (!reservedInput && (remoteAcquisition.isBusy() || reading.trigger === 'app')) return;
    if (!reservedInput && reading.trigger !== 'app') {
      const nowMs = Date.now();
      if (lastStepTransitionAtMs > 0 && nowMs - lastStepTransitionAtMs < 350) {
        showLaserMsg('Etapa recém-trocada — aperte MEASURE novamente para confirmar neste campo.');
        return;
      }
      if (
        reading.mm === lastPassiveLaserMm &&
        lastPassiveLaserAtMs > 0 &&
        nowMs - lastPassiveLaserAtMs < 280
      ) {
        return;
      }
      lastPassiveLaserAtMs = nowMs;
      lastPassiveLaserMm = reading.mm;
    }
    if (!isMeasureFormActive()) {
      showLaserMsg(
        `MEASURE ${fmt(reading.mm)} — abra uma etapa de medida para gravar (trena continua ligada).`
      );
      return;
    }
    const target = reservedInput || nextEmptyReadingInput();
    if (!target) {
      showLaserMsg(
        '3/3 preenchidas. Confirme a etapa; na próxima, aperte MEASURE de novo (trena continua ligada).'
      );
      return;
    }
    const fieldText = displayReadingInWorkUnit(reading.mm);
    target.value = fieldText;
    target.dispatchEvent(new Event('input', { bubbles: true }));
    if (reading.eventId) {
      const step = resolveActiveGuideStep(getSession(), store.getState().stepIndex);
      if (step)
        bindReadingEvidence(target, {
          sessionId: getSession().id,
          measureId: step.id,
          text: fieldText,
          sample: {
            mm: reading.mm,
            transport: 'tuya-ble',
            trigger: reading.trigger === 'app' ? 'app' : 'unknown',
            operationId: reading.operationId,
            capabilityEvidenceId: reading.capabilityEvidenceId,
            protocolProfileId: reading.protocolProfileId,
            firmware: reading.firmware,
            instrumentModel: 'D9 Pro',
            eventId: reading.eventId,
            connectionEpoch: reading.connectionEpoch,
            frameSeq: reading.frameSeq,
            receivedAt: reading.receivedAt,
            unitEvidence: reading.unitEvidence,
            correlation: reading.correlation || 'unknown',
            reference: reading.reference || {
              mode: 'unknown',
              source: 'unknown',
              confirmedAt: null,
            },
            spatialPointKey: target.id,
          },
        });
    }
    updateLivePreviewFromForm();
    onInstrumentChipDom('d9');
    refreshLaserReadingAvailability();
    const activeStepForSign = resolveActiveGuideStep(getSession(), store.getState().stepIndex);
    const signHint =
      activeStepForSign && allowsSignedMeasure(activeStepForSign.id)
        ? ' Etapa com sinal (+/-): confira se o valor deve ser negativo.'
        : '';
    const refVal = /** @type {HTMLSelectElement|null} */ ($('laser-reference'))?.value || 'unknown';
    const refHint =
      refVal === 'unknown' ? ' Confira a referência física (traseira/frontal) da trena.' : '';
    const filled = ['r1', 'r2', 'r3'].filter((id) => {
      const el = /** @type {HTMLInputElement|null} */ ($(id));
      return Boolean(el?.value.trim());
    }).length;
    const n = target.id.replace('r', '');
    if (filled >= 3) {
      showLaserMsg(
        `Leitura ${n}: ${fieldText} (${fmt(reading.mm)}). 3/3 — confirme. A trena continua ligada.${signHint}${refHint}`
      );
    } else {
      const nextAction =
        reading.trigger === 'app'
          ? 'Prepare a próxima leitura e toque em Medir pelo app'
          : 'Aperte MEASURE de novo';
      showLaserMsg(
        `Leitura ${n}: ${fieldText} (${fmt(reading.mm)}). ${nextAction} (${filled}/3).${signHint}${refHint}`
      );
    }
  }

  function refreshLaserReadingAvailability() {
    refreshRemoteLaserUi();
    const btn = $('btn-laser-reading');
    if (!btn) return;
    const explainInsecure = typeof window !== 'undefined' && window.isSecureContext === false;
    const available = Boolean(laser?.isAvailable?.()) || isBluetoothAvailable() || explainInsecure;
    btn.classList.toggle('hidden', !available);
    setLaserListeningUi(laserListening);
    if (available && laserListening) {
      btn.classList.remove('hidden');
    }
  }

  /**
   * Liga/desliga escuta contínua: um toque conecta, cada MEASURE preenche
   * o próximo r1/r2/r3 vazio (também na etapa seguinte). Toque de novo pausa.
   */
  async function onLaserReadingDom() {
    if (
      !isTauriNativeRuntime() &&
      typeof window !== 'undefined' &&
      window.isSecureContext === false
    ) {
      showLaserMsg(LASER_INSECURE_MSG);
      return;
    }
    if (!laser?.isAvailable?.()) {
      showLaserMsg('Web Bluetooth indisponível neste navegador (use Chrome no PC).');
      return;
    }
    if (remoteAcquisition.isBusy()) {
      showLaserMsg('Cancele a aquisição antes de pausar a trena.');
      return;
    }
    if (laser?.getDeviceState?.().requiresReconnect) {
      stopLaserListen();
      await laser.disconnect();
    }
    if (laserListening) {
      stopLaserListen();
      showLaserMsg('Trena em pausa. Toque 📡 Trena para voltar a escutar.');
      return;
    }
    if (laserBusy) {
      showLaserMsg('Já estou conectando a trena…');
      return;
    }
    laserBusy = true;
    const intent = ++laserIntent;
    const sessionId = getSession().id;
    const isCurrent = () =>
      laserIntent === intent && laserListening && getSession().id === sessionId;
    setLaserListeningUi(true);
    try {
      const already = Boolean(laser.isConnected?.());
      if (!already) {
        showLaserMsg('Buscando chaves da trena…');
        const creds = await laser.resolveCredentials();
        if (!isCurrent()) return;
        if (!creds) {
          stopLaserListen();
          const pasted = await promptDialog(
            'Sem chaves neste aparelho (Tailscale não entrega GET). Cole o JSON {uuid, localKey, deviceId} do PC em localhost:',
            ''
          );
          const parsed = parseTuyaBleCredentialsPaste(pasted || '');
          if (parsed) {
            saveTuyaBleCredentials(parsed);
            showLaserMsg('Chaves gravadas neste aparelho. Toque 📡 Trena de novo.');
            return;
          }
          showLaserMsg(
            'Sem chaves Tuya BLE. No PC (http://localhost) ligue a trena uma vez, ou cole o JSON uuid/localKey/deviceId.'
          );
          return;
        }
        showLaserMsg(
          isTauriNativeRuntime()
            ? 'Conectando via BLE nativo… deixe a trena D9 Pro ligada (ícone Bluetooth ativo).'
            : 'Conectando… aceite o pareamento no Chrome e deixe a trena ligada (LINK).'
        );
        await laser.connect(creds);
        if (!isCurrent()) return;
      }
      if (typeof laser.onDisconnected === 'function' && !laserDisconnectUnsub) {
        laserDisconnectUnsub = laser.onDisconnected(() => {
          laserUnsub = null;
          remoteAcquisition.cancel('Trena desconectada. Aquisição cancelada.');
          setLaserListeningUi(false);
          refreshRemoteLaserUi();
          showLaserMsg('Trena desconectou. Toque 📡 Trena para religar.');
        });
      }
      if (typeof laser.subscribeMeasures !== 'function') {
        showLaserMsg('Conectado. Aperte MEASURE na trena.');
        const reading = await laser.waitForMeasure({ timeoutMs: 90000 });
        if (!isCurrent()) return;
        applyLaserReading(reading);
        stopLaserListen();
        return;
      }
      laserStateUnsub?.();
      laserStateUnsub = laser?.subscribeDeviceState?.((state) => {
        remoteAcquisition.checkContext();
        refreshRemoteLaserUi();
        if (state?.lastUnitError) {
          showLaserMsg(state.lastUnitError);
        }
        const message = $('laser-emission-state');
        if (message)
          message.textContent = laserEmissionText(
            state,
            laser.getCapabilities?.().triggerSingleMeasure === 'verified'
          );
      });
      laserUnsub = laser.subscribeMeasures((reading) => {
        if (isCurrent()) applyLaserReading(reading);
      });
      showLaserMsg('Trena ligada. Aperte MEASURE — as 3 leituras entram sozinhas.');
    } catch (err) {
      if (!isCurrent()) return;
      stopLaserListen();
      const text = err instanceof Error ? err.message : String(err);
      if (/User cancelled|cancelled|NotFound/i.test(text)) {
        showLaserMsg('Pareamento cancelado. Toque de novo e escolha o aparelho TY.');
      } else {
        showLaserMsg(text || 'Não foi possível ler a trena.');
      }
    } finally {
      laserBusy = false;
      refreshRemoteLaserUi();
    }
  }

  const fieldConfirmGuard = createFieldConfirmGuard({
    getButton: () => /** @type {HTMLButtonElement|null} */ ($('btn-field-confirm')),
    getButtons: () => [/** @type {HTMLButtonElement|null} */ ($('btn-sink-note-continue'))],
  });

  function showStorageFailedMsg() {
    const msg = $('measure-msg') || $('intake-error');
    if (!msg) return;
    msg.className = 'alert error';
    msg.textContent =
      'Não foi possível gravar. Mantenha esta tela aberta e tente novamente ou exporte um backup.';
    msg.classList.remove('hidden');
    msg.removeAttribute?.('hidden');
  }

  /**
   * Confirmar na barra de polegar: salva e avança se OK.
   * No-op no menu da Lista livre (form oculto).
   */
  function onFieldConfirmDom(event) {
    if (api.allowSurveyEdit?.() === false) return;
    if (fieldConfirmGuard.shouldIgnoreClick(event) || fieldConfirmGuard.isBusy()) return;
    if (isFreeListMenuShowing()) return;
    const step = resolveActiveGuideStep(getSession(), store.getState().stepIndex);
    if (!step) return;
    if (step.kind !== 'measure') {
      if (!/_sink_/.test(step.id)) return;
      const noteSave = onSaveNoteDom();
      if (noteSave?.reason === 'storage_failed' || noteSave?.ok === false) return;
      fieldConfirmGuard.markAdvanced();
      try {
        proSequence.onProStepConfirmed(step.id);
        renderGuidePanel();
      } finally {
        fieldConfirmGuard.notifyStepShown();
      }
      return;
    }
    if (
      getSession().measures[step.id]?.status === 'unmeasured' &&
      !(/** @type {HTMLInputElement|null} */ ($('r1'))?.value.trim())
    ) {
      commitFocusedMeasureControlBlur();
      fieldConfirmGuard.markAdvanced();
      try {
        proSequence.onProStepConfirmed(step.id);
        renderGuidePanel();
      } finally {
        fieldConfirmGuard.notifyStepShown();
      }
      return;
    }
    commitFocusedMeasureControlBlur();
    const r = onSaveMeasureDom();
    if (r?.reason === 'missing_custom_label') return;
    if (!r?.ok || !r?.result?.ok) return;
    fieldConfirmGuard.markAdvanced();
    try {
      const kind = activeSurveyProject(getSession()).kind;
      if (kind === 'wall') {
        if (advanceToNextCollectable(step.id)) return;
        onBackToListDom();
        return;
      }
      if (kind === 'room') {
        // Fila de criação (parede/abertura nova) e picker de giro continuam
        // no controller. Fora disso, avança à próxima coleta — não devolve
        // ao menu da sequência (era preciso "Voltar" só para abrir o próximo).
        const confirmed = proSequence.onProStepConfirmed(step.id);
        if (
          confirmed?.nextAction === 'turn' ||
          confirmed?.nextAction === 'menu' ||
          confirmed?.done === false
        ) {
          renderGuidePanel();
          return;
        }
        if (advanceToNextCollectable(step.id)) return;
        renderGuidePanel();
        return;
      }
      if (advanceToNextCollectable(step.id)) return;
      onBackToListDom();
    } finally {
      fieldConfirmGuard.notifyStepShown();
    }
  }

  /**
   * Abre a próxima medida coletável (Lista livre / Profissional). false se
   * não houver próxima — quem chamou decide (menu ou ficar).
   * @param {string} currentId
   * @returns {boolean}
   */
  function advanceToNextCollectable(currentId) {
    const nextId = adjacentCollectableMeasureId(getSession(), currentId, 1);
    if (!nextId) return false;
    onOpenStepFromList(nextId);
    return true;
  }

  function onAdvanceSequenceDom() {
    if (isFreeListMenuShowing()) return;
    if (prepareLeaveMeasure().blocked) return;
    const step = resolveActiveGuideStep(getSession(), store.getState().stepIndex);
    if (!step) return;
    if (advanceToNextCollectable(step.id)) return;
    onBackToListDom();
  }

  function onMarkAbsentDom() {
    if (api.allowSurveyEdit?.() === false) return;
    // Abre chips de motivo em vez de marcar direto
    const chips = $('na-reason-chips');
    if (chips) {
      chips.classList.toggle('hidden');
      return;
    }
    if (!guide.onMarkAbsent().ok) return;
    const msg = $('measure-msg');
    if (msg) {
      msg.className = 'alert success';
      msg.textContent = t('guide.msg.markedAbsent', locale());
      msg.classList.remove('hidden');
    }
    renderGuideStep();
  }

  /**
   * @param {'absent'|'inaccessible'|'later'} reason
   */
  function onNaReasonDom(reason) {
    if (api.allowSurveyEdit?.() === false) return;
    const state = store.getState();
    const step = resolveActiveGuideStep(state.session, state.stepIndex);
    if (!step || step.kind !== 'measure') return;
    const owner = $('guide-step-view')?.dataset;
    if (owner && (owner.sessionId !== getSession().id || owner.measureId !== step.id)) return;
    const note = naReasonNote(reason, locale());
    const notesEl = /** @type {HTMLInputElement|null} */ ($('measure-notes'));
    let session = state.session;
    if (reason === 'inaccessible') {
      const panel = $('unmeasured-form');
      if (panel?.classList.contains('hidden')) {
        panel.classList.remove('hidden');
        $('unmeasured-reason')?.focus();
        return;
      }
      const result = markMeasureUnmeasured(
        session,
        step.id,
        /** @type {HTMLTextAreaElement|null} */ ($('unmeasured-reason'))?.value || '',
        /** @type {HTMLInputElement|null} */ ($('unmeasured-evidence'))?.value || ''
      );
      if (!result.ok) {
        const msg = $('measure-msg');
        if (msg) {
          msg.textContent = result.reason || 'Informe motivo e evidência da restrição.';
          msg.className = 'alert error';
        }
        return;
      }
      session = result.session;
    } else if (reason === 'later') {
      if (notesEl && !notesEl.value.trim()) notesEl.value = note;
      session = markMeasureLater(session, step.id, notesEl?.value || note);
    } else {
      if (notesEl && !notesEl.value.trim()) notesEl.value = note;
      session = markMeasureAbsent(session, step.id, notesEl?.value || note);
    }
    const previous = state.session;
    store.setState({ session });
    if (api.persist()?.ok === false) {
      store.setState({ session: previous });
      showStorageFailedMsg();
      return;
    }
    $('na-reason-chips')?.classList.add('hidden');
    const msg = $('measure-msg');
    if (msg) {
      msg.className = 'alert success';
      msg.textContent =
        reason === 'inaccessible'
          ? 'NÃO MEDIDO: restrição e evidência registradas. A medida segue pendente.'
          : reason === 'later'
            ? 'Marcado para medir depois (pendência na revisão).'
            : t('guide.msg.markedAbsent', locale());
      msg.classList.remove('hidden');
    }
    renderGuideStep();
  }

  function onClearAbsentDom() {
    if (api.allowSurveyEdit?.() === false) return;
    const state = store.getState();
    const step = resolveActiveGuideStep(state.session, state.stepIndex);
    if (!step) return;
    const owner = $('guide-step-view')?.dataset;
    if (owner && (owner.sessionId !== getSession().id || owner.measureId !== step.id)) return;
    const cleared = guide.onClearAbsent();
    if (cleared?.reason === 'storage_failed') {
      showStorageFailedMsg();
      return;
    }
    if (!cleared?.ok) return;
    const msg = $('measure-msg');
    if (msg) {
      msg.className = 'alert success';
      msg.textContent = t('guide.msg.clearAbsent', locale());
      msg.classList.remove('hidden');
    }
    renderGuideStep();
  }

  function onRedoMeasureDom() {
    if (api.allowSurveyEdit?.() === false) return;
    const state = store.getState();
    const step = resolveActiveGuideStep(state.session, state.stepIndex);
    if (!step || step.kind !== 'measure') return;
    const owner = $('guide-step-view')?.dataset;
    if (owner && (owner.sessionId !== getSession().id || owner.measureId !== step.id)) return;
    const r1 = /** @type {HTMLInputElement|null} */ ($('r1'));
    const r2 = /** @type {HTMLInputElement|null} */ ($('r2'));
    const r3 = /** @type {HTMLInputElement|null} */ ($('r3'));
    if (r1) r1.value = '';
    if (r2) r2.value = '';
    if (r3) r3.value = '';
    const contextDraft = ['measure-notes', 'custom-label', 'design-mm'].map((id) => ({
      id,
      value: /** @type {HTMLInputElement|null} */ ($(id))?.value,
    }));
    // Refazer limpa só as leituras e os resultados derivados. Fotos, notas,
    // identificação e referências continuam vinculadas à mesma medida.
    /** @type {Parameters<typeof patchMeasureMeta>[2]} */
    const contextPatch = {};
    const noteDraft = contextDraft.find((draft) => draft.id === 'measure-notes')?.value;
    const nameDraft = contextDraft.find((draft) => draft.id === 'custom-label')?.value;
    const designDraft = contextDraft.find((draft) => draft.id === 'design-mm')?.value;
    if (noteDraft !== undefined) contextPatch.notes = noteDraft;
    if (isCustomMeasureId(step.id) && nameDraft !== undefined) contextPatch.customLabel = nameDraft;
    if (designDraft !== undefined) {
      const parsed = parseUserLinear(designDraft, ensureSettings(state.session).settings);
      if (!designDraft.trim()) contextPatch.designMm = null;
      else if (parsed.ok) contextPatch.designMm = parsed.mm;
    }
    const contextSession = patchMeasureMeta(state.session, step.id, contextPatch);
    const cleanedSession = discardMeasureReadings(contextSession, step.id, {
      preserveNotes: true,
      preserveTradeMeta: true,
      preserveInstrument: true,
    });
    const previousSession = state.session;
    store.setState({
      session: cleanedSession,
    });
    if (api.persist()?.ok === false) {
      store.setState({ session: previousSession });
      renderGuideStep();
      showStorageFailedMsg();
      return;
    }
    clearReadingDraft();
    renderGuideStep();
    // Mantém também o texto de projeto inválido para o usuário poder corrigir.
    for (const draft of contextDraft) {
      const input = /** @type {HTMLInputElement|null} */ ($(draft.id));
      if (input && draft.value !== undefined) input.value = draft.value;
    }
    $('final-box')?.classList.add('hidden');
    $('measure-msg')?.classList.add('hidden');
    updateLivePreviewFromForm();
    r1?.focus();
  }

  function selectedInstrumentFromDom() {
    const tape = $('inst-tape');
    const d9 = $('inst-d9');
    if (tape?.getAttribute('aria-pressed') === 'true') return 'tape';
    if (d9?.getAttribute('aria-pressed') === 'true') return 'd9';
    const step = resolveActiveGuideStep(getSession(), store.getState().stepIndex);
    return step?.id ? (getSession().measures?.[step.id]?.instrument ?? null) : null;
  }

  const partialReadingMessage =
    'Leituras incompletas. Complete as 3 leituras ou use “Limpar última” até esvaziar os campos para sair.';

  function clearPartialReadingWarning() {
    const msg = $('measure-msg');
    if (msg?.textContent === partialReadingMessage) msg.classList.add('hidden');
    for (const id of ['r1', 'r2', 'r3']) {
      const input = $(id);
      if (input?.getAttribute('aria-errormessage') === 'measure-msg') {
        input.removeAttribute('aria-errormessage');
        input.removeAttribute('aria-invalid');
      }
    }
  }

  const readingInputIds = ['r1', 'r2', 'r3'];
  function readingDraftKey() {
    const view = $('guide-step-view');
    const session = getSession();
    if (
      session.stage !== 'guided_measure' ||
      view?.classList.contains('hidden') ||
      view?.dataset.sessionId !== session.id ||
      !view.dataset.measureId
    )
      return null;
    return `asbuildo_reading_draft_${session.id}_${encodeURIComponent(view.dataset.measureId)}`;
  }

  function clearReadingDraft() {
    const key = readingDraftKey();
    if (!key) return;
    try {
      globalThis.localStorage.removeItem(key);
    } catch {
      /* Rascunho local indisponível. */
    }
  }

  function currentReadingRevision() {
    const measureId = $('guide-step-view')?.dataset.measureId || '';
    return getSession().measures?.[measureId]?.updatedAt || null;
  }

  function restoreReadingDraft() {
    const key = readingDraftKey();
    if (!key) return;
    try {
      const draft = JSON.parse(globalThis.localStorage.getItem(key) || 'null');
      if (
        draft?.unit !== getSession().settings?.unit ||
        draft?.revision !== currentReadingRevision() ||
        !Array.isArray(draft.readings)
      )
        return;
      readingInputIds.forEach((id, index) => {
        const input = /** @type {HTMLInputElement | null} */ ($(id));
        if (input && typeof draft.readings[index] === 'string') input.value = draft.readings[index];
      });
    } catch {
      /* A coleta confirmada ainda usa o mecanismo principal de persistência. */
    }
  }

  function persistReadingDraft() {
    const key = readingDraftKey();
    if (!key) return;
    try {
      const readings = readingInputIds.map(
        (id) => /** @type {HTMLInputElement | null} */ ($(id))?.value || ''
      );
      const measureId = $('guide-step-view')?.dataset.measureId;
      const entry = getSession().measures?.[measureId || ''];
      const original = [entry?.reading1, entry?.reading2, entry?.reading3].map(
        displayReadingInWorkUnit
      );
      if (
        !readings.some(Boolean) ||
        readings.every(Boolean) ||
        readings.every((value, index) => value === original[index])
      ) {
        globalThis.localStorage.removeItem(key);
      } else {
        globalThis.localStorage.setItem(
          key,
          JSON.stringify({
            readings,
            unit: getSession().settings?.unit,
            revision: currentReadingRevision(),
          })
        );
      }
    } catch {
      /* A coleta confirmada ainda usa o mecanismo principal de persistência. */
    }
  }

  function updateLivePreviewFromForm() {
    const s = ensureSettings(getSession());
    const r1 = /** @type {HTMLInputElement|null} */ ($('r1'));
    const r2 = /** @type {HTMLInputElement|null} */ ($('r2'));
    const r3 = /** @type {HTMLInputElement|null} */ ($('r3'));
    for (const input of [r1, r2, r3]) {
      if (input?.value?.trim() && input.getAttribute('aria-errormessage') === 'measure-msg') {
        input.removeAttribute('aria-errormessage');
        input.removeAttribute('aria-invalid');
      }
    }
    const filledCount = [r1, r2, r3].filter((input) => input?.value?.trim()).length;
    if (filledCount === 0 || filledCount === 3) clearPartialReadingWarning();
    const step = resolveActiveGuideStep(getSession(), store.getState().stepIndex);
    const entry = step?.id ? getSession().measures?.[step.id] : undefined;
    const readingsChanged = [r1, r2, r3].some(
      (input, index) =>
        (input?.value ?? '') !== displayReadingInWorkUnit(entry?.['reading' + (index + 1)])
    );
    persistReadingDraft();
    if (readingsChanged) {
      $('final-box')?.classList.add('hidden');
      const msg = $('measure-msg');
      if (msg?.classList.contains('success')) msg.classList.add('hidden');
    }
    const instNow = selectedInstrumentFromDom();
    const instHint = $('instrument-missing-hint');
    if (instHint && step) {
      const isElecFn = /(?:^|::|_)electrical_(?:\d+_)?function$/.test(step.id);
      const showHint = !isElecFn && !instNow && filledCount > 0;
      instHint.textContent = showHint
        ? uiText(
            'Selecione o instrumento (D9 Pro ou Trena 5 m) para avaliação metrológica completa.',
            'Select the instrument (D9 Pro or 5 m Tape) for full metrological evaluation.',
            s.settings.locale
          )
        : '';
      instHint.classList.toggle('hidden', !showHint);
    }
    renderLiveMeasurePreview($, {
      r1: r1?.value,
      r2: r2?.value,
      r3: r3?.value,
      settings: s.settings,
      toleranceMm: resolveSpreadToleranceMm(getSession().toleranceMm, instNow),
      fmt,
      locale: s.settings.locale,
      sampleMode: step ? sampleModeForMeasureId(step.id) : 'repeat',
      allowNegative: Boolean(step && allowsSignedMeasure(step.id)),
    });
  }

  /**
   * Atualiza preview ao digitar leitura (enter avança em onReadingKeydown).
   * @param {HTMLInputElement} [_el]
   */
  function onReadingInput(_el) {
    updateLivePreviewFromForm();
  }

  /**
   * @param {KeyboardEvent} ev
   * @param {'r1'|'r2'|'r3'} id
   */
  function onReadingKeydown(ev, id) {
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    if (id === 'r1') $('r2')?.focus();
    else if (id === 'r2') $('r3')?.focus();
    else if (id === 'r3') onFieldConfirmDom();
  }

  function onInstrumentChipDom(instrument) {
    const session = getSession();
    if (session.documentStatus === 'frozen') return;
    const step = resolveActiveGuideStep(session, store.getState().stepIndex);
    if (!step || step.kind !== 'measure') return;
    store.setState({
      session: setMeasureInstrument(session, step.id, instrument),
    });
    if (api.persist()?.ok === false) {
      store.setState({ session });
      return;
    }
    const d9 = $('inst-d9');
    const tape = $('inst-tape');
    d9?.setAttribute('aria-pressed', String(instrument === 'd9'));
    tape?.setAttribute('aria-pressed', String(instrument === 'tape'));
    updateLivePreviewFromForm();
  }

  function syncWakeLockForStage() {
    const stage = getSession().stage;
    if (stage === 'guided_measure' && isWakeLockPreferred()) {
      void requestWakeLock();
    } else {
      void releaseWakeLock();
    }
  }

  function readDatumFields() {
    const origin = /** @type {HTMLInputElement|null} */ ($('datum-origin-note'));
    const label = /** @type {HTMLInputElement|null} */ ($('datum-level-label'));
    const mmEl = /** @type {HTMLInputElement|null} */ ($('datum-level-mm'));
    const mmRaw = mmEl?.value?.trim() ?? '';
    const mm = mmRaw === '' ? null : Number(String(mmRaw).replace(',', '.'));
    return {
      originNote: origin?.value || '',
      levelMarkLabel: label?.value || '',
      levelMarkMm: Number.isFinite(mm) ? mm : null,
    };
  }

  function readNoteDraft() {
    const session = getSession();
    const step = resolveActiveGuideStep(session, store.getState().stepIndex);
    const owner = $('guide-step-view')?.dataset;
    if (owner && (owner.sessionId !== session.id || owner.measureId !== step?.id)) return null;
    if (!step || step.kind === 'measure') return null;
    return {
      sessionId: session.id,
      stepId: step.id,
      notes: /** @type {HTMLTextAreaElement|null} */ ($('free-notes'))?.value ?? '',
      evidenceRef: /_sink_/.test(step.id)
        ? /** @type {HTMLInputElement|null} */ ($('sink-note-evidence'))?.value.trim() || ''
        : null,
      datum: step.id === 'setup_datum' ? readDatumFields() : null,
    };
  }

  /** @param {NonNullable<ReturnType<typeof readNoteDraft>>} draft */
  function saveNoteDraft(draft) {
    if (getSession().documentStatus === 'frozen') return { ok: false, reason: 'frozen' };
    // Um timer antigo nunca pode escrever na sessão ou etapa que abriu depois.
    if (getSession().id !== draft.sessionId) return { ok: false, reason: 'stale' };
    let session = recordStepNote(getSession(), draft.stepId, draft.notes);
    if (draft.evidenceRef !== null) {
      session = {
        ...session,
        measures: {
          ...session.measures,
          [draft.stepId]: {
            ...session.measures[draft.stepId],
            evidenceRef: draft.evidenceRef,
          },
        },
      };
    }
    if (draft.datum) session = patchSurveyDocument(session, { datum: draft.datum });
    const previous = getSession();
    store.setState({ session });
    const saved = api.persist();
    if (saved?.ok === false) {
      store.setState({ session: previous });
      showStorageFailedMsg();
      return { ok: false, reason: 'storage_failed' };
    }
    if (session.currentStepId === draft.stepId) api.renderStepAttachments(draft.stepId);
    api.updateAppChrome?.();
    return { ok: true };
  }

  /** @type {ReturnType<typeof setTimeout>|null} */
  let noteAutosaveTimer = null;
  /** @type {ReturnType<typeof readNoteDraft>} */
  let pendingNoteDraft = null;

  function flushNoteAutosave() {
    if (noteAutosaveTimer) clearTimeout(noteAutosaveTimer);
    noteAutosaveTimer = null;
    const draft = pendingNoteDraft;
    pendingNoteDraft = null;
    if (draft) saveNoteDraft(draft);
  }

  function onSaveNoteDom() {
    if (api.allowSurveyEdit?.() === false) return { ok: false, reason: 'frozen' };
    const draft = readNoteDraft();
    if (!draft) return { ok: false, reason: 'no_draft' };
    if (noteAutosaveTimer) clearTimeout(noteAutosaveTimer);
    noteAutosaveTimer = null;
    pendingNoteDraft = null;
    return saveNoteDraft(draft) || { ok: true };
  }

  /**
   * O debounce guarda o conteúdo da etapa no momento da digitação.
   * Navegar antes dos 800 ms descarrega esse rascunho antes de trocar o formulário.
   */
  function queueNoteAutosave() {
    if (getSession().documentStatus === 'frozen') return;
    const draft = readNoteDraft();
    if (!draft) return;
    api.setSaveStatus?.('saving');
    if (noteAutosaveTimer) clearTimeout(noteAutosaveTimer);
    pendingNoteDraft = draft;
    noteAutosaveTimer = setTimeout(() => {
      flushNoteAutosave();
    }, 800);
  }

  /** @param {{ id: string }} step */
  function persistDatumFields(step) {
    if (step?.id !== 'setup_datum') return;
    if (getSession().documentStatus === 'frozen') return;
    store.setState({
      session: patchSurveyDocument(getSession(), { datum: readDatumFields() }),
    });
    api.persist();
  }

  /**
   * Garante que um campo extra (`#station-mm`, `#plumb-*`, etc.) realmente pertence à
   * medida e à sessão esperadas antes de gravar metadados, evitando que um evento tardio
   * de troca de etapa grave a coordenada de `height_1` em `height_2`.
   * @param {HTMLElement|null|undefined} el
   * @param {string} stepId
   * @param {string} sessionId
   */
  function isTradeExtraOwnedBy(el, stepId, sessionId) {
    if (!el) return false;
    if (!el.dataset) return true;
    const elMeasure = el.dataset.measureId || '';
    const elSession = el.dataset.sessionId || '';
    if (!elMeasure || elMeasure !== stepId) return false;
    if (elSession && elSession !== sessionId) return false;
    return true;
  }

  /**
   * @param {HTMLElement|null|undefined} el
   * @param {string} stepId
   * @param {string} sessionId
   */
  function isFormFieldOwnedBy(el, stepId, sessionId) {
    if (!el) return false;
    if (!el.dataset) return true;
    const elMeasure = el.dataset.measureId || '';
    const elSession = el.dataset.sessionId || '';
    if (elMeasure && elMeasure !== stepId) return false;
    if (elSession && elSession !== sessionId) return false;
    return true;
  }

  function commitFocusedMeasureControlBlur() {
    if (typeof document === 'undefined') return;
    const active = /** @type {HTMLElement|null} */ (document.activeElement);
    if (!active || typeof active.blur !== 'function') return;
    const wrap = $('measure-form-wrap');
    if (wrap && typeof wrap.contains === 'function' && wrap.contains(active)) {
      active.blur();
    }
  }

  /**
   * @param {import('../../domain/session.js').Session} session
   * @param {{ id: string, title?: string }} step
   * @param {HTMLInputElement|null} stationEl
   */
  function syncStationCoordinateWarningDom(session, step, stationEl) {
    const warnEl = $('station-mm-warning');
    if (!warnEl) return;
    if (!stationEl || !isTradeExtraOwnedBy(stationEl, step.id, session.id)) {
      warnEl.textContent = '';
      warnEl.classList.add('hidden');
      return;
    }
    const raw = stationEl.value.trim();
    if (!raw) {
      warnEl.textContent = '';
      warnEl.classList.add('hidden');
      return;
    }
    const settings = ensureSettings(session).settings;
    const parsed = parseUserLinear(raw, settings);
    if (!parsed.ok) {
      warnEl.textContent = 'Informe a coordenada da estação usando apenas número válido.';
      warnEl.classList.remove('hidden');
      return;
    }
    const notesEl = /** @type {HTMLInputElement|HTMLTextAreaElement|null} */ ($('measure-notes'));
    const hasNote = Boolean(
      notesEl && isFormFieldOwnedBy(notesEl, step.id, session.id) && notesEl.value.trim()
    );
    const check = validateStationCoordinate(session, step.id, parsed.mm, {
      hasNote,
      stepTitle: step.title || step.id,
    });
    if (!check.ok && check.warning) {
      warnEl.textContent = check.warning;
      warnEl.classList.remove('hidden');
    } else {
      warnEl.textContent = '';
      warnEl.classList.add('hidden');
    }
  }

  /** @param {Event} [ev] */
  function onTradeExtraInputDom(ev) {
    const target =
      ev?.target && typeof ev.target === 'object' ? /** @type {HTMLElement} */ (ev.target) : null;
    if (!target || target.id !== 'station-mm') return;
    const session = getSession();
    const step = resolveActiveGuideStep(session, store.getState().stepIndex);
    if (!step || step.kind !== 'measure') return;
    syncStationCoordinateWarningDom(session, step, /** @type {HTMLInputElement} */ (target));
  }

  /** @param {Event} [ev] */
  function onTradeExtraChangeDom(ev) {
    if (api.allowSurveyEdit?.() === false) return;
    const session = getSession();
    const extrasHost = $('measure-trade-extras');
    const target =
      ev?.target && typeof ev.target === 'object' ? /** @type {HTMLElement} */ (ev.target) : null;
    const explicitSessionId = target?.dataset?.sessionId || extrasHost?.dataset?.sessionId || '';
    if (explicitSessionId && explicitSessionId !== session.id) return;
    const explicitMeasureId = target?.dataset?.measureId || extrasHost?.dataset?.measureId || '';
    const allSteps = stepsForSession(session);
    const step = explicitMeasureId
      ? allSteps.find((s) => s.kind === 'measure' && s.id === explicitMeasureId) || null
      : resolveActiveGuideStep(session, store.getState().stepIndex);
    if (!step || step.kind !== 'measure') return;
    const settings = ensureSettings(session).settings;
    /** @type {Record<string, unknown>} */
    const patch = {};

    // Se o evento disparou diretamente de um controle identificado (mesmo durante uma
    // transição de etapa que já substituiu o DOM ativo), grava somente esse controle
    // na medida dona original (`target.dataset.measureId`).
    if (target?.id === 'station-mm' && target.dataset?.measureId === step.id) {
      const stationInput = /** @type {HTMLInputElement} */ (target);
      syncStationCoordinateWarningDom(session, step, stationInput);
      const raw = stationInput.value.trim();
      if (!raw) patch.stationMm = null;
      else {
        const parsed = parseUserLinear(raw, settings);
        if (parsed.ok) patch.stationMm = parsed.mm;
      }
      if (!Object.keys(patch).length) return;
      store.setState({ session: patchMeasureMeta(session, step.id, patch) });
      api.persist();
      return;
    }

    const host = /** @type {HTMLSelectElement|null} */ ($('host-wall-id'));
    const swing = /** @type {HTMLSelectElement|null} */ ($('door-swing'));
    const plumb = /** @type {HTMLSelectElement|null} */ ($('plumb-direction'));
    const plumbPos = /** @type {HTMLSelectElement|null} */ ($('plumb-min-position'));
    const plumbBaseH = /** @type {HTMLInputElement|null} */ ($('plumb-base-height'));
    const plumbPosX = /** @type {HTMLInputElement|null} */ ($('plumb-position-x'));
    const plumbStartH = /** @type {HTMLInputElement|null} */ ($('plumb-start-height'));
    const plumbEndH = /** @type {HTMLInputElement|null} */ ($('plumb-end-height'));
    const stationEl = /** @type {HTMLInputElement|null} */ ($('station-mm'));
    const plane = /** @type {HTMLSelectElement|null} */ ($('plane-kind'));
    if (isTradeExtraOwnedBy(host, step.id, session.id) && host)
      patch.hostWallId = host.value || null;
    if (isTradeExtraOwnedBy(swing, step.id, session.id) && swing) patch.swing = swing.value || null;
    if (isTradeExtraOwnedBy(plumb, step.id, session.id) && plumb)
      patch.plumbDirection = plumb.value || null;
    if (isTradeExtraOwnedBy(plumbPos, step.id, session.id) && plumbPos)
      patch.minPosition = plumbPos.value || null;
    if (isTradeExtraOwnedBy(plumbBaseH, step.id, session.id) && plumbBaseH) {
      const raw = plumbBaseH.value.trim();
      if (!raw) patch.plumbBaseHeightMm = null;
      else {
        const parsed = parseUserLinear(raw, settings);
        if (parsed.ok && parsed.mm > 0) patch.plumbBaseHeightMm = parsed.mm;
      }
    }
    if (isTradeExtraOwnedBy(plumbPosX, step.id, session.id) && plumbPosX) {
      const raw = plumbPosX.value.trim();
      if (!raw) patch.plumbPositionXMm = null;
      else {
        const parsed = parseUserLinear(raw, settings);
        if (parsed.ok && parsed.mm >= 0) patch.plumbPositionXMm = parsed.mm;
      }
    }
    if (isTradeExtraOwnedBy(plumbStartH, step.id, session.id) && plumbStartH) {
      const raw = plumbStartH.value.trim();
      if (!raw) patch.plumbStartHeightMm = null;
      else {
        const parsed = parseUserLinear(raw, settings);
        if (parsed.ok && parsed.mm >= 0) patch.plumbStartHeightMm = parsed.mm;
      }
    }
    if (isTradeExtraOwnedBy(plumbEndH, step.id, session.id) && plumbEndH) {
      const raw = plumbEndH.value.trim();
      if (!raw) patch.plumbEndHeightMm = null;
      else {
        const parsed = parseUserLinear(raw, settings);
        if (parsed.ok && parsed.mm > 0) patch.plumbEndHeightMm = parsed.mm;
      }
    }
    if (isTradeExtraOwnedBy(stationEl, step.id, session.id) && stationEl) {
      syncStationCoordinateWarningDom(session, step, stationEl);
      const raw = stationEl.value.trim();
      if (!raw) patch.stationMm = null;
      else {
        const parsed = parseUserLinear(raw, settings);
        if (parsed.ok) patch.stationMm = parsed.mm;
      }
    }
    if (isTradeExtraOwnedBy(plane, step.id, session.id) && plane)
      patch.planeKind = plane.value || null;
    if (!Object.keys(patch).length) return;
    store.setState({ session: patchMeasureMeta(session, step.id, patch) });
    if (api.persist()?.ok === false) {
      store.setState({ session });
      renderGuideStep();
    }
  }

  /**
   * @param {{ id: string }} currentStep
   * @param {import('../../domain/session.js').Session} session
   * @param {import('../../domain/session.js').MeasureEntry|undefined} prevEntry
   */
  function collectOwnedStepMetaChanges(currentStep, session, prevEntry) {
    const settings = ensureSettings(session).settings;
    /** @type {Parameters<typeof patchMeasureMeta>[2]} */
    const metaPatch = {};
    const notesEl = /** @type {HTMLTextAreaElement|null} */ ($('measure-notes'));
    if (notesEl && isFormFieldOwnedBy(notesEl, currentStep.id, session.id)) {
      const curNotes = notesEl.value ?? '';
      const prevNotes = prevEntry?.notes ?? '';
      if (curNotes !== prevNotes && (prevEntry || curNotes.trim() !== '')) {
        metaPatch.notes = curNotes;
      }
    }
    const designEl = /** @type {HTMLInputElement|null} */ ($('design-mm'));
    if (designEl && isFormFieldOwnedBy(designEl, currentStep.id, session.id)) {
      const prevDesignShown = displayReadingInWorkUnit(prevEntry?.designMm);
      if ((designEl.value ?? '') !== prevDesignShown) {
        const designRaw = designEl.value.trim();
        if (designRaw === '') {
          if (prevEntry?.designMm != null) metaPatch.designMm = null;
        } else {
          const parsed = parseUserLinear(designRaw, settings);
          if (parsed.ok && parsed.mm !== (prevEntry?.designMm ?? null)) {
            metaPatch.designMm = parsed.mm;
          }
        }
      }
    }
    /**
     * @param {string} elId
     * @param {number|null|undefined} prevVal
     * @param {boolean} allowZero
     */
    const diffLinearExtra = (elId, prevVal, allowZero) => {
      const el = /** @type {HTMLInputElement|null} */ ($(elId));
      if (!el || !isTradeExtraOwnedBy(el, currentStep.id, session.id)) return undefined;
      const prevShown = displayReadingInWorkUnit(prevVal);
      if ((el.value ?? '') === prevShown) return undefined;
      const raw = el.value.trim();
      if (!raw) return prevVal != null ? null : undefined;
      const parsed = parseUserLinear(raw, settings);
      if (!parsed.ok) return undefined;
      if (allowZero ? parsed.mm < 0 : parsed.mm <= 0) return undefined;
      return parsed.mm !== (prevVal ?? null) ? parsed.mm : undefined;
    };
    const nextStation = diffLinearExtra('station-mm', prevEntry?.stationMm, true);
    if (nextStation !== undefined) metaPatch.stationMm = nextStation;
    const nextPlumbBaseH = diffLinearExtra(
      'plumb-base-height',
      prevEntry?.plumbBaseHeightMm,
      false
    );
    if (nextPlumbBaseH !== undefined) metaPatch.plumbBaseHeightMm = nextPlumbBaseH;
    const nextPlumbPosX = diffLinearExtra('plumb-position-x', prevEntry?.plumbPositionXMm, true);
    if (nextPlumbPosX !== undefined) metaPatch.plumbPositionXMm = nextPlumbPosX;
    const nextPlumbStartH = diffLinearExtra(
      'plumb-start-height',
      prevEntry?.plumbStartHeightMm,
      true
    );
    if (nextPlumbStartH !== undefined) metaPatch.plumbStartHeightMm = nextPlumbStartH;
    const nextPlumbEndH = diffLinearExtra('plumb-end-height', prevEntry?.plumbEndHeightMm, false);
    if (nextPlumbEndH !== undefined) metaPatch.plumbEndHeightMm = nextPlumbEndH;

    /**
     * @param {string} elId
     * @param {string|null|undefined} prevVal
     */
    const diffSelectExtra = (elId, prevVal) => {
      const el = /** @type {HTMLSelectElement|null} */ ($(elId));
      if (!el || !isTradeExtraOwnedBy(el, currentStep.id, session.id)) return undefined;
      const nextVal = el.value || null;
      if (!prevEntry && nextVal === null) return undefined;
      return nextVal !== (prevVal ?? null) ? nextVal : undefined;
    };
    const nextPlumbDir = diffSelectExtra('plumb-direction', prevEntry?.plumbDirection);
    if (nextPlumbDir !== undefined) metaPatch.plumbDirection = nextPlumbDir;
    const nextMinPos = diffSelectExtra('plumb-min-position', prevEntry?.minPosition);
    if (nextMinPos !== undefined) metaPatch.minPosition = nextMinPos;
    const nextHostWall = diffSelectExtra('host-wall-id', prevEntry?.hostWallId);
    if (nextHostWall !== undefined) metaPatch.hostWallId = nextHostWall;
    const nextSwing = diffSelectExtra('door-swing', prevEntry?.swing);
    if (nextSwing !== undefined) metaPatch.swing = nextSwing;
    const nextPlane = diffSelectExtra('plane-kind', prevEntry?.planeKind);
    if (nextPlane !== undefined) metaPatch.planeKind = nextPlane;

    return metaPatch;
  }

  /**
   * Salva as leituras da etapa atual se houver algo digitado e ainda não
   * confirmado (achado #10 da auditoria de fluidez: dava pra digitar as 3
   * leituras, esquecer de tocar "Calcular as-built" e navegar embora — a
   * etapa ficava pendente em silêncio). Reaproveita onSaveMeasureDom, que
   * já existe e já mostra a mensagem de resultado.
   * @returns {{ blocked: boolean }} blocked=true quando o salvamento foi
   *   recusado (ex.: "medida extra" custom_1..10 sem nome) — quem chamou
   *   deve permanecer na etapa atual, senão a leitura digitada some (achado
   *   da revisão adversarial ao fix #10: sem este freio, o app avançava
   *   mesmo com o salvamento recusado e o aviso sumia no re-render da
   *   PRÓXIMA etapa antes do usuário conseguir ler).
   */
  function autoSaveCurrentMeasureIfNeeded() {
    const session = getSession();
    if (
      session.stage !== 'guided_measure' ||
      session.documentStatus === 'frozen' ||
      isFreeListMenuShowing()
    ) {
      return { blocked: false };
    }
    if (store.getState().lastStorageError && api.persist()?.ok === false) return { blocked: true };
    const currentStep = resolveActiveGuideStep(getSession(), store.getState().stepIndex);
    const owner = $('guide-step-view')?.dataset;
    if (owner && (owner.sessionId !== getSession().id || owner.measureId !== currentStep?.id))
      return { blocked: false };
    if (currentStep?.kind !== 'measure') return { blocked: false };
    commitFocusedMeasureControlBlur();
    const r1 = /** @type {HTMLInputElement|null} */ ($('r1'));
    const r2 = /** @type {HTMLInputElement|null} */ ($('r2'));
    const r3 = /** @type {HTMLInputElement|null} */ ($('r3'));
    const hasUnsavedInput = Boolean(r1?.value?.trim() || r2?.value?.trim() || r3?.value?.trim());
    if (!hasUnsavedInput) {
      const existingEntry = getSession().measures?.[currentStep.id];
      const metaPatch = collectOwnedStepMetaChanges(currentStep, getSession(), existingEntry);
      if (Object.keys(metaPatch).length > 0) {
        store.setState({
          session: patchMeasureMeta(getSession(), currentStep.id, metaPatch),
        });
        return { blocked: api.persist()?.ok === false };
      }
      return { blocked: false };
    }
    // Uma coleta parcial não deve desaparecer ao navegar nem substituir
    // uma medida válida por um consenso incompleto.
    const trioCompleto = Boolean(r1?.value?.trim() && r2?.value?.trim() && r3?.value?.trim());
    if (!trioCompleto) {
      clearPartialReadingWarning();
      const msg = $('measure-msg');
      if (msg) {
        msg.className = 'alert warn';
        msg.textContent = partialReadingMessage;
        msg.classList.remove('hidden');
        msg.removeAttribute?.('hidden');
        msg.scrollIntoView?.({ block: 'nearest' });
      }
      const missing = [r1, r2, r3].find((input) => input && !input.value.trim());
      missing?.setAttribute('aria-invalid', 'true');
      missing?.setAttribute('aria-errormessage', 'measure-msg');
      missing?.focus();
      return { blocked: true };
    }
    // Campos que apenas ESPELHAM o que já está gravado não são "input não
    // salvo": renderGuideStage repovoa r1/r2/r3 (e projeto/notas) a partir da
    // própria entry, então navegar depois de salvar disparava um re-save
    // idêntico. Isso revertia em silêncio um ponto aceito com "Aceitar assim
    // mesmo" (F2) — a regravação recalcula o consenso e devolve o ponto para
    // 'recoleta', apagando as-built/seguro/spreadAccepted (achado da revisão
    // adversarial, 2026-08-05).
    const entry = getSession().measures?.[currentStep.id];
    if (entry) {
      const readingsUnchanged =
        (r1?.value ?? '') === displayReadingInWorkUnit(entry.reading1) &&
        (r2?.value ?? '') === displayReadingInWorkUnit(entry.reading2) &&
        (r3?.value ?? '') === displayReadingInWorkUnit(entry.reading3);
      if (readingsUnchanged) {
        const metaPatch = collectOwnedStepMetaChanges(currentStep, getSession(), entry);
        const pressedChip =
          $('inst-tape')?.getAttribute('aria-pressed') === 'true'
            ? 'tape'
            : $('inst-d9')?.getAttribute('aria-pressed') === 'true'
              ? 'd9'
              : null;
        const instrumentChanged = Boolean(
          pressedChip && pressedChip !== (entry.instrument ?? null)
        );
        if (Object.keys(metaPatch).length === 0 && !instrumentChanged) {
          return { blocked: false };
        }
        let nextSession = getSession();
        if (Object.keys(metaPatch).length > 0) {
          nextSession = patchMeasureMeta(nextSession, currentStep.id, metaPatch);
        }
        if (instrumentChanged && pressedChip) {
          nextSession = setMeasureInstrument(nextSession, currentStep.id, pressedChip);
        }
        store.setState({ session: nextSession });
        return { blocked: api.persist()?.ok === false };
      }
    }
    const saveResult = onSaveMeasureDom();
    return {
      blocked: ['missing_custom_label', 'storage_failed'].includes(saveResult?.reason || ''),
    };
  }

  /**
   * Home / Ajustes / troca de cômodo: mesmo contrato de Próxima/Anterior.
   */
  function prepareLeaveMeasure() {
    flushNoteAutosave();
    const saved = autoSaveCurrentMeasureIfNeeded();
    if (saved.blocked) return saved;
    guide.persistCurrentStep?.();
    return { blocked: false };
  }

  function onNextDom() {
    if (prepareLeaveMeasure().blocked) return;
    const r = guide.onNext();
    if (r?.reason === 'storage_failed' || r?.kind === 'storage_failed') {
      showStorageFailedMsg();
      return;
    }
    if (r.kind === 'review') {
      api.setStageVisibility();
    } else {
      $('measure-msg')?.classList.add('hidden');
      renderGuideStep();
    }
  }

  function onPrevDom() {
    // Mesma proteção de onNextDom/onBackToListDom/onSetGuideModeDom: sem
    // isto, digitar 3 leituras e tocar "Anterior" (em vez de "Próxima")
    // perdia esse dado em silêncio do mesmo jeito.
    if (prepareLeaveMeasure().blocked) return;
    const prev = guide.onPrev();
    if (prev?.reason === 'storage_failed') {
      showStorageFailedMsg();
      return;
    }
    if (prev.ok) {
      $('measure-msg')?.classList.add('hidden');
      renderGuideStep();
    }
  }

  function onStartGuide() {
    intakeDraft.persistIntakeDraftNow();
    let session = getSession();
    const roomInput = /** @type {HTMLInputElement|null} */ ($('room-name'));
    const roomVal = roomInput?.value?.trim() || '';
    if (roomVal) session = setRoomName(session, roomVal);
    session = setBasicDescription(
      session,
      /** @type {HTMLTextAreaElement|null} */ ($('description'))?.value || ''
    );
    session = ensureScope(session);
    const profileId =
      /** @type {HTMLSelectElement|null} */ ($('cfg-profile'))?.value ||
      session.surveyScope.profileId;
    if (profileId !== session.surveyScope.profileId) {
      const customProfiles = api.listCustomProfiles?.() || api.ctx.customProfiles?.list?.() || [];
      session = setSurveyProfile(session, profileId, { customProfiles });
    }
    session = {
      ...setSessionSettings(session, readSettingsFromForm($)),
      surveyorName: clampSurveyText(
        /** @type {HTMLInputElement|null} */ ($('surveyor'))?.value || '',
        SURVEYOR_NAME_MAX
      ),
      roomType: session.surveyScope.profileId,
    };
    const draftedKind =
      /** @type {HTMLSelectElement|null} */ ($('survey-project-kind'))?.value || 'room';
    const draftedName =
      /** @type {HTMLInputElement|null} */ ($('survey-project-new-name'))?.value?.trim() || '';
    const goalTouched = $('survey-project-panel')?.dataset?.goalTouched === '1';
    if (
      !isRealSurveyProject(session) &&
      listSurveyProjects(session, { includeArchived: true }).length > 0 &&
      !goalTouched &&
      !draftedName
    ) {
      const err = $('intake-error');
      if (err) {
        err.textContent =
          session.settings?.locale === 'en-US'
            ? 'Select an existing survey project or create a new one before measuring.'
            : 'Selecione um projeto de coleta existente ou crie um novo antes de medir.';
        err.classList.remove('hidden');
      }
      $('survey-project-panel')?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      return;
    }
    let sessionToAdvance = session;
    if (!isRealSurveyProject(session)) {
      if (
        draftedKind &&
        draftedKind !== 'room' &&
        Object.prototype.hasOwnProperty.call(PROJECT_KINDS, draftedKind)
      ) {
        sessionToAdvance = addSurveyProject(session, {
          name: draftedName || PROJECT_KINDS[draftedKind],
          kind: draftedKind,
        });
      } else {
        sessionToAdvance = beginSurveyProject(session, 'room');
        if (draftedName) {
          sessionToAdvance = updateSurveyProject(sessionToAdvance, { name: draftedName });
        }
      }
    }
    const result = advanceFromIntake(sessionToAdvance);
    const err = $('intake-error');
    if (!result.ok) {
      if (err) {
        err.textContent = /** @type {{ ok: false, session: object, reason: string }} */ (
          result
        ).reason;
        err.classList.remove('hidden');
      }
      return;
    }
    const previous = getSession();
    store.setState({ session: result.session });
    guide.restoreStepIndex();
    guide.persistCurrentStep();
    if (api.persist()?.ok === false) {
      store.setState({ session: previous });
      showStorageFailedMsg();
      return;
    }
    api.setStageVisibility();
    syncWakeLockForStage();
    // Entrada no topo: renderGuideStep() (chamado dentro de
    // setStageVisibility → renderGuidePanel) já cuida disso — achado §4.e.
  }

  function goToReviewDom() {
    // Mesma proteção — "Ir à revisão" é a ação mais comum de sair do guia
    // (fechar o levantamento); sem isto, a ÚLTIMA medida digitada mas não
    // salva sumia bem na hora de gerar o relatório.
    if (prepareLeaveMeasure().blocked) return;
    const previous = { session: getSession(), stepIndex: store.getState().stepIndex };
    store.setState({ session: goToReview(getSession()) });
    guide.persistCurrentStep();
    if (api.persist()?.ok === false) {
      store.setState(previous);
      showStorageFailedMsg();
      return;
    }
    api.setStageVisibility();
  }

  function backToIntakeDom() {
    if (prepareLeaveMeasure().blocked) return;
    const previous = { session: getSession(), stepIndex: store.getState().stepIndex };
    guide.persistCurrentStep();
    store.setState({ session: { ...getSession(), stage: 'intake' } });
    if (api.persist()?.ok === false) {
      store.setState(previous);
      showStorageFailedMsg();
      return;
    }
    api.setStageVisibility();
    api.renderIntake();
  }

  function backToGuideDom() {
    const previous = { session: getSession(), stepIndex: store.getState().stepIndex };
    store.setState({ session: backToGuide(getSession()) });
    if (api.persist()?.ok === false) {
      store.setState(previous);
      showStorageFailedMsg();
      return;
    }
    api.setStageVisibility();
  }

  return {
    displayReadingInWorkUnit,
    renderFinalBox,
    renderGuideStep,
    renderGuidePanel,
    onOpenStepFromList,
    openIntakeField,
    onAddElementDom,
    onBackToListDom,
    onRemoveWallExtraDom,
    onAdvanceSequenceDom,
    onSaveMeasureDom,
    onAcceptSpreadDom,
    onVoiceReadingDom,
    onVoiceConfirmDom,
    onVoiceCancelDom,
    onClearLastReadingDom,
    refreshVoiceReadingAvailability,
    onLaserReadingDom,
    onLaserRemoteMeasureDom,
    onLaserRemoteCancelDom,
    refreshLaserReadingAvailability,
    onFieldConfirmDom,
    setFieldActionBarVisible,
    isFreeListMenuShowing,
    onMarkAbsentDom,
    onNaReasonDom,
    onClearAbsentDom,
    onRedoMeasureDom,
    onInstrumentChipDom,
    updateLivePreviewFromForm,
    onReadingInput,
    onReadingKeydown,
    syncWakeLockForStage,
    onSaveNoteDom,
    queueNoteAutosave,
    onTradeExtraInputDom,
    onTradeExtraChangeDom,
    persistDatumFields,
    showStorageFailedMsg,
    onNextDom,
    onPrevDom,
    onStartGuide,
    goToReviewDom,
    backToIntakeDom,
    backToGuideDom,
    autoSaveCurrentMeasureIfNeeded,
    flushCompleteUnsavedMeasure: () => guide.flushCompleteUnsavedMeasure?.(),
    prepareLeaveMeasure,
    // Modo Profissional — expostos pra wiring ÚNICO em domShell.js (barra
    // fixa #pro-action-bar, HTML estático, não é re-renderizada a cada
    // toque como o resto do painel do guia).
    onProAddWallDom,
    onProAddOpeningStartDom,
    onProToggleCloseDom,
    onProFinishOpenDom,
  };
}
