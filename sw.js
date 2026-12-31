const CACHE_NAME = 'explore2d-v7';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './main.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './src/core/prng.js',
  './src/core/constants.js',
  './src/core/recipes.js',
  './src/core/worldGen.js',
  './src/core/dungeonSolver.js',
  './src/core/dungeonGen.js',
  './src/core/overworldSim.js',
  './src/core/dungeonSim.js',
  './src/core/digDungeon.js',
  './src/core/driftDungeon.js',
  './src/core/gameState.js',
  './src/render/particles.js',
  './src/render/overworldRenderer.js',
  './src/render/dungeonRenderer.js',
  './src/render/digRenderer.js',
  './src/render/driftRenderer.js',
  './src/render/minimapRenderer.js',
  './src/input/inputManager.js',
  './src/audio/sfx.js'
];

function toScopeUrl(relPath) {
  return new URL(relPath, self.registration.scope).href;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS.map(toScopeUrl)))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Network-first with cache fallback so updates arrive promptly while working offline
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(req);
        if (cached) return cached;
        if (req.mode === 'navigate') {
          return (await caches.match(toScopeUrl('./index.html'))) || (await caches.match(toScopeUrl('./')));
        }
        return new Response('Offline', { status: 503, statusText: 'Offline' });
      })
  );
});
