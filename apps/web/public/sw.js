importScripts('/sw-shell.js');
const SHELL_CACHE = `mrg-shell-v10-${self.MRG_SHELL.version}`;
const RUNTIME_CACHE = `mrg-runtime-v10-${self.MRG_SHELL.version}`;
const VALID_CACHES = new Set([SHELL_CACHE, RUNTIME_CACHE]);
const MAX_RUNTIME_ENTRIES = 80;
const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  ...self.MRG_SHELL.assets,
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(APP_SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      const previousShell = keys.filter(key => key.startsWith('mrg-shell-') && key !== SHELL_CACHE).at(-1);
      await Promise.all(keys.filter((key) => key.startsWith('mrg-') && !VALID_CACHES.has(key) && key !== previousShell).map((key) => caches.delete(key)));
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

// Critical hashed JS/CSS chunks live in SHELL_CACHE so optional runtime assets can never evict them.
function isCoreShellAsset(url) {
  return url.pathname.startsWith('/assets/') && /\.(js|css)$/i.test(url.pathname);
}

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
      fetch(request).catch(async () => {
        const shell = await caches.open(SHELL_CACHE);
        return shell.match('/index.html');
      })
    );
    return;
  }

  // Cache-first for immutable hashed Vite /assets/* bundles and static icons/images
  if (!shouldRuntimeCache(url)) return;
  event.respondWith(
    (async () => {
      const shell = await caches.open(SHELL_CACHE);
      const runtime = await caches.open(RUNTIME_CACHE);
      // Only hashed chunks may come from the previous shell. Named artwork must use the current build.
      const cached = await shell.match(request) ?? await runtime.match(request) ??
        (isCoreShellAsset(url) ? await caches.match(request) : undefined);
      if (cached) return cached;
      const response = await fetch(request);
      if (response && response.ok && response.type === 'basic') {
        const cache = isCoreShellAsset(url) ? shell : runtime;
        try {
          await cache.put(request, response.clone());
          if (cache === runtime) await trimRuntimeCache(runtime);
        } catch {
          // A full or unavailable cache must not prevent an online response.
        }
      }
      return response;
    })()
  );
});
