/**
 * Avisos informativos da sessão: toque oculta e não volta até recarregar.
 */
const dismissed = new Set();

export function sessionNoticeDismissed(key, sessionId = '') {
  if (!key) return false;
  const scoped = sessionId ? `${sessionId}:${key}` : String(key);
  return dismissed.has(scoped) || dismissed.has(String(key));
}

export function dismissSessionNotice(key, sessionId = '') {
  if (!key) return;
  dismissed.add(sessionId ? `${sessionId}:${key}` : String(key));
}

export function clearDismissedSessionNotices() {
  dismissed.clear();
}

/**
 * @param {HTMLElement|null|undefined} el
 * @param {string} key
 * @returns {HTMLElement|null}
 */
export function markDismissibleNotice(el, key) {
  if (!el || !key) return el || null;
  if (dismissed.has(key)) {
    el.remove();
    return null;
  }
  el.dataset.sessionDismiss = key;
  el.classList.add('session-dismissible');
  if (!el.getAttribute('title')) el.setAttribute('title', 'Toque para ocultar nesta sessão');
  if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
  return el;
}

/**
 * @param {HTMLElement|Document} [root]
 */
export function wireSessionNotices(root = document) {
  if (/** @type {any} */ (root).__asbuildoSessionNotices) return;
  /** @type {any} */ (root).__asbuildoSessionNotices = true;
  const hide = (el) => {
    const key = el?.getAttribute?.('data-session-dismiss');
    if (key) dismissed.add(key);
    el?.remove?.();
  };
  root.addEventListener('click', (ev) => {
    const el = /** @type {HTMLElement} */ (ev.target)?.closest?.('[data-session-dismiss]');
    if (!el) return;
    ev.preventDefault();
    hide(el);
  });
  root.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const el = /** @type {HTMLElement} */ (ev.target)?.closest?.('[data-session-dismiss]');
    if (!el) return;
    ev.preventDefault();
    hide(el);
  });
}
