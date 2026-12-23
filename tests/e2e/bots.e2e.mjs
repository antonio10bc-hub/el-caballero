// Bots: se anaden y quitan en el lobby, juegan solos, sus fichas se ven y siguen tras un relevo.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadPlaywright, startServer, createTable, autoplay, room, startGame } from './harness.mjs';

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

test('una persona y dos bots: lobby, partida completa y tableros de bot a la vista', { skip, timeout: 240000 }, async () => {
  const { ctx, pages, errors } = await createTable(browser, srv.base, 1);
  const [host] = pages;
  for (let i = 0; i < 3; i++) await host.click('#btn-add-bot');
  assert.equal((await room(host)).players.filter((p) => p.bot).length, 3);
  await host.click('.bot-remove-btn');
  const lobby = await room(host);
  assert.equal(lobby.players.length, 3);
  assert.equal(new Set(lobby.players.map((p) => p.name)).size, 3);
  await host.evaluate(() => {
    window.__shown = new Set();
    new MutationObserver(() => window.__shown.add(document.getElementById('tiles-row').dataset.playerId))
      .observe(document.getElementById('tiles-row'), { attributes: true });
  });
  await startGame(pages);
  assert.ok(await autoplay(pages, { secs: 220, until: async (p) => (await room(p)).turnState === 'finished' }), 'termina');
  const shown = await host.evaluate(() => [...window.__shown]);
  assert.ok(lobby.players.filter((p) => p.bot).some((b) => shown.includes(b.id)), 'se ve el tablero de un bot');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('dos personas y dos bots: solo el anfitrion los edita y siguen tras el relevo', { skip, timeout: 150000 }, async () => {
  const { ctx, pages, errors } = await createTable(browser, srv.base, 2);
  await pages[0].click('#btn-add-bot');
  await pages[0].click('#btn-add-bot');
  await pages[1].waitForFunction(() => window.__ec.appState.room.players.length === 4);
  assert.equal(await pages[1].$('#btn-add-bot'), null);
  assert.equal(await pages[1].$('.bot-remove-btn'), null);
  await startGame(pages);
  await autoplay(pages, { secs: 40, until: async (h) => (await room(h)).lastRoll });
  await pages[0].close();
  const rest = [pages[1]];
  await rest[0].waitForFunction(() => window.__ec.appState.isHost, null, { timeout: 30000 });
  const { turnNo, players } = await room(rest[0]);
  assert.ok(players.filter((p) => p.bot).every((p) => p.connected !== false));
  assert.ok(await autoplay(rest, { secs: 60, until: async (h) => {
    const r = await room(h);
    return r.turnNo >= turnNo + 4 || r.turnState === 'finished';
  } }), 'la partida sigue');
  assert.deepEqual(errors, []);
  await ctx.close();
});
