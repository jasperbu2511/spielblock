// Offline-Cache: alle App-Dateien werden beim ersten Besuch gespeichert.
const CACHE = 'spielblock-v14';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'games.js', 'online.js', 'tournament.js', 'settings.js', 'account.js', 'vendor/peerjs.min.js', 'vendor/qrcode.js', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Erst Netz (für Updates), bei fehlendem Netz aus dem Cache.
// Eigene Dateien immer frisch beim Server nachfragen (no-cache), sonst liefert der Browser-Cache bis zu 10 Min. alte Stände.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const own = new URL(e.request.url).origin === location.origin;
  const req = !own ? e.request : e.request.mode === 'navigate'
    ? new Request(e.request.url, { cache: 'no-cache', credentials: 'same-origin' })
    : new Request(e.request, { cache: 'no-cache' });
  e.respondWith(
    fetch(req).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});
