const SHARED_PDF_CACHE = 'second-quest-shared-pdf-v1';
const SHARED_PDF_KEY = './__pending-shared-pdf__';

export interface IncomingSharedPdf {
  name: string;
  buffer: ArrayBuffer;
}

/**
 * Checks if the Service Worker intercepted a 1-tap Android Share Target PDF
 * (e.g., shared from Samsung Notes) and consumes it once from Cache Storage.
 */
export async function consumePendingSharedPdf(): Promise<IncomingSharedPdf | null> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return null;
  }

  try {
    const cache = await caches.open(SHARED_PDF_CACHE);
    const keyUrl = new URL(SHARED_PDF_KEY, window.location.href).href;
    const response = (await cache.match(keyUrl)) ?? (await cache.match(SHARED_PDF_KEY));

    if (!response) {
      cleanSharedQueryParam();
      return null;
    }

    const rawName = response.headers.get('X-Shared-Filename');
    const decodedName = rawName ? decodeURIComponent(rawName) : 'Samsung Notes.pdf';
    const name = decodedName.toLowerCase().endsWith('.pdf')
      ? decodedName
      : `${decodedName}.pdf`;
    const buffer = await response.arrayBuffer();

    await cache.delete(keyUrl);
    await cache.delete(SHARED_PDF_KEY);
    cleanSharedQueryParam();

    if (buffer.byteLength === 0) {
      return null;
    }

    return { name, buffer };
  } catch (err) {
    console.warn('Failed to consume shared PDF from Service Worker cache:', err);
    return null;
  }
}

function cleanSharedQueryParam(): void {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('shared-pdf')) {
      url.searchParams.delete('shared-pdf');
      const nextUrl = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState(null, '', nextUrl);
    }
  } catch {
    // Ignore history API restrictions
  }
}

/**
 * Registers the relative Service Worker (`./sw.js`) so Second Quest caches all
 * HTML, JS, CSS, fonts, and PDF.js worker assets for complete offline execution
 * and Android Share Target interception (including on GitHub Pages subfolders).
 */
export function registerOfflineServiceWorker(): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  // In Vite development preview, unregister any old Service Worker and purge stale caches
  // so live code changes are never shadowed by an older Cache-First offline bundle.
  if (import.meta.env.DEV) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    navigator.serviceWorker
      .getRegistrations()
      .then(async (regs) => {
        if (regs.length > 0) {
          await Promise.all(regs.map((r) => r.unregister()));
        }
        if ('caches' in window) {
          const keys = await window.caches.keys();
          await Promise.all(
            keys
              .filter((k) => k.startsWith('second-quest-offline-'))
              .map((k) => window.caches.delete(k))
          );
        }
        if (hadController && regs.length > 0) {
          window.location.reload();
        }
      })
      .catch(() => {});
    return;
  }

  // Production / GitHub Pages / Installed PWA: purge old caches and keep v8 offline SW updated
  if ('caches' in window) {
    window.caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (k) =>
                k.startsWith('second-quest-offline-') && k !== 'second-quest-offline-v8'
            )
            .map((k) => window.caches.delete(k))
        )
      )
      .catch(() => {});
  }

  let hasReloadedForNewSw = false;
  const hadController = Boolean(navigator.serviceWorker.controller);

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || hasReloadedForNewSw) return;
    hasReloadedForNewSw = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { scope: './', updateViaCache: 'none' })
      .then((reg) => {
        reg.update().catch(() => {});
      })
      .catch((err) => {
        console.warn('Service Worker registration skipped:', err);
      });
  });
}
