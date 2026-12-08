import { sound } from './audio.js';
import { wakeLock } from './wakeLock.js';
import { RoomNetwork } from './network.js';

// ==================== CONSTANTES ====================
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const FALLBACK_NAMES = ['Caballero', 'Escudero', 'Heraldo', 'Alquimista', 'Bardo', 'Centinela'];
const ACTION_DIE_FACES = ['knight', 'knight', 'tile', 'tile', 'tile', 'tile'];
const INITIAL_LIVES = 3;
const LEAD_TIME_MS = 135;
const MIN_TILES = 1;
const MAX_TILES = 12;

// Posiciones de puntos en matriz 3x3 para cada cara del dado (1 al 6)
const DIE_PIP_MAP = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

// ==================== IDENTIDAD Y UTILIDADES ====================
function getOrCreateClientId() {
  let id = sessionStorage.getItem('ec_client_id');
  if (!id) {
    id = 'p_' + Math.random().toString(36).slice(2, 10);
    sessionStorage.setItem('ec_client_id', id);
  }
  return id;
}

function generateRoomCode() {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)];
  }
  return code;
}

function tryLockLandscape() {
  if (screen.orientation && typeof screen.orientation.lock === 'function') {
    screen.orientation.lock('landscape').catch(() => {});
  }
}

function ensureTileColors(player, seatIndex) {
  if (Array.isArray(player.tileColors) && player.tileColors.length > 0) {
    return player.tileColors;
  }
  const first = seatIndex % 2 === 0 ? 'ivory' : 'emerald';
  player.tileColors = [first];
  return player.tileColors;
}

function buildTrack(players) {
  const track = [];
  players.forEach((p, seatIndex) => {
    const colors = ensureTileColors(p, seatIndex);
    colors.forEach((color, tileIndex) => {
      track.push({
        globalIndex: track.length,
        playerId: p.id,
        seatIndex,
        tileIndex,
        color,
      });
    });
  });
  return track;
}

// ==================== ESTADO DE LA APP ====================
const network = new RoomNetwork();
const myClientId = getOrCreateClientId();

const appState = {
  view: 'home',
  isHost: false,
  roomCode: '',
  myName: '',
  connected: false,
  joinedConfirmed: false,
  clockOffsetMs: 0,
  bestRttMs: Infinity,
  room: {
    phase: 'lobby',
    players: [],
    running: false,
    direction: 1,
    speedMs: 680,
    knightGlobalIndex: 0,
    stepSeq: 0,
    turnIndex: 0,
    turnState: 'waiting_roll',
    lastRoll: null,
    winnerId: null,
  },
  activeKnight: null,
  lastRenderedSeq: -1,
};

let hostLoopTimer = null;
let turnMoveTimer = null;
let rollAnimTimer = null;
let diceHideTimer = null;
let joinRetryTimer = null;
let joinTimeoutTimer = null;
let pingIntervalTimer = null;
let toastTimer = null;
const pendingStepTimers = new Set();

// ==================== REFERENCIAS DOM ====================
const $ = (id) => document.getElementById(id);

const els = {
  toast: $('toast'),
  views: {
    home: $('view-home'),
    lobby: $('view-lobby'),
    board: $('view-board'),
  },
  inputName: $('input-name'),
  inputCode: $('input-code'),
  btnCreate: $('btn-create'),
  btnJoin: $('btn-join'),
  homeError: $('home-error'),
  btnLobbyLeave: $('btn-lobby-leave'),
  lobbyConnStatus: $('lobby-conn-status'),
  lobbyRoomCode: $('lobby-room-code'),
  btnCopyLink: $('btn-copy-link'),
  btnOpenTab: $('btn-open-tab'),
  btnToggleQr: $('btn-toggle-qr'),
  qrContainer: $('qr-container'),
  qrCanvas: $('qr-canvas'),
  lobbyMySeat: $('lobby-my-seat'),
  lobbyMyRole: $('lobby-my-role'),
  lobbyPlayerCount: $('lobby-player-count'),
  lobbyReorderHint: $('lobby-reorder-hint'),
  lobbyPlayerList: $('lobby-player-list'),
  btnReady: $('btn-ready'),
  btnReadyLabel: $('btn-ready-label'),
  btnStartGame: $('btn-start-game'),
  boardSeatPill: $('board-seat-pill'),
  boardPlayerName: $('board-player-name'),
  boardLives: $('board-lives'),
  tableRadar: $('table-radar'),
  btnSettings: $('btn-settings'),
  settingsMenu: $('settings-menu'),
  btnSoundToggle: $('btn-sound-toggle'),
  soundStatusBadge: $('sound-status-badge'),
  btnBackLobby: $('btn-back-lobby'),
  btnBackLobbyLabel: $('btn-back-lobby-label'),
  lobbyConfirmBox: $('lobby-confirm-box'),
  lobbyConfirmText: $('lobby-confirm-text'),
  btnConfirmCancel: $('btn-confirm-cancel'),
  btnConfirmYes: $('btn-confirm-yes'),
  tilesStage: $('tiles-stage'),
  tilesRow: $('tiles-row'),
  btnPlaceLeft: $('btn-place-left'),
  btnPlaceRight: $('btn-place-right'),
  diceTray: $('dice-tray'),
  dieAction: $('die-action'),
  dieActionImg: $('die-action-img'),
  dieActionLabel: $('die-action-label'),
  dieNumber: $('die-number'),
  diceHeadline: $('dice-headline'),
  diceSubline: $('dice-subline'),
  btnRollDice: $('btn-roll-dice'),
  turnStatusPill: $('turn-status-pill'),
  turnStatusText: $('turn-status-text'),
  btnNewRound: $('btn-new-round'),
  testFloatWrap: $('test-float-wrap'),
  testDrawer: $('test-drawer'),
  btnTestToggle: $('btn-test-toggle'),
  btnTestClose: $('btn-test-close'),
  btnPlayPause: $('btn-play-pause'),
  playPauseSvg: $('play-pause-svg'),
  playPauseLabel: $('play-pause-label'),
  btnStepOnce: $('btn-step-once'),
  btnReverse: $('btn-reverse'),
  reverseIconImg: $('reverse-icon-img'),
  reverseLabel: $('reverse-label'),
  speedPills: $('speed-pills'),
  testTileCount: $('test-tile-count'),
  btnTestTileMinus: $('btn-test-tile-minus'),
  btnTestTilePlus: $('btn-test-tile-plus'),
  btnTestResetLives: $('btn-test-reset-lives'),
  knightTemplate: $('knight-template'),
};

// ==================== UTILIDADES UI ====================
function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('toast-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.remove('toast-visible');
  }, 2400);
}

function setHomeError(msg) {
  if (!msg) {
    els.homeError.hidden = true;
    els.homeError.textContent = '';
  } else {
    els.homeError.hidden = false;
    els.homeError.textContent = msg;
  }
}

function switchView(viewName) {
  appState.view = viewName;
  closeSettingsMenu();
  Object.entries(els.views).forEach(([key, node]) => {
    node.classList.toggle('view-active', key === viewName);
  });
  if (viewName === 'board') {
    requestAnimationFrame(updateTileSizing);
  }
}

function updateConnPill(state, text) {
  const pill = els.lobbyConnStatus;
  pill.classList.remove('conn-pill-ok', 'conn-pill-err');
  if (state === 'connected') pill.classList.add('conn-pill-ok');
  if (state === 'error') pill.classList.add('conn-pill-err');
  pill.querySelector('.conn-text').textContent = text;
}

function getRoomShareUrl() {
  const url = new URL(window.location.href);
  url.searchParams.set('sala', appState.roomCode);
  return url.toString();
}

function renderQrCode() {
  if (!appState.roomCode || typeof window.qrcode === 'undefined') return;
  try {
    const qr = window.qrcode(0, 'M');
    qr.addData(getRoomShareUrl());
    qr.make();
    els.qrCanvas.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  } catch (_) {
    els.qrCanvas.textContent = appState.roomCode;
  }
}

function closeSettingsMenu() {
  els.settingsMenu.hidden = true;
  els.lobbyConfirmBox.hidden = true;
  els.btnSettings.setAttribute('aria-expanded', 'false');
}

function renderDieNumberFace(value) {
  const pips = DIE_PIP_MAP[value] || DIE_PIP_MAP[1];
  els.dieNumber.innerHTML = '';
  for (let i = 0; i < 9; i++) {
    const cell = document.createElement('span');
    if (pips.includes(i)) cell.className = 'pip';
    els.dieNumber.appendChild(cell);
  }
}

function renderDieActionFace(face) {
  if (face === 'knight') {
    els.dieActionImg.src = 'assets/knight.png';
    els.dieActionLabel.textContent = 'Caballo';
  } else {
    els.dieActionImg.src = 'assets/icon-rook.png';
    els.dieActionLabel.textContent = 'Casilla';
  }
}

function clearPendingSteps() {
  for (const t of pendingStepTimers) clearTimeout(t);
  pendingStepTimers.clear();
}

function stopHostLoop() {
  if (hostLoopTimer) {
    clearTimeout(hostLoopTimer);
    hostLoopTimer = null;
  }
}

function stopTurnTimers() {
  if (turnMoveTimer) {
    clearTimeout(turnMoveTimer);
    turnMoveTimer = null;
  }
  if (rollAnimTimer) {
    clearInterval(rollAnimTimer);
    rollAnimTimer = null;
  }
  if (diceHideTimer) {
    clearTimeout(diceHideTimer);
    diceHideTimer = null;
  }
}

function clearSessionTimers() {
  stopHostLoop();
  stopTurnTimers();
  clearPendingSteps();
  clearInterval(joinRetryTimer);
  clearTimeout(joinTimeoutTimer);
  clearInterval(pingIntervalTimer);
  joinRetryTimer = null;
  joinTimeoutTimer = null;
  pingIntervalTimer = null;
}

// ==================== AUTOESCALADO DE FILA HORIZONTAL ====================
function updateTileSizing() {
  if (appState.view !== 'board') return;
  const cards = els.tilesRow.querySelectorAll('.tile-card');
  const count = cards.length;
  if (count === 0) return;

  const stageRect = els.tilesStage.getBoundingClientRect();
  const placingActive = !els.btnPlaceLeft.hidden;
  const sideReserve = placingActive ? 168 : 60;
  const availWidth = Math.max(160, stageRect.width - sideReserve);
  const availHeight = Math.max(100, stageRect.height - 20);

  const gap = count > 6 ? 6 : 10;
  els.tilesRow.style.gap = `${gap}px`;

  // Tamaño contenido para que 1 casilla no sea enorme y muchas quepan en 1 fila
  const maxSquare = Math.min(124, Math.floor(availHeight * 0.72));
  const fitByWidth = Math.floor((availWidth - gap * (count - 1)) / count);
  const size = Math.max(42, Math.min(maxSquare, fitByWidth));

  cards.forEach((card) => {
    card.style.width = `${size}px`;
    card.style.height = `${size}px`;
    card.style.borderRadius = `${Math.max(10, Math.round(size * 0.16))}px`;
  });
}

// ==================== FLUJO DE CONEXIÓN ====================
function resolvePlayerName() {
  const typed = els.inputName.value.trim();
  if (typed) {
    localStorage.setItem('ec_player_name', typed);
    return typed;
  }
  const saved = localStorage.getItem('ec_player_name');
  if (saved) return saved;
  return FALLBACK_NAMES[Math.floor(Math.random() * FALLBACK_NAMES.length)];
}

function makePlayerRecord(id, name, isHost, seatIdx) {
  return {
    id,
    name: (name || 'Jugador').slice(0, 16),
    tileColors: [seatIdx % 2 === 0 ? 'ivory' : 'emerald'],
    lives: INITIAL_LIVES,
    ready: isHost,
    isHost,
  };
}

function createRoom() {
  sound.unlock();
  sound.playClick();
  tryLockLandscape();
  setHomeError('');

  appState.isHost = true;
  appState.roomCode = generateRoomCode();
  appState.myName = resolvePlayerName();
  appState.joinedConfirmed = true;
  appState.clockOffsetMs = 0;
  appState.bestRttMs = 0;
  appState.activeKnight = null;
  appState.lastRenderedSeq = -1;

  appState.room = {
    phase: 'lobby',
    players: [makePlayerRecord(myClientId, appState.myName, true, 0)],
    running: false,
    direction: 1,
    speedMs: 680,
    knightGlobalIndex: 0,
    stepSeq: 0,
    turnIndex: 0,
    turnState: 'waiting_roll',
    lastRoll: null,
    winnerId: null,
  };

  wakeLock.enable();
  openLobbyView();
  connectNetwork();
}

function joinRoom() {
  sound.unlock();
  sound.playClick();
  tryLockLandscape();
  setHomeError('');

  const code = els.inputCode.value.trim().toUpperCase();
  if (code.length !== 4) {
    setHomeError('Introduce el código de 4 letras de la sala.');
    return;
  }

  appState.isHost = false;
  appState.roomCode = code;
  appState.myName = resolvePlayerName();
  appState.joinedConfirmed = false;
  appState.clockOffsetMs = 0;
  appState.bestRttMs = Infinity;
  appState.activeKnight = null;
  appState.lastRenderedSeq = -1;
  appState.room = {
    phase: 'lobby',
    players: [],
    running: false,
    direction: 1,
    speedMs: 680,
    knightGlobalIndex: 0,
    stepSeq: 0,
    turnIndex: 0,
    turnState: 'waiting_roll',
    lastRoll: null,
    winnerId: null,
  };

  openLobbyView();
  connectNetwork();
}

function openLobbyView() {
  els.lobbyRoomCode.textContent = appState.roomCode;
  els.qrContainer.hidden = true;
  els.btnToggleQr.textContent = 'QR';
  renderQrCode();
  switchView('lobby');
  renderLobby();
}

function leaveRoom(reasonToast = '') {
  clearSessionTimers();
  network.disconnect();
  wakeLock.disable();
  closeSettingsMenu();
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
    isHost: appState.isHost,
    onStatus: (status, text) => {
      appState.connected = status === 'connected';
      updateConnPill(status, text);

      if (status === 'connected') {
        if (appState.isHost) {
          broadcastState();
        } else {
          startJoinHandshake();
          startClockSync();
        }
      }
    },
    onMessage: handleNetworkMessage,
  });
}

function startJoinHandshake() {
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
    } else {
      clearInterval(joinRetryTimer);
      joinRetryTimer = null;
    }
  }, 1800);

  clearTimeout(joinTimeoutTimer);
  joinTimeoutTimer = setTimeout(() => {
    if (!appState.joinedConfirmed && appState.view !== 'home') {
      showToast('Aún sin respuesta del anfitrión. Revisa el código.');
    }
  }, 6500);
}

function startClockSync() {
  const sendPing = () => {
    if (!appState.connected || appState.isHost) return;
    network.sendToHost({ type: 'PING', t0: Date.now() });
  };

  sendPing();
  clearInterval(pingIntervalTimer);
  pingIntervalTimer = setInterval(sendPing, 9000);
}

// ==================== MENSAJES DE RED ====================
function handleNetworkMessage(msg) {
  if (!msg || !msg.type) return;

  if (appState.isHost) {
    handleHostMessage(msg);
  } else {
    handleClientMessage(msg);
  }
}

function handleHostMessage(msg) {
  switch (msg.type) {
    case 'JOIN': {
      const existing = appState.room.players.find((p) => p.id === msg.from);
      if (existing) {
        existing.name = (msg.name || existing.name).slice(0, 16);
      } else {
        const seatIdx = appState.room.players.length;
        appState.room.players.push(makePlayerRecord(msg.from, msg.name, false, seatIdx));
        showToast(`${msg.name || 'Un jugador'} se ha unido`);
      }
      broadcastState();
      renderCurrentView();
      break;
    }

    case 'READY': {
      const p = appState.room.players.find((pl) => pl.id === msg.from);
      if (p) {
        p.ready = Boolean(msg.ready);
        broadcastState();
        renderCurrentView();
      }
      break;
    }

    case 'ROLL_DICE': {
      hostHandleRollDice(msg.from);
      break;
    }

    case 'PLACE_TILE': {
      hostHandlePlaceTile(msg.from, msg.side);
      break;
    }

    case 'LEAVE': {
      const idx = appState.room.players.findIndex((pl) => pl.id === msg.from);
      if (idx !== -1 && !appState.room.players[idx].isHost) {
        const leftName = appState.room.players[idx].name;
        appState.room.players.splice(idx, 1);
        normalizeBoardIndices();
        showToast(`${leftName} ha salido de la mesa`);
        broadcastState();
        renderCurrentView();
      }
      break;
    }

    case 'PING': {
      if (msg.from) {
        network.sendToClient(msg.from, {
          type: 'PONG',
          t0: msg.t0,
          serverNow: Date.now(),
        });
      }
      break;
    }
  }
}

function handleClientMessage(msg) {
  switch (msg.type) {
    case 'STATE': {
      if (!msg.room) return;
      appState.room = msg.room;
      const amInRoom = appState.room.players.some((p) => p.id === myClientId);

      if (amInRoom && !appState.joinedConfirmed) {
        appState.joinedConfirmed = true;
        clearInterval(joinRetryTimer);
        clearTimeout(joinTimeoutTimer);
        showToast(`Conectado a la sala ${appState.roomCode}`);
      } else if (!amInRoom) {
        network.sendToHost({ type: 'JOIN', name: appState.myName });
      }

      if (appState.room.phase === 'playing' && appState.view !== 'board') {
        wakeLock.enable();
        switchView('board');
      } else if (appState.room.phase === 'lobby' && appState.view !== 'lobby') {
        clearPendingSteps();
        stopTurnTimers();
        appState.activeKnight = null;
        switchView('lobby');
      }

      if (appState.room.phase === 'playing' && appState.room.knightGlobalIndex >= 0 && pendingStepTimers.size === 0) {
        const track = buildTrack(appState.room.players);
        const slot = track[appState.room.knightGlobalIndex];
        if (slot) {
          appState.activeKnight = {
            playerId: slot.playerId,
            tileIndex: slot.tileIndex,
            globalIndex: slot.globalIndex,
            seq: appState.room.stepSeq,
          };
        }
      }

      renderCurrentView();
      break;
    }

    case 'STEP': {
      scheduleStepLanding(msg);
      break;
    }

    case 'DICE_ROLL': {
      playDiceRollAnimation(msg);
      break;
    }

    case 'KNIGHT_IMPACT': {
      handleKnightImpactEvent(msg);
      break;
    }

    case 'TILE_BUILT': {
      sound.playTileBuild();
      if (msg.playerName) {
        showToast(`${msg.playerName} añade una casilla (${msg.side === 'left' ? 'izquierda' : 'derecha'})`);
      }
      break;
    }

    case 'PONG': {
      const now = Date.now();
      const rtt = Math.max(0, now - msg.t0);
      const estimatedOffset = msg.serverNow + rtt / 2 - now;
      if (rtt <= appState.bestRttMs + 20 || appState.bestRttMs === Infinity) {
        appState.bestRttMs = Math.min(appState.bestRttMs, rtt);
        appState.clockOffsetMs =
          appState.clockOffsetMs === 0
            ? estimatedOffset
            : appState.clockOffsetMs * 0.7 + estimatedOffset * 0.3;
      }
      break;
    }

    case 'HOST_CLOSED': {
      leaveRoom('El anfitrión cerró la sala');
      break;
    }
  }
}

// ==================== LÓGICA DEL ANFITRIÓN Y TURNOS ====================
function broadcastState() {
  if (!appState.isHost) return;
  network.broadcast({
    type: 'STATE',
    room: appState.room,
  });
}

function normalizeBoardIndices() {
  const players = appState.room.players;
  const track = buildTrack(players);
  if (track.length === 0) {
    appState.room.knightGlobalIndex = -1;
    appState.room.running = false;
    stopHostLoop();
    return;
  }
  if (appState.room.knightGlobalIndex < 0 || appState.room.knightGlobalIndex >= track.length) {
    appState.room.knightGlobalIndex = 0;
  }
  if (appState.room.turnIndex >= players.length) {
    appState.room.turnIndex = 0;
  }
  if (appState.room.turnState === 'placing_tile') {
    appState.room.turnState = 'waiting_roll';
  }
}

function getNextAliveTurnIndex(fromIndex) {
  const players = appState.room.players;
  if (players.length === 0) return 0;
  for (let offset = 1; offset <= players.length; offset++) {
    const candidate = (fromIndex + offset) % players.length;
    if (players[candidate].lives > 0) return candidate;
  }
  return 0;
}

function startNewRoundAsHost() {
  if (!appState.isHost) return;
  stopHostLoop();
  stopTurnTimers();
  clearPendingSteps();

  appState.room.players.forEach((p, idx) => {
    p.lives = INITIAL_LIVES;
    p.tileColors = [idx % 2 === 0 ? 'ivory' : 'emerald'];
  });

  appState.room.phase = 'playing';
  appState.room.running = false;
  appState.room.knightGlobalIndex = 0;
  appState.room.stepSeq += 1;
  appState.room.turnIndex = 0;
  appState.room.turnState = 'waiting_roll';
  appState.room.lastRoll = null;
  appState.room.winnerId = null;

  const track = buildTrack(appState.room.players);
  const firstSlot = track[0];
  appState.activeKnight = firstSlot
    ? {
        playerId: firstSlot.playerId,
        tileIndex: firstSlot.tileIndex,
        globalIndex: 0,
        seq: appState.room.stepSeq,
      }
    : null;
  appState.lastRenderedSeq = appState.room.stepSeq;

  broadcastState();
  switchView('board');
  renderBoard();
}

function startGameFromLobby() {
  if (!appState.isHost) return;
  sound.unlock();
  sound.playClick();
  tryLockLandscape();
  wakeLock.enable();
  startNewRoundAsHost();
}

function returnToLobby() {
  closeSettingsMenu();
  if (!appState.isHost) {
    leaveRoom('Has salido de la sala');
    return;
  }
  stopHostLoop();
  stopTurnTimers();
  clearPendingSteps();
  appState.room.phase = 'lobby';
  appState.room.running = false;
  appState.room.turnState = 'waiting_roll';
  appState.room.lastRoll = null;
  appState.activeKnight = null;
  broadcastState();
  switchView('lobby');
  renderLobby();
}

function reorderPlayer(index, delta) {
  if (!appState.isHost) return;
  const target = index + delta;
  if (target < 0 || target >= appState.room.players.length) return;
  const list = appState.room.players;
  [list[index], list[target]] = [list[target], list[index]];
  sound.playClick();
  broadcastState();
  renderLobby();
}

// Tirada autoritativa de los 2 dados (Dado 1: 2 Caballo / 4 Casilla, Dado 2: 1..6)
function hostHandleRollDice(requesterId) {
  if (!appState.isHost || appState.room.phase !== 'playing') return;
  if (appState.room.turnState !== 'waiting_roll') return;

  const currentPlayer = appState.room.players[appState.room.turnIndex];
  if (!currentPlayer || currentPlayer.id !== requesterId) return;

  // Si estaba activo el trote automático del menú Test, lo pausamos
  if (appState.room.running) {
    appState.room.running = false;
    stopHostLoop();
  }

  const actionFace = ACTION_DIE_FACES[Math.floor(Math.random() * ACTION_DIE_FACES.length)];
  const numberValue = Math.floor(Math.random() * 6) + 1;

  appState.room.turnState = 'rolling';
  appState.room.lastRoll = {
    playerId: currentPlayer.id,
    playerName: currentPlayer.name,
    actionFace,
    numberValue,
  };

  broadcastState();
  renderBoard();

  const rollEvent = {
    type: 'DICE_ROLL',
    playerId: currentPlayer.id,
    playerName: currentPlayer.name,
    actionFace,
    numberValue,
  };
  network.broadcast(rollEvent);
  playDiceRollAnimation(rollEvent);

  // Tras 950ms de animación de dados, ejecutamos el resultado
  turnMoveTimer = setTimeout(() => {
    if (appState.room.phase !== 'playing') return;
    if (actionFace === 'knight') {
      appState.room.turnState = 'moving_knight';
      broadcastState();
      renderBoard();
      runKnightHopSequence(numberValue);
    } else {
      appState.room.turnState = 'placing_tile';
      broadcastState();
      renderBoard();
    }
  }, 1050);
}

function runKnightHopSequence(remainingSteps) {
  if (!appState.isHost || appState.room.phase !== 'playing') return;

  if (remainingSteps <= 0) {
    // El caballo terminó su recorrido: aplicar impacto de vida
    const track = buildTrack(appState.room.players);
    const landed = track[appState.room.knightGlobalIndex];
    if (landed) {
      const victim = appState.room.players.find((p) => p.id === landed.playerId);
      if (victim && victim.lives > 0) {
        victim.lives = Math.max(0, victim.lives - 1);
        const impactMsg = {
          type: 'KNIGHT_IMPACT',
          victimId: victim.id,
          victimName: victim.name,
          tileIndex: landed.tileIndex,
          remainingLives: victim.lives,
        };
        network.broadcast(impactMsg);
        handleKnightImpactEvent(impactMsg);
      }
    }

    // Comprobar si hay ganador (en partidas de 2 o más jugadores)
    const alivePlayers = appState.room.players.filter((p) => p.lives > 0);
    if (appState.room.players.length > 1 && alivePlayers.length <= 1) {
      appState.room.turnState = 'finished';
      appState.room.winnerId = alivePlayers[0]?.id || null;
      broadcastState();
      renderBoard();
      return;
    }

    // Pasar al siguiente turno tras una pausa breve para leer el impacto
    turnMoveTimer = setTimeout(() => {
      if (appState.room.phase !== 'playing') return;
      appState.room.turnIndex = getNextAliveTurnIndex(appState.room.turnIndex);
      appState.room.turnState = 'waiting_roll';
      broadcastState();
      renderBoard();
    }, 900);
    return;
  }

  triggerHostStep();
  const hopInterval = Math.min(520, Math.max(260, appState.room.speedMs));
  turnMoveTimer = setTimeout(() => {
    runKnightHopSequence(remainingSteps - 1);
  }, hopInterval);
}

function hostHandlePlaceTile(requesterId, side) {
  if (!appState.isHost || appState.room.phase !== 'playing') return;
  if (appState.room.turnState !== 'placing_tile') return;

  const currentPlayer = appState.room.players[appState.room.turnIndex];
  if (!currentPlayer || currentPlayer.id !== requesterId) return;

  addTileToPlayer(currentPlayer, side === 'left' ? 'left' : 'right');

  const builtMsg = {
    type: 'TILE_BUILT',
    playerId: currentPlayer.id,
    playerName: currentPlayer.name,
    side: side === 'left' ? 'left' : 'right',
  };
  network.broadcast(builtMsg);
  sound.playTileBuild();

  appState.room.turnIndex = getNextAliveTurnIndex(appState.room.turnIndex);
  appState.room.turnState = 'waiting_roll';
  broadcastState();
  renderBoard();
}

function addTileToPlayer(player, side = 'right') {
  const seatIdx = appState.room.players.findIndex((p) => p.id === player.id);
  const colors = ensureTileColors(player, seatIdx);
  if (colors.length >= MAX_TILES) return false;

  // Calcular índice global inicial de este jugador antes de insertar
  let playerStartGlobal = 0;
  for (let i = 0; i < seatIdx; i++) {
    playerStartGlobal += ensureTileColors(appState.room.players[i], i).length;
  }

  if (side === 'left') {
    const nextColor = colors[0] === 'ivory' ? 'emerald' : 'ivory';
    colors.unshift(nextColor);
    // Desplazar índice del caballo si estaba en o después de este jugador para no moverlo de casilla
    if (appState.room.knightGlobalIndex >= playerStartGlobal) {
      appState.room.knightGlobalIndex += 1;
      if (appState.activeKnight && appState.activeKnight.playerId === player.id) {
        appState.activeKnight.tileIndex += 1;
      }
    }
  } else {
    const nextColor = colors[colors.length - 1] === 'ivory' ? 'emerald' : 'ivory';
    colors.push(nextColor);
    // Si el caballo estaba en un jugador posterior, desplazar su índice global
    const playerEndBefore = playerStartGlobal + colors.length - 1;
    if (appState.room.knightGlobalIndex >= playerEndBefore) {
      appState.room.knightGlobalIndex += 1;
    }
  }
  return true;
}

function removeTileFromPlayer(player) {
  const seatIdx = appState.room.players.findIndex((p) => p.id === player.id);
  const colors = ensureTileColors(player, seatIdx);
  if (colors.length <= MIN_TILES) return false;
  colors.pop();
  normalizeBoardIndices();
  return true;
}

// ==================== CONTROLES DE TESTEO DEL ANFITRIÓN ====================
function setHostRunning(running) {
  if (!appState.isHost) return;
  appState.room.running = running;
  stopHostLoop();
  broadcastState();
  renderTestDrawer();

  if (running) {
    triggerHostStep();
    scheduleNextHostTick();
  }
}

function scheduleNextHostTick() {
  stopHostLoop();
  if (!appState.isHost || !appState.room.running || appState.room.phase !== 'playing') return;
  hostLoopTimer = setTimeout(() => {
    if (!appState.room.running || appState.room.phase !== 'playing') return;
    triggerHostStep();
    scheduleNextHostTick();
  }, appState.room.speedMs);
}

function triggerHostStep() {
  if (!appState.isHost) return;
  const track = buildTrack(appState.room.players);
  if (track.length === 0) return;

  let nextGlobal;
  if (appState.room.knightGlobalIndex < 0) {
    nextGlobal = 0;
  } else {
    nextGlobal = (appState.room.knightGlobalIndex + appState.room.direction + track.length) % track.length;
  }

  const slot = track[nextGlobal];
  appState.room.knightGlobalIndex = nextGlobal;
  appState.room.stepSeq += 1;

  const stepPayload = {
    type: 'STEP',
    seq: appState.room.stepSeq,
    globalIndex: slot.globalIndex,
    playerId: slot.playerId,
    tileIndex: slot.tileIndex,
    direction: appState.room.direction,
    speedMs: appState.room.speedMs,
    executeAt: Date.now() + LEAD_TIME_MS,
  };

  network.broadcast(stepPayload);
  scheduleStepLanding(stepPayload);
}

// ==================== ANIMACIONES SINCRONIZADAS ====================
function playDiceRollAnimation(rollEvent) {
  if (rollAnimTimer) clearInterval(rollAnimTimer);
  if (diceHideTimer) clearTimeout(diceHideTimer);

  els.diceTray.hidden = false;
  els.dieAction.classList.add('die-rolling');
  els.dieNumber.classList.add('die-rolling');
  els.diceHeadline.textContent = `${rollEvent.playerName} tira los dados...`;
  els.diceSubline.textContent = '';

  sound.playDiceRoll();

  let tick = 0;
  rollAnimTimer = setInterval(() => {
    tick += 1;
    renderDieActionFace(tick % 2 === 0 ? 'knight' : 'tile');
    renderDieNumberFace(((tick * 3) % 6) + 1);
  }, 85);

  setTimeout(() => {
    if (rollAnimTimer) {
      clearInterval(rollAnimTimer);
      rollAnimTimer = null;
    }
    els.dieAction.classList.remove('die-rolling');
    els.dieNumber.classList.remove('die-rolling');
    renderDieActionFace(rollEvent.actionFace);
    renderDieNumberFace(rollEvent.numberValue);

    if (rollEvent.actionFace === 'knight') {
      els.diceHeadline.textContent = `Caballo · Avanza ${rollEvent.numberValue}`;
      els.diceSubline.textContent = 'Cuidado donde aterriza';
    } else {
      els.diceHeadline.textContent = `Casilla · Dado ${rollEvent.numberValue}`;
      els.diceSubline.textContent =
        rollEvent.playerId === myClientId
          ? 'Elige añadir a izquierda o derecha'
          : `${rollEvent.playerName} coloca una casilla`;
    }
  }, 860);
}

function handleKnightImpactEvent(impactMsg) {
  sound.playHit();
  if (impactMsg.victimId === myClientId) {
    sound.vibrate(90);
    const card = els.tilesRow.querySelector(`.tile-card[data-tile-index="${impactMsg.tileIndex}"]`);
    if (card) {
      card.classList.remove('tile-hit-flash');
      void card.offsetWidth;
      card.classList.add('tile-hit-flash');
    }
  }
  showToast(
    impactMsg.remainingLives > 0
      ? `Impacto: ${impactMsg.victimName} pierde 1 vida`
      : `${impactMsg.victimName} se queda sin vidas`
  );
  renderBoard();
}

function scheduleStepLanding(stepMsg) {
  const localExecuteAt = stepMsg.executeAt - appState.clockOffsetMs;
  const delay = Math.max(0, Math.min(800, localExecuteAt - Date.now()));

  const timer = setTimeout(() => {
    pendingStepTimers.delete(timer);
    if (appState.view !== 'board') return;
    if (stepMsg.seq <= appState.lastRenderedSeq) return;

    appState.lastRenderedSeq = stepMsg.seq;
    appState.room.direction = stepMsg.direction;
    appState.activeKnight = {
      playerId: stepMsg.playerId,
      tileIndex: stepMsg.tileIndex,
      globalIndex: stepMsg.globalIndex,
      seq: stepMsg.seq,
    };

    applyKnightLandingVisuals();
  }, delay);

  pendingStepTimers.add(timer);
}

function applyKnightLandingVisuals() {
  const knight = appState.activeKnight;
  if (!knight) return;

  const isOnMyPhone = knight.playerId === myClientId;

  els.tilesStage.classList.toggle('tiles-stage-reverse', appState.room.direction === -1);
  els.tilesStage.classList.toggle('tiles-stage-has-knight', isOnMyPhone);

  const medallions = els.tableRadar.querySelectorAll('.radar-medallion');
  medallions.forEach((node) => {
    node.classList.toggle('radar-medallion-active', node.dataset.playerId === knight.playerId);
  });

  const tileCards = els.tilesRow.querySelectorAll('.tile-card');
  tileCards.forEach((card) => {
    const idx = Number(card.dataset.tileIndex);
    const shouldHaveKnight = isOnMyPhone && idx === knight.tileIndex;

    const existingPiece = card.querySelector('.knight-piece');
    if (existingPiece) existingPiece.remove();

    if (shouldHaveKnight) {
      card.classList.remove('tile-active');
      void card.offsetWidth;
      card.classList.add('tile-active');
      const pieceFrag = els.knightTemplate.content.cloneNode(true);
      card.appendChild(pieceFrag);
    } else {
      card.classList.remove('tile-active');
    }
  });

  if (isOnMyPhone) {
    sound.playHoof(knight.seq);
    sound.vibrate(24);
  }
}

// ==================== RENDERIZADO ====================
function renderCurrentView() {
  if (appState.view === 'lobby') renderLobby();
  if (appState.view === 'board') renderBoard();
}

function renderLobby() {
  const players = appState.room.players;
  const myIndex = players.findIndex((p) => p.id === myClientId);
  const me = myIndex >= 0 ? players[myIndex] : null;

  els.lobbyMySeat.textContent = myIndex >= 0 ? `#${myIndex + 1}` : '#';
  els.lobbyMyRole.textContent = appState.isHost
    ? 'Anfitrión · Tu puesto en el círculo'
    : 'Tu puesto en el círculo';

  els.lobbyPlayerCount.textContent = String(players.length);
  els.lobbyReorderHint.hidden = !(appState.isHost && players.length > 1);

  els.lobbyPlayerList.innerHTML = '';
  if (players.length === 0) {
    const li = document.createElement('li');
    li.className = 'player-row';
    li.innerHTML = `<span class="player-tags">Esperando respuesta de la sala ${appState.roomCode}...</span>`;
    els.lobbyPlayerList.appendChild(li);
  } else {
    players.forEach((p, idx) => {
      const li = document.createElement('li');
      li.className = `player-row ${p.id === myClientId ? 'player-row-me' : ''}`;

      const left = document.createElement('div');
      left.className = 'player-left';

      const seatNum = document.createElement('span');
      seatNum.className = 'player-seat-num';
      seatNum.textContent = String(idx + 1);

      const nameWrap = document.createElement('div');
      nameWrap.className = 'player-name-wrap';

      const nameEl = document.createElement('div');
      nameEl.className = 'player-name';
      if (p.isHost) {
        const crown = document.createElement('img');
        crown.src = 'assets/icon-crown.png';
        crown.alt = '';
        crown.className = 'host-crown-mini';
        nameEl.appendChild(crown);
      }
      const nameSpan = document.createElement('span');
      nameSpan.textContent = p.name + (p.id === myClientId ? ' (tú)' : '');
      nameEl.appendChild(nameSpan);

      const tagsEl = document.createElement('div');
      tagsEl.className = 'player-tags';
      tagsEl.textContent = p.isHost ? 'Anfitrión' : 'Jugador';

      nameWrap.append(nameEl, tagsEl);
      left.append(seatNum, nameWrap);

      const right = document.createElement('div');
      right.className = 'player-right';

      const status = document.createElement('span');
      status.className = `status-tag ${p.ready ? 'status-tag-ready' : ''}`;
      status.textContent = p.ready ? 'Listo' : 'Esperando';
      right.appendChild(status);

      if (appState.isHost && players.length > 1) {
        const upBtn = document.createElement('button');
        upBtn.className = 'reorder-btn';
        upBtn.setAttribute('aria-label', 'Subir puesto');
        upBtn.innerHTML = '<svg class="ui-svg-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 15l-6-6-6 6"/></svg>';
        upBtn.disabled = idx === 0;
        upBtn.addEventListener('click', () => reorderPlayer(idx, -1));

        const downBtn = document.createElement('button');
        downBtn.className = 'reorder-btn';
        downBtn.setAttribute('aria-label', 'Bajar puesto');
        downBtn.innerHTML = '<svg class="ui-svg-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
        downBtn.disabled = idx === players.length - 1;
        downBtn.addEventListener('click', () => reorderPlayer(idx, 1));

        right.append(upBtn, downBtn);
      }

      li.append(left, right);
      els.lobbyPlayerList.appendChild(li);
    });
  }

  const isReady = Boolean(me?.ready);
  els.btnReady.classList.toggle('btn-ready-done', isReady);
  els.btnReadyLabel.textContent = isReady
    ? 'Listo · Sonido activo'
    : 'Estoy listo (activar sonido)';

  els.btnStartGame.hidden = !appState.isHost;
  els.btnStartGame.disabled = players.length === 0;
}

function renderBoard() {
  const players = appState.room.players;
  const myIndex = players.findIndex((p) => p.id === myClientId);
  const me =
    myIndex >= 0
      ? players[myIndex]
      : { tileColors: ['ivory'], lives: INITIAL_LIVES, name: appState.myName };
  const myColors = ensureTileColors(me, Math.max(0, myIndex));
  const track = buildTrack(players);
  const turnPlayer = players[appState.room.turnIndex] || null;
  const isMyTurn = Boolean(turnPlayer && turnPlayer.id === myClientId);

  // HUD Izquierda: puesto, nombre y vidas reales
  els.boardSeatPill.textContent = myIndex >= 0 ? `#${myIndex + 1}` : '#';
  els.boardPlayerName.textContent = me.name;

  els.boardLives.innerHTML = '';
  const currentLives = typeof me.lives === 'number' ? me.lives : INITIAL_LIVES;
  for (let i = 0; i < INITIAL_LIVES; i++) {
    const img = document.createElement('img');
    img.src = 'assets/icon-shield.png';
    img.alt = i < currentLives ? 'Vida activa' : 'Vida perdida';
    img.className = `shield-icon ${i >= currentLives ? 'shield-lost' : ''}`;
    els.boardLives.appendChild(img);
  }

  // Etiqueta de salida dentro de Ajustes
  els.btnBackLobbyLabel.textContent = appState.isHost ? 'Volver al lobby' : 'Salir de la sala';
  els.lobbyConfirmText.textContent = appState.isHost
    ? '¿Seguro que quieres volver al lobby con toda la mesa?'
    : '¿Seguro que quieres salir de la partida?';

  // Medallones compactos de la mesa en el centro de la barra superior
  els.tableRadar.innerHTML = '';
  players.forEach((p, idx) => {
    const pColors = ensureTileColors(p, idx);
    const node = document.createElement('div');
    node.className = 'radar-medallion';
    node.dataset.playerId = p.id;
    if (turnPlayer && turnPlayer.id === p.id && appState.room.turnState !== 'finished') {
      node.classList.add('radar-medallion-turn');
    }
    if (appState.activeKnight?.playerId === p.id) {
      node.classList.add('radar-medallion-active');
    }
    if (p.lives <= 0) {
      node.classList.add('radar-medallion-dead');
    }

    const num = document.createElement('span');
    num.textContent = String(idx + 1);
    const sub = document.createElement('span');
    sub.className = 'radar-tile-dots';
    sub.textContent = `${pColors.length}c`;

    node.append(num, sub);
    els.tableRadar.appendChild(node);
  });

  // Calcular posición global de mis casillas
  let myGlobalStart = 0;
  for (let i = 0; i < myIndex; i++) {
    myGlobalStart += ensureTileColors(players[i], i).length;
  }

  // Renderizar fila única horizontal centrada
  els.tilesRow.innerHTML = '';
  myColors.forEach((color, t) => {
    const globalPos = myGlobalStart + t;
    const card = document.createElement('div');
    card.className = `tile-card ${color === 'ivory' ? 'tile-ivory' : 'tile-emerald'}`;
    card.dataset.tileIndex = String(t);

    const globalBadge = document.createElement('span');
    globalBadge.className = 'tile-global-badge';
    globalBadge.textContent = `${globalPos + 1}/${track.length}`;

    card.appendChild(globalBadge);
    els.tilesRow.appendChild(card);
  });

  // Botones para añadir casilla a izquierda o derecha cuando te salió Casilla
  const showPlacement = isMyTurn && appState.room.turnState === 'placing_tile';
  els.btnPlaceLeft.hidden = !showPlacement;
  els.btnPlaceRight.hidden = !showPlacement;

  els.tilesStage.classList.toggle('tiles-stage-reverse', appState.room.direction === -1);

  if (appState.activeKnight) {
    const isOnMyPhone = appState.activeKnight.playerId === myClientId;
    els.tilesStage.classList.toggle('tiles-stage-has-knight', isOnMyPhone);
    if (isOnMyPhone) {
      const targetCard = els.tilesRow.querySelector(
        `.tile-card[data-tile-index="${appState.activeKnight.tileIndex}"]`
      );
      if (targetCard) {
        targetCard.classList.add('tile-active');
        targetCard.appendChild(els.knightTemplate.content.cloneNode(true));
      }
    }
  }

  // Barra inferior de turnos y dados
  renderTurnDock(turnPlayer, isMyTurn);

  // Panel flotante de Test (solo anfitrión)
  renderTestDrawer();

  // Ajustar tamaño compacto de las casillas a la fila única horizontal
  requestAnimationFrame(updateTileSizing);
}

function renderTurnDock(turnPlayer, isMyTurn) {
  const state = appState.room.turnState;
  const roll = appState.room.lastRoll;

  els.btnRollDice.hidden = true;
  els.turnStatusPill.hidden = true;
  els.btnNewRound.hidden = true;

  if (state === 'finished') {
    const winner = appState.room.players.find((p) => p.id === appState.room.winnerId);
    els.diceTray.hidden = true;
    els.turnStatusPill.hidden = false;
    els.turnStatusText.textContent = winner
      ? `Victoria de ${winner.name}`
      : 'Fin de la partida';
    els.btnNewRound.hidden = !appState.isHost;
    return;
  }

  if (state === 'waiting_roll') {
    els.diceTray.hidden = true;
    if (isMyTurn) {
      els.btnRollDice.hidden = false;
    } else if (turnPlayer) {
      els.turnStatusPill.hidden = false;
      els.turnStatusText.textContent = `Turno de ${turnPlayer.name}...`;
    }
    return;
  }

  if (state === 'rolling' || state === 'moving_knight' || state === 'placing_tile') {
    if (roll) {
      els.diceTray.hidden = false;
      if (!rollAnimTimer) {
        renderDieActionFace(roll.actionFace);
        renderDieNumberFace(roll.numberValue);
        if (roll.actionFace === 'knight') {
          els.diceHeadline.textContent = `Caballo · Avanza ${roll.numberValue}`;
          els.diceSubline.textContent = 'Saltando por la mesa...';
        } else {
          els.diceHeadline.textContent = `Casilla · Dado ${roll.numberValue}`;
          els.diceSubline.textContent = isMyTurn
            ? 'Pulsa + Izq o Der + junto a tus casillas'
            : `${roll.playerName} está colocando su casilla`;
        }
      }
    }
  }
}

function renderTestDrawer() {
  els.testFloatWrap.hidden = !appState.isHost;
  if (!appState.isHost) return;

  const me = appState.room.players.find((p) => p.id === myClientId);
  const myCount = me ? ensureTileColors(me, 0).length : 1;
  els.testTileCount.textContent = String(myCount);
  els.btnTestTileMinus.disabled = myCount <= MIN_TILES;
  els.btnTestTilePlus.disabled = myCount >= MAX_TILES;

  els.playPauseLabel.textContent = appState.room.running ? 'Pausar' : 'Arrancar';
  els.playPauseSvg.innerHTML = appState.room.running
    ? '<rect x="5" y="4" width="5" height="16" rx="1.5"/><rect x="14" y="4" width="5" height="16" rx="1.5"/>'
    : '<polygon points="6 4 20 12 6 20 6 4"/>';

  els.btnStepOnce.disabled = appState.room.running;
  els.reverseLabel.textContent = appState.room.direction === 1 ? 'Horario' : 'Inverso';
  els.reverseIconImg.style.transform = appState.room.direction === 1 ? 'scaleX(1)' : 'scaleX(-1)';

  els.speedPills.querySelectorAll('.speed-pill').forEach((btn) => {
    btn.classList.toggle('speed-pill-active', Number(btn.dataset.ms) === appState.room.speedMs);
  });
}

// ==================== EVENTOS DE USUARIO ====================
function bindEvents() {
  // Home
  els.btnCreate.addEventListener('click', createRoom);
  els.btnJoin.addEventListener('click', joinRoom);
  els.inputCode.addEventListener('input', () => {
    els.inputCode.value = els.inputCode.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    setHomeError('');
  });
  els.inputCode.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinRoom();
  });

  // Lobby
  els.btnLobbyLeave.addEventListener('click', () => leaveRoom());

  els.btnCopyLink.addEventListener('click', async () => {
    sound.playClick();
    const url = getRoomShareUrl();
    try {
      await navigator.clipboard.writeText(url);
      showToast('Enlace copiado');
    } catch (_) {
      showToast(`Código: ${appState.roomCode}`);
    }
  });

  els.btnOpenTab.addEventListener('click', () => {
    sound.playClick();
    window.open(getRoomShareUrl(), '_blank');
  });

  els.btnToggleQr.addEventListener('click', () => {
    sound.playClick();
    const willShow = els.qrContainer.hidden;
    els.qrContainer.hidden = !willShow;
    els.btnToggleQr.textContent = willShow ? 'Ocultar QR' : 'QR';
    if (willShow) renderQrCode();
  });

  els.btnReady.addEventListener('click', () => {
    sound.unlock();
    sound.playHoof(0);
    tryLockLandscape();
    wakeLock.enable();

    const me = appState.room.players.find((p) => p.id === myClientId);
    const nextReady = !me?.ready;

    if (appState.isHost && me) {
      me.ready = nextReady;
      broadcastState();
      renderLobby();
    } else {
      network.sendToHost({ type: 'READY', ready: nextReady });
    }
  });

  els.btnStartGame.addEventListener('click', startGameFromLobby);

  // Ajustes (Tuerca + desplegable + doble confirmación)
  els.btnSettings.addEventListener('click', (e) => {
    e.stopPropagation();
    sound.unlock();
    sound.playClick();
    const willOpen = els.settingsMenu.hidden;
    els.settingsMenu.hidden = !willOpen;
    els.lobbyConfirmBox.hidden = true;
    els.btnSettings.setAttribute('aria-expanded', String(willOpen));
  });

  els.settingsMenu.addEventListener('click', (e) => {
    e.stopPropagation();
  });

  document.addEventListener('click', () => {
    if (!els.settingsMenu.hidden) closeSettingsMenu();
  });

  els.btnSoundToggle.addEventListener('click', () => {
    sound.unlock();
    const nextMuted = !sound.isMuted();
    sound.setMuted(nextMuted);
    els.soundStatusBadge.textContent = nextMuted ? 'OFF' : 'ON';
    els.soundStatusBadge.className = `settings-badge ${nextMuted ? 'settings-badge-off' : 'settings-badge-on'}`;
    if (!nextMuted) sound.playClick();
  });

  els.btnBackLobby.addEventListener('click', () => {
    sound.playClick();
    els.lobbyConfirmBox.hidden = false;
  });

  els.btnConfirmCancel.addEventListener('click', () => {
    sound.playClick();
    els.lobbyConfirmBox.hidden = true;
  });

  els.btnConfirmYes.addEventListener('click', () => {
    sound.playClick();
    returnToLobby();
  });

  // Mecánica de Turnos y 2 Dados
  els.btnRollDice.addEventListener('click', () => {
    sound.unlock();
    sound.playClick();
    if (appState.isHost) {
      hostHandleRollDice(myClientId);
    } else {
      network.sendToHost({ type: 'ROLL_DICE' });
    }
  });

  els.btnPlaceLeft.addEventListener('click', () => {
    sound.unlock();
    sound.playClick();
    if (appState.isHost) {
      hostHandlePlaceTile(myClientId, 'left');
    } else {
      network.sendToHost({ type: 'PLACE_TILE', side: 'left' });
    }
  });

  els.btnPlaceRight.addEventListener('click', () => {
    sound.unlock();
    sound.playClick();
    if (appState.isHost) {
      hostHandlePlaceTile(myClientId, 'right');
    } else {
      network.sendToHost({ type: 'PLACE_TILE', side: 'right' });
    }
  });

  els.btnNewRound.addEventListener('click', () => {
    sound.unlock();
    sound.playClick();
    startNewRoundAsHost();
  });

  // Panel flotante de Test (solo anfitrión)
  els.btnTestToggle.addEventListener('click', () => {
    sound.unlock();
    sound.playClick();
    els.testDrawer.hidden = !els.testDrawer.hidden;
  });

  els.btnTestClose.addEventListener('click', () => {
    sound.playClick();
    els.testDrawer.hidden = true;
  });

  els.btnPlayPause.addEventListener('click', () => {
    sound.unlock();
    sound.playClick();
    setHostRunning(!appState.room.running);
  });

  els.btnStepOnce.addEventListener('click', () => {
    sound.unlock();
    if (!appState.room.running) triggerHostStep();
  });

  els.btnReverse.addEventListener('click', () => {
    sound.unlock();
    sound.playClick();
    appState.room.direction = appState.room.direction === 1 ? -1 : 1;
    broadcastState();
    renderBoard();
  });

  els.speedPills.addEventListener('click', (e) => {
    const btn = e.target.closest('.speed-pill');
    if (!btn || !appState.isHost) return;
    sound.unlock();
    sound.playClick();
    appState.room.speedMs = Number(btn.dataset.ms);
    broadcastState();
    renderTestDrawer();
    if (appState.room.running) {
      scheduleNextHostTick();
    }
  });

  els.btnTestTilePlus.addEventListener('click', () => {
    if (!appState.isHost) return;
    sound.playTileBuild();
    const me = appState.room.players.find((p) => p.id === myClientId);
    if (me && addTileToPlayer(me, 'right')) {
      broadcastState();
      renderBoard();
    }
  });

  els.btnTestTileMinus.addEventListener('click', () => {
    if (!appState.isHost) return;
    sound.playClick();
    const me = appState.room.players.find((p) => p.id === myClientId);
    if (me && removeTileFromPlayer(me)) {
      broadcastState();
      renderBoard();
    }
  });

  els.btnTestResetLives.addEventListener('click', () => {
    if (!appState.isHost) return;
    sound.playClick();
    appState.room.players.forEach((p) => {
      p.lives = INITIAL_LIVES;
    });
    if (appState.room.turnState === 'finished') {
      appState.room.turnState = 'waiting_roll';
      appState.room.winnerId = null;
    }
    broadcastState();
    renderBoard();
    showToast('Vidas restauradas a 3');
  });

  // Recalcular fila de casillas al redimensionar o girar pantalla
  window.addEventListener('resize', updateTileSizing);
  window.addEventListener('orientationchange', () => {
    setTimeout(updateTileSizing, 120);
  });

  window.addEventListener('beforeunload', () => {
    network.disconnect();
  });
}

// ==================== ARRANQUE ====================
function init() {
  const savedName = localStorage.getItem('ec_player_name');
  if (savedName) els.inputName.value = savedName;

  const params = new URLSearchParams(window.location.search);
  const sala = (params.get('sala') || '').trim().toUpperCase().slice(0, 4);
  if (sala.length === 4) {
    els.inputCode.value = sala;
  }

  bindEvents();
}

init();
