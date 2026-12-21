// Offline-Cache: alle App-Dateien werden beim ersten Besuch gespeichert.
const CACHE = 'spielblock-v12';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'games.js', 'online.js', 'tournament.js', 'settings.js', 'account.js', 'vendor/peerjs.min.js', 'vendor/qrcode.js', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Erst Netz (für Updates), bei fehlendem Netz aus dem Cache.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});
