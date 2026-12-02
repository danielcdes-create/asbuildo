// @ts-check
/**
 * Glossário fixo NPA / Int / Ext (D-C2) — reutilizável em guia e revisão.
 */

import { getGlossaryEntries, glossaryTitle } from '../domain/i18n.js';

export const GLOSSARY_ENTRIES = getGlossaryEntries('pt-BR');

/**
 * HTML do glossário (sem scripts).
 * @param {{ compact?: boolean, locale?: string }} [opts]
 * @returns {string}
 */
export function buildGlossaryHtml(opts = {}) {
  const compact = Boolean(opts.compact);
  const locale = opts.locale || 'pt-BR';
  const entries = getGlossaryEntries(locale);
  const items = entries
    .map((e) => `<li><strong>${escapeHtml(e.term)}</strong> — ${escapeHtml(e.def)}</li>`)
    .join('');
  const title = glossaryTitle(locale, compact);
  return `<div class="asbuildo-glossary" role="region" aria-label="${escapeHtml(title)}">
    <strong class="asbuildo-glossary-title">${escapeHtml(title)}</strong>
    <ul class="asbuildo-glossary-list">${items}</ul>
  </div>`;
}

/**
 * @param {unknown} s
 */
function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Preenche um elemento com o glossário (idempotente).
 * @param {HTMLElement|null} el
 * @param {{ compact?: boolean, locale?: string }} [opts]
 */
export function renderGlossary(el, opts = {}) {
  if (!el) return;
  el.innerHTML = buildGlossaryHtml(opts);
  el.classList.remove('hidden');
  el.removeAttribute('hidden');
}
