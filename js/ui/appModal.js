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
      input.setAttribute('aria-labelledby', headingId);
      input.setAttribute('aria-describedby', bodyId);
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

/**
 * @typedef {object} FormDialogField
 * @property {string} name
 * @property {string} label
 * @property {'text'|'select'|'checkbox'} type
 * @property {string|boolean} [value]
 * @property {string} [placeholder]
 * @property {boolean} [required]
 * @property {number} [maxLength]
 * @property {Array<{ value: string, label: string, disabled?: boolean }>} [options]
 * @property {{ field: string, equals: string }} [showWhen]
 */

/**
 * Modal estruturado com campos rotulados (<dialog class="app-modal">).
 * @param {object} opts
 * @param {string} opts.title
 * @param {string} [opts.description]
 * @param {string} [opts.warning]
 * @param {FormDialogField[]} opts.fields
 * @param {(values: Record<string, any>) => string|null} [opts.validate]
 * @param {string} [opts.confirmLabel]
 * @param {string} [opts.cancelLabel]
 * @param {boolean} [opts.danger]
 * @param {string} [opts.locale]
 * @returns {Promise<Record<string, any>|null>}
 */
export function formDialog(opts) {
  if (!canUseDomDialog()) {
    /** @type {Record<string, any>} */
    const defaults = {};
    for (const f of opts.fields || []) {
      defaults[f.name] = f.type === 'checkbox' ? Boolean(f.value) : String(f.value ?? '');
    }
    return Promise.resolve(defaults);
  }
  const loc =
    opts.locale === 'en-US' || (!opts.locale && currentLocale() === 'en-US') ? 'en-US' : 'pt-BR';
  const en = loc === 'en-US';

  if (activeModal && cancelActiveModal) {
    closeActiveAppModal();
  }

  return new Promise((resolve) => {
    const returnFocusEl =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = document.createElement('dialog');
    dialog.className = 'app-modal';
    dialog.setAttribute('data-modal-kind', 'form');

    const headingId = 'app-modal-title-' + Math.random().toString(36).slice(2, 9);
    dialog.setAttribute('aria-labelledby', headingId);

    const panel = document.createElement('form');
    panel.method = 'dialog';
    panel.noValidate = true;
    panel.className = 'app-modal-panel app-modal-form';

    const heading = document.createElement('h3');
    heading.id = headingId;
    heading.className = 'app-modal-title';
    heading.textContent = opts.title;
    panel.appendChild(heading);

    if (opts.description) {
      const desc = document.createElement('p');
      desc.className = 'help-rule';
      desc.textContent = opts.description;
      panel.appendChild(desc);
    }

    if (opts.warning) {
      const warn = document.createElement('p');
      warn.className = 'alert warn';
      warn.textContent = opts.warning;
      panel.appendChild(warn);
    }

    /** @type {Map<string, { wrap: HTMLElement, control: HTMLInputElement|HTMLSelectElement, def: FormDialogField }>} */
    const controls = new Map();

    for (const f of opts.fields || []) {
      const wrap = document.createElement('div');
      wrap.className = 'app-modal-field';
      const fieldId = `app-modal-field-${f.name}-${Math.random().toString(36).slice(2, 7)}`;
      if (f.type === 'checkbox') {
        const lbl = document.createElement('label');
        lbl.className = 'privacy-consent-label';
        lbl.htmlFor = fieldId;
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.id = fieldId;
        chk.name = f.name;
        chk.checked = Boolean(f.value);
        const span = document.createElement('span');
        span.textContent = f.label;
        lbl.appendChild(chk);
        lbl.appendChild(span);
        wrap.appendChild(lbl);
        controls.set(f.name, { wrap, control: chk, def: f });
      } else if (f.type === 'select') {
        const lbl = document.createElement('label');
        lbl.htmlFor = fieldId;
        lbl.textContent = f.label;
        const sel = document.createElement('select');
        sel.id = fieldId;
        sel.name = f.name;
        for (const o of f.options || []) {
          const opt = document.createElement('option');
          opt.value = o.value;
          opt.textContent = o.label;
          if (o.disabled) opt.disabled = true;
          if (String(f.value ?? '') === o.value) opt.selected = true;
          sel.appendChild(opt);
        }
        wrap.appendChild(lbl);
        wrap.appendChild(sel);
        controls.set(f.name, { wrap, control: sel, def: f });
      } else {
        const lbl = document.createElement('label');
        lbl.htmlFor = fieldId;
        lbl.textContent = f.label;
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.id = fieldId;
        inp.name = f.name;
        inp.className = 'app-modal-input';
        inp.value = String(f.value ?? '');
        inp.autocomplete = 'off';
        if (f.placeholder) inp.placeholder = f.placeholder;
        if (f.maxLength) inp.maxLength = f.maxLength;
        wrap.appendChild(lbl);
        wrap.appendChild(inp);
        controls.set(f.name, { wrap, control: inp, def: f });
      }
      panel.appendChild(wrap);
    }

    const errBox = document.createElement('p');
    errBox.className = 'alert error hidden';
    errBox.setAttribute('role', 'alert');
    errBox.hidden = true;
    panel.appendChild(errBox);

    const updateConditionalVisibility = () => {
      for (const { wrap, def } of controls.values()) {
        if (!def.showWhen) continue;
        const dep = controls.get(def.showWhen.field);
        const curVal =
          dep?.def.type === 'checkbox'
            ? String(/** @type {HTMLInputElement} */ (dep.control).checked)
            : String(dep?.control.value ?? '');
        const visible = curVal === def.showWhen.equals;
        wrap.hidden = !visible;
        wrap.classList.toggle('hidden', !visible);
      }
    };
    for (const { control } of controls.values()) {
      control.addEventListener('change', updateConditionalVisibility);
      control.addEventListener('input', () => {
        if (!errBox.hidden) {
          errBox.hidden = true;
          errBox.classList.add('hidden');
        }
      });
    }
    updateConditionalVisibility();

    const readValues = () => {
      /** @type {Record<string, any>} */
      const out = {};
      for (const [name, { wrap, control, def }] of controls.entries()) {
        if (wrap.hidden) {
          out[name] = def.type === 'checkbox' ? false : '';
          continue;
        }
        out[name] =
          def.type === 'checkbox'
            ? /** @type {HTMLInputElement} */ (control).checked
            : control.value;
      }
      return out;
    };

    const actions = document.createElement('div');
    actions.className = 'app-modal-actions';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'secondary app-modal-cancel';
    cancelBtn.dataset.modalAction = 'cancel';
    cancelBtn.textContent = opts.cancelLabel || (en ? 'Cancel' : 'Cancelar');
    actions.appendChild(cancelBtn);

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'submit';
    confirmBtn.className = (opts.danger ? 'danger ' : '') + 'app-modal-confirm';
    confirmBtn.dataset.modalAction = 'confirm';
    confirmBtn.textContent = opts.confirmLabel || (en ? 'Confirm' : 'Confirmar');
    actions.appendChild(confirmBtn);

    panel.appendChild(actions);
    dialog.appendChild(panel);
    document.body.appendChild(dialog);

    let settled = false;
    /** @param {Record<string, any>|null} result */
    const finish = (result) => {
      if (settled) return;
      settled = true;
      activeModal = null;
      cancelActiveModal = null;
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
      resolve(result);
    };

    cancelActiveModal = () => finish(null);
    activeModal = dialog;

    panel.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const vals = readValues();
      for (const [name, { wrap, def }] of controls.entries()) {
        if (wrap.hidden || !def.required) continue;
        const v = vals[name];
        const empty = def.type === 'checkbox' ? v !== true : !String(v || '').trim();
        if (empty) {
          errBox.textContent = en
            ? `Required field: ${def.label}`
            : `Preencha ou confirme: ${def.label}`;
          errBox.hidden = false;
          errBox.classList.remove('hidden');
          controls.get(name)?.control.focus();
          return;
        }
      }
      if (typeof opts.validate === 'function') {
        const msg = opts.validate(vals);
        if (msg) {
          errBox.textContent = msg;
          errBox.hidden = false;
          errBox.classList.remove('hidden');
          return;
        }
      }
      finish(vals);
    });
    cancelBtn.addEventListener('click', () => finish(null));
    dialog.addEventListener('cancel', (ev) => {
      ev.preventDefault();
      finish(null);
    });
    dialog.addEventListener('click', (ev) => {
      if (ev.target === dialog) finish(null);
    });

    try {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    } catch {
      dialog.setAttribute('open', '');
    }

    const firstVisible = [...controls.values()].find((c) => !c.wrap.hidden);
    if (firstVisible) firstVisible.control.focus();
    else confirmBtn.focus();
  });
}
