/**
 * Asbuildo — service worker offline-first, versionado pelo conteúdo da build.
 * Nunca cacheia /api/* (proxy xAI).
 */
/* eslint-disable no-restricted-globals */
importScripts('./sw-precache.js');

const manifest = self.__ASBUILDO_PRECACHE;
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
const PRECACHE = manifest.assets.map(
  (asset) => new URL(asset, self.registration.scope).href
);
const INDEX_URL = new URL('./index.html', self.registration.scope).href;

self.addEventListener('install', (event) => {
  // Instalação atômica: qualquer asset ausente impede ativar um shell parcial.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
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
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

async function navigationResponse(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response?.ok && response.type === 'basic') {
      let isHtml = false;
      try {
        const u = new URL(request.url);
        const type = response.headers.get('content-type') || '';
        isHtml =
          type.includes('text/html') || u.pathname === '/' || u.pathname.endsWith('/index.html');
      } catch {
        isHtml = false;
      }
      if (isHtml) await cache.put(INDEX_URL, response.clone());
    }
    return response;
  } catch {
    return (
      (await cache.match(request)) ||
      (await cache.match(INDEX_URL)) ||
      Response.error()
    );
  }
}

/**
 * JS/CSS online = network-first (evita HTML novo + ESM velho enquanto o SW
 * espera "Atualizar"). Imagens/SVG continuam cache-first.
 * @param {URL} url
 */
function isNetworkFirstStatic(url) {
  const p = url.pathname;
  return p.includes('/js/') || p.endsWith('.css') || p.endsWith('.mjs');
}

async function staticResponse(request) {
  const cache = await caches.open(CACHE);
  let url;
  try {
    url = new URL(request.url);
  } catch {
    url = null;
  }
  if (url && isNetworkFirstStatic(url)) {
    try {
      const response = await fetch(request);
      if (response?.ok && response.type === 'basic') {
        await cache.put(request, response.clone());
      }
      return response;
    } catch {
      return (await cache.match(request)) || Response.error();
    }
  }
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response?.ok && response.type === 'basic') {
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Nunca interceptar API (proxy IA / status)
  if (url.pathname.includes('/api/')) return;

  // Same-origin static only
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    req.mode === 'navigate'
      ? navigationResponse(req)
      : staticResponse(req)
  );
});
