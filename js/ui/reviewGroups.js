// @ts-check
/**
 * Navegação da Revisão: um grupo visível por vez (conferência, desenhos,
 * medidas, exportar). Sem store — o painel guarda o grupo ativo no DOM.
 */

export const REVIEW_GROUPS = /** @type {const} */ (['check', 'drawings', 'measures', 'export']);

/** @typedef {(typeof REVIEW_GROUPS)[number]} ReviewGroupId */

/**
 * @param {string|null|undefined} id
 * @returns {ReviewGroupId}
 */
export function normalizeReviewGroup(id) {
  return REVIEW_GROUPS.includes(/** @type {ReviewGroupId} */ (id))
    ? /** @type {ReviewGroupId} */ (id)
    : 'check';
}

/**
 * @param {ParentNode|null|undefined} root
 * @param {string|null|undefined} groupId
 * @returns {ReviewGroupId}
 */
export function setActiveReviewGroup(root, groupId) {
  const id = normalizeReviewGroup(groupId);
  const panel =
    root && 'id' in root && /** @type {HTMLElement} */ (root).id === 'panel-review'
      ? /** @type {HTMLElement} */ (root)
      : root && 'querySelector' in root
        ? /** @type {HTMLElement|null} */ (root.querySelector('#panel-review'))
        : null;
  if (!panel) return id;
  panel.setAttribute('data-review-group', id);
  panel.querySelectorAll('[data-review-group-panel]').forEach((el) => {
    const on = el.getAttribute('data-review-group-panel') === id;
    el.classList.toggle('hidden', !on);
    if (on) el.removeAttribute('hidden');
    else el.setAttribute('hidden', '');
  });
  panel.querySelectorAll('[data-review-group-tab]').forEach((btn) => {
    const on = btn.getAttribute('data-review-group-tab') === id;
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
    btn.setAttribute('tabindex', on ? '0' : '-1');
    btn.classList.toggle('active', on);
  });
  return id;
}

/**
 * @param {ParentNode|null|undefined} root
 * @returns {ReviewGroupId}
 */
export function activeReviewGroup(root) {
  const panel =
    root && 'id' in root && /** @type {HTMLElement} */ (root).id === 'panel-review'
      ? /** @type {HTMLElement} */ (root)
      : root && 'querySelector' in root
        ? /** @type {HTMLElement|null} */ (root.querySelector('#panel-review'))
        : null;
  return normalizeReviewGroup(panel?.getAttribute('data-review-group'));
}

/**
 * Liga os botões do tablist. Idempotente.
 * @param {ParentNode|null|undefined} root
 * @param {((groupId: ReviewGroupId) => void)|null} [onChange]
 */
export function wireReviewGroupNav(root, onChange = null) {
  const panel =
    root && 'id' in root && /** @type {HTMLElement} */ (root).id === 'panel-review'
      ? /** @type {HTMLElement} */ (root)
      : root && 'querySelector' in root
        ? /** @type {HTMLElement|null} */ (root.querySelector('#panel-review'))
        : null;
  if (!panel || panel.getAttribute('data-review-groups-wired') === '1') return;
  panel.setAttribute('data-review-groups-wired', '1');
  panel.querySelectorAll('[data-review-group-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextId = setActiveReviewGroup(panel, btn.getAttribute('data-review-group-tab'));
      onChange?.(nextId);
    });
  });
  const nav = panel.querySelector('#review-group-nav');
  nav?.addEventListener('keydown', (ev) => {
    const key = /** @type {KeyboardEvent} */ (ev).key;
    if (key !== 'ArrowRight' && key !== 'ArrowLeft') return;
    const tabs = [...panel.querySelectorAll('[data-review-group-tab]')];
    const current = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
    if (current < 0) return;
    const next =
      key === 'ArrowRight'
        ? (current + 1) % tabs.length
        : (current - 1 + tabs.length) % tabs.length;
    const id = tabs[next].getAttribute('data-review-group-tab');
    const nextId = setActiveReviewGroup(panel, id);
    onChange?.(nextId);
    /** @type {HTMLElement} */ (tabs[next]).focus();
    ev.preventDefault();
  });
  setActiveReviewGroup(panel, panel.getAttribute('data-review-group') || 'check');
}
