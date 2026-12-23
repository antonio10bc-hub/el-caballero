// Volver a la sala: reabrir la app (pestana nueva) recupera el mismo jugador; una segunda pestana
// abierta a la vez no se hace pasar por el.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadPlaywright, startServer, createTable, room, startGame, autoplay } from './harness.mjs';

const pw = loadPlaywright();
const skip = pw ? false : 'Playwright no esta instalado (npm i -D playwright)';
let browser;
let srv;

before(async () => {
  if (!pw) return;
  srv = await startServer();
  browser = await pw.chromium.launch();
});
after(async () => {
  await browser?.close();
  srv?.server.close();
});

const myId = (p) => p.evaluate(() => window.__ec.appState.room.players.find((pl) => pl.name === window.__ec.appState.myName)?.id);

test('sesion: cerrar la app y volver a abrirla vuelve a la sala con el mismo jugador', { skip, timeout: 90000 }, async () => {
  const { ctx, pages, errors } = await createTable(browser, srv.base, 3);
  await startGame(pages);
  await autoplay(pages, { secs: 4 });
  const beaId = await myId(pages[1]);
  await pages[1].close();
  // Pestana nueva sin parametros de sala: como abrir la app instalada otra vez
  const again = await ctx.newPage();
  again.on('pageerror', (e) => errors.push(`Bea2: ${e.message}`));
  await again.goto(`${srv.base}/index.html?sim=2&mute=1&net=local&speed=3&v=t`);
  await again.waitForFunction(() => window.__ec?.appState?.view === 'board' && window.__ec.appState.joinedConfirmed, null, { timeout: 15000 });
  assert.equal(await again.evaluate(() => window.__ec.appState.myName), 'Bea');
  const r = await room(pages[0]);
  assert.equal(r.players.length, 3);
  assert.equal(r.players.find((p) => p.name === 'Bea').id, beaId);
  await pages[0].waitForFunction((id) => window.__ec.appState.room.players.find((p) => p.id === id)?.connected !== false, beaId, { timeout: 15000 });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('sesion: una segunda pestana abierta a la vez es otro jugador', { skip, timeout: 60000 }, async () => {
  const { ctx, pages, errors, code } = await createTable(browser, srv.base, 2);
  const beaId = await myId(pages[1]);
  const twin = await ctx.newPage();
  await twin.goto(`${srv.base}/index.html?sim=2&mute=1&net=local&speed=3&v=t&name=Clon&join=${code}`);
  await pages[0].waitForFunction(() => window.__ec.appState.room.players.length === 3, null, { timeout: 15000 });
  const ids = (await room(pages[0])).players.map((p) => p.id);
  assert.equal(new Set(ids).size, 3);
  assert.ok(ids.includes(beaId));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('sesion: tras salir con el boton no se vuelve a la sala al reabrir', { skip, timeout: 60000 }, async () => {
  const { ctx, pages } = await createTable(browser, srv.base, 2);
  await pages[1].evaluate(() => window.__ec.leaveRoom());
  await pages[1].close();
  const again = await ctx.newPage();
  await again.goto(`${srv.base}/index.html?sim=2&mute=1&net=local&speed=3&v=t`);
  await again.waitForTimeout(1500);
  assert.equal(await again.evaluate(() => window.__ec.appState.view), 'home');
  await ctx.close();
});

test('salir a mitad de partida: queda eliminado, sus fichas salen y con uno solo se acaba', { skip, timeout: 60000 }, async () => {
  const { ctx, pages, errors } = await createTable(browser, srv.base, 3);
  await startGame(pages);
  await autoplay(pages, { secs: 4 });
  const carlos = (await room(pages[2])).players.find((p) => p.name === 'Carlos').id;
  await pages[2].evaluate(() => window.__ec.leaveRoom());
  await autoplay(pages.slice(0, 2), { secs: 15, until: async (h) => (await room(h)).players.find((p) => p.id === carlos).out === true });
  const r = await room(pages[0]);
  assert.equal(r.players.find((p) => p.id === carlos).lives, 0);
  await pages[1].evaluate(() => window.__ec.leaveRoom());
  await autoplay(pages.slice(0, 1), { secs: 15, until: async (h) => (await room(h)).turnState === 'finished' });
  assert.equal((await room(pages[0])).turnState, 'finished');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('un jugador solo no puede empezar', { skip, timeout: 30000 }, async () => {
  const { ctx, pages } = await createTable(browser, srv.base, 1);
  assert.equal(await pages[0].$eval('#btn-start-game', (e) => e.disabled), true);
  await ctx.close();
});
