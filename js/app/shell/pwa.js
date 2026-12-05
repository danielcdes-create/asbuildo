// @ts-check
function isTauriNativeRuntime() {
  return Boolean(
    typeof window !== 'undefined' &&
    /** @type {any} */ (window).__TAURI__ &&
    typeof (/** @type {any} */ (window).__TAURI__.core?.invoke) === 'function'
  );
}

/**
 * Registo PWA / service worker.
 */

/**
 * @param {(id: string) => HTMLElement|null} $
 * @param {{ requestTopBanner?: (id: string) => void }} [banners] Coordenador
 *   de banners de topo (1 visível por vez); sem ele, mostra direto (fallback
 *   para testes que instanciam o shell isolado).
 * @param {{ beforeUpdate?: () => boolean | Promise<boolean>, onDeferred?: () => void, pendingMessage?: () => string }} [options]
 */
export function createPwaShell($, banners, options = {}) {
  /** @type {ServiceWorkerRegistration|null} */
  let pendingPwaRegistration = null;
  let pwaReloadRequested = false;
  let preparingUpdate = false;
  let registered = false;
  /** @type {{requestId: string, worker: ServiceWorker|null, ready: boolean, release: () => void, timeout: ReturnType<typeof setTimeout>|null}|null} */
  let readinessLease = null;

  function releaseReadiness() {
    const lease = readinessLease;
    readinessLease = null;
    pwaReloadRequested = false;
    if (!lease) return;
    if (lease.timeout !== null) clearTimeout(lease.timeout);
    lease.release();
  }

  function reloadPreparedPage() {
    const lease = readinessLease;
    if (
      !pwaReloadRequested ||
      !lease?.ready ||
      (lease.worker && navigator.serviceWorker.controller !== lease.worker)
    )
      return;
    pwaReloadRequested = false;
    if (lease.timeout !== null) clearTimeout(lease.timeout);
    lease.timeout = setTimeout(() => {
      if (readinessLease === lease) releaseReadiness();
    }, 5000);
    // Keep the interaction lease through navigation, including offline reload.
    location.reload();
  }

  function freezeInteractions() {
    const previousFocus = document.activeElement;
    const children = new Map();
    const notice = document.createElement('div');
    notice.dataset.pwaUpdateLease = 'true';
    notice.setAttribute('popover', 'manual');
    notice.setAttribute('role', 'status');
    notice.setAttribute('aria-live', 'polite');
    notice.setAttribute('aria-atomic', 'true');
    notice.tabIndex = -1;
    notice.textContent = options.pendingMessage?.() || 'Preparing update…';
    notice.style.cssText =
      'position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;border:0;' +
      'z-index:2147483647;display:grid;place-items:center;padding:24px;' +
      'background:rgba(15,23,42,.96);color:#fff;text-align:center;font:600 18px/1.5 system-ui;';
    const freezeChild = (child) => {
      if (!(child instanceof HTMLElement) || child === notice || children.has(child)) return;
      children.set(child, child.inert);
      child.inert = true;
    };
    Array.from(document.body.children).forEach(freezeChild);
    document.body.appendChild(notice);
    try {
      /** @type {any} */ (notice).showPopover?.();
    } catch {
      /* fallback z-index for browsers/JSDOM without Popover API */
    }
    notice.focus({ preventScroll: true });
    const observer = new window.MutationObserver(() =>
      Array.from(document.body.children).forEach(freezeChild)
    );
    observer.observe(document.body, { childList: true });
    const events = [
      'pointerdown',
      'mousedown',
      'click',
      'dblclick',
      'keydown',
      'beforeinput',
      'input',
      'change',
      'submit',
      'dragstart',
      'drop',
      'paste',
      'cut',
    ];
    const block = (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    for (const type of events) window.addEventListener(type, block, true);
    return () => {
      observer.disconnect();
      for (const type of events) window.removeEventListener(type, block, true);
      for (const [child, wasInert] of children) child.inert = wasInert;
      notice.remove();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected)
        previousFocus.focus({ preventScroll: true });
    };
  }

  function showPwaUpdate(registration) {
    if (!registration?.waiting || !navigator.serviceWorker.controller) return;
    pendingPwaRegistration = registration;
    if (banners?.requestTopBanner) banners.requestTopBanner('pwa-update-banner');
    else $('pwa-update-banner')?.classList.remove('hidden');
  }

  async function registerPwa() {
    if (registered || isTauriNativeRuntime()) return;
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    registered = true;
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
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          registration.update().catch(() => {});
        }
      });
      $('pwa-update-apply')?.addEventListener('click', async () => {
        if (preparingUpdate) return;
        const waiting = pendingPwaRegistration?.waiting;
        if (!waiting) return;
        preparingUpdate = true;
        try {
          const banner = $('pwa-update-banner');
          if (banner) delete banner.dataset.updateDeferred;
          if (options.beforeUpdate && !(await options.beforeUpdate())) {
            options.onDeferred?.();
            return;
          }
          if (pendingPwaRegistration?.waiting !== waiting) return;
          waiting.postMessage({ type: 'REQUEST_UPDATE' });
        } catch {
          // A draft that failed to persist must remain in the current page.
          pwaReloadRequested = false;
        } finally {
          preparingUpdate = false;
        }
      });
      navigator.serviceWorker.addEventListener('message', async (event) => {
        if (event.data?.type === 'PREPARE_UPDATE') {
          const requestId = event.data.requestId;
          if (typeof requestId !== 'string' || !requestId) return;
          const replyTarget = /** @type {ServiceWorker|null} */ (
            event.source ||
              pendingPwaRegistration?.waiting ||
              pendingPwaRegistration?.active ||
              navigator.serviceWorker.controller
          );
          if (readinessLease) {
            if (readinessLease.requestId === requestId && readinessLease.ready)
              replyTarget?.postMessage({ type: 'UPDATE_READY', requestId, ready: true });
            else if (readinessLease.requestId !== requestId)
              replyTarget?.postMessage({ type: 'UPDATE_READY', requestId, ready: false });
            return;
          }
          let ready = false;
          /** @type {{requestId: string, worker: ServiceWorker|null, ready: boolean, release: () => void, timeout: ReturnType<typeof setTimeout>|null}|null} */
          let lease = null;
          try {
            lease = {
              requestId,
              worker: /** @type {ServiceWorker|null} */ (event.source),
              ready: false,
              release: freezeInteractions(),
              timeout: null,
            };
            readinessLease = lease;
            // The worker's protocol deadline is 10 s. A missing terminal message
            // must also release this page; an expired lease cannot authorize reload.
            lease.timeout = setTimeout(() => {
              if (readinessLease !== lease) return;
              replyTarget?.postMessage({ type: 'UPDATE_READY', requestId, ready: false });
              releaseReadiness();
              options.onDeferred?.();
            }, 15000);
            ready = options.beforeUpdate ? Boolean(await options.beforeUpdate()) : true;
          } catch {
            /* A failed draft remains on its original page. */
          }
          if (readinessLease !== lease) ready = false;
          else if (ready && lease) lease.ready = true;
          else releaseReadiness();
          replyTarget?.postMessage({
            type: 'UPDATE_READY',
            requestId,
            ready,
          });
        } else if (event.data?.type === 'RELOAD_AFTER_UPDATE') {
          if (!readinessLease?.ready || readinessLease.requestId !== event.data.requestId) return;
          pwaReloadRequested = true;
          // Activation and its approval are delivered by separate event queues.
          // Either order is valid; reload only when both belong to this lease.
          reloadPreparedPage();
        } else if (event.data?.type === 'UPDATE_DEFERRED') {
          if (readinessLease && readinessLease.requestId !== event.data.requestId) return;
          releaseReadiness();
          const banner = $('pwa-update-banner');
          if (banner) banner.dataset.updateDeferred = 'true';
          options.onDeferred?.();
        }
      });
      navigator.serviceWorker.addEventListener('controllerchange', reloadPreparedPage);
      window.addEventListener('pagehide', releaseReadiness);
    } catch {
      /* SW opcional */
    }
  }

  return { registerPwa };
}
