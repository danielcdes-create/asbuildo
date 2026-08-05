/**
 * Banners e mensagens de storage (DOM).
 */

import { t } from '../../domain/i18n.js';

/**
 * Banners de topo coordenados: no primeiro contato do novato chegavam a
 * empilhar 3 de uma vez (multi-aba + atualização PWA + onboarding) antes de
 * qualquer conteúdo — achado N3 do PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE. Só o
 * pendente de maior prioridade fica visível; dispensar/resolver um revela o
 * próximo. Integridade de dado (multi-aba) vem antes de tudo.
 * Fora do coordenador: #file-protocol-banner (erro fatal de boot) e os alerts
 * inline contextuais (storage/quota/mensagens de estágio).
 */
const TOP_BANNER_PRIORITY = [
  'multi-tab-banner',
  'pwa-update-banner',
  'onboarding-banner',
  'expert-mode-suggest-banner',
];

/** @param {(id: string) => HTMLElement|null} $ */
export function createBanners($, getSession) {
  /** @type {Set<string>} */
  const pendingTopBanners = new Set();

  function renderTopBanners() {
    const visibleId = TOP_BANNER_PRIORITY.find((id) => pendingTopBanners.has(id));
    for (const id of TOP_BANNER_PRIORITY) {
      const el = $(id);
      if (!el) continue;
      if (id === visibleId) {
        el.classList.remove('hidden');
        el.removeAttribute('hidden');
      } else {
        el.classList.add('hidden');
        el.setAttribute('hidden', '');
      }
    }
  }

  /** @param {string} id */
  function requestTopBanner(id) {
    pendingTopBanners.add(id);
    renderTopBanners();
  }

  /** @param {string} id */
  function releaseTopBanner(id) {
    pendingTopBanners.delete(id);
    renderTopBanners();
  }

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
    requestTopBanner('multi-tab-banner');
  }

  function dismissMultiTabBanner() {
    releaseTopBanner('multi-tab-banner');
  }

  /** Sugestão de Modo experiente a partir do 3º ambiente (§6.3 da UX spec). */
  function showExpertModeSuggestBanner() {
    requestTopBanner('expert-mode-suggest-banner');
  }

  function dismissExpertModeSuggestBanner() {
    releaseTopBanner('expert-mode-suggest-banner');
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
    requestTopBanner,
    releaseTopBanner,
  };
}
