// Reglas puras de El Caballero: sin DOM ni red, solo datos de la sala.
// Las usa js/app.js y se prueban con `node --test` (tests/rules.test.mjs).

export const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const INITIAL_LIVES = 3;
export const MIN_TILES = 1;
export const MAX_TILES = 12;

// ==================== TIPOS DE CASILLA (bolsa) ====================
export const TILE_KINDS = {
  normal: {
    label: 'Casilla',
    article: 'la casilla',
    desc: 'Si el caballo cae aquí, su dueño pierde 1 vida.',
    weight: 50,
    svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4" fill="#f1c28f" stroke="#c47a45" stroke-width="2"/></svg>',
  },
  bomb: {
    label: 'Bomba',
    article: 'la bomba',
    desc: 'Si el caballo cae aquí, su dueño pierde 2 vidas.',
    object: 'obj:bomb',
    weight: 14,
    max: 3,
    special: true,
    svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="14" r="7" fill="#3d2a22"/><path d="M15.5 8.5l2.5-2.5" stroke="#3d2a22" stroke-width="2.6" stroke-linecap="round"/><circle cx="19.5" cy="4.5" r="2.2" fill="#f5a524"/><circle cx="8.6" cy="11.4" r="1.8" fill="#fff" opacity=".45"/></svg>',
  },
  reverse: {
    label: 'Cambio de sentido',
    article: 'el cambio de sentido',
    desc: 'El caballo da la vuelta y nadie pierde vida.',
    weight: 12,
    max: 1,
    // Solo puede salir uno en toda la partida
    perGame: 1,
    special: true,
    svg: '<svg viewBox="0 0 24 24" fill="none" stroke="#5c8bcf" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h13M14 4.5L17.5 8 14 11.5"/><path d="M20 16H7M10 12.5L6.5 16 10 19.5"/></svg>',
  },
  shield: {
    label: 'Escudo',
    article: 'el escudo',
    desc: 'Para un golpe: su dueño no pierde vida y el escudo se rompe.',
    weight: 8,
    max: 3,
    special: true,
    svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l7.4 3v5.4c0 5-3.3 8.4-7.4 10.1-4.1-1.7-7.4-5.1-7.4-10.1V5.8z" fill="#9cc9f0" stroke="#3f74b5" stroke-width="2" stroke-linejoin="round"/><path d="M12 6v12.5" stroke="#3f74b5" stroke-width="1.6" opacity=".55"/><path d="M8.2 8.4c.9-.6 1.9-1 3-1.2" stroke="#fff" stroke-width="1.6" stroke-linecap="round" fill="none"/></svg>',
  },
  heal: {
    label: 'Curación',
    article: 'la curación',
    desc: 'Si el caballo cae aquí, su dueño gana 1 vida en vez de perderla.',
    weight: 6,
    max: 2,
    special: true,
    svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3.5h6v5.5h5.5v6H15v5.5H9V15H3.5V9H9z" fill="#7fd07a" stroke="#3d8a39" stroke-width="2" stroke-linejoin="round"/><path d="M10.6 5.4v4.2" stroke="#fff" stroke-width="1.5" stroke-linecap="round" opacity=".8"/></svg>',
  },
  ice: {
    label: 'Hielo',
    article: 'el hielo',
    desc: 'El caballo resbala y avanza una casilla más.',
    weight: 9,
    max: 3,
    special: true,
    svg: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="14" height="14" rx="3" fill="#d4f1fc" stroke="#4aa3d1" stroke-width="2"/><path d="M6.6 9.2l3-2M7 13.4l5.4-4" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/><path d="M15.5 15h5.5M18.8 12.6l2.4 2.4-2.4 2.4" fill="none" stroke="#2f7fae" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  },
  spring: {
    label: 'Muelle',
    article: 'el muelle',
    desc: 'Si el caballo cae justo aquí, salta a la primera casilla del jugador siguiente.',
    weight: 8,
    max: 3,
    special: true,
    svg: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 20.5h14M5 3.5h14" stroke="#7a5c42" stroke-width="2.4" stroke-linecap="round"/><path d="M7 17.6l10-2.3-10-2.3 10-2.3-10-2.3 10-2.3" stroke="#d98e16" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  },
};

// ==================== OPCIONES DE SALA (las elige el anfitrion en el lobby) ====================
export const ROOM_OPTIONS = {
  lives: { values: [2, 3, 4, 5], label: (v) => `${v} vidas` },
  dice: { values: ['short', 'classic'], label: (v) => (v === 'classic' ? 'Dado 1-6' : 'Dado 1-3') },
  specials: {
    values: ['low', 'normal', 'high'],
    label: (v) => ({ low: 'Pocas especiales', normal: 'Especiales normal', high: 'Muchas especiales' })[v],
  },
};
export const DEFAULT_ROOM_SETTINGS = { lives: INITIAL_LIVES, dice: 'short', specials: 'normal' };
export const SPECIALS_FACTOR = { low: 0.5, normal: 1, high: 2 };
// Caras del dado: 1-3 (caras opuestas iguales) o clasico 1-6
export const DIE_FACE_MAPS = {
  short: { front: 1, back: 1, top: 2, bottom: 2, right: 3, left: 3 },
  classic: { front: 1, back: 6, top: 2, bottom: 5, right: 3, left: 4 },
};

export function roomSettings(room) {
  return { ...DEFAULT_ROOM_SETTINGS, ...(room?.settings || {}) };
}

// Vidas maximas de la partida; la curacion no pasa de aqui
export function maxLives(room) {
  return roomSettings(room).lives;
}

export function dieFaceMap(room) {
  return DIE_FACE_MAPS[roomSettings(room).dice] || DIE_FACE_MAPS.short;
}

export function maxDieValue(room) {
  return Math.max(...Object.values(dieFaceMap(room)));
}

// ==================== FICHAS Y CARRIL ====================
export function ensureTileColors(player, seatIndex) {
  // Eliminado: sus fichas ya no estan en la mesa
  if (player.out) return [];
  if (Array.isArray(player.tileColors) && player.tileColors.length > 0) {
    return player.tileColors;
  }
  const first = seatIndex % 2 === 0 ? 'sand' : 'terracotta';
  player.tileColors = [first];
  return player.tileColors;
}

export function ensureTileKinds(player, seatIndex) {
  const colors = ensureTileColors(player, seatIndex);
  if (!Array.isArray(player.tileKinds)) player.tileKinds = [];
  while (player.tileKinds.length < colors.length) player.tileKinds.push('normal');
  if (player.tileKinds.length > colors.length) player.tileKinds.length = colors.length;
  return player.tileKinds;
}

// Quien lanzo cada ficha (para el resumen final). null = ficha propia/inicial
export function ensureTileFrom(player, seatIndex) {
  const colors = ensureTileColors(player, seatIndex);
  if (!Array.isArray(player.tileFrom)) player.tileFrom = [];
  while (player.tileFrom.length < colors.length) player.tileFrom.push(null);
  if (player.tileFrom.length > colors.length) player.tileFrom.length = colors.length;
  return player.tileFrom;
}

// Carril circular: las fichas de cada jugador, en orden de mesa
export function buildTrack(players) {
  const track = [];
  players.forEach((p, seatIndex) => {
    const colors = ensureTileColors(p, seatIndex);
    const kinds = ensureTileKinds(p, seatIndex);
    colors.forEach((color, tileIndex) => {
      track.push({
        globalIndex: track.length,
        playerId: p.id,
        seatIndex,
        tileIndex,
        color,
        kind: kinds[tileIndex] || 'normal',
      });
    });
  });
  return track;
}

// Las especiales se quedan en el tablero; cada tipo tiene un maximo en toda la mesa.
export function countTileKindsOnBoard(players) {
  const counts = {};
  buildTrack(players).forEach((t) => {
    counts[t.kind] = (counts[t.kind] || 0) + 1;
  });
  return counts;
}

// Ficha de la bolsa: si un tipo ya esta al maximo en la mesa, no puede salir
export function drawRandomTileKind(room, rand = Math.random) {
  const onBoard = countTileKindsOnBoard(room.players);
  const factor = SPECIALS_FACTOR[roomSettings(room).specials] || 1;
  const weightOf = (k) => k.weight * (k.special ? factor : 1);
  const drawn = room.drawnCount || {};
  const entries = Object.entries(TILE_KINDS).filter(
    ([id, k]) => (!k.max || (onBoard[id] || 0) < k.max) && (!k.perGame || (drawn[id] || 0) < k.perGame)
  );
  const total = entries.reduce((sum, [, k]) => sum + weightOf(k), 0);
  let r = rand() * total;
  for (const [id, k] of entries) {
    r -= weightOf(k);
    if (r <= 0) return id;
  }
  return 'normal';
}

// Anade una ficha a un lado del jugador y mantiene al caballo en la misma ficha fisica.
// Devuelve false si no cabe; si no, { knightShifted } (el indice global del caballo se ha movido).
export function addTileToPlayer(room, player, side = 'right', kind = 'normal', fromId = null) {
  const seatIdx = room.players.findIndex((p) => p.id === player.id);
  const colors = ensureTileColors(player, seatIdx);
  const kinds = ensureTileKinds(player, seatIdx);
  const from = ensureTileFrom(player, seatIdx);
  if (colors.length >= MAX_TILES) return false;
  if (side === 'left') {
    kinds.unshift(kind);
    from.unshift(fromId);
  } else {
    kinds.push(kind);
    from.push(fromId);
  }

  let playerStartGlobal = 0;
  for (let i = 0; i < seatIdx; i++) {
    playerStartGlobal += ensureTileColors(room.players[i], i).length;
  }

  let knightShifted = false;
  if (side === 'left') {
    const nextColor = colors[0] === 'sand' ? 'terracotta' : 'sand';
    colors.unshift(nextColor);
    if (room.knightGlobalIndex >= playerStartGlobal) {
      room.knightGlobalIndex += 1;
      knightShifted = true;
    }
  } else {
    const nextColor = colors[colors.length - 1] === 'sand' ? 'terracotta' : 'sand';
    colors.push(nextColor);
    const playerEndBefore = playerStartGlobal + colors.length - 1;
    if (room.knightGlobalIndex >= playerEndBefore) {
      room.knightGlobalIndex += 1;
      knightShifted = true;
    }
  }
  return { knightShifted };
}

// Primera casilla del jugador siguiente en el sentido de la marcha (destino del muelle)
export function springTargetIndex(track, fromIndex, direction) {
  const owner = track[fromIndex]?.playerId;
  for (let k = 1; k < track.length; k++) {
    const idx = (((fromIndex + direction * k) % track.length) + track.length) % track.length;
    if (track[idx].playerId !== owner) return idx;
  }
  return -1;
}

// Casillas a las que llega el caballo con 1..top pasos; un cambio de sentido en el camino
// hace que los pasos siguientes vuelvan hacia atras. path[k] = casilla tras k pasos.
export function rollReachPath(track, start, direction, top) {
  const path = [];
  if (!track.length || start < 0) return path;
  let pos = start;
  let dir = direction;
  for (let k = 1; k <= top; k++) {
    pos = (((pos + dir) % track.length) + track.length) % track.length;
    path[k] = track[pos];
    if (track[pos].kind === 'reverse') dir = -dir;
  }
  return path;
}

// ==================== TURNOS ====================
export function getNextAliveTurnIndex(players, fromIndex) {
  if (players.length === 0) return 0;
  // Primero quien sigue conectado; si nadie lo esta, cualquiera con vidas
  for (const needConnected of [true, false]) {
    for (let offset = 1; offset <= players.length; offset++) {
      const candidate = (fromIndex + offset) % players.length;
      const p = players[candidate];
      if (p.lives > 0 && (!needConnected || p.connected !== false)) return candidate;
    }
  }
  return 0;
}

// ==================== SALA ====================
export function generateRoomCode(rand = Math.random) {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ROOM_ALPHABET[Math.floor(rand() * ROOM_ALPHABET.length)];
  }
  return code;
}

// Recuento de votos de la peana (solo cuentan los jugadores que siguen en la sala)
export function tallyAnimalVotes(room, animalIds) {
  const counts = {};
  animalIds.forEach((id) => {
    counts[id] = 0;
  });

  const activeIds = new Set((room.players || []).map((p) => p.id));
  const votes = room.animalVotes || {};
  let totalVotes = 0;

  Object.entries(votes).forEach(([pid, animalId]) => {
    if (activeIds.has(pid) && Object.prototype.hasOwnProperty.call(counts, animalId)) {
      counts[animalId] += 1;
      totalVotes += 1;
    }
  });

  let maxVotes = 0;
  Object.values(counts).forEach((n) => {
    if (n > maxVotes) maxVotes = n;
  });

  const leaders = maxVotes > 0 ? animalIds.filter((id) => counts[id] === maxVotes) : ['horse'];

  return { counts, totalVotes, maxVotes, leaders };
}
