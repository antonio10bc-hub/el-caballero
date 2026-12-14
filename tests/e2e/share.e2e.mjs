// Compartir sala: el boton da un enlace (?sala=CODIGO) y quien lo abre entra directo en la sala
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadPlaywright, startServer, createTable } from './harness.mjs';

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

test('compartir: el enlace de la sala mete directamente en ella', { skip, timeout: 60000 }, async () => {
  const { ctx, pages, code, errors } = await createTable(browser, srv.base, 2);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: srv.base });
  // Sin menu de compartir del sistema, el boton copia el enlace
  await pages[0].evaluate(() => { delete navigator.share; });
  await pages[0].click('#btn-share-room');
  await pages[0].waitForFunction(() => navigator.clipboard.readText().then((t) => t.includes('sala=')));
  const link = new URL(await pages[0].evaluate(() => navigator.clipboard.readText()));
  assert.equal(link.searchParams.get('sala'), code);

  link.searchParams.set('net', 'local');
  link.searchParams.set('mute', '1');
  const guest = await ctx.newPage();
  guest.on('pageerror', (e) => errors.push(`enlace: ${e.message}`));
  await guest.goto(link.href);
  await guest.waitForFunction(() => document.querySelector('#view-lobby')?.classList.contains('view-active'), null, { timeout: 15000 });
  await pages[0].waitForFunction(() => window.__ec.appState.room.players.length === 3, null, { timeout: 15000 });
  // El parametro sala sale de la barra de direcciones (recargar vuelve por la sesion guardada)
  assert.ok(!(await guest.evaluate(() => location.search)).includes('sala='));
  assert.deepEqual(errors, []);
  await ctx.close();
});
