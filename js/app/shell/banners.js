/**
 * Banners e mensagens de storage (DOM).
 */

import { t } from '../../domain/i18n.js';

/** @param {(id: string) => HTMLElement|null} $ */
export function createBanners($, getSession) {
  function showFileProtocolBanner() {
    if (location.protocol === 'file:') {
      const el = $('file-protocol-banner');
      if (el) el.classList.remove('hidden');
    }
  }

  function showMultiTabBanner(msg) {
    const el = $('multi-tab-banner');
    const text = $('multi-tab-banner-text');
    if (!el) return;
    if (text) text.textContent = msg;
    else el.textContent = msg;
    el.classList.remove('hidden');
    el.removeAttribute('hidden');
  }

  function dismissMultiTabBanner() {
    const el = $('multi-tab-banner');
    if (!el) return;
    el.classList.add('hidden');
    el.setAttribute('hidden', '');
  }

  /** Sugestão de Modo experiente a partir do 3º ambiente (§6.3 da UX spec). */
  function showExpertModeSuggestBanner() {
    const el = $('expert-mode-suggest-banner');
    if (!el) return;
    el.classList.remove('hidden');
    el.removeAttribute('hidden');
  }

  function dismissExpertModeSuggestBanner() {
    const el = $('expert-mode-suggest-banner');
    if (!el) return;
    el.classList.add('hidden');
    el.setAttribute('hidden', '');
  }

  function showStorageError(msg, kind = 'error') {
    if (!msg) return;
    const session = getSession();
    const stage = session?.stage || 'intake';
    const locale = session?.settings?.locale;
    const prefixed =
      kind === 'success' ? msg : t('chrome.storagePrefix', locale, { msg: String(msg) });
    /** @type {string[]} */
    let order = ['intake-session-msg', 'intake-error', 'measure-msg', 'session-file-msg'];
    if (stage === 'review') {
      order = ['session-file-msg', 'intake-session-msg', 'intake-error'];
    } else if (stage === 'guided_measure') {
      order = ['measure-msg', 'intake-session-msg', 'session-file-msg'];
    } else {
      order = ['intake-session-msg', 'intake-error', 'session-file-msg'];
    }
    const cls =
      kind === 'warn' ? 'alert warn' : kind === 'success' ? 'alert success' : 'alert error';
    for (const id of order) {
      const el = $(id);
      if (!el) continue;
      const panel = el.closest('section');
      if (panel && panel.classList.contains('hidden')) continue;
      el.className = cls;
      el.textContent = prefixed;
      el.classList.remove('hidden');
      return;
    }
    for (const id of order) {
      const el = $(id);
      if (!el) continue;
      el.className = cls;
      el.textContent = prefixed;
      el.classList.remove('hidden');
      break;
    }
  }

  return {
    showFileProtocolBanner,
    showMultiTabBanner,
    dismissMultiTabBanner,
    showStorageError,
    showExpertModeSuggestBanner,
    dismissExpertModeSuggestBanner,
  };
}
