// Caida del caballo, vidas, estadisticas y fin de partida (js/rules.js), y un test de propiedades
// que juega muchas partidas al azar solo con las reglas puras.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTrack,
  rollReachPath,
  addTileToPlayer,
  drawRandomTileKind,
  tileDrawOdds,
  getNextAliveTurnIndex,
  nextKnightIndex,
  hopFlipsDirection,
  landingOutcome,
  consumeTile,
  applyLivesChange,
  gameResult,
  removeEliminated,
  springTargetIndex,
  MAX_LANDING_CHAIN,
  TILE_KINDS,
} from '../js/rules.js';

const player = (id, kinds, extra = {}) => ({
  id,
  name: id,
  lives: 3,
  tileColors: kinds.map((_, i) => (i % 2 ? 'terracotta' : 'sand')),
  tileKinds: [...kinds],
  tileFrom: kinds.map(() => null),
  ...extra,
});
const room = (players, extra = {}) => ({ players, knightGlobalIndex: 0, direction: 1, settings: { lives: 3 }, ...extra });

test('landingOutcome: cada casilla hace lo que dice su descripcion', () => {
  const r = room([player('a', ['normal', 'bomb', 'reverse', 'shield', 'heal', 'ice', 'spring']), player('b', ['normal'])]);
  const track = buildTrack(r.players);
  const out = (i) => landingOutcome(track, track[i], 1, 0);
  assert.deepEqual(out(0), { effect: 'normal', damage: 1 });
  assert.deepEqual(out(1), { effect: 'bomb', damage: 2 });
  assert.deepEqual(out(2), { effect: 'reverse', damage: 1, flip: true });
  assert.deepEqual(out(3), { effect: 'shield', damage: 0, consume: true });
  assert.deepEqual(out(4), { effect: 'heal', damage: -1, consume: true });
  assert.deepEqual(out(5).chain, { forced: null, extra: { slide: true } });
  // Muelle: a la primera casilla del jugador siguiente en el sentido de la marcha
  assert.equal(out(6).chain.forced, 7);
  assert.equal(landingOutcome(track, track[6], -1, 0).chain.forced, springTargetIndex(track, 6, -1));
});

test('landingOutcome: hielo y muelle dejan de encadenar en el tope', () => {
  const r = room([player('a', ['ice', 'spring']), player('b', ['normal'])]);
  const track = buildTrack(r.players);
  assert.deepEqual(landingOutcome(track, track[0], 1, MAX_LANDING_CHAIN), { effect: 'normal', damage: 1 });
  assert.deepEqual(landingOutcome(track, track[1], 1, MAX_LANDING_CHAIN), { effect: 'normal', damage: 1 });
  // Muelle sin otro jugador: no hay a donde saltar
  const solo = buildTrack([player('a', ['spring'])]);
  assert.equal(landingOutcome(solo, solo[0], 1, 0).effect, 'normal');
});

test('escudo y curacion se gastan: quedan como casilla normal', () => {
  const r = room([player('a', ['shield', 'heal'])]);
  const track = buildTrack(r.players);
  consumeTile(r, track[0]);
  consumeTile(r, track[1]);
  assert.deepEqual(r.players[0].tileKinds, ['normal', 'normal']);
});

test('applyLivesChange: bomba sin bajar de 0, curacion sin pasar del maximo', () => {
  const r = room([player('a', ['normal'], { lives: 1 }), player('b', ['normal'], { lives: 3 })]);
  const t = buildTrack(r.players);
  const res = applyLivesChange(r, t[0], 2);
  assert.equal(r.players[0].lives, 0);
  assert.equal(res.eliminated, true);
  assert.deepEqual(r.outOrder, ['a']);
  assert.equal(applyLivesChange(r, t[1], -1).healed, 0);
  assert.equal(r.players[1].lives, 3);
  r.players[1].lives = 2;
  assert.equal(applyLivesChange(r, t[1], -1).healed, 1);
  assert.equal(r.players[1].lives, 3);
});

test('applyLivesChange: el dano y la eliminacion cuentan para quien lanzo la ficha', () => {
  const r = room([player('a', ['normal', 'bomb'], { lives: 2 }), player('b', ['normal'])]);
  r.players[0].tileFrom = [null, 'b'];
  const t = buildTrack(r.players);
  applyLivesChange(r, t[0], 1);
  assert.equal(r.stats?.a, undefined);
  assert.equal(r.stats?.b, undefined);
  applyLivesChange(r, t[1], 2);
  assert.deepEqual(r.stats.b, { sent: 0, dmg: 1, kills: 1 });
});

test('cambio de sentido: pasar por encima gira igual que la vista previa del dado', () => {
  const r = room([player('a', ['normal', 'normal', 'reverse', 'normal', 'normal'])]);
  const track = buildTrack(r.players);
  for (const top of [1, 2, 3, 4, 5, 6]) {
    // Simula los saltos como el anfitrion
    const sim = { ...r, knightGlobalIndex: 0, direction: 1 };
    const visited = [];
    for (let remaining = top; remaining > 0; remaining--) {
      sim.knightGlobalIndex = nextKnightIndex(sim, track);
      visited.push(sim.knightGlobalIndex);
      if (hopFlipsDirection(track[sim.knightGlobalIndex], remaining)) sim.direction *= -1;
    }
    const preview = rollReachPath(track, 0, 1, top).slice(1).map((s) => s.globalIndex);
    assert.deepEqual(visited, preview, `dado ${top}`);
  }
});

test('nextKnightIndex: forzada, aparecer y vuelta al carril', () => {
  const r = room([player('a', ['normal', 'normal']), player('b', ['normal'])]);
  const track = buildTrack(r.players);
  assert.equal(nextKnightIndex({ ...r, knightGlobalIndex: -1 }, track), 0);
  assert.equal(nextKnightIndex({ ...r, knightGlobalIndex: 2 }, track), 0);
  assert.equal(nextKnightIndex({ ...r, knightGlobalIndex: 0, direction: -1 }, track), 2);
  assert.equal(nextKnightIndex(r, track, 1), 1);
  assert.equal(nextKnightIndex(r, [], 1), -1);
});

test('gameResult y removeEliminated', () => {
  const r = room([player('a', ['normal'], { lives: 0 }), player('b', ['normal']), player('c', ['normal'], { lives: 0, out: true })]);
  assert.deepEqual(gameResult(r), { over: true, winnerId: 'b' });
  assert.deepEqual(gameResult(room([player('a', ['normal']), player('b', ['normal'])])), { over: false, winnerId: null });
  const dead = removeEliminated(r);
  assert.deepEqual(dead.map((p) => p.id), ['a']);
  assert.equal(r.knightGlobalIndex, -1);
  assert.equal(buildTrack(r.players).length, 1);
});

test('tileDrawOdds: suman 1, respetan la opcion de especiales y los tipos al maximo', () => {
  const r = room([player('a', ['normal'])]);
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  const normal = tileDrawOdds(r);
  assert.ok(Math.abs(sum(normal) - 1) < 1e-9);
  const many = tileDrawOdds({ ...r, settings: { specials: 'high' } });
  const few = tileDrawOdds({ ...r, settings: { specials: 'low' } });
  assert.ok(many.normal < normal.normal && normal.normal < few.normal);
  const full = room([player('a', ['bomb', 'bomb', 'bomb'])], { drawnCount: { reverse: 1 } });
  const o = tileDrawOdds(full);
  assert.equal(o.bomb, 0);
  assert.equal(o.reverse, 0);
  assert.ok(Math.abs(sum(o) - 1) < 1e-9);
  // Coincide con lo que de verdad sale de la bolsa
  let i = 0;
  const counts = {};
  const N = 4000;
  for (; i < N; i++) {
    const k = drawRandomTileKind(r, () => (i + 0.5) / N);
    counts[k] = (counts[k] || 0) + 1;
  }
  for (const id of Object.keys(TILE_KINDS)) assert.ok(Math.abs((counts[id] || 0) / N - normal[id]) < 0.01, id);
});

// Partida completa solo con reglas: el mismo orden que sigue el anfitrion en app.js
function playRandomGame(nPlayers, lives, rand) {
  const players = Array.from({ length: nPlayers }, (_, i) => player(`p${i}`, ['normal'], { lives }));
  const r = room(players, { settings: { lives, dice: rand() < 0.5 ? 'short' : 'classic', specials: ['low', 'normal', 'high'][Math.floor(rand() * 3)] } });
  r.knightGlobalIndex = 0;
  let turnIndex = 0;
  for (let turn = 1; turn <= 500; turn++) {
    const me = r.players[turnIndex];
    assert.ok(me.lives > 0, 'solo juega quien tiene vidas');
    // Ficha: a cualquiera con vidas y sitio, a un lado al azar
    const kind = drawRandomTileKind(r, rand);
    r.drawnCount = { ...(r.drawnCount || {}), [kind]: (r.drawnCount?.[kind] || 0) + 1 };
    const targets = r.players.filter((p, i) => p.lives > 0 && buildTrack([p]).length < 12 && i >= 0);
    if (targets.length) addTileToPlayer(r, targets[Math.floor(rand() * targets.length)], rand() < 0.5 ? 'left' : 'right', kind, me.id);
    // Dado y saltos
    const top = r.settings.dice === 'classic' ? 1 + Math.floor(rand() * 6) : 1 + Math.floor(rand() * 3);
    let track = buildTrack(r.players);
    for (let remaining = top; remaining > 0; remaining--) {
      r.knightGlobalIndex = nextKnightIndex(r, track);
      if (hopFlipsDirection(track[r.knightGlobalIndex], remaining)) r.direction *= -1;
    }
    // Caida y cadenas
    for (let chain = 0; ; chain++) {
      track = buildTrack(r.players);
      const landed = track[r.knightGlobalIndex];
      const out = landingOutcome(track, landed, r.direction, chain);
      if (out.flip) r.direction *= -1;
      if (out.consume) consumeTile(r, landed);
      applyLivesChange(r, landed, out.damage);
      if (!out.chain) break;
      r.knightGlobalIndex = nextKnightIndex(r, track, out.chain.forced);
      assert.ok(chain < 20, 'las cadenas se cortan');
    }
    for (const p of r.players) assert.ok(p.lives >= 0 && p.lives <= lives, 'vidas dentro de los limites');
    const res = gameResult(r);
    if (res.over) return { turns: turn, winner: res.winnerId, room: r };
    if (removeEliminated(r).length) {
      const alive = buildTrack(r.players);
      r.knightGlobalIndex = alive[Math.floor(rand() * alive.length)].globalIndex;
    }
    const t = buildTrack(r.players);
    assert.ok(r.knightGlobalIndex >= 0 && r.knightGlobalIndex < t.length, 'caballo en el carril');
    turnIndex = getNextAliveTurnIndex(r.players, turnIndex);
  }
  return { turns: Infinity };
}

test('propiedades: 1000 partidas al azar acaban con un ganador y sin estados imposibles', () => {
  let seed = 12345;
  const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let g = 0; g < 1000; g++) {
    const n = 2 + (g % 9);
    const lives = 2 + (g % 4);
    const { turns, winner, room: r } = playRandomGame(n, lives, rand);
    assert.ok(turns < 500, 'la partida termina');
    assert.equal(r.players.filter((p) => p.lives > 0).length <= 1, true);
    if (winner) assert.ok(r.players.find((p) => p.id === winner).lives > 0);
    // Todos los eliminados estan en outOrder una sola vez
    const out = r.outOrder || [];
    assert.equal(new Set(out).size, out.length);
  }
});
