import { sound } from './audio.js';
import { wakeLock } from './wakeLock.js';
import { RoomNetwork } from './network.js';
import {
  ANIMALS,
  getAnimalLabel,
  renderLowPolyPeana,
  getObjectIconDataUrl,
  createImpactParticles,
  stepParticles,
} from './lowpoly3d.js';

// ==================== CONSTANTES ====================
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const FALLBACK_NAMES = ['Caballero', 'Escudero', 'Heraldo', 'Alquimista', 'Bardo', 'Centinela'];
// Dado de pasos del caballo
const STEP_DIE_FACES = [1, 1, 2, 2, 3, 3];
const INITIAL_LIVES = 3;
const LEAD_TIME_MS = 135;
const MIN_TILES = 1;
const MAX_TILES = 12;

const DIE_PIP_MAP = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

const SHIELD_SVG = `
  <svg viewBox="0 0 24 24" class="shield-svg heart-svg" aria-hidden="true">
    <path d="M12 21 C 5 15.5 2 12 2 8.2 C 2 5.2 4.3 3 7.1 3 C 9.1 3 10.8 4.1 12 5.9 C 13.2 4.1 14.9 3 16.9 3 C 19.7 3 22 5.2 22 8.2 C 22 12 19 15.5 12 21 Z" fill="#ef6b6b" stroke="#4a2c1a" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M6.5 6.2 C 5.4 6.6 4.8 7.6 4.9 8.8" fill="none" stroke="#ffd2cc" stroke-width="1.8" stroke-linecap="round"/>
  </svg>
`;

const CROWN_SVG = `
  <svg viewBox="0 0 24 24" class="host-crown-svg" fill="currentColor" aria-hidden="true">
    <polygon points="3,18 5,7 10,12 12,5 14,12 19,7 21,18"/>
  </svg>
`;

const EDIT_PENCIL_SVG = `
  <svg viewBox="0 0 24 24" class="edit-pencil-svg" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" aria-hidden="true">
    <path d="M16.5 3.5l4 4L8 20H4v-4L16.5 3.5z"/>
  </svg>
`;

const DIE_ANIMAL_SVG = `
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <polygon points="4,20 20,20 18,16 6,16"/>
    <polygon points="7,16 8,8 5,8 7,4 14,3 17,6 16,16"/>
  </svg>
`;

const DIE_TILE_SVG = `
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M4 4h4v3h2V4h4v3h2V4h4v6l-2 2v8H6v-8l-2-2V4z"/>
  </svg>
`;

// ==================== SIMULADOR (sim.html) ====================
// Cada movil del simulador es un iframe con ?sim=N: identidad, nombre y sonido propios
const URL_PARAMS = new URLSearchParams(window.location.search);
const SIM_SLOT = (URL_PARAMS.get('sim') || '').replace(/[^0-9]/g, '');
const SIM_NAME = (URL_PARAMS.get('name') || '').trim().slice(0, 16);

function postToSim(payload) {
  if (!SIM_SLOT || window.parent === window) return;
  window.parent.postMessage({ source: 'ec-sim', sim: Number(SIM_SLOT), ...payload }, '*');
}

// ==================== VELOCIDAD DE JUEGO (x1 / x3) ====================
// La elige el anfitrion y viaja en el estado de la sala. Escala todos los temporizadores
// de este modulo y las animaciones CSS / Web Animations (playbackRate).
const GAME_SPEEDS = [1, 3];
let gameSpeed = 1;
const ms = (value) => value / gameSpeed;
const realSetTimeout = window.setTimeout.bind(window);
// Sombrea setTimeout solo dentro de este modulo: el ritmo del juego va a gameSpeed.
// Lo que no es ritmo de juego (red, sincronizacion, toasts) usa realSetTimeout.
function setTimeout(fn, delay = 0, ...args) {
  return realSetTimeout(fn, ms(delay), ...args);
}

function applyGameSpeed(speed) {
  const next = GAME_SPEEDS.includes(Number(speed)) ? Number(speed) : 1;
  if (next !== gameSpeed) {
    gameSpeed = next;
    document.documentElement.dataset.speed = String(next);
    syncAnimationRates();
  }
  renderSpeedPills();
}

function syncAnimationRates() {
  if (typeof document.getAnimations !== 'function') return;
  for (const anim of document.getAnimations()) {
    if (anim.playbackRate !== gameSpeed) anim.playbackRate = gameSpeed;
  }
}

function setGameSpeed(speed) {
  const next = GAME_SPEEDS.includes(Number(speed)) ? Number(speed) : 1;
  if (!appState.room) return;
  if (!appState.isHost) {
    network.sendToHost({ type: 'SET_SPEED', speed: next });
    return;
  }
  appState.room.gameSpeed = next;
  applyGameSpeed(next);
  broadcastState();
  renderCurrentView();
}

function renderSpeedPills() {
  if (!els.gameSpeedPills) return;
  els.gameSpeedPills.querySelectorAll('[data-speed]').forEach((btn) => {
    btn.classList.toggle('speed-pill-active', Number(btn.dataset.speed) === gameSpeed);
  });
}

// ==================== IDENTIDAD Y UTILIDADES ====================
function getOrCreateClientId() {
  const key = SIM_SLOT ? `ec_client_id_sim${SIM_SLOT}` : 'ec_client_id';
  let id = sessionStorage.getItem(key);
  if (!id) {
    id = 'p_' + Math.random().toString(36).slice(2, 10);
    sessionStorage.setItem(key, id);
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

// ==================== TIPOS DE CASILLA (bolsa) ====================
const TILE_KINDS = {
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
    max: 3,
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

// Vidas maximas de la partida (ajuste de sala); la curacion no pasa de aqui
function maxLives() {
  return appState.room?.settings?.lives || INITIAL_LIVES;
}

// Fichas extra en cadena (hielo / muelle) como mucho por tirada
const MAX_LANDING_CHAIN = 6;
const CHAIN_PAUSE_MS = 900;

// Las especiales se quedan en el tablero; cada tipo tiene un maximo en toda la mesa.
// Si un tipo ya esta al maximo, no puede salir de la bolsa.
function countTileKindsOnBoard() {
  const counts = {};
  buildTrack(appState.room.players).forEach((t) => {
    counts[t.kind] = (counts[t.kind] || 0) + 1;
  });
  return counts;
}

function drawRandomTileKind() {
  const onBoard = countTileKindsOnBoard();
  const entries = Object.entries(TILE_KINDS).filter(([id, k]) => !k.max || (onBoard[id] || 0) < k.max);
  const total = entries.reduce((sum, [, k]) => sum + k.weight, 0);
  let r = Math.random() * total;
  for (const [id, k] of entries) {
    r -= k.weight;
    if (r <= 0) return id;
  }
  return 'normal';
}

function tileKind(id) {
  return TILE_KINDS[id] || TILE_KINDS.normal;
}

// Icono de una casilla: imagen voxel para objetos (bomba), SVG para el resto
function tileKindIcon(id) {
  const k = tileKind(id);
  if (k.object) return `<img class="voxel-icon" src="${getObjectIconDataUrl(k.object)}" alt="">`;
  return k.svg;
}

// Objeto voxel girando (se dibuja en el bucle 3D)
function tileKindLive(id) {
  const k = tileKind(id);
  if (k.object) return `<canvas class="object-canvas" data-object="${k.object}" width="160" height="160"></canvas>`;
  return k.svg;
}

function ensureTileKinds(player, seatIndex) {
  const colors = ensureTileColors(player, seatIndex);
  if (!Array.isArray(player.tileKinds)) player.tileKinds = [];
  while (player.tileKinds.length < colors.length) player.tileKinds.push('normal');
  if (player.tileKinds.length > colors.length) player.tileKinds.length = colors.length;
  return player.tileKinds;
}

// Quien lanzo cada ficha (para el resumen final). null = ficha propia/inicial
function ensureTileFrom(player, seatIndex) {
  const colors = ensureTileColors(player, seatIndex);
  if (!Array.isArray(player.tileFrom)) player.tileFrom = [];
  while (player.tileFrom.length < colors.length) player.tileFrom.push(null);
  if (player.tileFrom.length > colors.length) player.tileFrom.length = colors.length;
  return player.tileFrom;
}

function ensureTileColors(player, seatIndex) {
  // Eliminado: sus fichas ya no estan en la mesa
  if (player.out) return [];
  if (Array.isArray(player.tileColors) && player.tileColors.length > 0) {
    return player.tileColors;
  }
  const first = seatIndex % 2 === 0 ? 'sand' : 'terracotta';
  player.tileColors = [first];
  return player.tileColors;
}

function buildTrack(players) {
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

function tallyAnimalVotes(room) {
  const counts = {};
  ANIMALS.forEach((a) => {
    counts[a.id] = 0;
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

  const leaders =
    maxVotes > 0
      ? ANIMALS.map((a) => a.id).filter((id) => counts[id] === maxVotes)
      : ['horse'];

  return { counts, totalVotes, maxVotes, leaders };
}

// ==================== ESTADO DE LA APP ====================
const network = new RoomNetwork();
const myClientId = getOrCreateClientId();

const appState = {
  view: 'home',
  isHost: false,
  roomCode: '',
  myName: '',
  preferredAnimal: localStorage.getItem('ec_animal') || 'horse',
  connected: false,
  joinedConfirmed: false,
  clockOffsetMs: 0,
  bestRttMs: Infinity,
  room: {
    phase: 'lobby',
    animal: 'horse',
    animalVotes: {},
    players: [],
    running: false,
    direction: 1,
    speedMs: 680,
    gameSpeed: 1,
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

let boardPeanaCanvas = null;
let peanaHopStart = 0;
let peanaParticles = [];
let rafId = null;
let isEditingMyName = false;

let hostLoopTimer = null;
let turnMoveTimer = null;
let rollAnimTimer = null;
let joinRetryTimer = null;
let joinTimeoutTimer = null;
let pingIntervalTimer = null;
let presenceTimer = null;
let toastTimer = null;
const pendingStepTimers = new Set();
// Ultimas vidas vistas de cada jugador (para animar las que se pierden)
const seenLives = new Map();

// ==================== REFERENCIAS DOM ====================
const $ = (id) => document.getElementById(id);

const els = {
  toast: $('toast'),
  views: {
    home: $('view-home'),
    lobby: $('view-lobby'),
    board: $('view-board'),
  },
  btnForceLandscape: $('btn-force-landscape'),
  homeCanvas: $('home-3d-canvas'),
  inputCode: $('input-code'),
  btnCreate: $('btn-create'),
  btnJoin: $('btn-join'),
  homeError: $('home-error'),
  btnLobbyLeave: $('btn-lobby-leave'),
  lobbyRoomCode: $('lobby-room-code'),
  lobbyMySeat: $('lobby-my-seat'),
  lobbyMyRole: $('lobby-my-role'),
  lobbyVoteSummary: $('lobby-vote-summary'),
  lobbyPeanaGrid: $('lobby-peana-grid'),
  lobbyPlayerCount: $('lobby-player-count'),
  lobbyReorderHint: $('lobby-reorder-hint'),
  lobbyPlayerList: $('lobby-player-list'),
  btnStartGame: $('btn-start-game'),
  lobbyWaitHost: $('lobby-wait-host'),
  boardSeatPill: $('board-seat-pill'),
  boardPlayerName: $('board-player-name'),
  boardLives: $('board-lives'),
  tableRadar: $('table-radar'),
  btnSettings: $('btn-settings'),
  settingsMenu: $('settings-menu'),
  btnSoundToggle: $('btn-sound-toggle'),
  soundStatusBadge: $('sound-status-badge'),
  settingsAnimalPills: $('settings-animal-pills'),
  btnBackLobby: $('btn-back-lobby'),
  btnBackLobbyLabel: $('btn-back-lobby-label'),
  lobbyConfirmBox: $('lobby-confirm-box'),
  lobbyConfirmText: $('lobby-confirm-text'),
  btnConfirmCancel: $('btn-confirm-cancel'),
  btnConfirmYes: $('btn-confirm-yes'),
  tilesStage: $('tiles-stage'),
  tilesRow: $('tiles-row'),
  incomingPile: $('incoming-pile'),
  incomingText: $('incoming-text'),
  btnPlaceLeft: $('btn-place-left'),
  btnPlaceRight: $('btn-place-right'),
  turnStage: $('turn-stage'),
  turnIntro: $('turn-intro'),
  turnIntroBadge: $('turn-intro-badge'),
  turnIntroText: $('turn-intro-text'),
  diceStage: $('dice-stage'),
  diceTap: $('dice-tap'),
  bagStage: $('bag-stage'),
  bagTap: $('bag-tap'),
  bagHint: $('bag-hint'),
  drawnCard: $('drawn-card'),
  drawnIcon: $('drawn-icon'),
  drawnName: $('drawn-name'),
  drawnDesc: $('drawn-desc'),
  targetTile: $('target-tile'),
  cubeNumber: $('cube-number'),
  diceHint: $('dice-hint'),
  targetPicker: $('target-picker'),
  targetTitle: $('target-title'),
  targetList: $('target-list'),
  turnStatusPill: $('turn-status-pill'),
  turnStatusText: $('turn-status-text'),
  btnNewRound: $('btn-new-round'),
  gameOver: $('game-over'),
  gameOverTitle: $('game-over-title'),
  gameOverWinner: $('game-over-winner'),
  gameOverWait: $('game-over-wait'),
  gameOverLabel: $('game-over-label'),
  btnKeepWatching: $('btn-keep-watching'),
  btnPlayAgain: $('btn-play-again'),
  btnGameOverLeave: $('btn-game-over-leave'),
  confettiLayer: $('confetti-layer'),
  testFloatWrap: $('test-float-wrap'),
  testDrawer: $('test-drawer'),
  btnTestToggle: $('btn-test-toggle'),
  btnTestClose: $('btn-test-close'),
  btnPlayPause: $('btn-play-pause'),
  playPauseSvg: $('play-pause-svg'),
  playPauseLabel: $('play-pause-label'),
  btnStepOnce: $('btn-step-once'),
  btnReverse: $('btn-reverse'),
  reverseLabel: $('reverse-label'),
  speedPills: $('speed-pills'),
  goSummary: $('game-over-summary'),
  lobbySeatBanner: $('lobby-seat-banner'),
  btnBagInfo: $('btn-bag-info'),
  bagInfo: $('bag-info'),
  howto: $('howto'),
  howtoGrid: $('howto-grid'),
  btnHowtoHome: $('btn-howto-home'),
  btnHowtoSettings: $('btn-howto-settings'),
  btnHowtoClose: $('btn-howto-close'),
  gameSpeedPills: $('game-speed-pills'),
  testTileCount: $('test-tile-count'),
  btnTestTileMinus: $('btn-test-tile-minus'),
  btnTestTilePlus: $('btn-test-tile-plus'),
  btnTestResetLives: $('btn-test-reset-lives'),
};

// ==================== BUCLE 3D EN TIEMPO REAL ====================
// Estado de animacion de las 6 peanas votables en el Lobby
const lobbyPeanaSlots = new Map();

function ensureLobbyPeanaGridBuilt() {
  if (lobbyPeanaSlots.size > 0) return;
  els.lobbyPeanaGrid.innerHTML = '';

  ANIMALS.forEach((item, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'peana-vote-slot';
    btn.dataset.animal = item.id;
    btn.setAttribute('aria-label', `Votar por ${item.label}`);

    const wrap = document.createElement('div');
    wrap.className = 'peana-vote-canvas-wrap';

    const aura = document.createElement('span');
    aura.className = 'peana-vfx-aura';
    aura.setAttribute('aria-hidden', 'true');

    const rays = document.createElement('span');
    rays.className = 'peana-vfx-rays';
    rays.setAttribute('aria-hidden', 'true');

    const sparks = document.createElement('span');
    sparks.className = 'peana-vfx-sparks';
    sparks.setAttribute('aria-hidden', 'true');
    sparks.innerHTML = '<span class="vfx-dot vd1"></span><span class="vfx-dot vd2"></span><span class="vfx-dot vd3"></span><span class="vfx-dot vd4"></span>';

    const canvas = document.createElement('canvas');
    canvas.className = 'peana-vote-canvas';
    canvas.width = 160;
    canvas.height = 160;

    const badge = document.createElement('span');
    badge.className = 'peana-vote-badge';
    badge.hidden = true;

    const label = document.createElement('span');
    label.className = 'peana-vote-name';
    label.textContent = item.label;

    wrap.append(aura, rays, canvas, sparks, badge);
    btn.append(wrap, label);

    btn.addEventListener('click', () => {
      sound.unlock();
      sound.playClick();
      wakeLock.enable();
      const entry = lobbyPeanaSlots.get(item.id);
      if (entry) {
        entry.hopStart = performance.now();
        entry.particles = createImpactParticles(160, 160);
      }
      voteLobbyAnimal(item.id);
    });

    els.lobbyPeanaGrid.appendChild(btn);
    lobbyPeanaSlots.set(item.id, {
      id: item.id,
      btn,
      wrap,
      canvas,
      badge,
      phase: idx * 0.72,
      hopStart: 0,
      particles: [],
    });
  });
}

function updateLobbyPeanaSizing() {
  if (appState.view !== 'lobby' || lobbyPeanaSlots.size === 0) return;
  const rect = els.lobbyPeanaGrid.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  // Reparto en columnas que deja las peanas lo mas grandes posible (p. ej. 5+4 en horizontal)
  const n = lobbyPeanaSlots.size;
  // La peana ganadora crece x1.12 y su aura late x1.09: el hueco debe caber entero
  const VFX = 1.24;
  const LABEL = 12;
  let best = { size: 0, cols: 3, rows: 3 };
  for (let cols = 2; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const cellW = rect.width / cols - 6;
    const cellH = rect.height / rows - 6;
    const size = Math.floor(Math.min(cellW / VFX, (cellH - LABEL) / VFX));
    if (size > best.size) best = { size, cols, rows };
  }
  const size = Math.max(48, best.size);
  els.lobbyPeanaGrid.style.setProperty('--peana-cell-w', `${Math.floor(rect.width / best.cols)}px`);
  els.lobbyPeanaGrid.style.setProperty('--peana-cell-h', `${Math.floor(rect.height / best.rows)}px`);

  lobbyPeanaSlots.forEach((slot) => {
    slot.wrap.style.width = `${size}px`;
    slot.wrap.style.height = `${size}px`;
  });
}

function start3DLoop() {
  if (rafId) return;
  const loop = (now) => {
    const angle = now * 0.0012;
    if (appState.view === 'home') {
      renderLowPolyPeana(els.homeCanvas, appState.preferredAnimal, angle, 1, null);
    } else if (appState.view === 'lobby') {
      ensureLobbyPeanaGridBuilt();
      lobbyPeanaSlots.forEach((slot) => {
        const hopProgress = slot.hopStart > 0 ? Math.min(1, (now - slot.hopStart) / ms(340)) : 1;
        if (slot.particles.length > 0) {
          const alive = stepParticles(slot.particles);
          if (!alive) slot.particles = [];
        }
        renderLowPolyPeana(slot.canvas, slot.id, angle + slot.phase, hopProgress, slot.particles);
      });
    }
    if (appState.view === 'board') {
      document.querySelectorAll('canvas.object-canvas').forEach((c, i) => {
        if (c.offsetParent) renderLowPolyPeana(c, c.dataset.object, angle * 0.8 + i * 0.9, 1, null);
      });
    }
    if (appState.view === 'board' && boardPeanaCanvas && boardPeanaCanvas.isConnected) {
      const hopElapsed = now - peanaHopStart;
      const hopProgress = Math.min(1, hopElapsed / ms(340));
      if (peanaParticles.length > 0) {
        const stillAlive = stepParticles(peanaParticles);
        if (!stillAlive) peanaParticles = [];
      }
      const dirSign = appState.room.direction === -1 ? -1 : 1;
      renderLowPolyPeana(
        boardPeanaCanvas,
        appState.room.animal || 'horse',
        angle * dirSign,
        hopProgress,
        peanaParticles
      );
    }
    if (gameSpeed !== 1) syncAnimationRates();
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);
}

function mountPeanaOnCard(card, triggerHop = false) {
  const existing = card.querySelector('.peana-3d-canvas');
  if (existing) existing.remove();

  const canvas = document.createElement('canvas');
  canvas.className = 'peana-3d-canvas';
  canvas.width = 160;
  canvas.height = 160;
  card.appendChild(canvas);
  boardPeanaCanvas = canvas;

  if (triggerHop) {
    peanaHopStart = performance.now();
    peanaParticles = createImpactParticles(160, 160);
  }
}

// ==================== SELECTORES Y VOTACIÓN DE ANIMAL ====================
function renderAnimalPills(container, currentId, onPick, voteCounts = null) {
  container.innerHTML = '';
  ANIMALS.forEach((item) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `animal-pill ${item.id === currentId ? 'animal-pill-active' : ''}`;

    const labelSpan = document.createElement('span');
    labelSpan.textContent = item.label;
    btn.appendChild(labelSpan);

    if (voteCounts && voteCounts[item.id] > 0) {
      const badge = document.createElement('span');
      badge.className = 'vote-count-badge';
      badge.textContent = String(voteCounts[item.id]);
      btn.appendChild(badge);
    }

    btn.addEventListener('click', () => {
      sound.unlock();
      sound.playClick();
      wakeLock.enable();
      onPick(item.id);
    });
    container.appendChild(btn);
  });
}

function voteLobbyAnimal(animalId) {
  if (appState.isHost) {
    if (!appState.room.animalVotes) appState.room.animalVotes = {};
    appState.room.animalVotes[myClientId] = animalId;
    broadcastState();
    renderLobby();
  } else {
    network.sendToHost({ type: 'VOTE_ANIMAL', animal: animalId });
  }
}

function selectBoardAnimal(animalId) {
  if (appState.isHost) {
    appState.room.animal = animalId;
    broadcastState();
    renderBoard();
    showToast(`Peana cambiada a ${getAnimalLabel(animalId)}`);
  } else {
    network.sendToHost({ type: 'SET_ANIMAL', animal: animalId });
  }
}

// ==================== UTILIDADES UI ====================
function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('toast-visible');
  clearTimeout(toastTimer);
  toastTimer = realSetTimeout(() => {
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
  isEditingMyName = false;
  closeSettingsMenu();
  Object.entries(els.views).forEach(([key, node]) => {
    node.classList.toggle('view-active', key === viewName);
  });
  if (viewName === 'board') {
    requestAnimationFrame(updateTileSizing);
  } else if (viewName === 'lobby') {
    requestAnimationFrame(updateLobbyPeanaSizing);
  }
}

function closeSettingsMenu() {
  els.settingsMenu.hidden = true;
  els.lobbyConfirmBox.hidden = true;
  els.btnSettings.setAttribute('aria-expanded', 'false');
}

// ==================== DADOS 3D ====================
// Caras del cubo y la rotacion que pone cada una delante
const CUBE_FACES = ['front', 'top', 'right', 'left', 'bottom', 'back'];
const CUBE_SHOW = {
  front: [0, 0],
  top: [-90, 0],
  right: [0, -90],
  left: [0, 90],
  bottom: [90, 0],
  back: [0, 180],
};
// Dado de pasos 1, 1, 2, 2, 3, 3 (caras opuestas iguales)
const STEP_CUBE = { front: 1, back: 1, top: 2, bottom: 2, right: 3, left: 3 };
let diceBuilt = false;
let diceAnimating = false;
let diceResultText = '';
let diceSpin = 0;

function pipsHtml(value) {
  const pips = DIE_PIP_MAP[value] || DIE_PIP_MAP[1];
  let html = '';
  for (let i = 0; i < 9; i++) html += `<span class="${pips.includes(i) ? 'pip' : ''}"></span>`;
  return html;
}

function buildDiceFaces() {
  if (diceBuilt) return;
  diceBuilt = true;
  els.cubeNumber.innerHTML =
    CUBE_FACES.map((f) => `<div class="die3d-core die3d-${f}"></div>`).join('') +
    CUBE_FACES.map(
      (f) => `<div class="die3d-face die3d-${f} die3d-pips">${pipsHtml(STEP_CUBE[f])}</div>`
    ).join('');
}

function setCubePose(cube, face, extraTurns, animate) {
  const [rx, ry] = CUBE_SHOW[face];
  cube.style.transition = animate ? 'transform 1.3s cubic-bezier(0.18, 0.9, 0.25, 1.08)' : 'none';
  cube.style.transform = `rotateX(${rx + extraTurns * 360}deg) rotateY(${ry + extraTurns * 360}deg)`;
}

function setDiceLanded(landed) {
  els.diceTap.classList.toggle('die3d-landed', landed);
}

function resetDicePose() {
  diceSpin = 0;
  setDiceLanded(false);
  setCubePose(els.cubeNumber, 'front', 0, false);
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
    clearTimeout(rollAnimTimer);
    rollAnimTimer = null;
  }
  diceAnimating = false;
}

function clearSessionTimers() {
  stopHostLoop();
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

// ==================== AUTOESCALADO DE FILA HORIZONTAL ====================
function updateTileSizing() {
  if (appState.view !== 'board') return;
  const cards = els.tilesRow.querySelectorAll('.tile-card');
  const count = cards.length;
  if (count === 0) return;

  const stageRect = els.tilesStage.getBoundingClientRect();
  const sideReserve = els.btnPlaceLeft.hidden ? 60 : 250;
  const availWidth = Math.max(160, stageRect.width - sideReserve);
  const availHeight = Math.max(100, stageRect.height - 20);

  const gap = count > 6 ? 6 : 10;
  els.tilesRow.style.gap = `${gap}px`;

  const maxSquare = Math.min(124, Math.floor(availHeight * 0.72));
  const fitByWidth = Math.floor((availWidth - gap * (count - 1)) / count);
  const size = Math.max(42, Math.min(maxSquare, fitByWidth));

  cards.forEach((card) => {
    card.style.width = `${size}px`;
    card.style.height = `${size}px`;
  });
}

// ==================== FLUJO DE CONEXIÓN ====================
function resolvePlayerName() {
  if (SIM_NAME) return SIM_NAME;
  const saved = localStorage.getItem('ec_player_name');
  if (saved) return saved;
  return FALLBACK_NAMES[Math.floor(Math.random() * FALLBACK_NAMES.length)];
}

// Colores clasicos en pastel: cada jugador de la mesa recibe uno libre al entrar
const PLAYER_COLORS = [
  { id: 'red', label: 'Rojo', light: '#fde6e3', bg: '#f49189', border: '#d2665c', text: '#5a1f1a' },
  { id: 'blue', label: 'Azul', light: '#e3eefc', bg: '#8fb8ee', border: '#5c8bcf', text: '#17345c' },
  { id: 'green', label: 'Verde', light: '#e5f6e3', bg: '#98d694', border: '#66ad61', text: '#1f4a1d' },
  { id: 'yellow', label: 'Amarillo', light: '#fef6d9', bg: '#f8d872', border: '#d3ac36', text: '#4f3b06' },
  { id: 'purple', label: 'Morado', light: '#f0e8fa', bg: '#bea0e6', border: '#8f6fc4', text: '#36205a' },
  { id: 'orange', label: 'Naranja', light: '#feebdc', bg: '#f8ae76', border: '#d97f42', text: '#56280a' },
  { id: 'pink', label: 'Rosa', light: '#fdebf4', bg: '#f2a5cc', border: '#d0729f', text: '#5a1a3c' },
  { id: 'teal', label: 'Turquesa', light: '#e2f5f3', bg: '#86d3cd', border: '#4ea69f', text: '#11423f' },
];

function pickFreePlayerColor(players) {
  const used = new Set(players.map((p) => p.color));
  const free = PLAYER_COLORS.find((c) => !used.has(c.id));
  return (free || PLAYER_COLORS[players.length % PLAYER_COLORS.length]).id;
}

function ensurePlayerColors(players) {
  let changed = false;
  players.forEach((p, i) => {
    if (!p.color) {
      p.color = pickFreePlayerColor(players.slice(0, i).concat(players.slice(i + 1)).filter((o) => o.color));
      changed = true;
    }
  });
  return changed;
}

function applyPlayerColor(el, colorId) {
  const c = PLAYER_COLORS.find((x) => x.id === colorId);
  if (!c) {
    el.classList.remove('player-colored');
    return;
  }
  el.classList.add('player-colored');
  el.style.setProperty('--pc-bg', c.bg);
  el.style.setProperty('--pc-border', c.border);
  el.style.setProperty('--pc-text', c.text);
  el.title = c.label;
}

function makePlayerRecord(id, name, isHost, seatIdx, color = PLAYER_COLORS[0].id) {
  return {
    id,
    color,
    name: (name || 'Jugador').slice(0, 16),
    tileColors: [seatIdx % 2 === 0 ? 'sand' : 'terracotta'],
    lives: INITIAL_LIVES,
    ready: true,
    isHost,
  };
}

function createRoom() {
  sound.unlock();
  sound.playClick();
  tryLockLandscape();
  setHomeError('');

  appState.isHost = true;
  lastSeen.clear();
  appState.roomCode = generateRoomCode();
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
    players: [makePlayerRecord(myClientId, appState.myName, true, 0)],
    running: false,
    direction: 1,
    speedMs: 680,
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
    running: false,
    direction: 1,
    speedMs: 680,
    gameSpeed: 1,
    knightGlobalIndex: 0,
    stepSeq: 0,
    turnIndex: 0,
    turnState: 'waiting_roll',
    lastRoll: null,
    winnerId: null,
  };
  if (snapshot) appState.room = snapshot;
  lastHostMsgAt = Date.now();

  wakeLock.enable();
  openLobbyView();
  connectNetwork();
}

function openLobbyView() {
  els.lobbyRoomCode.textContent = appState.roomCode;
  switchView('lobby');
  renderLobby();
}

function leaveRoom(reasonToast = '') {
  clearSessionTimers();
  clearSavedSession();
  network.disconnect();
  wakeLock.disable();
  closeSettingsMenu();
  boardPeanaCanvas = null;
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
    onStatus: (status) => {
      appState.connected = status === 'connected';
      if (status === 'error') {
        showToast('Error de conexión, reintentando...');
      }
      if (status === 'connected') {
        if (appState.isHost) {
          broadcastState();
        } else {
          startJoinHandshake();
          startClockSync();
        }
        startPresenceLoop();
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
  joinTimeoutTimer = realSetTimeout(() => {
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
  // El PING sirve tambien de latido: el anfitrion sabe que seguimos en la mesa
  pingIntervalTimer = setInterval(sendPing, HEARTBEAT_MS);
}

// ==================== PRESENCIA, RELEVO DEL ANFITRION Y VUELTA A LA SALA ====================
// - Cada jugador manda un latido (PING) cada pocos segundos; el anfitrion manda HOST_BEAT.
// - Quien deja de dar senales queda "desconectado": su sitio y sus fichas siguen, pero se salta su turno.
// - Si el anfitrion desaparece, el siguiente jugador conectado (en orden de mesa) toma el relevo
//   con el ultimo estado que tenia, y la partida sigue.
// - Al recargar la pestana se vuelve solo a la misma sala (y el anfitrion recupera la suya).
const HEARTBEAT_MS = 3000;
const PRESENCE_TICK_MS = 2000;
const OFFLINE_AFTER_MS = 10000;
const LOBBY_REMOVE_AFTER_MS = 30000;
const SKIP_TURN_GRACE_MS = 6000;
const HOST_SILENCE_MS = 10000;
const HOST_DROPPED_GRACE_MS = 6000;
const MIGRATION_STEP_MS = 2500;
const SESSION_KEY = 'ec_session';
const SNAPSHOT_KEY = 'ec_room_snapshot';

const lastSeen = new Map();
let lastHostMsgAt = 0;
let hostDroppedAt = 0;

function currentHostId() {
  return appState.room?.players?.find((p) => p.isHost)?.id || null;
}

function noticeAll(text) {
  network.broadcast({ type: 'NOTICE', text });
  showToast(text);
}

function markPlayerSeen(id) {
  lastSeen.set(id, Date.now());
  const p = appState.room?.players?.find((pl) => pl.id === id);
  if (p && p.connected === false) {
    p.connected = true;
    p.offSince = null;
    noticeAll(`${p.name} ha vuelto a la mesa`);
    broadcastState();
    renderCurrentView();
  }
}

function markPlayerOffline(id) {
  const p = appState.room?.players?.find((pl) => pl.id === id);
  if (!p || p.id === myClientId || p.connected === false) return;
  p.connected = false;
  p.offSince = Date.now();
  noticeAll(`${p.name} se ha desconectado`);
  broadcastState();
  renderCurrentView();
}

function startPresenceLoop() {
  clearInterval(presenceTimer);
  presenceTimer = setInterval(presenceTick, PRESENCE_TICK_MS);
}

function presenceTick() {
  if (!appState.room || appState.view === 'home') return;
  if (appState.isHost) hostPresenceTick();
  else clientPresenceTick();
}

function hostPresenceTick() {
  const room = appState.room;
  const now = Date.now();
  network.broadcast({ type: 'HOST_BEAT', epoch: room.hostEpoch || 0 });

  room.players.forEach((p) => {
    if (p.id === myClientId) return;
    if (!lastSeen.has(p.id)) lastSeen.set(p.id, now);
    if (p.connected !== false && now - lastSeen.get(p.id) > OFFLINE_AFTER_MS) markPlayerOffline(p.id);
  });

  // En el lobby, quien lleva mucho rato fuera deja su sitio
  if (room.phase === 'lobby') {
    const gone = room.players.filter((p) => p.connected === false && !p.isHost && now - (p.offSince || now) > LOBBY_REMOVE_AFTER_MS);
    if (gone.length) {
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
  // Turno de alguien desconectado: tras un margen se salta
  const cur = currentTurnPlayer();
  const waitingOnTurnPlayer = ['waiting_draw', 'choosing_target', 'waiting_roll'].includes(room.turnState);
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
  const silence = hostDroppedAt
    ? Math.max(now - lastHostMsgAt, now - hostDroppedAt + (HOST_SILENCE_MS - HOST_DROPPED_GRACE_MS))
    : now - lastHostMsgAt;
  if (silence < HOST_SILENCE_MS) return;
  // Relevo por orden de mesa entre los conectados: el primero espera menos
  const hostId = currentHostId();
  const candidates = appState.room.players.filter((p) => p.id !== hostId && p.connected !== false && !p.spectator);
  const spectators = appState.room.players.filter((p) => p.id !== hostId && p.connected !== false && p.spectator);
  const rank = [...candidates, ...spectators].findIndex((p) => p.id === myClientId);
  if (rank < 0) return;
  if (silence >= HOST_SILENCE_MS + rank * MIGRATION_STEP_MS) becomeHost();
}

// Dos anfitriones a la vez: cede el de relevo mas antiguo (o, empatados, el de id mayor)
function shouldYieldHostTo(msg) {
  const theirEpoch = msg.type === 'STATE' ? msg.room?.hostEpoch || 0 : msg.epoch || 0;
  const myEpoch = appState.room.hostEpoch || 0;
  if (theirEpoch !== myEpoch) return theirEpoch > myEpoch;
  return String(msg.from) < String(myClientId);
}

function stepDownAsHost() {
  stopHostLoop();
  stopTurnTimers();
  appState.isHost = false;
  network.setHostRole(false);
  appState.joinedConfirmed = true;
  lastHostMsgAt = Date.now();
  hostDroppedAt = 0;
  startClockSync();
  saveSession();
}

function becomeHost({ resumed = false } = {}) {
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
  if (!resumed) room.hostEpoch = (room.hostEpoch || 0) + 1;

  recoverTurnState();
  saveSession();
  broadcastState();
  startPresenceLoop();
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

function saveSession() {
  try {
    sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ code: appState.roomCode, isHost: appState.isHost, name: appState.myName, v: URL_PARAMS.get('v') || '' })
    );
  } catch (_) {
    // Sin almacenamiento: no se podra volver al recargar
  }
}

function clearSavedSession() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SNAPSHOT_KEY);
  } catch (_) {
    // Ignorar
  }
}

function saveRoomSnapshot() {
  try {
    sessionStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ code: appState.roomCode, room: appState.room }));
  } catch (_) {
    // Ignorar
  }
}

// Al recargar: vuelve a la misma sala. El antiguo anfitrion escucha primero por si otro
// ya ha tomado el relevo; si nadie contesta, recupera la sala desde su copia.
function resumeSavedSession() {
  let ses = null;
  let snap = null;
  try {
    ses = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
    snap = JSON.parse(sessionStorage.getItem(SNAPSHOT_KEY) || 'null');
  } catch (_) {
    return false;
  }
  if (!ses || !ses.code || ses.v !== (URL_PARAMS.get('v') || '')) return false;
  const snapshot = snap && snap.code === ses.code ? snap.room : null;
  const asHost = Boolean(ses.isHost && snapshot);
  enterRoomAsClient(ses.code, ses.name || resolvePlayerName(), asHost ? snapshot : null, asHost);
  if (asHost) becomeHost({ resumed: true });
  else showToast(`Volviendo a la sala ${ses.code}…`);
  return true;
}

// ==================== MENSAJES DE RED ====================
function handleNetworkMessage(msg) {
  if (!msg || !msg.type) return;

  if (appState.isHost) {
    if (msg.from && msg.from !== myClientId) {
      if (msg.type === 'STATE' || msg.type === 'HOST_BEAT') {
        // Hay otro anfitrion (p. ej. tras una migracion): uno de los dos cede
        if (shouldYieldHostTo(msg)) {
          stepDownAsHost();
          handleClientMessage(msg);
        } else {
          broadcastState();
        }
        return;
      }
      if (msg.type !== 'DROPPED' && msg.type !== 'LEAVE') markPlayerSeen(msg.from);
    }
    handleHostMessage(msg);
  } else {
    // Cualquier mensaje del anfitrion (estado, pasos, latido...) demuestra que sigue vivo
    if (msg.type === 'DROPPED') {
      if (msg.from === currentHostId()) hostDroppedAt = Date.now();
      return;
    }
    if (msg.type !== 'HOST_CLOSED') {
      lastHostMsgAt = Date.now();
      hostDroppedAt = 0;
    }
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
        const rec = makePlayerRecord(msg.from, msg.name, false, seatIdx, pickFreePlayerColor(appState.room.players));
        if (appState.room.phase === 'playing') {
          // Partida empezada: mira desde fuera y entra en la siguiente ronda
          rec.spectator = true;
          rec.lives = 0;
          rec.out = true;
          rec.outAnnounced = true;
          appState.room.players.push(rec);
          showToast(`${rec.name} mira la partida (juega en la próxima)`);
        } else {
          appState.room.players.push(rec);
          showToast(`${msg.name || 'Un jugador'} se ha unido`);
        }
      }
      lastSeen.set(msg.from, Date.now());
      broadcastState();
      renderCurrentView();
      break;
    }

    case 'VOTE_ANIMAL': {
      if (ANIMALS.some((a) => a.id === msg.animal)) {
        if (!appState.room.animalVotes) appState.room.animalVotes = {};
        appState.room.animalVotes[msg.from] = msg.animal;
        broadcastState();
        renderCurrentView();
      }
      break;
    }

    case 'SET_ANIMAL': {
      if (ANIMALS.some((a) => a.id === msg.animal)) {
        appState.room.animal = msg.animal;
        broadcastState();
        renderCurrentView();
        showToast(`Peana cambiada a ${getAnimalLabel(msg.animal)}`);
      }
      break;
    }

    case 'RENAME': {
      const target = appState.room.players.find((pl) => pl.id === msg.from);
      const clean = String(msg.name || '').trim().slice(0, 16);
      if (target && clean) {
        target.name = clean;
        broadcastState();
        renderCurrentView();
      }
      break;
    }

    case 'REMATCH': {
      if (appState.room.phase === 'playing' && appState.room.turnState === 'finished') startNewRoundAsHost(false);
      break;
    }

    case 'SET_SPEED': {
      setGameSpeed(msg.speed);
      break;
    }

    case 'DRAW_TILE': {
      hostHandleDrawTile(msg.from);
      break;
    }

    case 'ROLL_DICE': {
      hostHandleRollDice(msg.from);
      break;
    }

    case 'SEND_TILES': {
      hostHandleSendTiles(msg.from, msg.targetId);
      break;
    }

    case 'PLACE_RECEIVED': {
      hostHandlePlaceReceived(msg.from, msg.side);
      break;
    }

    case 'DROPPED': {
      markPlayerOffline(msg.from);
      break;
    }

    case 'LEAVE': {
      const idx = appState.room.players.findIndex((pl) => pl.id === msg.from);
      if (idx !== -1 && appState.room.phase === 'playing') {
        // En partida su sitio (y sus fichas) se quedan en la mesa; se salta su turno
        markPlayerOffline(msg.from);
      } else if (idx !== -1 && !appState.room.players[idx].isHost) {
        const leftName = appState.room.players[idx].name;
        appState.room.players.splice(idx, 1);
        if (appState.room.animalVotes) delete appState.room.animalVotes[msg.from];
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
      if (!appState.room.animal) appState.room.animal = 'horse';
      if (!appState.room.animalVotes) appState.room.animalVotes = {};
      applyGameSpeed(appState.room.gameSpeed || 1);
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
        boardPeanaCanvas = null;
        switchView('lobby');
      }

      if (appState.room.phase === 'playing' && appState.room.knightGlobalIndex < 0 && pendingStepTimers.size === 0) {
        appState.activeKnight = null;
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

    case 'ANIMAL_CHOSEN': {
      const label = getAnimalLabel(msg.animal);
      showToast(msg.wasTie ? `Empate sorteado: se juega con ${label}` : `Peana elegida: ${label}`);
      break;
    }

    case 'ROULETTE_TICK': {
      scheduleRouletteTick(msg);
      break;
    }

    case 'BANNER': {
      showBanner(msg.text);
      break;
    }

    case 'ELIMINATED': {
      showEliminationCard(msg);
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

    case 'TILE_DRAWN': {
      handleTileDrawnEvent(msg);
      break;
    }

    case 'TILES_SENT': {
      handleTilesSentEvent(msg);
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
      // El anfitrion se ha ido a proposito: otro jugador toma el relevo sin esperar
      if (msg.from === currentHostId()) lastHostMsgAt = 0;
      break;
    }

    case 'NOTICE': {
      if (msg.text) showToast(msg.text);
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
  saveRoomSnapshot();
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

function getNextAliveTurnIndex(fromIndex) {
  const players = appState.room.players;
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

function startNewRoundAsHost(resolveVotes = false) {
  if (!appState.isHost) return;
  stopHostLoop();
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
    p.outAnnounced = false;
    p.tileColors = [idx % 2 === 0 ? 'sand' : 'terracotta'];
    p.tileKinds = ['normal'];
    p.tileFrom = [null];
  });
  appState.room.stats = {};
  appState.room.outOrder = [];

  appState.room.phase = 'playing';
  appState.room.running = false;
  appState.room.direction = 1;
  appState.room.knightGlobalIndex = -1;
  appState.room.stepSeq += 1;
  appState.room.turnIndex = 0;
  appState.room.turnState = 'opening';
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
    showToast(wasTie ? `Empate sorteado: se juega con ${label}` : `Peana elegida: ${label}`);
  }
  switchView('board');
  renderBoard();
  runOpeningSequence();
}

// ==================== APERTURA: RULETA, PEANA, VUELTA Y "¡EMPEZAMOS!" ====================
// 1) ruleta de bordes amarillos por todos los moviles que frena en uno al azar
// 2) aparece la peana en su ficha  3) da una vuelta a la mesa  4) cartel  5) turno 1 de ese jugador
const OPENING_FIRST_MS = 900;
const PEANA_APPEAR_PAUSE_MS = 700;
const OPENING_LAP_PAUSE_MS = 1200;
const OPENING_HOP_MS = 950;
const BANNER_MS = 1700;

function runOpeningSequence() {
  if (!appState.isHost) return;
  const players = appState.room.players;
  runRoulette(players, 'opening', OPENING_FIRST_MS, (chosen) => openingShowPeana(players.indexOf(chosen)));
}

// Ruleta de bordes amarillos por los candidatos (en orden de mesa) que frena en uno al azar.
// Solo sigue mientras la partida este en el estado indicado.
function runRoulette(candidates, state, firstDelay, onDone) {
  const n = candidates.length;
  if (n === 0) return;
  const winner = Math.floor(Math.random() * n);
  const laps = n <= 2 ? 3 : 2;
  const totalTicks = laps * n + winner + 1;
  let tick = 0;

  const nextTick = () => {
    if (appState.room.phase !== 'playing' || appState.room.turnState !== state) return;
    const final = tick === totalTicks - 1;
    const msg = { type: 'ROULETTE_TICK', playerId: candidates[tick % n].id, final, executeAt: Date.now() + LEAD_TIME_MS };
    network.broadcast(msg);
    scheduleRouletteTick(msg);
    tick += 1;
    if (final) {
      turnMoveTimer = setTimeout(() => {
        if (appState.room.phase !== 'playing' || appState.room.turnState !== state) return;
        onDone(candidates[winner]);
      }, PEANA_APPEAR_PAUSE_MS + 500);
      return;
    }
    // Frena poco a poco: rapido al principio, lento al final
    const t = tick / totalTicks;
    turnMoveTimer = setTimeout(nextTick, 230 + 820 * t * t);
  };
  turnMoveTimer = setTimeout(nextTick, firstDelay);
}

function openingShowPeana(winner) {
  if (appState.room.phase !== 'playing' || appState.room.turnState !== 'opening') return;
  const players = appState.room.players;
  const track = buildTrack(players);
  const slot = track.find((t) => t.playerId === players[winner].id);
  if (!slot) return;
  triggerHostStep(slot.globalIndex, { appear: true });
  // Vuelta completa a la mesa (una ficha por jugador al empezar) hasta volver a su sitio
  let hops = track.length;
  const hop = () => {
    if (appState.room.phase !== 'playing' || appState.room.turnState !== 'opening') return;
    if (hops <= 0) {
      turnMoveTimer = setTimeout(() => {
        const banner = { type: 'BANNER', text: '¡Empezamos!' };
        network.broadcast(banner);
        showBanner(banner.text);
        turnMoveTimer = setTimeout(() => {
          if (appState.room.phase !== 'playing') return;
          beginTurn(winner);
          hostSync();
        }, BANNER_MS);
      }, 500);
      return;
    }
    hops -= 1;
    triggerHostStep();
    turnMoveTimer = setTimeout(hop, OPENING_HOP_MS);
  };
  turnMoveTimer = setTimeout(hop, OPENING_LAP_PAUSE_MS);
}

function scheduleRouletteTick(msg) {
  const localExecuteAt = msg.executeAt - appState.clockOffsetMs;
  const delay = Math.max(0, Math.min(800, localExecuteAt - Date.now()));
  const timer = realSetTimeout(() => {
    pendingStepTimers.delete(timer);
    if (appState.view !== 'board') return;
    highlightRadar(msg.playerId);
    if (msg.playerId !== myClientId) return;
    pulseEdges('yellow', msg.final);
    if (msg.final) {
      sound.playTileBuild();
      sound.vibrate([40, 40, 80]);
    } else {
      sound.playClick();
    }
  }, delay);
  pendingStepTimers.add(timer);
}

function highlightRadar(playerId) {
  els.tableRadar.querySelectorAll('.radar-medallion').forEach((node) => {
    node.classList.toggle('radar-medallion-roulette', node.dataset.playerId === playerId);
  });
}

// Cartel grande en el centro de todos los moviles
function showBanner(text) {
  const el = document.createElement('div');
  el.className = 'game-banner';
  el.innerHTML = `<span>${text}</span>`;
  document.body.appendChild(el);
  sound.playTileBuild();
  setTimeout(() => el.remove(), BANNER_MS);
}

function startGameFromLobby() {
  if (!appState.isHost) return;
  sound.unlock();
  sound.playClick();
  tryLockLandscape();
  wakeLock.enable();
  startNewRoundAsHost(true);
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
  boardPeanaCanvas = null;
  appState.room.phase = 'lobby';
  appState.room.animalVotes = {};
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

// ==================== FLUJO DEL TURNO (host) ====================
// 1) bolsa -> 2) ficha revelada -> 3) elegir destino (yo u otro) -> 4) el receptor la coloca
// 5) dado de pasos -> 6) foco en el caballo -> 7) saltos -> 8) efecto de la casilla -> siguiente turno
const DRAW_REVEAL_MS = 2600;
const THROW_MS = 1300;
const SELF_THROW_MS = 800;
const ROLL_HOLD_MS = 2600;
const KNIGHT_SPOTLIGHT_MS = 1400;
const LANDING_PAUSE_MS = 2000;
const RELOCATE_PAUSE_MS = 1600;
const REVERSE_PAUSE_MS = 450;
const ELIM_ROULETTE_DELAY_MS = 1800;

function currentTurnPlayer() {
  return appState.room.players[appState.room.turnIndex] || null;
}

function beginTurn(index) {
  const room = appState.room;
  room.turnIndex = index;
  room.turnState = 'waiting_draw';
  room.turnNo = (room.turnNo || 0) + 1;
  room.drawnTile = null;
  room.pendingTiles = null;
  room.lastRoll = null;
}

function hostSync() {
  broadcastState();
  renderBoard();
}

function getTargetCandidates() {
  return appState.room.players.filter(
    (p, i) => p.lives > 0 && ensureTileColors(p, i).length < MAX_TILES
  );
}

function hostHandleDrawTile(requesterId) {
  if (!appState.isHost || appState.room.phase !== 'playing') return;
  if (appState.room.turnState !== 'waiting_draw') return;
  const player = currentTurnPlayer();
  if (!player || player.id !== requesterId) return;

  const kind = drawRandomTileKind();
  appState.room.turnState = 'drawing';
  appState.room.drawnTile = { kind, playerId: player.id, playerName: player.name };
  const msg = { type: 'TILE_DRAWN', kind, playerId: player.id, playerName: player.name };
  network.broadcast(msg);
  handleTileDrawnEvent(msg);
  hostSync();

  turnMoveTimer = setTimeout(() => {
    if (appState.room.phase !== 'playing' || appState.room.turnState !== 'drawing') return;
    if (getTargetCandidates().length > 0) {
      appState.room.turnState = 'choosing_target';
    } else {
      appState.room.drawnTile = null;
      appState.room.turnState = 'waiting_roll';
    }
    hostSync();
  }, DRAW_REVEAL_MS);
}

function hostHandleSendTiles(requesterId, targetId) {
  if (!appState.isHost || appState.room.phase !== 'playing') return;
  if (appState.room.turnState !== 'choosing_target') return;
  const player = currentTurnPlayer();
  if (!player || player.id !== requesterId) return;
  const target = getTargetCandidates().find((p) => p.id === targetId);
  if (!target) return;
  const kind = appState.room.drawnTile?.kind || 'normal';

  appState.room.turnState = 'sending';
  if (target.id !== player.id) playerStats(player.id).sent += 1;
  hostSync();
  const sentMsg = {
    type: 'TILES_SENT',
    fromId: player.id,
    fromName: player.name,
    targetId: target.id,
    targetName: target.name,
    kind,
  };
  network.broadcast(sentMsg);
  handleTilesSentEvent(sentMsg);

  turnMoveTimer = setTimeout(() => {
    if (appState.room.phase !== 'playing' || appState.room.turnState !== 'sending') return;
    appState.room.turnState = 'placing_received';
    appState.room.pendingTiles = {
      targetId: target.id,
      targetName: target.name,
      fromId: player.id,
      fromName: player.name,
      kind,
      count: 1,
      seq: appState.room.turnNo || 0,
    };
    hostSync();
  }, target.id === player.id ? SELF_THROW_MS : THROW_MS);
}

function hostHandlePlaceReceived(requesterId, side) {
  if (!appState.isHost || appState.room.phase !== 'playing') return;
  if (appState.room.turnState !== 'placing_received') return;
  const pending = appState.room.pendingTiles;
  if (!pending || pending.targetId !== requesterId || pending.count <= 0) return;
  const target = appState.room.players.find((p) => p.id === requesterId);
  if (!target) return;

  const placed = addTileToPlayer(target, side === 'left' ? 'left' : 'right', pending.kind, pending.fromId);
  pending.count = placed ? pending.count - 1 : 0;
  if (pending.count <= 0) {
    appState.room.pendingTiles = null;
    appState.room.drawnTile = null;
    appState.room.turnState = 'waiting_roll';
  }
  hostSync();
}

function hostHandleRollDice(requesterId) {
  if (!appState.isHost || appState.room.phase !== 'playing') return;
  if (appState.room.turnState !== 'waiting_roll') return;
  const player = currentTurnPlayer();
  if (!player || player.id !== requesterId) return;

  if (appState.room.running) {
    appState.room.running = false;
    stopHostLoop();
  }

  const numberValue = STEP_DIE_FACES[Math.floor(Math.random() * STEP_DIE_FACES.length)];
  appState.room.turnState = 'rolling';
  appState.room.lastRoll = { playerId: player.id, playerName: player.name, numberValue };
  hostSync();

  const rollEvent = { type: 'DICE_ROLL', playerId: player.id, playerName: player.name, numberValue };
  network.broadcast(rollEvent);
  playDiceRollAnimation(rollEvent);

  turnMoveTimer = setTimeout(() => {
    if (appState.room.phase !== 'playing') return;
    // Vuelve el tablero para todos y se resalta el caballo antes de moverlo
    appState.room.turnState = 'knight_ready';
    hostSync();
    turnMoveTimer = setTimeout(() => {
      if (appState.room.phase !== 'playing' || appState.room.turnState !== 'knight_ready') return;
      appState.room.turnState = 'moving_knight';
      hostSync();
      runKnightHopSequence(numberValue, numberValue);
    }, KNIGHT_SPOTLIGHT_MS);
  }, ROLL_HOLD_MS);
}

function runKnightHopSequence(remainingSteps, totalSteps = remainingSteps) {
  if (!appState.isHost || appState.room.phase !== 'playing') return;
  if (remainingSteps <= 0) {
    turnMoveTimer = setTimeout(resolveKnightLanding, 450);
    return;
  }
  triggerHostStep(null, { stepNo: totalSteps - remainingSteps + 1, stepTotal: totalSteps });
  let hopInterval = Math.min(620, Math.max(420, appState.room.speedMs));
  // Cambio de sentido a mitad de recorrido: gira en ese momento y los pasos que quedan van hacia atras
  const slot = buildTrack(appState.room.players)[appState.room.knightGlobalIndex];
  if (slot && slot.kind === 'reverse' && remainingSteps > 1) {
    appState.room.direction *= -1;
    // El aviso llega cuando el caballo ya ha caido en la ficha (mismo margen que el paso)
    realSetTimeout(() => applyTileDamage(slot, 0, 'reverse'), LEAD_TIME_MS + 30);
    hopInterval += REVERSE_PAUSE_MS;
  }
  turnMoveTimer = setTimeout(() => {
    runKnightHopSequence(remainingSteps - 1, totalSteps);
  }, hopInterval);
}

function playerStats(id) {
  const room = appState.room;
  if (!room.stats) room.stats = {};
  if (!room.stats[id]) room.stats[id] = { sent: 0, dmg: 0, kills: 0 };
  return room.stats[id];
}

function applyTileDamage(slot, amount, effect) {
  const victim = appState.room.players.find((p) => p.id === slot.playerId);
  if (!victim) return;
  const livesBefore = victim.lives;
  if (amount > 0) victim.lives = Math.max(0, victim.lives - amount);
  if (amount < 0) victim.lives = Math.min(maxLives(), victim.lives - amount);
  const seatIdx = appState.room.players.indexOf(victim);
  const fromId = ensureTileFrom(victim, seatIdx)[slot.tileIndex];
  if (fromId && fromId !== victim.id && livesBefore > victim.lives) {
    const st = playerStats(fromId);
    st.dmg += livesBefore - victim.lives;
    if (victim.lives <= 0) st.kills += 1;
  }
  if (livesBefore > 0 && victim.lives <= 0) {
    if (!appState.room.outOrder) appState.room.outOrder = [];
    appState.room.outOrder.push(victim.id);
  }
  const impactMsg = {
    type: 'KNIGHT_IMPACT',
    effect,
    damage: amount,
    victimId: victim.id,
    victimName: victim.name,
    tileIndex: slot.tileIndex,
    remainingLives: victim.lives,
    healed: Math.max(0, victim.lives - livesBefore),
    direction: appState.room.direction,
  };
  network.broadcast(impactMsg);
  handleKnightImpactEvent(impactMsg);
}

// Primera casilla del jugador siguiente en el sentido de la marcha (destino del muelle)
function springTargetIndex(track, fromIndex, direction) {
  const owner = track[fromIndex]?.playerId;
  for (let k = 1; k < track.length; k++) {
    const idx = (((fromIndex + direction * k) % track.length) + track.length) % track.length;
    if (track[idx].playerId !== owner) return idx;
  }
  return -1;
}

function resolveKnightLanding(chain = 0) {
  if (!appState.isHost || appState.room.phase !== 'playing') return;
  const track = buildTrack(appState.room.players);
  const landed = track[appState.room.knightGlobalIndex];

  if (landed) {
    const canChain = chain < MAX_LANDING_CHAIN;
    // El caballo se mueve otra vez (hielo / muelle) y vuelve a resolver donde caiga
    const chainMove = (forcedGlobal, extra) => {
      turnMoveTimer = setTimeout(() => {
        if (appState.room.phase !== 'playing') return;
        triggerHostStep(forcedGlobal, extra);
        turnMoveTimer = setTimeout(() => resolveKnightLanding(chain + 1), 700);
      }, CHAIN_PAUSE_MS);
    };
    const springTo = landed.kind === 'spring' ? springTargetIndex(track, landed.globalIndex, appState.room.direction) : -1;

    if (landed.kind === 'reverse') {
      appState.room.direction *= -1;
      applyTileDamage(landed, 0, 'reverse');
    } else if (landed.kind === 'bomb') {
      applyTileDamage(landed, 2, 'bomb');
    } else if (landed.kind === 'shield') {
      // El escudo para el golpe y se rompe: vuelve a ser una casilla normal
      const owner = appState.room.players.find((p) => p.id === landed.playerId);
      const seatIdx = appState.room.players.indexOf(owner);
      if (owner) ensureTileKinds(owner, seatIdx)[landed.tileIndex] = 'normal';
      applyTileDamage(landed, 0, 'shield');
    } else if (landed.kind === 'heal') {
      applyTileDamage(landed, -1, 'heal');
    } else if (landed.kind === 'ice' && canChain) {
      applyTileDamage(landed, 0, 'ice');
      broadcastState();
      chainMove(null, { slide: true });
      return;
    } else if (landed.kind === 'spring' && canChain && springTo >= 0) {
      applyTileDamage(landed, 0, 'spring');
      broadcastState();
      chainMove(springTo, { spring: true });
      return;
    } else {
      applyTileDamage(landed, 1, 'normal');
    }
  }
  finishTurnAfterLanding();
}

function finishTurnAfterLanding() {
  const alivePlayers = appState.room.players.filter((p) => p.lives > 0);
  if (appState.room.players.length > 1 && alivePlayers.length <= 1) {
    broadcastState();
    turnMoveTimer = setTimeout(() => {
      if (appState.room.phase !== 'playing') return;
      appState.room.turnState = 'finished';
      appState.room.winnerId = alivePlayers[0]?.id || null;
      hostSync();
    }, LANDING_PAUSE_MS);
    return;
  }
  broadcastState();
  turnMoveTimer = setTimeout(() => {
    if (appState.room.phase !== 'playing') return;
    // Si alguien ha quedado eliminado: sus fichas salen de la mesa y una ruleta
    // (como la de apertura) decide al azar en que jugador vivo aparece el caballo
    const deadNow = appState.room.players.filter((p) => p.lives <= 0 && !p.out);
    if (deadNow.length) {
      removeEliminatedTiles();
      deadNow.forEach((p) => {
        p.outAnnounced = true;
      });
      appState.room.turnState = 'roulette';
      hostSync();
      const elim = { type: 'ELIMINATED', deadIds: deadNow.map((p) => p.id) };
      network.broadcast(elim);
      showEliminationCard(elim);
      const alive = appState.room.players.filter((p) => p.lives > 0);
      runRoulette(alive, 'roulette', ELIM_ROULETTE_DELAY_MS, (chosen) => {
        const tiles = buildTrack(appState.room.players).filter((t) => t.playerId === chosen.id);
        const slot = tiles[Math.floor(Math.random() * tiles.length)];
        if (slot) triggerHostStep(slot.globalIndex, { appear: true });
        turnMoveTimer = setTimeout(() => {
          if (appState.room.phase !== 'playing') return;
          beginTurn(getNextAliveTurnIndex(appState.room.turnIndex));
          hostSync();
        }, RELOCATE_PAUSE_MS);
      });
      return;
    }
    beginTurn(getNextAliveTurnIndex(appState.room.turnIndex));
    hostSync();
  }, LANDING_PAUSE_MS);
}

// Quita de la mesa las fichas de los eliminados; el caballo queda fuera hasta la ruleta
function removeEliminatedTiles() {
  appState.room.players.forEach((p) => {
    if (p.lives <= 0) p.out = true;
  });
  appState.room.knightGlobalIndex = -1;
  appState.activeKnight = null;
}

function handleTileDrawnEvent(msg) {
  if (msg.playerId === myClientId) {
    playBagRevealAnimation(msg.kind);
  } else {
    showToast(`${msg.playerName} saca: ${tileKind(msg.kind).label}`);
  }
}

function handleTilesSentEvent(msg) {
  const k = tileKind(msg.kind);
  if (msg.fromId === msg.targetId) {
    if (msg.fromId !== myClientId) showToast(`${msg.fromName} se queda ${k.article}`);
  } else if (msg.targetId === myClientId) {
    sound.vibrate(60);
    showToast(`¡${msg.fromName} te lanza ${k.article}!`);
  } else if (msg.fromId !== myClientId) {
    showToast(`${msg.fromName} lanza ${k.article} a ${msg.targetName}`);
  }
}

// ==================== ANIMACIONES: BOLSA, LANZAR Y RECIBIR ====================
let bagRevealUntil = 0;
let bagRevealKind = null;

function playBagRevealAnimation(kind) {
  bagRevealKind = kind;
  bagRevealUntil = Date.now() + ms(750);
  els.bagTap.classList.remove('bag-shake');
  void els.bagTap.offsetWidth;
  els.bagTap.classList.add('bag-shake');
  sound.playDiceRoll();
  setTimeout(() => {
    sound.playTileBuild();
    sound.vibrate(40);
    if (appState.view === 'board') renderTurnStage();
  }, 760);
}

function flyTiles(count, from, toRect, { stagger = 120, duration = 700, arc = -120, big = false, icon = '', onEach } = {}) {
  const tx = toRect.left + toRect.width / 2;
  const ty = toRect.top + toRect.height / 2;
  for (let i = 0; i < count; i++) {
    const el = document.createElement('div');
    el.className = `fly-tile ${i % 2 ? 'fly-tile-alt' : ''} ${big ? 'fly-tile-big' : ''}`;
    if (icon) el.innerHTML = icon;
    document.body.appendChild(el);
    const fx = from.x + (i - (count - 1) / 2) * 14;
    const mx = (fx + tx) / 2;
    const my = Math.min(from.y, ty) + arc;
    const spin = (i % 2 ? -1 : 1) * (300 + i * 40);
    const anim = el.animate(
      [
        { transform: `translate(${fx}px, ${from.y}px) translate(-50%, -50%) rotate(0deg) scale(1)` },
        { transform: `translate(${mx}px, ${my}px) translate(-50%, -50%) rotate(${spin / 2}deg) scale(${big ? 1.5 : 1.2})`, offset: 0.5 },
        { transform: `translate(${tx}px, ${ty}px) translate(-50%, -50%) rotate(${spin}deg) scale(0.7)` },
      ],
      { duration, delay: i * stagger, easing: 'cubic-bezier(0.3, 0, 0.4, 1)', fill: 'both' }
    );
    anim.onfinish = () => {
      el.remove();
      if (onEach) onEach(i);
    };
  }
}

function bounce(el) {
  if (!el) return;
  el.classList.remove('bounce-hit');
  void el.offsetWidth;
  el.classList.add('bounce-hit');
}

// Parte 1: en la pantalla del que tira, la ficha sale disparada hacia el jugador elegido
function playThrowAnimation(targetBtn, kind) {
  const stage = els.turnStage.getBoundingClientRect();
  const to = targetBtn.getBoundingClientRect();
  sound.playDiceRoll();
  flyTiles(1, { x: stage.left + stage.width / 2, y: stage.top + 50 }, to, {
    duration: 700,
    arc: -70,
    big: true,
    icon: tileKindIcon(kind),
    onEach: () => {
      bounce(targetBtn);
      sound.playTileBuild();
      sound.vibrate(30);
    },
  });
}

// Parte 2: en la pantalla del receptor, estallido con la ficha y vuelo al montón
let receivedAnimSeq = null;
let receiveReadyAt = 0;

function playReceiveAnimation(kind) {
  const k = tileKind(kind);
  const BURST_MS = 900;
  const duration = 850;
  receiveReadyAt = Date.now() + ms(BURST_MS + duration + 80);
  els.btnPlaceLeft.disabled = true;
  els.btnPlaceRight.disabled = true;
  els.incomingPile.classList.add('incoming-pile-hot');

  const cx = window.innerWidth / 2;
  const cy = window.innerHeight * 0.52;
  const burst = document.createElement('div');
  burst.className = 'receive-burst';
  burst.innerHTML = `<span class="receive-burst-rays"></span><div class="burst-icon">${tileKindIcon(kind)}</div><small>${k.label}</small>`;
  burst.style.left = `${cx}px`;
  burst.style.top = `${cy}px`;
  document.body.appendChild(burst);
  sound.vibrate(80);
  sound.playDiceRoll();

  setTimeout(() => {
    burst.classList.add('receive-burst-out');
    setTimeout(() => burst.remove(), 320);
    flyTiles(1, { x: cx, y: cy }, els.incomingPile.getBoundingClientRect(), {
      duration,
      arc: -110,
      big: true,
      icon: tileKindIcon(kind),
      onEach: () => {
        bounce(els.incomingPile);
        sound.playTileBuild();
        sound.vibrate(25);
        els.incomingPile.classList.remove('incoming-pile-hot');
        els.btnPlaceLeft.disabled = false;
        els.btnPlaceRight.disabled = false;
      },
    });
  }, BURST_MS);
}

let lastPlacedSide = null;
let lastSpotlightKey = null;
let overlayWasActive = false;

function placeReceivedTile(side) {
  if (Date.now() < receiveReadyAt) return;
  sound.unlock();
  sound.playTileBuild();
  lastPlacedSide = side;
  els.btnPlaceLeft.disabled = true;
  els.btnPlaceRight.disabled = true;
  if (appState.isHost) {
    hostHandlePlaceReceived(myClientId, side);
  } else {
    network.sendToHost({ type: 'PLACE_RECEIVED', side });
  }
}

function addTileToPlayer(player, side = 'right', kind = 'normal', fromId = null) {
  const seatIdx = appState.room.players.findIndex((p) => p.id === player.id);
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
    playerStartGlobal += ensureTileColors(appState.room.players[i], i).length;
  }

  if (side === 'left') {
    const nextColor = colors[0] === 'sand' ? 'terracotta' : 'sand';
    colors.unshift(nextColor);
    if (appState.room.knightGlobalIndex >= playerStartGlobal) {
      appState.room.knightGlobalIndex += 1;
      if (appState.activeKnight && appState.activeKnight.playerId === player.id) {
        appState.activeKnight.tileIndex += 1;
        appState.activeKnight.globalIndex = appState.room.knightGlobalIndex;
      }
    }
  } else {
    const nextColor = colors[colors.length - 1] === 'sand' ? 'terracotta' : 'sand';
    colors.push(nextColor);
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
  ensureTileKinds(player, seatIdx).length = colors.length;
  ensureTileFrom(player, seatIdx).length = colors.length;
  normalizeBoardIndices();
  return true;
}

// ==================== CONTROLES DE TESTEO ====================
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

function triggerHostStep(forcedGlobal = null, extra = {}) {
  if (!appState.isHost) return;
  const track = buildTrack(appState.room.players);
  if (track.length === 0) return;

  let nextGlobal;
  if (forcedGlobal !== null && track[forcedGlobal]) {
    nextGlobal = forcedGlobal;
  } else if (appState.room.knightGlobalIndex < 0) {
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
    ...extra,
  };

  network.broadcast(stepPayload);
  scheduleStepLanding(stepPayload);
}

// ==================== ANIMACIONES SINCRONIZADAS ====================
function playDiceRollAnimation(rollEvent) {
  if (rollAnimTimer) clearTimeout(rollAnimTimer);
  buildDiceFaces();
  diceAnimating = true;
  diceResultText = '¡Tirando!';
  if (appState.view === 'board') renderTurnStage();
  sound.playDiceRoll();

  const faces = CUBE_FACES.filter((f) => STEP_CUBE[f] === rollEvent.numberValue);
  const face = faces[(appState.room.turnNo || 0) % faces.length];
  diceSpin += 2;
  setDiceLanded(false);
  setCubePose(els.cubeNumber, face, diceSpin, true);

  rollAnimTimer = setTimeout(() => {
    rollAnimTimer = null;
    diceAnimating = false;
    setDiceLanded(true);
    rollRevealedTurnNo = appState.room.turnNo;
    if (appState.view === 'board') renderBoard();
    const n = rollEvent.numberValue;
    diceResultText = `¡${getAnimalLabel(appState.room.animal)} avanza ${n}!`;
    sound.playClick();
    if (appState.view === 'board') renderTurnStage();
  }, 1350);
}

// ¡PUM! Destello, onda, texto y trozos voxel saliendo despedidos + temblor de pantalla
function playBombExplosion(card, damage) {
  const r = card ? card.getBoundingClientRect() : null;
  const x = r ? r.left + r.width / 2 : window.innerWidth / 2;
  const y = r ? r.top + r.height / 2 : window.innerHeight / 2;
  const fx = document.createElement('div');
  fx.className = 'boom-fx';
  fx.style.left = `${x}px`;
  fx.style.top = `${y}px`;
  fx.innerHTML = `<span class="boom-flash"></span><span class="boom-ring"></span><strong class="boom-text">¡PUM!</strong><small class="boom-sub">-${damage} vidas</small>`;
  document.body.appendChild(fx);
  const colors = ['#3a3448', '#5c5670', '#ffc840', '#ff8a3c', '#e2785f', '#fff4e0'];
  for (let i = 0; i < 18; i++) {
    const d = document.createElement('span');
    d.className = 'boom-debris';
    d.style.background = colors[i % colors.length];
    const size = 8 + Math.random() * 12;
    d.style.width = `${size}px`;
    d.style.height = `${size}px`;
    fx.appendChild(d);
    const ang = (i / 18) * Math.PI * 2 + Math.random() * 0.4;
    const dist = 90 + Math.random() * 110;
    d.animate(
      [
        { transform: 'translate(-50%, -50%) rotate(0deg) scale(1)', opacity: 1 },
        {
          transform: `translate(calc(-50% + ${Math.cos(ang) * dist}px), calc(-50% + ${Math.sin(ang) * dist + 40}px)) rotate(${360 + Math.random() * 360}deg) scale(0.4)`,
          opacity: 0,
        },
      ],
      { duration: 900 + Math.random() * 300, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)', fill: 'forwards' }
    );
  }
  const shell = document.getElementById('app');
  shell.classList.remove('screen-shake');
  void shell.offsetWidth;
  shell.classList.add('screen-shake');
  setTimeout(() => sound.playHit(), 120);
  setTimeout(() => fx.remove(), 1700);
}

// Destello en los bordes de la pantalla (naranja: aqui esta el caballo; rojo: pierdes vidas)
function flashScreenEdges(kind) {
  const el = document.createElement('div');
  el.className = `edge-flash edge-flash-${kind}`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1100);
}

// Destello naranja por cada paso del caballo, en el movil donde cae: si salta a otro
// movil, el destello salta con el. Un solo elemento que se reinicia en cada paso.
const edgePulseEls = {};
function pulseEdges(color = 'orange', strong = false) {
  let el = edgePulseEls[color];
  if (!el || !el.isConnected) {
    el = document.createElement('div');
    el.className = `edge-flash edge-flash-${color} edge-flash-step`;
    document.body.appendChild(el);
    edgePulseEls[color] = el;
  }
  el.classList.remove('edge-flash-step-on', 'edge-flash-strong');
  void el.offsetWidth;
  el.classList.add('edge-flash-step-on');
  if (strong) el.classList.add('edge-flash-strong');
}
function pulseKnightStepEdges() {
  pulseEdges('orange');
}

// Aviso breve y visual de eliminacion: [X] fuera · sus fichas se van · caballo -> [Y]
function showEliminationCard(msg) {
  const players = appState.room.players;
  const badge = (p) => {
    const c = getPlayerColor(p);
    return `<span class="elim-badge" style="--pc-bg:${c.bg};--pc-border:${c.border};--pc-text:${c.text}">${players.indexOf(p) + 1}</span>`;
  };
  const dead = (msg.deadIds || []).map((id) => players.find((p) => p.id === id)).filter(Boolean);
  if (dead.length === 0) return;
  const el = document.createElement('div');
  el.className = 'elim-card';
  el.innerHTML = `
    <div class="elim-row">
      ${dead.map((p) => `<span class="elim-dead">${badge(p)}<i class="elim-x">✕</i></span>`).join('')}
      <span class="elim-name">${dead.map((p) => p.name).join(' y ')} fuera</span>
    </div>
    <div class="elim-row elim-row-sub">
      <span class="elim-tiles"><i></i><i></i><i></i></span><span class="elim-arrow">→</span><span class="elim-trash">✕</span>
      <span class="elim-sep"></span><span class="elim-horse">${DIE_ANIMAL_SVG}</span><span class="elim-arrow">→</span><span class="elim-q">?</span>
    </div>`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2800);
}

// VFX sobre la casilla del caballo: onda y rayos naranjas
function playKnightBurst(card) {
  const r = card.getBoundingClientRect();
  const fx = document.createElement('div');
  fx.className = 'knight-burst';
  fx.style.left = `${r.left + r.width / 2}px`;
  fx.style.top = `${r.top + r.height / 2}px`;
  fx.style.setProperty('--size', `${Math.max(r.width, r.height) * 1.1}px`);
  fx.innerHTML = '<span class="kb-rays"></span><span class="kb-ring"></span><span class="kb-ring kb-ring-2"></span>';
  document.body.appendChild(fx);
  setTimeout(() => fx.remove(), 1300);
}

let damagedTile = null;

// Corazon que se parte por la mitad en el centro de la pantalla
function playHeartBreak(damage) {
  const heart = 'M12 21 C 5 15.5 2 12 2 8.2 C 2 5.2 4.3 3 7.1 3 C 9.1 3 10.8 4.1 12 5.9 C 13.2 4.1 14.9 3 16.9 3 C 19.7 3 22 5.2 22 8.2 C 22 12 19 15.5 12 21 Z';
  const crack = '12,5.9 10.4,9 13.2,12 10.8,15 12.6,18 12,21';
  const half = (side) => `<svg viewBox="0 0 24 24" class="hb-half hb-${side}"><clipPath id="hb-clip-${side}"><polygon points="${
    side === 'l' ? `0,0 12,0 ${crack} 12,24 0,24` : `24,0 12,0 ${crack} 12,24 24,24`
  }"/></clipPath><path d="${heart}" clip-path="url(#hb-clip-${side})" fill="#ef6b6b" stroke="#4a2c1a" stroke-width="0.9" stroke-linejoin="round"/><path d="M6.5 6.2 C 5.4 6.6 4.8 7.6 4.9 8.8" fill="none" stroke="#ffd2cc" stroke-width="1.6" stroke-linecap="round" clip-path="url(#hb-clip-${side})"/></svg>`;
  const el = document.createElement('div');
  el.className = 'heart-break';
  el.innerHTML = `<div class="hb-heart">${half('l')}${half('r')}</div><span class="hb-label">−${damage}</span>`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1900);
}

function handleKnightImpactEvent(impactMsg) {
  const effect = impactMsg.effect || 'normal';
  const isMine = impactMsg.victimId === myClientId;
  const card = isMine
    ? els.tilesRow.querySelector(`.tile-card[data-tile-index="${impactMsg.tileIndex}"]`)
    : null;
  const flash = (cls) => {
    if (!card) return;
    card.classList.remove(cls);
    void card.offsetWidth;
    card.classList.add(cls);
  };

  if (effect === 'reverse') {
    if (impactMsg.direction) {
      appState.room.direction = impactMsg.direction;
      els.tilesStage.classList.toggle('tiles-stage-reverse', impactMsg.direction === -1);
    }
    sound.playTileBuild();
    flash('tile-fx-reverse');
    showToast('¡Cambio de sentido! El caballo da la vuelta');
  } else if (effect === 'shield') {
    sound.playTileBuild();
    if (isMine) sound.vibrate([40, 30, 40]);
    flash('tile-fx-shield');
    showToast(`¡Escudo! ${impactMsg.victimName} no pierde vida y el escudo se rompe`);
  } else if (effect === 'heal') {
    sound.playTileBuild();
    if (isMine) {
      sound.vibrate(50);
      flashScreenEdges('green');
    }
    flash('tile-fx-heal');
    showToast(
      impactMsg.healed > 0
        ? `¡Curación! ${impactMsg.victimName} gana 1 vida`
        : `¡Curación! ${impactMsg.victimName} ya tenía todas sus vidas`
    );
  } else if (effect === 'ice') {
    sound.playTileBuild();
    flash('tile-fx-ice');
    showToast('¡Hielo! El caballo resbala una casilla más');
  } else if (effect === 'spring') {
    sound.playTileBuild();
    if (isMine) sound.vibrate([30, 20, 60]);
    flash('tile-fx-spring');
    showToast('¡Muelle! El caballo salta al jugador siguiente');
  } else {
    sound.playHit();
    if (isMine) sound.vibrate(effect === 'bomb' ? [120, 60, 160] : 90);
    if (isMine && impactMsg.damage > 0) {
      flashScreenEdges('red');
      // La ficha donde ha caido se queda roja durante la pausa y sale un corazon partiendose
      damagedTile = { playerId: impactMsg.victimId, tileIndex: impactMsg.tileIndex, until: Date.now() + ms(LANDING_PAUSE_MS) };
      if (card) card.classList.add('tile-damage');
      setTimeout(() => playHeartBreak(impactMsg.damage), effect === 'bomb' ? 650 : 120);
    }
    flash(effect === 'bomb' ? 'tile-fx-boom' : 'tile-hit-flash');
    if (effect === 'bomb' && isMine) playBombExplosion(card, impactMsg.damage);
    const vidas = impactMsg.damage === 1 ? 'vida' : 'vidas';
    const prefix = effect === 'bomb' ? '¡BOOM! ' : '';
    showToast(
      impactMsg.remainingLives > 0
        ? `${prefix}${impactMsg.victimName} pierde ${impactMsg.damage} ${vidas}`
        : `${prefix}${impactMsg.victimName} se queda sin vidas`
    );
  }
  setTimeout(() => {
    if (appState.view === 'board') renderBoard();
  }, 700);
}

function scheduleStepLanding(stepMsg) {
  const localExecuteAt = stepMsg.executeAt - appState.clockOffsetMs;
  const delay = Math.max(0, Math.min(800, localExecuteAt - Date.now()));

  const timer = realSetTimeout(() => {
    pendingStepTimers.delete(timer);
    if (appState.view !== 'board') return;
    if (stepMsg.seq <= appState.lastRenderedSeq) return;

    appState.lastRenderedSeq = stepMsg.seq;
    if (!appState.isHost) appState.room.direction = stepMsg.direction;
    appState.activeKnight = {
      playerId: stepMsg.playerId,
      tileIndex: stepMsg.tileIndex,
      globalIndex: stepMsg.globalIndex,
      seq: stepMsg.seq,
    };

    appState.stepProgress = stepMsg.stepTotal ? { no: stepMsg.stepNo, total: stepMsg.stepTotal } : null;
    applyKnightLandingVisuals(stepMsg);
    if (appState.room.turnState === 'moving_knight') renderTurnDock();
  }, delay);

  pendingStepTimers.add(timer);
}

function applyKnightLandingVisuals(stepMsg = null) {
  const knight = appState.activeKnight;
  if (!knight) return;
  els.tilesRow.querySelectorAll('.tile-preview').forEach((c) => c.classList.remove('tile-preview'));
  document.querySelectorAll('.reach-dice').forEach((d) => d.remove());
  reachBorderEl?.classList.remove('reach-border-on', 'reach-border-chosen');

  const isOnMyPhone = knight.playerId === myClientId;

  els.tilesStage.classList.toggle('tiles-stage-reverse', appState.room.direction === -1);
  els.tilesStage.classList.toggle('tiles-stage-has-knight', isOnMyPhone);

  const medallions = els.tableRadar.querySelectorAll('.radar-medallion');
  medallions.forEach((node) => {
    node.classList.toggle('radar-medallion-active', node.dataset.playerId === knight.playerId);
  });

  boardPeanaCanvas = null;
  const tileCards = els.tilesRow.querySelectorAll('.tile-card');
  tileCards.forEach((card) => {
    const idx = Number(card.dataset.tileIndex);
    const shouldHavePeana = isOnMyPhone && idx === knight.tileIndex;

    const existing = card.querySelector('.peana-3d-canvas');
    if (existing) existing.remove();

    if (shouldHavePeana) {
      card.classList.add('tile-active');
      mountPeanaOnCard(card, true);
      if (stepMsg?.appear) {
        card.classList.remove('tile-appear');
        void card.offsetWidth;
        card.classList.add('tile-appear');
        playKnightBurst(card);
        sound.playTileBuild();
      }
    } else {
      card.classList.remove('tile-active');
    }
  });

  if (isOnMyPhone) {
    sound.playHoof(knight.seq);
    sound.vibrate(24);
    pulseKnightStepEdges();
  }
}

// ==================== RENDERIZADO ====================
function renderCurrentView() {
  if (appState.view === 'lobby') renderLobby();
  if (appState.view === 'board') renderBoard();
  reportToSim();
}

function reportToSim() {
  if (!SIM_SLOT) return;
  const room = appState.room;
  postToSim({
    type: 'status',
    view: appState.view,
    isHost: appState.isHost,
    roomCode: appState.roomCode,
    phase: room?.phase || null,
    players: room?.players?.length || 0,
    gameSpeed,
    me: room?.players?.find((p) => p.id === myClientId) || null,
  });
}

function setSoundMuted(muted) {
  sound.setMuted(muted);
  els.soundStatusBadge.textContent = muted ? 'OFF' : 'ON';
  els.soundStatusBadge.className = `settings-badge ${muted ? 'settings-badge-off' : 'settings-badge-on'}`;
}

function bindSimBridge(resumed = false) {
  if (!SIM_SLOT) return;
  // Gancho para pruebas automaticas del simulador
  window.__ec = { appState, TILE_KINDS, buildTrack };
  if (URL_PARAMS.get('mute') === '1') setSoundMuted(true);
  window.addEventListener('message', (e) => {
    const msg = e.data;
    if (!msg || msg.source !== 'ec-sim-parent') return;
    if (msg.type === 'start' && appState.isHost && appState.room?.phase === 'lobby') startGameFromLobby();
    if (msg.type === 'speed' && appState.room) setGameSpeed(msg.speed);
    if (msg.type === 'mute') setSoundMuted(Boolean(msg.muted));
  });
  realSetTimeout(() => {
    if (resumed) return reportToSim();
    if (URL_PARAMS.get('autocreate') === '1') createRoom();
    const code = (URL_PARAMS.get('join') || '').trim().toUpperCase().slice(0, 4);
    if (code.length === 4) {
      els.inputCode.value = code;
      joinRoom();
    }
    reportToSim();
  }, 50);
}

function submitMyRename(rawName) {
  isEditingMyName = false;
  const clean = String(rawName || '').trim().slice(0, 16);
  if (!clean || clean === appState.myName) {
    renderLobby();
    return;
  }

  appState.myName = clean;
  localStorage.setItem('ec_player_name', clean);

  if (appState.isHost) {
    const me = appState.room.players.find((p) => p.id === myClientId);
    if (me) me.name = clean;
    broadcastState();
    renderLobby();
  } else {
    network.sendToHost({ type: 'RENAME', name: clean });
    renderLobby();
  }
  showToast('Nombre actualizado');
}

function renderLobby() {
  const players = appState.room.players;
  const myIndex = players.findIndex((p) => p.id === myClientId);
  const myVote = appState.room.animalVotes?.[myClientId] || null;
  const { counts, totalVotes, leaders } = tallyAnimalVotes(appState.room);

  if (appState.isHost && ensurePlayerColors(players)) broadcastState();
  els.lobbyMySeat.textContent = myIndex >= 0 ? `#${myIndex + 1}` : '#';
  applyPlayerColor(els.lobbyMySeat, myIndex >= 0 ? players[myIndex].color : null);
  els.lobbyMyRole.textContent = appState.isHost ? 'Anfitrión' : 'Jugador';
  const myColor = myIndex >= 0 ? PLAYER_COLORS.find((c) => c.id === players[myIndex].color) : null;
  els.lobbySeatBanner.classList.toggle('seat-banner-colored', Boolean(myColor));
  if (myColor) {
    els.lobbySeatBanner.style.setProperty('--pc-light', myColor.light);
    els.lobbySeatBanner.style.setProperty('--pc-border', myColor.border);
  }

  // Solo muestra texto bajo el titulo cuando hay empate (altura reservada fija, sin mover nada)
  if (totalVotes > 0 && leaders.length > 1) {
    const tiedNames = leaders.map(getAnimalLabel).join(' / ');
    els.lobbyVoteSummary.textContent = `Empate (${tiedNames}): sorteo al empezar`;
  } else {
    els.lobbyVoteSummary.textContent = '';
  }

  ensureLobbyPeanaGridBuilt();
  lobbyPeanaSlots.forEach((slot) => {
    const count = counts[slot.id] || 0;
    const isLeading = totalVotes > 0 && leaders.includes(slot.id);
    const isMine = myVote === slot.id;

    slot.btn.classList.toggle('peana-slot-leading', isLeading);
    slot.btn.classList.toggle('peana-slot-mine', isMine);

    if (count > 0) {
      const prevText = slot.badge.textContent;
      slot.badge.textContent = String(count);
      if (slot.badge.hidden || prevText !== String(count)) {
        slot.badge.hidden = false;
        slot.badge.style.animation = 'none';
        void slot.badge.offsetWidth;
        slot.badge.style.animation = '';
      }
    } else {
      slot.badge.hidden = true;
      slot.badge.textContent = '';
    }
  });

  requestAnimationFrame(updateLobbyPeanaSizing);

  els.lobbyPlayerCount.textContent = String(players.length);
  els.lobbyReorderHint.hidden = !(appState.isHost && players.length > 1);

  els.btnStartGame.hidden = !appState.isHost;
  els.btnStartGame.disabled = players.length === 0;
  els.lobbyWaitHost.hidden = appState.isHost;

  // No interrumpir el input de edicion de nombre si llegan votos mientras escribes
  if (isEditingMyName) return;

  els.lobbyPlayerList.innerHTML = '';
  if (players.length === 0) {
    const li = document.createElement('li');
    li.className = 'player-row';
    li.innerHTML = `<span class="player-tags">Esperando respuesta de la sala ${appState.roomCode}...</span>`;
    els.lobbyPlayerList.appendChild(li);
  } else {
    players.forEach((p, idx) => {
      const isMe = p.id === myClientId;
      const li = document.createElement('li');
      li.className = `player-row ${isMe ? 'player-row-me' : ''}`;
      if (isMe) li.title = 'Pulsa para cambiar tu nombre';

      const left = document.createElement('div');
      left.className = 'player-left';

      const seatNum = document.createElement('span');
      seatNum.className = 'player-seat-num';
      seatNum.textContent = String(idx + 1);
      applyPlayerColor(seatNum, p.color);
      const pc = PLAYER_COLORS.find((c) => c.id === p.color);
      if (pc) {
        li.classList.add('player-row-colored');
        li.style.setProperty('--pc-light', pc.light);
        li.style.setProperty('--pc-border', pc.border);
      }

      const nameWrap = document.createElement('div');
      nameWrap.className = 'player-name-wrap';

      const nameEl = document.createElement('div');
      nameEl.className = 'player-name';
      if (p.isHost) {
        nameEl.insertAdjacentHTML('beforeend', CROWN_SVG);
      }
      const nameSpan = document.createElement('span');
      nameSpan.textContent = p.name + (isMe ? ' (tú)' : '');
      nameEl.appendChild(nameSpan);
      if (isMe) {
        nameEl.insertAdjacentHTML('beforeend', EDIT_PENCIL_SVG);
      }

      const tagsEl = document.createElement('div');
      tagsEl.className = 'player-tags';
      const voteForPlayer = appState.room.animalVotes?.[p.id];
      tagsEl.textContent = voteForPlayer
        ? `${p.isHost ? 'Anfitrión' : 'Jugador'} · ${getAnimalLabel(voteForPlayer)}`
        : p.isHost
          ? 'Anfitrión'
          : 'Jugador';
      if (p.connected === false) {
        li.classList.add('player-row-offline');
        tagsEl.textContent = 'Desconectado…';
      }

      nameWrap.append(nameEl, tagsEl);
      left.append(seatNum, nameWrap);

      const right = document.createElement('div');
      right.className = 'player-right';

      if (appState.isHost && players.length > 1) {
        const upBtn = document.createElement('button');
        upBtn.className = 'reorder-btn';
        upBtn.setAttribute('aria-label', 'Subir puesto');
        upBtn.innerHTML = '<svg class="ui-svg-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="square"><path d="M18 15l-6-6-6 6"/></svg>';
        upBtn.disabled = idx === 0;
        upBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          reorderPlayer(idx, -1);
        });

        const downBtn = document.createElement('button');
        downBtn.className = 'reorder-btn';
        downBtn.setAttribute('aria-label', 'Bajar puesto');
        downBtn.innerHTML = '<svg class="ui-svg-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="square"><path d="M6 9l6 6 6-6"/></svg>';
        downBtn.disabled = idx === players.length - 1;
        downBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          reorderPlayer(idx, 1);
        });

        right.append(upBtn, downBtn);
      }

      if (isMe) {
        li.addEventListener('click', () => {
          if (isEditingMyName) return;
          isEditingMyName = true;
          sound.playClick();

          nameWrap.innerHTML = '';
          const form = document.createElement('form');
          form.className = 'inline-edit-form';

          const input = document.createElement('input');
          input.type = 'text';
          input.className = 'inline-name-input';
          input.maxLength = 16;
          input.value = p.name;
          input.setAttribute('aria-label', 'Nuevo nombre');

          const okBtn = document.createElement('button');
          okBtn.type = 'submit';
          okBtn.className = 'btn btn-gold btn-xs';
          okBtn.textContent = 'OK';

          form.append(input, okBtn);
          nameWrap.appendChild(form);

          form.addEventListener('click', (ev) => ev.stopPropagation());
          form.addEventListener('submit', (ev) => {
            ev.preventDefault();
            sound.playClick();
            submitMyRename(input.value);
          });
          input.addEventListener('keydown', (ev) => {
            if (ev.key === 'Escape') {
              isEditingMyName = false;
              renderLobby();
            }
          });
          input.addEventListener('blur', () => {
            setTimeout(() => {
              if (isEditingMyName && document.activeElement !== okBtn) {
                submitMyRename(input.value);
              }
            }, 120);
          });

          input.focus();
          input.select();
        });
      }

      li.append(left, right);
      els.lobbyPlayerList.appendChild(li);
    });
  }
}

// Pantalla final: tapa tablero y UI, confeti continuo; solo el anfitrion reinicia
let confettiTimer = null;
let winnerConfettiColors = null;
function spawnConfetti() {
  const layer = els.confettiLayer;
  if (appState.view !== 'board' || appState.room.turnState !== 'finished') {
    clearInterval(confettiTimer);
    confettiTimer = null;
    layer.replaceChildren();
    els.gameOver.hidden = true;
    return;
  }
  if (layer.childElementCount > 90) return;
  const colors = winnerConfettiColors || ['#f6a6a0', '#a8c8f0', '#a9dbb0', '#f7dc8a', '#cdb4ec', '#f8c39a', '#f5b5d3', '#9fdcd3'];
  for (let i = 0; i < 4; i++) {
    const c = document.createElement('span');
    c.className = 'confetti';
    c.style.left = `${Math.random() * 100}%`;
    c.style.background = colors[Math.floor(Math.random() * colors.length)];
    const w = 7 + Math.random() * 7;
    c.style.width = `${w}px`;
    c.style.height = `${w * (0.5 + Math.random())}px`;
    const drift = (Math.random() - 0.5) * 160;
    const anim = c.animate(
      [
        { transform: 'translate(0, -20px) rotate(0deg)' },
        { transform: `translate(${drift}px, 110vh) rotate(${(Math.random() - 0.5) * 1080}deg)` },
      ],
      { duration: 2600 + Math.random() * 2200, easing: 'linear' }
    );
    anim.onfinish = () => c.remove();
    layer.appendChild(c);
  }
}

// Eliminado: sin vidas mientras los demas siguen jugando (se puede seguir mirando)
let eliminatedSeenAt = 0;
let eliminatedDismissed = false;

function stopConfetti() {
  if (confettiTimer) clearInterval(confettiTimer);
  confettiTimer = null;
  els.confettiLayer.replaceChildren();
}

// Resumen: puesto, fichas lanzadas, vidas quitadas y eliminaciones de cada jugador
// ==================== AYUDA VISUAL: COMO SE JUEGA, BOLSA Y ANILLO DEL LOBBY ====================
const HEART_MINI = (lost = false) =>
  `<svg viewBox="0 0 24 24" class="mini-heart${lost ? ' mini-heart-lost' : ''}"><path d="M12 21 C 5 15.5 2 12 2 8.2 C 2 5.2 4.3 3 7.1 3 C 9.1 3 10.8 4.1 12 5.9 C 13.2 4.1 14.9 3 16.9 3 C 19.7 3 22 5.2 22 8.2 C 22 12 19 15.5 12 21 Z"/></svg>`;

function miniBadge(n, colorId) {
  const c = PLAYER_COLORS.find((x) => x.id === colorId) || PLAYER_COLORS[0];
  return `<span class="elim-badge" style="--pc-bg:${c.bg};--pc-border:${c.border};--pc-text:${c.text}">${n}</span>`;
}

function miniDie(n) {
  return `<span class="mini-die">${pipsHtml(n)}</span>`;
}

function miniTile(extra = '', cls = '') {
  return `<span class="mini-tile ${cls}">${extra}</span>`;
}

function buildHowTo() {
  if (els.howtoGrid.dataset.built) return;
  els.howtoGrid.dataset.built = '1';
  const bagSvg = els.bagTap.querySelector('svg').outerHTML;
  const ring = `<svg viewBox="0 0 100 70" class="howto-ring">
      <ellipse cx="50" cy="35" rx="30" ry="21" fill="#f1dcb6"/>
      <ellipse cx="50" cy="35" rx="40" ry="29" fill="none" stroke="#d98e16" stroke-width="2" stroke-dasharray="4 4"/>
      <path d="M86 26 l4 6 l-7 1" fill="none" stroke="#d98e16" stroke-width="2.4" stroke-linecap="round"/>
      ${[[50, 6], [90, 35], [50, 64], [10, 35]]
        .map(([x, y], i) => `<rect x="${x - 10}" y="${y - 6}" width="20" height="12" rx="3" fill="${PLAYER_COLORS[i].bg}" stroke="#3d2b1f" stroke-width="1.6"/>`)
        .join('')}
    </svg>`;
  const steps = [
    { art: ring, text: 'Móviles en círculo' },
    { art: `<span class="howto-bag">${bagSvg}</span>`, text: 'Saca una ficha' },
    {
      art: `${miniTile()}<span class="howto-arrow">➜</span><span class="howto-stack">${miniBadge(2, 'blue')}${miniBadge(1, 'red')}</span>`,
      text: 'Para otro… o para ti',
    },
    { art: `<span class="howto-plus">+</span>${miniTile()}${miniTile('', 'mini-tile-alt')}<span class="howto-plus">+</span>`, text: 'Colócala a un lado' },
    { art: `${miniDie(1)}${miniDie(2)}${miniDie(3)}`, text: 'Dado de 1 a 3' },
    {
      art: `<span class="howto-hop"><span class="howto-horse">${DIE_ANIMAL_SVG}</span><svg viewBox="0 0 90 20" class="howto-arcs"><path d="M8 18 Q22 0 36 18 M36 18 Q50 0 64 18 M64 18 Q76 4 86 14" fill="none" stroke="#d98e16" stroke-width="2.4" stroke-dasharray="3 3"/></svg><span class="howto-tiles">${miniTile()}${miniTile('', 'mini-tile-alt')}${miniTile()}${miniTile('', 'mini-tile-alt')}</span></span>`,
      text: 'El caballo salta de móvil en móvil',
    },
    {
      art: `<span class="howto-effects">
        <span>${miniTile()}<b>−1</b>${HEART_MINI()}</span>
        <span>${miniTile(tileKindIcon('bomb'))}<b>−2</b>${HEART_MINI()}${HEART_MINI()}</span>
        <span>${miniTile(TILE_KINDS.reverse.svg)}<b class="howto-rev">gira</b>${HEART_MINI(true)}</span>
        <span>${miniTile(TILE_KINDS.shield.svg)}<b class="howto-rev">para 1</b>${HEART_MINI(true)}</span>
        <span>${miniTile(TILE_KINDS.heal.svg)}<b class="howto-heal">+1</b>${HEART_MINI()}</span>
        <span>${miniTile(TILE_KINDS.ice.svg)}<b class="howto-rev">+1 casilla</b></span>
        <span>${miniTile(TILE_KINDS.spring.svg)}<b class="howto-rev">al siguiente</b></span></span>`,
      text: 'Si cae en tu ficha',
    },
    { art: `<span class="howto-win">🏆</span>${HEART_MINI()}`, text: 'El último con vidas gana' },
  ];
  els.howtoGrid.innerHTML = steps
    .map(
      (st, i) => `<div class="howto-step"><span class="howto-num">${i + 1}</span><div class="howto-art">${st.art}</div><p>${st.text}</p></div>`
    )
    .join('');
}

function openHowTo() {
  buildHowTo();
  closeSettingsMenu();
  els.howto.hidden = false;
}

// Ayuda de la bolsa: cada ficha, su efecto, lo comun que es y su maximo en la mesa
function renderBagInfo() {
  const onBoard = countTileKindsOnBoard();
  const totalW = Object.values(TILE_KINDS).reduce((a, k) => a + k.weight, 0);
  const effect = {
    normal: `<b>−1</b>${HEART_MINI()}`,
    bomb: `<b>−2</b>${HEART_MINI()}${HEART_MINI()}`,
    reverse: `<b class="bag-info-rev">⇄</b>${HEART_MINI(true)}`,
    shield: `<b class="bag-info-rev">0</b>${HEART_MINI(true)}`,
    heal: `<b class="bag-info-heal">+1</b>${HEART_MINI()}`,
    ice: `<b class="bag-info-rev">+1 ➜</b>`,
    spring: `<b class="bag-info-rev">➜ #</b>`,
  };
  els.bagInfo.innerHTML =
    `<div class="bag-info-head"><span class="howto-horse">${DIE_ANIMAL_SVG}</span><span class="howto-arrow">➜</span>${miniTile()}<span class="howto-arrow">=</span></div>` +
    Object.entries(TILE_KINDS)
      .map(([id, k]) => {
        const dots = Math.max(1, Math.round((k.weight / totalW) * 5));
        const limit = k.max ? `<span class="bag-info-max">${onBoard[id] || 0}/${k.max}</span>` : '<span class="bag-info-max">∞</span>';
        return `<div class="bag-info-row"><span class="bag-info-icon">${tileKindIcon(id)}</span><span class="bag-info-name">${k.label}</span><span class="bag-info-fx">${effect[id] || ''}</span><span class="bag-info-odds" title="Probabilidad">${'●'.repeat(dots)}${'○'.repeat(5 - dots)}</span>${limit}</div>`;
      })
      .join('');
}

// Anillo de la mesa en el lobby: el orden de la lista es el orden real del circulo
function renderGameSummary(room) {
  const order = [room.winnerId, ...[...(room.outOrder || [])].reverse()];
  room.players.forEach((p) => {
    if (!order.includes(p.id) && !p.spectator) order.push(p.id);
  });
  const rows = order
    .map((id) => room.players.find((p) => p.id === id))
    .filter(Boolean)
    .map((p, rank) => {
      const st = room.stats?.[p.id] || { sent: 0, dmg: 0, kills: 0 };
      const c = getPlayerColor(p);
      return `<tr class="${p.id === myClientId ? 'go-me' : ''}">
        <td class="go-rank">${rank === 0 ? '🏆' : rank + 1}</td>
        <td><span class="elim-badge" style="--pc-bg:${c.bg};--pc-border:${c.border};--pc-text:${c.text}">${room.players.indexOf(p) + 1}</span></td>
        <td class="go-name">${p.name}</td>
        <td>${st.sent}</td><td>${st.dmg}</td><td>${st.kills}</td></tr>`;
    })
    .join('');
  els.goSummary.hidden = false;
  els.gameOver.querySelector('.game-over-card').classList.add('has-summary');
  els.goSummary.innerHTML = `<table>
    <thead><tr><th></th><th></th><th></th>
      <th title="Fichas lanzadas a otros">${TILE_KINDS.normal.svg}</th>
      <th title="Vidas quitadas">${SHIELD_SVG}</th>
      <th title="Jugadores eliminados">✕</th></tr></thead>
    <tbody>${rows}</tbody></table>`;
}

function renderGameOver() {
  const room = appState.room;
  const playing = room.phase === 'playing';
  const over = playing && room.turnState === 'finished';
  const me = room.players.find((p) => p.id === myClientId);
  const isOut = playing && !over && room.players.length > 1 && me && me.lives <= 0;
  if (!isOut) {
    eliminatedSeenAt = 0;
    eliminatedDismissed = false;
  } else if (!eliminatedSeenAt) {
    // dejamos ver el efecto de la casilla antes del cartel
    eliminatedSeenAt = Date.now();
    setTimeout(() => renderBoard(), 1900);
  }
  const showOut = isOut && !eliminatedDismissed && Date.now() - eliminatedSeenAt >= ms(1800);
  const show = over || showOut;
  els.gameOver.hidden = !show;
  els.views.board.classList.toggle('is-over', show);
  els.gameOver.classList.toggle('is-eliminated', showOut);
  if (!show) {
    stopConfetti();
    return;
  }
  if (showOut) {
    stopConfetti();
    els.gameOverTitle.textContent = me.spectator ? 'Mirando' : '¡Eliminado!';
    els.gameOverTitle.classList.toggle('lost', !me.spectator);
    els.gameOverLabel.textContent = me.spectator ? 'La partida ya había empezado: juegas en la próxima' : 'Te has quedado sin vidas';
    els.gameOverWinner.hidden = true;
    els.gameOver.querySelector('.game-over-card').style.setProperty('--win-light', '#fffdf7');
    els.gameOver.querySelector('.game-over-card').style.setProperty('--win-border', '#e9d9bd');
    els.btnPlayAgain.hidden = true;
    els.gameOverWait.hidden = true;
    els.btnKeepWatching.hidden = false;
    els.goSummary.hidden = true;
    els.gameOver.querySelector('.game-over-card').classList.remove('has-summary');
    return;
  }
  const winner = room.players.find((p) => p.id === room.winnerId);
  const iWon = winner && winner.id === myClientId;
  els.gameOverTitle.textContent = iWon ? '¡Has ganado!' : winner ? 'Has perdido' : 'Fin de la partida';
  els.gameOverTitle.classList.toggle('lost', !iWon);
  els.gameOverLabel.textContent = 'Ganador';
  els.gameOverWinner.hidden = false;
  els.gameOverWinner.textContent = winner ? winner.name : 'Nadie';
  // Todo el cartel toma el color del ganador
  const wc = winner ? getPlayerColor(winner) : null;
  applyPlayerColor(els.gameOverWinner, wc?.id);
  const card = els.gameOver.querySelector('.game-over-card');
  card.style.setProperty('--win-light', wc ? wc.light : '#fffdf7');
  card.style.setProperty('--win-border', wc ? wc.border : '#e9d9bd');
  winnerConfettiColors = wc ? [wc.bg, wc.border, wc.light, '#ffcf6e', '#ffffff'] : null;
  els.btnPlayAgain.hidden = false;
  els.gameOverWait.hidden = true;
  els.btnKeepWatching.hidden = true;
  renderGameSummary(room);
  // Confeti solo para quien gana
  if (iWon && !confettiTimer) {
    confettiTimer = setInterval(spawnConfetti, 180);
    sound.playTileBuild();
  } else if (!iWon) {
    stopConfetti();
  }
}

function renderBoard() {
  const players = appState.room.players;
  const myIndex = players.findIndex((p) => p.id === myClientId);
  const me =
    myIndex >= 0
      ? players[myIndex]
      : { tileColors: ['sand'], lives: INITIAL_LIVES, name: appState.myName };
  const myColors = ensureTileColors(me, Math.max(0, myIndex));
  const myKinds = ensureTileKinds(me, Math.max(0, myIndex));
  const track = buildTrack(players);
  const turnPlayer = players[appState.room.turnIndex] || null;
  const isMyTurn = Boolean(turnPlayer && turnPlayer.id === myClientId);
  const currentAnimal = appState.room.animal || 'horse';

  els.boardSeatPill.textContent = myIndex >= 0 ? `#${myIndex + 1}` : '#';
  applyPlayerColor(els.boardSeatPill, me.color);
  els.boardPlayerName.textContent = me.name;

  els.boardLives.innerHTML = '';
  const currentLives = typeof me.lives === 'number' ? me.lives : INITIAL_LIVES;
  const prevLives = seenLives.has(myClientId) ? seenLives.get(myClientId) : currentLives;
  for (let i = 0; i < INITIAL_LIVES; i++) {
    const wrap = document.createElement('span');
    wrap.innerHTML = SHIELD_SVG;
    const svg = wrap.firstElementChild;
    if (i >= currentLives) svg.classList.add('shield-lost');
    // Corazon que se acaba de perder: se rompe a la vista
    if (i >= currentLives && i < prevLives) svg.classList.add('shield-breaking');
    els.boardLives.appendChild(svg);
  }

  renderAnimalPills(els.settingsAnimalPills, currentAnimal, selectBoardAnimal);

  els.btnBackLobbyLabel.textContent = appState.isHost ? 'Volver al lobby' : 'Salir de la sala';
  els.lobbyConfirmText.textContent = appState.isHost
    ? '¿Seguro que quieres volver al lobby con toda la mesa?'
    : '¿Seguro que quieres salir de la partida?';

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
    if (p.connected === false) {
      node.classList.add('radar-medallion-offline');
      node.title = `${p.name}: desconectado`;
    }
    applyPlayerColor(node, p.color);

    const num = document.createElement('span');
    num.textContent = String(idx + 1);
    const sub = document.createElement('span');
    sub.className = 'radar-tile-dots';
    sub.textContent = `${pColors.length}c`;

    node.append(num, sub);
    // Vidas perdidas de los demas: "-1" con corazon saliendo de su medallon
    const prev = seenLives.has(p.id) ? seenLives.get(p.id) : p.lives;
    if (p.id !== myClientId && p.lives < prev) {
      const hit = document.createElement('span');
      hit.className = 'radar-hit';
      hit.innerHTML = `-${prev - p.lives}${SHIELD_SVG}`;
      node.appendChild(hit);
      node.classList.add('radar-medallion-hit');
    }
    els.tableRadar.appendChild(node);
  });
  players.forEach((p) => seenLives.set(p.id, p.lives));

  let myGlobalStart = 0;
  for (let i = 0; i < myIndex; i++) {
    myGlobalStart += ensureTileColors(players[i], i).length;
  }

  boardPeanaCanvas = null;
  els.tilesRow.innerHTML = '';
  myColors.forEach((color, t) => {
    const globalPos = myGlobalStart + t;
    const card = document.createElement('div');
    const tileClass = color === 'terracotta' || color === 'emerald' ? 'tile-terracotta' : 'tile-sand';
    const kind = myKinds[t] || 'normal';
    card.className = `tile-card ${tileClass}${kind !== 'normal' ? ` tile-kind tile-kind-${kind}` : ''}`;
    card.dataset.tileIndex = String(t);
    if (kind !== 'normal') {
      const icon = document.createElement('span');
      icon.className = `tile-kind-icon${tileKind(kind).object ? ' tile-kind-object' : ''}`;
      icon.innerHTML = tileKindLive(kind);
      icon.title = tileKind(kind).label;
      card.appendChild(icon);
    }

    const globalBadge = document.createElement('span');
    globalBadge.className = 'tile-global-badge';
    globalBadge.textContent = `${globalPos + 1}/${track.length}`;

    card.appendChild(globalBadge);
    els.tilesRow.appendChild(card);
  });

  // Fichas recibidas: montón + botones de colocar a izquierda o derecha
  const pending = appState.room.pendingTiles;
  const placingMine =
    appState.room.turnState === 'placing_received' && pending && pending.targetId === myClientId && pending.count > 0;
  els.incomingPile.hidden = !placingMine;
  els.btnPlaceLeft.hidden = !placingMine;
  els.btnPlaceRight.hidden = !placingMine;
  if (placingMine) {
    const k = tileKind(pending.kind);
    els.incomingText.textContent =
      pending.fromId === myClientId ? `Tu ${k.label.toLowerCase()} · colócala` : `${k.label} de ${pending.fromName} · colócala`;
    els.incomingPile.dataset.count = '1';
    els.incomingPile.querySelector('.incoming-stack').innerHTML = tileKindIcon(pending.kind);
    if (receivedAnimSeq !== pending.seq) {
      receivedAnimSeq = pending.seq;
      requestAnimationFrame(() => playReceiveAnimation(pending.kind));
    } else if (Date.now() >= receiveReadyAt) {
      els.btnPlaceLeft.disabled = false;
      els.btnPlaceRight.disabled = false;
    }
  }
  if (lastPlacedSide) {
    const cards = els.tilesRow.querySelectorAll('.tile-card');
    const card = lastPlacedSide === 'left' ? cards[0] : cards[cards.length - 1];
    if (card) card.classList.add('tile-new');
    lastPlacedSide = null;
  }

  els.tilesStage.classList.toggle('tiles-stage-reverse', appState.room.direction === -1);
  if (!appState.activeKnight) els.tilesStage.classList.remove('tiles-stage-has-knight');
  renderRollPreview();
  const spotlight = appState.room.turnState === 'knight_ready';
  els.tilesStage.classList.toggle('knight-spotlight', spotlight);
  const spotlightKey = spotlight ? appState.room.turnNo : null;
  const playSpotlightHop = spotlight && spotlightKey !== lastSpotlightKey;
  lastSpotlightKey = spotlightKey;

  if (appState.activeKnight) {
    const isOnMyPhone = appState.activeKnight.playerId === myClientId;
    els.tilesStage.classList.toggle('tiles-stage-has-knight', isOnMyPhone);
    if (isOnMyPhone) {
      const targetCard = els.tilesRow.querySelector(
        `.tile-card[data-tile-index="${appState.activeKnight.tileIndex}"]`
      );
      if (targetCard) {
        targetCard.classList.add('tile-active');
        if (
          damagedTile &&
          damagedTile.playerId === myClientId &&
          damagedTile.tileIndex === appState.activeKnight.tileIndex &&
          Date.now() < damagedTile.until
        ) {
          targetCard.classList.add('tile-damage');
        }
        mountPeanaOnCard(targetCard, playSpotlightHop);
        if (playSpotlightHop) {
          sound.vibrate(40);
          playKnightBurst(targetCard);
        }
      }
    }
  }

  renderTurnDock(turnPlayer, isMyTurn);
  renderGameOver();
  renderTurnStage();
  renderTestDrawer();
  requestAnimationFrame(updateTileSizing);
}

// Antes de tirar: a donde puede llegar el caballo con 1, 2 o 3.
// Al salir el resultado solo queda el numero que ha salido hasta que el caballo salta.
let rollRevealedTurnNo = null;

function getRollReach() {
  const room = appState.room;
  if (!['waiting_roll', 'rolling', 'knight_ready'].includes(room.turnState) || room.knightGlobalIndex < 0) return [];
  const track = buildTrack(room.players);
  if (track.length === 0) return [];
  const revealed =
    room.lastRoll && (room.turnState === 'knight_ready' || (room.turnState === 'rolling' && rollRevealedTurnNo === room.turnNo));
  const steps = revealed ? [room.lastRoll.numberValue] : [1, 2, 3];
  // Recorrido real: si pasa por un cambio de sentido, los pasos siguientes vuelven hacia atras
  const path = [];
  let pos = room.knightGlobalIndex;
  let dir = room.direction;
  for (let k = 1; k <= 3; k++) {
    pos = (((pos + dir) % track.length) + track.length) % track.length;
    path[k] = track[pos];
    if (track[pos].kind === 'reverse') dir = -dir;
  }
  return steps.map((k) => ({ k, slot: path[k], chosen: Boolean(revealed) }));
}

function reachDiceHtml(steps, cls = '') {
  return `<span class="reach-dice ${cls}">${steps.map((k) => miniDie(k)).join('')}</span>`;
}

let reachBorderEl = null;
function renderRollPreview() {
  const reach = getRollReach();
  const mine = reach.filter((r) => r.slot.playerId === myClientId);
  // Borde discontinuo de toda la pantalla si el caballo puede llegar a este movil
  if (!reachBorderEl || !reachBorderEl.isConnected) {
    reachBorderEl = document.createElement('div');
    reachBorderEl.className = 'reach-border';
    document.body.appendChild(reachBorderEl);
  }
  reachBorderEl.classList.toggle('reach-border-on', mine.length > 0);
  reachBorderEl.classList.toggle('reach-border-chosen', mine.length > 0 && mine[0].chosen);
  // Casillas concretas: contorno negro discontinuo y mini dado(s) encima
  const byTile = new Map();
  mine.forEach((r) => byTile.set(r.slot.tileIndex, [...(byTile.get(r.slot.tileIndex) || []), r.k]));
  byTile.forEach((steps, tileIndex) => {
    const card = els.tilesRow.querySelector(`.tile-card[data-tile-index="${tileIndex}"]`);
    if (!card) return;
    card.classList.add('tile-preview');
    card.insertAdjacentHTML('beforeend', reachDiceHtml(steps, 'reach-dice-tile'));
  });
  return mine;
}

function renderTurnDock() {
  const room = appState.room;
  const state = room.turnState;
  const turnPlayer = currentTurnPlayer();
  const pending = room.pendingTiles;
  const drawn = room.drawnTile;
  const mine = turnPlayer && turnPlayer.id === myClientId;
  els.turnStatusPill.hidden = true;
  els.btnNewRound.hidden = true;
  const say = (text) => {
    els.turnStatusPill.hidden = false;
    els.turnStatusText.textContent = text;
  };

  if (state === 'finished') {
    const winner = room.players.find((p) => p.id === room.winnerId);
    say(winner ? `Victoria de ${winner.name}` : 'Fin de la partida');
    els.btnNewRound.hidden = !appState.isHost;
    return;
  }
  if (state === 'opening') {
    say('¿Quién empieza?');
    return;
  }
  if (state === 'roulette') {
    say('¿Dónde aparece la peana?');
    return;
  }
  if (!turnPlayer) return;
  if (state === 'knight_ready' || state === 'moving_knight') {
    if (room.lastRoll) {
      const total = room.lastRoll.numberValue;
      say(`¡${getAnimalLabel(room.animal)} avanza ${total}!`);
      // Contador de pasos sutil: un punto por paso
      const done = state === 'moving_knight' && appState.stepProgress ? Math.min(total, appState.stepProgress.no) : 0;
      const dots = document.createElement('span');
      dots.className = 'step-dots';
      for (let i = 0; i < total; i++) dots.insertAdjacentHTML('beforeend', `<i class="${i < done ? 'on' : ''}"></i>`);
      els.turnStatusText.appendChild(dots);
    }
    return;
  }
  if (state === 'placing_received' && pending) {
    if (pending.targetId !== myClientId) say(`${pending.targetName} coloca ${tileKind(pending.kind).article}`);
    return;
  }
  if (mine) return;
  if (state === 'waiting_draw') say(`Turno de ${turnPlayer.name}: saca una ficha`);
  else if (state === 'drawing') say(`${turnPlayer.name} saca: ${tileKind(drawn?.kind).label}`);
  else if (state === 'choosing_target' || state === 'sending')
    say(`${turnPlayer.name} decide para quién es ${tileKind(drawn?.kind).article}`);
  else if (state === 'waiting_roll' || state === 'rolling') {
    say(`${turnPlayer.name} tira el dado`);
    const mySteps = getRollReach()
      .filter((r) => r.slot.playerId === myClientId)
      .map((r) => r.k);
    if (mySteps.length) els.turnStatusText.insertAdjacentHTML('beforeend', reachDiceHtml(mySteps, 'reach-dice-dock'));
  }
}

// ==================== PANTALLA DE TURNO: AVISO, DADOS 3D Y ELEGIR JUGADOR ====================
const TURN_INTRO_MS = 1600;
let shownIntroTurnNo = null;
let introUntil = 0;
let introTimer = null;

function getPlayerColor(player) {
  return PLAYER_COLORS.find((c) => c.id === player?.color) || PLAYER_COLORS[0];
}

function renderTurnStage() {
  const room = appState.room;
  const players = room.players;
  const state = room.turnState;
  const turnPlayer = currentTurnPlayer();
  const isMyTurn = Boolean(turnPlayer && turnPlayer.id === myClientId);
  buildDiceFaces();

  // Cada turno nuevo empieza con el aviso "Tu turno" en el color del jugador
  if (state === 'waiting_draw' && turnPlayer && room.turnNo !== shownIntroTurnNo) {
    shownIntroTurnNo = room.turnNo;
    introUntil = isMyTurn ? Date.now() + ms(TURN_INTRO_MS) : 0;
    resetDicePose();
    diceResultText = '';
    bagRevealKind = null;
    if (isMyTurn) {
      sound.vibrate(40);
      clearTimeout(introTimer);
      introTimer = setTimeout(() => {
        if (appState.view === 'board') renderTurnStage();
      }, TURN_INTRO_MS + 20);
    }
  }

  // Solo el jugador del turno ve aviso, bolsa, eleccion y dado; el resto sigue viendo su tablero
  let mode = 'none';
  if (isMyTurn) {
    if (state === 'waiting_draw') mode = Date.now() < introUntil ? 'intro' : 'bag';
    else if (state === 'drawing') mode = 'bag';
    else if (state === 'choosing_target' || state === 'sending') mode = 'target';
    else if (state === 'waiting_roll' || state === 'rolling') mode = 'dice';
  }

  const active = mode !== 'none';
  els.turnStage.hidden = !active;
  els.tilesStage.classList.toggle('tiles-stage-overlay', active);
  if (overlayWasActive && !active) {
    els.tilesStage.classList.remove('tiles-return');
    void els.tilesStage.offsetWidth;
    els.tilesStage.classList.add('tiles-return');
  }
  overlayWasActive = active;
  for (const [el, m] of [
    [els.turnIntro, 'intro'],
    [els.bagStage, 'bag'],
    [els.diceStage, 'dice'],
    [els.targetPicker, 'target'],
  ]) {
    const show = mode === m;
    if (show && el.hidden) {
      el.classList.remove('stage-enter');
      void el.offsetWidth;
      el.classList.add('stage-enter');
    }
    el.hidden = !show;
  }
  if (!active) return;

  const pc = getPlayerColor(turnPlayer);
  els.turnStage.style.setProperty('--turn-color', pc.border);

  if (mode === 'intro') {
    els.turnIntroBadge.textContent = String(players.indexOf(turnPlayer) + 1);
    applyPlayerColor(els.turnIntroBadge, turnPlayer.color);
    els.turnIntroText.textContent = 'Tu turno';
    els.turnIntroText.style.color = pc.border;
    return;
  }

  if (mode === 'bag') {
    const kind = room.drawnTile?.kind || bagRevealKind;
    const revealed = state === 'drawing' && kind && Date.now() >= bagRevealUntil;
    els.bagTap.disabled = state !== 'waiting_draw';
    els.bagTap.classList.toggle('bag-idle', state === 'waiting_draw');
    els.drawnCard.hidden = !revealed;
    els.bagTap.classList.toggle('bag-opened', Boolean(revealed));
    if (revealed) {
      const k = tileKind(kind);
      if (els.drawnIcon.dataset.kind !== kind) {
        els.drawnIcon.dataset.kind = kind;
        els.drawnIcon.innerHTML = tileKindLive(kind);
      }
      els.drawnName.textContent = k.label;
      els.drawnDesc.textContent = k.desc;
      els.drawnCard.className = `drawn-card drawn-${kind}`;
      els.bagHint.textContent = '';
    } else {
      els.bagHint.textContent = state === 'waiting_draw' ? 'Toca la bolsa para sacar una ficha' : '¡Sacando...!';
    }
    return;
  }

  if (mode === 'dice') {
    const canRoll = state === 'waiting_roll';
    els.diceTap.disabled = !canRoll;
    els.diceTap.classList.toggle('dice-idle', canRoll);
    if (state === 'rolling') {
      els.diceHint.textContent = diceResultText || '¡Tirando!';
      els.diceHint.classList.toggle('dice-hint-result', !diceAnimating && Boolean(diceResultText));
    } else {
      els.diceHint.classList.remove('dice-hint-result');
      els.diceHint.textContent = 'Toca el dado para mover el caballo';
    }
    return;
  }

  // Elegir para quien es la ficha (yo mismo u otro jugador)
  if (state === 'sending') return;
  const kind = room.drawnTile?.kind || 'normal';
  const k = tileKind(kind);
  els.targetTile.innerHTML = `${tileKindIcon(kind)}<span>${k.label}</span>`;
  els.targetTile.className = `target-tile drawn-${kind}`;
  els.targetTitle.textContent = `¿Para quién es ${k.article}?`;
  els.targetList.innerHTML = '';
  // Dos filas bien separadas: yo / el resto de jugadores
  const makeRow = (cls, label) => {
    const row = document.createElement('div');
    row.className = `target-row ${cls}`;
    const tag = document.createElement('span');
    tag.className = 'target-row-label';
    tag.textContent = label;
    const btns = document.createElement('div');
    btns.className = 'target-row-btns';
    row.append(tag, btns);
    els.targetList.appendChild(row);
    return btns;
  };
  const candidates = getTargetCandidates();
  const meRow = candidates.some((p) => p.id === myClientId) ? makeRow('target-row-me', 'Tú') : null;
  const othersRow = candidates.some((p) => p.id !== myClientId) ? makeRow('target-row-others', 'Los demás') : null;
  candidates.forEach((p) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `target-btn${p.id === myClientId ? ' target-btn-me' : ''}`;
    const badge = document.createElement('span');
    badge.className = 'target-badge';
    badge.textContent = String(players.indexOf(p) + 1);
    applyPlayerColor(badge, p.color);
    const name = document.createElement('span');
    name.className = 'target-name';
    name.textContent = p.id === myClientId ? 'Para mí' : p.name;
    const tiles = document.createElement('span');
    tiles.className = 'target-tiles';
    const count = ensureTileColors(p, players.indexOf(p)).length;
    tiles.textContent = `${count} ${count === 1 ? 'casilla' : 'casillas'}`;
    btn.append(badge, name, tiles);
    btn.addEventListener('click', () => {
      sound.unlock();
      sound.playClick();
      els.targetList.querySelectorAll('.target-btn').forEach((b) => (b.disabled = true));
      els.targetTitle.textContent = p.id === myClientId ? '¡Te la quedas!' : `¡Lanzando a ${p.name}!`;
      btn.classList.add('target-btn-chosen');
      playThrowAnimation(btn, kind);
      if (appState.isHost) {
        hostHandleSendTiles(myClientId, p.id);
      } else {
        network.sendToHost({ type: 'SEND_TILES', targetId: p.id });
      }
    });
    (p.id === myClientId ? meRow : othersRow).appendChild(btn);
  });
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
    ? '<rect x="5" y="4" width="5" height="16"/><rect x="14" y="4" width="5" height="16"/>'
    : '<polygon points="6 4 20 12 6 20 6 4"/>';

  els.btnStepOnce.disabled = appState.room.running;
  els.reverseLabel.textContent = appState.room.direction === 1 ? 'Horario' : 'Inverso';

  els.speedPills.querySelectorAll('.speed-pill').forEach((btn) => {
    btn.classList.toggle('speed-pill-active', Number(btn.dataset.ms) === appState.room.speedMs);
  });
}

// ==================== EVENTOS DE USUARIO ====================
function bindEvents() {
  els.btnForceLandscape.addEventListener('click', () => {
    sound.unlock();
    sound.playClick();
    tryLockLandscape();
    document.body.classList.add('rotate-bypassed');
    requestAnimationFrame(updateTileSizing);
  });

  els.btnCreate.addEventListener('click', createRoom);
  els.btnJoin.addEventListener('click', joinRoom);
  els.inputCode.addEventListener('input', () => {
    els.inputCode.value = els.inputCode.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    setHomeError('');
  });
  els.inputCode.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinRoom();
  });

  els.btnLobbyLeave.addEventListener('click', () => leaveRoom());

  // Como se juega (inicio y ajustes) e info de la bolsa
  els.btnHowtoHome.addEventListener('click', () => {
    sound.unlock();
    sound.playClick();
    openHowTo();
  });
  els.btnHowtoSettings.addEventListener('click', () => {
    sound.playClick();
    openHowTo();
  });
  els.btnHowtoClose.addEventListener('click', () => {
    sound.playClick();
    els.howto.hidden = true;
  });
  els.howto.addEventListener('click', (e) => {
    if (e.target === els.howto) els.howto.hidden = true;
  });
  els.btnBagInfo.addEventListener('click', (e) => {
    e.stopPropagation();
    sound.playClick();
    if (els.bagInfo.hidden) renderBagInfo();
    els.bagInfo.hidden = !els.bagInfo.hidden;
  });
  document.addEventListener('click', (e) => {
    if (!els.bagInfo.hidden && !els.bagInfo.contains(e.target)) els.bagInfo.hidden = true;
  });
  els.btnStartGame.addEventListener('click', startGameFromLobby);

  // Ajustes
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

  // Turnos y 2 dados
  els.btnPlaceLeft.addEventListener('click', () => placeReceivedTile('left'));
  els.btnPlaceRight.addEventListener('click', () => placeReceivedTile('right'));

  els.bagTap.addEventListener('click', () => {
    if (els.bagTap.disabled) return;
    sound.unlock();
    els.bagTap.disabled = true;
    if (appState.isHost) {
      hostHandleDrawTile(myClientId);
    } else {
      network.sendToHost({ type: 'DRAW_TILE' });
    }
  });

  els.diceTap.addEventListener('click', () => {
    if (els.diceTap.disabled) return;
    sound.unlock();
    els.diceTap.disabled = true;
    if (appState.isHost) {
      hostHandleRollDice(myClientId);
    } else {
      network.sendToHost({ type: 'ROLL_DICE' });
    }
  });

  els.btnPlayAgain.addEventListener('click', () => {
    sound.unlock();
    sound.playClick();
    if (appState.isHost) startNewRoundAsHost(false);
    else network.sendToHost({ type: 'REMATCH' });
  });

  els.btnKeepWatching.addEventListener('click', () => {
    sound.playClick();
    eliminatedDismissed = true;
    renderBoard();
  });

  els.btnGameOverLeave.addEventListener('click', () => {
    sound.playClick();
    leaveRoom(appState.isHost ? '' : 'Has salido de la sala');
  });

  els.btnNewRound.addEventListener('click', () => {
    sound.unlock();
    sound.playClick();
    startNewRoundAsHost(false);
  });

  // Panel flotante Test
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

  els.gameSpeedPills.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-speed]');
    if (!btn) return;
    sound.unlock();
    sound.playClick();
    setGameSpeed(Number(btn.dataset.speed));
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
    appState.room.players.forEach((p, idx) => {
      p.lives = INITIAL_LIVES;
      if (p.out) {
        p.out = false;
        p.outAnnounced = false;
        p.tileColors = [idx % 2 === 0 ? 'sand' : 'terracotta'];
        p.tileKinds = ['normal'];
      }
    });
    if (appState.room.turnState === 'finished') {
      appState.room.winnerId = null;
      beginTurn(appState.room.turnIndex);
    }
    broadcastState();
    renderBoard();
    showToast('Vidas restauradas a 3');
  });

  window.addEventListener('resize', () => {
    updateTileSizing();
    updateLobbyPeanaSizing();
  });
  window.addEventListener('orientationchange', () => {
    setTimeout(() => {
      updateTileSizing();
      updateLobbyPeanaSizing();
    }, 120);
  });

  window.addEventListener('beforeunload', () => {
    network.disconnect();
  });
}

// ==================== ARRANQUE ====================
function init() {
  const params = new URLSearchParams(window.location.search);
  const sala = (params.get('sala') || '').trim().toUpperCase().slice(0, 4);
  if (sala.length === 4) {
    els.inputCode.value = sala;
  }

  bindEvents();
  start3DLoop();
  const resumed = resumeSavedSession();
  bindSimBridge(resumed);
}

init();
