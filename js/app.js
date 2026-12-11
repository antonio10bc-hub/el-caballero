import { sound } from './audio.js';
import { wakeLock } from './wakeLock.js';
import { RoomNetwork, loadMqtt } from './network.js';
import {
  ANIMALS,
  getAnimalLabel,
  renderLowPolyPeana,
  createImpactParticles,
  stepParticles,
  LOW_END,
} from './lowpoly3d.js';
import * as rules from './rules.js';
import { watchForNewVersion } from './version.js';
import { tileIconHtml } from './tileIcons.js';
import { writeSession, writeRoomSnapshot, clearSavedSession, readSavedSession } from './session.js';
import { setupInstallable } from './install.js';
import { buildHowTo, showHowToPage, bindHowTo, renderBagInfo } from './howto.js';
import { renderGameSummary } from './gameOverView.js';
import { REACTIONS, REACTION_IDS, reactionIconHtml } from './reactionIcons.js';
import { STOMP_IMPACT_MS, STOMP_TOTAL_MS, BOARD_HOP_MS, boardPeanaMotion } from './peanaMotion.js';
import { initUiIcons, DIE_PIP_MAP, SHIELD_SVG, CROWN_SVG, EDIT_PENCIL_SVG, ARROW_UP_SVG, ARROW_DOWN_SVG, DIE_ANIMAL_SVG, DIE_TILE_SVG, HEART_MINI, pipsHtml, miniDie, miniTile } from './ui/icons.js';
import { PLAYER_COLORS, pickFreePlayerColor, ensurePlayerColors, applyPlayerColor, getPlayerColor, miniBadge } from './ui/colors.js';
import { escapeHtml } from './ui/html.js';
import { playHeartBreak, flashScreenEdges, pulseEdges, playKnightBurst, flyTiles, bounce, playBombExplosion } from './effects.js';
import {
  TILE_KINDS,
  ROOM_OPTIONS,
  DEFAULT_ROOM_SETTINGS,
  MIN_TILES,
  MAX_TILES,
  INITIAL_LIVES,
  ensureTileColors,
  ensureTileKinds,
  ensureTileFrom,
  buildTrack,
  springTargetIndex,
  generateRoomCode,
  ROOM_CODE_LENGTH,
  MAX_PLAYERS,
  cleanRoomCodeInput,
  isValidRoomCode,
  isValidPlayerId,
  cleanPlayerName,
  sanitizeRoomState,
  compareRoomVersion,
  isPlausibleRoomVersion,
} from './rules.js';

// ==================== CONSTANTES ====================
const FALLBACK_NAMES = ['Caballero', 'Escudero', 'Heraldo', 'Alquimista', 'Bardo', 'Centinela'];
// Dado de pasos del caballo
const LEAD_TIME_MS = 135;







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
const gameTimers = new Set();
function setTimeout(fn, delay = 0, ...args) {
  const id = realSetTimeout(() => {
    gameTimers.delete(id);
    fn(...args);
  }, ms(delay));
  gameTimers.add(id);
  return id;
}
function clearTimeout(id) {
  gameTimers.delete(id);
  window.clearTimeout(id);
}
function clearAllGameTimers() {
  gameTimers.forEach((id) => window.clearTimeout(id));
  gameTimers.clear();
}

// A x3 cada animacion nueva arranca ya acelerada: las CSS al empezar (animationstart / transitionrun)
// y las de Web Animations al crearse. Sin recorrer todas las animaciones en cada fotograma.
function speedUpTarget(e) {
  if (gameSpeed === 1 || !e.target?.getAnimations) return;
  for (const anim of e.target.getAnimations()) {
    if (anim.playbackRate !== gameSpeed) anim.playbackRate = gameSpeed;
  }
}
// Tras cada repintado de pantalla, una pasada (cubre las animaciones CSS con retraso antes de empezar)
let speedSyncPending = false;
function scheduleSpeedSync() {
  if (gameSpeed === 1 || speedSyncPending) return;
  speedSyncPending = true;
  requestAnimationFrame(() => {
    speedSyncPending = false;
    syncAnimationRates();
  });
}
document.addEventListener('animationstart', speedUpTarget, true);
document.addEventListener('transitionrun', speedUpTarget, true);
if (typeof Element.prototype.animate === 'function') {
  const nativeAnimate = Element.prototype.animate;
  Element.prototype.animate = function animate(...args) {
    const anim = nativeAnimate.apply(this, args);
    if (gameSpeed !== 1) anim.playbackRate = gameSpeed;
    return anim;
  };
}

function applyGameSpeed(speed) {
  const next = GAME_SPEEDS.includes(Number(speed)) ? Number(speed) : 1;
  if (next !== gameSpeed) {
    gameSpeed = next;
    document.documentElement.dataset.speed = String(next);
    syncAnimationRates();
  }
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

// Clave de este movil para los mensajes al anfitrion (ver network.js)
function getOrCreateClientSecret() {
  const key = SIM_SLOT ? `ec_client_secret_sim${SIM_SLOT}` : 'ec_client_secret';
  let secret = sessionStorage.getItem(key);
  if (!secret) {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    secret = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    sessionStorage.setItem(key, secret);
  }
  return secret;
}

function tryLockLandscape() {
  if (screen.orientation && typeof screen.orientation.lock === 'function') {
    screen.orientation.lock('landscape').catch(() => {});
  }
}

// Envoltorios de las reglas puras (js/rules.js) sobre el estado de la sala
const roomSettings = () => rules.roomSettings(appState.room);
const maxLives = () => rules.maxLives(appState.room);
const dieFaceMap = () => rules.dieFaceMap(appState.room);
const maxDieValue = () => rules.maxDieValue(appState.room);
const countTileKindsOnBoard = () => rules.countTileKindsOnBoard(appState.room.players);
const drawRandomTileKind = () => rules.drawRandomTileKind(appState.room);
const tallyAnimalVotes = (room) => rules.tallyAnimalVotes(room, ANIMALS.map((a) => a.id));
const getNextAliveTurnIndex = (fromIndex) => rules.getNextAliveTurnIndex(appState.room.players, fromIndex);

function addTileToPlayer(player, side = 'right', kind = 'normal', fromId = null) {
  const res = rules.addTileToPlayer(appState.room, player, side, kind, fromId);
  // La ficha nueva a la izquierda empuja una posicion al caballo si esta en ese movil
  if (res && res.knightShifted && appState.activeKnight && appState.activeKnight.playerId === player.id && side === 'left') {
    appState.activeKnight.tileIndex += 1;
    appState.activeKnight.globalIndex = appState.room.knightGlobalIndex;
  }
  return Boolean(res);
}

function setRoomOption(key, value) {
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

function renderLobbyOptions() {
  const settings = roomSettings();
  const host = appState.isHost;
  els.lobbyOptions.innerHTML = Object.entries(ROOM_OPTIONS)
    .map(([key, opt]) => {
      const text = opt.label(settings[key]);
      return host
        ? `<button type="button" class="lobby-option" data-option="${key}" aria-haspopup="listbox" title="Cambiar">${text}${EDIT_PENCIL_SVG}</button>`
        : `<span class="lobby-option lobby-option-ro">${text}</span>`;
    })
    .join('');
}

// Desplegable de una opcion de sala (solo anfitrion, en el lobby)
let optionMenuEl = null;
function closeOptionMenu() {
  if (optionMenuEl) optionMenuEl.remove();
  optionMenuEl = null;
}
function openOptionMenu(btn) {
  const key = btn.dataset.option;
  const opt = ROOM_OPTIONS[key];
  const wasOpen = optionMenuEl && optionMenuEl.dataset.option === key;
  closeOptionMenu();
  if (!opt || wasOpen) return;
  const current = roomSettings()[key];
  const menu = document.createElement('div');
  menu.className = 'lobby-option-menu';
  menu.dataset.option = key;
  menu.setAttribute('role', 'listbox');
  menu.innerHTML = opt.values
    .map((v) => `<button type="button" role="option" class="lobby-option-item${v === current ? ' is-current' : ''}" data-value="${v}">${opt.label(v)}</button>`)
    .join('');
  document.body.appendChild(menu);
  const r = btn.getBoundingClientRect();
  const w = Math.max(r.width, menu.offsetWidth);
  menu.style.minWidth = `${r.width}px`;
  menu.style.left = `${Math.max(6, Math.min(r.left, window.innerWidth - w - 6))}px`;
  const below = r.bottom + 4;
  menu.style.top = below + menu.offsetHeight > window.innerHeight - 6 ? `${Math.max(6, r.top - menu.offsetHeight - 4)}px` : `${below}px`;
  menu.addEventListener('click', (e) => {
    const item = e.target.closest('[data-value]');
    if (!item) return;
    sound.playOptionSelect();
    const raw = item.dataset.value;
    setRoomOption(key, opt.values.find((v) => String(v) === raw));
    closeOptionMenu();
  });
  optionMenuEl = menu;
}

function setBadgeState(el, on) {
  if (!el) return;
  el.textContent = on ? 'ON' : 'OFF';
  el.className = `settings-badge ${on ? 'settings-badge-on' : 'settings-badge-off'}`;
}

function renderAudioBadges() {
  const muted = sound.masterMuted;
  setBadgeState(els.musicStatusBadge, !muted && sound.isMusicOn());
  setBadgeState(els.sfxStatusBadge, !muted && sound.isSfxOn());
  setBadgeState(els.vibrationStatusBadge, sound.vibrationOn);
}

// Amortigua la musica ("detras de una puerta") cuando hay una ventana de ajustes o ayuda encima
function syncMusicMuffled() {
  const installEl = document.getElementById('install-prompt');
  const modalOpen = Boolean(
    !els.settingsMenu.hidden ||
      !els.howto.hidden ||
      !els.bagInfo.hidden ||
      (installEl && !installEl.hidden)
  );
  sound.setMusicMuffled(modalOpen);
}

// Regla de mesa multipantalla:
// - En Inicio suena en cada movil.
// - Dentro de sala (Lobby, Briefing, Partida, Final) suena solo en el movil del anfitrion.
function syncMusicState() {
  const view = appState.view;
  if (view === 'home') {
    sound.setMusicTrack('home');
    syncMusicMuffled();
    return;
  }
  if (!appState.isHost) {
    sound.setMusicTrack(null);
    return;
  }
  if (view === 'lobby') {
    sound.setMusicTrack('lobby');
  } else if (view === 'board') {
    const room = appState.room;
    if (room.turnState === 'briefing') {
      sound.setMusicTrack('briefing');
    } else if (room.turnState === 'finished') {
      sound.setMusicTrack('gameover');
    } else {
      const active = (room.players || []).filter((p) => !p.spectator);
      const alive = active.filter((p) => p.lives > 0 && !p.out);
      const inTension =
        active.length >= 2 && (alive.length <= 2 || alive.some((p) => p.lives === 1));
      sound.setMusicTrack(inTension ? 'board_tension' : 'board');
    }
  } else {
    sound.setMusicTrack(null);
  }
  syncMusicMuffled();
}

// Fichas extra en cadena (hielo / muelle) como mucho por tirada
const MAX_LANDING_CHAIN = 6;
const CHAIN_PAUSE_MS = 900;

function tileKind(id) {
  return TILE_KINDS[id] || TILE_KINDS.normal;
}

// Icono de una casilla: siempre sale de assets/tiles/ (js/tileIcons.js)
function tileKindIcon(id) {
  return tileIconHtml(TILE_KINDS[id] ? id : 'normal');
}

// ==================== ESTADO DE LA APP ====================
const network = new RoomNetwork();
const myClientId = getOrCreateClientId();
const myClientSecret = getOrCreateClientSecret();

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
// Peana del tablero: quieta mirando hacia donde avanza; salta al avanzar y hace un pison antes de un golpe
let peanaAnim = { kind: 'hop', start: 0 };
let peanaStompImpacted = true;
let boardPeanaAngle = null;
// El lienzo de la peana del tablero se agranda x1.6 por CSS (desde abajo) para que los saltos no se corten
const BOARD_PEANA_VIEW = { zoom: 1 / 1.6, shiftY: 1 / 1.6 - 1 };


function startPeanaStomp() {
  peanaAnim = { kind: 'stomp', start: performance.now() };
  peanaStompImpacted = false;
}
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
  lobbyPeanaGrid: $('lobby-peana-grid'),
  lobbyPlayerCount: $('lobby-player-count'),
  lobbyReorderHint: $('lobby-reorder-hint'),
  lobbyPlayerList: $('lobby-player-list'),
  btnStartGame: $('btn-start-game'),
  lobbyWaitHost: $('lobby-wait-host'),
  boardSeatPill: $('board-seat-pill'),
  boardPlayerName: $('board-player-name'),
  boardIdentity: $('board-identity'),
  boardLives: $('board-lives'),
  tableRadar: $('table-radar'),
  btnSettings: $('btn-settings'),
  btnSettingsHome: $('btn-settings-home'),
  btnSettingsLobby: $('btn-settings-lobby'),
  settingsMenu: $('settings-menu'),
  btnMusicToggle: $('btn-music-toggle'),
  musicStatusBadge: $('music-status-badge'),
  btnSfxToggle: $('btn-sfx-toggle'),
  sfxStatusBadge: $('sfx-status-badge'),
  btnVibrationToggle: $('btn-vibration-toggle'),
  vibrationStatusBadge: $('vibration-status-badge'),
  lobbyOptions: $('lobby-options'),
  btnSettingsClose: $('btn-settings-close'),
  lobbyExitBlock: $('lobby-exit-block'),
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
  btnDrawnOk: $('btn-drawn-ok'),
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
  goSummary: $('game-over-summary'),
  goPodium: $('go-podium'),
  goHighlights: $('go-highlights'),
  lobbySeatBanner: $('lobby-seat-banner'),
  btnBagInfo: $('btn-bag-info'),
  bagInfo: $('bag-info'),
  howto: $('howto'),
  howtoGrid: $('howto-grid'),
  btnHowtoHome: $('btn-howto-home'),
  btnHowtoClose: $('btn-howto-close'),
  howtoTitle: $('howto-title'),
  howtoDots: $('howto-dots'),
  btnHowtoPrev: $('btn-howto-prev'),
  btnHowtoNext: $('btn-howto-next'),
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
      const unvoting = appState.room.animalVotes?.[myClientId] === item.id;
      if (unvoting) sound.playBack();
      else sound.playAnimalVote(item.id);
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
  // Tamaño de maqueta (sin la inclinación de la tarjeta): getBoundingClientRect lo infla y no cabían
  const rect = { width: els.lobbyPeanaGrid.clientWidth - 1, height: els.lobbyPeanaGrid.clientHeight - 1 };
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

// Fotogramas por segundo del 3D: lo justo para que se vea fluido sin quemar bateria.
// Los movimientos rapidos (salto, pisoton, particulas) van a tope; el giro y la respiracion, a menos.
const FPS_MOTION = LOW_END ? 30 : 60;
const FPS_IDLE = LOW_END ? 20 : 30;

function boardPeanaBusy(now) {
  if (peanaParticles.length > 0) return true;
  if (peanaAnim.kind === 'stomp' && now - peanaAnim.start < ms(STOMP_TOTAL_MS)) return true;
  if (peanaAnim.kind === 'hop' && now - peanaAnim.start < ms(BOARD_HOP_MS)) return true;
  return boardPeanaAngle !== null && Math.abs(peanaTargetAngle() - boardPeanaAngle) > 0.002;
}

function peanaTargetAngle() {
  // Mira hacia donde avanza (3/4) y gira suave al cambiar de sentido
  return (appState.room?.direction === -1 ? 1 : -1) * 0.97;
}

function start3DLoop() {
  if (rafId) return;
  let last = 0;
  const loop = (now) => {
    rafId = requestAnimationFrame(loop);
    const view = appState.view;
    let busy = false;
    if (view === 'lobby') {
      for (const slot of lobbyPeanaSlots.values()) {
        if (slot.particles.length > 0 || (slot.hopStart > 0 && now - slot.hopStart < ms(340))) { busy = true; break; }
      }
    } else if (view === 'board') {
      busy = boardPeanaBusy(now);
    }
    const fps = busy ? FPS_MOTION : FPS_IDLE;
    if (now - last < 1000 / fps - 2) return;
    // Pasos de 60 fps que tocan en este fotograma: particulas y giros van igual a cualquier fps
    const steps = last ? Math.min(4, Math.max(1, Math.round((now - last) / (1000 / 60)))) : 1;
    last = now;
    const stepAll = (list) => {
      let alive = false;
      for (let i = 0; i < steps; i++) alive = stepParticles(list);
      return alive;
    };

    const angle = now * 0.0012;
    if (view === 'home') {
      renderLowPolyPeana(els.homeCanvas, appState.preferredAnimal, angle, 1, null);
    } else if (view === 'lobby') {
      ensureLobbyPeanaGridBuilt();
      lobbyPeanaSlots.forEach((slot) => {
        const hopProgress = slot.hopStart > 0 ? Math.min(1, (now - slot.hopStart) / ms(340)) : 1;
        if (slot.particles.length > 0) {
          const alive = stepAll(slot.particles);
          if (!alive) slot.particles = [];
        }
        renderLowPolyPeana(slot.canvas, slot.id, angle + slot.phase, hopProgress, slot.particles);
      });
    }
    if (view === 'board' && boardPeanaCanvas && boardPeanaCanvas.isConnected) {
      const motion = boardPeanaMotion(peanaAnim, now, gameSpeed);
      if (!peanaStompImpacted && peanaAnim.kind === 'stomp' && now - peanaAnim.start >= ms(STOMP_IMPACT_MS)) {
        peanaStompImpacted = true;
        peanaParticles = createImpactParticles(160, 160, 1.8);
      }
      const targetAngle = peanaTargetAngle();
      if (boardPeanaAngle === null) boardPeanaAngle = targetAngle;
      boardPeanaAngle += (targetAngle - boardPeanaAngle) * (1 - Math.pow(0.88, steps));
      if (peanaParticles.length > 0) {
        const stillAlive = stepAll(peanaParticles);
        if (!stillAlive) peanaParticles = [];
      }
      renderLowPolyPeana(boardPeanaCanvas, appState.room.animal || 'horse', boardPeanaAngle, motion, peanaParticles, BOARD_PEANA_VIEW);
    }
    const goPeana = !els.gameOver.hidden && document.getElementById('go-peana');
    if (goPeana && !els.goPodium.hidden) {
      const cycle = (now % 1100) / 1100;
      renderLowPolyPeana(goPeana, appState.room.animal || 'horse', angle * 1.4, cycle < 0.5 ? cycle * 2 : 1, null);
    }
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
    peanaAnim = { kind: 'hop', start: peanaHopStart };
    peanaStompImpacted = true;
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
    sound.playError();
  }
}

// Version nueva desplegada: se recarga en cuanto no molesta (inicio o lobby).
// Al recargar se vuelve solo a la misma sala, asi que nadie pierde su sitio.
let newVersionPending = false;

function reloadIfNewVersion() {
  if (!newVersionPending || appState.view === 'board') return false;
  saveSession();
  if (appState.isHost && appState.room) saveRoomSnapshot();
  window.location.reload();
  return true;
}

function startVersionWatch() {
  // En el simulador manda la mesa entera (sim.html recarga todos los moviles a la vez)
  if (SIM_SLOT) return;
  watchForNewVersion(() => {
    newVersionPending = true;
    if (!reloadIfNewVersion()) showToast('Hay una versión nueva: se cargará al terminar la partida');
  });
}

// Prueba: el movil que tiene el caballo en ese momento pone el fondo salmon (clase en <html>)
function setKnightHere(on) {
  document.documentElement.classList.toggle('knight-here', Boolean(on) && appState.view === 'board');
}

function switchView(viewName) {
  closeOptionMenu();
  if (viewName !== 'board') {
    hideRouletteScreen(true);
    setKnightHere(false);
    peekMyTiles = false;
    if (peekBackBtn) peekBackBtn.hidden = true;
  }
  appState.view = viewName;
  if (viewName !== 'board' && reloadIfNewVersion()) return;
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
  syncMusicState();
}

function setSettingsExpanded(open) {
  const val = String(Boolean(open));
  els.btnSettings?.setAttribute('aria-expanded', val);
  els.btnSettingsHome?.setAttribute('aria-expanded', val);
  els.btnSettingsLobby?.setAttribute('aria-expanded', val);
}

function openSettingsMenu() {
  sound.unlock();
  if (!els.settingsMenu.hidden) {
    closeSettingsMenu(true);
    return;
  }
  renderAudioBadges();
  if (els.lobbyExitBlock) els.lobbyExitBlock.hidden = appState.view !== 'board';
  els.lobbyConfirmBox.hidden = true;
  els.settingsMenu.hidden = false;
  setSettingsExpanded(true);
  sound.playModalOpen();
  syncMusicMuffled();
}

function closeSettingsMenu(withSound = false) {
  const wasOpen = !els.settingsMenu.hidden;
  els.settingsMenu.hidden = true;
  els.lobbyConfirmBox.hidden = true;
  setSettingsExpanded(false);
  if (wasOpen && withSound) sound.playModalClose();
  syncMusicMuffled();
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
let diceBuilt = false;
let diceAnimating = false;
let diceResultText = '';
let diceSpin = 0;


function buildDiceFaces() {
  const mode = roomSettings().dice;
  if (diceBuilt === mode) return;
  diceBuilt = mode;
  const faceMap = dieFaceMap();
  els.cubeNumber.innerHTML =
    CUBE_FACES.map((f) => `<div class="die3d-core die3d-${f}"></div>`).join('') +
    CUBE_FACES.map(
      (f) => `<div class="die3d-face die3d-${f} die3d-pips">${pipsHtml(faceMap[f])}</div>`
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
  // Colocando: dos casillas fantasma a los lados cuentan como casillas más
  const ghosts = els.btnPlaceLeft.hidden ? 0 : 2;
  const availWidth = Math.max(160, stageRect.width - 60);
  const availHeight = Math.max(100, stageRect.height - 20);

  const gap = count + ghosts > 6 ? 6 : 10;
  els.tilesRow.style.gap = `${gap}px`;
  els.tilesStage.style.setProperty('--lane-gap', `${gap + (ghosts ? 8 : 0)}px`);

  const maxSquare = Math.min(124, Math.floor(availHeight * 0.72));
  const slots = count + ghosts;
  const fitByWidth = Math.floor((availWidth - gap * (slots - 1) - (ghosts ? 16 : 0)) / slots);
  const size = Math.max(42, Math.min(maxSquare, fitByWidth));

  cards.forEach((card) => {
    card.style.width = `${size}px`;
    card.style.height = `${size}px`;
  });
  [els.btnPlaceLeft, els.btnPlaceRight].forEach((g) => {
    g.style.width = `${size}px`;
    g.style.height = `${size}px`;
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




function makePlayerRecord(id, name, isHost, seatIdx, color = PLAYER_COLORS[0].id) {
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

function createRoom() {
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
  resumingHost = false;
  clearTimeout(hostResumeTimer);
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
      sound.playError();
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

const lastSeen = new Map();
let lastHostMsgAt = 0;
let hostDroppedAt = 0;
let lastPresenceTickAt = 0;
// Ultima vez que se oyo el latido de otro anfitrion (lo usa el anfitrion que vuelve tras recargar)
let foreignHostHeardAt = 0;
// Sitio en la lista de quien sale del lobby por estar fuera mucho rato: si vuelve, recupera su puesto
const lobbySeatMemory = new Map();

function currentHostId() {
  return appState.room?.players?.find((p) => p.isHost)?.id || null;
}

function noticeAll(text) {
  network.broadcast({ type: 'NOTICE', text });
  sound.playToast();
  showToast(text);
}

function markPlayerSeen(id) {
  lastSeen.set(id, Date.now());
  const p = appState.room?.players?.find((pl) => pl.id === id);
  if (p && p.connected === false) {
    p.connected = true;
    p.offSince = null;
    sound.playPlayerJoin();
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
  sound.playPlayerLeave();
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
  network.broadcast({ type: 'HOST_BEAT', epoch: room.hostEpoch || 0, rev: room.rev || 0 });

  room.players.forEach((p) => {
    if (p.id === myClientId) return;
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
    lastHostMsgAt = now;
    hostDroppedAt = 0;
    return;
  }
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
// salvo que el otro tenga una copia mas vieja de la sala (rev menor): gana siempre el estado mas reciente,
// para que un movil que despierta con datos antiguos no pise lo que ha cambiado mientras tanto.
function shouldYieldHostTo(msg) {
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
  // Mi copia de la sala es la del anfitrion que cede: pido la buena enseguida
  requestStateSync(true);
  renderCurrentView();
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




// Al recargar: vuelve a la misma sala. El antiguo anfitrion escucha primero por si otro
// ya ha tomado el relevo; si nadie contesta, recupera la sala desde su copia.
function saveSession() {
  writeSession({ code: appState.roomCode, isHost: appState.isHost, name: appState.myName, v: URL_PARAMS.get('v') || '' });
}

function saveRoomSnapshot() {
  writeRoomSnapshot(appState.roomCode, appState.room);
}

function resumeSavedSession() {
  const saved = readSavedSession();
  if (!saved) return false;
  const { ses, snap } = saved;
  if (!ses || !isValidRoomCode(ses.code) || ses.v !== (URL_PARAMS.get('v') || '')) return false;
  const snapshot = snap && snap.code === ses.code && sanitizeRoomState(snap.room) ? snap.room : null;
  const asHost = Boolean(ses.isHost && snapshot);
  if (asHost) {
    // El anfitrion vuelve como oyente con su copia: si otro ha tomado el relevo, se queda de jugador
    resumingHost = true;
    foreignHostHeardAt = 0;
    enterRoomAsClient(ses.code, ses.name || resolvePlayerName(), snapshot, false);
    lastHostMsgAt = 0;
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
    if (appState.joinedConfirmed || foreignHostHeardAt) {
      // Otro anfitrion contesto: sigo como jugador en su sala
      saveSession();
      return;
    }
    becomeHost({ resumed: true });
  }, HOST_RESUME_LISTEN_MS);
}

// ==================== MENSAJES DE RED ====================
// La red es publica: cualquiera que conozca el codigo puede publicar en la sala. Por eso:
// - "from" tiene que ser un id valido y, para el anfitrion, ir con la clave de ese jugador
//   (se aprende con su primer mensaje y no cambia: nadie puede actuar en nombre de otro);
// - cada movil tiene un limite de mensajes por segundo;
// - los moviles solo hacen caso al anfitrion actual, o a otro jugador de la sala con una copia
//   mas reciente o un relevo legitimo (ver acceptIncomingState).
const RATE_WINDOW_MS = 2000;
const RATE_MAX_MSGS = 30;
const rateBuckets = new Map();
function overRateLimit(id) {
  const now = Date.now();
  let b = rateBuckets.get(id);
  if (!b || now - b.t > RATE_WINDOW_MS) {
    b = { t: now, n: 0 };
    rateBuckets.set(id, b);
  }
  b.n += 1;
  return b.n > RATE_MAX_MSGS;
}

// Mensajes que no llevan clave: los de otro anfitrion (se resuelven con la version de la sala)
// y la ultima voluntad del broker (DROPPED), que solo marca desconectado
const UNSIGNED_HOST_TYPES = new Set(['STATE', 'HOST_BEAT', 'DROPPED', 'HOST_RESUMING']);
const hostSecrets = new Map();
function isValidSecret(s) {
  return typeof s === 'string' && s.length >= 16 && s.length <= 64;
}
function hostAcceptsSender(msg) {
  if (UNSIGNED_HOST_TYPES.has(msg.type)) return true;
  const known = hostSecrets.get(msg.from);
  if (known) return msg.s === known;
  if (!isValidSecret(msg.s)) return false;
  // Tras un relevo el anfitrion nuevo no conoce las claves: las aprende de quien ya esta en la sala
  if (appState.room.players.some((p) => p.id === msg.from)) {
    hostSecrets.set(msg.from, msg.s);
    return true;
  }
  // Aun no esta en la sala: puede entrar (JOIN, que guarda la clave) o pedir hora y estado
  return msg.type === 'JOIN' || msg.type === 'PING' || msg.type === 'SYNC';
}

// Codigo ocupado: al crear la sala se escucha unos segundos; si contesta otro anfitrion, se cambia
const FRESH_ROOM_PROBE_MS = 8000;
let freshRoomAt = 0;
function roomCodeLooksTaken() {
  const room = appState.room;
  return room.phase === 'lobby' && room.players.length === 1 && Date.now() - freshRoomAt < FRESH_ROOM_PROBE_MS;
}
function moveToNewRoomCode() {
  appState.roomCode = generateRoomCode();
  freshRoomAt = Date.now();
  appState.room.rev = 0;
  els.lobbyRoomCode.textContent = appState.roomCode;
  connectNetwork();
  saveSession();
  renderCurrentView();
}

function isRoomMember(id) {
  return Boolean(appState.room?.players?.some((p) => p.id === id));
}

function handleNetworkMessage(msg) {
  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
  // Lo que yo mismo publico tambien me llega: no hay nada que hacer con ello
  if (msg.from === myClientId) return;
  if (!isValidPlayerId(msg.from)) return;

  if (appState.isHost) {
    if (overRateLimit(msg.from)) return;
    if (msg.type === 'STATE' || msg.type === 'HOST_BEAT') {
      // Sala recien creada y ya hay otro anfitrion con el mismo codigo: me cambio de codigo
      if (roomCodeLooksTaken()) {
        moveToNewRoomCode();
        return;
      }
      // Otro anfitrion (p. ej. tras una migracion): uno de los dos cede. Solo cuenta si es de la sala.
      if (!isRoomMember(msg.from)) return;
      if (shouldYieldHostTo(msg)) {
        stepDownAsHost();
        handleClientMessage(msg);
      } else {
        broadcastState();
      }
      return;
    }
    if (msg.type === 'HOST_RESUMING') return;
    if (!hostAcceptsSender(msg)) return;
    if (!isRoomMember(msg.from) && !['JOIN', 'PING', 'SYNC'].includes(msg.type)) return;
    if (msg.type !== 'DROPPED' && msg.type !== 'LEAVE' && isRoomMember(msg.from)) markPlayerSeen(msg.from);
    handleHostMessage(msg);
  } else {
    if (msg.type === 'DROPPED') {
      if (msg.from === currentHostId()) hostDroppedAt = Date.now();
      return;
    }
    const hostId = currentHostId();
    const fromHost = msg.from === hostId;
    // Cualquier mensaje del anfitrion (estado, pasos, latido...) demuestra que sigue vivo
    if (fromHost && msg.type !== 'HOST_CLOSED') {
      lastHostMsgAt = Date.now();
      hostDroppedAt = 0;
    }
    if (msg.type === 'STATE' || msg.type === 'HOST_BEAT') {
      if (!fromHost && hostId && !isRoomMember(msg.from)) return;
      if (msg.type === 'HOST_BEAT' && !fromHost) foreignHostHeardAt = Date.now();
    } else if (!fromHost) {
      // Antes de tener sala (entrando) aun no se sabe quien es el anfitrion
      const preJoin = !appState.joinedConfirmed && !hostId && (msg.type === 'PONG' || msg.type === 'ROOM_FULL');
      if (!preJoin) return;
    }
    handleClientMessage(msg);
  }
}

// El anfitrion de mi copia parece haberse ido (silencio, ultima voluntad o despedida)
function hostLooksGone() {
  return Boolean(hostDroppedAt) || Date.now() - lastHostMsgAt >= HOST_SILENCE_MS / 2;
}

// Un STATE recibido: se acepta si es de mi anfitrion y no es mas viejo que mi copia, si es de otro
// jugador de la sala con una copia mas reciente, o si es un relevo (epoca mayor) y mi anfitrion
// ya no da senales. Si no, es un mensaje atrasado, de otro anfitrion que va a ceder o falso.
function acceptIncomingState(msg) {
  const incoming = msg.room;
  if (!sanitizeRoomState(incoming)) return false;
  const mine = appState.room;
  if (!appState.joinedConfirmed || !mine?.players?.length) return true;
  if (!isPlausibleRoomVersion(incoming, mine)) return false;
  const newer = (incoming.rev || 0) - (mine.rev || 0) || (incoming.hostEpoch || 0) - (mine.hostEpoch || 0);
  if (msg.from === currentHostId()) return newer >= 0;
  if (newer > 0) return true;
  return (incoming.hostEpoch || 0) > (mine.hostEpoch || 0) && hostLooksGone();
}

function handleHostMessage(msg) {
  switch (msg.type) {
    case 'JOIN': {
      const existing = appState.room.players.find((p) => p.id === msg.from);
      if (!existing && appState.room.players.length >= MAX_PLAYERS) {
        network.sendToClient(msg.from, { type: 'ROOM_FULL' });
        break;
      }
      if (!hostSecrets.has(msg.from)) hostSecrets.set(msg.from, msg.s);
      if (existing) {
        existing.name = cleanPlayerName(msg.name, existing.name);
      } else {
        const seatIdx = appState.room.players.length;
        const rec = makePlayerRecord(msg.from, cleanPlayerName(msg.name), false, seatIdx, pickFreePlayerColor(appState.room.players));
        if (appState.room.phase === 'playing') {
          // Partida empezada: mira desde fuera y entra en la siguiente ronda
          rec.spectator = true;
          rec.lives = 0;
          rec.out = true;
          rec.outAnnounced = true;
          appState.room.players.push(rec);
          showToast(`${rec.name} mira la partida (juega en la próxima)`);
        } else if (lobbySeatMemory.has(rec.id)) {
          // Vuelve alguien que salio del lobby: a su puesto de antes, no al final
          const at = Math.min(lobbySeatMemory.get(rec.id), appState.room.players.length);
          lobbySeatMemory.delete(rec.id);
          appState.room.players.splice(at, 0, rec);
          sound.playPlayerJoin();
          showToast(`${rec.name} ha vuelto`);
        } else {
          appState.room.players.push(rec);
          sound.playPlayerJoin();
          showToast(`${rec.name} se ha unido`);
        }
      }
      lastSeen.set(msg.from, Date.now());
      broadcastState();
      renderCurrentView();
      break;
    }

    case 'VOTE_ANIMAL': {
      if (msg.animal === null || ANIMALS.some((a) => a.id === msg.animal)) {
        if (!appState.room.animalVotes) appState.room.animalVotes = {};
        if (msg.animal) appState.room.animalVotes[msg.from] = msg.animal;
        else delete appState.room.animalVotes[msg.from];
        if (msg.from !== myClientId) {
          if (msg.animal) sound.playAnimalVote(msg.animal);
          else sound.playBack();
        }
        broadcastState();
        renderCurrentView();
      }
      break;
    }

    case 'RENAME': {
      const target = appState.room.players.find((pl) => pl.id === msg.from);
      const clean = cleanPlayerName(msg.name, '');
      if (target && clean) {
        target.name = clean;
        if (msg.from !== myClientId) sound.playConfirm();
        broadcastState();
        renderCurrentView();
      }
      break;
    }

    case 'REMATCH': {
      if (appState.room.phase === 'playing' && appState.room.turnState === 'finished') {
        if (msg.from !== myClientId) sound.playGameStart();
        startNewRoundAsHost(false);
      }
      break;
    }

    case 'SET_SPEED': {
      if (isRoomMember(msg.from)) setGameSpeed(msg.speed);
      break;
    }

    case 'DRAW_TILE': {
      hostHandleDrawTile(msg.from);
      break;
    }

    case 'DRAWN_OK': {
      hostHandleDrawnOk(msg.from);
      break;
    }

    case 'ROLL_DICE': {
      hostHandleRollDice(msg.from);
      break;
    }

    case 'REACT': {
      hostHandleReact(msg.from, msg.to, msg.r);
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
        sound.playPlayerLeave();
        showToast(`${leftName} ha salido de la mesa`);
        broadcastState();
        renderCurrentView();
      }
      break;
    }

    case 'READY': {
      if (msg.from) hostMarkReady(msg.from);
      break;
    }

    case 'SYNC': {
      // Un movil se ha quedado con una copia vieja de la sala: se le manda la actual solo a el
      if (isRoomMember(msg.from)) network.sendToClient(msg.from, { type: 'STATE', room: appState.room });
      break;
    }

    case 'PING': {
      if (Number.isFinite(msg.t0)) {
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

// Pide al anfitrion la sala entera (con limite para no saturar la red)
let lastSyncRequestAt = 0;
function requestStateSync(force = false) {
  const now = Date.now();
  if (!force && now - lastSyncRequestAt < 2500) return;
  lastSyncRequestAt = now;
  network.sendToHost({ type: 'SYNC' });
}

function handleClientMessage(msg) {
  switch (msg.type) {
    case 'HOST_BEAT': {
      // El latido lleva la version de la sala: si la mia es mas vieja, se perdio algun estado
      // (la red no garantiza la entrega) y sin el la mesa puede quedarse esperando para siempre
      if ((msg.rev || 0) > (appState.room?.rev || 0)) requestStateSync();
      // Toque de "listo" perdido por el camino: se vuelve a mandar
      const r = appState.room;
      if (briefingTapped && r?.phase === 'playing' && r.turnState === 'briefing' && !r.readyIds?.includes(myClientId)) {
        r.readyIds = [...(r.readyIds || []), myClientId];
        network.sendToHost({ type: 'READY' });
        renderBriefing();
      }
      break;
    }

    case 'STATE': {
      if (!acceptIncomingState(msg)) return;
      appState.room = msg.room;
      if (!appState.room.animal) appState.room.animal = 'horse';
      if (!appState.room.animalVotes) appState.room.animalVotes = {};
      applyGameSpeed(appState.room.gameSpeed || 1);
      const amInRoom = appState.room.players.some((p) => p.id === myClientId);

      if (amInRoom && !appState.joinedConfirmed) {
        appState.joinedConfirmed = true;
        clearInterval(joinRetryTimer);
        clearTimeout(joinTimeoutTimer);
        sound.playPlayerJoin();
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
      sound.playPeanaChosen(msg.animal);
      showToast(msg.wasTie ? `Empate sorteado: se juega con ${label}` : `Peana elegida: ${label}`);
      break;
    }

    case 'ROULETTE_TICK': {
      scheduleRouletteTick(msg);
      break;
    }

    case 'BANNER': {
      // Solo carteles conocidos: el texto no viaja por la red
      if (BANNER_TEXTS[msg.key]) showBanner(BANNER_TEXTS[msg.key]);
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

    case 'KNIGHT_STOMP': {
      handleKnightStomp(msg);
      break;
    }

    case 'REACTION': {
      handleReactionEvent(msg);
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
      // El anfitrion se ha ido a proposito: el relevo empieza ya, pero escalonado por orden de mesa
      // (si todos lo tomaran a la vez habria varios anfitriones peleando)
      if (msg.from === currentHostId()) {
        lastHostMsgAt = Date.now() - HOST_SILENCE_MS;
        hostDroppedAt = 0;
      }
      break;
    }

    case 'ROOM_FULL': {
      if (!appState.joinedConfirmed) leaveRoom(`La sala está llena (máximo ${MAX_PLAYERS})`);
      break;
    }

    case 'NOTICE': {
      if (msg.text) {
        sound.playToast();
        showToast(msg.text);
      }
      break;
    }
  }
}

// ==================== LÓGICA DEL ANFITRIÓN Y TURNOS ====================
function broadcastState() {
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

function startNewRoundAsHost(resolveVotes = false, { briefing = false } = {}) {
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
  appState.room.drawnCount = {};
  appState.room.outOrder = [];
  appState.room.startedAt = Date.now();
  appState.room.endedAt = null;
  appState.room.startTurnNo = (appState.room.turnNo || 0) + 1;

  appState.room.phase = 'playing';
  appState.room.running = false;
  appState.room.direction = 1;
  appState.room.knightGlobalIndex = -1;
  appState.room.stepSeq += 1;
  appState.room.turnIndex = 0;
  // Desde el lobby: primero la pantalla de "¿listos?" con las reglas; luego la ruleta de quien empieza
  appState.room.turnState = briefing ? 'briefing' : 'opening';
  appState.room.readyIds = [];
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

// ==================== APERTURA: RULETA, PEANA, VUELTA Y "¡EMPEZAMOS!" ====================
// 1) ruleta: la pantalla del movil al que le toca se pone amarilla entera con "Empieza..." y va
//    pasando de movil en movil hasta frenar en uno al azar, que se queda amarillo con su nombre
// 2) la peana cae en su ficha y se queda ahi  3) cartel  4) turno 1 de ese jugador
const OPENING_FIRST_MS = 900;
const ROULETTE_NAME_MS = 1900;
const OPENING_START_PAUSE_MS = 1200;
const BANNER_MS = 1700;
const BANNER_TEXTS = { start: '¡Empezamos!' };

function runOpeningSequence() {
  if (!appState.isHost) return;
  const players = appState.room.players;
  runRoulette(players, 'opening', OPENING_FIRST_MS, (chosen) => openingShowPeana(players.indexOf(chosen)));
}

// Ruleta de pantallas amarillas por los candidatos (en orden de mesa) que frena en uno al azar.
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
    const p = candidates[tick % n];
    const msg = { type: 'ROULETTE_TICK', playerId: p.id, name: p.name, kind: state, final, executeAt: Date.now() + LEAD_TIME_MS };
    network.broadcast(msg);
    scheduleRouletteTick(msg);
    tick += 1;
    if (final) {
      turnMoveTimer = setTimeout(() => {
        if (appState.room.phase !== 'playing' || appState.room.turnState !== state) return;
        onDone(candidates[winner]);
      }, ROULETTE_NAME_MS + LEAD_TIME_MS);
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
  // La peana cae en su ficha y se queda ahi (sin vuelta a la mesa)
  triggerHostStep(slot.globalIndex, { appear: true });
  turnMoveTimer = setTimeout(() => {
    if (appState.room.phase !== 'playing' || appState.room.turnState !== 'opening') return;
    network.broadcast({ type: 'BANNER', key: 'start' });
    showBanner(BANNER_TEXTS.start);
    turnMoveTimer = setTimeout(() => {
      if (appState.room.phase !== 'playing') return;
      beginTurn(winner);
      hostSync();
    }, BANNER_MS);
  }, OPENING_START_PAUSE_MS);
}

let rouletteStepSeq = 0;

function scheduleRouletteTick(msg) {
  const localExecuteAt = msg.executeAt - appState.clockOffsetMs;
  const delay = Math.max(0, Math.min(800, localExecuteAt - Date.now()));
  const timer = realSetTimeout(() => {
    pendingStepTimers.delete(timer);
    if (appState.view !== 'board') return;
    highlightRadar(msg.playerId);
    const isMine = msg.playerId === myClientId;
    rouletteStepSeq += 1;
    if (!isMine) {
      hideRouletteScreen();
      if (msg.final) sound.playRouletteLock();
      else sound.playRouletteTick(rouletteStepSeq, false);
      return;
    }
    showRouletteScreen(msg);
    if (msg.final) {
      sound.playRouletteLock();
      sound.vibrate([40, 40, 80]);
    } else {
      sound.playRouletteTick(rouletteStepSeq, true);
    }
  }, delay);
  pendingStepTimers.add(timer);
}

// Pantalla entera amarilla en el movil al que le toca la ruleta: "Empieza..." mientras gira
// y, cuando frena, el nombre de quien empieza (o donde aparece la peana) en grande
let rouletteEl = null;
let rouletteHideTimer = null;
function showRouletteScreen(msg) {
  clearTimeout(rouletteHideTimer);
  if (!rouletteEl || !rouletteEl.isConnected) {
    rouletteEl = document.createElement('div');
    rouletteEl.className = 'roulette-screen';
    rouletteEl.innerHTML = '<span class="roulette-kicker"></span><span class="roulette-text"></span>';
    document.body.appendChild(rouletteEl);
  }
  const opening = msg.kind !== 'roulette';
  const kicker = rouletteEl.querySelector('.roulette-kicker');
  const text = rouletteEl.querySelector('.roulette-text');
  rouletteEl.classList.toggle('roulette-final', Boolean(msg.final));
  rouletteEl.classList.remove('roulette-out');
  if (msg.final) {
    kicker.textContent = opening ? 'Empieza' : 'La peana aparece en';
    text.textContent = msg.name || '';
    // Se va justo antes de que caiga la peana en su ficha
    rouletteHideTimer = realSetTimeout(() => hideRouletteScreen(), ms(ROULETTE_NAME_MS) - 150);
  } else {
    kicker.textContent = '';
    text.textContent = opening ? 'Empieza...' : 'Aparece...';
  }
  rouletteEl.classList.add('roulette-on');
  // Reinicia el golpe de entrada en cada paso de la ruleta
  text.style.animation = 'none';
  void text.offsetWidth;
  text.style.animation = '';
}

function hideRouletteScreen(now = false) {
  clearTimeout(rouletteHideTimer);
  if (!rouletteEl || !rouletteEl.classList.contains('roulette-on')) return;
  if (now) {
    rouletteEl.classList.remove('roulette-on', 'roulette-final', 'roulette-out');
    return;
  }
  rouletteEl.classList.add('roulette-out');
  rouletteHideTimer = realSetTimeout(() => rouletteEl?.classList.remove('roulette-on', 'roulette-final', 'roulette-out'), 260);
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
  const span = document.createElement('span');
  span.textContent = text;
  el.appendChild(span);
  document.body.appendChild(el);
  sound.playBanner();
  setTimeout(() => el.remove(), BANNER_MS);
}

function startGameFromLobby() {
  if (!appState.isHost) return;
  sound.unlock();
  sound.playGameStart();
  tryLockLandscape();
  wakeLock.enable();
  startNewRoundAsHost(true, { briefing: true });
}

// ==================== PANTALLA "¿LISTOS?" (antes de la primera ruleta) ====================
// Amarillo a pantalla completa con tres vinetas de reglas y los jugadores abajo, apagados
// hasta que cada uno toca la pantalla. Cuando estan todos (los conectados), empieza la ruleta.
const BRIEFING_GO_DELAY_MS = 900;
let briefingEl = null;
let briefingGoTimer = null;
let briefingTapped = false;
let briefingWasOn = false;
let briefingPrevReadyCount = 0;

function hostMarkReady(id) {
  const room = appState.room;
  if (room.phase !== 'playing' || room.turnState !== 'briefing') return;
  if (!room.readyIds) room.readyIds = [];
  if (!room.readyIds.includes(id)) room.readyIds.push(id);
  broadcastState();
  renderCurrentView();
  maybeFinishBriefing();
}

// Todos los conectados listos: se deja ver el ultimo tic un momento y arranca la ruleta
function maybeFinishBriefing() {
  const room = appState.room;
  if (!appState.isHost || room.phase !== 'playing' || room.turnState !== 'briefing' || briefingGoTimer) return;
  const need = room.players.filter((p) => !p.spectator && p.connected !== false);
  if (!need.length || !need.every((p) => room.readyIds?.includes(p.id))) return;
  briefingGoTimer = setTimeout(() => {
    briefingGoTimer = null;
    if (!appState.isHost || room !== appState.room || room.phase !== 'playing' || room.turnState !== 'briefing') return;
    room.turnState = 'opening';
    broadcastState();
    renderCurrentView();
    runOpeningSequence();
  }, BRIEFING_GO_DELAY_MS);
}

function onBriefingTap() {
  const room = appState.room;
  if (room.phase !== 'playing' || room.turnState !== 'briefing') return;
  if (room.readyIds?.includes(myClientId)) return;
  sound.unlock();
  const total = room.players.filter((p) => !p.spectator && p.connected !== false).length;
  const nextCount = (room.readyIds?.length || 0) + 1;
  sound.playReadyTick(nextCount, total, true);
  sound.vibrate(14);
  briefingTapped = true;
  briefingPrevReadyCount = Math.max(briefingPrevReadyCount, nextCount);
  if (appState.isHost) {
    hostMarkReady(myClientId);
    return;
  }
  // Se marca ya en mi pantalla; el anfitrion lo confirma con el siguiente estado
  if (!room.readyIds) room.readyIds = [];
  room.readyIds.push(myClientId);
  network.sendToHost({ type: 'READY' });
  renderBriefing();
}

function briefingPanels() {
  const bagArt = els.bagTap.querySelector('.bag-svg')?.outerHTML || '';
  const panel = (n, art, text) =>
    `<div class="briefing-panel"><span class="briefing-num">${n}</span><div class="briefing-art">${art}</div><p>${text}</p></div>`;
  const arrow = '<span class="briefing-arrow" aria-hidden="true">›</span>';
  return (
    panel(1, `<span class="briefing-bag">${bagArt}</span>`, 'Saca fichas del saco') +
    arrow +
    panel(2, `${miniTile()}<span class="howto-arrow">➜</span><span class="howto-stack">${miniBadge(2, 'blue')}${miniBadge(1, 'red')}</span>`, 'Repártelas como quieras') +
    arrow +
    panel(3, `<span class="howto-horse">${DIE_ANIMAL_SVG}</span>${miniTile()}<b class="howto-dmg">−1</b>${HEART_MINI()}`, 'Si el caballero cae en una casilla tuya, te quita una vida')
  );
}

function renderBriefing() {
  const room = appState.room;
  const on = appState.view === 'board' && room?.phase === 'playing' && room.turnState === 'briefing';
  if (!on) {
    if (briefingEl) briefingEl.hidden = true;
    briefingTapped = false;
    briefingWasOn = false;
    briefingPrevReadyCount = 0;
    return;
  }
  if (!briefingEl || !briefingEl.isConnected) {
    briefingEl = document.createElement('div');
    briefingEl.className = 'briefing-screen';
    briefingEl.innerHTML = `<div class="briefing-panels">${briefingPanels()}</div><div class="briefing-cta"></div><div class="briefing-players"></div>`;
    briefingEl.addEventListener('click', onBriefingTap);
    document.body.appendChild(briefingEl);
  }
  briefingEl.hidden = false;
  const ready = room.readyIds || [];
  const players = room.players.filter((p) => !p.spectator);
  if (!briefingWasOn) {
    briefingWasOn = true;
    briefingPrevReadyCount = ready.length;
    sound.playBriefingOpen();
  } else if (ready.length > briefingPrevReadyCount) {
    const need = players.filter((p) => p.connected !== false).length;
    sound.playReadyTick(ready.length, need, false);
    briefingPrevReadyCount = ready.length;
  }
  const amReady = ready.includes(myClientId);
  briefingEl.classList.toggle('briefing-me-ready', amReady);
  briefingEl.querySelector('.briefing-cta').textContent = amReady ? '¡Listo! Esperando a los demás…' : 'Haz tap cuando estés listo';
  const list = briefingEl.querySelector('.briefing-players');
  const html = players
    .map((p) => {
      const c = getPlayerColor(p);
      const isReady = ready.includes(p.id);
      const cls = `briefing-player${isReady ? ' briefing-player-ready' : ''}${p.id === myClientId ? ' briefing-player-me' : ''}`;
      return `<div class="${cls}" data-pid="${escapeHtml(p.id)}"><span class="briefing-badge" style="--pc-bg:${c.bg};--pc-border:${c.border};--pc-text:${c.text}">${room.players.indexOf(p) + 1}<span class="briefing-tick" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span></span><span class="briefing-name"></span></div>`;
    })
    .join('');
  if (list.dataset.html !== html) {
    list.dataset.html = html;
    list.innerHTML = html;
    list.querySelectorAll('.briefing-player').forEach((el, i) => {
      el.querySelector('.briefing-name').textContent = players[i].name;
    });
  }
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
  sound.playReorder();
  broadcastState();
  renderLobby();
}

// ==================== FLUJO DEL TURNO (host) ====================
// 1) bolsa -> 2) ficha revelada -> 3) elegir destino (yo u otro) -> 4) el receptor la coloca
// 5) dado de pasos -> 6) foco en el caballo -> 7) saltos -> 8) efecto de la casilla -> siguiente turno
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
  if (!appState.room.drawnCount) appState.room.drawnCount = {};
  appState.room.drawnCount[kind] = (appState.room.drawnCount[kind] || 0) + 1;
  appState.room.turnState = 'drawing';
  appState.room.drawnTile = { kind, playerId: player.id, playerName: player.name };
  const msg = { type: 'TILE_DRAWN', kind, playerId: player.id, playerName: player.name };
  network.broadcast(msg);
  handleTileDrawnEvent(msg);
  hostSync();

  // La ficha se queda a la vista hasta que el jugador toca "Continuar"
}

function hostHandleDrawnOk(requesterId) {
  if (!appState.isHost || appState.room.phase !== 'playing' || appState.room.turnState !== 'drawing') return;
  const player = currentTurnPlayer();
  if (!player || player.id !== requesterId) return;
  if (requesterId !== myClientId) sound.playConfirm();
  if (getTargetCandidates().length > 0) {
    appState.room.turnState = 'choosing_target';
  } else {
    appState.room.drawnTile = null;
    appState.room.turnState = 'waiting_roll';
  }
  hostSync();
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
  if (target.id !== player.id) {
    playerStats(player.id).sent += 1;
    if (kind === 'bomb') playerStats(player.id).bombs = (playerStats(player.id).bombs || 0) + 1;
  }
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

  const sideClean = side === 'left' ? 'left' : 'right';
  const placed = addTileToPlayer(target, sideClean, pending.kind, pending.fromId);
  if (placed && requesterId !== myClientId) sound.playTilePlace(sideClean);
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

  const dieFaces = Object.values(dieFaceMap());
  const numberValue = dieFaces[Math.floor(Math.random() * dieFaces.length)];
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

// ==================== REACCIONES ENTRE JUGADORES ====================
// Toca el numero de otro jugador en la barra de arriba y mandale una cara
const lastReactAt = new Map();

function hostHandleReact(fromId, toId, r) {
  const room = appState.room;
  if (!room || !REACTION_IDS.includes(r)) return;
  const from = room.players.find((p) => p.id === fromId);
  const to = room.players.find((p) => p.id === toId);
  if (!from || !to || from.id === to.id) return;
  const now = Date.now();
  if (now - (lastReactAt.get(fromId) || 0) < 1200) return;
  lastReactAt.set(fromId, now);
  // Quien la manda va en "by": la red pone en "from" a quien publica, y aqui publica el anfitrion
  const msg = { type: 'REACTION', by: fromId, to: toId, r };
  network.broadcast(msg);
  handleReactionEvent(msg);
}

function sendReaction(toId, r) {
  sound.unlock();
  sound.playReactionSend();
  if (appState.isHost) hostHandleReact(myClientId, toId, r);
  else network.sendToHost({ type: 'REACT', to: toId, r });
}

function handleReactionEvent(msg) {
  const room = appState.room;
  const fromId = msg.by || msg.from;
  const from = room?.players.find((p) => p.id === fromId);
  if (!from || !REACTION_IDS.includes(msg.r)) return;
  // Burbuja pequena que sale del numero de quien la manda y vuela al de quien la recibe (la ve toda la mesa)
  const medallion = (id) => els.tableRadar.querySelector(`.radar-medallion[data-player-id="${CSS.escape(id)}"]`);
  const target = medallion(msg.to);
  const source = medallion(fromId);
  if (target) {
    const r = target.getBoundingClientRect();
    const bubble = document.createElement('span');
    bubble.className = 'react-bubble';
    bubble.innerHTML = reactionIconHtml(msg.r) + miniBadge(room.players.indexOf(from) + 1, from.color);
    bubble.style.left = `${r.left + r.width / 2}px`;
    bubble.style.top = `${r.bottom}px`;
    document.body.appendChild(bubble);
    if (source && source !== target && bubble.animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const s = source.getBoundingClientRect();
      const dx = s.left + s.width / 2 - (r.left + r.width / 2);
      const dy = s.bottom - r.bottom;
      bubble.style.animation = 'none';
      bubble.animate(
        [
          { opacity: 0, transform: `translate(${dx}px, ${dy}px) scale(.5)` },
          { opacity: 1, transform: `translate(${dx}px, ${dy + 6}px) scale(1.1)`, offset: 0.15 },
          { opacity: 1, transform: 'translate(0, 6px) scale(1.15)', offset: 0.5, easing: 'ease-out' },
          { opacity: 1, transform: 'translate(0, 10px) scale(1)', offset: 0.85 },
          { opacity: 0, transform: 'translate(0, 20px) scale(.9)' },
        ],
        { duration: 1900, easing: 'ease-in-out', fill: 'both' }
      );
    }
    realSetTimeout(() => bubble.remove(), 1950);
  }
  if (msg.to !== myClientId) {
    if (appState.isHost) setTimeout(() => sound.playReaction(msg.r), 260);
    return;
  }
  // A quien va dirigida: cara grande en el centro con el nombre de quien la manda
  const c = getPlayerColor(from);
  const big = document.createElement('div');
  big.className = 'react-big';
  big.innerHTML = `<span class="react-face">${reactionIconHtml(msg.r)}</span><span class="react-from" style="--pc-bg:${c.bg};--pc-border:${c.border};--pc-text:${c.text}"></span>`;
  big.querySelector('.react-from').textContent = from.name;
  document.body.appendChild(big);
  sound.playReaction(msg.r);
  sound.vibrate(30);
  realSetTimeout(() => big.remove(), 2200);
}

let reactMenu = null;
function closeReactMenu() {
  reactMenu?.remove();
  reactMenu = null;
}

function openReactMenu(node) {
  const toId = node.dataset.playerId;
  closeReactMenu();
  if (!toId || toId === myClientId) return;
  const player = appState.room?.players.find((p) => p.id === toId);
  if (!player) return;
  sound.unlock();
  sound.playModalOpen();
  const r = node.getBoundingClientRect();
  reactMenu = document.createElement('div');
  reactMenu.className = 'react-menu';
  reactMenu.style.left = `${Math.min(window.innerWidth - 110, Math.max(110, r.left + r.width / 2))}px`;
  reactMenu.style.top = `${r.bottom + 8}px`;
  const title = document.createElement('div');
  title.className = 'react-menu-title';
  title.textContent = `Para ${player.name}`;
  const row = document.createElement('div');
  row.className = 'react-menu-row';
  REACTIONS.forEach(({ id: face, label }) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = label;
    b.innerHTML = reactionIconHtml(face);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      sendReaction(toId, face);
      closeReactMenu();
    });
    row.appendChild(b);
  });
  reactMenu.append(title, row);
  document.body.appendChild(reactMenu);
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

    // Siempre hay pison: la peana salta, se queda en el aire y cae; al caer se aplica la casilla
    const apply = () => {
      if (landed.kind === 'reverse') {
        // Si el caballo cae justo aqui (pison), da la vuelta y ademas su dueno pierde 1 vida
        appState.room.direction *= -1;
        applyTileDamage(landed, 1, 'reverse');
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
      finishTurnAfterLanding();
    };
    stompThen(landed, apply);
    return;
  }
  finishTurnAfterLanding();
}

// Pison: la peana salta, se queda en el aire y cae de golpe; justo al caer se resuelve la casilla
function stompThen(landed, apply) {
  const stomp = { type: 'KNIGHT_STOMP', playerId: landed.playerId, tileIndex: landed.tileIndex };
  network.broadcast(stomp);
  handleKnightStomp(stomp);
  turnMoveTimer = setTimeout(() => {
    if (appState.room.phase !== 'playing') return;
    apply();
  }, STOMP_IMPACT_MS);
}

function handleKnightStomp(msg) {
  const isMine = msg.playerId === myClientId;
  if (isMine || appState.isHost) sound.playStompUp();
  if (!isMine || !boardPeanaCanvas) return;
  startPeanaStomp();
  sound.vibrate(20);
}

function finishTurnAfterLanding() {
  const alivePlayers = appState.room.players.filter((p) => p.lives > 0);
  if (appState.room.players.length > 1 && alivePlayers.length <= 1) {
    broadcastState();
    turnMoveTimer = setTimeout(() => {
      if (appState.room.phase !== 'playing') return;
      appState.room.turnState = 'finished';
      appState.room.endedAt = Date.now();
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
    if (appState.isHost) {
      sound.playBagShake();
      setTimeout(() => sound.playTileReveal(msg.kind), 760);
    } else {
      sound.playToast();
    }
    showToast(`${msg.playerName} saca: ${tileKind(msg.kind).label}`);
  }
}

function handleTilesSentEvent(msg) {
  const k = tileKind(msg.kind);
  if (msg.fromId === msg.targetId) {
    if (msg.fromId !== myClientId) {
      if (appState.isHost) {
        sound.playTileThrow();
        setTimeout(() => sound.playTileLand(), 650);
      }
      showToast(`${msg.fromName} se queda ${k.article}`);
    }
  } else if (msg.targetId === myClientId) {
    sound.vibrate(60);
    showToast(`¡${msg.fromName} te lanza ${k.article}!`);
  } else if (msg.fromId !== myClientId) {
    if (appState.isHost) {
      sound.playTileThrow();
      setTimeout(() => sound.playTileLand(), 700);
    }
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
  sound.playBagShake();
  setTimeout(() => {
    sound.playTileReveal(kind);
    sound.vibrate(40);
    if (appState.view === 'board') renderTurnStage();
  }, 760);
}

// Parte 1: en la pantalla del que tira, la ficha sale disparada hacia el jugador elegido
function playThrowAnimation(targetBtn, kind) {
  const stage = els.turnStage.getBoundingClientRect();
  const to = targetBtn.getBoundingClientRect();
  sound.playTileThrow();
  flyTiles(1, { x: stage.left + stage.width / 2, y: stage.top + 50 }, to, {
    duration: 700,
    arc: -70,
    big: true,
    icon: tileKindIcon(kind),
    onEach: () => {
      bounce(targetBtn);
      sound.playTileLand();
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
  sound.playTileIncoming(kind);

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
        sound.playTileLand();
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
// Al elegir para quien es la ficha: el ojo de la fila "Tú" oculta el selector para ver mis fichas
let peekMyTiles = false;
let peekBackBtn = null;
const EYE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5c2 0 3.7.6 5.1 1.5M22 12s-3.6 6.5-10 6.5c-2 0-3.7-.6-5.1-1.5"/><circle cx="12" cy="12" r="3"/><path d="M4 20 20 4"/></svg>';

function updatePeekBackButton(show) {
  if (!peekBackBtn) {
    peekBackBtn = document.createElement('button');
    peekBackBtn.type = 'button';
    peekBackBtn.className = 'peek-back-btn';
    peekBackBtn.innerHTML = `${EYE_OFF_SVG}<span>Volver a elegir</span>`;
    peekBackBtn.addEventListener('click', () => {
      sound.playPeek(false);
      peekMyTiles = false;
      renderTurnStage();
    });
    document.body.appendChild(peekBackBtn);
  }
  peekBackBtn.hidden = !show;
}

function placeReceivedTile(side) {
  if (Date.now() < receiveReadyAt) return;
  sound.unlock();
  sound.playTilePlace(side);
  lastPlacedSide = side;
  els.btnPlaceLeft.disabled = true;
  els.btnPlaceRight.disabled = true;
  if (appState.isHost) {
    hostHandlePlaceReceived(myClientId, side);
  } else {
    network.sendToHost({ type: 'PLACE_RECEIVED', side });
  }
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

  buildDiceFaces();
  const faceMap = dieFaceMap();
  const faces = CUBE_FACES.filter((f) => faceMap[f] === rollEvent.numberValue);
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
    sound.playDiceResult(n);
    if (appState.view === 'board') renderTurnStage();
  }, 1350);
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
  sound.playEliminated();
  const el = document.createElement('div');
  el.className = 'elim-card';
  el.innerHTML = `
    <div class="elim-row">
      ${dead.map((p) => `<span class="elim-dead">${badge(p)}<i class="elim-x">✕</i></span>`).join('')}
      <span class="elim-name">${escapeHtml(dead.map((p) => p.name).join(' y '))} fuera</span>
    </div>
    <div class="elim-row elim-row-sub">
      <span class="elim-tiles"><i></i><i></i><i></i></span><span class="elim-arrow">→</span><span class="elim-trash">✕</span>
      <span class="elim-sep"></span><span class="elim-horse">${DIE_ANIMAL_SVG}</span><span class="elim-arrow">→</span><span class="elim-q">?</span>
    </div>`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2800);
}

let damagedTile = null;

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
    sound.playSpecial('reverse');
    flash('tile-fx-reverse');
    if (impactMsg.damage > 0) {
      // Pison en el cambio de sentido: tambien hace dano
      sound.playHit();
      if (isMine) {
        sound.vibrate(90);
        flashScreenEdges('red');
        damagedTile = { playerId: impactMsg.victimId, tileIndex: impactMsg.tileIndex, until: Date.now() + ms(LANDING_PAUSE_MS) };
        if (card) card.classList.add('tile-damage');
        setTimeout(() => playHeartBreak(impactMsg.damage), 120);
      } else if (appState.isHost) {
        setTimeout(() => sound.playHeartBreak(), 120);
      }
      showToast(
        impactMsg.remainingLives > 0
          ? `¡Cambio de sentido! ${impactMsg.victimName} pierde 1 vida y el caballo da la vuelta`
          : `¡Cambio de sentido! ${impactMsg.victimName} se queda sin vidas`
      );
    } else {
      showToast('¡Cambio de sentido! El caballo da la vuelta');
    }
  } else if (effect === 'shield') {
    if (isMine) sound.vibrate([40, 30, 40]);
    sound.playSpecial('shield');
    flash('tile-fx-shield');
    showToast(`¡Escudo! ${impactMsg.victimName} no pierde vida y el escudo se rompe`);
  } else if (effect === 'heal') {
    if (isMine) {
      sound.vibrate(50);
      flashScreenEdges('green');
    }
    sound.playSpecial('heal');
    flash('tile-fx-heal');
    showToast(
      impactMsg.healed > 0
        ? `¡Curación! ${impactMsg.victimName} gana 1 vida`
        : `¡Curación! ${impactMsg.victimName} ya tenía todas sus vidas`
    );
  } else if (effect === 'ice') {
    sound.playSpecial('ice');
    flash('tile-fx-ice');
    showToast('¡Hielo! El caballo resbala una casilla más');
  } else if (effect === 'spring') {
    if (isMine) sound.vibrate([30, 20, 60]);
    sound.playSpecial('spring');
    flash('tile-fx-spring');
    showToast('¡Muelle! El caballo salta al jugador siguiente');
  } else {
    if (effect === 'bomb') sound.playBomb();
    else sound.playHit();
    if (isMine) sound.vibrate(effect === 'bomb' ? [120, 60, 160] : 90);
    if (isMine && impactMsg.damage > 0) {
      flashScreenEdges('red');
      // La ficha donde ha caido se queda roja durante la pausa y sale un corazon partiendose
      damagedTile = { playerId: impactMsg.victimId, tileIndex: impactMsg.tileIndex, until: Date.now() + ms(LANDING_PAUSE_MS) };
      if (card) card.classList.add('tile-damage');
      setTimeout(() => playHeartBreak(impactMsg.damage), effect === 'bomb' ? 650 : 120);
    } else if (appState.isHost && impactMsg.damage > 0) {
      if (effect === 'bomb') setTimeout(() => sound.playBombDebris(), 140);
      setTimeout(() => sound.playHeartBreak(), effect === 'bomb' ? 650 : 120);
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
    setKnightHere(isOnMyPhone);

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
      }
    } else {
      card.classList.remove('tile-active');
    }
  });

  if (isOnMyPhone || appState.isHost) {
    if (stepMsg?.appear) sound.playPeanaAppear(appState.room.animal);
    else sound.playHoof(knight.seq, appState.room.animal);
  }
  if (isOnMyPhone) {
    sound.vibrate(24);
    pulseKnightStepEdges();
  }
}

// ==================== RENDERIZADO ====================
function renderCurrentView() {
  if (appState.view === 'lobby') renderLobby();
  if (appState.view === 'board') renderBoard();
  renderBriefing();
  syncMusicState();
  scheduleSpeedSync();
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
  sound.setMasterMuted(muted);
  renderAudioBadges();
}

// Solo simulador: termina la partida al momento para ver la pantalla final
function debugFinishGame(winnerIndex) {
  const room = appState.room;
  if (!room || room.phase !== 'playing') return;
  // Corta todo lo pendiente del turno (pasos del caballo, pisotones, ruleta...) para que no siga la partida
  clearAllGameTimers();
  clearTimeout(turnMoveTimer);
  clearTimeout(rollAnimTimer);
  clearTimeout(hostLoopTimer);
  const players = room.players.filter((p) => !p.spectator);
  const winner = players[Math.min(winnerIndex, players.length - 1)];
  if (!winner) return;
  room.stats = room.stats || {};
  room.outOrder = [];
  players.forEach((p) => {
    const st = (room.stats[p.id] = room.stats[p.id] || { sent: 0, dmg: 0, kills: 0, bombs: 0 });
    if (!st.sent) Object.assign(st, { sent: 1 + Math.floor(Math.random() * 5), dmg: Math.floor(Math.random() * 4), kills: Math.floor(Math.random() * 2), bombs: Math.floor(Math.random() * 2) });
    if (p.id !== winner.id) {
      p.lives = 0;
      p.out = true;
      room.outOrder.push(p.id);
    }
  });
  room.turnState = 'finished';
  room.endedAt = Date.now();
  room.winnerId = winner.id;
  hostSync();
}

function bindSimBridge(resumed = false) {
  if (!SIM_SLOT) return;
  // Gancho para pruebas automaticas del simulador
  window.__ec = { appState, TILE_KINDS, buildTrack, sound, leaveRoom };
  if (URL_PARAMS.get('mute') === '1') setSoundMuted(true);
  if (URL_PARAMS.has('music')) sound.setMusic(URL_PARAMS.get('music') !== '0');
  if (URL_PARAMS.has('sfx')) sound.setSfx(URL_PARAMS.get('sfx') !== '0');
  renderAudioBadges();

  // Si se toca en cualquier movil del simulador, avisamos al padre para desbloquear el audio del anfitrion
  const notifyGesture = () => postToSim({ type: 'gesture' });
  window.addEventListener('pointerdown', notifyGesture, { passive: true, capture: true });

  window.addEventListener('message', (e) => {
    const msg = e.data;
    if (!msg || msg.source !== 'ec-sim-parent') return;
    if (msg.type === 'start' && appState.isHost && appState.room?.phase === 'lobby') startGameFromLobby();
    if (msg.type === 'speed' && appState.room) setGameSpeed(msg.speed);
    if (msg.type === 'mute') setSoundMuted(Boolean(msg.muted));
    if (msg.type === 'audio') {
      if (typeof msg.music === 'boolean') sound.setMusic(msg.music);
      if (typeof msg.sfx === 'boolean') sound.setSfx(msg.sfx);
      renderAudioBadges();
      syncMusicState();
    }
    if (msg.type === 'unlock-audio') {
      sound.unlock();
      syncMusicState();
    }
    if (msg.type === 'debug-win' && appState.isHost) debugFinishGame(msg.winnerIndex || 0);
  });
  realSetTimeout(() => {
    if (resumed) return reportToSim();
    if (URL_PARAMS.get('autocreate') === '1') createRoom();
    const code = cleanRoomCodeInput(URL_PARAMS.get('join'));
    if (isValidRoomCode(code)) {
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
  sound.playConfirm();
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
  renderLobbyOptions();
  const myColor = myIndex >= 0 ? PLAYER_COLORS.find((c) => c.id === players[myIndex].color) : null;
  els.lobbySeatBanner.classList.toggle('seat-banner-colored', Boolean(myColor));
  if (myColor) {
    els.lobbySeatBanner.style.setProperty('--pc-light', myColor.light);
    els.lobbySeatBanner.style.setProperty('--pc-border', myColor.border);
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
  if (isEditingMyName || lobbyDrag?.active) return;

  // FLIP: recordar donde estaba cada fila para animar el cambio de puesto
  const prevRowTops = new Map();
  els.lobbyPlayerList.querySelectorAll(':scope > .player-row[data-pid]').forEach((row) => {
    prevRowTops.set(row.dataset.pid, row.getBoundingClientRect().top);
  });
  els.lobbyPlayerList.classList.toggle('player-list-host', appState.isHost && players.length > 1);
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
      li.dataset.pid = p.id;
      if (isMe) li.title = 'Pulsa para cambiar tu nombre';
      if (appState.isHost && players.length > 1) {
        li.addEventListener('pointerdown', (e) => lobbyRowPointerDown(e, li));
      }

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
        upBtn.innerHTML = ARROW_UP_SVG;
        upBtn.disabled = idx === 0;
        upBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          reorderPlayer(idx, -1);
        });

        const downBtn = document.createElement('button');
        downBtn.className = 'reorder-btn';
        downBtn.setAttribute('aria-label', 'Bajar puesto');
        downBtn.innerHTML = ARROW_DOWN_SVG;
        downBtn.disabled = idx === players.length - 1;
        downBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          reorderPlayer(idx, 1);
        });

        right.append(upBtn, downBtn);
      }

      if (isMe) {
        li.addEventListener('click', () => {
          if (isEditingMyName || Date.now() < lobbyDragClickBlockUntil) return;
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
            submitMyRename(input.value);
          });
          input.addEventListener('keydown', (ev) => {
            if (ev.key === 'Escape') {
              sound.playBack();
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
    animateLobbyRowMoves(prevRowTops);
  }
}

function animateLobbyRowMoves(prevRowTops) {
  if (!prevRowTops.size) return;
  els.lobbyPlayerList.querySelectorAll(':scope > .player-row[data-pid]').forEach((row) => {
    const before = prevRowTops.get(row.dataset.pid);
    if (before === undefined) return;
    const dy = before - row.getBoundingClientRect().top;
    if (Math.abs(dy) < 1) return;
    row.animate(
      [{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }],
      { duration: 320, easing: 'cubic-bezier(.22,1.2,.36,1)' },
    );
  });
}

// ==================== LOBBY: ARRASTRAR FILAS (anfitrion) ====================
// Mantener pulsada una fila la "coge"; al arrastrar, las demas se apartan para
// mostrar donde caera; al soltar se fija el nuevo orden.
const LOBBY_HOLD_MS = 320;
const LOBBY_HOLD_SLOP = 10;
let lobbyDrag = null;
let lobbyDragClickBlockUntil = 0;

function lobbyRowPointerDown(e, li) {
  if (!appState.isHost || isEditingMyName || lobbyDrag) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (e.target.closest('button, input, form')) return;
  if (els.lobbyPlayerList.children.length < 2) return;
  lobbyDrag = { li, pid: li.dataset.pid, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, active: false };
  lobbyDrag.timer = setTimeout(startLobbyDrag, LOBBY_HOLD_MS);
  li.classList.add('player-row-pressing');
  window.addEventListener('pointermove', onLobbyDragMove, { passive: false });
  window.addEventListener('pointerup', onLobbyDragEnd);
  window.addEventListener('pointercancel', onLobbyDragEnd);
}

function startLobbyDrag() {
  const d = lobbyDrag;
  if (!d || !d.li.isConnected) { stopLobbyDrag(); return; }
  const listEl = els.lobbyPlayerList;
  const rows = [...listEl.children];
  rows.forEach((r) => r.getAnimations().forEach((a) => a.finish()));
  // Coordenadas de contenido (sumando el scroll) para que la lista pueda desplazarse durante el arrastre
  d.scroll0 = listEl.scrollTop;
  const rects = rows.map((r) => {
    const b = r.getBoundingClientRect();
    return { top: b.top + d.scroll0, bottom: b.bottom + d.scroll0, height: b.height };
  });
  d.startY += d.scroll0;
  d.lastClientY = d.startY - d.scroll0;
  d.rows = rows;
  d.mids = rects.map((r) => r.top + r.height / 2);
  d.from = rows.indexOf(d.li);
  d.to = d.from;
  const own = rects[d.from];
  const gap = rows.length > 1 ? rects[1].top - rects[0].bottom : 0;
  d.step = own.height + gap;
  d.minDy = rects[0].top - own.top;
  d.maxDy = rects[rects.length - 1].bottom - own.bottom;
  d.ownMid = d.mids[d.from];
  d.active = true;
  d.li.classList.remove('player-row-pressing');
  d.li.classList.add('player-row-dragging');
  els.lobbyPlayerList.classList.add('player-list-dragging');
  sound.playDragPick();
  sound.vibrate(15);
  layoutLobbyDrag(0);
  d.raf = requestAnimationFrame(lobbyDragAutoScroll);
}

function lobbyDragDy() {
  const d = lobbyDrag;
  const y = d.lastClientY + els.lobbyPlayerList.scrollTop;
  return Math.max(d.minDy, Math.min(d.maxDy, y - d.startY));
}

// Cerca del borde de arriba o de abajo, la lista se desplaza sola
function lobbyDragAutoScroll() {
  const d = lobbyDrag;
  if (!d?.active) return;
  const listEl = els.lobbyPlayerList;
  const box = listEl.getBoundingClientRect();
  const zone = Math.min(48, box.height / 4);
  let v = 0;
  if (d.lastClientY < box.top + zone) v = -Math.ceil(((box.top + zone - d.lastClientY) / zone) * 9);
  else if (d.lastClientY > box.bottom - zone) v = Math.ceil(((d.lastClientY - (box.bottom - zone)) / zone) * 9);
  if (v) {
    const before = listEl.scrollTop;
    listEl.scrollTop = before + v;
    if (listEl.scrollTop !== before) layoutLobbyDrag(lobbyDragDy());
  }
  d.raf = requestAnimationFrame(lobbyDragAutoScroll);
}

function layoutLobbyDrag(dy) {
  const d = lobbyDrag;
  const center = d.ownMid + dy;
  let to = 0;
  d.mids.forEach((m, k) => { if (k !== d.from && m < center) to++; });
  if (to !== d.to) sound.playDragTick();
  d.to = to;
  d.rows.forEach((row, k) => {
    let seat = k;
    if (k === d.from) {
      row.style.transform = `translateY(${dy}px) scale(1.02)`;
      seat = to;
    } else {
      let shift = 0;
      if (d.from < k && k <= to) { shift = -d.step; seat = k - 1; }
      else if (to <= k && k < d.from) { shift = d.step; seat = k + 1; }
      row.style.transform = shift ? `translateY(${shift}px)` : '';
    }
    const num = row.querySelector('.player-seat-num');
    if (num) num.textContent = String(seat + 1);
  });
}

function onLobbyDragMove(e) {
  const d = lobbyDrag;
  if (!d || e.pointerId !== d.pointerId) return;
  if (!d.active) {
    if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > LOBBY_HOLD_SLOP) stopLobbyDrag();
    return;
  }
  e.preventDefault();
  d.lastClientY = e.clientY;
  layoutLobbyDrag(lobbyDragDy());
}

function onLobbyDragEnd(e) {
  const d = lobbyDrag;
  if (!d || e.pointerId !== d.pointerId) return;
  if (!d.active) { stopLobbyDrag(); return; }
  lobbyDragClickBlockUntil = Date.now() + 400;
  const list = appState.room.players;
  const from = list.findIndex((p) => p.id === d.pid);
  const to = Math.min(d.to, list.length - 1);
  stopLobbyDrag();
  if (from >= 0 && to !== from) {
    const [moved] = list.splice(from, 1);
    list.splice(to, 0, moved);
    sound.playDragDrop();
    broadcastState();
  } else {
    sound.playBack();
  }
  renderLobby(); // las filas se asientan con la animacion FLIP desde donde se soltaron
}

// Con una fila cogida, el dedo no debe desplazar la lista ni la pagina
document.addEventListener('touchmove', (e) => { if (lobbyDrag?.active) e.preventDefault(); }, { passive: false });

function stopLobbyDrag() {
  const d = lobbyDrag;
  if (!d) return;
  clearTimeout(d.timer);
  cancelAnimationFrame(d.raf);
  d.li.classList.remove('player-row-pressing', 'player-row-dragging');
  els.lobbyPlayerList.classList.remove('player-list-dragging');
  window.removeEventListener('pointermove', onLobbyDragMove);
  window.removeEventListener('pointerup', onLobbyDragEnd);
  window.removeEventListener('pointercancel', onLobbyDragEnd);
  lobbyDrag = null;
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






function openHowTo() {
  buildHowTo(els, { maxDieValue: maxDieValue(), tileKindIcon });
  closeSettingsMenu();
  showHowToPage(els, 0);
  els.howto.hidden = false;
  syncMusicMuffled();
}

let lastGameOverAudioKey = '';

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
    lastGameOverAudioKey = '';
    stopConfetti();
    return;
  }
  if (showOut) {
    stopConfetti();
    const outKey = `out|${room.startedAt || 0}|${me.spectator ? 'spec' : 'dead'}`;
    if (lastGameOverAudioKey !== outKey) {
      lastGameOverAudioKey = outKey;
      if (!me.spectator) sound.playDefeat();
    }
    els.gameOverTitle.textContent = me.spectator ? 'Mirando' : '¡Eliminado!';
    els.gameOverTitle.classList.toggle('lost', !me.spectator);
    els.gameOverLabel.textContent = me.spectator ? 'La partida ya había empezado: juegas en la próxima' : 'Te has quedado sin vidas';
    els.gameOverWinner.hidden = true;
    els.btnPlayAgain.hidden = true;
    els.gameOverWait.hidden = true;
    els.btnKeepWatching.hidden = false;
    els.goSummary.hidden = true;
    els.goPodium.hidden = true;
    els.goPodium.dataset.key = '';
    els.goHighlights.hidden = true;
    els.gameOver.classList.remove('go-won');
    return;
  }
  const winner = room.players.find((p) => p.id === room.winnerId);
  const iWon = winner && winner.id === myClientId;
  const endKey = `over|${room.startedAt || 0}|${room.winnerId || ''}`;
  if (lastGameOverAudioKey !== endKey) {
    lastGameOverAudioKey = endKey;
    if (iWon) sound.playVictory();
    else sound.playGameOver();
  }
  els.gameOverTitle.textContent = iWon ? '¡Has ganado!' : winner ? 'Has perdido' : 'Fin de la partida';
  els.gameOverTitle.classList.toggle('lost', !iWon);
  els.gameOverLabel.textContent = winner && !iWon ? `Gana ${winner.name}` : '';
  els.gameOverWinner.hidden = true;
  els.gameOver.classList.toggle('go-won', !!iWon);
  const wc = winner ? getPlayerColor(winner) : null;
  winnerConfettiColors = wc ? [wc.bg, wc.border, wc.light, '#ffcf6e', '#ffffff'] : null;
  // Solo el anfitrión puede pedir la revancha; el resto solo ve "Salir de la sala"
  els.btnPlayAgain.hidden = !appState.isHost;
  els.gameOverWait.hidden = true;
  els.btnKeepWatching.hidden = true;
  renderGameSummary(els, room, { myClientId, tileKindIcon });
  // Confeti solo para quien gana
  if (iWon && !confettiTimer) {
    confettiTimer = setInterval(spawnConfetti, 180);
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
      : { tileColors: ['sand'], lives: maxLives(), name: appState.myName };
  const myColors = ensureTileColors(me, Math.max(0, myIndex));
  const myKinds = ensureTileKinds(me, Math.max(0, myIndex));
  const track = buildTrack(players);
  const turnPlayer = players[appState.room.turnIndex] || null;
  const isMyTurn = Boolean(turnPlayer && turnPlayer.id === myClientId);

  els.boardSeatPill.textContent = myIndex >= 0 ? `#${myIndex + 1}` : '#';
  applyPlayerColor(els.boardSeatPill, me.color);
  els.boardPlayerName.textContent = me.name;
  // Tarjeta de mi color (como en el lobby) con numero, nombre y vidas
  const myPc = me.color ? getPlayerColor(me) : null;
  els.boardIdentity.classList.toggle('board-identity-colored', Boolean(myPc));
  if (myPc) {
    els.boardIdentity.style.setProperty('--pc-light', myPc.light);
    els.boardIdentity.style.setProperty('--pc-bg', myPc.bg);
    els.boardIdentity.style.setProperty('--pc-border', myPc.border);
    els.boardIdentity.style.setProperty('--pc-text', myPc.text);
  }

  els.boardLives.innerHTML = '';
  const currentLives = typeof me.lives === 'number' ? me.lives : maxLives();
  const prevLives = seenLives.has(myClientId) ? seenLives.get(myClientId) : currentLives;
  for (let i = 0; i < maxLives(); i++) {
    const wrap = document.createElement('span');
    wrap.innerHTML = SHIELD_SVG;
    const svg = wrap.firstElementChild;
    if (i >= currentLives) svg.classList.add('shield-lost');
    // Corazon que se acaba de perder: se rompe a la vista
    if (i >= currentLives && i < prevLives) svg.classList.add('shield-breaking');
    els.boardLives.appendChild(svg);
  }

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

    // Icono pequeno del caballo: se ve en el medallon de quien lo tiene (clase radar-medallion-active)
    const knightMark = document.createElement('span');
    knightMark.className = 'radar-knight';
    knightMark.setAttribute('aria-hidden', 'true');
    knightMark.innerHTML = DIE_ANIMAL_SVG;
    node.append(num, sub, knightMark);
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
      icon.className = 'tile-kind-icon';
      icon.innerHTML = tileKindIcon(kind);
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
    const ghostIcon = pending.kind && pending.kind !== 'normal' ? tileKindIcon(pending.kind) : '';
    els.btnPlaceLeft.querySelector('.place-ghost-icon').innerHTML = ghostIcon;
    els.btnPlaceRight.querySelector('.place-ghost-icon').innerHTML = ghostIcon;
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
  if (!appState.activeKnight) {
    els.tilesStage.classList.remove('tiles-stage-has-knight');
    setKnightHere(false);
  }
  renderRollPreview();
  const spotlight = appState.room.turnState === 'knight_ready';
  els.tilesStage.classList.toggle('knight-spotlight', spotlight);
  const spotlightKey = spotlight ? appState.room.turnNo : null;
  const playSpotlightHop = spotlight && spotlightKey !== lastSpotlightKey;
  lastSpotlightKey = spotlightKey;

  if (appState.activeKnight) {
    const isOnMyPhone = appState.activeKnight.playerId === myClientId;
    els.tilesStage.classList.toggle('tiles-stage-has-knight', isOnMyPhone);
    setKnightHere(isOnMyPhone);
    if (playSpotlightHop && (isOnMyPhone || appState.isHost)) {
      sound.playKnightReady();
    }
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
  const top = maxDieValue();
  const steps = revealed ? [room.lastRoll.numberValue] : Array.from({ length: top }, (_, i) => i + 1);
  // Recorrido real: si pasa por un cambio de sentido, los pasos siguientes vuelven hacia atras
  const path = rules.rollReachPath(track, room.knightGlobalIndex, room.direction, top);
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
    reachBorderEl.innerHTML = '<i class="rb-t"></i><i class="rb-b"></i><i class="rb-l"></i><i class="rb-r"></i>';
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
  els.turnStatusPill.classList.remove('turn-pill-player');
  const say = (text) => {
    els.turnStatusPill.hidden = false;
    els.turnStatusText.textContent = text;
  };
  // Esperando a otro: pildora flotante con el color de quien juega y "Es el turno de ..."
  const sayTurnOf = (player) => {
    say(`Es el turno de ${player.name}`);
    const c = getPlayerColor(player);
    els.turnStatusPill.classList.add('turn-pill-player');
    els.turnStatusPill.style.setProperty('--pc-bg', c.bg);
    els.turnStatusPill.style.setProperty('--pc-border', c.border);
    els.turnStatusPill.style.setProperty('--pc-text', c.text);
  };

  if (state === 'finished') {
    const winner = room.players.find((p) => p.id === room.winnerId);
    say(winner ? `Victoria de ${winner.name}` : 'Fin de la partida');
    els.btnNewRound.hidden = !appState.isHost;
    return;
  }
  if (state === 'opening' || state === 'briefing') {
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
  if (state === 'waiting_draw' || state === 'drawing' || state === 'choosing_target' || state === 'sending') sayTurnOf(turnPlayer);
  else if (state === 'waiting_roll' || state === 'rolling') {
    sayTurnOf(turnPlayer);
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
      sound.playTurnIntro();
      sound.vibrate(40);
      clearTimeout(introTimer);
      introTimer = setTimeout(() => {
        if (appState.view === 'board') renderTurnStage();
      }, TURN_INTRO_MS + 20);
    } else if (appState.isHost) {
      sound.playTurnIntro();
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
  // Mirando mis fichas con el ojo: el selector se aparta y se ve mi tablero
  if (!(isMyTurn && state === 'choosing_target')) peekMyTiles = false;
  if (mode === 'target' && peekMyTiles) mode = 'none';
  updatePeekBackButton(peekMyTiles && appState.view === 'board');

  const active = mode !== 'none';
  els.turnStage.hidden = !active;
  els.tilesStage.classList.toggle('tiles-stage-overlay', active);
  // Con la bolsa, el dado o el selector a la vista y la barra de abajo vacia, se centra en todo el hueco bajo la barra de arriba
  const dockEmpty = els.turnStatusPill.hidden && els.btnNewRound.hidden;
  els.views.board.classList.toggle('dock-collapsed', active && dockEmpty);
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
        els.drawnIcon.innerHTML = tileKindIcon(kind);
      }
      els.drawnName.textContent = k.label;
      els.drawnDesc.textContent = k.desc;
      els.drawnCard.className = `drawn-card drawn-${kind}`;
      const mine = currentTurnPlayer()?.id === myClientId;
      els.btnDrawnOk.hidden = !mine;
      els.btnDrawnOk.disabled = false;
      els.bagHint.textContent = '';
      els.btnBagInfo.hidden = true;
    } else {
      els.bagHint.textContent = state === 'waiting_draw' ? 'Toca la bolsa para sacar una ficha' : '¡Sacando...!';
      els.btnBagInfo.hidden = state !== 'waiting_draw';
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
  // La fila "Tú" siempre esta, aunque no puedas quedartela: lleva el ojo para ver tus fichas
  const meRow = makeRow('target-row-me', 'Tú');
  const eye = document.createElement('button');
  eye.type = 'button';
  eye.className = 'target-eye-btn';
  eye.setAttribute('aria-label', 'Ver mis fichas');
  eye.title = 'Ver mis fichas';
  eye.innerHTML = EYE_SVG;
  eye.addEventListener('click', () => {
    sound.unlock();
    sound.playPeek(true);
    peekMyTiles = true;
    renderTurnStage();
  });
  meRow.parentElement.insertBefore(eye, meRow.parentElement.firstChild);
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
    // Tarjeta entera del color del jugador
    const pc = getPlayerColor(p);
    btn.style.setProperty('--pc-bg', pc.bg);
    btn.style.setProperty('--pc-border', pc.border);
    btn.style.setProperty('--pc-text', pc.text);
    btn.style.setProperty('--pc-light', pc.light);
    btn.classList.add('target-btn-colored');
    btn.addEventListener('click', () => {
      sound.unlock();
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

// ==================== EVENTOS DE USUARIO ====================
function bindEvents() {
  els.btnForceLandscape.addEventListener('click', () => {
    sound.unlock();
    sound.playConfirm();
    tryLockLandscape();
    document.body.classList.add('rotate-bypassed');
    requestAnimationFrame(updateTileSizing);
  });

  // Tocar la peana de Inicio da un toque amistoso con su voz amortiguada
  els.homeCanvas.addEventListener('click', () => {
    sound.unlock();
    sound.playAnimalVote(appState.preferredAnimal);
  });

  els.btnCreate.addEventListener('click', createRoom);
  els.btnJoin.addEventListener('click', joinRoom);
  let lastCodeVal = '';
  els.inputCode.addEventListener('input', () => {
    const clean = cleanRoomCodeInput(els.inputCode.value);
    els.inputCode.value = clean;
    if (clean !== lastCodeVal) {
      sound.unlock();
      sound.playKeyTick();
      lastCodeVal = clean;
    }
    setHomeError('');
  });
  els.inputCode.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinRoom();
  });

  els.btnLobbyLeave.addEventListener('click', () => {
    sound.playBack();
    leaveRoom();
  });

  // Como se juega (inicio y ajustes) e info de la bolsa
  els.btnHowtoHome.addEventListener('click', () => {
    sound.unlock();
    sound.playModalOpen();
    openHowTo();
  });
  const closeHowTo = () => {
    if (els.howto.hidden) return;
    sound.playModalClose();
    els.howto.hidden = true;
    syncMusicMuffled();
  };
  els.btnHowtoClose.addEventListener('click', closeHowTo);
  els.howto.addEventListener('click', (e) => {
    if (e.target === els.howto) closeHowTo();
  });
  bindHowTo(els, sound, { onClose: syncMusicMuffled });

  els.btnBagInfo.addEventListener('click', (e) => {
    e.stopPropagation();
    sound.unlock();
    const opening = els.bagInfo.hidden;
    if (opening) {
      renderBagInfo(els, { onBoard: countTileKindsOnBoard(), drawn: appState.room.drawnCount || {}, tileKindIcon });
      sound.playModalOpen();
    } else {
      sound.playModalClose();
    }
    els.bagInfo.hidden = !opening;
    syncMusicMuffled();
  });
  document.addEventListener('click', (e) => {
    if (!els.bagInfo.hidden && !els.bagInfo.contains(e.target)) {
      els.bagInfo.hidden = true;
      sound.playModalClose();
      syncMusicMuffled();
    }
  });
  els.btnStartGame.addEventListener('click', startGameFromLobby);

  // Ajustes (disponibles en Inicio, Lobby y Tablero)
  const onGearClick = (e) => {
    e.stopPropagation();
    openSettingsMenu();
  };
  els.btnSettings.addEventListener('click', onGearClick);
  els.btnSettingsHome?.addEventListener('click', onGearClick);
  els.btnSettingsLobby?.addEventListener('click', onGearClick);

  els.settingsMenu.addEventListener('click', (e) => {
    e.stopPropagation();
    // Tocar el fondo oscuro cierra los ajustes
    if (e.target === els.settingsMenu) closeSettingsMenu(true);
  });

  els.btnSettingsClose.addEventListener('click', () => {
    closeSettingsMenu(true);
  });

  document.addEventListener('click', () => {
    if (!els.settingsMenu.hidden) closeSettingsMenu(true);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!els.settingsMenu.hidden) closeSettingsMenu(true);
    else if (!els.howto.hidden) closeHowTo();
  });

  renderAudioBadges();

  els.btnMusicToggle.addEventListener('click', () => {
    sound.unlock();
    if (sound.masterMuted) sound.setMasterMuted(false);
    const next = !sound.isMusicOn();
    sound.setMusic(next);
    renderAudioBadges();
    sound.playToggle(next);
    syncMusicState();
    postToSim({ type: 'audio-state', music: sound.isMusicOn(), sfx: sound.isSfxOn() });
  });

  els.btnSfxToggle.addEventListener('click', () => {
    sound.unlock();
    if (sound.masterMuted) sound.setMasterMuted(false);
    const next = !sound.isSfxOn();
    if (!next) sound.playToggle(false);
    sound.setSfx(next);
    renderAudioBadges();
    if (next) sound.playToggle(true);
    postToSim({ type: 'audio-state', music: sound.isMusicOn(), sfx: sound.isSfxOn() });
  });

  els.btnVibrationToggle.addEventListener('click', () => {
    sound.unlock();
    const next = !sound.vibrationOn;
    sound.setVibration(next);
    renderAudioBadges();
    sound.playToggle(next);
    if (next) sound.vibrate(60);
  });

  els.lobbyOptions.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-option]');
    if (!btn || !appState.isHost) return;
    sound.unlock();
    sound.playModalOpen();
    openOptionMenu(btn);
  });
  document.addEventListener('pointerdown', (e) => {
    if (optionMenuEl && !optionMenuEl.contains(e.target) && !e.target.closest('[data-option]')) {
      sound.playModalClose();
      closeOptionMenu();
    }
  });
  window.addEventListener('resize', closeOptionMenu);

  els.btnBackLobby.addEventListener('click', () => {
    sound.playClick();
    els.lobbyConfirmBox.hidden = false;
  });

  els.btnConfirmCancel.addEventListener('click', () => {
    sound.playBack();
    els.lobbyConfirmBox.hidden = true;
  });

  els.btnConfirmYes.addEventListener('click', () => {
    sound.playBack();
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

  els.btnDrawnOk.addEventListener('click', () => {
    if (els.btnDrawnOk.disabled) return;
    sound.playConfirm();
    els.btnDrawnOk.disabled = true;
    if (appState.isHost) hostHandleDrawnOk(myClientId);
    else network.sendToHost({ type: 'DRAWN_OK' });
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

  els.tableRadar.addEventListener('click', (e) => {
    const node = e.target.closest('.radar-medallion');
    if (!node) return;
    e.stopPropagation();
    if (reactMenu && reactMenu.dataset.for === node.dataset.playerId) {
      sound.playModalClose();
      return closeReactMenu();
    }
    openReactMenu(node);
    if (reactMenu) reactMenu.dataset.for = node.dataset.playerId;
  });
  document.addEventListener('click', (e) => {
    if (reactMenu && !reactMenu.contains(e.target)) {
      sound.playModalClose();
      closeReactMenu();
    }
  });

  els.btnPlayAgain.addEventListener('click', () => {
    sound.unlock();
    sound.playGameStart();
    if (appState.isHost) startNewRoundAsHost(false);
    else network.sendToHost({ type: 'REMATCH' });
  });

  els.btnKeepWatching.addEventListener('click', () => {
    sound.playBack();
    eliminatedDismissed = true;
    renderBoard();
  });

  els.btnGameOverLeave.addEventListener('click', () => {
    sound.playBack();
    leaveRoom(appState.isHost ? '' : 'Has salido de la sala');
  });

  els.btnNewRound.addEventListener('click', () => {
    sound.unlock();
    sound.playGameStart();
    startNewRoundAsHost(false);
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
  // En móvil real el hueco de las peanas cambia sin 'resize' fiable (giro, barra del
  // navegador, fuentes, chips de ajustes): se recalcula siempre que cambie su tamaño real
  if ('ResizeObserver' in window) {
    let lastW = 0, lastH = 0;
    new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (Math.abs(width - lastW) < 1 && Math.abs(height - lastH) < 1) return;
      lastW = width; lastH = height;
      updateLobbyPeanaSizing();
    }).observe(els.lobbyPeanaGrid);
  }

  // Al recargar o cerrar no hay despedida: la ultima voluntad del broker (DROPPED) avisa y el sitio
  // se conserva. Despedirse aqui hacia que todos tomaran el relevo a la vez o perdieran su puesto.
}

// ==================== ARRANQUE ====================
function init() {
  initUiIcons(() => renderCurrentView());
  const params = new URLSearchParams(window.location.search);
  const sala = cleanRoomCodeInput(params.get('sala'));
  if (isValidRoomCode(sala)) {
    els.inputCode.value = sala;
  }

  bindEvents();
  start3DLoop();
  const resumed = resumeSavedSession();
  bindSimBridge(resumed);
  syncMusicState();
  startVersionWatch();
  setupInstallable({ isSim: Boolean(SIM_SLOT), getView: () => appState.view, sound, onModalChange: syncMusicMuffled });
  // La red se descarga cuando el movil esta libre, para que Crear/Entrar no esperen
  const idle = window.requestIdleCallback || ((fn) => realSetTimeout(fn, 1500));
  idle(() => loadMqtt().catch(() => {}), { timeout: 4000 });
}


init();
