/* Second Quest — Offline-First Service Worker + Android Samsung Notes PDF Share Target + Pile-Up Reminders */
const CACHE_NAME = 'second-quest-offline-v8';
const SHARED_PDF_CACHE = 'second-quest-shared-pdf-v1';
const SHARED_PDF_KEY = './__pending-shared-pdf__';

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './apple-touch-icon.png',
  './pwa-192x192.png',
  './pwa-512x512.png',
  './pwa-maskable-512x512.png',
];

function isCacheableExternalFont(url) {
  return (
    url.origin === 'https://fonts.googleapis.com' ||
    url.origin === 'https://fonts.gstatic.com'
  );
}

function isViteDevPath(pathname) {
  return (
    pathname.startsWith('/@') ||
    pathname.startsWith('/src/') ||
    pathname.startsWith('/node_modules/')
  );
}

function isImmutableHashedAsset(pathname) {
  return pathname.includes('/assets/') && /-[a-zA-Z0-9_-]{6,}\./.test(pathname);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const urlsToCache = new Set(CORE_ASSETS);

      try {
        const manifestRes = await fetch('./precache-manifest.json', { cache: 'no-store' });
        if (manifestRes.ok) {
          const data = await manifestRes.json();
          if (data && Array.isArray(data.assets)) {
            for (const asset of data.assets) {
              if (typeof asset === 'string') {
                urlsToCache.add(asset);
              }
            }
          }
        }
      } catch {
        // Dev mode does not have precache-manifest.json
      }

      await Promise.allSettled(
        Array.from(urlsToCache).map(async (assetUrl) => {
          try {
            const response = await fetch(assetUrl, { cache: 'reload' });
            if (response && (response.ok || response.type === 'opaque')) {
              await cache.put(assetUrl, response);
            }
          } catch {
            // Skip any transient unreachable asset without aborting SW install
          }
        })
      );

      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      const staleKeys = keys.filter(
        (key) => key !== CACHE_NAME && key !== SHARED_PDF_CACHE
      );
      await Promise.all(staleKeys.map((key) => caches.delete(key)));
      await self.clients.claim();

      // Force any open browser tab previously trapped on an older cache-first SW (v1..v5)
      // to reload immediately into the fresh Single-Mask Study Mode bundle.
      if (staleKeys.length > 0) {
        const clients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });
        for (const client of clients) {
          if ('navigate' in client) {
            client.navigate(client.url).catch(() => {});
          }
        }
      }
    })()
  );
});

async function handleShareTargetPost(request) {
  try {
    const formData = await request.formData();
    let pdfFile = formData.get('pdf');

    if (!(pdfFile instanceof File)) {
      for (const value of formData.values()) {
        if (value instanceof File) {
          pdfFile = value;
          break;
        }
      }
    }

    if (pdfFile instanceof File) {
      const rawTitle = formData.get('title');
      const fallbackName =
        typeof rawTitle === 'string' && rawTitle.trim()
          ? `${rawTitle.trim().replace(/\.pdf$/i, '')}.pdf`
          : 'Samsung Notes.pdf';
      const fileName =
        pdfFile.name && pdfFile.name.trim() ? pdfFile.name.trim() : fallbackName;

      const bytes = await pdfFile.arrayBuffer();
      const shareCache = await caches.open(SHARED_PDF_CACHE);
      const storedResponse = new Response(bytes, {
        headers: {
          'Content-Type': 'application/pdf',
          'X-Shared-Filename': encodeURIComponent(fileName),
          'X-Shared-Timestamp': String(Date.now()),
        },
      });
      await shareCache.put(new URL(SHARED_PDF_KEY, self.registration.scope).href, storedResponse);
    }
  } catch {
    // Still redirect cleanly to the app shell even if share payload could not be parsed
  }

  return Response.redirect(new URL('./?shared-pdf=1', self.registration.scope).href, 303);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // 1. Intercept 1-Tap Android Share Target POST (Samsung Notes / device PDF share)
  if (
    request.method === 'POST' &&
    url.origin === self.location.origin &&
    url.pathname.endsWith('/share-target')
  ) {
    event.respondWith(handleShareTargetPost(request));
    return;
  }

  if (request.method !== 'GET') return;

  const isSameOrigin = url.origin === self.location.origin;
  const isFont = isCacheableExternalFont(url);
  if (!isSameOrigin && !isFont) return;

  // 2. Never intercept Vite dev server source/HMR endpoints
  if (isSameOrigin && isViteDevPath(url.pathname)) {
    return;
  }

  // 3. Cache-First ONLY for immutable fingerprinted build assets and Google Fonts
  if (isFont || (isSameOrigin && isImmutableHashedAsset(url.pathname))) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(request);
        if (cached) return cached;

        try {
          const networkResponse = await fetch(request);
          if (
            networkResponse &&
            (networkResponse.status === 200 || networkResponse.type === 'opaque')
          ) {
            cache.put(request, networkResponse.clone()).catch(() => {});
          }
          return networkResponse;
        } catch {
          return new Response('Offline — Asset unavailable in cache', {
            status: 503,
            statusText: 'Service Unavailable',
          });
        }
      })()
    );
    return;
  }

  // 4. Network-First with Offline Cache Fallback for HTML navigation, manifest, and root assets
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cacheMatchOptions =
        request.mode === 'navigate' ? { ignoreSearch: true } : undefined;

      try {
        const networkResponse = await fetch(request);
        if (
          networkResponse &&
          (networkResponse.status === 200 || networkResponse.type === 'opaque')
        ) {
          cache.put(request, networkResponse.clone()).catch(() => {});
        }
        return networkResponse;
      } catch {
        const cached = await cache.match(request, cacheMatchOptions);
        if (cached) return cached;

        if (request.mode === 'navigate') {
          const shell =
            (await cache.match('./index.html')) ||
            (await cache.match('./'));
          if (shell) return shell;
        }
        return new Response('Offline — Asset unavailable in cache', {
          status: 503,
          statusText: 'Service Unavailable',
        });
      }
    })()
  );
});

// 5. Handle Pile-Up Reminder Notifications from App -> Service Worker (Android PWA support)
self.addEventListener('message', (event) => {
  const payload = event.data;
  if (!payload || payload.type !== 'SHOW_PILEUP_NOTIFICATION') return;
  event.waitUntil(
    self.registration
      .showNotification(payload.title || 'Second Quest Reminder', {
        body: payload.options?.body || 'Pending cards are ready for review.',
        icon: payload.options?.icon || './pwa-192x192.png',
        badge: payload.options?.badge || './pwa-192x192.png',
        tag: payload.options?.tag || 'second-quest-pileup',
        renotify: true,
        data: payload.options?.data || { url: './' },
      })
      .catch(() => {})
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = new URL(
    (event.notification.data && event.notification.data.url) || './',
    self.registration.scope
  ).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if (client.url.startsWith(self.registration.scope) && 'focus' in client) {
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
