// @ts-check
/** Keyboard and focus behavior for the creation and onboarding dialogs. */

/** @param {HTMLElement|null} element */
function isAvailable(element) {
  if (!element?.isConnected || element.closest('[hidden], [inert]')) return false;
  const style = element.ownerDocument.defaultView?.getComputedStyle(element);
  return (
    !element.matches(':disabled') &&
    element.getClientRects().length > 0 &&
    style?.visibility !== 'hidden' &&
    style?.visibility !== 'collapse'
  );
}

/** @param {HTMLElement} dialog */
function focusables(dialog) {
  const elements = /** @type {HTMLElement[]} */ ([
    ...dialog.querySelectorAll('button, a[href], input, select, textarea, summary, [tabindex]'),
  ]).filter((element) => element.tabIndex >= 0 && isAvailable(element));
  return elements.filter((element) => {
    if (!(element instanceof HTMLInputElement) || element.type !== 'radio' || !element.name)
      return true;
    const group = elements.filter(
      (candidate) =>
        candidate instanceof HTMLInputElement &&
        candidate.type === 'radio' &&
        candidate.name === element.name &&
        candidate.form === element.form
    );
    return (
      element ===
      (group.find((candidate) => /** @type {HTMLInputElement} */ (candidate).checked) || group[0])
    );
  });
}

/**
 * Create once per shell. Cancel callbacks reuse the caller's cleanup behavior;
 * they should call close, just like their visible Cancel buttons do.
 * @param {Document} [doc]
 */
export function createDialogController(doc = document) {
  /** @type {{ dialog: HTMLElement, opener: HTMLElement|null, onCancel?: () => void, tabindex: string|null }|null} */
  let active = null;
  /** @type {Array<{ element: HTMLElement, inert: string|null }>} */
  let background = [];
  let bodyOverflow = '';
  let bodyOverflowPriority = '';

  /** @param {HTMLElement} dialog */
  function focusInside(dialog) {
    const target = focusables(dialog)[0] || dialog;
    if (target === dialog && !dialog.hasAttribute('tabindex')) dialog.tabIndex = -1;
    target.focus({ preventScroll: true });
  }

  /** @param {KeyboardEvent} event */
  function onKeydown(event) {
    if (!active) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (active.onCancel) active.onCancel();
      else close(active.dialog);
      return;
    }
    if (event.key !== 'Tab') return;
    const elements = focusables(active.dialog);
    const first = elements[0];
    const last = elements.at(-1);
    const current = doc.activeElement;
    if (!first) {
      event.preventDefault();
      focusInside(active.dialog);
    } else if (!active.dialog.contains(current) || current === active.dialog) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    } else if (
      event.shiftKey &&
      (current === first || !elements.includes(/** @type {HTMLElement} */ (current)))
    ) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && current === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /** @param {FocusEvent} event */
  function onFocusIn(event) {
    if (active && !active.dialog.contains(/** @type {Node|null} */ (event.target)))
      focusInside(active.dialog);
  }

  /**
   * @param {HTMLElement|null} dialog
   * @param {{ initialFocus?: HTMLElement|null, onCancel?: () => void }} [options]
   */
  function show(dialog, options = {}) {
    if (!dialog) return;
    const opener =
      active?.opener ||
      (doc.activeElement !== doc.body ? /** @type {HTMLElement|null} */ (doc.activeElement) : null);
    if (active?.dialog !== dialog) {
      if (active) close(active.dialog, { restoreFocus: false });
      active = {
        dialog,
        opener,
        onCancel: options.onCancel,
        tabindex: dialog.getAttribute('tabindex'),
      };
      bodyOverflow = doc.body.style.getPropertyValue('overflow');
      bodyOverflowPriority = doc.body.style.getPropertyPriority('overflow');
      background = [];
      for (const child of doc.body.children) {
        if (!(child instanceof HTMLElement) || child === dialog || child.contains(dialog)) continue;
        background.push({ element: child, inert: child.getAttribute('inert') });
        child.inert = true;
      }
      doc.body.style.setProperty('overflow', 'hidden');
      doc.addEventListener('keydown', onKeydown, true);
      doc.addEventListener('focusin', onFocusIn, true);
    } else {
      active.onCancel = options.onCancel;
    }
    dialog.classList.remove('hidden');
    dialog.removeAttribute('hidden');
    dialog.scrollTop = 0;
    dialog.querySelector('.app-dialog-panel')?.scrollTo(0, 0);
    if (
      options.initialFocus &&
      dialog.contains(options.initialFocus) &&
      isAvailable(options.initialFocus)
    )
      options.initialFocus.focus({ preventScroll: true });
    else focusInside(dialog);
  }

  /**
   * @param {HTMLElement|null} dialog
   * @param {{ restoreFocus?: boolean }} [options]
   */
  function close(dialog, { restoreFocus = true } = {}) {
    if (!dialog) return;
    dialog.classList.add('hidden');
    dialog.setAttribute('hidden', '');
    if (active?.dialog !== dialog) return;
    const previous = active;
    active = null;
    doc.removeEventListener('keydown', onKeydown, true);
    doc.removeEventListener('focusin', onFocusIn, true);
    for (const { element, inert } of background) {
      if (inert === null) element.removeAttribute('inert');
      else element.setAttribute('inert', inert);
    }
    background = [];
    if (bodyOverflow) doc.body.style.setProperty('overflow', bodyOverflow, bodyOverflowPriority);
    else doc.body.style.removeProperty('overflow');
    if (previous.tabindex === null) dialog.removeAttribute('tabindex');
    else dialog.setAttribute('tabindex', previous.tabindex);
    if (!restoreFocus) return;
    if (isAvailable(previous.opener)) {
      previous.opener?.focus({ preventScroll: true });
      return;
    }
    // Creating a room can hide/remove the opener. Announce the newly visible
    // screen instead of sending focus to a control in the previous screen.
    const heading = /** @type {HTMLElement[]} */ ([
      ...doc.querySelectorAll('main h1, main h2, main h3'),
    ]).find(isAvailable);
    const home = doc.getElementById('btn-open-home');
    const fallback = heading || (isAvailable(home) ? home : null);
    if (!fallback) return;
    const tabindex = fallback.getAttribute('tabindex');
    if (tabindex === null) {
      fallback.tabIndex = -1;
      fallback.addEventListener('blur', () => fallback.removeAttribute('tabindex'), { once: true });
    }
    fallback.focus({ preventScroll: true });
  }

  return { show, close };
}
