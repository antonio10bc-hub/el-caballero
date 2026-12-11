// Utilidades de los tests de partida: servidor estatico propio y mesa de moviles con ?net=local
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };

export function loadPlaywright() {
  try {
    return createRequire(import.meta.url)('playwright');
  } catch (_) {
    return null;
  }
}

export function startServer() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    const file = path.join(ROOT, url === '/' ? 'index.html' : url);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` })));
}

const NAMES = ['Ana', 'Bea', 'Carlos', 'Dani', 'Eva', 'Fer', 'Gala', 'Hugo', 'Ines', 'Juan', 'Kike'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Crea una mesa: el movil 1 crea la sala y el resto se une. Devuelve las paginas y los errores JS.
export async function createTable(browser, base, n, { speed = 3, v = 't' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 852, height: 393 } });
  // Sin internet en los tests: las fuentes y la libreria MQTT no hacen falta con ?net=local
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) => route.abort());
  const errors = [];
  const open = async (i, extra) => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(`${NAMES[i - 1]}: ${e.message}`));
    await p.goto(`${base}/index.html?sim=${i}&name=${NAMES[i - 1]}&mute=1&net=local&speed=${speed}&v=${v}&${extra}`);
    return p;
  };
  const pages = [await open(1, 'autocreate=1')];
  await pages[0].waitForFunction(() => window.__ec?.appState?.roomCode, null, { timeout: 15000 });
  const code = await pages[0].evaluate(() => window.__ec.appState.roomCode);
  for (let i = 2; i <= n; i++) pages.push(await open(i, `join=${code}`));
  await pages[0].waitForFunction((k) => window.__ec.appState.room.players.length === k, n, { timeout: 15000 });
  return { ctx, pages, errors, code, open };
}

// Empieza la partida: el anfitrion pulsa "Empezar" y cada movil toca la pantalla de "listos"
export async function startGame(pages) {
  await pages[0].$eval('#btn-start-game', (e) => e.click());
  for (const p of pages) {
    await p.waitForSelector('.briefing-screen:not([hidden])', { timeout: 10000 });
    await p.click('.briefing-screen');
  }
  await pages[0].waitForFunction(() => window.__ec.appState.room.turnState !== 'briefing', null, { timeout: 10000 });
}

export const room = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.__ec.appState.room)));

// Juega por todos: saca ficha, elige destino, coloca y tira, hasta que se cumpla `until` o se acabe el tiempo
export async function autoplay(pages, { secs = 60, until = null } = {}) {
  const t0 = Date.now();
  while (Date.now() - t0 < secs * 1000) {
    for (const p of pages) {
      if (p.isClosed()) continue;
      for (const sel of ['#bag-tap', '#btn-drawn-ok', '.target-btn', '#btn-place-right', '#dice-tap', '#btn-keep-watching']) {
        const el = await p.$(`${sel}:visible:not([disabled])`).catch(() => null);
        if (el) {
          await el.evaluate((e) => e.click()).catch(() => {});
          break;
        }
      }
    }
    const host = pages.find((p) => !p.isClosed());
    if (until && (await until(host).catch(() => false))) return true;
    await sleep(200);
  }
  return false;
}
