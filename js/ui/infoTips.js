/**
 * Ajuda clicável “i” (extraído de app.js — D-P6).
 */

const wiredDocs = new WeakSet();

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

function closePanelAndResetButtons(panel, doc) {
  panel.classList.add('hidden');
  panel.setAttribute('hidden', '');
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
      panel = wrap?.querySelector?.('.info-tip-panel') || btn.nextElementSibling;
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
      const moduleRow = btn.closest('.module-check');
      if (moduleRow) moduleRow.classList.add('module-check--info-open');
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
