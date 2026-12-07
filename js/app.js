// @ts-check
import { migrateLegacyMediaStorage } from './app/adapters/legacyMediaAdapter.js';
import {
  bootstrapTauriNativeRuntime,
  isTauriNativeRuntime,
  syncNativeThemePreference,
} from './app/adapters/tauriNativeBridge.js';
import { installBrowserFieldEffectsAdapter } from './app/adapters/fieldEffectsAdapter.js';
import { applyDocumentTheme } from './domain/fieldPrefs.js';
/**
 * Asbuildo — composition root (ARCH-01).
 * Intake → medidas guiadas → revisão / export SI.
 */

import { createAppContext } from './app/createAppContext.js';
import { createDomShell } from './app/shell/domShell.js';
import { markDismissibleNotice, sessionNoticeDismissed } from './ui/sessionNotices.js';

/** Composition root: store + adapters + controllers + DOM shell. */
installBrowserFieldEffectsAdapter();
const ctx = createAppContext();
const ui = createDomShell(ctx);

function showMediaNotice(text, key = 'media-notice') {
  if (sessionNoticeDismissed(key)) return;
  const warning = document.createElement('p');
  warning.className = 'alert warn';
  warning.setAttribute('role', 'status');
  warning.textContent = text;
  markDismissibleNotice(warning, key);
  document.body.prepend(warning);
  document.body.removeAttribute('inert');
}

async function wire() {
  if (isTauriNativeRuntime()) {
    await bootstrapTauriNativeRuntime();
  }
  const initialTheme = applyDocumentTheme();
  syncNativeThemePreference(initialTheme.themeMode, initialTheme.sunMode);
  /** @type {ReturnType<typeof setTimeout> | null} */
  let bootTimer = null;
  try {
    const result = await Promise.race([
      migrateLegacyMediaStorage(),
      new Promise((_, reject) => {
        bootTimer = setTimeout(
          () => reject(new Error('Tempo limite ao verificar mídia local (banco ocupado).')),
          8000
        );
        /** @type {any} */ (bootTimer)?.unref?.();
      }),
    ]);
    if (result?.missing?.length) {
      showMediaNotice(
        'Algumas fotos deste aparelho não puderam ser recarregadas (original ausente no armazenamento local). As medidas foram preservadas; reanexe as fotos se ainda precisar delas.',
        'legacy-media-missing'
      );
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    showMediaNotice(
      'Migração das fotos pendente: ' +
        msg +
        ' Os arquivos anteriores e as medidas foram preservados.',
      'legacy-media-error'
    );
  } finally {
    if (bootTimer !== null) clearTimeout(bootTimer);
  }
  ui.wire();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', wire);
} else {
  wire();
}

/**
 * Fullscreen imersivo (esconde barra de navegação do Android) quando
 * instalado como PWA. A Fullscreen API exige gesto do usuário — pedir já no
 * load é ignorado pelo Chrome — então dispara na primeira interação em vez
 * de tentar automaticamente.
 */
function enableImmersiveFullscreen() {
  if (isTauriNativeRuntime()) return;
  const installed =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: fullscreen)').matches;
  if (!installed || !document.fullscreenEnabled) return;
  const requestOnce = () => {
    document.removeEventListener('pointerdown', requestOnce);
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  };
  document.addEventListener('pointerdown', requestOnce, { once: true });
}

enableImmersiveFullscreen();
