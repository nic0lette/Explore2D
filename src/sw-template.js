const DEFAULT_SW_VERSION = __SW_VERSION__;
const SW_VERSION = new URL(self.location.href).searchParams.get('v') || DEFAULT_SW_VERSION;
const CACHE_PREFIX = 'explore2d-';
const CACHE_NAME = `${CACHE_PREFIX}${SW_VERSION}`;

const PRECACHE_ASSETS = __PRECACHE_ASSETS__;

function toScopeUrl(relPath) {
  return new URL(relPath, self.registration.scope).href;
}

function isImmutableAsset(url) {
  const assetsBase = toScopeUrl('./assets/');
  return url.href.startsWith(assetsBase);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        cache.addAll(PRECACHE_ASSETS.map((p) => new Request(toScopeUrl(p), { cache: 'reload' })))
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

async function matchScoped(req) {
  const cache = await caches.open(CACHE_NAME);
  return cache.match(req);
}

async function fallbackResponse(req) {
  const cached = await matchScoped(req);
  if (cached) return cached;
  if (req.mode === 'navigate') {
    const cache = await caches.open(CACHE_NAME);
    const indexHit = (await cache.match(toScopeUrl('./index.html'))) || (await cache.match(toScopeUrl('./')));
    if (indexHit) return indexHit;
  }
  return new Response('Offline', { status: 503, statusText: 'Offline' });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;

  if (isImmutableAsset(url)) {
    // Cache-first for Vite content-hashed immutable assets
    event.respondWith(
      (async () => {
        const cached = await matchScoped(req);
        if (cached) return cached;
        try {
          const res = await fetch(req);
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches
              .open(CACHE_NAME)
              .then((cache) => cache.put(req, copy))
              .catch(() => {});
          }
          return res;
        } catch {
          return fallbackResponse(req);
        }
      })()
    );
    return;
  }

  // Network-first with scoped cache fallback (including HTTP 5xx outages)
  event.respondWith(
    (async () => {
      try {
        const res = await fetch(req);
        if (res && res.status >= 500) {
          return fallbackResponse(req);
        }
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(req, copy))
            .catch(() => {});
        }
        return res;
      } catch {
        return fallbackResponse(req);
      }
    })()
  );
});
