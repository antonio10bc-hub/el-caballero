// Casos de turno con red: relevo del anfitrion en mitad de la tirada, alguien que se va justo
// cuando le toca colocar la ficha, revancha y recargar en el lobby.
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isHost = (p) => p.evaluate(() => window.__ec.appState.isHost);

// Juega por todos hasta que el anfitrion llegue al estado de turno indicado (sin pasar de el)
async function playUntilState(pages, state, secs = 40) {
  return autoplay(pages, { secs, until: async (h) => (await room(h)).turnState === state });
}

test('relevo: el anfitrion se cae en mitad de la tirada y la partida sigue con un solo anfitrion', { skip, timeout: 120000 }, async () => {
  const { ctx, pages, errors } = await createTable(browser, srv.base, 4);
  await startGame(pages);
  assert.ok(await playUntilState(pages, 'rolling'), 'llega a una tirada');
  const before = await room(pages[1]);
  await pages[0].close();
  const rest = pages.slice(1);
  await Promise.any(rest.map((p) => p.waitForFunction(() => window.__ec.appState.isHost === true, null, { timeout: 25000 })));
  await sleep(3000);
  assert.equal((await Promise.all(rest.map(isHost))).filter(Boolean).length, 1);
  const host = rest[(await Promise.all(rest.map(isHost))).indexOf(true)];
  const advanced = await autoplay(rest, { secs: 40, until: async () => (await room(host)).turnNo >= before.turnNo + 2 });
  assert.ok(advanced, 'la partida sigue tras el relevo');
  // Todos ven la misma sala
  const revs = await Promise.all(rest.map(async (p) => (await room(p)).turnNo));
  assert.ok(Math.max(...revs) - Math.min(...revs) <= 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('colocar: si quien debe colocar la ficha se va, se coloca sola y la partida sigue', { skip, timeout: 120000 }, async () => {
  const { ctx, pages, errors } = await createTable(browser, srv.base, 3);
  await startGame(pages);
  const names = ['Ana', 'Bea', 'Carlos'];
  let victim = null;
  const t0 = Date.now();
  // Juega hasta que alguien que no es el anfitrion elija destino: entonces se lanza a otro que no sea el anfitrion
  while (!victim && Date.now() - t0 < 60000) {
    const r = await room(pages[0]);
    const cur = r.players[r.turnIndex];
    if (r.turnState === 'choosing_target') {
      const curPage = pages[names.indexOf(cur.name)];
      const target = r.players.find((p) => !p.isHost && p.id !== cur.id && p.lives > 0) || r.players.find((p) => !p.isHost && p.lives > 0);
      const label = target.id === cur.id ? 'Para mí' : target.name;
      const btn = await curPage.$(`.target-btn:has(.target-name:text-is("${label}"))`);
      if (btn) {
        await btn.evaluate((e) => e.click());
        victim = target;
        break;
      }
    }
    await autoplay(pages, { secs: 0.3, until: async (h) => (await room(h)).turnState === 'choosing_target' });
  }
  assert.ok(victim, 'llega a elegir destino');
  await pages[0].waitForFunction((id) => window.__ec.appState.room.turnState === 'placing_received' && window.__ec.appState.room.pendingTiles?.targetId === id, victim.id, { timeout: 10000 });
  await pages[names.indexOf(victim.name)].close();
  // Desconectado (ultima voluntad) + margen: la ficha se coloca sola a la derecha
  await pages[0].waitForFunction(() => window.__ec.appState.room.turnState !== 'placing_received', null, { timeout: 20000 });
  const r = await room(pages[0]);
  assert.equal(r.players.find((p) => p.id === victim.id).connected, false);
  assert.ok(['waiting_roll', 'rolling', 'knight_ready', 'moving_knight'].includes(r.turnState), r.turnState);
  const alive = pages.filter((p) => !p.isClosed());
  assert.ok(await autoplay(alive, { secs: 30, until: async () => (await room(pages[0])).turnNo > r.turnNo }), 'sigue el turno siguiente');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('revancha: vuelve a empezar con vidas, fichas y estadisticas a cero', { skip, timeout: 120000 }, async () => {
  const { ctx, pages, errors } = await createTable(browser, srv.base, 3, { speed: 3 });
  await startGame(pages);
  await autoplay(pages, { secs: 6 });
  await pages[0].evaluate(() => window.postMessage({ source: 'ec-sim-parent', type: 'debug-win', winnerIndex: 2 }, '*'));
  await pages[0].waitForFunction(() => window.__ec.appState.room.turnState === 'finished', null, { timeout: 15000 });
  await pages[0].waitForSelector('#btn-play-again:visible', { timeout: 10000 });
  await pages[0].$eval('#btn-play-again', (e) => e.click());
  await pages[0].waitForFunction(() => window.__ec.appState.room.turnState !== 'finished', null, { timeout: 10000 });
  const r = await room(pages[0]);
  const lives = r.settings?.lives || 3;
  for (const p of r.players) {
    assert.equal(p.lives, lives);
    assert.deepEqual(p.tileKinds, ['normal']);
    assert.equal(p.out, false);
  }
  assert.deepEqual(r.stats, {});
  assert.deepEqual(r.drawnCount, {});
  assert.deepEqual(r.outOrder, []);
  assert.equal(r.winnerId, null);
  // Y se puede jugar
  const turnNo = r.turnNo;
  assert.ok(await autoplay(pages, { secs: 30, until: async (h) => (await room(h)).turnNo >= turnNo + 2 }));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('lobby: recargar no quita el sitio en la mesa', { skip, timeout: 60000 }, async () => {
  const { ctx, pages, errors } = await createTable(browser, srv.base, 4);
  const order = (await room(pages[0])).players.map((p) => p.name);
  await pages[1].reload();
  await pages[1].waitForFunction(() => window.__ec?.appState?.joinedConfirmed, null, { timeout: 15000 });
  await sleep(2500);
  assert.deepEqual((await room(pages[0])).players.map((p) => p.name), order);
  assert.deepEqual((await room(pages[3])).players.map((p) => p.name), order);
  // El anfitrion tambien: vuelve a ser anfitrion y nadie se ha movido
  await pages[0].reload();
  await pages[0].waitForFunction(() => window.__ec?.appState?.isHost === true, null, { timeout: 15000 });
  await sleep(2500);
  assert.deepEqual((await room(pages[2])).players.map((p) => p.name), order);
  assert.equal((await Promise.all(pages.map(isHost))).filter(Boolean).length, 1);
  assert.deepEqual(errors, []);
  await ctx.close();
});
