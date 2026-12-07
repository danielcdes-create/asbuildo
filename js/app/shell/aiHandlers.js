// @ts-check
import { prepareLegacyMedia } from '../adapters/legacyMediaAdapter.js';
import { abortMediaOperationsForWipe } from '../adapters/measurementMediaAdapter.js';
/**
 * Pipeline IA de escopo, consentimento e auto-disparo.
 */

import { addWidePhoto, listWidePhotos, MAX_WIDE_PHOTOS } from '../../domain/session.js';
import {
  messageAfterPhotoPersist,
  loadLibrary,
  loadSessionById,
  entryFromSession,
} from '../../domain/sessionLibrary.js';
import { readAndCompressImageFile } from '../../domain/photo.js';
import { clearAllAsbuildoData } from '../../domain/privacy.js';
import { t, tModuleLabel, tQtyLabel } from '../../domain/i18n.js';
import { uiText } from '../../domain/uiSystemText.js';
import { alertDialog, promptDialog } from '../../ui/appModal.js';
import { PRO_EXCLUDED_COUNT_KEYS, PRO_MANAGED_MODULE_IDS } from '../../domain/proSequence.js';

/**
 * countKeys que a IA de escopo não deve mais sugerir/aplicar em Modo
 * Profissional — paredes/larguras e as 4 aberturas hospedáveis já são
 * definidas ao percorrer o ambiente no guia, não pelo checklist do intake
 * (achado P3-9 da auditoria de UX: aplicar a sugestão mudava
 * quantities.wall/door/window/etc. que ficavam invisíveis no intake em modo
 * pro — o usuário confirmava um diff que não conseguia ver nem desfazer).
 * @type {Set<string>}
 */
const PRO_MANAGED_AI_QTY_KEYS = new Set([...PRO_EXCLUDED_COUNT_KEYS, 'wall', 'width']);

/**
 * @param {import('./domShell.js').ShellApi} api
 */
export function createAiHandlers(api) {
  const { $, store, privacyAi, intakeDraft, getSession } = api;

  /** @type {{sessionId:string,mode:string,scope:string}|null} */
  let diffContext = null;

  function locale() {
    return getSession()?.settings?.locale;
  }

  /** @param {unknown} s */
  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderPrivacyCenter() {
    const granted = privacyAi.hasAiPhotoConsent();
    const consent = /** @type {HTMLInputElement|null} */ ($('ai-photo-consent'));
    const revoke = /** @type {HTMLButtonElement|null} */ ($('btn-revoke-ai-consent'));
    const status = $('privacy-status');
    if (consent) consent.checked = granted;
    if (revoke) revoke.disabled = !granted;
    if (status) {
      status.textContent = granted
        ? t('ai.privacy.consentOn', locale())
        : t('ai.privacy.consentOff', locale());
    }
  }

  /**
   * Status da IA: erros/progresso ficam visíveis; o “IA pronta + pipeline”
   * mora no “i” (#info-ai-scope), não na tela.
   * @param {string} [text]
   * @param {'idle'|'status'|'alert'|'error'|'success'} [kind]
   */
  function setAiScopeStatus(text, kind = 'status', opts = {}) {
    const msg = String(text || '').trim();
    const className =
      kind === 'error'
        ? 'alert error'
        : kind === 'success'
          ? 'alert success'
          : kind === 'alert'
            ? 'alert warn'
            : 'help-rule';
    const ids = opts.intakeOnly ? ['ai-scope-status'] : ['ai-scope-status', 'guide-ai-status'];
    for (const id of ['ai-scope-status', 'guide-ai-status']) {
      const el = $(id);
      if (!el) continue;
      if (!msg || kind === 'idle' || !ids.includes(id)) {
        el.textContent = '';
        el.className = 'help-rule hidden';
        el.hidden = true;
        el.classList.add('hidden');
        continue;
      }
      el.textContent = msg;
      el.hidden = false;
      el.classList.remove('hidden');
      el.className = className;
      el.setAttribute('role', 'status');
    }
  }

  async function refreshAiStatus() {
    const r = await privacyAi.refreshAiStatus();
    if (r.lanBlocked || r.aiProxyAvailable === false) {
      setAiScopeStatus(r.message, 'alert', { intakeOnly: true });
      return;
    }
    setAiScopeStatus('', 'idle');
  }

  function isAiAutoPipelineEnabled() {
    const cb = /** @type {HTMLInputElement|null} */ ($('ai-auto-pipeline'));
    return privacyAi.isAiAutoPipelineEnabled(Boolean(cb?.checked));
  }

  function loadAiAutoPref() {
    const cb = /** @type {HTMLInputElement|null} */ ($('ai-auto-pipeline'));
    if (cb) cb.checked = privacyAi.loadAiAutoPref();
  }

  function saveAiAutoPref() {
    const cb = /** @type {HTMLInputElement|null} */ ($('ai-auto-pipeline'));
    if (cb) privacyAi.saveAiAutoPref(Boolean(cb.checked));
  }

  function shouldAutoRunAiPipeline() {
    const cb = /** @type {HTMLInputElement|null} */ ($('ai-auto-pipeline'));
    return privacyAi.shouldAutoRunAiPipeline(Boolean(cb?.checked));
  }

  function applyAiSuggestedScope(opts = {}) {
    const loc = locale();
    if (opts.confirmed !== true) {
      setAiScopeStatus(t('ai.apply.needConfirm', loc), 'status');
      return { ok: false };
    }
    let scopeOverride;
    {
      const state = store.getState();
      const before = getSession()?.surveyScope;
      const after =
        state.lastAiSuggestedScope ||
        (state.lastAiAnalysis
          ? privacyAi.mergeAnalysisIntoScope(before, state.lastAiAnalysis)
          : before);
      const allowed = buildAiDiffItems(before, after).items.map((item) => item.key);
      const selected = new Set(allowed.filter((key) => !opts.selected || opts.selected.has(key)));
      scopeOverride = privacyAi.buildPartialSuggestedScope(before, after, selected);
    }
    const applied = privacyAi.applyAiSuggestedScope({ confirmed: true, scopeOverride });
    if (!applied.ok) {
      setAiScopeStatus(
        t(applied.reason === 'storage_failed' ? 'ai.apply.storageFailed' : 'ai.apply.none', loc),
        applied.reason === 'storage_failed' ? 'error' : 'status'
      );
      return applied;
    }
    const descEl = /** @type {HTMLTextAreaElement|null} */ ($('description'));
    if (descEl && applied.session?.basicDescription)
      descEl.value = applied.session.basicDescription;
    api.renderScopeControls();
    api.renderClarifiedGalleries();
    api.renderSessionPhotoStrips();
    return applied;
  }

  /**
   * @param {HTMLButtonElement|null} applyBtn
   * @param {boolean} ready
   */
  function setApplySuggestionReady(applyBtn, ready) {
    if (!applyBtn) return;
    if (ready) {
      const state = store.getState();
      const before = state.session.surveyScope;
      const after =
        state.lastAiSuggestedScope ||
        (state.lastAiAnalysis
          ? privacyAi.mergeAnalysisIntoScope(before, state.lastAiAnalysis)
          : before);
      ready = buildAiDiffItems(before, after).items.length > 0;
    }
    const panel = /** @type {HTMLDetailsElement|null} */ ($('ai-scope-panel'));
    if (ready && panel) panel.open = true;
    applyBtn.disabled = !ready;
    applyBtn.hidden = !ready;
    applyBtn.classList.toggle('hidden', !ready);
    // Sem sugestão pendente: cinza/secundário, igual a hoje. Com sugestão
    // pronta: some a classe "secondary" pra herdar o azul sólido de botão
    // primário (mesmo peso visual de "+ Novo ambiente") — sinaliza que
    // essa é a próxima ação a fazer, em vez de ficar com a mesma cor cinza
    // neutra do botão "Analisar" ao lado (achado: usuário achou que não
    // teve feedback nenhum depois de rodar a análise).
    applyBtn.classList.toggle('secondary', !ready);
  }

  async function onAiPipeline() {
    const panel = /** @type {HTMLDetailsElement|null} */ ($('ai-scope-panel'));
    if (panel) panel.open = true;
    const summary = $('ai-scope-summary');
    const applyBtn = /** @type {HTMLButtonElement|null} */ ($('btn-ai-apply'));
    const runBtn = /** @type {HTMLButtonElement|null} */ ($('btn-ai-pipeline'));
    const actionBtns = /** @type {HTMLButtonElement[]} */ (
      typeof document !== 'undefined'
        ? [...document.querySelectorAll('button[data-action="run-ai-pipeline"]')]
        : []
    );
    const setBusyButtons = (busy) => {
      if (runBtn) runBtn.disabled = busy;
      for (const b of actionBtns) {
        b.disabled = busy;
        if (busy) b.setAttribute('aria-busy', 'true');
        else b.removeAttribute('aria-busy');
      }
    };
    const loc = locale();
    setBusyButtons(true);
    const scopePanel = $('ai-scope-panel');
    scopePanel?.setAttribute('aria-busy', 'true');
    setAiScopeStatus(t('ai.pipeline.running', loc), 'status');
    const originId = getSession().id;
    const originEpoch = store.getState().sessionEpoch;
    let r;
    try {
      r = await privacyAi.onAiPipeline();
    } finally {
      if (store.getState().sessionEpoch === originEpoch) scopePanel?.removeAttribute('aria-busy');
      setBusyButtons(false);
    }
    if (getSession().id !== originId || store.getState().sessionEpoch !== originEpoch) {
      return;
    }
    renderPrivacyCenter();
    if (r.reason === 'no_photos') {
      setAiScopeStatus(t('ai.pipeline.noPhotos', loc), 'alert');
      // Achado 2026-08-08: em telas pequenas o assistente de IA fica bem
      // abaixo dos botões "Tirar foto"/"Escolher da galeria" — clicar
      // "Analisar" sem foto deixava só este aviso visível, parecendo que
      // não havia como adicionar foto nenhuma. Rola até os botões em vez de
      // só avisar.
      $('btn-photo-camera')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (runBtn) runBtn.disabled = false;
      return;
    }
    if (r.reason === 'too_large') {
      setAiScopeStatus(
        'Fotos grandes demais mesmo comprimidas. Remova uma foto ou tire novamente com menos detalhe (mais longe) e tente de novo.',
        'error'
      );
      if (runBtn) runBtn.disabled = false;
      return;
    }
    if (r.reason === 'consent') {
      setAiScopeStatus(t('ai.pipeline.consent', loc), 'alert');
      if (runBtn) runBtn.disabled = false;
      return;
    }
    if (r.reason === 'offline') {
      setAiScopeStatus(t('ai.pipeline.queuedOffline', loc), 'alert');
      if (runBtn) runBtn.disabled = false;
      return;
    }
    if (r.ok) {
      api.renderClarifiedGalleries();
      api.renderSessionPhotoStrips();
      void api.library?.pushActiveToSync?.({ includePhoto: true });
      if (summary && r.summaryLines) {
        summary.textContent = r.summaryLines.join('\n');
        summary.classList.remove('hidden');
      }
      if (r.statusMessage) setAiScopeStatus(r.statusMessage, 'success');
      setApplySuggestionReady(applyBtn, Boolean(r.canApply));
    } else {
      setAiScopeStatus(r.error || t('ai.pipeline.fail', loc), 'error');
      // A tentativa falhou depois que o controller já limpou a sugestão
      // pendente anterior (se havia) — o botão "Aplicar" não pode ficar
      // com aparência de pronto para uma sugestão que não existe mais.
      setApplySuggestionReady(applyBtn, false);
    }
    if (runBtn) runBtn.disabled = false;
  }

  /**
   * Item de diff → { key, label } pra checkbox individual (§10 da UX spec:
   * diff explícito com checkbox por item, não confirm() de tudo-ou-nada).
   * Em Modo Profissional, mudanças de quantidade que o modo já gerencia
   * (parede/largura/porta/janela/nicho/cortina) NUNCA viram checkbox — não
   * têm UI nenhuma no intake pra o usuário conferir o que estaria mudando,
   * e a sequência do guia (não o escopo) é a fonte de verdade pra isso.
   * `hadProManagedQty` sinaliza se algo foi de fato filtrado, pra decidir
   * se vale mostrar a nota explicando o corte.
   * @param {import('../../domain/profiles.js').SurveyScope} before
   * @param {import('../../domain/profiles.js').SurveyScope} after
   * @returns {{ items: {key:string,label:string}[], hadProManagedQty: boolean }}
   */
  function buildAiDiffItems(before, after) {
    const loc = locale();
    const diff = privacyAi.diffSurveyScopes(before, after);
    const isPro = getSession()?.guideViewMode === 'pro';
    const items = [];
    let hadProManagedQty = false;
    for (const id of diff.turnedOn) {
      if (isPro && PRO_MANAGED_MODULE_IDS.includes(id)) {
        hadProManagedQty = true;
        continue;
      }
      items.push({
        key: `module:${id}`,
        label: `${uiText('Incluir', 'Include', loc)} “${tModuleLabel(id, loc)}”`,
      });
    }
    for (const id of diff.turnedOff) {
      if (isPro && PRO_MANAGED_MODULE_IDS.includes(id)) {
        hadProManagedQty = true;
        continue;
      }
      items.push({
        key: `module:${id}`,
        label: `${uiText('Retirar', 'Remove', loc)} “${tModuleLabel(id, loc)}”`,
      });
    }
    for (const line of diff.qtyChanged) {
      const kind = line.split(':')[0].trim();
      if (isPro && PRO_MANAGED_AI_QTY_KEYS.has(kind)) {
        hadProManagedQty = true;
        continue;
      }
      items.push({
        key: `qty:${kind}`,
        label: `${uiText('Quantidade', 'Quantity', loc)} “${tQtyLabel(kind, loc)}” — ${line.split(':').slice(1).join(':').trim()}`,
      });
    }
    return { items, hadProManagedQty };
  }

  store.subscribe((state, previous) => {
    if (state.sessionEpoch !== previous.sessionEpoch) {
      $('ai-scope-panel')?.removeAttribute('aria-busy');
      const run = /** @type {HTMLButtonElement|null} */ ($('btn-ai-pipeline'));
      if (run) run.disabled = false;
    }
    if (
      state.session.id !== previous.session.id ||
      state.session.guideViewMode !== previous.session.guideViewMode
    ) {
      diffContext = null;
      hideAiDiffPanel();
    }
  });

  function hideAiDiffPanel() {
    const panel = $('ai-diff-panel');
    if (!panel) return;
    panel.classList.add('hidden');
    panel.setAttribute('hidden', '');
  }

  function onAiApplyScope() {
    const loc = locale();
    const msg = privacyAi.buildApplyScopeConfirmMessage();
    if (!msg) {
      setAiScopeStatus(t('ai.apply.nonePending', loc), 'status');
      return;
    }
    const panel = $('ai-diff-panel');
    const list = $('ai-diff-list');
    if (!panel || !list) return;
    const state = store.getState();
    const before = getSession()?.surveyScope;
    const after =
      state.lastAiSuggestedScope ||
      (state.lastAiAnalysis
        ? privacyAi.mergeAnalysisIntoScope(before, state.lastAiAnalysis)
        : before);
    const { items, hadProManagedQty } = buildAiDiffItems(before, after);
    diffContext = {
      sessionId: getSession().id,
      mode: getSession().guideViewMode,
      scope: JSON.stringify(before),
    };
    const confirm = /** @type {HTMLButtonElement|null} */ ($('btn-ai-diff-apply'));
    if (confirm) confirm.disabled = items.length === 0;
    const proNoteHtml = hadProManagedQty
      ? '<p class="help-rule">' +
        escapeHtml(
          uiText(
            'Em Modo Profissional, paredes e aberturas sugeridas pela IA não são aplicadas — você as insere ao percorrer o ambiente.',
            'In Professional mode, add the walls and openings as you survey the room; AI proposals do not apply these items.',
            loc
          )
        ) +
        '</p>'
      : '';
    list.innerHTML =
      proNoteHtml +
      (items.length
        ? items
            .map(
              (it) => `<label class="ai-diff-item">
              <input type="checkbox" checked data-diff-key="${escapeHtml(it.key)}" />
              <span>${escapeHtml(it.label)}</span>
            </label>`
            )
            .join('')
        : `<p class="help-rule">${escapeHtml(t('ai.apply.none', loc))}</p>`);
    panel.classList.remove('hidden');
    panel.removeAttribute('hidden');
    setAiScopeStatus('', 'idle');
  }

  function onAiDiffCancel() {
    hideAiDiffPanel();
    setAiScopeStatus(t('ai.apply.kept', locale()), 'status');
  }

  function onAiDiffApply() {
    if (
      !diffContext ||
      diffContext.sessionId !== getSession().id ||
      diffContext.mode !== getSession().guideViewMode ||
      diffContext.scope !== JSON.stringify(getSession().surveyScope)
    ) {
      onAiApplyScope();
      return;
    }
    const summary = $('ai-scope-summary');
    const loc = locale();
    const list = $('ai-diff-list');
    const selected = new Set(
      Array.from(list?.querySelectorAll('input[type="checkbox"]') || [])
        .filter((cb) => /** @type {HTMLInputElement} */ (cb).checked)
        .map((cb) => cb.getAttribute('data-diff-key'))
        .filter(Boolean)
    );
    hideAiDiffPanel();
    if (!selected.size) {
      setAiScopeStatus(t('ai.apply.kept', loc), 'status');
      return;
    }
    const state = store.getState();
    const allowed = new Set(
      buildAiDiffItems(
        getSession().surveyScope,
        state.lastAiSuggestedScope ||
          (state.lastAiAnalysis
            ? privacyAi.mergeAnalysisIntoScope(getSession().surveyScope, state.lastAiAnalysis)
            : getSession().surveyScope)
      ).items.map((item) => item.key)
    );
    for (const key of selected) if (!allowed.has(String(key))) selected.delete(key);
    if (!selected.size) return;
    const applied = applyAiSuggestedScope({ confirmed: true, selected });
    if (!applied.ok) return;
    const diff = applied.diff;
    const diffText = (diff?.lines || []).join(' · ');
    setAiScopeStatus(
      t('ai.apply.done', loc, {
        diff: diffText ? `${diffText} ` : '',
      }),
      'success'
    );
    if (summary) {
      summary.textContent = [t('ai.apply.summaryHeader', loc), ...(diff?.lines || [])].join('\n');
      summary.classList.remove('hidden');
    }
    // Achado: o botão ficava azul/"pronto" pra sempre depois de aplicar —
    // privacyAi.applyAiSuggestedScope mantém lastAiSuggestedScope preenchido
    // de propósito (histórico do diff), então sem isto clicar "Aplicar" de
    // novo reabria o painel com um diff vazio em vez de dizer "nada
    // pendente".
    const applyBtn = /** @type {HTMLButtonElement|null} */ ($('btn-ai-apply'));
    setApplySuggestionReady(applyBtn, false);
  }

  async function onPhotoChange(files) {
    const input = /** @type {HTMLInputElement|null} */ ($('photo-input'));
    const galleryInput = /** @type {HTMLInputElement|null} */ ($('photo-input-gallery'));
    if (input?.dataset.uiPending === 'true' || galleryInput?.dataset.uiPending === 'true') return;
    for (const el of [input, galleryInput]) {
      if (el) {
        el.dataset.uiPending = 'true';
        el.disabled = true;
      }
    }
    try {
      return await processPhotoChange(files);
    } finally {
      for (const el of [input, galleryInput]) {
        if (el) {
          el.dataset.uiPending = 'false';
          el.disabled = false;
          el.value = '';
        }
      }
    }
  }

  async function processPhotoChange(files) {
    const list = files ? Array.from(files) : [];
    if (!list.length) return;
    if (getSession().stage === 'intake') {
      intakeDraft.persistIntakeDraftNow();
    }
    const originId = getSession().id;
    const originStage = getSession().stage;
    const originEpoch = store.getState().sessionEpoch;
    const originWipe = store.getState().wipeEpoch || 0;
    const current = () =>
      getSession().id === originId &&
      getSession().stage === originStage &&
      store.getState().sessionEpoch === originEpoch &&
      (store.getState().wipeEpoch || 0) === originWipe;
    const loc = locale();
    const msg = $('intake-session-msg');
    if (msg) {
      msg.className = 'alert';
      msg.textContent = t('ai.photo.optimizing', loc);
      msg.classList.remove('hidden');
    }
    let added = 0;
    let lastWarn = '';
    let lastErr = '';
    for (const file of list) {
      if (listWidePhotos(getSession()).length >= MAX_WIDE_PHOTOS) {
        lastErr = t('ai.photo.limit', loc, { max: String(MAX_WIDE_PHOTOS) });
        break;
      }
      const r = await readAndCompressImageFile(file);
      if (!current()) return;
      if (!r.ok) {
        // Cast: narrowing de union via `!r.ok` exige strictNullChecks (hoje
        // desligado no jsconfig — achado separado, fora do escopo desta
        // correção de tipagem do domShell).
        lastErr = /** @type {{ ok: false, error: string }} */ (r).error || t('ai.photo.fail', loc);
        continue;
      }
      try {
        await prepareLegacyMedia(r.dataUrl);
      } catch (error) {
        lastErr = error instanceof Error ? error.message : String(error);
        break;
      }
      if (!current()) return;
      const res = addWidePhoto(getSession(), {
        dataUrl: r.dataUrl,
        fileName: r.fileName,
      });
      if (!res.ok) {
        lastErr =
          /** @type {{ ok: false, session: object, reason: string }} */ (res).reason ||
          t('ai.photo.attachFail', loc);
        break;
      }
      store.setState({ session: res.session });
      added += 1;
      if (r.warning) lastWarn = r.warning;
    }
    if (!current()) return;
    const refreshAfterWidePhoto = () => {
      if (getSession().stage === 'intake') {
        api.renderIntake();
      } else {
        api.renderWidePhotoGallery?.();
        api.renderSessionPhotoStrips?.();
      }
    };
    refreshAfterWidePhoto();
    const save = api.persist();
    if (added > 0) void api.library?.pushActiveToSync?.({ includePhoto: true });
    if (save.photoStripped || !listWidePhotos(getSession()).length) refreshAfterWidePhoto();
    const ui = messageAfterPhotoPersist(save, {
      hasPhoto: listWidePhotos(getSession()).length > 0,
      compressWarning: lastWarn,
      fallbackError: store.getState().lastStorageError || lastErr || undefined,
      locale: loc,
    });
    if (msg) {
      msg.className =
        added > 0 && ui.kind === 'success'
          ? 'alert success'
          : ui.kind === 'warn'
            ? 'alert warn'
            : ui.kind === 'error'
              ? 'alert error'
              : 'alert success';
      const count = listWidePhotos(getSession()).length;
      msg.textContent =
        (added > 0 && ui.kind === 'success'
          ? t('ai.photo.saved', loc, {
              added: String(added),
              count: String(count),
              max: String(MAX_WIDE_PHOTOS),
            })
          : lastErr && added === 0
            ? lastErr
            : ui.text) + (lastWarn ? ` ${lastWarn}` : '');
      msg.classList.remove('hidden');
    }
    await refreshAiStatus();
    if (!current()) return;
    const canAutoRunInStage =
      getSession().stage === 'intake' && listWidePhotos(getSession()).length > 0;
    if (added > 0 && shouldAutoRunAiPipeline() && canAutoRunInStage) {
      if (msg) {
        msg.textContent = (msg.textContent || '') + t('ai.photo.autoRunning', loc);
      }
      void onAiPipeline();
    }
  }

  async function onClearAllLocalData() {
    const loc = locale();
    // Destrutivo real (irreversível) — exige DIGITAR "ASBUILDO", não só um
    // clique de confirm() (§8 da UX spec: --state-danger/confirmação forte
    // exclusiva de ação destrutiva de verdade).
    const typed = await promptDialog(t('privacy.clearConfirm', loc), '');
    if (typed == null) return;
    if (typed.trim() !== 'ASBUILDO') {
      const status = $('privacy-status');
      if (status) status.textContent = t('privacy.clearConfirm.mismatch', loc);
      else await alertDialog(t('privacy.clearConfirm.mismatch', loc));
      return;
    }
    const originalId = getSession().id;
    intakeDraft.clearIntakeTimer();
    api.library?.cancelScheduledSync?.();
    api.ctx?.network?.resetSyncState?.();
    abortMediaOperationsForWipe();
    // Invalidate pending readers/AI before deleting any storage; never restore an in-memory draft.
    store.reset();
    store.setState({ wipeInProgress: true });
    let removed;
    try {
      removed = await clearAllAsbuildoData();
    } finally {
      store.setState({ wipeInProgress: false });
    }
    abortMediaOperationsForWipe();
    api.ctx?.network?.resetSyncState?.();
    store.bumpWipeEpoch?.();
    const library = loadLibrary();
    const retainedEntries = library.entries.filter((entry) => loadSessionById(entry.id));
    const retained = loadSessionById(library.activeId || originalId);
    if (retained && !retainedEntries.some((entry) => entry.id === retained.id))
      retainedEntries.push(entryFromSession(retained));
    if (retained) store.setState({ session: retained });
    store.setState({
      library: { ...library, activeId: retained?.id || null, entries: retainedEntries },
    });
    if (removed.complete === true) {
      const auto = /** @type {HTMLInputElement|null} */ ($('ai-auto-pipeline'));
      if (auto) auto.checked = false;
      const syncTokenEl = /** @type {HTMLInputElement|null} */ ($('sync-token'));
      if (syncTokenEl) syncTokenEl.value = '';
      api.applyThemeAndSync?.({ redraw: false });
    }
    if (!retained)
      store.setState({
        session: {
          ...getSession(),
          settings: { ...getSession().settings, locale: loc === 'en-US' ? 'en-US' : 'pt-BR' },
        },
      });
    api.renderIntake();
    api.setStageVisibility();
    renderPrivacyCenter();
    const status = $('privacy-status');
    if (status) {
      status.className = removed.complete === true ? 'alert success' : 'alert error';
      status.textContent = t(
        removed.complete === true ? 'privacy.clearDone' : 'privacy.clearPartial',
        loc,
        {
          keys: String(removed.localKeysRemoved + removed.sessionKeysRemoved),
          caches: String(removed.cachesRemoved),
        }
      );
    }
  }

  return {
    renderPrivacyCenter,
    refreshAiStatus,
    isAiAutoPipelineEnabled,
    loadAiAutoPref,
    saveAiAutoPref,
    shouldAutoRunAiPipeline,
    applyAiSuggestedScope,
    setApplySuggestionReady,
    onAiPipeline,
    onAiApplyScope,
    onAiDiffApply,
    onAiDiffCancel,
    onPhotoChange,
    onClearAllLocalData,
  };
}
