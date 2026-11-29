// NEON XI service worker: makes the site installable as an app (Google Play TWA) and shows a friendly page when
// there is no connection. It deliberately caches almost nothing: every file already carries a ?v= version and the
// game is online-only, so pages and scripts always come from the network (a cached old build would break online
// matches between two phones). Only the offline page and its icon are kept.
const CACHE = 'neonxi-offline-v1';
const OFFLINE = ['./offline.html', './assets/app/icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(OFFLINE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('neonxi-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.mode !== 'navigate') return;   // only page loads; everything else goes straight to the network
  e.respondWith(fetch(req).catch(() => caches.match('./offline.html', { ignoreSearch: true })));
});
