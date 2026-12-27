// Que decide un bot: para quien es la ficha y a que lado la coloca. Sin DOM ni red (tests/bots.test.mjs).
// Mira la tirada que viene: prueba cada opcion con todas las caras del dado y compara el dano esperado.
import {
  addTileToPlayer,
  buildTrack,
  dieFaceMap,
  ensureTileColors,
  hopFlipsDirection,
  landingOutcome,
  MAX_TILES,
  nextKnightIndex,
} from './rules.js';

export const BOT_NAMES = ['Rocinante', 'Babieca', 'Bucéfalo', 'Pegaso', 'Sancho', 'Dulcinea', 'Lanzarote', 'Ginebra', 'Merlín', 'Morgana', 'Perceval', 'Quijano',
  'Arturo', 'Galahad', 'Isolda', 'Tristán', 'Jimena', 'Urraca', 'Amadís', 'Melibea', 'Gaiferos', 'Angélica'];

export function pickBotName(players, rand = Math.random) {
  const taken = new Set(players.map((p) => p.name.toLowerCase()));
  const free = BOT_NAMES.filter((n) => !taken.has(n.toLowerCase()));
  return free.length ? free[Math.floor(rand() * free.length)] : `Bot ${players.length + 1}`;
}

// Valor de tener una ficha a la larga: > 0 interesa quedarsela, < 0 mejor para otro
const KEEP_VALUE = { normal: -0.5, bomb: -1, reverse: -0.5, shield: 0.6, heal: 0.9, ice: 0.25, spring: 0.25 };

function cloneRoom(room) {
  return {
    ...room,
    players: room.players.map((p) => ({
      ...p,
      tileColors: [...(p.tileColors || [])],
      tileKinds: [...(p.tileKinds || [])],
      tileFrom: [...(p.tileFrom || [])],
    })),
  };
}

// Dano que hace una tirada de n pasos: suma por jugador (negativo = cura). No cambia la sala.
export function simulateRoll(room, n) {
  const track = buildTrack(room.players);
  const sim = { knightGlobalIndex: room.knightGlobalIndex, direction: room.direction };
  const damage = {};
  if (!track.length) return damage;
  for (let left = n; left > 0; left--) {
    sim.knightGlobalIndex = nextKnightIndex(sim, track);
    if (hopFlipsDirection(track[sim.knightGlobalIndex], left)) sim.direction *= -1;
  }
  for (let chain = 0; ; chain++) {
    const slot = track[sim.knightGlobalIndex];
    const outcome = landingOutcome(track, slot, sim.direction, chain);
    damage[slot.playerId] = (damage[slot.playerId] || 0) + outcome.damage;
    if (!outcome.chain) return damage;
    sim.knightGlobalIndex = nextKnightIndex(sim, track, outcome.chain.forced);
  }
}

// Media de una nota por jugador sobre todas las caras del dado
function expected(room, score) {
  const faces = Object.values(dieFaceMap(room));
  return faces.reduce((sum, n) => {
    const dmg = simulateRoll(room, n);
    return sum + Object.entries(dmg).reduce((s, [id, d]) => s + score(id, d), 0);
  }, 0) / faces.length;
}

function withTile(room, playerId, side, kind) {
  const copy = cloneRoom(room);
  addTileToPlayer(copy, copy.players.find((p) => p.id === playerId), side, kind);
  return copy;
}

// Lado donde el dueno sale mejor parado en la proxima tirada; si da igual, al azar
export function chooseSide(room, playerId, kind, rand = Math.random) {
  const risk = (side) => expected(withTile(room, playerId, side, kind), (id, d) => (id === playerId ? d : 0));
  const diff = risk('left') - risk('right');
  if (Math.abs(diff) < 1e-9) return rand() < 0.5 ? 'left' : 'right';
  return diff < 0 ? 'left' : 'right';
}

// Para quien es la ficha sacada (id), o null si nadie puede recibirla
export function chooseTarget(room, botId, kind, rand = Math.random) {
  const livesOf = (id) => room.players.find((p) => p.id === id)?.lives || 1;
  let best = null;
  room.players.forEach((p, i) => {
    if (p.lives <= 0 || ensureTileColors(p, i).length >= MAX_TILES) return;
    // Se supone que quien la recibe la coloca donde mas le conviene
    const after = withTile(room, p.id, chooseSide(room, p.id, kind, rand), kind);
    const roll = expected(after, (id, d) => {
      if (id === botId) return -d * 1.6;
      return d >= livesOf(id) ? d + 0.8 : d; // dejar fuera a alguien vale mas
    });
    const keep = (KEEP_VALUE[kind] ?? 0) * (p.id === botId ? 1 : -1);
    // Algo de azar para que no vayan todos siempre a por el mismo
    const score = roll + keep + rand() * 0.4;
    if (!best || score > best.score) best = { id: p.id, score };
  });
  return best?.id || null;
}
