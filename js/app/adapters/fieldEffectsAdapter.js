// @ts-check
/**
 * Adaptador de efeitos de hardware e DOM para preferências de campo (ADR 0001):
 * - Tema visual no `document` (`<html>`, `<body>`, `<meta name="theme-color">`, `matchMedia`)
 * - Screen Wake Lock API / bridge nativa Android (`__ASBUILDO_ANDROID__.setKeepScreenOn`)
 * - Beep sintético de confirmação via WebAudio (`AudioContext`)
 */

import { configureFieldEffectsAdapter } from '../../domain/fieldPrefs.js';

/**
 * Cria o adaptador concreto acoplado ao ambiente de navegador/WebView atual.
 */
export function createBrowserFieldEffectsAdapter() {
  /** @type {any} */
  let wakeLockSentinel = null;
  /** @type {any} */
  let sharedAudioCtx = null;

  return {
    systemPrefersDark() {
      try {
        return Boolean(
          typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-color-scheme: dark)').matches
        );
      } catch {
        return true;
      }
    },

    isLightThemeActive() {
      if (typeof document === 'undefined') return false;
      return Boolean(
        document.body?.classList.contains('sun-mode') ||
        document.documentElement?.classList.contains('sun-mode') ||
        document.documentElement?.dataset?.theme === 'light'
      );
    },

    /** @param {{ effectiveTheme: 'light'|'dark', themeMode: string, sunMode: boolean, metaThemeColor: string }} resolved */
    applyResolvedThemeToDom(resolved) {
      if (typeof document === 'undefined') return;
      const root = document.documentElement;
      if (root) {
        root.dataset.theme = resolved.effectiveTheme;
        root.dataset.themeMode = resolved.themeMode;
        root.classList.toggle('sun-mode', resolved.sunMode);
      }
      if (document.body) {
        document.body.classList.toggle('sun-mode', resolved.sunMode);
      }
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) {
        meta.setAttribute('content', resolved.metaThemeColor);
      }
    },

    async requestWakeLock() {
      try {
        if (
          typeof window !== 'undefined' &&
          typeof (/** @type {any} */ (window).__ASBUILDO_ANDROID__?.setKeepScreenOn) === 'function'
        ) {
          /** @type {any} */ (window).__ASBUILDO_ANDROID__.setKeepScreenOn(true);
          return { ok: true, active: true };
        }
        if (typeof navigator === 'undefined' || !navigator.wakeLock?.request) {
          return { ok: false, active: false, error: 'unsupported' };
        }
        if (wakeLockSentinel) return { ok: true, active: true };
        wakeLockSentinel = await navigator.wakeLock.request('screen');
        wakeLockSentinel.addEventListener('release', () => {
          wakeLockSentinel = null;
        });
        return { ok: true, active: true };
      } catch (e) {
        wakeLockSentinel = null;
        return {
          ok: false,
          active: false,
          error: e instanceof Error ? e.message : String(e),
        };
      }
    },

    async releaseWakeLock() {
      try {
        if (
          typeof window !== 'undefined' &&
          typeof (/** @type {any} */ (window).__ASBUILDO_ANDROID__?.setKeepScreenOn) === 'function'
        ) {
          /** @type {any} */ (window).__ASBUILDO_ANDROID__.setKeepScreenOn(false);
        }
        if (wakeLockSentinel) {
          await wakeLockSentinel.release();
          wakeLockSentinel = null;
        }
      } catch {
        wakeLockSentinel = null;
      }
    },

    playConfirmSound() {
      try {
        if (typeof window === 'undefined') return;
        const Ctx =
          /** @type {any} */ (window).AudioContext ||
          /** @type {any} */ (window).webkitAudioContext;
        if (!Ctx) return;
        if (!sharedAudioCtx) sharedAudioCtx = new Ctx();
        const ctx = sharedAudioCtx;
        if (ctx.state === 'suspended') void ctx.resume();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 880;
        const now = ctx.currentTime;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.2, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.13);
      } catch {
        /* best-effort */
      }
    },
  };
}

/**
 * Registra o adaptador de efeitos de navegador na fachada de domínio `fieldPrefs.js`.
 */
export function installBrowserFieldEffectsAdapter() {
  const adapter = createBrowserFieldEffectsAdapter();
  configureFieldEffectsAdapter(adapter);
  return adapter;
}
