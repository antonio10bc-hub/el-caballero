// Decisiones de los bots (js/bots.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOT_NAMES, chooseSide, chooseTarget, pickBotName, simulateRoll } from '../js/bots.js';
import { MAX_TILES } from '../js/rules.js';

const player = (id, kinds = ['normal'], lives = 3) => ({
  id, name: id, lives, tileKinds: kinds, tileFrom: kinds.map(() => null),
  tileColors: kinds.map((_, i) => (i % 2 ? 'terracotta' : 'sand')),
});
const table = (players, extra = {}) => ({ players, knightGlobalIndex: 0, direction: 1, settings: { lives: 3, dice: 'short' }, ...extra });

test('simulateRoll: dano normal, bomba, muelle y cambio de sentido de paso', () => {
  const a = player('a');
  assert.deepEqual(simulateRoll(table([a, player('b')]), 1), { b: 1 });
  assert.deepEqual(simulateRoll(table([a, player('b', ['bomb'])]), 1), { b: 2 });
  assert.deepEqual(simulateRoll(table([a, player('b', ['spring']), player('c')]), 1), { b: 0, c: 1 });
  assert.deepEqual(simulateRoll(table([a, player('b', ['reverse']), player('c')]), 2), { a: 1 });
});

test('chooseTarget: se queda la curacion, lanza la bomba y no toca la sala', () => {
  const room = table([player('a'), player('b'), player('c')]);
  const before = JSON.stringify(room);
  for (let i = 0; i < 50; i++) {
    assert.equal(chooseTarget(room, 'b', 'heal'), 'b');
    assert.notEqual(chooseTarget(room, 'b', 'bomb'), 'b');
  }
  assert.equal(JSON.stringify(room), before);
});

test('chooseTarget: nunca a eliminados ni a quien esta lleno; null si no cabe', () => {
  const full = Array(MAX_TILES).fill('normal');
  const out = { ...player('c', [], 0), out: true };
  for (let i = 0; i < 30; i++) assert.equal(chooseTarget(table([player('a'), player('b', full), out]), 'b', 'normal'), 'a');
  assert.equal(chooseTarget(table([player('a', full), player('b', full)]), 'b', 'bomb'), null);
});

test('chooseSide: pone el escudo donde va a caer el caballo', () => {
  // Con b de 3 fichas el caballo llega a las tres primeras: el escudo rinde a la izquierda
  assert.equal(chooseSide(table([player('a'), player('b', ['normal', 'normal', 'normal'])]), 'b', 'shield'), 'left');
});

test('pickBotName: no repite nombres y tiene repuesto', () => {
  assert.ok(!['Sancho'].includes(pickBotName([{ name: 'sancho' }])));
  assert.equal(pickBotName(BOT_NAMES.map((name) => ({ name }))), `Bot ${BOT_NAMES.length + 1}`);
});
