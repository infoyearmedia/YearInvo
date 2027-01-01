/* YearInvo service worker.
 * Caches ONLY same-origin static assets (app shell, JS/CSS/images/fonts).
 * API / auth / database traffic is never cached: cross-origin requests
 * (Supabase etc.) and /api/ paths always go straight to the network.
 * Navigations are network-first so users can never get trapped on a
 * stale version; the cached shell is only an offline fallback.
 */
const CACHE_VERSION = 'yearinvo-v29';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-512.png',
  '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(STATIC_CACHE);
      // Precache the app shell PLUS every built JS/CSS chunk (incl.
      // lazy views never opened yet) from the build manifest, so a
      // full offline reload can open any screen. Individual adds:
      // one missing file must not fail the whole precache.
      let urls = [...PRECACHE_URLS];
      try {
        const res = await fetch('/precache-manifest.json', { cache: 'no-store' });
        if (res.ok) {
          const manifest = await res.json();
          const files = Array.isArray(manifest.files) ? manifest.files : [];
          urls = [...new Set([...urls, ...files.map((f) => '/' + f)])];
        }
      } catch (e) {
        /* shell-only precache still beats none */
      }
      await Promise.allSettled(urls.map((u) => cache.add(u)));
      await self.skipWaiting();
    })().catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => {
        // Keep the previous build's cache too (Boss crash 2026-12-31):
        // a tab still running the old build lazy-loads its hashed
        // chunks from cache; deleting them on activate made those
        // imports 404 and crash the open tab. Keep current + newest
        // older yearinvo cache, delete only anything older.
        const versionOf = (key) => {
          const m = /^yearinvo-v(\d+)-static$/.exec(key);
          return m ? Number(m[1]) : -1;
        };
        const keep = new Set(
          keys
            .filter((key) => versionOf(key) >= 0)
            .sort((a, b) => versionOf(b) - versionOf(a))
            .slice(0, 2)
        );
        keep.add(STATIC_CACHE);
        return Promise.all(
          keys.filter((key) => !keep.has(key)).map((key) => caches.delete(key))
        );
      })
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Google Fonts: cache-first so Bangla/English fonts render
  // offline exactly as online. (Only these two font hosts.)
  if (
    url.origin === 'https://fonts.googleapis.com' ||
    url.origin === 'https://fonts.gstatic.com'
  ) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            const copy = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
            return response;
          })
      )
    );
    return;
  }

  // Never touch other cross-origin traffic (Supabase API/auth etc.)
  // or same-origin API paths.
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  // Page navigations: network-first, cached shell only as offline fallback.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(STATIC_CACHE).then((cache) => cache.put('/index.html', copy));
          return response;
        })
        .catch(async () =>
          (await caches.match('/index.html')) || (await caches.match('/'))
        )
    );
    return;
  }

  // Static assets: stale-while-revalidate.
  const isStaticAsset =
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/images/') ||
    url.pathname.startsWith('/fonts/') ||
    /\.(?:js|css|png|jpg|jpeg|svg|webp|ico|woff2?|ttf)$/.test(url.pathname);

  if (isStaticAsset) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const network = fetch(request)
          .then((response) => {
            if (response && response.status === 200) {
              const copy = response.clone();
              caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => cached);
        return cached || network;
      })
    );
  }
  // Everything else: default network handling, no caching.
});

// Allow the page to activate a waiting worker immediately on update.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

// Tapping a device notification opens/focuses YearInvo.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ('focus' in client) return client.focus();
      }
      return clients.openWindow('/');
    })
  );
});
