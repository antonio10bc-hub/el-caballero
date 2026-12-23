// Reglas puras de El Caballero: sin DOM ni red, solo datos de la sala.
// Las usa js/app.js y se prueban con `node --test` (tests/rules.test.mjs).

// Codigo de sala: 5 letras o numeros, sin los que se confunden (I, O, 0, 1)
export const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 5;
// Tope de moviles en una sala (jugadores y espectadores)
export const MAX_PLAYERS = 10;
// Con uno solo no hay partida: al perder no quedaria nadie
export const MIN_PLAYERS = 2;
export const INITIAL_LIVES = 3;
export const MIN_TILES = 1;
export const MAX_TILES = 12;

// ==================== TIPOS DE CASILLA (bolsa) ====================
// Los iconos de cada tipo NO estan aqui: son archivos en assets/tiles/<id>.svg (ver js/tileIcons.js)
export const TILE_KINDS = {
  normal: {
    label: 'Casilla',
    article: 'la casilla',
    desc: 'Si el caballo cae aquí, su dueño pierde 1 vida.',
    weight: 50,
  },
  bomb: {
    label: 'Bomba',
    article: 'la bomba',
    desc: 'Si el caballo cae aquí, su dueño pierde 2 vidas.',
    weight: 14,
    max: 3,
    special: true,
  },
  reverse: {
    label: 'Cambio de sentido',
    article: 'el cambio de sentido',
    desc: 'El caballo da la vuelta. Si cae justo aquí, su dueño pierde 1 vida.',
    weight: 12,
    max: 1,
    // Solo puede salir uno en toda la partida
    perGame: 1,
    special: true,
  },
  shield: {
    label: 'Escudo',
    article: 'el escudo',
    desc: 'Si el caballo cae justo aquí, su dueño no pierde vida. Después se rompe y queda una casilla normal.',
    weight: 8,
    max: 3,
    special: true,
  },
  heal: {
    label: 'Curación',
    article: 'la curación',
    desc: 'Si el caballo cae aquí, su dueño gana 1 vida en vez de perderla. Después se gasta y queda una casilla normal.',
    weight: 6,
    max: 2,
    special: true,
  },
  ice: {
    label: 'Hielo',
    article: 'el hielo',
    desc: 'El caballo resbala y avanza una casilla más.',
    weight: 9,
    max: 3,
    special: true,
  },
  spring: {
    label: 'Muelle',
    article: 'el muelle',
    desc: 'Si el caballo cae justo aquí, salta a la primera casilla del jugador siguiente.',
    weight: 8,
    max: 3,
    special: true,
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

// Pesos de la bolsa ahora mismo: la opcion de especiales de la sala multiplica las especiales,
// y un tipo al maximo en la mesa (o ya gastado en la partida) no puede salir (peso 0)
function bagWeights(room) {
  const onBoard = countTileKindsOnBoard(room.players);
  const factor = SPECIALS_FACTOR[roomSettings(room).specials] || 1;
  const drawn = room.drawnCount || {};
  return Object.entries(TILE_KINDS).map(([id, k]) => {
    const available = (!k.max || (onBoard[id] || 0) < k.max) && (!k.perGame || (drawn[id] || 0) < k.perGame);
    return [id, available ? k.weight * (k.special ? factor : 1) : 0];
  });
}

// Probabilidad real de cada tipo en la siguiente ficha (suman 1): la ayuda de la bolsa la muestra en %
export function tileDrawOdds(room) {
  const weights = bagWeights(room);
  const total = weights.reduce((sum, [, w]) => sum + w, 0);
  return Object.fromEntries(weights.map(([id, w]) => [id, total > 0 ? w / total : id === 'normal' ? 1 : 0]));
}

// Ficha de la bolsa: si un tipo ya esta al maximo en la mesa, no puede salir
export function drawRandomTileKind(room, rand = Math.random) {
  const entries = bagWeights(room).filter(([, w]) => w > 0);
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let r = rand() * total;
  for (const [id, w] of entries) {
    r -= w;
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

// ==================== MOVIMIENTO Y CAIDA DEL CABALLO ====================
// Lo que decide el anfitrion en cada salto y al caer. Sin temporizadores ni red: app.js anima
// y manda los mensajes; aqui solo cambia la sala.

// Hielo y muelle encadenan saltos; con este tope se corta (la caida cuenta como casilla normal)
export const MAX_LANDING_CHAIN = 6;

// Casilla a la que salta el caballo: la forzada (muelle, aparecer) o la siguiente en el sentido de la marcha
export function nextKnightIndex(room, track, forcedGlobal = null) {
  if (!track.length) return -1;
  if (forcedGlobal !== null && track[forcedGlobal]) return forcedGlobal;
  if (room.knightGlobalIndex < 0) return 0;
  return (room.knightGlobalIndex + room.direction + track.length) % track.length;
}

// Pasar por encima de un cambio de sentido (quedan mas saltos) da la vuelta al caballo.
// Caer justo en el lo resuelve landingOutcome. Coincide con rollReachPath (vista previa del dado).
export function hopFlipsDirection(slot, remainingSteps) {
  return Boolean(slot && slot.kind === 'reverse' && remainingSteps > 1);
}

// Que pasa al caer (pison) en una casilla:
// damage > 0 quita vidas, < 0 cura; consume: la ficha se gasta y queda normal; flip: da la vuelta;
// chain: el caballo se mueve otra vez ({ forced: casilla o null = la siguiente, extra: datos del paso })
export function landingOutcome(track, landed, direction, chain = 0) {
  const canChain = chain < MAX_LANDING_CHAIN;
  switch (landed.kind) {
    case 'reverse':
      return { effect: 'reverse', damage: 1, flip: true };
    case 'bomb':
      return { effect: 'bomb', damage: 2 };
    case 'shield':
      return { effect: 'shield', damage: 0, consume: true };
    case 'heal':
      return { effect: 'heal', damage: -1, consume: true };
    case 'ice':
      if (canChain) return { effect: 'ice', damage: 0, chain: { forced: null, extra: { slide: true } } };
      break;
    case 'spring': {
      const to = springTargetIndex(track, landed.globalIndex, direction);
      if (canChain && to >= 0) return { effect: 'spring', damage: 0, chain: { forced: to, extra: { spring: true } } };
      break;
    }
    default:
      break;
  }
  return { effect: 'normal', damage: 1 };
}

// Una ficha especial gastada (escudo, curacion) vuelve a ser una casilla normal
export function consumeTile(room, slot) {
  const seatIdx = room.players.findIndex((p) => p.id === slot.playerId);
  if (seatIdx < 0) return;
  ensureTileKinds(room.players[seatIdx], seatIdx)[slot.tileIndex] = 'normal';
}

export function playerStats(room, id) {
  if (!room.stats) room.stats = {};
  if (!room.stats[id]) room.stats[id] = { sent: 0, dmg: 0, kills: 0 };
  return room.stats[id];
}

// Cambia las vidas del dueno de la casilla (amount > 0 quita, < 0 cura sin pasar del maximo).
// El dano cuenta para quien lanzo esa ficha (no para el dueno); quien se queda sin vidas va a outOrder.
export function applyLivesChange(room, slot, amount) {
  const victim = room.players.find((p) => p.id === slot.playerId);
  if (!victim) return null;
  const livesBefore = victim.lives;
  if (amount > 0) victim.lives = Math.max(0, victim.lives - amount);
  if (amount < 0) victim.lives = Math.min(maxLives(room), victim.lives - amount);
  const fromId = ensureTileFrom(victim, room.players.indexOf(victim))[slot.tileIndex];
  if (fromId && fromId !== victim.id && livesBefore > victim.lives) {
    const st = playerStats(room, fromId);
    st.dmg += livesBefore - victim.lives;
    if (victim.lives <= 0) st.kills += 1;
  }
  const eliminated = livesBefore > 0 && victim.lives <= 0;
  if (eliminated) {
    if (!room.outOrder) room.outOrder = [];
    room.outOrder.push(victim.id);
  }
  return { victim, livesBefore, healed: Math.max(0, victim.lives - livesBefore), eliminated };
}

// Fin de partida: queda uno (o ninguno) con vidas
export function gameResult(room) {
  const alive = room.players.filter((p) => p.lives > 0);
  const over = room.players.length > 1 && alive.length <= 1;
  return { over, winnerId: over ? alive[0]?.id || null : null };
}

// Eliminados: sus fichas salen de la mesa y el caballo queda fuera hasta la ruleta
export function removeEliminated(room) {
  const dead = room.players.filter((p) => p.lives <= 0 && !p.out);
  room.players.forEach((p) => {
    if (p.lives <= 0) p.out = true;
  });
  if (dead.length) room.knightGlobalIndex = -1;
  return dead;
}

// Quien se ha ido de la partida (boton Salir, o demasiado tiempo desconectado) queda eliminado: sus
// fichas salen con las de los demas eliminados. Devuelve los que acaban de caer.
export function eliminateQuitters(room) {
  const gone = room.players.filter((p) => p.quit && p.lives > 0);
  gone.forEach((p) => {
    p.lives = 0;
    if (!room.outOrder) room.outOrder = [];
    room.outOrder.push(p.id);
  });
  return gone;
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
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_ALPHABET[Math.floor(rand() * ROOM_ALPHABET.length)];
  }
  return code;
}

// Lo que escribe el jugador: mayusculas y solo caracteres del alfabeto de codigos
export function cleanRoomCodeInput(raw) {
  return String(raw || '')
    .toUpperCase()
    .split('')
    .filter((ch) => ROOM_ALPHABET.includes(ch))
    .join('')
    .slice(0, ROOM_CODE_LENGTH);
}

export function isValidRoomCode(code) {
  return typeof code === 'string' && code.length === ROOM_CODE_LENGTH && cleanRoomCodeInput(code) === code;
}

// ==================== MENSAJES DE OTROS MOVILES ====================
// La red es publica: cualquiera puede publicar en el canal de una sala. Lo que llega se valida.
const PLAYER_ID_RE = /^p_[a-z0-9]{1,12}$/;
export function isValidPlayerId(id) {
  return typeof id === 'string' && PLAYER_ID_RE.test(id);
}

export function cleanPlayerName(name, fallback = 'Jugador') {
  const clean = typeof name === 'string' ? name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 16) : '';
  return clean || fallback;
}

// Una sala recibida (STATE): estructura minima y textos saneados. Devuelve false si no es valida.
export function sanitizeRoomState(room) {
  if (!room || typeof room !== 'object' || !Array.isArray(room.players)) return false;
  if (room.players.length > MAX_PLAYERS) return false;
  const ids = new Set();
  for (const p of room.players) {
    if (!p || typeof p !== 'object' || !isValidPlayerId(p.id) || ids.has(p.id)) return false;
    ids.add(p.id);
    p.name = cleanPlayerName(p.name);
    if (!Number.isFinite(p.lives)) p.lives = 0;
  }
  if (!Number.isFinite(room.rev)) room.rev = 0;
  if (!Number.isFinite(room.hostEpoch)) room.hostEpoch = 0;
  return true;
}

// (epoca de relevo, version) de una sala: compara cual es mas reciente (>0 si a es mas nueva)
export function compareRoomVersion(a, b) {
  const ea = a?.hostEpoch || 0;
  const eb = b?.hostEpoch || 0;
  if (ea !== eb) return ea - eb;
  return (a?.rev || 0) - (b?.rev || 0);
}

// Saltos de version imposibles en una partida real: un mensaje falso no puede apoderarse de la mesa
export const MAX_REV_JUMP = 100000;
export const MAX_EPOCH_JUMP = 50;
export function isPlausibleRoomVersion(theirs, mine) {
  return (theirs?.rev || 0) - (mine?.rev || 0) <= MAX_REV_JUMP && (theirs?.hostEpoch || 0) - (mine?.hostEpoch || 0) <= MAX_EPOCH_JUMP;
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
