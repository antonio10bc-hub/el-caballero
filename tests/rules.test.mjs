// Tests de las reglas puras: npm test  (o: node --test tests/*.test.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TILE_KINDS,
  MAX_TILES,
  buildTrack,
  addTileToPlayer,
  countTileKindsOnBoard,
  drawRandomTileKind,
  eliminateQuitters,
  gameResult,
  springTargetIndex,
  rollReachPath,
  getNextAliveTurnIndex,
  tallyAnimalVotes,
  generateRoomCode,
  roomSettings,
  maxLives,
  dieFaceMap,
  maxDieValue,
} from '../js/rules.js';

const player = (id, kinds = ['normal'], extra = {}) => ({
  id,
  lives: 3,
  tileColors: kinds.map((_, i) => (i % 2 ? 'terracotta' : 'sand')),
  tileKinds: [...kinds],
  ...extra,
});
const room = (players, extra = {}) => ({ players, knightGlobalIndex: 0, direction: 1, ...extra });

test('buildTrack: fichas en orden de mesa y sin las de eliminados', () => {
  const players = [player('a', ['normal', 'bomb']), player('b', ['reverse'], { out: true }), player('c')];
  const track = buildTrack(players);
  assert.deepEqual(
    track.map((t) => `${t.playerId}${t.tileIndex}:${t.kind}`),
    ['a0:normal', 'a1:bomb', 'c0:normal']
  );
  assert.deepEqual(track.map((t) => t.globalIndex), [0, 1, 2]);
});

test('addTileToPlayer a la izquierda: el caballo sigue en la misma ficha fisica', () => {
  // a: [0,1]  b: [2,3]  -> caballo en la 2a ficha de b (global 3)
  const r = room([player('a', ['normal', 'normal']), player('b', ['normal', 'shield'])], { knightGlobalIndex: 3 });
  const res = addTileToPlayer(r, r.players[1], 'left', 'bomb');
  assert.deepEqual(res, { knightShifted: true });
  assert.equal(r.knightGlobalIndex, 4);
  assert.equal(buildTrack(r.players)[r.knightGlobalIndex].kind, 'shield');
  assert.deepEqual(r.players[1].tileKinds, ['bomb', 'normal', 'shield']);
});

test('addTileToPlayer a la derecha: solo se mueve el caballo si esta despues', () => {
  const r = room([player('a', ['normal', 'heal']), player('b')], { knightGlobalIndex: 1 });
  assert.deepEqual(addTileToPlayer(r, r.players[0], 'right', 'ice'), { knightShifted: false });
  assert.equal(r.knightGlobalIndex, 1);
  r.knightGlobalIndex = 3; // la ficha de b
  addTileToPlayer(r, r.players[0], 'right', 'normal');
  assert.equal(r.knightGlobalIndex, 4);
  assert.equal(buildTrack(r.players)[4].playerId, 'b');
});

test('addTileToPlayer respeta el maximo de fichas por jugador', () => {
  const r = room([player('a', Array(MAX_TILES).fill('normal'))]);
  assert.equal(addTileToPlayer(r, r.players[0], 'right'), false);
  assert.equal(r.players[0].tileKinds.length, MAX_TILES);
});

test('springTargetIndex: primera casilla del jugador siguiente en cada sentido', () => {
  const track = buildTrack([player('a', ['normal', 'spring', 'normal']), player('b', ['normal', 'normal']), player('c')]);
  assert.equal(springTargetIndex(track, 1, 1), 3); // b0
  assert.equal(springTargetIndex(track, 1, -1), 5); // c0 (dando la vuelta)
  assert.equal(springTargetIndex(buildTrack([player('a', ['spring', 'normal'])]), 0, 1), -1);
});

test('rollReachPath: un cambio de sentido en el camino hace volver los pasos', () => {
  const track = buildTrack([player('a', ['normal', 'reverse', 'normal', 'normal'])]);
  const path = rollReachPath(track, 0, 1, 3);
  assert.deepEqual([path[1].globalIndex, path[2].globalIndex, path[3].globalIndex], [1, 0, 3]);
});

test('getNextAliveTurnIndex: salta eliminados y prefiere conectados', () => {
  const players = [player('a'), player('b', ['normal'], { lives: 0 }), player('c', ['normal'], { connected: false }), player('d')];
  assert.equal(getNextAliveTurnIndex(players, 0), 3);
  assert.equal(getNextAliveTurnIndex(players, 3), 0);
  // si solo queda alguien desconectado con vidas, le toca a el
  const lonely = [player('a', ['normal'], { lives: 0 }), player('c', ['normal'], { connected: false })];
  assert.equal(getNextAliveTurnIndex(lonely, 1), 1);
});

test('drawRandomTileKind: un tipo al maximo en la mesa ya no sale de la bolsa', () => {
  const maxBombs = TILE_KINDS.bomb.max;
  const r = room([player('a', Array(maxBombs).fill('bomb'))]);
  assert.equal(countTileKindsOnBoard(r.players).bomb, maxBombs);
  for (let i = 0; i < 200; i++) assert.notEqual(drawRandomTileKind(r, () => i / 200), 'bomb');
});

test('drawRandomTileKind: "muchas especiales" saca mas especiales que "pocas"', () => {
  const specialShare = (specials) => {
    const r = room([player('a')], { settings: { specials } });
    let n = 0;
    for (let i = 0; i < 1000; i++) if (drawRandomTileKind(r, () => (i + 0.5) / 1000) !== 'normal') n++;
    return n;
  };
  assert.ok(specialShare('high') > specialShare('normal'));
  assert.ok(specialShare('normal') > specialShare('low'));
});

test('opciones de sala: valores por defecto, vidas y dado', () => {
  assert.deepEqual(roomSettings({}), { lives: 3, dice: 'short', specials: 'normal' });
  assert.equal(maxLives({ settings: { lives: 5 } }), 5);
  assert.equal(maxDieValue({}), 3);
  assert.equal(maxDieValue({ settings: { dice: 'classic' } }), 6);
  assert.deepEqual([...new Set(Object.values(dieFaceMap({ settings: { dice: 'classic' } })))].sort(), [1, 2, 3, 4, 5, 6]);
});

test('tallyAnimalVotes: solo cuentan los jugadores que siguen en la sala', () => {
  const r = { players: [{ id: 'a' }, { id: 'b' }], animalVotes: { a: 'frog', b: 'fox', gone: 'frog' } };
  const { counts, totalVotes, leaders } = tallyAnimalVotes(r, ['horse', 'frog', 'fox']);
  assert.equal(counts.frog, 1);
  assert.equal(totalVotes, 2);
  assert.deepEqual(leaders, ['frog', 'fox']);
  assert.deepEqual(tallyAnimalVotes({ players: [] }, ['horse', 'frog']).leaders, ['horse']);
});

test('generateRoomCode: 5 letras o numeros sin I, O, 0 ni 1', () => {
  for (let i = 0; i < 200; i++) assert.match(generateRoomCode(), /^[A-HJ-NP-Z2-9]{5}$/);
});

test('drawRandomTileKind: solo sale un cambio de sentido por partida', () => {
  const r = room([player('a', ['normal'])]);
  r.drawnCount = { reverse: 1 };
  for (let i = 0; i < 200; i++) assert.notEqual(drawRandomTileKind(r, () => i / 200), 'reverse');
  r.drawnCount = {};
  let seen = false;
  for (let i = 0; i < 200; i++) if (drawRandomTileKind(r, () => i / 200) === 'reverse') seen = true;
  assert.ok(seen);
});

import { cleanRoomCodeInput, isValidRoomCode, isValidPlayerId, cleanPlayerName, sanitizeRoomState, isPlausibleRoomVersion, MAX_PLAYERS } from '../js/rules.js';

test('codigo de sala: se limpia lo que escribe el jugador y se valida', () => {
  assert.equal(cleanRoomCodeInput(' ab3-cd9x '), 'AB3CD');
  assert.equal(cleanRoomCodeInput('io01'), '');
  assert.equal(isValidRoomCode('AB3CD'), true);
  assert.equal(isValidRoomCode('ABCD'), false);
  assert.equal(isValidRoomCode('AB0CD'), false);
});

test('mensajes de la red: ids, nombres y salas recibidas se validan', () => {
  assert.equal(isValidPlayerId('p_abc123'), true);
  assert.equal(isValidPlayerId('<b>x</b>'), false);
  assert.equal(isValidPlayerId(undefined), false);
  assert.equal(cleanPlayerName('  Ana\u0000  '), 'Ana');
  assert.equal(cleanPlayerName({ evil: 1 }), 'Jugador');
  assert.equal(cleanPlayerName('x'.repeat(40)).length, 16);
  const ok = { players: [{ id: 'p_a', name: 'Ana', lives: 3 }], rev: 3 };
  assert.equal(sanitizeRoomState(ok), true);
  assert.equal(sanitizeRoomState({ players: [{ id: 'p_a' }, { id: 'p_a' }] }), false);
  assert.equal(sanitizeRoomState({ players: [{ id: 'mal' }] }), false);
  assert.equal(sanitizeRoomState({ players: Array.from({ length: MAX_PLAYERS + 1 }, (_, i) => ({ id: `p_${i}` })) }), false);
  assert.equal(sanitizeRoomState(null), false);
  assert.equal(isPlausibleRoomVersion({ rev: 1e9 }, { rev: 10 }), false);
  assert.equal(isPlausibleRoomVersion({ rev: 30, hostEpoch: 2 }, { rev: 10, hostEpoch: 1 }), true);
});

test('eliminateQuitters: quien se va queda sin vidas y, si solo queda uno, la partida acaba', () => {
  const r = room([player('a'), player('b', ['normal'], { quit: true }), player('c', ['normal'], { quit: true, lives: 0 })]);
  assert.deepEqual(eliminateQuitters(r).map((p) => p.id), ['b']);
  assert.deepEqual(r.outOrder, ['b']);
  assert.deepEqual(gameResult(r), { over: true, winnerId: 'a' });
});
