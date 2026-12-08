// @ts-check
/**
 * Asbuildo — service worker offline-first, versionado pelo conteúdo da build.
 * Nunca cacheia /api/* (proxy xAI).
 */
/** @type {any} */
const sw = self;
sw.importScripts('./sw-precache.js');

const manifest = sw.__ASBUILDO_PRECACHE;
if (
  !manifest ||
  typeof manifest.version !== 'string' ||
  !Array.isArray(manifest.assets) ||
  !manifest.assets.length
) {
  throw new Error('Manifesto PWA ausente ou inválido.');
}
const CACHE_PREFIX = 'asbuildo-shell-';
const CACHE = `${CACHE_PREFIX}${manifest.version}`;
const PRECACHE = manifest.assets.map((asset) => new URL(asset, sw.registration.scope).href);
const LAZY_ASSETS = Array.isArray(manifest.lazyAssets) ? manifest.lazyAssets : [];
const LAZY_ASSET_BY_HREF = new Map(
  LAZY_ASSETS.map((relAsset) => [new URL(relAsset, sw.registration.scope).href, relAsset])
);
const INDEX_URL = new URL('./index.html', sw.registration.scope).href;
const INSTALL_CONCURRENCY = 16;

async function fetchVerifiedPrecacheAssets() {
  const responses = new Array(PRECACHE.length);
  let cursor = 0;
  async function worker() {
    while (cursor < PRECACHE.length) {
      const index = cursor;
      cursor += 1;
      const url = PRECACHE[index];
      const response = await fetch(new Request(url, { cache: 'reload' }));
      if (!response.ok) throw new Error('Asset PWA indisponível.');
      const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
      const actual = Array.from(new Uint8Array(digest), (value) =>
        value.toString(16).padStart(2, '0')
      ).join('');
      if (actual !== manifest.integrity[manifest.assets[index]]) {
        throw new Error('Asset PWA de outra build.');
      }
      responses[index] = response;
    }
  }
  const poolSize = Math.min(INSTALL_CONCURRENCY, PRECACHE.length);
  await Promise.all(Array.from({ length: poolSize }, () => worker()));
  return responses;
}

sw.addEventListener('install', (/** @type {any} */ event) => {
  // Legacy manifests use addAll's atomic download. Generated manifests also
  // verify every file before committing, rejecting stale or mixed deploys.
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(CACHE);
        if (!manifest.integrity) {
          await cache.addAll(PRECACHE);
          return;
        }
        const responses = await fetchVerifiedPrecacheAssets();
        // None of the network bytes can replace the active build during download.
        await Promise.all(PRECACHE.map((url, index) => cache.put(url, responses[index])));
      } catch (error) {
        await caches.delete(CACHE).catch(() => {});
        throw error;
      }
    })()
  );
});

async function warmVerifiedLazyAssets() {
  if (!LAZY_ASSETS.length || !manifest.lazyIntegrity) return;
  try {
    if (!(await caches.has(CACHE))) return;
    const cache = await caches.open(CACHE);
    for (const relAsset of LAZY_ASSETS) {
      const expected = manifest.lazyIntegrity[relAsset];
      if (!expected) continue;
      const url = new URL(relAsset, sw.registration.scope).href;
      if (await cache.match(url)) continue;
      const response = await fetch(new Request(url, { cache: 'reload' }));
      if (!response.ok) continue;
      const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
      const actual = Array.from(new Uint8Array(digest), (value) =>
        value.toString(16).padStart(2, '0')
      ).join('');
      if (actual === expected) {
        await cache.put(url, response);
      }
    }
  } catch {
    // Best-effort background warm-up; never blocks shell install or activation.
  }
}

async function cacheVerifiedLazyAsset(url, response) {
  try {
    const cache = await caches.open(CACHE);
    await cache.put(url, response);
  } catch {
    // Ignore runtime quota failure after integrity verification succeeded.
  }
}

sw.addEventListener('activate', (/** @type {any} */ event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => sw.clients.claim())
      .then(() => {
        void warmVerifiedLazyAssets();
      })
  );
});

const pendingReadiness = new Map();
/** @type {Promise<boolean> | null} */
let preparingUpdate = null;

async function prepareAllClientsForUpdate() {
  const clients = (
    await sw.clients.matchAll({ type: 'window', includeUncontrolled: true })
  ).filter((client) => client.url.startsWith(sw.registration.scope));
  const requestId = crypto.randomUUID();
  let complete;
  const ready = new Promise((resolve) => {
    complete = resolve;
  });
  const remaining = new Set(clients.map((client) => client.id));
  pendingReadiness.set(requestId, { remaining, complete, clients: new Set(remaining) });
  const timeout = setTimeout(() => complete(false), 10000);
  try {
    for (const client of clients) client.postMessage({ type: 'PREPARE_UPDATE', requestId });
    if (!clients.length) complete(true);
    if (!(await ready)) {
      for (const client of clients) client.postMessage({ type: 'UPDATE_DEFERRED', requestId });
      return false;
    }
    const currentClients = (
      await sw.clients.matchAll({ type: 'window', includeUncontrolled: true })
    ).filter((client) => client.url.startsWith(sw.registration.scope));
    const originalIds = new Set(clients.map((client) => client.id));
    if (
      currentClients.length !== originalIds.size ||
      currentClients.some((client) => !originalIds.has(client.id))
    ) {
      for (const client of clients) client.postMessage({ type: 'UPDATE_DEFERRED', requestId });
      return false;
    }
    for (const client of clients) client.postMessage({ type: 'RELOAD_AFTER_UPDATE', requestId });
    await sw.skipWaiting();
    return true;
  } finally {
    clearTimeout(timeout);
    pendingReadiness.delete(requestId);
  }
}

sw.addEventListener('message', (/** @type {any} */ event) => {
  if (event.data?.type === 'UPDATE_READY') {
    const pending = pendingReadiness.get(event.data.requestId);
    if (!pending || !pending.clients.has(event.source?.id)) return;
    if (event.data.ready !== true) {
      pending.complete(false);
      return;
    }
    pending.remaining.delete(event.source.id);
    if (!pending.remaining.size) pending.complete(true);
    return;
  }
  if (event.data?.type === 'REQUEST_UPDATE') {
    if (!preparingUpdate) {
      preparingUpdate = prepareAllClientsForUpdate().finally(() => {
        preparingUpdate = null;
      });
    }
    event.waitUntil(preparingUpdate);
    return;
  }
  if (event.data?.type === 'SKIP_WAITING') {
    // Compatibility for an explicitly managed caller (including deployment
    // probes). The application itself uses the per-client readiness handshake.
    event.waitUntil(sw.skipWaiting());
  }
});

async function navigationResponse(request) {
  const target = new URL(request.url);
  const scope = new URL(sw.registration.scope);
  if (target.pathname !== scope.pathname && target.pathname !== new URL(INDEX_URL).pathname) {
    return staticResponse(request);
  }
  if (!(await caches.has(CACHE))) return fetch(request);
  const cache = await caches.open(CACHE);
  // HTML and its ESM graph belong to this installed build. A waiting update
  // may only replace them together after its complete precache has installed.
  return (await cache.match(INDEX_URL)) || Response.error();
}

async function staticResponse(request) {
  if (!(await caches.has(CACHE))) return fetch(request);
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;
  // Never repair a missing build asset with bytes from another deploy.
  // Requests outside the immutable build graph stay outside its cache.
  const target = new URL(request.url);
  target.search = '';
  target.hash = '';
  if (PRECACHE.includes(target.href)) return Response.error();
  const lazyRel = LAZY_ASSET_BY_HREF.get(target.href);
  if (lazyRel) {
    const response = await fetch(request);
    if (!response.ok) return response;
    const expected = manifest.lazyIntegrity?.[lazyRel];
    if (expected) {
      const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
      const actual = Array.from(new Uint8Array(digest), (value) =>
        value.toString(16).padStart(2, '0')
      ).join('');
      if (actual !== expected) return Response.error();
    }
    void cacheVerifiedLazyAsset(target.href, response.clone());
    return response;
  }
  return fetch(request);
}

sw.addEventListener('fetch', (/** @type {any} */ event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Nunca interceptar API (proxy IA / status) nem pacotes binários OTA
  const scopePath = new URL(sw.registration.scope).pathname.replace(/\/$/, '');
  if (
    url.pathname === `${scopePath}/api` ||
    url.pathname.startsWith(`${scopePath}/api/`) ||
    url.pathname === '/api' ||
    url.pathname.startsWith('/api/') ||
    url.pathname === '/apk' ||
    url.pathname === '/asbuildo.apk' ||
    url.pathname === '/exe' ||
    url.pathname === '/asbuildo.exe'
  ) {
    return;
  }

  // Same-origin static only
  if (url.origin !== self.location.origin) return;

  event.respondWith(req.mode === 'navigate' ? navigationResponse(req) : staticResponse(req));
});
