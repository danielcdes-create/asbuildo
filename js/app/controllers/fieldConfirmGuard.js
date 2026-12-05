// @ts-check
/**
 * Ignore the second click of a double-click (detail > 1) and any confirm
 * that lands before the next step is on screen and a short human-scale
 * lock has elapsed (Enter+touch, mobile double-tap).
 *
 * The human lock starts when the next step is shown (`notifyStepShown`),
 * not when confirm begins. A slow save/render (c8, cold disk) must not
 * eat the 300 ms window or Playwright/mobile will confirm the next wall.
 *
 * The button stays disabled for the whole lock so Playwright's click()
 * waits instead of confirming the already-filled next wall.
 */
export const FIELD_CONFIRM_BUSY_MS = 300;

/**
 * @typedef {{ disabled: boolean, setAttribute?: Function, removeAttribute?: Function }} GuardedButton
 */

/**
 * @param {{
 *   getButton?: () => GuardedButton | null,
 *   getButtons?: () => Array<GuardedButton | null>,
 *   busyMs?: number,
 *   now?: () => number,
 * }} [options]
 */
export function createFieldConfirmGuard(options = {}) {
  const getButton = options.getButton;
  const getButtons = options.getButtons;
  const busyMs =
    typeof options.busyMs === 'number' && Number.isFinite(options.busyMs) && options.busyMs >= 0
      ? options.busyMs
      : FIELD_CONFIRM_BUSY_MS;
  let busyUntil = 0;
  let stepShown = true;
  let timer = 0;

  function now() {
    return typeof options.now === 'function' ? options.now() : Date.now();
  }

  function buttons() {
    /** @type {GuardedButton[]} */
    const out = [];
    if (typeof getButton === 'function') {
      const b = getButton();
      if (b) out.push(b);
    }
    if (typeof getButtons === 'function') {
      for (const b of getButtons() || []) {
        if (b && !out.includes(b)) out.push(b);
      }
    }
    return out;
  }

  function isBusy() {
    if (!stepShown) return true;
    return now() < busyUntil;
  }

  function syncButton() {
    const locked = isBusy();
    for (const btn of buttons()) {
      btn.disabled = locked;
      if (locked) btn.setAttribute?.('aria-busy', 'true');
      else btn.removeAttribute?.('aria-busy');
    }
  }

  function armTimer() {
    if (timer) {
      clearTimeout(timer);
      timer = 0;
    }
    const wait = busyUntil - now();
    if (wait <= 0) {
      syncButton();
      return;
    }
    timer = setTimeout(() => {
      timer = 0;
      syncButton();
    }, wait);
  }

  return {
    isBusy,
    shouldIgnoreClick(event) {
      if (event && typeof event.detail === 'number' && event.detail > 1) return true;
      return isBusy();
    },
    markAdvanced() {
      busyUntil = now() + busyMs;
      stepShown = false;
      syncButton();
      armTimer();
    },
    notifyStepShown() {
      stepShown = true;
      busyUntil = now() + busyMs;
      syncButton();
      armTimer();
    },
    clear() {
      if (timer) {
        clearTimeout(timer);
        timer = 0;
      }
      busyUntil = 0;
      stepShown = true;
      syncButton();
    },
  };
}
