// FREQ service worker: updates immediately and never caches audio streams.
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// A no-op fetch listener makes the site installable. It does not call
// respondWith, so the browser handles every request (including live audio)
// directly from the network.
self.addEventListener('fetch', () => {});
