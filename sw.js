// Offline support: app files are cached so the app opens with no signal.
const CACHE = 'sermon-notes-v8';
const APP_FILES = ['./', 'index.html', 'css/styles.css', 'js/app.js', 'js/db.js', 'js/bible.js', 'js/sketch.js', 'js/sync.js', 'js/rollup.js', 'js/config.js', 'js/export.js', 'js/icons.js', 'js/model.js', 'js/photos.js', 'js/vendor/supabase.js',
  'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(APP_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Bible APIs: network only (results are cached in IndexedDB by the app).
  if (url.hostname.includes('bible') || url.hostname.includes('supabase')) return;
  // Fonts: cache after first load.
  if (url.hostname.includes('fonts.g')) {
    e.respondWith(caches.open(CACHE).then(async c => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      c.put(e.request, res.clone());
      return res;
    }));
    return;
  }
  // App files: network first so updates arrive, cache when offline.
  if (url.origin === location.origin) {
    e.respondWith(fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
  }
});
