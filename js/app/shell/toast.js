// @ts-check
/**
 * Toast com "Desfazer" para ações reversíveis (§7.5 da UX spec) — substitui
 * confirm() nativo em ações que não são destrutivo real. Destrutivo real
 * (excluir ambiente, limpar todos os dados) continua com confirmação forte,
 * fora daqui.
 */

/**
 * @param {(id: string) => HTMLElement|null} $
 * @returns {{ showUndoToast: (opts: { message: string, onUndo: () => void, timeoutMs?: number }) => void, clear: () => void }}
 */
export function createToastHost($) {
  /** @type {ReturnType<typeof setTimeout>|null} */
  let hideTimer = null;
  let toastGeneration = 0;

  function clear() {
    toastGeneration += 1;
    if (hideTimer) {
      clearTimeout(hideTimer);
      hideTimer = null;
    }
    const host = $('toast-host');
    if (host) {
      host.innerHTML = '';
      host.classList.add('hidden');
    }
  }

  /**
   * @param {{ message: string, onUndo: () => void, timeoutMs?: number }} opts
   */
  function showUndoToast(opts) {
    const host = $('toast-host');
    if (!host) {
      // Sem host no DOM (ex.: teste unitário sem index.html real) — a ação
      // já foi aplicada pelo chamador; só não há UI de desfazer.
      return;
    }
    const timeoutMs = opts.timeoutMs ?? 6000;
    toastGeneration += 1;
    const myGen = toastGeneration;
    if (hideTimer) clearTimeout(hideTimer);
    host.innerHTML = '';
    const toast = document.createElement('div');
    toast.className = 'app-toast';
    toast.setAttribute('role', 'status');
    const msg = document.createElement('span');
    msg.className = 'app-toast-msg';
    msg.textContent = opts.message;
    const undoBtn = document.createElement('button');
    undoBtn.type = 'button';
    undoBtn.className = 'app-toast-undo';
    undoBtn.textContent =
      typeof document !== 'undefined' && document.documentElement?.lang === 'en-US'
        ? 'Undo'
        : 'Desfazer';
    undoBtn.addEventListener('click', () => {
      if (toastGeneration !== myGen) return;
      clear();
      opts.onUndo();
    });
    toast.appendChild(msg);
    toast.appendChild(undoBtn);
    host.innerHTML = '';
    host.appendChild(toast);
    host.classList.remove('hidden');
    hideTimer = setTimeout(() => {
      if (toastGeneration === myGen) {
        clear();
      }
    }, timeoutMs);
    /** @type {any} */ (hideTimer)?.unref?.();
  }

  return { showUndoToast, clear };
}
