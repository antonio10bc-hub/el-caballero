// Anfitrion: estado de la sala (opciones, velocidad, votos, nueva ronda, lobby) y difusion del estado.
import * as rules from '../rules.js';
import { sound } from '../audio.js';
import { getAnimalLabel } from '../lowpoly3d.js';
import { buildTrack, MIN_PLAYERS, ROOM_OPTIONS } from '../rules.js';
import { PLAYER_COLORS } from '../ui/colors.js';
import { wakeLock } from '../wakeLock.js';
import { applyGameSpeed, GAME_SPEEDS } from '../core/speed.js';
import { appState, maxLives, myClientId, network, roomSettings, tallyAnimalVotes, ui } from '../core/state.js';
import { clearPendingSteps, stopTurnTimers } from '../core/timers.js';
import { leaveRoom, saveRoomSnapshot } from '../net/connection.js';
import { scheduleBots } from './bots.js';
import { runOpeningSequence } from './opening.js';
import { renderLobby } from '../ui/lobby.js';
import { closeSettingsMenu, renderCurrentView, showToast, switchView, tryLockLandscape } from '../ui/shell.js';

// La velocidad solo la decide el anfitrion
export function setGameSpeed(speed) {
  if (!appState.room || !appState.isHost) return;
  const next = GAME_SPEEDS.includes(Number(speed)) ? Number(speed) : 1;
  appState.room.gameSpeed = next;
  applyGameSpeed(next);
  broadcastState();
  renderCurrentView();
}

export function addTileToPlayer(player, side = 'right', kind = 'normal', fromId = null) {
  const res = rules.addTileToPlayer(appState.room, player, side, kind, fromId);
  // La ficha nueva a la izquierda empuja una posicion al caballo si esta en ese movil
  if (res && res.knightShifted && appState.activeKnight && appState.activeKnight.playerId === player.id && side === 'left') {
    appState.activeKnight.tileIndex += 1;
    appState.activeKnight.globalIndex = appState.room.knightGlobalIndex;
  }
  return Boolean(res);
}

export function setRoomOption(key, value) {
  const opt = ROOM_OPTIONS[key];
  if (!opt || !opt.values.includes(value) || !appState.isHost || appState.room.phase !== 'lobby') return;
  const settings = roomSettings();
  if (settings[key] === value) return;
  settings[key] = value;
  appState.room.settings = settings;
  appState.room.players.forEach((p) => {
    p.lives = settings.lives;
  });
  broadcastState();
  renderLobby();
}

export function voteLobbyAnimal(animalId) {
  // Volver a tocar tu peana votada quita el voto
  if (appState.room.animalVotes?.[myClientId] === animalId) animalId = null;
  if (appState.isHost) {
    if (!appState.room.animalVotes) appState.room.animalVotes = {};
    if (animalId) appState.room.animalVotes[myClientId] = animalId;
    else delete appState.room.animalVotes[myClientId];
    broadcastState();
    renderLobby();
  } else {
    network.sendToHost({ type: 'VOTE_ANIMAL', animal: animalId });
  }
}

// Colores clasicos en pastel: cada jugador de la mesa recibe uno libre al entrar

export function makePlayerRecord(id, name, isHost, seatIdx, color = PLAYER_COLORS[0].id) {
  return {
    id,
    color,
    name: (name || 'Jugador').slice(0, 16),
    tileColors: [seatIdx % 2 === 0 ? 'sand' : 'terracotta'],
    lives: maxLives(),
    ready: true,
    isHost,
  };
}

// ==================== LÓGICA DEL ANFITRIÓN Y TURNOS ====================
export function broadcastState() {
  if (!appState.isHost) return;
  // Version de la sala: sube con cada cambio del anfitrion
  // Solo si el mensaje sale: una version inflada sin enviar ganaria luego a un relevo con datos buenos
  const prevRev = appState.room.rev || 0;
  appState.room.rev = prevRev + 1;
  const sent = network.broadcast({
    type: 'STATE',
    room: appState.room,
  });
  if (!sent) appState.room.rev = prevRev;
  saveRoomSnapshot();
  scheduleBots();
}

export function normalizeBoardIndices() {
  const players = appState.room.players;
  const track = buildTrack(players);
  if (track.length === 0) {
    appState.room.knightGlobalIndex = -1;
    return;
  }
  if (appState.room.knightGlobalIndex < 0 || appState.room.knightGlobalIndex >= track.length) {
    appState.room.knightGlobalIndex = 0;
  }
  if (appState.room.turnIndex >= players.length) {
    appState.room.turnIndex = 0;
  }
  const state = appState.room.turnState;
  const pending = appState.room.pendingTiles;
  if (state === 'placing_received' && (!pending || !players.some((p) => p.id === pending.targetId))) {
    // El receptor se ha ido: el turno sigue con el dado
    appState.room.pendingTiles = null;
    appState.room.drawnTile = null;
    appState.room.turnState = 'waiting_roll';
  } else if (state === 'drawing' || state === 'choosing_target' || state === 'sending') {
    appState.room.turnState = 'waiting_draw';
    appState.room.turnNo = (appState.room.turnNo || 0) + 1;
  }
}

export function startNewRoundAsHost(resolveVotes = false, { briefing = false } = {}) {
  if (!appState.isHost) return;
  // Quien se fue de la partida anterior no vuelve a salir en esta
  appState.room.players = appState.room.players.filter((p) => !(p.quit && p.connected === false));
  if (appState.room.players.length < MIN_PLAYERS) {
    showToast(`Hacen falta ${MIN_PLAYERS} jugadores`);
    if (appState.room.phase === 'playing') returnToLobby();
    return;
  }
  stopTurnTimers();
  clearPendingSteps();

  let wasTie = false;
  if (resolveVotes) {
    const { leaders, totalVotes } = tallyAnimalVotes(appState.room);
    if (totalVotes === 0) {
      appState.room.animal = 'horse';
    } else if (leaders.length === 1) {
      appState.room.animal = leaders[0];
    } else {
      wasTie = true;
      appState.room.animal = leaders[Math.floor(Math.random() * leaders.length)];
    }
  }

  appState.room.players.forEach((p, idx) => {
    p.lives = maxLives();
    p.spectator = false;
    p.out = false;
    delete p.quit;
    p.outAnnounced = false;
    p.tileColors = [idx % 2 === 0 ? 'sand' : 'terracotta'];
    p.tileKinds = ['normal'];
    p.tileFrom = [null];
  });
  appState.room.stats = {};
  appState.room.drawnCount = {};
  appState.room.outOrder = [];
  appState.room.startedAt = Date.now();
  appState.room.endedAt = null;
  appState.room.startTurnNo = (appState.room.turnNo || 0) + 1;

  appState.room.phase = 'playing';
  appState.room.direction = 1;
  appState.room.knightGlobalIndex = -1;
  appState.room.stepSeq += 1;
  appState.room.turnIndex = 0;
  // Desde el lobby: primero la pantalla de "¿listos?" con las reglas; luego la ruleta de quien empieza
  appState.room.turnState = briefing ? 'briefing' : 'opening';
  // Los bots siempre estan listos
  appState.room.readyIds = appState.room.players.filter((p) => p.bot).map((p) => p.id);
  appState.room.drawnTile = null;
  appState.room.turnNo = (appState.room.turnNo || 0) + 1;
  appState.room.lastRoll = null;
  appState.room.winnerId = null;
  appState.room.pendingTiles = null;

  appState.activeKnight = null;
  appState.lastRenderedSeq = appState.room.stepSeq;

  broadcastState();
  if (resolveVotes) {
    const chosen = appState.room.animal;
    network.broadcast({ type: 'ANIMAL_CHOSEN', animal: chosen, wasTie });
    const label = getAnimalLabel(chosen);
    sound.playPeanaChosen(chosen);
    showToast(wasTie ? `Empate sorteado: se juega con ${label}` : `Peana elegida: ${label}`);
  }
  switchView('board');
  renderCurrentView();
  if (!briefing) runOpeningSequence();
}

export function startGameFromLobby() {
  if (!appState.isHost) return;
  sound.unlock();
  if (appState.room.players.length < MIN_PLAYERS) {
    showToast(`Hacen falta ${MIN_PLAYERS} jugadores`);
    return;
  }
  sound.playGameStart();
  tryLockLandscape();
  wakeLock.enable();
  startNewRoundAsHost(true, { briefing: true });
}

export function returnToLobby() {
  closeSettingsMenu();
  if (!appState.isHost) {
    leaveRoom('Has salido de la sala');
    return;
  }
  stopTurnTimers();
  clearPendingSteps();
  ui.boardPeanaCanvas = null;
  appState.room.players = appState.room.players.filter((p) => !(p.quit && p.connected === false));
  appState.room.players.forEach((p) => delete p.quit);
  appState.room.phase = 'lobby';
  appState.room.animalVotes = {};
  appState.room.turnState = 'waiting_roll';
  appState.room.lastRoll = null;
  appState.activeKnight = null;
  broadcastState();
  switchView('lobby');
  renderLobby();
}

export function reorderPlayer(index, delta) {
  if (!appState.isHost) return;
  const target = index + delta;
  if (target < 0 || target >= appState.room.players.length) return;
  const list = appState.room.players;
  [list[index], list[target]] = [list[target], list[index]];
  sound.playReorder();
  broadcastState();
  renderLobby();
}
