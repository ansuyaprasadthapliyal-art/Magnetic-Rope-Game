const CACHE_VERSION = 'mrg-pwa-v7';
const MAX_RUNTIME_ENTRIES = 80;
const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/logo.png',
  '/loader-logo.jpg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key)));
      await self.clients.claim();
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clients) {
        client.postMessage({ type: 'MRG_NEW_VERSION' });
      }
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

// Large media (rank badges ~25 MB, rank videos ~22 MB, hero loops) is left to
// the HTTP cache: copying it into the SW cache would grow without bound.
function shouldRuntimeCache(url) {
  if (url.pathname.startsWith('/assets/ranks/')) return false;
  return !/\.(mp4|webm|mov|m4v)$/i.test(url.pathname);
}

async function trimRuntimeCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_RUNTIME_ENTRIES) return;
  await Promise.all(
    keys.slice(0, keys.length - MAX_RUNTIME_ENTRIES).map((key) => cache.delete(key))
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never intercept cross-origin requests (Google OAuth, Google Fonts, etc.) or live API/WebSocket routes
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/v1/') ||
    url.pathname === '/ws' ||
    url.pathname === '/health'
  ) {
    return;
  }

  // Network-first for HTML navigations so online users get fresh builds while offline Pass & Play works 100%
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  // Cache-first for immutable hashed Vite /assets/* bundles and static icons/images
  if (!shouldRuntimeCache(url)) return;
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then(async (cache) => {
            await cache.put(request, copy);
            await trimRuntimeCache(cache);
          });
        }
        return response;
      });
    })
  );
});
