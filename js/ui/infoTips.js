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
    const t = /** @type {HTMLElement} */ (ev.target);
    const btn = t?.closest?.('.info-tip-btn');
    if (!btn || !(btn instanceof HTMLElement)) return;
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

    const moduleRow = btn.closest('.module-check');
    if (willOpen && moduleRow) {
      moduleRow.querySelectorAll('.info-tip-panel').forEach((p) => {
        if (p === panel) return;
        p.classList.add('hidden');
        p.setAttribute('hidden', '');
        const pid = p.id;
        if (!pid) return;
        moduleRow
          .querySelectorAll(`.info-tip-btn[aria-controls="${cssEscape(pid)}"]`)
          .forEach((b) => b.setAttribute('aria-expanded', 'false'));
      });
      moduleRow.classList.add('module-check--info-open');
    } else if (!willOpen && moduleRow) {
      const stillOpen = [...moduleRow.querySelectorAll('.info-tip-panel')].some(
        (p) => p !== panel && !p.classList.contains('hidden')
      );
      if (!stillOpen) moduleRow.classList.remove('module-check--info-open');
    }

    panel.classList.toggle('hidden', !willOpen);
    if (willOpen) panel.removeAttribute('hidden');
    else {
      panel.setAttribute('hidden', '');
      if (moduleRow) {
        const any = [...moduleRow.querySelectorAll('.info-tip-panel')].some(
          (p) => !p.classList.contains('hidden')
        );
        if (!any) moduleRow.classList.remove('module-check--info-open');
      }
    }
    btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  });

  if (doc && typeof doc.addEventListener === 'function' && !wiredDocs.has(doc)) {
    wiredDocs.add(doc);
    doc.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape') return;
      doc.querySelectorAll('.info-tip-panel:not(.hidden)').forEach((panel) => {
        panel.classList.add('hidden');
        panel.setAttribute('hidden', '');
        const id = panel.id;
        if (!id) return;
        doc
          .querySelectorAll(`.info-tip-btn[aria-controls="${cssEscape(id)}"]`)
          .forEach((b) => b.setAttribute('aria-expanded', 'false'));
      });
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
