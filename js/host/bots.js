// Bots: jugadores sin movil que lleva el anfitrion. Viajan en la sala con bot: true, asi que quien tome
// el relevo los sigue moviendo. Actuan por los mismos manejadores que un jugador.
import { sound } from '../audio.js';
import { chooseSide, chooseTarget, pickBotName } from '../bots.js';
import { MAX_PLAYERS } from '../rules.js';
import { clearTimeout, setTimeout } from '../core/speed.js';
import { appState } from '../core/state.js';
import { renderLobby } from '../ui/lobby.js';
import { pickFreePlayerColor } from '../ui/colors.js';
import { broadcastState, makePlayerRecord, normalizeBoardIndices } from './room.js';
import {
  currentTurnPlayer,
  hostHandleDrawnOk,
  hostHandleDrawTile,
  hostHandlePlaceReceived,
  hostHandleRollDice,
  hostHandleSendTiles,
} from './turn.js';

const canEditLobby = () => appState.isHost && appState.room?.phase === 'lobby';

export function addBot() {
  const players = appState.room?.players;
  if (!canEditLobby() || players.length >= MAX_PLAYERS) return;
  const id = `p_bot${Math.random().toString(36).slice(2, 9)}`;
  const bot = makePlayerRecord(id, pickBotName(players), false, players.length, pickFreePlayerColor(players));
  bot.bot = true;
  players.push(bot);
  sound.playPlayerJoin();
  broadcastState();
  renderLobby();
}

export function removeBot(id) {
  if (!canEditLobby() || !appState.room.players.some((p) => p.id === id && p.bot)) return;
  appState.room.players = appState.room.players.filter((p) => p.id !== id);
  normalizeBoardIndices();
  sound.playPlayerLeave();
  broadcastState();
  renderLobby();
}

// ==================== TURNO DE UN BOT ====================
// Lo que "piensa" antes de cada gesto: da tiempo a leer los avisos en la mesa
const THINK_MS = { waiting_draw: 1200, drawing: 1900, choosing_target: 900, placing_received: 1500, waiting_roll: 1400 };

const ACTIONS = {
  waiting_draw: (room, id) => hostHandleDrawTile(id),
  drawing: (room, id) => hostHandleDrawnOk(id),
  choosing_target: (room, id) => hostHandleSendTiles(id, chooseTarget(room, id, room.drawnTile?.kind || 'normal')),
  placing_received: (room, id) => hostHandlePlaceReceived(id, chooseSide(room, id, room.pendingTiles.kind)),
  waiting_roll: (room, id) => hostHandleRollDice(id),
};

// A que bot espera la mesa ahora mismo (o null)
function waitingBot() {
  const room = appState.room;
  if (!appState.isHost || room?.phase !== 'playing' || !ACTIONS[room.turnState]) return null;
  const actor =
    room.turnState === 'placing_received' ? room.players.find((p) => p.id === room.pendingTiles?.targetId) : currentTurnPlayer();
  return actor?.bot ? { id: actor.id, key: `${appState.roomCode}:${room.turnNo}:${room.turnState}:${actor.id}` } : null;
}

let timer = null;
let timerKey = null;

// Se llama con cada cambio de la sala y con cada latido del anfitrion (por si un gesto no llego a hacerse)
export function scheduleBots() {
  const next = waitingBot();
  if ((next?.key || null) === timerKey) return;
  clearTimeout(timer);
  timerKey = next?.key || null;
  if (!next) return;
  timer = setTimeout(() => {
    timerKey = null;
    if (waitingBot()?.key !== next.key) return;
    ACTIONS[appState.room.turnState](appState.room, next.id);
  }, THINK_MS[appState.room.turnState] * (0.85 + Math.random() * 0.4));
}
