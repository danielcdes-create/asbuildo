// @ts-check
/**
 * Preferências de campo (modo experiente, wake lock, som de confirmação) —
 * localStorage, não sessão.
 */

const EXPERT_MODE_KEY = 'asbuildo_expert_mode_v1';
const RESPONSIBLE_NAME_KEY = 'asbuildo_responsible_name_v1';
const WAKE_LOCK_KEY = 'asbuildo_wake_lock_v1';
const EXPERT_MODE_SUGGESTED_KEY = 'asbuildo_expert_mode_suggested_v1';
const SUN_MODE_KEY = 'asbuildo_sun_mode_v1';
export const THEME_MODE_KEY = 'asbuildo_theme_mode_v1';
const ONBOARDING_DONE_KEY = 'asbuildo_onboarding_done_v1';
export const LAST_BACKUP_AT_KEY = 'asbuildo_last_backup_at_v1';

/** @typedef {'system'|'light'|'dark'} ThemeMode */
/** @type {readonly ThemeMode[]} */
export const THEME_MODES = Object.freeze(['system', 'light', 'dark']);

/**
 * @param {Storage|null|undefined} store
 */
function resolveStore(store) {
  if (store !== undefined) return store;
  return typeof localStorage !== 'undefined' ? localStorage : null;
}

/**
 * @param {Storage|null|undefined} [store]
 * @returns {boolean}
 */
export function isExpertModeEnabled(store) {
  try {
    const s = resolveStore(store);
    return s?.getItem(EXPERT_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * @param {boolean} on
 * @param {Storage|null|undefined} [store]
 */
export function setExpertModeEnabled(on, store) {
  try {
    const s = resolveStore(store);
    if (!s) return false;
    if (on) s.setItem(EXPERT_MODE_KEY, '1');
    else s.removeItem(EXPERT_MODE_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * @param {Storage|null|undefined} [store]
 * @returns {boolean}
 */
export function isWakeLockPreferred(store) {
  try {
    const s = resolveStore(store);
    return s?.getItem(WAKE_LOCK_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * @param {boolean} on
 * @param {Storage|null|undefined} [store]
 */
export function setWakeLockPreferred(on, store) {
  try {
    const s = resolveStore(store);
    if (!s) return false;
    if (on) s.setItem(WAKE_LOCK_KEY, '1');
    else s.removeItem(WAKE_LOCK_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * Sugestão de Modo experiente a partir do 3º ambiente (§6.3 da UX spec) —
 * mostrada no máximo 1× (flag persistida), independente do usuário aceitar
 * ou dispensar.
 * @param {Storage|null|undefined} [store]
 * @returns {boolean}
 */
function hasExpertModeSuggestionShown(store) {
  try {
    const s = resolveStore(store);
    return s?.getItem(EXPERT_MODE_SUGGESTED_KEY) === '1';
  } catch {
    return true;
  }
}

/**
 * @param {Storage|null|undefined} [store]
 */
export function markExpertModeSuggestionShown(store) {
  try {
    const s = resolveStore(store);
    s?.setItem(EXPERT_MODE_SUGGESTED_KEY, '1');
  } catch {
    /* ignore */
  }
}

/**
 * @param {number} environmentCount total de ambientes na biblioteca (após a ação atual)
 * @param {Storage|null|undefined} [store]
 * @returns {boolean}
 */
export function shouldSuggestExpertMode(environmentCount, store) {
  if (isExpertModeEnabled(store)) return false;
  if (hasExpertModeSuggestionShown(store)) return false;
  return environmentCount >= 3;
}

/**
 * Modo sol — alto contraste + fonte maior para leitura em luz direta de
 * obra (§7.6 da UX spec).
 * @param {Storage|null|undefined} [store]
 * @returns {boolean}
 */
export function isSunModeEnabled(store) {
  try {
    const s = resolveStore(store);
    return s?.getItem(SUN_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * @param {boolean} on
 * @param {Storage|null|undefined} [store]
 */
export function setSunModeEnabled(on, store) {
  try {
    const s = resolveStore(store);
    if (!s) return false;
    if (on) s.setItem(SUN_MODE_KEY, '1');
    else s.removeItem(SUN_MODE_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * Normaliza o modo de tema escolhido pelo usuário (`system` | `light` | `dark`).
 * @param {unknown} raw
 * @returns {ThemeMode|null}
 */
export function normalizeThemeMode(raw) {
  return raw === 'system' || raw === 'light' || raw === 'dark' ? raw : null;
}

/**
 * Lê o modo de tema salvo (`system` | `light` | `dark`).
 * Compatibilidade legada: quem já tinha `Modo sol` ativo sem preferência explícita de tema
 * inicia em `'light'`; instalações novas sem preferência mantêm `'dark'` (padrão clássico do app)
 * até o usuário alternar para `'system'` ou `'light'`.
 * @param {Storage|null|undefined} [store]
 * @returns {ThemeMode}
 */
export function getThemeMode(store) {
  try {
    const s = resolveStore(store);
    const saved = normalizeThemeMode(s?.getItem(THEME_MODE_KEY));
    if (saved) return saved;
    if (s?.getItem(SUN_MODE_KEY) === '1') return 'light';
    return 'dark';
  } catch {
    return 'dark';
  }
}

/**
 * Persiste o modo de tema (`system` | `light` | `dark`).
 * Ao escolher explicitamente `dark` ou `system`, desativa `sunMode` para que o
 * modo sol de alto contraste não continue forçando tela branca por cima da escolha.
 * @param {ThemeMode} mode
 * @param {Storage|null|undefined} [store]
 * @returns {boolean}
 */
export function setThemeMode(mode, store) {
  const clean = normalizeThemeMode(mode);
  if (!clean) return false;
  try {
    const s = resolveStore(store);
    if (!s) return false;
    s.setItem(THEME_MODE_KEY, clean);
    if (clean === 'dark' || clean === 'system') {
      s.removeItem(SUN_MODE_KEY);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Próximo modo no botão rápido de alternância do topo (`system` → `light` → `dark` → `system`).
 * @param {ThemeMode} current
 * @returns {ThemeMode}
 */
export function nextThemeMode(current) {
  if (current === 'system') return 'light';
  if (current === 'light') return 'dark';
  return 'system';
}

/**
 * @typedef {{
 *   systemPrefersDark?: () => boolean,
 *   isLightThemeActive?: () => boolean,
 *   applyResolvedThemeToDom?: (resolved: { themeMode: ThemeMode, sunMode: boolean, effectiveTheme: 'light'|'dark', drawingTheme: 'sun'|'dark', metaThemeColor: string }) => void,
 *   requestWakeLock?: () => Promise<{ ok: boolean, active: boolean, error?: string }>,
 *   releaseWakeLock?: () => Promise<void>,
 *   playConfirmSound?: () => void,
 * }} FieldEffectsAdapter
 */

/** @type {FieldEffectsAdapter|null} */
let activeFieldEffectsAdapter = null;

/**
 * Injeta o adaptador de efeitos de plataforma (DOM / WebAudio / WakeLock) a partir de `js/app/adapters/`,
 * mantendo `js/domain/fieldPrefs.js` livre de globais diretos de navegador (ADR 0001).
 * @param {FieldEffectsAdapter|null} adapter
 */
export function configureFieldEffectsAdapter(adapter) {
  activeFieldEffectsAdapter = adapter && typeof adapter === 'object' ? adapter : null;
}

/**
 * Detecta se o sistema operacional / navegador prefere tema escuro.
 * @returns {boolean}
 */
export function systemPrefersDark() {
  if (activeFieldEffectsAdapter?.systemPrefersDark) {
    return activeFieldEffectsAdapter.systemPrefersDark();
  }
  try {
    const win = /** @type {any} */ (globalThis).window;
    return Boolean(
      win &&
      typeof win.matchMedia === 'function' &&
      win.matchMedia('(prefers-color-scheme: dark)').matches
    );
  } catch {
    return true;
  }
}

/**
 * Resolve o tema efetivo aplicado à interface e aos desenhos SVG.
 * @param {{ themeMode?: ThemeMode, sunMode?: boolean, prefersDark?: boolean }} [opts]
 * @returns {{ themeMode: ThemeMode, sunMode: boolean, effectiveTheme: 'light'|'dark', drawingTheme: 'sun'|'dark', metaThemeColor: string }}
 */
export function resolveEffectiveTheme(opts = {}) {
  const sunMode = typeof opts.sunMode === 'boolean' ? opts.sunMode : isSunModeEnabled();
  const themeMode = normalizeThemeMode(opts.themeMode) || getThemeMode();
  const prefersDark =
    typeof opts.prefersDark === 'boolean' ? opts.prefersDark : systemPrefersDark();
  /** @type {'light'|'dark'} */
  let effectiveTheme;
  if (sunMode) effectiveTheme = 'light';
  else if (themeMode === 'light') effectiveTheme = 'light';
  else if (themeMode === 'dark') effectiveTheme = 'dark';
  else effectiveTheme = prefersDark ? 'dark' : 'light';
  const metaThemeColor = sunMode ? '#ffffff' : effectiveTheme === 'light' ? '#f8fafc' : '#0f1419';
  return {
    themeMode,
    sunMode,
    effectiveTheme,
    drawingTheme: effectiveTheme === 'light' ? 'sun' : 'dark',
    metaThemeColor,
  };
}

/**
 * Indica se a superfície ativa no DOM é clara (`Claro`, `Sistema` em modo claro ou `Modo sol`).
 * Usado pelas vistas SVG para escolher a paleta de alto contraste sobre fundo claro (`'sun'`).
 * @returns {boolean}
 */
export function isLightThemeActive() {
  if (activeFieldEffectsAdapter?.isLightThemeActive) {
    return activeFieldEffectsAdapter.isLightThemeActive();
  }
  const doc = /** @type {any} */ (globalThis).document;
  if (!doc) return false;
  return Boolean(
    doc.body?.classList?.contains('sun-mode') ||
    doc.documentElement?.classList?.contains('sun-mode') ||
    doc.documentElement?.dataset?.theme === 'light'
  );
}

/**
 * Aplica os atributos e classes de tema no documento (`<html>`, `<body>` e `<meta name="theme-color">`).
 * @param {{ themeMode?: ThemeMode, sunMode?: boolean, prefersDark?: boolean }} [opts]
 */
export function applyDocumentTheme(opts = {}) {
  const resolved = resolveEffectiveTheme(opts);
  if (activeFieldEffectsAdapter?.applyResolvedThemeToDom) {
    activeFieldEffectsAdapter.applyResolvedThemeToDom(resolved);
    return resolved;
  }
  const doc = /** @type {any} */ (globalThis).document;
  if (doc) {
    const root = doc.documentElement;
    if (root) {
      root.dataset.theme = resolved.effectiveTheme;
      root.dataset.themeMode = resolved.themeMode;
      root.classList.toggle('sun-mode', resolved.sunMode);
    }
    if (doc.body) {
      doc.body.classList.toggle('sun-mode', resolved.sunMode);
    }
    const meta =
      typeof doc.querySelector === 'function'
        ? doc.querySelector('meta[name="theme-color"]')
        : null;
    if (meta) {
      meta.setAttribute('content', resolved.metaThemeColor);
    }
  }
  return resolved;
}

/**
 * Onboarding de 4 perguntas (§12 da UX spec) — mostrado no máximo 1× por
 * navegador; depois disso as mesmas preferências vivem só em Ajustes.
 * @param {Storage|null|undefined} [store]
 * @returns {boolean}
 */
export function hasOnboardingCompleted(store) {
  try {
    const s = resolveStore(store);
    return s?.getItem(ONBOARDING_DONE_KEY) === '1';
  } catch {
    return true;
  }
}

/**
 * @param {Storage|null|undefined} [store]
 */
export function markOnboardingCompleted(store) {
  try {
    const s = resolveStore(store);
    s?.setItem(ONBOARDING_DONE_KEY, '1');
  } catch {
    /* ignore */
  }
}

/**
 * Momento do último backup de biblioteca baixado (ms epoch), ou null.
 * @param {Storage|null|undefined} [store]
 * @returns {number|null}
 */
export function getLastBackupAt(store) {
  try {
    const s = resolveStore(store);
    const v = s?.getItem(LAST_BACKUP_AT_KEY);
    const t = v ? Date.parse(v) : NaN;
    return Number.isFinite(t) ? t : null;
  } catch {
    return null;
  }
}

/**
 * Nome do responsável guardado neste aparelho. Não é conta nem login.
 * @param {Storage|null|undefined} [store]
 * @returns {string}
 */
export function getResponsibleName(store) {
  try {
    const s = resolveStore(store);
    const value = s?.getItem(RESPONSIBLE_NAME_KEY);
    return typeof value === 'string' ? value.trim().slice(0, 80) : '';
  } catch {
    return '';
  }
}

/**
 * @param {unknown} name
 * @param {Storage|null|undefined} [store]
 * @returns {boolean}
 */
export function setResponsibleName(name, store) {
  try {
    const s = resolveStore(store);
    if (!s) return false;
    const trimmed = String(name ?? '')
      .trim()
      .slice(0, 80);
    if (trimmed) s.setItem(RESPONSIBLE_NAME_KEY, trimmed);
    else s.removeItem(RESPONSIBLE_NAME_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * @param {string} isoTimestamp
 * @param {Storage|null|undefined} [store]
 */
export function setLastBackupAt(isoTimestamp, store) {
  try {
    const s = resolveStore(store);
    s?.setItem(LAST_BACKUP_AT_KEY, isoTimestamp);
    return true;
  } catch {
    return false;
  }
}

/**
 * Lembrete de backup (F4.2 PLANO-NOVATOS-ROBUSTEZ-EFETIVIDADE): com ≥2
 * ambientes só neste navegador e nenhum backup (ou backup velho), a revisão
 * mostra um aviso não-bloqueante. `now` é injetado (testável, sem Date.now
 * solto).
 * @param {{ entryCount: number, lastBackupAt: number|null, now: number, maxAgeDays?: number }} p
 * @returns {boolean}
 */
export function shouldRemindBackup({ entryCount, lastBackupAt, now, maxAgeDays = 30 }) {
  if (!Number.isFinite(entryCount) || entryCount < 2) return false;
  if (lastBackupAt == null) return true;
  return now - lastBackupAt > maxAgeDays * 86_400_000;
}

/** @type {any} */
let fallbackWakeLockSentinel = null;

/**
 * Tenta manter a tela acesa (Wake Lock API via adapter injetado). No-op se indisponível.
 * @returns {Promise<{ ok: boolean, active: boolean, error?: string }>}
 */
export async function requestWakeLock() {
  if (activeFieldEffectsAdapter?.requestWakeLock) {
    return activeFieldEffectsAdapter.requestWakeLock();
  }
  try {
    const win = /** @type {any} */ (globalThis).window;
    if (win && typeof win.__ASBUILDO_ANDROID__?.setKeepScreenOn === 'function') {
      win.__ASBUILDO_ANDROID__.setKeepScreenOn(true);
      return { ok: true, active: true };
    }
    const nav = /** @type {any} */ (globalThis).navigator;
    if (!nav?.wakeLock?.request) {
      return { ok: false, active: false, error: 'unsupported' };
    }
    if (fallbackWakeLockSentinel) return { ok: true, active: true };
    fallbackWakeLockSentinel = await nav.wakeLock.request('screen');
    fallbackWakeLockSentinel.addEventListener('release', () => {
      fallbackWakeLockSentinel = null;
    });
    return { ok: true, active: true };
  } catch (e) {
    fallbackWakeLockSentinel = null;
    return {
      ok: false,
      active: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

/**
 * @returns {Promise<void>}
 */
export async function releaseWakeLock() {
  if (activeFieldEffectsAdapter?.releaseWakeLock) {
    return activeFieldEffectsAdapter.releaseWakeLock();
  }
  try {
    const win = /** @type {any} */ (globalThis).window;
    if (win && typeof win.__ASBUILDO_ANDROID__?.setKeepScreenOn === 'function') {
      win.__ASBUILDO_ANDROID__.setKeepScreenOn(false);
    }
    if (fallbackWakeLockSentinel) {
      await fallbackWakeLockSentinel.release();
      fallbackWakeLockSentinel = null;
    }
  } catch {
    fallbackWakeLockSentinel = null;
  }
}

/** @type {any} */
let fallbackAudioCtx = null;

/**
 * Beep curto sintético ao confirmar uma medida. Best-effort: nunca lança.
 * @returns {void}
 */
export function playConfirmSound() {
  if (activeFieldEffectsAdapter?.playConfirmSound) {
    activeFieldEffectsAdapter.playConfirmSound();
    return;
  }
  try {
    const win = /** @type {any} */ (globalThis).window;
    if (!win) return;
    const Ctx = win.AudioContext || win.webkitAudioContext;
    if (!Ctx) return;
    if (!fallbackAudioCtx) fallbackAudioCtx = new Ctx();
    const ctx = fallbackAudioCtx;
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
    /* best-effort — nunca bloqueia a confirmação da medida */
  }
}
