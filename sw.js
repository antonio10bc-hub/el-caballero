// Service worker de El Caballero: la app abre aunque no haya conexion.
// Red primero (siempre la version nueva si hay internet); si falla, la copia guardada.
const CACHE = 'ec-v13';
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
  'vendor/mqtt-5.10.1.min.js',
  'fonts/fredoka-latin-500-normal.woff2',
  'fonts/fredoka-latin-600-normal.woff2',
  'fonts/fredoka-latin-700-normal.woff2',
  'fonts/nunito-latin-600-normal.woff2',
  'fonts/nunito-latin-700-normal.woff2',
  'fonts/nunito-latin-800-normal.woff2',
  'fonts/nunito-latin-900-normal.woff2',
  'fonts/gochi-hand-latin-400-normal.woff2',
];
// Con mala cobertura no se espera a la red mas de esto: se abre la copia guardada
// (la descarga sigue y actualiza la copia para la proxima vez)
const NET_TIMEOUT_MS = 3000;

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
  if (url.origin !== location.origin) return;
  // La version siempre de la red: es lo que detecta las actualizaciones
  if (url.pathname.endsWith('/version.json')) return;
  // Fuentes y librerias llevan la version en el nombre y no cambian nunca: primero la copia
  if (/\/(vendor|fonts)\//.test(url.pathname)) {
    e.respondWith(caches.match(req).then((hit) => hit || fetchAndStore(req)));
    return;
  }
  const net = fetchAndStore(req);
  const fallback = () =>
    caches.match(req, { ignoreSearch: req.mode === 'navigate' }).then((hit) => hit || (req.mode === 'navigate' ? caches.match('index.html') : null));
  e.respondWith(
    new Promise((resolve) => {
      let done = false;
      const finish = (res) => {
        if (!done && res) {
          done = true;
          resolve(res);
        }
      };
      const timer = setTimeout(() => fallback().then(finish), NET_TIMEOUT_MS);
      net
        .then((res) => {
          clearTimeout(timer);
          finish(res);
        })
        .catch(() => {
          clearTimeout(timer);
          fallback().then((hit) => {
            finish(hit || Response.error());
          });
        });
    })
  );
});

function fetchAndStore(req) {
  return fetch(req).then((res) => {
    if (res && res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
    }
    return res;
  });
}
