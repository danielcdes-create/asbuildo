// @ts-check
/**
 * Ajuda clicável “i” (extraído de app.js — D-P6).
 */

const wiredDocs = new WeakSet();
/** @type {WeakMap<Element, (open: boolean) => void>} */
const panelContent = new WeakMap();

/** @param {Element} panel @param {(open: boolean) => void} update */
export function setInfoTipContent(panel, update) {
  panelContent.set(panel, update);
  if (!panel.hasAttribute('hidden')) update(true);
}

function escapeAttr(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cssEscape(value) {
  const str = String(value ?? '');
  if (typeof globalThis.CSS?.escape === 'function') {
    return globalThis.CSS.escape(str);
  }
  return str.replace(/["\\]/g, '\\$&');
}

/**
 * Garante que o painel recém-aberto não fique encoberto por barras fixas
 * inferiores (#field-action-bar, #pro-action-bar, .scope-sticky-footer) nem
 * pelo topo fixo (#app-topbar), preservando o botão acionador na tela.
 * @param {HTMLElement} btn
 * @param {Element} panel
 * @param {Document|null|undefined} doc
 */
function ensureOpenTipVisible(btn, panel, doc) {
  if (
    typeof window === 'undefined' ||
    typeof panel?.getBoundingClientRect !== 'function' ||
    typeof btn?.getBoundingClientRect !== 'function'
  ) {
    return;
  }
  const rect = panel.getBoundingClientRect();
  if (rect.height <= 0 && rect.width <= 0) return;

  const scroller = panel.closest?.('.app-dialog-panel, .photo-lightbox-panel, dialog.app-modal');
  if (scroller && typeof scroller.getBoundingClientRect === 'function') {
    const sRect = scroller.getBoundingClientRect();
    if (rect.bottom > sRect.bottom - 12 && typeof scroller.scrollBy === 'function') {
      const btnRect = btn.getBoundingClientRect();
      const maxDown = Math.max(0, btnRect.top - (sRect.top + 8));
      const delta = Math.min(rect.bottom - (sRect.bottom - 12), maxDown);
      if (delta > 4) scroller.scrollBy(0, delta);
    }
    return;
  }

  const viewH = window.innerHeight || 0;
  if (viewH <= 0 || typeof window.scrollBy !== 'function') return;

  const topbar = doc?.getElementById?.('app-topbar');
  const topRect = topbar?.getBoundingClientRect?.();
  const viewTop = topRect && topRect.height > 0 ? Math.max(0, topRect.bottom) + 8 : 8;

  let bottomInset = 12;
  for (const sel of ['#field-action-bar', '#pro-action-bar', '.scope-sticky-footer']) {
    const bar = doc?.querySelector?.(sel);
    if (!bar || bar.classList?.contains('hidden') || bar.hasAttribute?.('hidden')) continue;
    const st = globalThis.getComputedStyle?.(bar);
    if (st && st.position !== 'fixed' && st.position !== 'sticky') continue;
    const br = bar.getBoundingClientRect?.();
    if (br && br.height > 0 && br.top < viewH) {
      bottomInset = Math.max(bottomInset, viewH - br.top + 12);
    }
  }
  const viewBottom = viewH - bottomInset;
  if (viewBottom <= viewTop) return;

  const btnRect = btn.getBoundingClientRect();
  if (rect.bottom > viewBottom) {
    const maxScrollDown = Math.max(0, btnRect.top - viewTop);
    const delta = Math.min(rect.bottom - viewBottom, maxScrollDown);
    if (delta > 4) window.scrollBy(0, delta);
  } else if (rect.top < viewTop) {
    window.scrollBy(0, rect.top - viewTop);
  }
}

function closePanelAndResetButtons(panel, doc) {
  panel.classList.add('hidden');
  panel.setAttribute('hidden', '');
  panelContent.get(panel)?.(false);
  const pid = panel.id;
  if (pid && typeof doc?.querySelectorAll === 'function') {
    doc
      .querySelectorAll(`.info-tip-btn[aria-controls="${cssEscape(pid)}"]`)
      .forEach((b) => b.setAttribute('aria-expanded', 'false'));
  }
  const wrap = panel.closest?.(
    '.heading-with-info, .label-with-info, .module-qty-head, .module-check, .module-check-panels'
  );
  wrap?.querySelectorAll?.('.info-tip-btn')?.forEach((b) => {
    const ctrl = b.getAttribute('aria-controls');
    if (!ctrl || ctrl === pid) b.setAttribute('aria-expanded', 'false');
  });
  const modRow = panel.closest?.('.module-check');
  if (modRow) {
    const anyOpen = [...modRow.querySelectorAll('.info-tip-panel')].some(
      (p) => !p.classList.contains('hidden') && !p.hasAttribute('hidden')
    );
    if (!anyOpen) modRow.classList.remove('module-check--info-open');
  }
}

/**
 * Fecha todos os painéis `.info-tip-panel` abertos, exceto `exceptPanel` (se informado).
 * @param {ParentNode} scopeRoot
 * @param {Element|null} [exceptPanel]
 * @param {Document} [doc]
 * @param {Node|null} [clickTarget]
 */
export function closeOpenInfoTips(
  scopeRoot,
  exceptPanel = null,
  doc = document,
  clickTarget = null
) {
  if (!scopeRoot || typeof scopeRoot.querySelectorAll !== 'function') return;
  scopeRoot.querySelectorAll('.info-tip-panel').forEach((p) => {
    if (p === exceptPanel) return;
    if (p.classList.contains('hidden') && p.hasAttribute('hidden')) return;
    const keepGroup = clickTarget ? p.closest?.('#step-attachments-wrap') : null;
    if (keepGroup && keepGroup.contains?.(clickTarget)) return;
    closePanelAndResetButtons(p, doc);
  });
}

/**
 * @param {HTMLElement|Document} [root]
 */
export function wireInfoTips(root = document) {
  if (/** @type {any} */ (root).__asbuildoInfoTips) return;
  /** @type {any} */ (root).__asbuildoInfoTips = true;

  const doc = /** @type {Document} */ (
    'ownerDocument' in root && root.ownerDocument ? root.ownerDocument : root
  );

  root.addEventListener('click', (ev) => {
    const t = /** @type {HTMLElement|null} */ (ev.target);
    const btn = t?.closest?.('.info-tip-btn');
    if (!btn || !(btn instanceof HTMLElement)) {
      if (!t?.closest?.('.info-tip-panel')) {
        closeOpenInfoTips(root, null, doc, t);
      }
      return;
    }
    if (root !== doc && root instanceof HTMLElement && !root.contains(btn)) return;
    ev.preventDefault();
    ev.stopPropagation();
    const panelId = btn.getAttribute('aria-controls');
    let panel = panelId ? doc.getElementById(panelId) : null;
    if (!panel) {
      const wrap = btn.closest(
        '.heading-with-info, .label-with-info, .module-qty-head, .module-check, .module-check-panels'
      );
      panel = /** @type {HTMLElement|null} */ (
        wrap?.querySelector?.('.info-tip-panel') || btn.nextElementSibling
      );
      if (panel && !panel.classList?.contains('info-tip-panel')) panel = null;
    }
    if (!panel) return;
    const willOpen = panel.classList.contains('hidden') || panel.hasAttribute('hidden');

    if (willOpen) {
      closeOpenInfoTips(doc || root, panel, doc);
      if (root !== doc) closeOpenInfoTips(root, panel, doc);
      panel.classList.remove('hidden');
      panel.removeAttribute('hidden');
      btn.setAttribute('aria-expanded', 'true');
      panelContent.get(panel)?.(true);
      const moduleRow = btn.closest('.module-check');
      if (moduleRow) moduleRow.classList.add('module-check--info-open');
      ensureOpenTipVisible(btn, panel, doc);
    } else {
      closePanelAndResetButtons(panel, doc);
      btn.setAttribute('aria-expanded', 'false');
    }
  });

  if (doc && typeof doc.addEventListener === 'function' && !wiredDocs.has(doc)) {
    wiredDocs.add(doc);
    doc.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape') return;
      closeOpenInfoTips(doc, null, doc);
    });
  }
}

/**
 * @param {string} panelId
 * @param {string} [ariaLabel]
 * @returns {HTMLButtonElement}
 */
export function makeInfoTipBtn(
  panelId,
  ariaLabel = 'Mais informações — clique para abrir ou fechar'
) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'info-tip-btn';
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', panelId);
  btn.setAttribute('aria-label', ariaLabel);
  btn.textContent = 'i';
  return btn;
}

/**
 * Markup do padrão “i” + painel (views geradas em string). O botão vai no
 * `.heading-with-info`; o painel é irmão, fechado até o clique.
 * @param {string} panelId
 * @param {string} ariaLabel
 * @param {string} bodyHtml
 * @returns {{ btn: string, panel: string }}
 */
export function infoTipPair(panelId, ariaLabel, bodyHtml) {
  const safeId = escapeAttr(panelId);
  const safeAria = escapeAttr(ariaLabel);
  return {
    btn: `<button type="button" class="info-tip-btn" aria-expanded="false" aria-controls="${safeId}" aria-label="${safeAria}">i</button>`,
    panel: `<div id="${safeId}" class="info-tip-panel help-rule hidden" hidden>${bodyHtml}</div>`,
  };
}
