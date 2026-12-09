// Tests de partida con el simulador (varios moviles en un navegador, red local entre pestanas).
// Necesitan Playwright: npm i -D playwright && npx playwright install chromium
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadPlaywright, startServer, createTable, autoplay, room } from './harness.mjs';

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

test('lobby: nombres distintos y el anfitrion cambia las vidas con el desplegable', { skip }, async () => {
  const { ctx, pages, errors } = await createTable(browser, srv.base, 3);
  const names = (await room(pages[0])).players.map((p) => p.name).sort();
  assert.deepEqual(names, ['Ana', 'Bea', 'Carlos']);
  await pages[0].$eval('[data-option="lives"]', (e) => e.click());
  await pages[0].$eval('.lobby-option-menu [data-value="5"]', (e) => e.click());
  await pages[1].waitForFunction(() => window.__ec.appState.room.settings?.lives === 5, null, { timeout: 5000 });
  // Votar y quitar el voto tocando dos veces
  await pages[1].$eval('[data-animal="fox"]', (e) => e.click());
  await pages[0].waitForFunction(() => Object.values(window.__ec.appState.room.animalVotes || {}).includes('fox'));
  await pages[1].$eval('[data-animal="fox"]', (e) => e.click());
  await pages[0].waitForFunction(() => !Object.values(window.__ec.appState.room.animalVotes || {}).includes('fox'));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('partida completa de 3 jugadores hasta el podio', { skip, timeout: 240000 }, async () => {
  const { ctx, pages, errors } = await createTable(browser, srv.base, 3);
  await pages[0].evaluate(() => {
    const r = window.__ec.appState.room;
    r.settings = { ...(r.settings || {}), lives: 2 };
    r.players.forEach((p) => (p.lives = 2));
  });
  await pages[0].$eval('#btn-start-game', (e) => e.click());
  const done = await autoplay(pages, { secs: 200, until: (p) => p.evaluate(() => window.__ec.appState.room.turnState === 'finished') });
  assert.ok(done, 'la partida no termino');
  const r = await room(pages[0]);
  assert.equal(r.players.filter((p) => p.lives > 0).length, 1);
  assert.ok(r.winnerId);
  for (const p of pages) await p.waitForSelector('#go-podium:not([hidden])', { timeout: 8000 });
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('casillas especiales: escudo, curacion, hielo y muelle sin errores', { skip, timeout: 120000 }, async () => {
  const { ctx, pages, errors } = await createTable(browser, srv.base, 3);
  await pages[0].evaluate(() => {
    const K = window.__ec.TILE_KINDS;
    Object.values(K).forEach((k) => (k.weight = 1));
    ['shield', 'heal', 'ice', 'spring', 'reverse'].forEach((id) => (K[id].weight = 10));
  });
  await pages[0].$eval('#btn-start-game', (e) => e.click());
  const seen = new Set();
  await autoplay(pages, {
    secs: 70,
    until: async (p) => {
      const t = await p.evaluate(() => document.querySelector('#toast')?.textContent || '');
      for (const k of ['Escudo', 'Curación', 'Hielo', 'Muelle', 'Cambio de sentido']) if (t.includes(`¡${k}`)) seen.add(k);
      return seen.size >= 3 || (await p.evaluate(() => window.__ec.appState.room.turnState === 'finished'));
    },
  });
  assert.ok(seen.size >= 2, `pocas especiales vistas: ${[...seen]}`);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('conexion: recargar vuelve al sitio y quien llega tarde mira', { skip, timeout: 120000 }, async () => {
  const { ctx, pages, errors, code, open } = await createTable(browser, srv.base, 3);
  await pages[0].$eval('#btn-start-game', (e) => e.click());
  await autoplay(pages, { secs: 6 });
  await pages[2].reload();
  await pages[2].waitForFunction(() => window.__ec?.appState?.view === 'board', null, { timeout: 15000 });
  assert.equal(await pages[2].evaluate(() => window.__ec.appState.myName), 'Carlos');
  const late = await open(4, `join=${code}`);
  await pages[0].waitForFunction(() => window.__ec.appState.room.players.some((p) => p.name === 'Dani'), null, { timeout: 15000 });
  const dani = (await room(pages[0])).players.find((p) => p.name === 'Dani');
  assert.equal(dani.spectator, true);
  assert.equal((await room(pages[0])).players.filter((p) => p.name === 'Carlos').length, 1);
  await late.close();
  assert.deepEqual(errors, []);
  await ctx.close();
});
