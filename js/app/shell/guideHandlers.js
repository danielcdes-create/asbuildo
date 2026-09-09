// @ts-check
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
  setSurveyModule,
  optIntoSurveyKind,
  markMeasureAbsent,
  markMeasureLater,
  setMeasureInstrument,
  clearMeasureAbsent,
  hasOptedIntoSurveyKind,
} from '../../domain/session.js';
import { patchSurveyDocument } from '../../domain/surveyDocument.js';
import {
  formatLabeledMeasure,
  formatTripleStats,
  getMeasureRole,
} from '../../domain/dimensions.js';
import {
  parseCountableStep,
  listAddableElements,
  moduleIdForCountKey,
} from '../../domain/profiles.js';
import { formatWorkUnitInput, parseUserLinear } from '../../domain/units.js';
import { resolveSpreadToleranceMm } from '../../domain/consensus.js';
import { sampleModeForMeasureId } from '../../domain/sampleStrategy.js';
import {
  renderGuideStage,
  updateGuideProgress,
  renderLiveMeasurePreview,
} from '../../ui/guideView.js';
import { renderFreeGuideList } from '../../ui/freeGuideView.js';
import { renderProGuideView } from '../../ui/proGuideView.js';
import {
  walkProSequence,
  isProSequenceItemStepId,
  PRO_EXCLUDED_COUNT_KEYS,
  proFieldPositionForStep,
  wallDetailFromMeasureId,
} from '../../domain/proSequence.js';
import { t, tMeasureLabel, tAxisWord } from '../../domain/i18n.js';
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
    if (entry.needsRecollect || entry.asBuiltMm == null) {
      box.classList.add('recollect');
      const band =
        entry.minMm != null && entry.maxMm != null
          ? t('guide.final.interval', loc, {
              min: fmt(entry.minMm),
              max: fmt(entry.maxMm),
            })
          : '';
      const stepNow = stepsForSession(getSession())[store.getState().stepIndex];
      const spatialRecollect =
        (entry.sampleMode || (stepNow ? sampleModeForMeasureId(stepNow.id) : 'repeat')) ===
        'spatial';
      const body = spatialRecollect
        ? t('guide.final.recollectSpatial', loc)
        : t('guide.final.recollectBody', loc, {
            tol: String(s.settings.toleranceMm),
          });
      box.innerHTML = `<div class="value">${escapeHtml(t('guide.final.recollectTitle', loc))}</div>
      <div>${escapeHtml(body)}${escapeHtml(band)}</div>`;
    } else {
      box.classList.remove('recollect');
      const method = entry.usedMedianForOutlier
        ? t('guide.final.methodMedian', loc)
        : t('guide.final.methodMean', loc);
      const step = stepsForSession(getSession())[store.getState().stepIndex];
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
      <div><strong>${escapeHtml(t('guide.final.safe', loc))}</strong> ${fmt(entry.safeMm)}</div>
      <div><strong>${escapeHtml(t('guide.final.stats', loc))}</strong> ${escapeHtml(formatTripleStats(entry, s.settings))}</div>
      ${spatialNote}`;
    }
  }

  function renderGuideStep() {
    pendingVoiceHit = null;
    showVoiceConfirmUi(false);
    const session = getSession();
    // Modo Profissional nunca teve "ponto N de M" com sentido (a lista não
    // é sequencial nem tem tamanho fixo) — computado ANTES de renderGuideStage
    // pra usar session.currentStepId já correto (setado por quem navegou
    // até aqui, mesma premissa de hideStepNav abaixo).
    const isPro = session.guideViewMode === 'pro';
    const proQueue = store.getState().proActiveCreationQueue;
    const proFieldPosition =
      isPro && session.currentStepId
        ? proFieldPositionForStep(session, session.currentStepId)
        : null;
    const proActiveChain =
      isPro && Array.isArray(proQueue) && proQueue[0] === session.currentStepId;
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
      hideStepNav:
        (session.guideViewMode === 'list' && store.getState().guideListSubview === 'form') || isPro,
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
        proSequence.onPositionReferenceChange(id, reference, anchor);
        renderGuideStep();
      },
      renderGuideStep,
    });
    store.setState({ session: out.session, stepIndex: out.stepIndex });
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
    if (out.session.guideViewMode !== 'list') {
      $('btn-to-review')?.classList.remove('hidden');
    }
    const hint = $('guide-perimeter-hint');
    if (hint) {
      const card = formatGuidePerimeterHint(getSession());
      hint.classList.toggle('hidden', !card.show);
      hint.className = `alert${card.ok ? ' success' : ' warn'}${card.show ? '' : ' hidden'}`;
      hint.textContent = card.show ? card.text : '';
    }
    pinCollectField();
  }

  /**
   * Último alvo de coleta que já pinçamos — evita puxar o scroll no meio
   * da digitação quando o painel só re-renderiza o mesmo passo.
   * @type {string}
   */
  let lastCollectPinKey = '';

  /**
   * Continuidade: ao trocar de medida/tela, a viewport vai para o campo
   * de coleta (não para o topo com fotos/ilustração). Foca a primeira
   * leitura vazia. Síncrono — setTimeout pra foco já atrasou o campo
   * o bastante pra a pessoa achar que "nada aconteceu" (fotos no topo).
   */
  function pinCollectField() {
    const session = getSession();
    const pending = store.getState().proPendingAction;
    const subview = store.getState().guideListSubview === 'form' ? 'form' : 'menu';
    const step = stepsForSession(session)[store.getState().stepIndex];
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

    if (pending) return;

    if (isFreeListMenuShowing()) {
      const root = typeof document !== 'undefined' ? document : null;
      const cta =
        /** @type {HTMLElement|null} */ (root?.querySelector?.('[data-pro-coach-add-wall]')) ||
        /** @type {HTMLElement|null} */ (root?.querySelector?.('.pro-coach'));
      if (cta && typeof cta.scrollIntoView === 'function') {
        cta.scrollIntoView({ block: 'start', behavior: 'auto' });
        if (cta.matches('button')) cta.focus();
      }
      return;
    }

    const form = $('measure-form');
    const title = $('step-title');
    if (step?.kind === 'measure' && form && !form.classList.contains('hidden')) {
      /** @type {HTMLInputElement|null} */
      let empty = null;
      for (const id of ['r1', 'r2', 'r3']) {
        const el = /** @type {HTMLInputElement|null} */ ($(id));
        if (el && !String(el.value || '').trim()) {
          empty = el;
          break;
        }
      }
      const dropReference =
        /^pro_wall_\d+_ceiling_drop_/.test(step.id) || /_position_[xyz]$/.test(step.id)
          ? $('pro-drop-reference')
          : null;
      const pin = dropReference || empty || $('r1') || form;
      if (pin && typeof pin.scrollIntoView === 'function') {
        pin.scrollIntoView({ block: dropReference ? 'start' : 'center', behavior: 'auto' });
      }
      if (empty && typeof empty.focus === 'function')
        empty.focus({ preventScroll: Boolean(dropReference) });
      return;
    }
    if (title && typeof title.scrollIntoView === 'function') {
      title.scrollIntoView({ block: 'start', behavior: 'auto' });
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
    const session = getSession();
    const isMenuMode = session.guideViewMode === 'list' || session.guideViewMode === 'pro';
    return isMenuMode && store.getState().guideListSubview !== 'form';
  }

  /**
   * Dispatcher do painel do guia: decide entre lista livre (Modo Livre),
   * builder sequencial (Modo Profissional) ou formulário de etapa de sempre
   * (wizard, ou lista/pro com subview 'form' — uma linha/campo foi tocado).
   * Chamado por setStageVisibility() e por qualquer ação que troque entre
   * as sub-telas; renderGuideStep() continua fazendo só o formulário, sem
   * saber que Modo Livre/Profissional existem.
   *
   * Modo Profissional NÃO tem troca em runtime pro Guiado/Lista livre (o
   * percurso livre não cabe no catálogo fixo dos outros 2 modos — decisão
   * de produto confirmada) — o segmented-control fica escondido por
   * completo, não só desabilitado.
   */
  function renderGuidePanel() {
    const session = getSession();
    const mode =
      session.guideViewMode === 'list'
        ? 'list'
        : session.guideViewMode === 'pro'
          ? 'pro'
          : 'wizard';
    const subview = store.getState().guideListSubview === 'form' ? 'form' : 'menu';
    const showList = mode === 'list' && subview === 'menu';
    const showPro = mode === 'pro' && subview === 'menu';
    const inListForm = mode === 'list' && subview === 'form';
    const inProForm = mode === 'pro' && subview === 'form';

    const wizardBtn = /** @type {HTMLButtonElement|null} */ ($('btn-guide-mode-wizard'));
    const listBtn = /** @type {HTMLButtonElement|null} */ ($('btn-guide-mode-list'));
    wizardBtn?.setAttribute('aria-pressed', String(mode === 'wizard'));
    listBtn?.setAttribute('aria-pressed', String(mode === 'list'));
    $('guide-mode-toggle-wrap')?.classList.toggle('hidden', mode === 'pro');

    // Chip "Modo Profissional" no cabeçalho — único indicador de modo que
    // sobra quando o segmented-control é escondido (achado P3-1 da
    // auditoria de UX: nada na tela dizia em que modo o guia estava).
    const modeBadge = $('guide-mode-badge');
    if (modeBadge) {
      modeBadge.classList.toggle('hidden', mode !== 'pro');
      if (mode === 'pro') modeBadge.textContent = 'Modo Profissional';
    }

    // Modo Profissional mostra a lista não-posicional reaproveitada
    // (segurança, pé-direito padrão, pilar, MEP, acabamentos, extras) JUNTO
    // com o builder sequencial — não em vez dele. O builder cobre só o que
    // é posicional (paredes/aberturas hospedadas), já filtrado fora da
    // lista reaproveitada (isProSequenceItemStepId).
    $('pro-other-measures-heading')?.classList.toggle('hidden', !showPro);
    $('free-guide-prerequisites')?.classList.toggle('hidden', !(showList || showPro));
    $('free-guide-list')?.classList.toggle('hidden', !(showList || showPro));
    $('pro-guide-view')?.classList.toggle('hidden', !showPro);
    $('guide-step-view')?.classList.toggle('hidden', showList || showPro);

    // Barra fixa do Modo Profissional (#pro-action-bar) — só aparece no
    // menu do builder e nunca junto de um picker aberto (a única ação
    // válida ali é responder o picker) nem junto de #field-action-bar
    // (achado P0-1 da auditoria de UX: os 3 botões viviam dentro do fluxo
    // normal, a até 4 telas de rolagem com a timeline cheia).
    const pendingAction = store.getState().proPendingAction;
    $('panel-guide')?.classList.toggle('pro-wall-context', showPro && Boolean(pendingAction));
    const showProActionBar = showPro && !pendingAction;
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
    const { done, total, measured, na, recollect } = measureProgressForSession(session);
    updateGuideProgress($, {
      done,
      total,
      measured,
      na,
      recollect,
      profileId: ensureScope(session).surveyScope.profileId,
      locale: ensureSettings(session).settings.locale,
    });

    // Achado #2 da auditoria de fluidez: Anterior/Próxima ficavam visíveis e
    // clicáveis por baixo da lista (não só quando um formulário estava
    // aberto pela lista) — tocar neles mudava a etapa atual sem nada
    // aparecer na tela. Escondidos em QUALQUER sub-tela do modo Lista
    // livre/Profissional, não só na de formulário — nos dois não existe
    // "próxima etapa" linear que faça sentido.
    $('btn-prev')?.classList.toggle('hidden', mode === 'list' || mode === 'pro');
    $('btn-next')?.classList.toggle('hidden', mode === 'list' || mode === 'pro');
    // Chevrons ‹ › da barra de polegar também navegavam o array ESTÁTICO
    // inteiro em modo pro (achado P0-3 da auditoria de UX: 6 toques em ‹ a
    // partir de "Parede 4" levavam até "Soleira 1", abandonando a fila de
    // criação em silêncio) — em modo pro não existe "etapa anterior/
    // próxima" linear, então somem junto com btn-prev/btn-next.
    $('btn-field-prev')?.classList.toggle('hidden', mode === 'pro');
    $('btn-field-next')?.classList.toggle('hidden', mode === 'pro');
    const backBtn = $('btn-back-to-list');
    backBtn?.classList.toggle('hidden', !(inListForm || inProForm));
    if (backBtn) backBtn.textContent = inProForm ? '◀ Voltar à sequência' : '◀ Voltar à lista';
    const currentForExtra = stepsForSession(session)[store.getState().stepIndex];
    const wallExtra = currentForExtra ? wallDetailFromMeasureId(currentForExtra.id) : null;
    $('btn-remove-wall-extra')?.classList.toggle('hidden', !(inProForm && wallExtra));
    const advanceBtn = /** @type {HTMLButtonElement|null} */ ($('btn-advance-sequence'));
    advanceBtn?.classList.toggle('hidden', !(inListForm || inProForm));
    if (advanceBtn && (inListForm || inProForm)) {
      const loc = locale();
      advanceBtn.textContent = inProForm
        ? t('guide.nav.advanceSequence', loc)
        : t('guide.nav.advanceList', loc);
      const current = stepsForSession(session)[store.getState().stepIndex];
      const nextId = current ? adjacentCollectableMeasureId(session, current.id, 1) : null;
      advanceBtn.disabled = !nextId;
    }

    // Na lista (menu), "Ir à revisão" é sempre a única saída visível — o
    // cálculo de "última etapa do Guiado" (achado #4) fica em
    // renderGuideStep(), chamado abaixo no branch de formulário, que roda
    // de novo com o stepIndex já correto.
    if (showList || showPro) $('btn-to-review')?.classList.remove('hidden');

    if (showList) {
      // Menu da lista: sem formulário — esconde barra de polegar.
      setFieldActionBarVisible(false);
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
        onPresenceYes: onPresenceYesDom,
      });
    } else if (showPro) {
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
        onDismissCountKey: onDismissExtraDom,
        onPresenceYes: onPresenceYesDom,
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
        onMeasureElementSize: (id) => {
          proSequence.onMeasureElementSize(id);
          renderGuidePanel();
        },
        onStartPosition: (id, detail) => {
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
  }

  function onOpenStepFromList(stepId) {
    const r = guide.openGuideAtStepId(stepId);
    if (r.ok) {
      renderGuidePanel();
    }
  }

  // --- Modo Profissional: handlers DOM finos sobre proSequenceController ---
  // Cada um só chama o controller (que já persiste/atualiza a store) e
  // re-renderiza; nenhuma lógica de domínio mora aqui.

  function onProAddWallDom() {
    proSequence.onAddWall();
    renderGuidePanel();
  }

  function onProAddOpeningStartDom() {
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
    proSequence.onHostWallChosen(typeId, hostWallId);
    renderGuidePanel();
  }

  /**
   * @param {string} wallItemId
   * @param {number} turnDeg
   * @param {'left'|'right'} turnDirection
   */
  function onProTurnChosenDom(wallItemId, turnDeg, turnDirection) {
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
    proSequence.onToggleWallDetail(wallItemId, detail, enabled);
    renderGuidePanel();
  }

  /** @param {string} openingId */
  function onProRemoveOpeningDom(openingId) {
    proSequence.onRemoveOpening(openingId);
    renderGuidePanel();
  }

  function onProUndoLastDom() {
    proSequence.onUndoLast();
    renderGuidePanel();
  }

  function onProCloseSequenceDom() {
    proSequence.onCloseSequence();
    renderGuidePanel();
  }

  function onProReopenSequenceDom() {
    proSequence.onReopenSequence();
    renderGuidePanel();
  }

  /**
   * Um único botão estático (#pro-btn-toggle-close, em #pro-action-bar)
   * cobre as duas ações — o texto/estado já é sincronizado em
   * renderGuidePanel() a partir de session.proSequenceClosed.
   */
  function onProFinishOpenDom() {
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
  /**
   * Modo Profissional: "Não tem" num extra opcional (pilar, viga…) desliga
   * o módulo — some da lista em vez de ficar como 5 pontos obrigatórios
   * de um elemento que talvez nem exista no cômodo.
   * @param {string} countKey
   */
  function onDismissExtraDom(countKey) {
    const moduleId = moduleIdForCountKey(countKey);
    if (!moduleId) return;
    store.setState({ session: setSurveyModule(getSession(), moduleId, false) });
    api.persist();
    renderGuidePanel();
  }

  function onPresenceYesDom(kind, stepId) {
    store.setState({ session: optIntoSurveyKind(getSession(), kind) });
    api.persist();
    if (stepId) onOpenStepFromList(stepId);
    else renderGuidePanel();
  }

  function onAddElementDom(countKey) {
    const before = getSession();
    // Perfis podem disponibilizar uma primeira instância (ex.: uma mesa),
    // mas disponibilizar não é o mesmo que o usuário ter pedido a medição.
    // No primeiro toque, abra essa instância. Só os toques seguintes somam
    // uma nova, evitando que "adicionar mesa" abra Mesa 2.
    if (!hasOptedIntoSurveyKind(before, countKey)) {
      const session = optIntoSurveyKind(before, countKey);
      store.setState({ session });
      const stepId = firstStepIdForAddedInstance(session, countKey, 1);
      if (stepId) {
        const r = guide.openGuideAtStepId(stepId);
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
    if (r.ok) {
      renderGuidePanel();
    }
  }

  /** @param {'wizard'|'list'} mode */
  function onSetGuideModeDom(mode) {
    // Mesma proteção do onNextDom/onBackToListDom: trocar de modo com
    // leituras digitadas mas não salvas também perdia esse dado em
    // silêncio ao trocar a tela de baixo do usuário.
    if (autoSaveCurrentMeasureIfNeeded().blocked) return;
    guide.onSetGuideViewMode(mode);
    renderGuidePanel();
  }

  function onRemoveWallExtraDom() {
    const session = getSession();
    const current = stepsForSession(session)[store.getState().stepIndex];
    const extra = current ? wallDetailFromMeasureId(current.id) : null;
    if (!extra) return;
    const wall = (session.proSequence || []).find(
      (it) => it.kind === 'wall' && it.order === extra.order
    );
    if (!wall) return;
    proSequence.onToggleWallDetail(wall.id, extra.detail, false);
    renderGuidePanel();
  }

  function onBackToListDom() {
    // Mesma proteção do onNextDom (achado #10 + revisão adversarial): sem
    // isto, "Voltar à lista" com leituras digitadas mas não salvas perdia
    // esse dado em silêncio — mesmo risco de "Próxima etapa", só que sem
    // aviso nenhum antes desta correção.
    if (autoSaveCurrentMeasureIfNeeded().blocked) return;
    // Modo Profissional: sair do formulário no meio de uma fila de criação
    // abandona o resto da fila (o item fica parcialmente preenchido — dá
    // pra completar depois via "Editar" na timeline; nunca perde o que já
    // foi salvo). proPendingAction também reseta — não faz sentido reabrir
    // um picker de ângulo/tipo depois de sair do formulário.
    store.setState({
      guideListSubview: 'menu',
      proActiveCreationQueue: null,
      proPendingAction: null,
    });
    renderGuidePanel();
  }

  function onSaveMeasureDom() {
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
      let text = r.result.ok
        ? t('guide.msg.asBuiltOk', loc, {
            asBuilt: fmt(r.result.asBuiltMm),
            safe: fmt(r.result.safeMm),
          })
        : r.result.reason || t('guide.msg.recollectNeeded', loc);
      const hasWarnings = Array.isArray(r.warnings) && r.warnings.length > 0;
      if (hasWarnings) text += ' ' + r.warnings.join(' ');
      msg.className = r.result.ok && !hasWarnings ? 'alert success' : 'alert warn';
      msg.textContent = text;
      msg.classList.remove('hidden');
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
        `Medida aceita com spread de ${r.entry.spreadMm ?? '—'} mm — marcada para conferir. ` +
        `As-built = mediana (${fmt(r.entry.asBuiltMm)}); seguro = mínimo (${fmt(r.entry.safeMm)}).`;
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
    pendingVoiceHit = null;
    showVoiceConfirmUi(false);
    const msg = $('voice-reading-msg');
    if (msg) {
      msg.textContent = 'Leitura por voz cancelada — nada foi gravado.';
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
      msg.textContent = `Leitura confirmada: ${hit.fieldText} (${fmt(hit.mm)}).`;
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
    const msg = $('voice-reading-msg');
    const showVoiceMsg = (text) => {
      if (!msg) return;
      msg.textContent = text;
      msg.classList.remove('hidden');
    };
    if (!hasVoiceCloudConsent()) {
      const ok = window.confirm(
        'O reconhecimento de voz do Chrome envia o áudio à nuvem Google. Continuar?'
      );
      if (!ok) {
        showVoiceMsg('Voz cancelada — o áudio não sai do aparelho sem este consentimento.');
        return;
      }
      grantVoiceCloudConsent();
    }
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
    let rec;
    try {
      rec = new Ctor();
    } catch {
      showVoiceMsg('Não foi possível iniciar o microfone.');
      return;
    }
    rec.lang = 'pt-BR';
    rec.interimResults = false;
    rec.maxAlternatives = 3;
    const btn = $('btn-voice-reading');
    btn?.setAttribute('aria-pressed', 'true');
    const done = () => btn?.setAttribute('aria-pressed', 'false');
    showVoiceMsg('Ouvindo… fale só o número (ex.: “dois mil seiscentos e cinquenta”).');
    rec.onend = () => done();
    rec.onerror = (/** @type {any} */ e) => {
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
        showVoiceMsg(`Não entendi “${alts[0] || ''}” como medida — fale só o número.`);
        return;
      }
      pendingVoiceHit = { mm: hit.mm, fieldText: hit.fieldText };
      showVoiceConfirmUi(true);
      showVoiceMsg(
        `Entendi ${fmt(hit.mm)} (${hit.fieldText}). Confirme para gravar na leitura vazia.`
      );
    };
    try {
      rec.start();
    } catch {
      done();
      showVoiceMsg('Não foi possível iniciar o microfone.');
    }
  }

  const LASER_INSECURE_MSG =
    'Trena BLE indisponível nesta URL: o Chrome só libera Web Bluetooth em origem segura (https:// ou localhost). Pelo IP da rede local não funciona — abra a URL https://…ts.net do `npm start` (Tailscale) ou localhost via adb reverse.';

  let laserBusy = false;
  let laserListening = false;
  /** @type {null | (() => void)} */
  let laserUnsub = null;
  /** @type {null | (() => void)} */
  let laserDisconnectUnsub = null;

  function showLaserMsg(text) {
    const msg = $('laser-reading-msg');
    if (!msg) return;
    msg.textContent = text;
    msg.classList.remove('hidden');
  }

  function setLaserListeningUi(on) {
    laserListening = on;
    const btn = $('btn-laser-reading');
    btn?.setAttribute('aria-pressed', String(on));
    if (btn) btn.textContent = on ? '📡 Trena · ligada' : '📡 Trena';
  }

  function stopLaserListen() {
    laserUnsub?.();
    laserUnsub = null;
    setLaserListeningUi(false);
  }

  function isMeasureFormActive() {
    const form = $('measure-form');
    const stepView = $('guide-step-view');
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
   * @param {{ ok: true, mm: number }} reading
   */
  function applyLaserReading(reading) {
    if (!isMeasureFormActive()) {
      showLaserMsg(
        `MEASURE ${fmt(reading.mm)} — abra uma etapa de medida para gravar (trena continua ligada).`
      );
      return;
    }
    const target = nextEmptyReadingInput();
    if (!target) {
      showLaserMsg(
        '3/3 preenchidas. Confirme a etapa; na próxima, aperte MEASURE de novo (trena continua ligada).'
      );
      return;
    }
    const fieldText = displayReadingInWorkUnit(reading.mm);
    target.value = fieldText;
    target.dispatchEvent(new Event('input', { bubbles: true }));
    updateLivePreviewFromForm();
    onInstrumentChipDom('d9');
    const filled = ['r1', 'r2', 'r3'].filter((id) => {
      const el = /** @type {HTMLInputElement|null} */ ($(id));
      return Boolean(el?.value.trim());
    }).length;
    const n = target.id.replace('r', '');
    if (filled >= 3) {
      showLaserMsg(
        `Leitura ${n}: ${fieldText} (${fmt(reading.mm)}). 3/3 — confirme. A trena continua ligada.`
      );
    } else {
      showLaserMsg(
        `Leitura ${n}: ${fieldText} (${fmt(reading.mm)}). Aperte MEASURE de novo (${filled}/3).`
      );
    }
  }

  function refreshLaserReadingAvailability() {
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
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      showLaserMsg(LASER_INSECURE_MSG);
      return;
    }
    if (!laser?.isAvailable?.()) {
      showLaserMsg('Web Bluetooth indisponível neste navegador (use Chrome no PC).');
      return;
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
    setLaserListeningUi(true);
    try {
      const already = Boolean(laser.isConnected?.());
      if (!already) {
        showLaserMsg('Buscando chaves da trena…');
        const creds = await laser.resolveCredentials();
        if (!creds) {
          stopLaserListen();
          const pasted =
            typeof window !== 'undefined'
              ? window.prompt(
                  'Sem chaves neste aparelho (Tailscale não entrega GET). Cole o JSON {uuid, localKey, deviceId} do PC em localhost:'
                )
              : '';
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
        showLaserMsg('Conectando… aceite o pareamento no Chrome e deixe a trena ligada (LINK).');
        await laser.connect(creds);
      }
      if (typeof laser.onDisconnected === 'function' && !laserDisconnectUnsub) {
        laserDisconnectUnsub = laser.onDisconnected(() => {
          laserUnsub = null;
          setLaserListeningUi(false);
          showLaserMsg('Trena desconectou. Toque 📡 Trena para religar.');
        });
      }
      if (typeof laser.subscribeMeasures !== 'function') {
        showLaserMsg('Conectado. Aperte MEASURE na trena.');
        const reading = await laser.waitForMeasure({ timeoutMs: 90000 });
        applyLaserReading(reading);
        stopLaserListen();
        return;
      }
      laserUnsub = laser.subscribeMeasures(applyLaserReading);
      showLaserMsg('Trena ligada. Aperte MEASURE — as 3 leituras entram sozinhas.');
    } catch (err) {
      stopLaserListen();
      const text = err instanceof Error ? err.message : String(err);
      if (/User cancelled|cancelled|NotFound/i.test(text)) {
        showLaserMsg('Pareamento cancelado. Toque de novo e escolha o aparelho TY.');
      } else {
        showLaserMsg(text || 'Não foi possível ler a trena.');
      }
    } finally {
      laserBusy = false;
    }
  }

  /**
   * Confirmar na barra de polegar: salva e avança se OK.
   * No-op no menu da Lista livre (form oculto).
   */
  function onFieldConfirmDom() {
    if (isFreeListMenuShowing()) return;
    const step = stepsForSession(getSession())[store.getState().stepIndex];
    if (!step || step.kind !== 'measure') return;
    const r = onSaveMeasureDom();
    if (r?.reason === 'missing_custom_label') return;
    if (!r?.result?.ok) return;
    const mode = getSession().guideViewMode;
    if (mode === 'pro') {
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
    if (mode === 'list') {
      if (advanceToNextCollectable(step.id)) return;
      onBackToListDom();
      return;
    }
    onNextDom();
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
    if (autoSaveCurrentMeasureIfNeeded().blocked) return;
    const step = stepsForSession(getSession())[store.getState().stepIndex];
    if (!step) return;
    if (advanceToNextCollectable(step.id)) return;
    onBackToListDom();
  }

  function onMarkAbsentDom() {
    // Abre chips de motivo em vez de marcar direto
    const chips = $('na-reason-chips');
    if (chips) {
      chips.classList.toggle('hidden');
      return;
    }
    guide.onMarkAbsent();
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
    const state = store.getState();
    const step = stepsForSession(state.session)[state.stepIndex];
    if (!step || step.kind !== 'measure') return;
    const note = naReasonNote(reason, locale());
    const notesEl = /** @type {HTMLInputElement|null} */ ($('measure-notes'));
    if (notesEl && !notesEl.value.trim()) notesEl.value = note;
    let session = state.session;
    if (reason === 'later') {
      session = markMeasureLater(session, step.id, notesEl?.value || note);
    } else {
      session = markMeasureAbsent(session, step.id, notesEl?.value || note);
    }
    store.setState({ session });
    api.persist();
    $('na-reason-chips')?.classList.add('hidden');
    const msg = $('measure-msg');
    if (msg) {
      msg.className = 'alert success';
      msg.textContent =
        reason === 'later'
          ? 'Marcado para medir depois (pendência na revisão).'
          : t('guide.msg.markedAbsent', locale());
      msg.classList.remove('hidden');
    }
    renderGuideStep();
  }

  function onClearAbsentDom() {
    const state = store.getState();
    const step = stepsForSession(state.session)[state.stepIndex];
    if (!step) return;
    // clearMeasureAbsent também limpa “later”
    store.setState({ session: clearMeasureAbsent(state.session, step.id) });
    api.persist();
    const msg = $('measure-msg');
    if (msg) {
      msg.className = 'alert success';
      msg.textContent = t('guide.msg.clearAbsent', locale());
      msg.classList.remove('hidden');
    }
    renderGuideStep();
  }

  function onRedoMeasureDom() {
    const state = store.getState();
    const step = stepsForSession(state.session)[state.stepIndex];
    if (!step || step.kind !== 'measure') return;
    const r1 = /** @type {HTMLInputElement|null} */ ($('r1'));
    const r2 = /** @type {HTMLInputElement|null} */ ($('r2'));
    const r3 = /** @type {HTMLInputElement|null} */ ($('r3'));
    if (r1) r1.value = '';
    if (r2) r2.value = '';
    if (r3) r3.value = '';
    // limpa entry numérico mas preserva notes/attachments se houver
    store.setState({ session: clearMeasureAbsent(state.session, step.id) });
    const rest = { ...getSession().measures };
    delete rest[step.id];
    store.setState({ session: { ...getSession(), measures: rest } });
    api.persist();
    $('final-box')?.classList.add('hidden');
    updateLivePreviewFromForm();
    r1?.focus();
  }

  function selectedInstrumentFromDom() {
    const tape = $('inst-tape');
    const d9 = $('inst-d9');
    if (tape?.getAttribute('aria-pressed') === 'true') return 'tape';
    if (d9?.getAttribute('aria-pressed') === 'true') return 'd9';
    const step = stepsForSession(getSession())[store.getState().stepIndex];
    return getSession().measures?.[step?.id]?.instrument ?? null;
  }

  function updateLivePreviewFromForm() {
    const s = ensureSettings(getSession());
    const r1 = /** @type {HTMLInputElement|null} */ ($('r1'));
    const r2 = /** @type {HTMLInputElement|null} */ ($('r2'));
    const r3 = /** @type {HTMLInputElement|null} */ ($('r3'));
    const step = stepsForSession(getSession())[store.getState().stepIndex];
    renderLiveMeasurePreview($, {
      r1: r1?.value,
      r2: r2?.value,
      r3: r3?.value,
      settings: s.settings,
      toleranceMm: resolveSpreadToleranceMm(getSession().toleranceMm, selectedInstrumentFromDom()),
      fmt,
      locale: s.settings.locale,
      sampleMode: step ? sampleModeForMeasureId(step.id) : 'repeat',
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
    const step = stepsForSession(getSession())[store.getState().stepIndex];
    if (!step || step.kind !== 'measure') return;
    store.setState({
      session: setMeasureInstrument(getSession(), step.id, instrument),
    });
    api.persist();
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

  function onSaveNoteDom() {
    const step = stepsForSession(getSession())[store.getState().stepIndex];
    if (!step || step.kind === 'measure') return;
    const free = /** @type {HTMLTextAreaElement|null} */ ($('free-notes'));
    store.setState({
      session: recordStepNote(getSession(), step.id, free?.value ?? ''),
    });
    api.persist();
    api.renderStepAttachments(step.id);
    api.updateAppChrome?.();
  }

  /** @type {ReturnType<typeof setTimeout>|null} */
  let noteAutosaveTimer = null;

  /**
   * Autosave de anotações de etapa (debounce ~800 ms) — sem botão "Salvar".
   */
  function queueNoteAutosave() {
    const step = stepsForSession(getSession())[store.getState().stepIndex];
    if (!step || step.kind === 'measure') return;
    api.setSaveStatus?.('saving');
    if (noteAutosaveTimer) clearTimeout(noteAutosaveTimer);
    noteAutosaveTimer = setTimeout(() => {
      noteAutosaveTimer = null;
      onSaveNoteDom();
      persistDatumFields(step);
      api.setSaveStatus?.('saved');
    }, 800);
  }

  /**
   * @param {{ id: string }} step
   */
  function persistDatumFields(step) {
    if (step?.id !== 'setup_datum') return;
    const origin = /** @type {HTMLInputElement|null} */ ($('datum-origin-note'));
    const label = /** @type {HTMLInputElement|null} */ ($('datum-level-label'));
    const mmEl = /** @type {HTMLInputElement|null} */ ($('datum-level-mm'));
    const mmRaw = mmEl?.value?.trim() ?? '';
    const mm = mmRaw === '' ? null : Number(String(mmRaw).replace(',', '.'));
    store.setState({
      session: patchSurveyDocument(getSession(), {
        datum: {
          originNote: origin?.value || '',
          levelMarkLabel: label?.value || '',
          levelMarkMm: Number.isFinite(mm) ? mm : null,
        },
      }),
    });
    api.persist();
  }

  function onTradeExtraChangeDom() {
    const step = stepsForSession(getSession())[store.getState().stepIndex];
    if (!step || step.kind !== 'measure') return;
    /** @type {Record<string, unknown>} */
    const patch = {};
    const host = /** @type {HTMLSelectElement|null} */ ($('host-wall-id'));
    const swing = /** @type {HTMLSelectElement|null} */ ($('door-swing'));
    const plumb = /** @type {HTMLSelectElement|null} */ ($('plumb-direction'));
    const plane = /** @type {HTMLSelectElement|null} */ ($('plane-kind'));
    if (host) patch.hostWallId = host.value || null;
    if (swing) patch.swing = swing.value || null;
    if (plumb) patch.plumbDirection = plumb.value || null;
    if (plane) patch.planeKind = plane.value || null;
    if (!Object.keys(patch).length) return;
    store.setState({ session: patchMeasureMeta(getSession(), step.id, patch) });
    api.persist();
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
    const currentStep = stepsForSession(getSession())[store.getState().stepIndex];
    if (currentStep?.kind !== 'measure') return { blocked: false };
    const r1 = /** @type {HTMLInputElement|null} */ ($('r1'));
    const r2 = /** @type {HTMLInputElement|null} */ ($('r2'));
    const r3 = /** @type {HTMLInputElement|null} */ ($('r3'));
    const hasUnsavedInput = Boolean(r1?.value?.trim() || r2?.value?.trim() || r3?.value?.trim());
    if (!hasUnsavedInput) return { blocked: false };
    // Autosave só com as 3 leituras: é para isso que ele existe (não perder um
    // trio digitado ao navegar). Com 2 de 3, o consenso falha e
    // recordTripleMeasure monta a entrada do zero — reading1..3 viram null e a
    // medida boa que já estava gravada é DESTRUÍDA (reproduzido: apagar r2 por
    // engano e tocar "Próxima" zerava as-built, seguro e instrumento). O save
    // explícito continua avisando normalmente.
    const trioCompleto = Boolean(r1?.value?.trim() && r2?.value?.trim() && r3?.value?.trim());
    if (!trioCompleto) return { blocked: false };
    // Campos que apenas ESPELHAM o que já está gravado não são "input não
    // salvo": renderGuideStage repovoa r1/r2/r3 (e projeto/notas) a partir da
    // própria entry, então navegar depois de salvar disparava um re-save
    // idêntico. Isso revertia em silêncio um ponto aceito com "Aceitar assim
    // mesmo" (F2) — a regravação recalcula o consenso e devolve o ponto para
    // 'recoleta', apagando as-built/seguro/spreadAccepted (achado da revisão
    // adversarial, 2026-08-05).
    const entry = getSession().measures?.[currentStep.id];
    if (entry) {
      const designEl = /** @type {HTMLInputElement|null} */ ($('design-mm'));
      const notesEl = /** @type {HTMLInputElement|null} */ ($('measure-notes'));
      const readingsUnchanged =
        (r1?.value ?? '') === displayReadingInWorkUnit(entry.reading1) &&
        (r2?.value ?? '') === displayReadingInWorkUnit(entry.reading2) &&
        (r3?.value ?? '') === displayReadingInWorkUnit(entry.reading3);
      const designUnchanged = (designEl?.value ?? '') === displayReadingInWorkUnit(entry.designMm);
      const notesUnchanged = (notesEl?.value ?? '') === (entry.notes ?? '');
      if (readingsUnchanged && designUnchanged && notesUnchanged) return { blocked: false };
      if (readingsUnchanged) {
        const designRaw = designEl?.value?.trim() ?? '';
        let designMm = entry.designMm ?? null;
        if (designRaw === '') designMm = null;
        else {
          const parsed = parseUserLinear(designRaw, ensureSettings(getSession()).settings);
          if (parsed.ok) designMm = parsed.mm;
        }
        store.setState({
          session: patchMeasureMeta(getSession(), currentStep.id, {
            notes: notesEl?.value ?? '',
            designMm,
          }),
        });
        api.persist();
        return { blocked: false };
      }
    }
    const saveResult = onSaveMeasureDom();
    return { blocked: saveResult?.reason === 'missing_custom_label' };
  }

  /**
   * Home / Ajustes / troca de cômodo: mesmo contrato de Próxima/Anterior.
   */
  function prepareLeaveMeasure() {
    if (noteAutosaveTimer) {
      clearTimeout(noteAutosaveTimer);
      noteAutosaveTimer = null;
      const step = stepsForSession(getSession())[store.getState().stepIndex];
      if (step && step.kind !== 'measure') {
        onSaveNoteDom();
        persistDatumFields(step);
      }
    }
    const saved = autoSaveCurrentMeasureIfNeeded();
    if (saved.blocked) return saved;
    guide.persistCurrentStep?.();
    return { blocked: false };
  }

  function onNextDom() {
    if (autoSaveCurrentMeasureIfNeeded().blocked) return;
    const r = guide.onNext();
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
    if (autoSaveCurrentMeasureIfNeeded().blocked) return;
    if (guide.onPrev().ok) {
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
      surveyorName: /** @type {HTMLInputElement|null} */ ($('surveyor'))?.value?.trim() || '',
      roomType: session.surveyScope.profileId,
    };
    const result = advanceFromIntake(session);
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
    store.setState({ session: result.session });
    guide.restoreStepIndex();
    guide.persistCurrentStep();
    api.persist();
    api.setStageVisibility();
    syncWakeLockForStage();
    // foco no 1º campo de leitura: renderGuideStep() (chamado dentro de
    // setStageVisibility → renderGuidePanel) já cuida disso — achado §4.e.
  }

  function goToReviewDom() {
    // Mesma proteção — "Ir à revisão" é a ação mais comum de sair do guia
    // (fechar o levantamento); sem isto, a ÚLTIMA medida digitada mas não
    // salva sumia bem na hora de gerar o relatório.
    if (autoSaveCurrentMeasureIfNeeded().blocked) return;
    store.setState({ session: goToReview(getSession()) });
    guide.persistCurrentStep();
    api.persist();
    api.setStageVisibility();
  }

  function backToIntakeDom() {
    if (autoSaveCurrentMeasureIfNeeded().blocked) return;
    guide.persistCurrentStep();
    store.setState({ session: { ...getSession(), stage: 'intake' } });
    api.persist();
    api.setStageVisibility();
    api.renderIntake();
  }

  function backToGuideDom() {
    store.setState({ session: backToGuide(getSession()) });
    api.persist();
    api.setStageVisibility();
  }

  return {
    displayReadingInWorkUnit,
    renderFinalBox,
    renderGuideStep,
    renderGuidePanel,
    onOpenStepFromList,
    onAddElementDom,
    onSetGuideModeDom,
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
    onTradeExtraChangeDom,
    persistDatumFields,
    onNextDom,
    onPrevDom,
    onStartGuide,
    goToReviewDom,
    backToIntakeDom,
    backToGuideDom,
    autoSaveCurrentMeasureIfNeeded,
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
