// Guarda la app completa para usarla sin internet. Cambia VERSION en cada publicación.
const VERSION = 'v12';
const FILES = ['/', '/app.css', '/manifest.webmanifest', '/icons/180.png', '/icons/192.png', '/icons/512.png',
  ...['app', 'admin', 'backup', 'brand', 'crypto', 'db', 'face', 'greet', 'hours', 'install', 'link', 'match', 'merge', 'ui', 'xlsx'].map(f => `/js/${f}.js`),
  '/vendor/face-api.esm.js', ...['tiny_face_detector', 'face_landmark_68', 'face_recognition'].flatMap(m => [`/vendor/models/${m}_model.bin`, `/vendor/models/${m}_model-weights_manifest.json`]),
  ...['josefin-sans-latin-400', 'josefin-sans-latin-600', 'atkinson-hyperlegible-latin-400', 'atkinson-hyperlegible-latin-700'].map(f => `/fonts/${f}-normal.woff2`)];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request.mode === 'navigate' ? '/' : e.request, { ignoreSearch: true })).then(r => r ?? fetch(e.request)));
});
