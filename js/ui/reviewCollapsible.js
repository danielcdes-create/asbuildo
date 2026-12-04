// @ts-check
/**
 * Componente e helpers reutilizáveis de seções recolhíveis (`<details>`/`<summary>`)
 * padronizadas para toda a aba `3 · Revisar` (Progressive Disclosure).
 */

import { activeSurveyProject } from '../domain/surveyProjects.js';

/**
 * Chave estável de sessão + projeto ativo para preservar o estado aberto de
 * seções recolhíveis durante ações internas na Revisão, mas recolher ao trocar
 * de sessão ou de projeto.
 * @param {import('../domain/session.js').Session|null|undefined} session
 * @returns {string}
 */
export function reviewNavigationKey(session) {
  if (!session) return '';
  const proj = activeSurveyProject(session);
  return `${session.id || ''}|${proj?.id || 'whole'}`;
}

/**
 * Lê se `<details data-review-section="...">` estava aberto na mesma sessão/projeto.
 * @param {HTMLElement|null|undefined} host
 * @param {string} sectionKey
 * @param {string} navKey
 * @returns {boolean}
 */
export function readReviewSectionOpen(host, sectionKey, navKey) {
  if (!host || typeof host.querySelector !== 'function') return false;
  const sameNav = Boolean(navKey) && host.dataset?.reviewNavKey === navKey;
  if (!sameNav) return false;
  const details = /** @type {HTMLDetailsElement|null} */ (
    host.querySelector(`details[data-review-section="${sectionKey}"]`)
  );
  return Boolean(details?.open);
}

/**
 * Registra a chave de navegação atual no host após ler estados abertos.
 * @param {HTMLElement|null|undefined} host
 * @param {string} navKey
 */
export function stampReviewNavKey(host, navKey) {
  if (host?.dataset) host.dataset.reviewNavKey = navKey;
}

/**
 * Renderiza o bloco `<details>`/`<summary>` padronizado da aba `3 · Revisar`,
 * preservando setas nativas (`▶`/`▼`), espaçamento, tema escuro e teclado.
 * @param {{
 *   sectionKey: string,
 *   titleHtml: string,
 *   metaHtml?: string,
 *   bodyHtml: string,
 *   open?: boolean,
 *   detailsClass?: string,
 *   summaryClass?: string,
 *   bodyClass?: string,
 * }} opts
 * @returns {string}
 */
export function renderReviewCollapsibleHtml(opts) {
  const {
    sectionKey,
    titleHtml,
    metaHtml = '',
    bodyHtml,
    open = false,
    detailsClass = '',
    summaryClass = '',
    bodyClass = '',
  } = opts;
  const dCls = ['review-collapsible-details', detailsClass].filter(Boolean).join(' ');
  const sCls = ['review-collapsible-summary', summaryClass].filter(Boolean).join(' ');
  const bCls = ['review-collapsible-body', bodyClass].filter(Boolean).join(' ');
  const sepAndMeta = metaHtml
    ? `<span class="review-collapsible-sep" aria-hidden="true">·</span>${metaHtml}`
    : '';
  return `<details class="${dCls}" data-review-section="${sectionKey}"${open ? ' open' : ''}><summary class="${sCls}">${titleHtml}${sepAndMeta}</summary><div class="${bCls}">${bodyHtml}</div></details>`;
}

/**
 * Mantém o `.info-tip-panel` visível logo abaixo do cabeçalho tanto quando a
 * seção está recolhida (fora do `<details>` fechado) quanto quando expandida
 * (no topo de `.review-collapsible-body`, acima da lista/tabela).
 * @param {Element|null|undefined} section
 */
export function syncReviewInfoPanelSlot(section) {
  if (!section || !section.children) return;
  const children = [...section.children];
  const details = /** @type {HTMLDetailsElement|undefined} */ (
    children.find(
      (c) =>
        c.tagName?.toLowerCase() === 'details' &&
        c.classList?.contains('review-collapsible-details')
    )
  );
  const infoBtn = children.find((c) => c.classList?.contains('review-collapsible-info-btn'));
  if (!details || !infoBtn) return;
  const panelId = infoBtn.getAttribute('aria-controls');
  const doc = section.ownerDocument;
  const panel = panelId && doc?.getElementById ? doc.getElementById(panelId) : null;
  if (!panel) return;
  if (details.open) {
    const body = details.querySelector('.review-collapsible-body');
    if (body && panel.parentElement !== body && typeof body.prepend === 'function') {
      body.prepend(panel);
    }
  } else if (panel.parentElement !== section && typeof infoBtn.after === 'function') {
    infoBtn.after(panel);
  }
}

/**
 * Sincroniza o slot de `.info-tip-panel` em todas as seções recolhíveis da raiz.
 * @param {ParentNode|null|undefined} root
 */
export function syncAllReviewInfoPanelSlots(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  root.querySelectorAll('.review-collapsible').forEach((sec) => syncReviewInfoPanelSlot(sec));
}

/**
 * Fecha todas as seções recolhíveis da aba `3 · Revisar` ao carregar ou entrar
 * na aba, garantindo abertura 100% recolhida por padrão sem exceções.
 * @param {ParentNode|null|undefined} root
 */
export function collapseAllReviewSections(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  root.querySelectorAll('details[open]').forEach((el) => {
    /** @type {HTMLDetailsElement} */ (el).open = false;
    el.removeAttribute?.('open');
  });
  root
    .querySelectorAll('[data-review-nav-key], [data-navigation-key], [data-session-id]')
    .forEach((el) => {
      el.removeAttribute?.('data-review-nav-key');
      el.removeAttribute?.('data-navigation-key');
      el.removeAttribute?.('data-session-id');
    });
  syncAllReviewInfoPanelSlots(root);
}

/**
 * Liga o comportamento unificado das seções recolhíveis em `#panel-review`.
 * Idempotente; captura `toggle` em fase de captura para cobrir seções estáticas e dinâmicas.
 * @param {HTMLElement|null|undefined} root
 */
export function wireReviewCollapsibles(root) {
  if (!root || typeof root.addEventListener !== 'function') return;
  if (root.getAttribute?.('data-review-collapsibles-wired') === '1') return;
  root.setAttribute?.('data-review-collapsibles-wired', '1');
  root.addEventListener(
    'toggle',
    (ev) => {
      const target = /** @type {Element|null} */ (ev.target);
      if (!target || !target.classList?.contains('review-collapsible-details')) return;
      const section = target.closest?.('.review-collapsible');
      if (section) syncReviewInfoPanelSlot(section);
    },
    true
  );
  syncAllReviewInfoPanelSlots(root);
}
