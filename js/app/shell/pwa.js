/**
 * Registo PWA / service worker.
 */

/**
 * @param {(id: string) => HTMLElement|null} $
 * @param {{ requestTopBanner?: (id: string) => void }} [banners] — coordenador
 *   de banners de topo (1 visível por vez); sem ele, mostra direto (fallback
 *   para testes que instanciam o shell isolado).
 */
export function createPwaShell($, banners) {
  /** @type {ServiceWorkerRegistration|null} */
  let pendingPwaRegistration = null;
  let pwaReloadRequested = false;

  function showPwaUpdate(registration) {
    if (!registration?.waiting || !navigator.serviceWorker.controller) return;
    pendingPwaRegistration = registration;
    if (banners?.requestTopBanner) banners.requestTopBanner('pwa-update-banner');
    else $('pwa-update-banner')?.classList.remove('hidden');
  }

  async function registerPwa() {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    try {
      const registration = await navigator.serviceWorker.register('./sw.js', {
        updateViaCache: 'none',
      });
      if (registration.waiting) showPwaUpdate(registration);
      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            showPwaUpdate(registration);
          }
        });
      });
      window.addEventListener('online', () => registration.update().catch(() => {}));
      $('pwa-update-apply')?.addEventListener('click', () => {
        const waiting = pendingPwaRegistration?.waiting;
        if (!waiting) return;
        pwaReloadRequested = true;
        waiting.postMessage({ type: 'SKIP_WAITING' });
      });
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!pwaReloadRequested) return;
        pwaReloadRequested = false;
        location.reload();
      });
    } catch {
      /* SW opcional */
    }
  }

  return { registerPwa };
}
