import { sound } from './audio.js';
import { wakeLock } from './wakeLock.js';
import { RoomNetwork } from './network.js';

// ==================== CONSTANTES ====================
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const FALLBACK_NAMES = ['Caballero', 'Escudero', 'Heraldo', 'Alquimista', 'Bardo', 'Centinela'];
const LEAD_TIME_MS = 135; // Margen para absorber latencia y aterrizar sincronizados
const MIN_TILES = 1;
const MAX_TILES = 4;

// ==================== IDENTIDAD LOCAL ====================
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

function buildTrack(players) {
  const track = [];
  players.forEach((p, seatIndex) => {
    const count = Math.max(MIN_TILES, Math.min(MAX_TILES, p.tiles || 1));
    for (let tileIndex = 0; tileIndex < count; tileIndex++) {
      track.push({
        globalIndex: track.length,
        playerId: p.id,
        seatIndex,
        tileIndex,
        playerTileCount: count,
      });
    }
  });
  return track;
}

// ==================== ESTADO DE LA APP ====================
const network = new RoomNetwork();
const myClientId = getOrCreateClientId();

const appState = {
  view: 'home', // 'home' | 'lobby' | 'board'
  isHost: false,
  roomCode: '',
  myName: '',
  connected: false,
  joinedConfirmed: false,
  // Sincronización de reloj con el anfitrión (hostTime - localTime)
  clockOffsetMs: 0,
  bestRttMs: Infinity,
  // Estado autoritativo de la sala
  room: {
    phase: 'lobby', // 'lobby' | 'playing'
    players: [], // [{ id, name, tiles, ready, isHost }]
    running: false,
    direction: 1, // 1 horario, -1 antihorario
    speedMs: 680,
    knightGlobalIndex: -1,
    stepSeq: 0,
  },
  // Última posición renderizada del caballo
  activeKnight: null, // { playerId, tileIndex, globalIndex, seq }
  lastRenderedSeq: -1,
};

// Timers internos
let hostLoopTimer = null;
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
  // Home
  inputName: $('input-name'),
  inputCode: $('input-code'),
  btnCreate: $('btn-create'),
  btnJoin: $('btn-join'),
  homeError: $('home-error'),
  // Lobby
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
  btnStartGame: $('btn-start-game'),
  // Board
  boardSeatPill: $('board-seat-pill'),
  boardPlayerName: $('board-player-name'),
  btnSoundToggle: $('btn-sound-toggle'),
  wakelockPill: $('wakelock-pill'),
  btnBackLobby: $('btn-back-lobby'),
  tableRadar: $('table-radar'),
  tilesStage: $('tiles-stage'),
  tilesGrid: $('tiles-grid'),
  btnTileMinus: $('btn-tile-minus'),
  btnTilePlus: $('btn-tile-plus'),
  localTileCount: $('local-tile-count'),
  boardTotalMeta: $('board-total-meta'),
  hostControls: $('host-controls'),
  btnPlayPause: $('btn-play-pause'),
  btnStepOnce: $('btn-step-once'),
  btnReverse: $('btn-reverse'),
  speedPills: $('speed-pills'),
  knightTemplate: $('knight-template'),
};

// ==================== UTILIDADES UI ====================
function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('toast--visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.remove('toast--visible');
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
  Object.entries(els.views).forEach(([key, node]) => {
    node.classList.toggle('view--active', key === viewName);
  });
}

function updateConnPill(state, text) {
  const pill = els.lobbyConnStatus;
  pill.classList.remove('conn-pill--ok', 'conn-pill--err');
  if (state === 'connected') pill.classList.add('conn-pill--ok');
  if (state === 'error') pill.classList.add('conn-pill--err');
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

function clearSessionTimers() {
  stopHostLoop();
  clearPendingSteps();
  clearInterval(joinRetryTimer);
  clearTimeout(joinTimeoutTimer);
  clearInterval(pingIntervalTimer);
  joinRetryTimer = null;
  joinTimeoutTimer = null;
  pingIntervalTimer = null;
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

function createRoom() {
  sound.unlock();
  sound.playClick();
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
    players: [
      {
        id: myClientId,
        name: appState.myName,
        tiles: 1,
        ready: true,
        isHost: true,
      },
    ],
    running: false,
    direction: 1,
    speedMs: 680,
    knightGlobalIndex: -1,
    stepSeq: 0,
  };

  wakeLock.enable();
  openLobbyView();
  connectNetwork();
}

function joinRoom() {
  sound.unlock();
  sound.playClick();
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
    knightGlobalIndex: -1,
    stepSeq: 0,
  };

  openLobbyView();
  connectNetwork();
}

function openLobbyView() {
  els.lobbyRoomCode.textContent = appState.roomCode;
  els.qrContainer.hidden = true;
  els.btnToggleQr.textContent = 'Ver QR';
  renderQrCode();
  switchView('lobby');
  renderLobby();
}

function leaveRoom(reasonToast = '') {
  clearSessionTimers();
  network.disconnect();
  wakeLock.disable();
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
        appState.room.players.push({
          id: msg.from,
          name: (msg.name || 'Jugador').slice(0, 16),
          tiles: 1,
          ready: false,
          isHost: false,
        });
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

    case 'SET_TILES': {
      const p = appState.room.players.find((pl) => pl.id === msg.from);
      if (p) {
        updatePlayerTiles(p, msg.tiles);
      }
      break;
    }

    case 'LEAVE': {
      const idx = appState.room.players.findIndex((pl) => pl.id === msg.from);
      if (idx !== -1 && !appState.room.players[idx].isHost) {
        const leftName = appState.room.players[idx].name;
        appState.room.players.splice(idx, 1);
        normalizeKnightIndex();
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
        // Si el host reinició lista o no nos tiene aún, reenviamos JOIN
        network.sendToHost({ type: 'JOIN', name: appState.myName });
      }

      // Sincronizar vista con la fase de la sala
      if (appState.room.phase === 'playing' && appState.view !== 'board') {
        wakeLock.enable();
        switchView('board');
      } else if (appState.room.phase === 'lobby' && appState.view !== 'lobby') {
        clearPendingSteps();
        appState.activeKnight = null;
        switchView('lobby');
      }

      // Si el caballo ya está en una casilla al reconectar, reflejarla si no hay animación pendiente
      if (appState.room.phase === 'playing' && appState.room.knightGlobalIndex >= 0 && !appState.activeKnight) {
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

// ==================== LÓGICA DEL ANFITRIÓN ====================
function broadcastState() {
  if (!appState.isHost) return;
  network.broadcast({
    type: 'STATE',
    room: appState.room,
  });
}

function normalizeKnightIndex() {
  const track = buildTrack(appState.room.players);
  if (track.length === 0) {
    appState.room.knightGlobalIndex = -1;
    appState.room.running = false;
    stopHostLoop();
    return;
  }
  if (appState.room.knightGlobalIndex >= track.length) {
    appState.room.knightGlobalIndex = appState.room.knightGlobalIndex % track.length;
  }
}

function updatePlayerTiles(player, newCount) {
  const clamped = Math.max(MIN_TILES, Math.min(MAX_TILES, Number(newCount) || 1));
  if (player.tiles === clamped) return;
  player.tiles = clamped;
  normalizeKnightIndex();
  broadcastState();
  renderCurrentView();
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

function startGameFromLobby() {
  if (!appState.isHost) return;
  sound.unlock();
  sound.playClick();
  wakeLock.enable();

  appState.room.phase = 'playing';
  appState.room.running = false;
  appState.room.knightGlobalIndex = -1;
  appState.activeKnight = null;
  appState.lastRenderedSeq = -1;

  broadcastState();
  switchView('board');
  renderBoard();

  // Primer salto automático tras 300ms y arrancar circuito
  setTimeout(() => {
    if (appState.isHost && appState.room.phase === 'playing') {
      setHostRunning(true);
    }
  }, 260);
}

function returnToLobby() {
  if (!appState.isHost) {
    leaveRoom('Has salido de la sala');
    return;
  }
  stopHostLoop();
  clearPendingSteps();
  appState.room.phase = 'lobby';
  appState.room.running = false;
  appState.room.knightGlobalIndex = -1;
  appState.activeKnight = null;
  broadcastState();
  switchView('lobby');
  renderLobby();
}

function setHostRunning(running) {
  if (!appState.isHost) return;
  appState.room.running = running;
  stopHostLoop();
  broadcastState();
  renderHostControls();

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
  // El anfitrión también agenda el aterrizaje con el mismo executeAt
  scheduleStepLanding(stepPayload);
}

// ==================== EJECUCIÓN SINCRONIZADA DEL SALTO ====================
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

  // Actualizar dirección visual de las flechas en el borde
  els.tilesStage.classList.toggle('tiles-stage--reverse', appState.room.direction === -1);
  els.tilesStage.classList.toggle('tiles-stage--has-knight', isOnMyPhone);

  // Actualizar radar de la mesa
  const radarNodes = els.tableRadar.querySelectorAll('.radar-node');
  radarNodes.forEach((node) => {
    node.classList.toggle('radar-node--active', node.dataset.playerId === knight.playerId);
  });

  // Actualizar casillas locales
  const tileCards = els.tilesGrid.querySelectorAll('.tile-card');
  tileCards.forEach((card) => {
    const idx = Number(card.dataset.tileIndex);
    const shouldHaveKnight = isOnMyPhone && idx === knight.tileIndex;

    // Limpiar pieza anterior para re-disparar la animación incluso en modo 1 jugador
    const existingPiece = card.querySelector('.knight-piece');
    if (existingPiece) existingPiece.remove();

    if (shouldHaveKnight) {
      card.classList.remove('tile-card--active');
      void card.offsetWidth; // Reflow para reiniciar transición si repite casilla
      card.classList.add('tile-card--active');
      const pieceFrag = els.knightTemplate.content.cloneNode(true);
      card.appendChild(pieceFrag);
    } else {
      card.classList.remove('tile-card--active');
    }
  });

  // Sonido espacial + vibración SOLO en el móvil donde aterriza el caballo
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

  els.lobbyMySeat.textContent = myIndex >= 0 ? `#${myIndex + 1}` : '—';
  els.lobbyMyRole.textContent = appState.isHost
    ? 'Eres el anfitrión · Tu puesto en el círculo'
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
      li.className = `player-row ${p.id === myClientId ? 'player-row--me' : ''}`;

      const left = document.createElement('div');
      left.className = 'player-left';

      const seatNum = document.createElement('span');
      seatNum.className = 'player-seat-num';
      seatNum.textContent = String(idx + 1);

      const nameWrap = document.createElement('div');
      nameWrap.className = 'player-name-wrap';

      const nameEl = document.createElement('div');
      nameEl.className = 'player-name';
      nameEl.textContent = p.name + (p.id === myClientId ? ' (tú)' : '');

      const tagsEl = document.createElement('div');
      tagsEl.className = 'player-tags';
      tagsEl.textContent = p.isHost ? 'Anfitrión' : 'Jugador';

      nameWrap.append(nameEl, tagsEl);
      left.append(seatNum, nameWrap);

      const right = document.createElement('div');
      right.className = 'player-right';

      const status = document.createElement('span');
      status.className = `status-tag ${p.ready ? 'status-tag--ready' : ''}`;
      status.textContent = p.ready ? '✓ Listo' : 'Esperando';
      right.appendChild(status);

      if (appState.isHost && players.length > 1) {
        const upBtn = document.createElement('button');
        upBtn.className = 'reorder-btn';
        upBtn.textContent = '↑';
        upBtn.disabled = idx === 0;
        upBtn.addEventListener('click', () => reorderPlayer(idx, -1));

        const downBtn = document.createElement('button');
        downBtn.className = 'reorder-btn';
        downBtn.textContent = '↓';
        downBtn.disabled = idx === players.length - 1;
        downBtn.addEventListener('click', () => reorderPlayer(idx, 1));

        right.append(upBtn, downBtn);
      }

      li.append(left, right);
      els.lobbyPlayerList.appendChild(li);
    });
  }

  // Botón de listo
  const isReady = Boolean(me?.ready);
  els.btnReady.classList.toggle('btn--ready-done', isReady);
  els.btnReady.textContent = isReady
    ? '✓ Listo · Sonido y pantalla activos'
    : 'Estoy listo (activar sonido)';

  // Botón de empezar (solo host)
  els.btnStartGame.hidden = !appState.isHost;
  els.btnStartGame.disabled = players.length === 0;
}

function renderBoard() {
  const players = appState.room.players;
  const myIndex = players.findIndex((p) => p.id === myClientId);
  const me = myIndex >= 0 ? players[myIndex] : { tiles: 1, name: appState.myName };
  const track = buildTrack(players);

  // Topbar
  els.boardSeatPill.textContent = myIndex >= 0 ? `#${myIndex + 1}` : '#?';
  els.boardPlayerName.textContent = me.name;
  els.btnBackLobby.textContent = appState.isHost ? 'Lobby' : 'Salir';

  // Radar de puestos en la mesa
  els.tableRadar.innerHTML = '';
  players.forEach((p, idx) => {
    const node = document.createElement('div');
    node.className = 'radar-node';
    node.dataset.playerId = p.id;
    if (p.id === myClientId) node.classList.add('radar-node--me');
    if (appState.activeKnight?.playerId === p.id) node.classList.add('radar-node--active');
    node.textContent = `#${idx + 1} · ${p.tiles}`;
    els.tableRadar.appendChild(node);
  });

  // Calcular offset global de mis casillas
  let myGlobalStart = 0;
  for (let i = 0; i < myIndex; i++) {
    myGlobalStart += Math.max(MIN_TILES, Math.min(MAX_TILES, players[i].tiles || 1));
  }

  // Renderizar grid de casillas locales
  const myTiles = Math.max(MIN_TILES, Math.min(MAX_TILES, me.tiles || 1));
  const cols = myTiles === 4 ? 2 : myTiles;
  els.tilesGrid.style.setProperty('--tile-cols', String(cols));
  els.tilesGrid.dataset.count = String(myTiles);
  els.tilesGrid.innerHTML = '';

  for (let t = 0; t < myTiles; t++) {
    const card = document.createElement('div');
    card.className = 'tile-card';
    card.dataset.tileIndex = String(t);

    const localBadge = document.createElement('span');
    localBadge.className = 'tile-index-badge';
    localBadge.textContent = myTiles === 1 ? `Puesto #${myIndex + 1}` : `Casilla ${t + 1}`;

    const globalBadge = document.createElement('span');
    globalBadge.className = 'tile-global-badge';
    globalBadge.textContent = `${myGlobalStart + t + 1} / ${track.length}`;

    const emptyMark = document.createElement('span');
    emptyMark.className = 'tile-empty-mark';
    emptyMark.textContent = '✦';

    card.append(localBadge, emptyMark, globalBadge);
    els.tilesGrid.appendChild(card);
  }

  // Stepper local de casillas
  els.localTileCount.textContent = String(myTiles);
  els.btnTileMinus.disabled = myTiles <= MIN_TILES;
  els.btnTilePlus.disabled = myTiles >= MAX_TILES;
  els.boardTotalMeta.textContent = `Total mesa: ${track.length} ${track.length === 1 ? 'casilla' : 'casillas'}`;

  // Dirección visual
  els.tilesStage.classList.toggle('tiles-stage--reverse', appState.room.direction === -1);

  // Re-aplicar estado actual del caballo si está en nuestra pantalla
  if (appState.activeKnight) {
    const isOnMyPhone = appState.activeKnight.playerId === myClientId;
    els.tilesStage.classList.toggle('tiles-stage--has-knight', isOnMyPhone);
    if (isOnMyPhone) {
      const targetCard = els.tilesGrid.querySelector(
        `.tile-card[data-tile-index="${appState.activeKnight.tileIndex}"]`
      );
      if (targetCard) {
        targetCard.classList.add('tile-card--active');
        targetCard.appendChild(els.knightTemplate.content.cloneNode(true));
      }
    }
  }

  renderHostControls();
}

function renderHostControls() {
  els.hostControls.hidden = !appState.isHost;
  if (!appState.isHost) return;

  els.btnPlayPause.textContent = appState.room.running ? '⏸ Pausar' : '▶ Arrancar';
  els.btnStepOnce.disabled = appState.room.running;
  els.btnReverse.textContent = appState.room.direction === 1 ? '↻ Horario' : '↺ Antihorario';

  els.speedPills.querySelectorAll('.speed-pill').forEach((btn) => {
    btn.classList.toggle('speed-pill--active', Number(btn.dataset.ms) === appState.room.speedMs);
  });
}

// ==================== EVENTOS DE USUARIO ====================
function requestTileChange(delta) {
  sound.unlock();
  sound.playClick();
  const me = appState.room.players.find((p) => p.id === myClientId);
  if (!me) return;
  const nextCount = Math.max(MIN_TILES, Math.min(MAX_TILES, (me.tiles || 1) + delta));
  if (nextCount === me.tiles) return;

  if (appState.isHost) {
    updatePlayerTiles(me, nextCount);
  } else {
    network.sendToHost({ type: 'SET_TILES', tiles: nextCount });
  }
}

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
      showToast('Enlace de sala copiado');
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
    els.btnToggleQr.textContent = willShow ? 'Ocultar QR' : 'Ver QR';
    if (willShow) renderQrCode();
  });

  els.btnReady.addEventListener('click', () => {
    sound.unlock();
    sound.playHoof(0);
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

  // Board
  els.btnBackLobby.addEventListener('click', returnToLobby);

  els.btnSoundToggle.addEventListener('click', () => {
    sound.unlock();
    const nextMuted = !sound.isMuted();
    sound.setMuted(nextMuted);
    els.btnSoundToggle.textContent = nextMuted ? '🔇' : '🔊';
    if (!nextMuted) sound.playClick();
  });

  els.btnTileMinus.addEventListener('click', () => requestTileChange(-1));
  els.btnTilePlus.addEventListener('click', () => requestTileChange(1));

  // Controles Host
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
    renderHostControls();
    if (appState.room.running) {
      scheduleNextHostTick();
    }
  });

  // Wake Lock UI indicator
  wakeLock.onChange((active, supported) => {
    if (!supported) {
      els.wakelockPill.textContent = '📱 Manual';
      els.wakelockPill.classList.add('mini-pill--off');
    } else if (active) {
      els.wakelockPill.textContent = '☀️ Activa';
      els.wakelockPill.classList.remove('mini-pill--off');
    } else {
      els.wakelockPill.textContent = '🌙 En espera';
      els.wakelockPill.classList.add('mini-pill--off');
    }
  });

  // Limpiar al cerrar pestaña
  window.addEventListener('beforeunload', () => {
    network.disconnect();
  });
}

// ==================== ARRANQUE ====================
function init() {
  const savedName = localStorage.getItem('ec_player_name');
  if (savedName) els.inputName.value = savedName;

  // Autocompletar código si vienen desde enlace compartido o QR (?sala=ABCD)
  const params = new URLSearchParams(window.location.search);
  const sala = (params.get('sala') || '').trim().toUpperCase().slice(0, 4);
  if (sala.length === 4) {
    els.inputCode.value = sala;
  }

  bindEvents();
}

init();
