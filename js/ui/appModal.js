// @ts-check
/**
 * Componente unificado de diálogo (<dialog class="app-modal">) — substitui
 * window.confirm / window.prompt / window.alert bloqueantes por diálogos
 * acessíveis, estilizados pelos tokens de tema (:root e body.sun-mode) e
 * integrados ao botão Voltar (popstate / Escape).
 */

/** @type {HTMLDialogElement|null} */
let activeModal = null;
/** @type {((reason?: 'popstate'|'cancel') => void)|null} */
let cancelActiveModal = null;

/**
 * Fecha o modal ativo caso exista (usado pelo Hash Router em popstate).
 * @returns {boolean} true se havia um modal aberto que foi fechado.
 */
export function closeActiveAppModal() {
  if (!activeModal || !cancelActiveModal) return false;
  const closeFn = cancelActiveModal;
  cancelActiveModal = null;
  closeFn('popstate');
  return true;
}

/**
 * @returns {boolean}
 */
export function hasActiveAppModal() {
  return Boolean(activeModal && activeModal.open);
}

function canUseDomDialog() {
  return (
    typeof document !== 'undefined' &&
    Boolean(document.body) &&
    typeof HTMLDialogElement !== 'undefined'
  );
}

function currentLocale() {
  if (typeof document === 'undefined') return 'pt-BR';
  const lang = document.documentElement?.lang || 'pt-BR';
  return lang.startsWith('en') ? 'en-US' : 'pt-BR';
}

/**
 * @param {object} opts
 * @param {'confirm'|'prompt'|'alert'} opts.kind
 * @param {string} opts.message
 * @param {string} [opts.title]
 * @param {string} [opts.defaultValue]
 * @param {string} [opts.placeholder]
 * @param {string} [opts.confirmLabel]
 * @param {string} [opts.cancelLabel]
 * @param {boolean} [opts.danger]
 * @param {string} [opts.locale]
 * @returns {Promise<{ confirmed: boolean, value: string }>}
 */
function openAppModal(opts) {
  const loc =
    opts.locale === 'en-US' || (!opts.locale && currentLocale() === 'en-US') ? 'en-US' : 'pt-BR';
  const en = loc === 'en-US';

  if (activeModal && cancelActiveModal) {
    closeActiveAppModal();
  }

  return new Promise((resolve) => {
    const returnFocusEl =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const rawMessage = String(opts.message || '').trim();
    const dialog = document.createElement('dialog');
    dialog.className = 'app-modal';
    dialog.setAttribute('data-modal-kind', opts.kind);
    dialog.setAttribute('data-modal-message', rawMessage);

    const headingId = 'app-modal-title-' + Math.random().toString(36).slice(2, 9);
    const bodyId = 'app-modal-body-' + Math.random().toString(36).slice(2, 9);
    dialog.setAttribute('aria-labelledby', headingId);
    dialog.setAttribute('aria-describedby', bodyId);

    const panel = document.createElement('form');
    panel.method = 'dialog';
    panel.className = 'app-modal-panel';

    const lines = rawMessage.split(/\n\n+/);
    const inferredTitle =
      opts.title ||
      (lines.length > 1 && lines[0].length <= 80
        ? lines[0]
        : opts.kind === 'alert'
          ? en
            ? 'Notice'
            : 'Aviso'
          : opts.kind === 'prompt'
            ? en
              ? 'Enter value'
              : 'Informar valor'
            : en
              ? 'Confirm action'
              : 'Confirmar ação');
    const bodyParagraphs =
      !opts.title && lines.length > 1 && lines[0].length <= 80 ? lines.slice(1) : lines;

    const heading = document.createElement('h3');
    heading.id = headingId;
    heading.className = 'app-modal-title';
    heading.textContent = inferredTitle;
    panel.appendChild(heading);

    const bodyWrap = document.createElement('div');
    bodyWrap.id = bodyId;
    bodyWrap.className = 'app-modal-body';
    for (const para of bodyParagraphs) {
      if (!para.trim()) continue;
      const p = document.createElement('p');
      p.textContent = para.trim();
      bodyWrap.appendChild(p);
    }
    panel.appendChild(bodyWrap);

    /** @type {HTMLInputElement|null} */
    let input = null;
    if (opts.kind === 'prompt') {
      input = document.createElement('input');
      input.type = 'text';
      input.className = 'app-modal-input';
      input.value = opts.defaultValue ?? '';
      if (opts.placeholder) input.placeholder = opts.placeholder;
      input.autocomplete = 'off';
      panel.appendChild(input);
    }

    const actions = document.createElement('div');
    actions.className = 'app-modal-actions';

    /** @type {HTMLButtonElement|null} */
    let cancelBtn = null;
    if (opts.kind !== 'alert') {
      cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'secondary app-modal-cancel';
      cancelBtn.dataset.modalAction = 'cancel';
      cancelBtn.textContent = opts.cancelLabel || (en ? 'Cancel' : 'Cancelar');
      actions.appendChild(cancelBtn);
    }

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'submit';
    confirmBtn.className = (opts.danger ? 'danger ' : '') + 'app-modal-confirm';
    confirmBtn.dataset.modalAction = 'confirm';
    confirmBtn.textContent =
      opts.confirmLabel ||
      (opts.kind === 'alert' ? (en ? 'OK' : 'Entendi') : en ? 'Confirm' : 'Confirmar');
    actions.appendChild(confirmBtn);

    panel.appendChild(actions);
    dialog.appendChild(panel);
    document.body.appendChild(dialog);

    let settled = false;
    const finish = (confirmed) => {
      if (settled) return;
      settled = true;
      activeModal = null;
      cancelActiveModal = null;
      const val = input ? input.value : '';
      try {
        if (dialog.open) dialog.close();
      } catch {
        /* ignore */
      }
      dialog.remove();
      if (returnFocusEl && returnFocusEl.isConnected) {
        try {
          returnFocusEl.focus({ preventScroll: true });
        } catch {
          /* ignore */
        }
      }
      resolve({ confirmed, value: val });
    };

    cancelActiveModal = () => finish(false);
    activeModal = dialog;

    panel.addEventListener('submit', (ev) => {
      ev.preventDefault();
      finish(true);
    });
    cancelBtn?.addEventListener('click', () => finish(false));
    dialog.addEventListener('cancel', (ev) => {
      ev.preventDefault();
      finish(false);
    });
    dialog.addEventListener('click', (ev) => {
      if (ev.target === dialog) finish(false);
    });

    try {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    } catch {
      dialog.setAttribute('open', '');
    }

    if (input) {
      input.focus();
      input.select();
    } else {
      confirmBtn.focus();
    }
  });
}

/**
 * @param {string} message
 * @param {{ title?: string, confirmLabel?: string, cancelLabel?: string, danger?: boolean, locale?: string }} [opts]
 * @returns {Promise<boolean>}
 */
export async function confirmDialog(message, opts = {}) {
  if (!canUseDomDialog()) {
    const fn = globalThis.window?.confirm ?? globalThis.confirm;
    return typeof fn === 'function' ? Boolean(fn(message)) : true;
  }
  const danger =
    opts.danger ??
    /excluir|apagar|substituir|remover|descartar|delete|remove|discard|overwrite/i.test(message);
  const res = await openAppModal({
    kind: 'confirm',
    message,
    title: opts.title,
    confirmLabel: opts.confirmLabel,
    cancelLabel: opts.cancelLabel,
    danger,
    locale: opts.locale,
  });
  return res.confirmed;
}

/**
 * Executa `onResult(confirmed)` de forma síncrona em ambientes de teste sem
 * `<dialog>` real e via `<dialog class="app-modal">` assíncrono no browser.
 * @param {string} message
 * @param {(confirmed: boolean) => void} onResult
 * @param {{ title?: string, confirmLabel?: string, cancelLabel?: string, danger?: boolean, locale?: string }} [opts]
 * @returns {Promise<void>|void}
 */
export function confirmThen(message, onResult, opts = {}) {
  if (!canUseDomDialog()) {
    const fn = globalThis.window?.confirm ?? globalThis.confirm;
    const ok = typeof fn === 'function' ? Boolean(fn(message)) : true;
    onResult(ok);
    return;
  }
  return confirmDialog(message, opts).then((ok) => {
    onResult(ok);
  });
}

/**
 * @param {string} message
 * @param {string} [defaultValue]
 * @param {{ title?: string, placeholder?: string, confirmLabel?: string, cancelLabel?: string, locale?: string }} [opts]
 * @returns {Promise<string|null>}
 */
export async function promptDialog(message, defaultValue = '', opts = {}) {
  if (!canUseDomDialog()) {
    return typeof globalThis.prompt === 'function'
      ? globalThis.prompt(message, defaultValue)
      : defaultValue;
  }
  const res = await openAppModal({
    kind: 'prompt',
    message,
    defaultValue,
    title: opts.title,
    placeholder: opts.placeholder,
    confirmLabel: opts.confirmLabel,
    cancelLabel: opts.cancelLabel,
    locale: opts.locale,
  });
  return res.confirmed ? res.value : null;
}

/**
 * @param {string} message
 * @param {{ title?: string, confirmLabel?: string, locale?: string }} [opts]
 * @returns {Promise<void>}
 */
export async function alertDialog(message, opts = {}) {
  if (!canUseDomDialog()) {
    if (typeof globalThis.alert === 'function') globalThis.alert(message);
    return;
  }
  await openAppModal({
    kind: 'alert',
    message,
    title: opts.title,
    confirmLabel: opts.confirmLabel,
    locale: opts.locale,
  });
}
