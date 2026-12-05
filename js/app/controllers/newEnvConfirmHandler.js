// @ts-check
import { createFieldConfirmGuard } from './fieldConfirmGuard.js';

/**
 * Confirm of "Novo cômodo": ignore detail>1 and keep the busy window after a
 * successful create so a mobile double-tap cannot mint a second session.
 * Validation/create failure clears the lock so the user can retry immediately.
 *
 * @param {{
 *   getButton?: () => { disabled: boolean, setAttribute?: Function, removeAttribute?: Function } | null,
 *   busyMs?: number,
 *   now?: () => number,
 *   getName?: () => string,
 *   getCreateOpts?: () => object,
 *   create: (name: string, opts: object) => { ok?: boolean, reason?: string, error?: string } | void,
 *   onMissingName?: () => void,
 *   onCreateFailed?: (result: { ok: false, reason?: string, error?: string }) => void,
 *   onSuccess?: (result: object) => void,
 * }} options
 */
export function createNewEnvConfirmHandler(options) {
  const guard = createFieldConfirmGuard({
    getButton: options.getButton,
    busyMs: options.busyMs,
    now: options.now,
  });

  function handleClick(event) {
    if (guard.shouldIgnoreClick(event) || guard.isBusy()) return { ok: false, skipped: true };
    const name =
      typeof options.getName === 'function' ? String(options.getName() || '').trim() : '';
    if (!name) {
      options.onMissingName?.();
      return { ok: false, reason: 'name_required' };
    }
    guard.markAdvanced();
    const created = options.create(name, options.getCreateOpts?.() || {});
    if (created && created.ok === false) {
      guard.clear();
      const failed = { ...created, ok: /** @type {const} */ (false) };
      options.onCreateFailed?.(failed);
      return failed;
    }
    options.onSuccess?.(created || { ok: true });
    // Keep the busyMs window. Do not clear() — that would let a second
    // detail=1 click (mobile double-tap) create another room in the same tick.
    guard.notifyStepShown();
    return created && typeof created === 'object' ? created : { ok: true };
  }

  return { handleClick, guard };
}
