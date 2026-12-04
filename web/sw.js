// Offline support: the app and the timetable are kept on the phone. Live data always comes from the network.
const VERSION = '__VERSION__';
const SHELL = 'tsa-shell-' + VERSION;
const FILES = ['./', 'index.html', 'app.css', 'manifest.webmanifest', 'icons/icon-192.png',
  'vendor/preact.js', 'vendor/hooks.js', 'vendor/htm.js', 'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css',
  'js/main.js', 'js/html.js', 'js/i18n.js', 'js/store.js', 'js/geo.js', 'js/map.js', 'js/guide.js', 'js/util.js',
  'js/data.js', 'js/live.js', 'js/planner.js', 'js/ui/app.js', 'js/ui/common.js', 'js/ui/favs.js', 'js/ui/search.js',
  'js/ui/stop.js', 'js/ui/line.js', 'js/ui/trip.js', 'js/ui/plan.js', 'js/ui/saved.js', 'js/ui/maptab.js',
  'js/ui/walk.js', 'js/ui/settings.js', 'js/ui/notices.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('tsa-shell-') && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // live data, tiles: straight to the network
  if (url.pathname.endsWith('/data/tt.json')) {
    // timetable: use the stored copy at once, refresh it in the background
    e.respondWith(caches.open('tsa-data').then(async c => {
      const hit = await c.match('data/tt.json');
      const fresh = fetch(e.request).then(r => { if (r.ok) c.put('data/tt.json', r.clone()); return r; }).catch(() => hit);
      return hit || fresh;
    }));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(list => list[0] ? list[0].focus() : self.clients.openWindow('./')));
});
