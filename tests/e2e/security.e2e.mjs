// Tests de red: la sala aguanta mensajes falsos de fuera, tiene tope de moviles y el anfitrion
// puede recargar sin que la mesa se pelee por el relevo.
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

const PREFIX = 'el-caballero-game/v1/rooms';

// Un "intruso" en el mismo navegador que publica directamente en el canal de la sala (?net=local)
async function openIntruder(ctx, base, code) {
  const page = await ctx.newPage();
  await page.goto(`${base}/manifest.json`);
  await page.evaluate(
    ({ prefix, code }) => {
      const ch = new BroadcastChannel(`${prefix}/${code}`);
      window.__send = (where, payload) => ch.postMessage({ topic: `${prefix}/${code}/${where}`, payload: JSON.stringify(payload) });
    },
    { prefix: PREFIX, code }
  );
  return (where, payload) => page.evaluate(([w, p]) => window.__send(w, p), [where, payload]);
}

test('seguridad: los mensajes falsos de fuera no cambian la sala ni meten HTML', { skip, timeout: 90000 }, async () => {
  const { ctx, pages, errors, code } = await createTable(browser, srv.base, 3);
  await startGame(pages);
  await autoplay(pages, { secs: 4 });
  const send = await openIntruder(ctx, srv.base, code);
  const before = await room(pages[1]);
  const evil = '<img src=x onerror="window.__pwned=1">';
  const [ana, bea] = before.players;

  // Cartel con HTML, estado falso con version enorme y otro "un poco" mas nuevo desde un id de fuera
  await send('broadcast', { type: 'BANNER', text: evil, key: evil, from: 'p_intruso' });
  const fake = { ...before, rev: before.rev + 5, players: [{ ...ana, name: evil }], winnerId: 'p_intruso' };
  await send('broadcast', { type: 'STATE', room: fake, from: 'p_intruso' });
  await send('broadcast', { type: 'STATE', room: { ...fake, rev: 1e9 }, from: ana.id });
  await send('broadcast', { type: 'HOST_BEAT', rev: 1e9, epoch: 1e6, from: bea.id });
  // Acciones en nombre de Bea sin su clave, y un nombre con HTML
  await send('to-host', { type: 'RENAME', name: evil, from: bea.id, s: 'clave-falsa-0123456789' });
  await send('to-host', { type: 'ROLL_DICE', from: bea.id });
  await send('to-host', { type: 'JOIN', name: evil, from: '<b>x</b>', s: 'clave-falsa-0123456789' });
  await pages[0].waitForTimeout(1500);

  for (const p of pages) {
    assert.equal(await p.evaluate(() => window.__pwned), undefined);
    assert.equal(await p.evaluate(() => document.querySelectorAll('.game-banner img').length), 0);
    const r = await room(p);
    assert.equal(r.players.length, 3);
    assert.deepEqual(
      r.players.map((pl) => pl.name).sort(),
      ['Ana', 'Bea', 'Carlos']
    );
    assert.equal(r.winnerId, null);
  }
  assert.equal(await pages[0].evaluate(() => window.__ec.appState.isHost), true);
  assert.ok((await room(pages[0])).rev < 1e6);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('seguridad: como mucho 10 moviles por sala', { skip, timeout: 60000 }, async () => {
  const { ctx, pages, errors, code, open } = await createTable(browser, srv.base, 2);
  const send = await openIntruder(ctx, srv.base, code);
  for (let i = 0; i < 8; i++) await send('to-host', { type: 'JOIN', name: `Bot${i}`, from: `p_bot${i}`, s: `clave-del-bot-${i}-0123456789` });
  await pages[0].waitForFunction(() => window.__ec.appState.room.players.length === 10, null, { timeout: 5000 });
  const eleventh = await open(3, `join=${code}`);
  await eleventh.waitForFunction(() => /llena/.test(document.getElementById('toast').textContent), null, { timeout: 10000 });
  assert.equal(await eleventh.evaluate(() => window.__ec.appState.view), 'home');
  assert.equal((await room(pages[0])).players.length, 10);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('relevo: el anfitrion recarga en mitad de la partida y vuelve a su sala sin dos anfitriones', { skip, timeout: 120000 }, async () => {
  const { ctx, pages, errors } = await createTable(browser, srv.base, 3);
  await startGame(pages);
  await autoplay(pages, { secs: 6 });
  await pages[0].reload();
  await pages[0].waitForFunction(() => window.__ec?.appState?.isHost === true, null, { timeout: 15000 });
  await pages[0].waitForTimeout(3000);
  const hosts = await Promise.all(pages.map((p) => p.evaluate(() => window.__ec.appState.isHost)));
  assert.deepEqual(hosts, [true, false, false]);
  const views = await Promise.all(pages.map((p) => room(p)));
  for (const r of views) assert.equal(r.players.find((p) => p.isHost)?.name, 'Ana');
  const turnBefore = views[0].turnNo;
  const advanced = await autoplay(pages, { secs: 25, until: async (h) => (await room(h)).turnNo >= turnBefore + 2 });
  assert.ok(advanced, 'la partida sigue tras recargar el anfitrion');
  assert.deepEqual(errors, []);
  await ctx.close();
});

test('relevo: si el anfitrion se va, toma el relevo un solo movil', { skip, timeout: 120000 }, async () => {
  const { ctx, pages, errors } = await createTable(browser, srv.base, 4);
  await startGame(pages);
  await autoplay(pages, { secs: 5 });
  // Salir a proposito (boton Salir): despedida HOST_CLOSED
  await pages[0].evaluate(() => window.__ec.leaveRoom?.());
  await pages[0].close();
  const rest = pages.slice(1);
  // Toma el relevo el primero conectado en orden de mesa (sea quien sea)
  await Promise.any(rest.map((p) => p.waitForFunction(() => window.__ec.appState.isHost === true, null, { timeout: 20000 })));
  await rest[0].waitForTimeout(5000);
  const hosts = await Promise.all(rest.map((p) => p.evaluate(() => window.__ec.appState.isHost)));
  assert.equal(hosts.filter(Boolean).length, 1);
  const advanced = await autoplay(rest, { secs: 30, until: async (h) => (await room(h)).turnNo >= 4 });
  assert.ok(advanced);
  assert.deepEqual(errors, []);
  await ctx.close();
});
