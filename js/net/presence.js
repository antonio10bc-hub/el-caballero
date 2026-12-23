// Presencia: latidos, desconectados, relevo del anfitrion y recuperacion del turno.
import { sound } from '../audio.js';
import { buildTrack, isPlausibleRoomVersion, sanitizeRoomState } from '../rules.js';
import { wakeLock } from '../wakeLock.js';
import { applyGameSpeed, clearTimeout } from '../core/speed.js';
import { appState, getNextAliveTurnIndex, myClientId, netState, network } from '../core/state.js';
import { clearPendingSteps, stopTurnTimers } from '../core/timers.js';
import {
  joinRetryTimer,
  joinTimeoutTimer,
  pingIntervalTimer,
  saveSession,
  startClockSync,
  startPresenceLoop,
} from './connection.js';
import { requestStateSync } from './protocol.js';
import { scheduleBots } from '../host/bots.js';
import { maybeFinishBriefing, runOpeningSequence } from '../host/opening.js';
import { broadcastState, normalizeBoardIndices } from '../host/room.js';
import {
  beginTurn,
  currentTurnPlayer,
  finishTurnAfterLanding,
  hostHandlePlaceReceived,
  hostRemoveQuitters,
  hostSync,
  triggerHostStep,
} from '../host/turn.js';
import { renderCurrentView, showToast, switchView } from '../ui/shell.js';

// ==================== PRESENCIA, RELEVO DEL ANFITRION Y VUELTA A LA SALA ====================
// - Cada jugador manda un latido (PING) cada pocos segundos; el anfitrion manda HOST_BEAT.
// - Quien deja de dar senales queda "desconectado": su sitio y sus fichas siguen, pero se salta su turno.
// - Si el anfitrion desaparece, el siguiente jugador conectado (en orden de mesa) toma el relevo
//   con el ultimo estado que tenia, y la partida sigue.
// - Al recargar la pestana se vuelve solo a la misma sala (y el anfitrion recupera la suya).
export const HEARTBEAT_MS = 3000;
export const PRESENCE_TICK_MS = 2000;
const OFFLINE_AFTER_MS = 10000;
const LOBBY_REMOVE_AFTER_MS = 30000;
const SKIP_TURN_GRACE_MS = 6000;
// En partida, quien lleva este tiempo fuera queda eliminado (la mesa no juega contra un fantasma)
const QUIT_AFTER_MS = 120000;
export const HOST_SILENCE_MS = 10000;
const HOST_DROPPED_GRACE_MS = 6000;
const MIGRATION_STEP_MS = 2500;

export const lastSeen = new Map();
let lastPresenceTickAt = 0;
// Sitio en la lista de quien sale del lobby por estar fuera mucho rato: si vuelve, recupera su puesto
export const lobbySeatMemory = new Map();

export function currentHostId() {
  return appState.room?.players?.find((p) => p.isHost)?.id || null;
}

function noticeAll(text) {
  network.broadcast({ type: 'NOTICE', text });
  sound.playToast();
  showToast(text);
}

export function markPlayerSeen(id) {
  lastSeen.set(id, Date.now());
  const p = appState.room?.players?.find((pl) => pl.id === id);
  if (p && p.connected === false) {
    p.connected = true;
    p.offSince = null;
    if (p.lives > 0) delete p.quit;
    sound.playPlayerJoin();
    noticeAll(`${p.name} ha vuelto a la mesa`);
    broadcastState();
    renderCurrentView();
  }
}

export function markPlayerOffline(id) {
  const p = appState.room?.players?.find((pl) => pl.id === id);
  if (!p || p.id === myClientId || p.connected === false) return;
  p.connected = false;
  p.offSince = Date.now();
  sound.playPlayerLeave();
  noticeAll(`${p.name} se ha desconectado`);
  broadcastState();
  renderCurrentView();
}

export function presenceTick() {
  if (!appState.room || appState.view === 'home') return;
  if (appState.isHost) hostPresenceTick();
  else clientPresenceTick();
}

function hostPresenceTick() {
  const room = appState.room;
  const now = Date.now();
  network.broadcast({ type: 'HOST_BEAT', epoch: room.hostEpoch || 0, rev: room.rev || 0 });

  room.players.forEach((p) => {
    if (p.id === myClientId || p.bot) return;
    if (!lastSeen.has(p.id)) lastSeen.set(p.id, now);
    if (p.connected !== false && now - lastSeen.get(p.id) > OFFLINE_AFTER_MS) markPlayerOffline(p.id);
  });

  // En el lobby, quien lleva mucho rato fuera deja su sitio
  if (room.phase === 'lobby') {
    const gone = room.players.filter((p) => p.connected === false && !p.isHost && now - (p.offSince || now) > LOBBY_REMOVE_AFTER_MS);
    if (gone.length) {
      gone.forEach((p) => lobbySeatMemory.set(p.id, room.players.indexOf(p)));
      room.players = room.players.filter((p) => !gone.includes(p));
      gone.forEach((p) => {
        if (room.animalVotes) delete room.animalVotes[p.id];
      });
      normalizeBoardIndices();
      broadcastState();
      renderCurrentView();
    }
    return;
  }

  if (room.phase !== 'playing') return;
  if (room.turnState === 'briefing') {
    maybeFinishBriefing();
    return;
  }
  room.players.forEach((p) => {
    if (p.quit || p.lives <= 0 || p.connected !== false || now - (p.offSince || now) < QUIT_AFTER_MS) return;
    p.quit = true;
    noticeAll(`${p.name} lleva mucho fuera: sale de la partida`);
  });
  hostRemoveQuitters();
  scheduleBots();
  // Turno de alguien desconectado: tras un margen se salta
  const cur = currentTurnPlayer();
  const waitingOnTurnPlayer = ['waiting_draw', 'drawing', 'choosing_target', 'waiting_roll'].includes(room.turnState);
  if (cur && cur.connected === false && waitingOnTurnPlayer && now - (cur.offSince || now) > SKIP_TURN_GRACE_MS) {
    stopTurnTimers();
    room.drawnTile = null;
    noticeAll(`Se salta el turno de ${cur.name} (desconectado)`);
    beginTurn(getNextAliveTurnIndex(room.turnIndex));
    hostSync();
    return;
  }
  // Le han lanzado una ficha y no esta: se coloca sola a la derecha
  const pend = room.pendingTiles;
  if (room.turnState === 'placing_received' && pend) {
    const target = room.players.find((p) => p.id === pend.targetId);
    if (target && target.connected === false && now - (target.offSince || now) > SKIP_TURN_GRACE_MS) {
      hostHandlePlaceReceived(target.id, 'right');
    }
  }
}

function clientPresenceTick() {
  if (!appState.joinedConfirmed) return;
  const now = Date.now();
  // El movil estaba dormido o en otra app (los temporizadores se paran): no es que el anfitrion
  // se haya ido, es que no hemos escuchado. Si tomara el relevo con su copia vieja de la sala,
  // la mesa se quedaria con datos antiguos (p. ej. el orden del lobby de antes). Primero escucha.
  const sinceLastTick = now - (lastPresenceTickAt || now);
  lastPresenceTickAt = now;
  if (sinceLastTick > PRESENCE_TICK_MS * 2.5) {
    netState.lastHostMsgAt = now;
    netState.hostDroppedAt = 0;
    return;
  }
  const silence = netState.hostDroppedAt
    ? Math.max(now - netState.lastHostMsgAt, now - netState.hostDroppedAt + (HOST_SILENCE_MS - HOST_DROPPED_GRACE_MS))
    : now - netState.lastHostMsgAt;
  if (silence < HOST_SILENCE_MS) return;
  // Relevo por orden de mesa entre los conectados: el primero espera menos
  const hostId = currentHostId();
  const candidates = appState.room.players.filter((p) => p.id !== hostId && !p.bot && p.connected !== false && !p.spectator);
  const spectators = appState.room.players.filter((p) => p.id !== hostId && !p.bot && p.connected !== false && p.spectator);
  const rank = [...candidates, ...spectators].findIndex((p) => p.id === myClientId);
  if (rank < 0) return;
  if (silence >= HOST_SILENCE_MS + rank * MIGRATION_STEP_MS) becomeHost();
}

// Dos anfitriones a la vez: cede el de relevo mas antiguo (o, empatados, el de id mayor)
// salvo que el otro tenga una copia mas vieja de la sala (rev menor): gana siempre el estado mas reciente,
// para que un movil que despierta con datos antiguos no pise lo que ha cambiado mientras tanto.
export function shouldYieldHostTo(msg) {
  const theirs = msg.type === 'STATE' ? msg.room : { rev: msg.rev, hostEpoch: msg.epoch };
  if (!isPlausibleRoomVersion(theirs, appState.room)) return false;
  if (msg.type === 'STATE' && !sanitizeRoomState(msg.room)) return false;
  const theirRev = msg.type === 'STATE' ? msg.room?.rev || 0 : msg.rev || 0;
  const myRev = appState.room.rev || 0;
  if (theirRev !== myRev) return theirRev > myRev;
  const theirEpoch = msg.type === 'STATE' ? msg.room?.hostEpoch || 0 : msg.epoch || 0;
  const myEpoch = appState.room.hostEpoch || 0;
  if (theirEpoch !== myEpoch) return theirEpoch > myEpoch;
  return String(msg.from) < String(myClientId);
}

export function stepDownAsHost() {
  stopTurnTimers();
  appState.isHost = false;
  network.setHostRole(false);
  appState.joinedConfirmed = true;
  netState.lastHostMsgAt = Date.now();
  netState.hostDroppedAt = 0;
  startClockSync();
  saveSession();
  // Mi copia de la sala es la del anfitrion que cede: pido la buena enseguida
  requestStateSync(true);
  renderCurrentView();
}

export function becomeHost({ resumed = false } = {}) {
  const room = appState.room;
  const oldHostId = currentHostId();
  stopTurnTimers();
  clearPendingSteps();
  clearInterval(pingIntervalTimer);
  clearInterval(joinRetryTimer);
  clearTimeout(joinTimeoutTimer);

  appState.isHost = true;
  appState.joinedConfirmed = true;
  appState.clockOffsetMs = 0;
  // La velocidad viaja en la sala: el anfitrion que vuelve de una copia guardada tambien la aplica
  applyGameSpeed(room.gameSpeed || 1);
  network.setHostRole(true);
  const now = Date.now();
  room.players.forEach((p) => {
    lastSeen.set(p.id, now);
    if (p.id === oldHostId && p.id !== myClientId) {
      p.isHost = false;
      p.connected = false;
      p.offSince = now;
    }
    if (p.id === myClientId) {
      p.isHost = true;
      p.connected = true;
      p.offSince = null;
    }
  });
  // Un relevo sube la "epoca"; el anfitrion que vuelve tras recargar conserva la suya, asi que
  // si mientras tanto otro tomo el relevo (epoca mayor), es el que vuelve quien cede.
  if (!resumed) {
    room.hostEpoch = (room.hostEpoch || 0) + 1;
    // El relevo no es un cambio de la sala: se anuncia con la misma version que tenia, asi si el
    // anfitrion de verdad sigue vivo y ha cambiado algo despues (version mayor), gana el suyo
    room.rev = Math.max(0, (room.rev || 0) - 1);
  }

  recoverTurnState();
  saveSession();
  broadcastState();
  startPresenceLoop();
  // El anfitrion que vuelve tras recargar entra por el lobby: con la partida en marcha, al tablero
  if (room.phase === 'playing' && appState.view !== 'board') {
    wakeLock.enable();
    switchView('board');
  }
  renderCurrentView();
  if (oldHostId && oldHostId !== myClientId) {
    noticeAll(`${appState.myName} es ahora el anfitrión`);
  } else {
    showToast('Has vuelto a tu sala');
  }
}

// El nuevo anfitrion no tiene los temporizadores del anterior: deja el turno en un punto seguro
function recoverTurnState() {
  const room = appState.room;
  if (room.phase !== 'playing') return;
  normalizeBoardIndices();
  const state = room.turnState;
  if (state === 'opening') {
    room.knightGlobalIndex = -1;
    runOpeningSequence();
    return;
  }
  if (room.knightGlobalIndex < 0 || state === 'roulette') {
    const track = buildTrack(room.players);
    const slot = track[Math.floor(Math.random() * track.length)];
    if (slot) triggerHostStep(slot.globalIndex, { appear: true });
    beginTurn(getNextAliveTurnIndex(room.turnIndex));
    return;
  }
  if (['rolling', 'knight_ready', 'moving_knight'].includes(state)) {
    // La tirada se queda a medias: el caballo se queda donde esta y pasa el turno
    finishTurnAfterLanding();
  }
}
