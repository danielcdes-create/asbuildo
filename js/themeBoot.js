// @ts-check
/**
 * Bootstrap síncrono de tema em `<head>` (antes da primeira pintura) —
 * evita flash escuro → claro (ou claro → escuro) no Web/PWA, Windows e Android.
 * Arquivo externo para cumprir CSP estrita (`script-src 'self'`).
 */
(function applyEarlyThemeBoot() {
  try {
    const THEME_KEY = 'asbuildo_theme_mode_v1';
    const SUN_KEY = 'asbuildo_sun_mode_v1';
    /** @type {'system'|'light'|'dark'|null} */
    let savedMode = null;
    let sunMode = false;

    let hasExplicitWebStorage = false;
    try {
      const rawMode = window.localStorage?.getItem(THEME_KEY);
      if (rawMode === 'system' || rawMode === 'light' || rawMode === 'dark') {
        savedMode = rawMode;
        hasExplicitWebStorage = true;
      }
      if (window.localStorage?.getItem(SUN_KEY) !== null) {
        hasExplicitWebStorage = true;
      }
      sunMode = window.localStorage?.getItem(SUN_KEY) === '1';
    } catch {
      /* storage indisponível no boot precoce */
    }

    // No APK Android nativo, lê SharedPreferences sincronamente antes mesmo do kv_store assíncrono,
    // sem sobrescrever escolha explícita já presente em localStorage.
    if (!hasExplicitWebStorage) {
      try {
        const android = /** @type {any} */ (window).__ASBUILDO_ANDROID__;
        if (android && typeof android.getSavedThemeJson === 'function') {
          const raw = android.getSavedThemeJson();
          if (raw) {
            const parsed = JSON.parse(raw);
            if (
              parsed.themeMode === 'system' ||
              parsed.themeMode === 'light' ||
              parsed.themeMode === 'dark'
            ) {
              savedMode = parsed.themeMode;
            }
            if (parsed.sunMode === true) {
              sunMode = true;
            }
          }
        }
      } catch {
        /* bridge nativa opcional */
      }
    }

    const themeMode = savedMode || (sunMode ? 'light' : 'dark');
    const prefersDark = Boolean(
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    );
    const effective = sunMode
      ? 'light'
      : themeMode === 'system'
        ? prefersDark
          ? 'dark'
          : 'light'
        : themeMode;

    const root = document.documentElement;
    if (root) {
      root.dataset.theme = effective;
      root.dataset.themeMode = themeMode;
      root.classList.toggle('sun-mode', sunMode);
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute(
        'content',
        sunMode ? '#ffffff' : effective === 'light' ? '#f8fafc' : '#0f1419'
      );
    }
    if (sunMode) {
      const syncBody = () => {
        if (document.body) document.body.classList.add('sun-mode');
      };
      if (document.body) {
        syncBody();
      } else {
        document.addEventListener('DOMContentLoaded', syncBody, { once: true });
      }
    }
  } catch {
    /* jamais bloquear o boot da página */
  }
})();
