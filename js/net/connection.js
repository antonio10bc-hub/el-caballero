// Crear, unirse, salir y conectar a una sala; sesion guardada y vuelta del anfitrion que recarga.
import { sound } from '../audio.js';
import {
  cleanRoomCodeInput,
  DEFAULT_ROOM_SETTINGS,
  generateRoomCode,
  isValidRoomCode,
  ROOM_CODE_LENGTH,
  sanitizeRoomState,
} from '../rules.js';
import { clearSavedSession, readSavedSession, writeRoomSnapshot, writeSession } from '../session.js';
import { wakeLock } from '../wakeLock.js';
import { SIM_NAME, URL_PARAMS } from '../core/sim.js';
import { applyGameSpeed, clearTimeout, GAME_SPEEDS, realSetTimeout } from '../core/speed.js';
import { appState, els, myClientId, myClientSecret, netState, network, ui } from '../core/state.js';
import { clearPendingSteps, stopTurnTimers } from '../core/timers.js';
import { becomeHost, HEARTBEAT_MS, lastSeen, PRESENCE_TICK_MS, presenceTick } from './presence.js';
import { handleNetworkMessage, hostSecrets } from './protocol.js';
import { broadcastState, makePlayerRecord } from '../host/room.js';
import { renderLobby } from '../ui/lobby.js';
import { closeSettingsMenu, renderCurrentView, setHomeError, showToast, switchView, tryLockLandscape } from '../ui/shell.js';

const FALLBACK_NAMES = ['Caballero', 'Escudero', 'Heraldo', 'Alquimista', 'Bardo', 'Centinela'];
export let joinRetryTimer = null;
export let joinTimeoutTimer = null;
export let pingIntervalTimer = null;
let presenceTimer = null;

function clearSessionTimers() {
  stopTurnTimers();
  clearPendingSteps();
  clearInterval(joinRetryTimer);
  clearTimeout(joinTimeoutTimer);
  clearInterval(pingIntervalTimer);
  clearInterval(presenceTimer);
  presenceTimer = null;
  joinRetryTimer = null;
  joinTimeoutTimer = null;
  pingIntervalTimer = null;
}

// ==================== FLUJO DE CONEXIÓN ====================
function resolvePlayerName() {
  if (SIM_NAME) return SIM_NAME;
  const saved = localStorage.getItem('ec_player_name');
  if (saved) return saved;
  return FALLBACK_NAMES[Math.floor(Math.random() * FALLBACK_NAMES.length)];
}

export function createRoom() {
  sound.unlock();
  sound.playConfirm();
  tryLockLandscape();
  setHomeError('');

  appState.isHost = true;
  lastSeen.clear();
  hostSecrets.clear();
  appState.roomCode = generateRoomCode();
  freshRoomAt = Date.now();
  appState.myName = resolvePlayerName();
  appState.joinedConfirmed = true;
  appState.clockOffsetMs = 0;
  appState.bestRttMs = 0;
  appState.activeKnight = null;
  appState.lastRenderedSeq = -1;

  appState.room = {
    phase: 'lobby',
    animal: 'horse',
    animalVotes: {},
    settings: { ...DEFAULT_ROOM_SETTINGS },
    players: [makePlayerRecord(myClientId, appState.myName, true, 0)],
    direction: 1,
    gameSpeed: 1,
    knightGlobalIndex: 0,
    stepSeq: 0,
    turnIndex: 0,
    turnState: 'waiting_roll',
    lastRoll: null,
    winnerId: null,
  };

  const initialSpeed = Number(URL_PARAMS.get('speed'));
  if (GAME_SPEEDS.includes(initialSpeed)) appState.room.gameSpeed = initialSpeed;
  applyGameSpeed(appState.room.gameSpeed);

  wakeLock.enable();
  openLobbyView();
  connectNetwork();
  saveSession();
}

export function joinRoom() {
  sound.unlock();
  tryLockLandscape();
  setHomeError('');

  const code = cleanRoomCodeInput(els.inputCode.value);
  if (!isValidRoomCode(code)) {
    setHomeError(`Introduce el código de ${ROOM_CODE_LENGTH} letras o números de la sala.`);
    return;
  }

  sound.playConfirm();
  enterRoomAsClient(code, resolvePlayerName());
  saveSession();
}

// Entra (o vuelve) a una sala como jugador; el anfitrion confirma con un STATE
function enterRoomAsClient(code, name, snapshot = null, asHost = false) {
  appState.isHost = asHost;
  appState.roomCode = code;
  appState.myName = name;
  appState.joinedConfirmed = asHost;
  appState.clockOffsetMs = 0;
  appState.bestRttMs = Infinity;
  appState.activeKnight = null;
  appState.lastRenderedSeq = -1;
  appState.room = {
    phase: 'lobby',
    animal: 'horse',
    animalVotes: {},
    players: [],
    direction: 1,
    gameSpeed: 1,
    knightGlobalIndex: 0,
    stepSeq: 0,
    turnIndex: 0,
    turnState: 'waiting_roll',
    lastRoll: null,
    winnerId: null,
  };
  if (snapshot) appState.room = snapshot;
  netState.lastHostMsgAt = Date.now();

  wakeLock.enable();
  openLobbyView();
  connectNetwork();
}

function openLobbyView() {
  els.lobbyRoomCode.textContent = appState.roomCode;
  switchView('lobby');
  renderLobby();
}

export function leaveRoom(reasonToast = '') {
  clearSessionTimers();
  resumingHost = false;
  clearTimeout(hostResumeTimer);
  clearSavedSession();
  network.disconnect();
  wakeLock.disable();
  closeSettingsMenu();
  ui.boardPeanaCanvas = null;
  appState.connected = false;
  appState.joinedConfirmed = false;
  appState.activeKnight = null;
  switchView('home');
  if (reasonToast) showToast(reasonToast);
}

function connectNetwork() {
  clearSessionTimers();

  network.connect({
    roomCode: appState.roomCode,
    clientId: myClientId,
    secret: myClientSecret,
    isHost: appState.isHost,
    onStatus: (status) => {
      appState.connected = status === 'connected';
      if (status === 'error') {
        sound.playError();
        showToast('Error de conexión, reintentando...');
      }
      if (status === 'connected') {
        if (appState.isHost) {
          broadcastState();
        } else {
          if (resumingHost) startHostResume();
          startJoinHandshake();
          startClockSync();
        }
        startPresenceLoop();
      }
    },
    onMessage: handleNetworkMessage,
  });
}

const SWITCH_BROKER_MS = 6000;
let lastSwitchAt = 0;
function startJoinHandshake() {
  lastSwitchAt = Date.now();
  const sendJoin = () => {
    network.sendToHost({
      type: 'JOIN',
      name: appState.myName,
    });
  };

  sendJoin();
  clearInterval(joinRetryTimer);
  joinRetryTimer = setInterval(() => {
    if (!appState.joinedConfirmed) {
      sendJoin();
      // Sin respuesta: quiza el anfitrion solo llega al otro servidor. Se va alternando
      if (Date.now() - lastSwitchAt > SWITCH_BROKER_MS) {
        lastSwitchAt = Date.now();
        network.switchBroker();
      }
    } else {
      clearInterval(joinRetryTimer);
      joinRetryTimer = null;
    }
  }, 1800);

  clearTimeout(joinTimeoutTimer);
  joinTimeoutTimer = realSetTimeout(() => {
    if (!appState.joinedConfirmed && appState.view !== 'home') {
      sound.playError();
      showToast('Aún sin respuesta del anfitrión. Revisa el código.');
    }
  }, 6500);
}

export function startClockSync() {
  const sendPing = () => {
    if (!appState.connected || appState.isHost) return;
    network.sendToHost({ type: 'PING', t0: Date.now() });
  };

  sendPing();
  clearInterval(pingIntervalTimer);
  // El PING sirve tambien de latido: el anfitrion sabe que seguimos en la mesa
  pingIntervalTimer = setInterval(sendPing, HEARTBEAT_MS);
}

export function startPresenceLoop() {
  clearInterval(presenceTimer);
  presenceTimer = setInterval(presenceTick, PRESENCE_TICK_MS);
}

// Al recargar: vuelve a la misma sala. El antiguo anfitrion escucha primero por si otro
// ya ha tomado el relevo; si nadie contesta, recupera la sala desde su copia.
export function saveSession() {
  writeSession({ code: appState.roomCode, isHost: appState.isHost, name: appState.myName, v: URL_PARAMS.get('v') || '' });
}

export function saveRoomSnapshot() {
  writeRoomSnapshot(appState.roomCode, appState.room);
}

// preferCode: sala de un enlace compartido; si es otra, gana el enlace y no se vuelve a la guardada
export function resumeSavedSession({ preferCode = '' } = {}) {
  const saved = readSavedSession();
  if (!saved) return false;
  const { ses, snap } = saved;
  if (!ses || !isValidRoomCode(ses.code) || ses.v !== (URL_PARAMS.get('v') || '')) return false;
  if (preferCode && preferCode !== ses.code) return false;
  const snapshot = snap && snap.code === ses.code && sanitizeRoomState(snap.room) ? snap.room : null;
  const asHost = Boolean(ses.isHost && snapshot);
  if (asHost) {
    // El anfitrion vuelve como oyente con su copia: si otro ha tomado el relevo, se queda de jugador
    resumingHost = true;
    netState.foreignHostHeardAt = 0;
    enterRoomAsClient(ses.code, ses.name || resolvePlayerName(), snapshot, false);
    netState.lastHostMsgAt = 0;
    showToast('Volviendo a tu sala…');
  } else {
    enterRoomAsClient(ses.code, ses.name || resolvePlayerName(), null, false);
    showToast(`Volviendo a la sala ${ses.code}…`);
  }
  return true;
}

// Anfitrion que recarga: avisa a la mesa de que vuelve (los demas esperan en vez de tomar el relevo),
// escucha unos segundos y, si nadie mas hace de anfitrion, recupera la sala desde su copia
const HOST_RESUME_LISTEN_MS = 3000;
let resumingHost = false;
let hostResumeTimer = null;
function startHostResume() {
  network.broadcast({ type: 'HOST_RESUMING' });
  clearTimeout(hostResumeTimer);
  hostResumeTimer = realSetTimeout(() => {
    hostResumeTimer = null;
    if (!resumingHost || appState.view === 'home') return;
    resumingHost = false;
    if (appState.joinedConfirmed || netState.foreignHostHeardAt) {
      // Otro anfitrion contesto: sigo como jugador en su sala
      saveSession();
      return;
    }
    becomeHost({ resumed: true });
  }, HOST_RESUME_LISTEN_MS);
}

// Codigo ocupado: al crear la sala se escucha unos segundos; si contesta otro anfitrion, se cambia
const FRESH_ROOM_PROBE_MS = 8000;
let freshRoomAt = 0;
export function roomCodeLooksTaken() {
  const room = appState.room;
  return room.phase === 'lobby' && room.players.filter((p) => !p.bot).length === 1 && Date.now() - freshRoomAt < FRESH_ROOM_PROBE_MS;
}
export function moveToNewRoomCode() {
  appState.roomCode = generateRoomCode();
  freshRoomAt = Date.now();
  appState.room.rev = 0;
  els.lobbyRoomCode.textContent = appState.roomCode;
  connectNetwork();
  saveSession();
  renderCurrentView();
}
