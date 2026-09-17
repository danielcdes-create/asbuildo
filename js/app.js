import { migrateLegacyMediaStorage } from './app/adapters/legacyMediaAdapter.js';
/**
 * Asbuildo — composition root (ARCH-01).
 * Intake → medidas guiadas → revisão / export SI.
 */

import { createAppContext } from './app/createAppContext.js';
import { createDomShell } from './app/shell/domShell.js';

/** Composition root: store + adapters + controllers + DOM shell. */
const ctx = createAppContext();
const ui = createDomShell(ctx);

async function wire() {
  try {
    await migrateLegacyMediaStorage();
  } catch (error) {
    const warning = document.createElement('p');
    warning.className = 'alert';
    warning.setAttribute('role', 'alert');
    warning.textContent =
      'Migração das fotos pendente: ' +
      error.message +
      ' Os arquivos anteriores foram preservados.';
    document.body.prepend(warning);
    if (
      Object.keys(localStorage).some(
        (k) => k.startsWith('asbuildo_') && localStorage.getItem(k)?.includes('asbuildo-media-v1:')
      )
    ) {
      const retry = document.createElement('button');
      retry.textContent = 'Tentar abrir novamente';
      retry.onclick = () => window.location.reload();
      document.body.replaceChildren(warning, retry);
      document.body.removeAttribute('inert');
      return;
    }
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
