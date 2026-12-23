// FREQ service worker: makes the installed app open offline for local mixing.
// It caches the app shell and static build assets. It never caches API calls,
// live streams or range requests: those always go straight to the network.
const CACHE = 'freq-shell-v1';

const APP_SHELL = [
  './',
  './manifest.webmanifest',
  './icons/icon-32.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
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

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(
        APP_SHELL.map((path) =>
          cache.add(new Request(shellUrl(path), { cache: 'reload' })).catch(() => undefined),
        ),
      ),
    ),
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

  // Pages: network first so updates land, cached shell when offline (e.g. /desk).
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE);
          return (
            (await cache.match(request)) ||
            (await cache.match(shellUrl('./'))) ||
            new Response('<h1>FREQ is offline</h1>', { status: 503, headers: { 'Content-Type': 'text/html' } })
          );
        }),
    );
    return;
  }

  // Static build assets: cache first, then network and store.
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request);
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
