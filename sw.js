// Service worker de El Caballero: la app abre aunque no haya conexion.
// Red primero (siempre la version nueva si hay internet); si falla, la copia guardada.
const CACHE = 'ec-v9';
const CORE = [
  './',
  'index.html',
  'styles.css',
  'manifest.json',
  'favicon.png',
  'apple-touch-icon.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'js/app.js',
  'js/rules.js',
  'js/effects.js',
  'js/version.js',
  'js/audio.js',
  'js/lowpoly3d.js',
  'js/network.js',
  'js/wakeLock.js',
  'js/howto.js',
  'js/gameOverView.js',
  'js/peanaMotion.js',
  'js/session.js',
  'js/install.js',
  'js/ui/icons.js',
  'js/ui/colors.js',
  'js/tileIcons.js',
  'js/reactionIcons.js',
  'assets/bag.png',
  'assets/tiles/normal.svg',
  'assets/tiles/bomb.png',
  'assets/tiles/reverse.png',
  'assets/tiles/shield.png',
  'assets/tiles/heal.png',
  'assets/tiles/ice.png',
  'assets/tiles/spring.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(CORE))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // La version siempre de la red: es lo que detecta las actualizaciones
  if (url.origin === location.origin && url.pathname.endsWith('/version.json')) return;
  const sameOrigin = url.origin === location.origin;
  const cdn = /(^|\.)(unpkg\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)$/.test(url.hostname);
  if (!sameOrigin && !cdn) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res && (res.ok || res.type === 'opaque')) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(req, { ignoreSearch: sameOrigin && req.mode === 'navigate' }).then((hit) => hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))
      )
  );
});
