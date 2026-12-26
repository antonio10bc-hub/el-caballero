// Service worker de El Caballero: la app abre aunque no haya conexion.
// Red primero (siempre la version nueva si hay internet); si falla, la copia guardada.
// El nombre de la copia lo pone el build con el commit desplegado (tools/build.mjs): cada despliegue
// guarda una copia nueva y borra la anterior. En local se queda en 'ec-dev'.
const CACHE = 'ec-dev';
// Lista generada desde el disco: node tools/precache.mjs --write (un test avisa si no coincide)
const CORE = [
  // PRECACHE:BEGIN
  './',
  'index.html',
  'styles.css',
  'manifest.json',
  'apple-touch-icon.png',
  'favicon.png',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'css/base.css',
  'css/components/badges.css',
  'css/components/buttons.css',
  'css/components/dialogs.css',
  'css/components/effects.css',
  'css/components/peana.css',
  'css/components/surfaces.css',
  'css/overrides.css',
  'css/tokens.css',
  'css/views/board.css',
  'css/views/briefing.css',
  'css/views/gameover.css',
  'css/views/home.css',
  'css/views/lobby.css',
  'js/app.js',
  'js/audio-data.js',
  'js/audio-player.js',
  'js/audio.js',
  'js/bots.js',
  'js/buildVersion.js',
  'js/core/sim.js',
  'js/core/speed.js',
  'js/core/state.js',
  'js/core/timers.js',
  'js/effects.js',
  'js/gameOverView.js',
  'js/host/bots.js',
  'js/host/opening.js',
  'js/host/room.js',
  'js/host/turn.js',
  'js/howto.js',
  'js/install.js',
  'js/lowpoly3d.js',
  'js/net/connection.js',
  'js/net/presence.js',
  'js/net/protocol.js',
  'js/network.js',
  'js/peanaMotion.js',
  'js/reactionIcons.js',
  'js/rules.js',
  'js/session.js',
  'js/tileIcons.js',
  'js/ui/board.js',
  'js/ui/botBoard.js',
  'js/ui/colors.js',
  'js/ui/fx.js',
  'js/ui/gameOver.js',
  'js/ui/html.js',
  'js/ui/icons.js',
  'js/ui/lobby.js',
  'js/ui/opening.js',
  'js/ui/peana3d.js',
  'js/ui/reactions.js',
  'js/ui/share.js',
  'js/ui/shell.js',
  'js/ui/turnStage.js',
  'js/version.js',
  'js/voxelModels.js',
  'js/wakeLock.js',
  'assets/bag.png',
  'assets/howto/bag.webp',
  'assets/howto/hit.webp',
  'assets/howto/jump.webp',
  'assets/howto/special-bomb.webp',
  'assets/howto/special-heal.webp',
  'assets/howto/special-ice.webp',
  'assets/howto/special-reverse.webp',
  'assets/howto/special-shield.webp',
  'assets/howto/special-spring.webp',
  'assets/reactions/angry.png',
  'assets/reactions/clap.png',
  'assets/reactions/cry.png',
  'assets/reactions/laugh.png',
  'assets/sobremesa.png',
  'assets/tiles/bomb.png',
  'assets/tiles/heal.png',
  'assets/tiles/ice.png',
  'assets/tiles/normal.svg',
  'assets/tiles/reverse.png',
  'assets/tiles/shield.png',
  'assets/tiles/spring.png',
  'assets/ui/arrow-btn.png',
  'assets/ui/arrow-down.png',
  'assets/ui/crown.png',
  'assets/ui/gear.png',
  'assets/ui/heart.png',
  'assets/ui/horse.png',
  'assets/ui/pencil.png',
  'assets/ui/rotate-phone.png',
  'assets/ui/trophy.png',
  'assets/audio/sfx.m4a',
  'vendor/mqtt-5.10.1.min.js',
  'fonts/fredoka-latin-500-normal.woff2',
  'fonts/fredoka-latin-600-normal.woff2',
  'fonts/fredoka-latin-700-normal.woff2',
  'fonts/gochi-hand-latin-400-normal.woff2',
  'fonts/nunito-latin-600-normal.woff2',
  'fonts/nunito-latin-700-normal.woff2',
  'fonts/nunito-latin-800-normal.woff2',
  'fonts/nunito-latin-900-normal.woff2',
  // PRECACHE:END
];
// Sin esto la app no arranca: si falla alguno, no se instala esta version (se queda la anterior)
const CRITICAL = /^(\.\/|index\.html|styles\.css|manifest\.json|css\/.*|js\/.*)$/;
// Con mala cobertura no se espera a la red mas de esto para abrir la pagina: se abre la copia guardada
// (la descarga sigue y actualiza la copia para la proxima vez)
const NET_TIMEOUT_MS = 3000;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then(async (c) => {
      // Archivo a archivo (un PNG que falle no tira la copia entera) y sin la cache HTTP del
      // navegador, que podria dar una imagen de hace un dia
      const results = await Promise.allSettled(CORE.map((url) => c.add(new Request(url, { cache: 'reload' }))));
      const criticalFailed = results.some((r, i) => r.status === 'rejected' && CRITICAL.test(CORE[i]));
      if (criticalFailed) {
        await caches.delete(CACHE);
        throw new Error('Copia sin conexion incompleta: se mantiene la version anterior');
      }
      await self.skipWaiting();
    })
  );
});

self.addEventListener('activate', (e) => {
  // Solo llega aqui si la copia nueva esta completa: ya se pueden borrar las viejas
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
  const navigate = req.mode === 'navigate';
  // Todas las visitas a la pagina (?join=, ?sala=...) se guardan como index.html: la copia no crece
  const key = navigate ? 'index.html' : req;
  const fallback = () => caches.match(key, { ignoreSearch: navigate });
  const net = fetchAndStore(req, key);
  // Modulos y estilos: se espera a la red aunque tarde. Con un tiempo limite por archivo, unos
  // llegarian nuevos y otros de la copia, y mezclar versiones de los modulos rompe el arranque.
  if (!navigate) {
    e.respondWith(net.catch(() => fallback().then((hit) => hit || Response.error())));
    return;
  }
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

function fetchAndStore(req, key = req) {
  return fetch(req).then((res) => {
    if (res && res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(key, copy)).catch(() => {});
    }
    return res;
  });
}
