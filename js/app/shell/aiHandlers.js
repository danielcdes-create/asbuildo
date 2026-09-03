// @ts-check
/**
 * Pipeline IA de escopo, consentimento e auto-disparo.
 */

import { addWidePhoto, listWidePhotos, MAX_WIDE_PHOTOS } from '../../domain/session.js';
import { messageAfterPhotoPersist } from '../../domain/sessionLibrary.js';
import { readAndCompressImageFile } from '../../domain/photo.js';
import { clearAllAsbuildoData } from '../../domain/privacy.js';
import { t, tModuleLabel, tQtyLabel } from '../../domain/i18n.js';
import { PRO_EXCLUDED_COUNT_KEYS } from '../../domain/proSequence.js';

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

  function locale() {
    return getSession()?.settings?.locale;
  }

  /** @param {string} s */
  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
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

  async function refreshAiStatus() {
    const r = await privacyAi.refreshAiStatus();
    const el = $('ai-scope-status');
    if (el && r.message) {
      el.textContent = r.message;
      // Bloqueio de rede (modo LAN) merece destaque visual: texto sutil
      // (.help-rule) passou despercebido no uso real pelo celular.
      el.className = r.lanBlocked ? 'alert warn' : 'help-rule';
    }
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
    const status = $('ai-scope-status');
    const loc = locale();
    if (opts.confirmed !== true) {
      if (status) status.textContent = t('ai.apply.needConfirm', loc);
      return { ok: false };
    }
    let scopeOverride;
    if (opts.selected) {
      const state = store.getState();
      const before = getSession()?.surveyScope;
      const after =
        state.lastAiSuggestedScope ||
        (state.lastAiAnalysis
          ? privacyAi.mergeAnalysisIntoScope(before, state.lastAiAnalysis)
          : before);
      scopeOverride = privacyAi.buildPartialSuggestedScope(before, after, opts.selected);
    }
    const applied = privacyAi.applyAiSuggestedScope({ confirmed: true, scopeOverride });
    if (!applied.ok) {
      if (status) status.textContent = t('ai.apply.none', loc);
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
    applyBtn.disabled = !ready;
    // Sem sugestão pendente: cinza/secundário, igual a hoje. Com sugestão
    // pronta: some a classe "secondary" pra herdar o azul sólido de botão
    // primário (mesmo peso visual de "+ Novo ambiente") — sinaliza que
    // essa é a próxima ação a fazer, em vez de ficar com a mesma cor cinza
    // neutra do botão "Analisar" ao lado (achado: usuário achou que não
    // teve feedback nenhum depois de rodar a análise).
    applyBtn.classList.toggle('secondary', !ready);
  }

  async function onAiPipeline() {
    const status = $('ai-scope-status');
    const summary = $('ai-scope-summary');
    const applyBtn = /** @type {HTMLButtonElement|null} */ ($('btn-ai-apply'));
    const runBtn = /** @type {HTMLButtonElement|null} */ ($('btn-ai-pipeline'));
    const loc = locale();
    if (runBtn) runBtn.disabled = true;
    const r = await privacyAi.onAiPipeline();
    renderPrivacyCenter();
    if (r.reason === 'no_photos') {
      if (status) {
        status.textContent = t('ai.pipeline.noPhotos', loc);
        status.className = 'alert warn';
      }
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
      if (status) {
        status.textContent =
          'Fotos grandes demais mesmo comprimidas. Remova uma foto ou tire novamente com menos detalhe (mais longe) e tente de novo.';
        status.className = 'alert error';
      }
      if (runBtn) runBtn.disabled = false;
      return;
    }
    if (r.reason === 'consent') {
      if (status) {
        status.textContent = t('ai.pipeline.consent', loc);
        status.className = 'alert warn';
      }
      if (runBtn) runBtn.disabled = false;
      return;
    }
    if (r.reason === 'offline') {
      if (status) {
        status.textContent = t('ai.pipeline.queuedOffline', loc);
        status.className = 'alert warn';
      }
      if (runBtn) runBtn.disabled = false;
      return;
    }
    if (r.ok) {
      api.renderClarifiedGalleries();
      api.renderSessionPhotoStrips();
      if (summary && r.summaryLines) {
        summary.textContent = r.summaryLines.join('\n');
        summary.classList.remove('hidden');
      }
      if (status && r.statusMessage) {
        status.textContent = r.statusMessage;
        // Sucesso também merece destaque visual (verde), não só falha —
        // do contrário fica parecido demais com um estado neutro/nada
        // aconteceu, mesma confusão relatada pelo usuário.
        status.className = 'alert success';
      }
      setApplySuggestionReady(applyBtn, Boolean(r.canApply));
    } else if (status) {
      // Falha real do clique (ex.: bloqueio loopback-only em modo LAN) —
      // texto sutil (.help-rule) passou despercebido no uso real pelo
      // celular ("nada ocorreu"), daí o destaque visual de alerta aqui.
      status.textContent = r.error || t('ai.pipeline.fail', loc);
      status.className = 'alert error';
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
    if (before?.profileId !== after?.profileId) {
      items.push({
        key: 'profile',
        label: `Perfil: ${before?.profileId} → ${after?.profileId}`,
      });
    }
    for (const id of diff.turnedOn) {
      items.push({ key: `module:${id}`, label: `Ligar módulo “${tModuleLabel(id, loc)}”` });
    }
    for (const id of diff.turnedOff) {
      items.push({ key: `module:${id}`, label: `Desligar módulo “${tModuleLabel(id, loc)}”` });
    }
    for (const line of diff.qtyChanged) {
      const kind = line.split(':')[0].trim();
      if (isPro && PRO_MANAGED_AI_QTY_KEYS.has(kind)) {
        hadProManagedQty = true;
        continue;
      }
      items.push({ key: `qty:${kind}`, label: `Quantidade “${tQtyLabel(kind, loc)}” — ${line}` });
    }
    return { items, hadProManagedQty };
  }

  function hideAiDiffPanel() {
    const panel = $('ai-diff-panel');
    if (!panel) return;
    panel.classList.add('hidden');
    panel.setAttribute('hidden', '');
  }

  function onAiApplyScope() {
    const status = $('ai-scope-status');
    const loc = locale();
    const msg = privacyAi.buildApplyScopeConfirmMessage();
    if (!msg) {
      if (status) status.textContent = t('ai.apply.nonePending', loc);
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
    const proNoteHtml = hadProManagedQty
      ? '<p class="help-rule">Em Modo Profissional, paredes e aberturas sugeridas pela IA não são aplicadas — você as insere ao percorrer o ambiente.</p>'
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
    if (status) status.textContent = '';
  }

  function onAiDiffCancel() {
    hideAiDiffPanel();
    const status = $('ai-scope-status');
    if (status) status.textContent = t('ai.apply.kept', locale());
  }

  function onAiDiffApply() {
    const status = $('ai-scope-status');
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
      if (status) status.textContent = t('ai.apply.kept', loc);
      return;
    }
    const applied = applyAiSuggestedScope({ confirmed: true, selected });
    if (!applied.ok) return;
    const diff = applied.diff;
    const diffText = (diff?.lines || []).join(' · ');
    if (status) {
      status.textContent = t('ai.apply.done', loc, {
        diff: diffText ? `${diffText} ` : '',
      });
    }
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
    const list = files ? Array.from(files) : [];
    if (!list.length) return;
    intakeDraft.persistIntakeDraftNow();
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
      if (!r.ok) {
        // Cast: narrowing de union via `!r.ok` exige strictNullChecks (hoje
        // desligado no jsconfig — achado separado, fora do escopo desta
        // correção de tipagem do domShell).
        lastErr = /** @type {{ ok: false, error: string }} */ (r).error || t('ai.photo.fail', loc);
        continue;
      }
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
    api.renderIntake();
    const save = api.persist();
    if (added > 0) void api.library?.pushActiveToSync?.({ includePhoto: true });
    if (save.photoStripped || !listWidePhotos(getSession()).length) api.renderIntake();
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
    const input = /** @type {HTMLInputElement|null} */ ($('photo-input'));
    if (input) input.value = '';
    if (added > 0 && shouldAutoRunAiPipeline() && listWidePhotos(getSession()).length > 0) {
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
    const typed = prompt(t('privacy.clearConfirm', loc));
    if (typed == null) return;
    if (typed.trim() !== 'ASBUILDO') {
      const status = $('privacy-status');
      if (status) status.textContent = t('privacy.clearConfirm.mismatch', loc);
      else alert(t('privacy.clearConfirm.mismatch', loc));
      return;
    }
    const removed = await clearAllAsbuildoData();
    intakeDraft.clearIntakeTimer();
    store.reset();
    const auto = /** @type {HTMLInputElement|null} */ ($('ai-auto-pipeline'));
    if (auto) auto.checked = false;
    api.renderIntake();
    api.setStageVisibility();
    renderPrivacyCenter();
    const status = $('privacy-status');
    if (status) {
      status.textContent = t('privacy.clearDone', loc, {
        keys: String(removed.localKeysRemoved + removed.sessionKeysRemoved),
        caches: String(removed.cachesRemoved),
      });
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
