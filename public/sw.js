const CACHE_NAME = 'klm-recipes-shell-v2';

const PRECACHE_URLS = [
  '/',
  '/manifest.webmanifest',
  '/favicon.png',
  '/icons/apple-touch-icon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/recipes/pot-pie.jpg',
  '/recipes/cookies.jpg',
  '/recipes/lemon-pasta.jpg',
  '/recipes/salmon.jpg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never intercept API calls (Passkey auth, sessions, live data handled via IndexedDB)
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) {
    return;
  }

  // Navigation requests: Network-first with offline fallback to cached app shell
  if (request.mode === 'navigate') {
    const isExactRootShell =
      url.origin === self.location.origin && url.pathname === '/' && !url.search;
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && isExactRootShell) {
            const copy = response.clone();
            event.waitUntil(
              caches
                .open(CACHE_NAME)
                .then((cache) => cache.put('/', copy))
                .catch(() => {})
            );
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match('/');
          return cached || new Response('Offline', { status: 503 });
        })
    );
    return;
  }

  // Static Next.js assets, recipe images, icons, and fonts: Stale-While-Revalidate
  const isCacheableAsset =
    (url.origin === self.location.origin &&
      (url.pathname.startsWith('/_next/static/') ||
        url.pathname.startsWith('/recipes/') ||
        url.pathname.startsWith('/icons/') ||
        url.pathname === '/manifest.webmanifest' ||
        url.pathname === '/favicon.png')) ||
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com';

  if (isCacheableAsset) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        const networkFetch = fetch(request)
          .then((response) => {
            if (response.ok || response.type === 'opaque') {
              return cache
                .put(request, response.clone())
                .catch(() => {})
                .then(() => response);
            }
            return response;
          })
          .catch(() => cached || new Response('Offline', { status: 503 }));

        if (cached) {
          event.waitUntil(networkFetch);
          return cached;
        }
        return networkFetch;
      })
    );
  }
});
