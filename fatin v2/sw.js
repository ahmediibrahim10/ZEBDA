const CACHE_NAME = 'fateen-v3';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './questions.js',
  './app.js',
  './fx.js',
  './cloud.js',
  './config.js',
  './icon-192.png',
  './thmanyahsans-Regular.otf',
  './thmanyahsans-Bold.otf',
  './thmanyahsans-Light.otf',
  './thmanyahsans-Medium.otf',
  './thmanyahsans-Black.otf',
  './favicon-32.png',
  './apple-touch-icon.png',
  './icon-512.png',
  './manifest.webmanifest'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// الشبكة أولًا حتى تصل التحديثات، والكاش عند انقطاع الإنترنت
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          e.waitUntil(caches.open(CACHE_NAME).then((c) => c.put(e.request, copy)));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});