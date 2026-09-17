// @ts-check
/**
 * Controles de escopo (perfil, módulos, quantidades, croqui).
 */

import { setSurveyModule, setSurveyQuantity, setSurveyProfile } from '../../domain/session.js';
import { generateSurveySketchSvg } from '../../domain/surveySketch.js';
import { makeInfoTipBtn } from '../../ui/infoTips.js';
import {
  t,
  tModuleLabel,
  tModuleHint,
  tModuleFixedLabel,
  tQtyLabel,
  tQtyTitle,
  tProfileDesc,
} from '../../domain/i18n.js';
// Direto do domain (não via sessionHelpers.js) — achado baixo da auditoria
// 2026-07-25: sessionHelpers.js reexportava esses símbolos em bloco sem
// nenhum consumidor de verdade, criando dois caminhos de import válidos
// para o mesmo símbolo (o resto do app já importa de profiles.js/guide.js
// direto, ex. js/domain/i18n.js).
import {
  PROFILES,
  MODULE_IDS,
  MODULE_DEFS,
  COUNTABLE_KINDS,
  QTY_UI,
  MAX_INSTANCE,
  countActiveMeasures,
  isBuiltinProfileId,
  isCustomProfileId,
  resolveProfileDef,
  getRelatedProfileSuggestion,
  getRelatedModuleSuggestion,
} from '../../domain/profiles.js';
import { GUIDE_STEPS, proExtraCatalog, profileIsInertInPro } from '../../domain/guide.js';
import { PRO_MANAGED_MODULE_IDS } from '../../domain/proSequence.js';
import { isFocusedProject } from '../../domain/surveyProjects.js';

/**
 * @param {import('./domShell.js').ShellApi} api
 */
export function createScopeControls(api) {
  const { $, store, getSession, escapeHtml } = api;

  function locale() {
    return getSession()?.settings?.locale;
  }

  /** @returns {import('../../domain/profiles.js').CustomProfileDef[]} */
  function listCustomProfiles() {
    try {
      return api.ctx.customProfiles?.list() || [];
    } catch {
      return [];
    }
  }

  /**
   * Se a sessão aponta a um perfil custom apagado, troca o id para generic
   * (preserva módulos/quantidades já salvos na sessão).
   * @param {import('../../domain/session.js').Session} session
   */
  function fallbackDeletedCustomProfile(session) {
    const pid = session?.surveyScope?.profileId;
    if (!isCustomProfileId(pid)) return session;
    const list = listCustomProfiles();
    if (list.some((p) => p.id === pid)) return session;
    return {
      ...session,
      surveyScope: { ...session.surveyScope, profileId: 'generic' },
      roomType: 'generic',
    };
  }

  /**
   * Preenche `#cfg-profile` com builtins + personalizados.
   * @param {string} selectedId
   * @param {boolean} [isPro] Em modo pro, perfis que rendem 0 pontos fora da
   *   sequência livre (ex.: "essential") ficam desabilitados com sufixo —
   *   sem isto o usuário podia escolher um perfil inútil naquele modo sem
   *   sinal nenhum (achado direto do dono do produto,
   *   PLANO-PERFIS-MODOS-ELEMENTOS.md F1.3).
   */
  function fillProfileSelect(selectedId, isPro = false) {
    const sel = /** @type {HTMLSelectElement|null} */ ($('cfg-profile'));
    if (!sel) return;
    const customs = listCustomProfiles();
    const current = selectedId || 'generic';
    // Mantém as opções builtin do HTML e recria só o grupo de personalizados.
    const builtinValues = new Set(Object.keys(PROFILES));
    for (const opt of [...sel.options]) {
      if (!builtinValues.has(opt.value)) opt.remove();
    }
    for (const og of [...sel.querySelectorAll('optgroup')]) {
      if (!og.querySelector('option')) og.remove();
    }
    const inertSuffix =
      locale() === 'en-US'
        ? ' — not applicable in Professional mode'
        : ' — não se aplica no Profissional';
    for (const opt of sel.options) {
      if (!builtinValues.has(opt.value)) continue;
      // NUNCA cachear o texto base a partir de opt.textContent: quem
      // mantém o texto traduzido de cada <option> é applyChromeI18n()
      // (js/domain/i18n.js, via data-i18n) rodando em paralelo a este
      // render — cachear "congelava" a option no idioma do 1º render e
      // quebrava a troca de locale ao vivo (achado rodando o gate:
      // test/i18n-screens.test.js "reflete en-US ao trocar o locale"). Em
      // vez disso, só descola/recola o sufixo em cima do texto ATUAL
      // (já no idioma certo, seja ele quem for).
      const wasSuffixed = opt.dataset.inertSuffixed === '1';
      let base = opt.textContent || '';
      if (wasSuffixed)
        base = base.replace(
          / — (não se aplica no Profissional|not applicable in Professional mode)$/,
          ''
        );
      const inert = isPro && profileIsInertInPro(opt.value);
      opt.disabled = inert;
      opt.textContent = inert ? `${base}${inertSuffix}` : base;
      opt.dataset.inertSuffixed = inert ? '1' : '0';
    }
    if (customs.length) {
      const group = document.createElement('optgroup');
      group.label = locale() === 'en-US' ? 'Custom profiles' : 'Perfis personalizados';
      for (const p of customs) {
        const opt = document.createElement('option');
        opt.value = p.id;
        const inert = isPro && profileIsInertInPro(p.id, { customProfiles: customs });
        opt.disabled = inert;
        opt.textContent = inert ? `${p.label}${inertSuffix}` : p.label;
        group.appendChild(opt);
      }
      sel.appendChild(group);
    }
    const has = [...sel.options].some((o) => o.value === current);
    if (has) sel.value = current;
    else if (isBuiltinProfileId(current)) sel.value = current;
    else sel.value = 'generic';
  }

  /**
   * Reflete o modo de captura (session.guideViewMode) nos 3 botões do
   * intake e abre/fecha o `<details id="scope-advanced">` — Guiado começa
   * recolhido (o perfil já decide os módulos; ajuste é opcional), Lista
   * livre começa aberto (o usuário está aqui pra decidir o escopo),
   * Profissional começa fechado (não precisa do painel de quantidades — a
   * geometria vem da sequência, não do escopo avançado). Só chamado em troca
   * explícita de modo ou repintura inteira do intake — NUNCA a partir de
   * renderScopeControls(), senão marcar um checkbox dentro do `<details>`
   * aberto manualmente no modo Guiado o fecharia de novo a cada mudança
   * (achado ao desenhar F1 — ver PLANO-EVOLUCAO-PLANEJAMENTO.md F1.a).
   * @param {'wizard'|'list'|'pro'} mode
   */
  /**
   * Texto curto sob o seletor compacto de modo (status, não didática longa).
   * @param {'wizard'|'list'|'pro'} mode
   */
  function captureModeSummaryText(mode) {
    if (mode === 'wizard') {
      return 'Guiado: passo a passo ilustrado — o checklist abaixo define o que pedir.';
    }
    if (mode === 'pro') {
      return 'Profissional: paredes e ângulos no percurso; o checklist é só o que fica fora dele.';
    }
    return 'Lista livre: escolha o que medir na hora; pode adicionar elementos em campo.';
  }

  function applyCaptureModeToIntake(mode) {
    const wizardBtn = /** @type {HTMLButtonElement|null} */ ($('btn-capture-mode-wizard'));
    const listBtn = /** @type {HTMLButtonElement|null} */ ($('btn-capture-mode-list'));
    const proBtn = /** @type {HTMLButtonElement|null} */ ($('btn-capture-mode-pro'));
    wizardBtn?.setAttribute('aria-pressed', String(mode === 'wizard'));
    listBtn?.setAttribute('aria-pressed', String(mode === 'list'));
    proBtn?.setAttribute('aria-pressed', String(mode === 'pro'));
    const summary = $('capture-mode-summary');
    if (summary) {
      summary.textContent = captureModeSummaryText(mode);
      summary.hidden = true;
      summary.classList.add('hidden');
    }
    const details = /** @type {HTMLDetailsElement|null} */ ($('scope-advanced'));
    if (details) {
      details.open = mode === 'list';
      details.hidden = false;
      details.classList.remove('hidden');
    }
    // Painel de modo: destaque visual do modo ativo
    const panel = $('capture-mode-panel');
    if (panel) {
      panel.dataset.mode = mode;
    }
    renderScopeControls();
  }

  /** @param {'wizard'|'list'|'pro'} mode */
  function onSetCaptureModeDom(mode) {
    if (mode === 'pro' && isFocusedProject(getSession())) return;
    // Sair do Modo Profissional com percurso já inserido esconde TODAS as
    // paredes/aberturas da sequência (o funil volta ao catálogo estático) —
    // nada é apagado, mas na tela some tudo, e em campo isso parece perda
    // total. O guia esconde o seletor em modo pro; o do intake continuava
    // trocando sem aviso nenhum (achado da revisão adversarial 2026-08-05).
    const session = api.getSession();
    const temPercurso = Array.isArray(session?.proSequence) && session.proSequence.length > 0;
    if (session?.guideViewMode === 'pro' && mode !== 'pro' && temPercurso) {
      const ok = window.confirm(
        `Sair do Modo Profissional?\n\nAs ${session.proSequence.length} entrada(s) do percurso ` +
          '(paredes, aberturas e suas medidas) NÃO são apagadas, mas somem da tela e da revisão ' +
          'enquanto você estiver em outro modo.\n\nVoltar para "Profissional" traz tudo de volta.'
      );
      if (!ok) return;
    }
    // Entrar em Profissional com um perfil que não acrescenta nada nesse
    // modo (ex.: "essential" — o default do app) trocava sem aviso pra um
    // escopo de ~0 pontos fora da planta; troca automática pra "generic" +
    // toast desfazível (achado direto do dono do produto,
    // PLANO-PERFIS-MODOS-ELEMENTOS.md F1.4). A troca acontece ANTES de
    // onSetGuideViewMode para que o primeiro render em modo pro já leia o
    // escopo novo.
    if (mode === 'pro') {
      const scope = session?.surveyScope;
      if (scope && profileIsInertInPro(scope.profileId)) {
        const prevProfileId = scope.profileId;
        const prevLabel =
          resolveProfileDef(prevProfileId, listCustomProfiles())?.label || prevProfileId;
        store.setState({ session: setSurveyProfile(api.getSession(), 'generic') });
        api.persist();
        api.toast?.showUndoToast({
          message: `O perfil "${prevLabel}" não acrescenta nada no Modo Profissional — troquei para "Ambiente genérico".`,
          onUndo: () => {
            store.setState({ session: setSurveyProfile(api.getSession(), prevProfileId) });
            api.persist();
            renderScopeControls();
          },
        });
      }
    }
    api.guide.onSetGuideViewMode(mode);
    applyCaptureModeToIntake(mode);
  }

  function renderSurveySketch(containerId, scope, idPrefix) {
    const el = $(containerId);
    if (!el) return;
    el.innerHTML = generateSurveySketchSvg(scope, {
      idPrefix,
      theme: document.body.classList.contains('sun-mode') ? 'sun' : 'dark',
    });
  }

  function onSaveCustomProfile() {
    const session = api.syncEnsure();
    const scope = session.surveyScope;
    const name = window.prompt('Nome do perfil personalizado:', '');
    if (name == null) return; // cancelou
    const label = String(name).trim();
    if (!label) {
      window.alert('Informe um nome para o perfil.');
      return;
    }
    const modules = MODULE_IDS.filter((id) => scope.modules?.[id]);
    const saved = api.ctx.customProfiles.save({
      label,
      modules,
      quantities: { ...(scope.quantities || {}) },
      description: `Perfil personalizado: ${label}`,
    });
    if (!saved) {
      window.alert('Não foi possível salvar o perfil. Verifique o armazenamento local.');
      return;
    }
    store.setState({
      session: setSurveyProfile(getSession(), saved.id, {
        customProfiles: listCustomProfiles(),
      }),
    });
    api.persist();
    renderScopeControls();
  }

  function onDeleteCustomProfile() {
    const session = getSession();
    const pid = session?.surveyScope?.profileId;
    if (!isCustomProfileId(pid)) return;
    const def = resolveProfileDef(pid, listCustomProfiles());
    const label = def?.label || pid;
    // Reversível por toast, não confirm() bloqueante (§7.5 da UX spec) —
    // "excluir ambiente"/"limpar tudo" continuam com confirmação forte,
    // isto não é destrutivo real (a sessão atual não é apagada).
    api.ctx.customProfiles.remove(pid);
    store.setState({
      session: setSurveyProfile(getSession(), 'generic'),
    });
    api.persist();
    renderScopeControls();
    api.toast?.showUndoToast({
      message: `Perfil “${label}” excluído.`,
      onUndo: () => {
        if (def) api.ctx.customProfiles.save(def);
        store.setState({
          session: setSurveyProfile(getSession(), pid, { customProfiles: listCustomProfiles() }),
        });
        api.persist();
        renderScopeControls();
      },
    });
  }

  function renderScopeControls() {
    let session = api.syncEnsure();
    const fixed = fallbackDeletedCustomProfile(session);
    if (fixed !== session) {
      store.setState({ session: fixed });
      api.persist();
      session = fixed;
    }
    const scope = session.surveyScope;
    const loc = locale();
    const isPro = session.guideViewMode === 'pro';
    const english = loc === 'en-US';
    const mode = session.guideViewMode;
    const copy =
      mode === 'wizard'
        ? {
            label: english ? 'Initial checklist' : 'Roteiro inicial',
            help: english
              ? 'Sets the measurements requested by the guided survey. Optional adjustments are below.'
              : 'Define as medidas pedidas no passo a passo. Os ajustes de itens e quantidades são opcionais.',
            ai: english ? 'Suggest checklist adjustments' : 'Sugerir ajustes no roteiro',
          }
        : mode === 'pro'
          ? {
              label: english ? 'Additional items (optional)' : 'Itens complementares (opcional)',
              help: english
                ? 'Suggests additional checks. Add walls, openings and their details along the route; confirm other items when collecting.'
                : 'Sugere verificações complementares. Paredes, aberturas e detalhes são adicionados no percurso; os demais itens são confirmados durante a coleta.',
              ai: english ? 'Suggest additional items' : 'Sugerir itens complementares',
            }
          : {
              label: english
                ? 'Suggestion reference (optional)'
                : 'Referência para sugestões (opcional)',
              help: english
                ? 'Organizes suggested items. Choose and add what exists during collection; suggested counts do not confirm presence.'
                : 'Organiza os itens sugeridos. Escolha e adicione o que existe durante a coleta; as quantidades sugeridas não confirmam presença.',
              ai: english ? 'Suggest items to check' : 'Sugerir itens para conferir',
            };
    const label = $('scope-profile-label');
    if (label) label.textContent = copy.label;
    for (const id of ['scope-mode-help', 'profile-mode-help']) {
      const help = $(id);
      if (help) help.textContent = copy.help;
    }
    const purpose = $('ai-mode-purpose');
    if (purpose) purpose.textContent = copy.ai;
    fillProfileSelect(scope.profileId || 'generic', isPro);
    const cfgProfileEl = /** @type {HTMLSelectElement|null} */ ($('cfg-profile'));
    if (cfgProfileEl) cfgProfileEl.value = scope.profileId || 'generic';
    const customs = listCustomProfiles();
    const profile =
      resolveProfileDef(scope.profileId, customs) || PROFILES[scope.profileId] || PROFILES.generic;
    const desc = $('profile-desc');
    // Antes lia profile.description direto (sempre PT-BR); o catálogo
    // profiles.profile.<id>.desc existe em i18n.js desde sempre mas nunca
    // era chamado pela tela de intake (achado médio #8 da auditoria
    // 2026-07-25 — checklist de perfil/módulos ficava 100% PT-BR mesmo com
    // locale en-US).
    if (desc) {
      const base = isCustomProfileId(scope.profileId)
        ? profile.description || `Perfil personalizado: ${profile.label}`
        : tProfileDesc(scope.profileId || 'generic', profile.description, loc);
      // A descrição do perfil promete "paredes, larguras... portas e
      // janelas" no checklist — em modo pro nada disso vem daqui (achado
      // P1-5 da auditoria de UX). A ressalva vai neste texto, não num hint
      // solto: o “i” de #info-lbl-cfg-profile explica o papel do perfil.
      desc.textContent = isPro
        ? english
          ? `${base} — in Professional mode, add walls and openings along the route. This checklist covers additional items.`
          : `${base} — em Modo Profissional, paredes, larguras e aberturas não vêm deste checklist: você as insere ao percorrer o ambiente no guia.`
        : base;
    }
    const delBtn = /** @type {HTMLButtonElement|null} */ ($('btn-delete-custom-profile'));
    if (delBtn) {
      const showDel = isCustomProfileId(scope.profileId);
      delBtn.hidden = !showDel;
      delBtn.classList.toggle('hidden', !showDel);
      delBtn.disabled = !showDel;
    }
    // Texto de "Sim, escolha aqui" no Profissional mora no “i” de
    // #info-lbl-cfg-profile (mesmo padrão de ajuda do resto do app).
    // Sugestão de perfil relacionado ("smart nudge" — pedido do dono: app
    // mais esperto à medida que as escolhas são feitas). Puramente
    // informativo: só troca de fato se o usuário clicar no botão.
    const relatedBox = $('cfg-profile-related');
    if (relatedBox) {
      const suggestion = getRelatedProfileSuggestion(scope.profileId);
      relatedBox.classList.toggle('hidden', !suggestion);
      relatedBox.hidden = !suggestion;
      relatedBox.innerHTML = '';
      if (suggestion) {
        const p = document.createElement('span');
        p.textContent = suggestion.prompt;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'secondary';
        btn.textContent = suggestion.actionLabel;
        btn.addEventListener('click', () => {
          store.setState({ session: setSurveyProfile(getSession(), suggestion.targetId) });
          api.persist();
          renderScopeControls();
        });
        relatedBox.appendChild(p);
        relatedBox.appendChild(btn);
      }
    }
    const box = $('module-checks');
    if (!box) return;
    box.innerHTML = '';
    // Modo Profissional: paredes/larguras e as 4 aberturas hospedáveis numa
    // parede (porta/janela/nicho/cortina), prumo de parede e desnível/rebaixo
    // são definidos ao percorrer o ambiente na tela do guia
    // (session.proSequence), não aqui — mostrar os seletores de quantidade
    // normais seria enganoso (não fazem nada nesse modo). Os módulos em si
    // continuam com o valor padrão do perfil (não são desligados) — só a UI
    // de quantidade/checkbox some — porque outros tipos reaproveitam esses
    // moduleIds (ex.: soleira reusa o módulo "door"). Pilar/MEP/bancada/
    // eletros/acabamentos/extras continuam normais: não são gerenciados pela
    // sequência (ver PRO_MANAGED_MODULE_IDS em proSequence.js).
    // moduleId da cortina/persiana é 'curtains' (plural) — countKey/componentId
    // é 'curtain' (singular); os dois nomes coexistem no catálogo por razões
    // históricas (ver profiles.js MODULE_DEFS vs elementCatalog.js CURTAIN_SPEC).
    for (const id of MODULE_IDS) {
      if (isPro && PRO_MANAGED_MODULE_IDS.includes(id)) continue;
      const def = MODULE_DEFS[id];
      const row = document.createElement('div');
      row.className = 'module-check';
      row.dataset.moduleId = id;
      const top = document.createElement('div');
      top.className = 'module-check-top';
      const label = document.createElement('label');
      label.className = 'module-check-main';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.dataset.module = id;
      cb.checked = Boolean(scope.modules[id]);
      cb.disabled = Boolean(def.locked);
      cb.addEventListener('change', () => {
        store.setState({ session: setSurveyModule(getSession(), id, cb.checked) });
        api.persist();
        const suggestion = getRelatedModuleSuggestion(getSession().surveyScope);
        if (cb.checked && id === 'pillar' && suggestion) {
          const moduleId = suggestion.moduleId;
          store.setState({ session: setSurveyModule(getSession(), moduleId, true) });
          api.persist();
          api.toast?.showUndoToast({
            message: `${suggestion.prompt} Liguei ${suggestion.actionLabel.replace(/^Ligar\s+/i, '')}.`,
            onUndo: () => {
              store.setState({ session: setSurveyModule(getSession(), moduleId, false) });
              api.persist();
              renderScopeControls();
            },
          });
        }
        renderScopeControls();
      });
      const hintId = `mod-hint-${id}`;
      const moduleLabel = tModuleLabel(id, loc);
      const text = document.createElement('span');
      text.innerHTML = `<span class="mod-label">${escapeHtml(moduleLabel)}</span>`;
      label.appendChild(cb);
      label.appendChild(text);
      const head = document.createElement('div');
      head.className = 'label-with-info';
      head.appendChild(label);
      head.appendChild(makeInfoTipBtn(hintId, t('aria.about', loc, { label: moduleLabel })));
      top.appendChild(head);
      const panels = document.createElement('div');
      panels.className = 'module-check-panels';
      const hintPanel = document.createElement('div');
      hintPanel.id = hintId;
      hintPanel.className = 'info-tip-panel help-rule hidden';
      hintPanel.hidden = true;
      hintPanel.setAttribute('data-info-kind', 'module');
      hintPanel.textContent = def.hint ? tModuleHint(id, def.hint, loc) : def.hint;
      panels.appendChild(hintPanel);
      // 'ceiling_drop' (rebaixo) é inerte em pro (vem da sequência), mas seu
      // countKey irmão 'cornice' (sanca) continua válido — por isso a LINHA
      // do módulo fica visível (não entra em PRO_MANAGED_MODULE_IDS), só
      // este seletor específico some (PLANO-PERFIS-MODOS-ELEMENTOS.md
      // F1.5).
      const PRO_DEAD_COUNT_KEYS = new Set(['wall', 'width', 'ceiling_drop']);
      const keys = (def.countKeys || (def.countKey ? [def.countKey] : [])).filter(
        (k) => !(isPro && PRO_DEAD_COUNT_KEYS.has(k))
      );
      if (keys.length) {
        const qtyGroup = document.createElement('div');
        qtyGroup.className = 'module-qty-group';
        for (const countKey of keys) {
          if (!COUNTABLE_KINDS[countKey]) continue;
          const max = COUNTABLE_KINDS[countKey].max || MAX_INSTANCE;
          const qtyLabel = QTY_UI[countKey] ? tQtyLabel(countKey, loc) : 'Qtd';
          const qtyBlock = document.createElement('div');
          qtyBlock.className = 'module-qty-block';
          const qtyWrap = document.createElement('div');
          qtyWrap.className = 'module-qty';
          const qtyLab = document.createElement('label');
          qtyLab.textContent = `${qtyLabel}:`;
          const qtySel = document.createElement('select');
          // Alvo de toque: sem for/id, só a <select> estreita respondia ao
          // toque — o texto do label ao lado (achado de auditoria mobile)
          // parecia clicável mas não fazia nada.
          const qtySelId = `qty-${id}-${countKey}`;
          qtySel.id = qtySelId;
          qtyLab.htmlFor = qtySelId;
          qtySel.setAttribute('aria-label', qtyLabel);
          qtySel.disabled = !scope.modules[id];
          for (let q = 1; q <= max; q++) {
            const opt = document.createElement('option');
            opt.value = String(q);
            opt.textContent = String(q);
            qtySel.appendChild(opt);
          }
          qtySel.value = String(Math.min(scope.quantities?.[countKey] ?? 1, max));
          qtySel.addEventListener('change', () => {
            store.setState({
              session: setSurveyQuantity(getSession(), countKey, Number(qtySel.value)),
            });
            api.persist();
            renderScopeControls();
          });
          qtyWrap.appendChild(qtyLab);
          qtyWrap.appendChild(qtySel);
          const qtyHintId = `qty-hint-${id}-${countKey}`;
          const qtyHead = document.createElement('div');
          qtyHead.className = 'module-qty-head';
          qtyHead.appendChild(qtyWrap);
          qtyHead.appendChild(makeInfoTipBtn(qtyHintId, t('aria.about', loc, { label: qtyLabel })));
          const qtyPanel = document.createElement('div');
          qtyPanel.id = qtyHintId;
          qtyPanel.className = 'info-tip-panel help-rule hidden';
          qtyPanel.hidden = true;
          qtyPanel.setAttribute('data-info-kind', 'qty');
          qtyPanel.textContent = tQtyTitle(
            countKey,
            QTY_UI[countKey]?.title || QTY_UI[countKey]?.shortHelp || '',
            loc
          );
          panels.appendChild(qtyPanel);
          qtyBlock.appendChild(qtyHead);
          qtyGroup.appendChild(qtyBlock);
        }
        top.appendChild(qtyGroup);
      } else if (def.fixedGuideLabel) {
        const fixed = document.createElement('span');
        fixed.className = 'module-fixed-label';
        fixed.textContent = tModuleFixedLabel(id, def.fixedGuideLabel, loc);
        top.appendChild(fixed);
      }
      row.appendChild(top);
      row.appendChild(panels);
      box.appendChild(row);
    }
    const catalogForCount = isPro ? proExtraCatalog() : GUIDE_STEPS;
    const n = countActiveMeasures(catalogForCount, scope);
    const sum = $('scope-summary');
    if (sum) {
      if (isPro) {
        // Em modo pro, quantities.wall/door/window ficam no valor padrão do
        // perfil mas NÃO refletem a sequência real (que só existe depois de
        // entrar no guia) — mostrar "4 parede(s)" aqui seria inventar um
        // número. O resumo some quantos "pontos numéricos" viriam do resto
        // do escopo (fotos/segurança/MEP/pilar/acabamentos/extras), sem
        // contar paredes/aberturas.
        sum.textContent = english
          ? `~${n} additional measurement points (photos, safety, MEP, columns, finishes and extras). Add the actual walls and openings along the route.`
          : `~${n} pontos numéricos fora da planta (fotos, segurança, MEP, pilar, acabamentos, extras). Paredes e aberturas: quantas o ambiente tiver, definidas ao percorrer no guia.`;
      } else {
        const q = scope.quantities || {};
        const bits = [];
        // "largura" é dimensão (medida por vão de parede), não objeto contável —
        // fica embutida na contagem de pontos (~N), não listada ao lado de
        // porta/janela (achado §3.2 da UX spec: não misturar dimensão com módulo).
        if (scope.modules.core) bits.push(`${q.wall || 1} ${english ? 'wall(s)' : 'parede(s)'}`);
        if (scope.modules.door) bits.push(`${q.door || 1} ${english ? 'door(s)' : 'porta(s)'}`);
        if (scope.modules.window)
          bits.push(`${q.window || 1} ${english ? 'window(s)' : 'janela(s)'}`);
        if (scope.modules.extras)
          bits.push(`${q.custom || 1} ${english ? 'extra(s)' : 'extra(s)'}`);
        sum.textContent = english
          ? `~${n} measurement points${bits.length ? ` · ${bits.join(', ')}` : ''}. Counterclockwise from the entrance; heights from finished floor level. A photo does not automatically define the checklist.`
          : `~${n} pontos numéricos${bits.length ? ` · ${bits.join(', ')}` : ''}. Numeração anti-horária desde a entrada; alturas do NPA↑. Foto ≠ lista automática.`;
      }
    }
    renderSurveySketch('survey-sketch', scope, 'intake');
  }

  return {
    renderSurveySketch,
    renderScopeControls,
    applyCaptureModeToIntake,
    onSetCaptureModeDom,
    onSaveCustomProfile,
    onDeleteCustomProfile,
    listCustomProfiles,
    fillProfileSelect,
  };
}
