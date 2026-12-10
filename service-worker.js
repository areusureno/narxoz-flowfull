const CACHE = 'narxoz-flow-v12';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/tokens.css',
  './css/base.css',
  './css/components.css',
  './data/schedule.js',
  './data/topics.js',
  './data/topics/linalg.js',
  './data/topics/calc1.js',
  './data/topics/algo.js',
  './data/topics/english.js',
  './data/topics/ethics.js',
  './js/config.js',
  './js/icons.js',
  './js/i18n.js',
  './js/telegram.js',
  './js/ui.js',
  './js/ics.js',
  './js/ai.js',
  './js/tour.js',
  './js/db.js',
  './js/courses.js',
  './js/auth-gate.js',
  './js/connectors/canvas.js',
  './js/connectors/du.js',
  './js/app.js',
  './js/views/today.js',
  './js/views/learn.js',
  './js/views/teachers.js',
  './js/views/tasks.js',
  './js/views/focus.js',
  './js/views/profile.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  // Network-first (no-cache) для HTML/JS/CSS, чтобы обновления всегда прилетали синхронно, с офлайн-фоллбэком
  e.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('./index.html')))
  );
});
