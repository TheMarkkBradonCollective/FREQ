// FREQ Studio service worker: opens the Chromebook DJ/host desk offline.
// It caches the app shell, hashed build assets and a friendly offline page.
// API calls, live streams and range requests always go straight to the network.
const CACHE = 'freq-shell-v2';

const APP_SHELL = [
  './',
  './desk',
  './manifest.webmanifest',
  './icons/icon-32.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

function shellUrl(path) {
  return new URL(path, self.registration.scope).href;
}

function isBypassed(url) {
  return (
    url.pathname.includes('/api/') ||
    url.pathname.includes('/live.mp3') ||
    url.pathname.includes('/api/relay/')
  );
}

async function cacheOfflinePage(cache) {
  // Cloudflare serves the clean URL ./offline and redirects ./offline.html.
  // Try both so a direct file host works too, then store one offline fallback key.
  for (const path of ['./offline', './offline.html']) {
    try {
      const response = await fetch(shellUrl(path), { cache: 'reload' });
      if (response && response.ok) {
        await cache.put(shellUrl('./offline'), response.clone());
        return;
      }
    } catch {
      /* try the next path */
    }
  }
}

async function precacheShell(cache) {
  await Promise.all(
    APP_SHELL.map((path) =>
      cache.add(new Request(shellUrl(path), { cache: 'reload' })).catch(() => undefined),
    ),
  );
  await cacheOfflinePage(cache);
  // The hashed Vite bundle names change every release. Read them from the cached
  // shell HTML so an installed app still boots when the network is gone.
  const assets = new Set();
  for (const page of ['./', './desk']) {
    try {
      const response = await cache.match(shellUrl(page));
      if (!response) continue;
      const html = await response.text();
      for (const match of html.matchAll(/(?:src|href)=["']([^"']+)["']/g)) {
        const ref = match[1];
        if (ref.startsWith('/assets/') || ref.startsWith('./assets/') || ref.startsWith('assets/')) {
          assets.add(ref);
        }
      }
    } catch {
      /* keep the shell even if asset discovery fails */
    }
  }
  await Promise.all(
    Array.from(assets).map((ref) =>
      cache.add(new Request(new URL(ref, shellUrl('./')).href, { cache: 'reload' })).catch(() => undefined),
    ),
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => precacheShell(cache)),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE && key.startsWith('freq-shell-')).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  if (request.headers.has('range')) return;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (url.origin !== self.location.origin) return;
  if (isBypassed(url)) return;

  // Pages: network first so updates land, cached desk shell when offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE);
          const isDesk = /\/desk\/?$/.test(url.pathname);
          const cached =
            (await cache.match(request, { ignoreSearch: true })) ||
            (isDesk ? await cache.match(shellUrl('./desk')) : null) ||
            (await cache.match(shellUrl('./')));
          if (cached) return cached;
          const offline =
            (await cache.match(shellUrl('./offline'))) ||
            (await cache.match(shellUrl('./offline.html')));
          if (offline) return offline;
          return new Response('<h1>FREQ Studio is offline</h1>', {
            status: 503,
            headers: { 'Content-Type': 'text/html' },
          });
        }),
    );
    return;
  }

  // Static build assets: cache first, then network and store.
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response && response.ok && response.type === 'basic') {
          cache.put(request, response.clone()).catch(() => undefined);
        }
        return response;
      } catch {
        return new Response('', { status: 504 });
      }
    }),
  );
});
