// Estado compartido de la app: constantes, red, identidad de este movil, appState, referencias DOM (els)
// y los objetos ui / netState para lo que escriben varios modulos (un import no se puede reasignar).
import * as rules from '../rules.js';
import { ANIMALS } from '../lowpoly3d.js';
import { RoomNetwork } from '../network.js';
import { TILE_KINDS } from '../rules.js';
import { claimIdentity } from '../session.js';
import { tileIconHtml } from '../tileIcons.js';

// Dado de pasos del caballo
export const LEAD_TIME_MS = 135;

// Envoltorios de las reglas puras (js/rules.js) sobre el estado de la sala
export const roomSettings = () => rules.roomSettings(appState.room);
export const maxLives = () => rules.maxLives(appState.room);
export const dieFaceMap = () => rules.dieFaceMap(appState.room);
export const maxDieValue = () => rules.maxDieValue(appState.room);
export const countTileKindsOnBoard = () => rules.countTileKindsOnBoard(appState.room.players);
export const drawRandomTileKind = () => rules.drawRandomTileKind(appState.room);
export const tallyAnimalVotes = (room) => rules.tallyAnimalVotes(room, ANIMALS.map((a) => a.id));
export const getNextAliveTurnIndex = (fromIndex) => rules.getNextAliveTurnIndex(appState.room.players, fromIndex);

// Fichas extra en cadena (hielo / muelle) como mucho por tirada
export const CHAIN_PAUSE_MS = 900;

export function tileKind(id) {
  return TILE_KINDS[id] || TILE_KINDS.normal;
}

// Icono de una casilla: siempre sale de assets/tiles/ (js/tileIcons.js)
export function tileKindIcon(id) {
  return tileIconHtml(TILE_KINDS[id] ? id : 'normal');
}

// ==================== ESTADO DE LA APP ====================
export const network = new RoomNetwork();
// Quien soy (id y clave): se recupera al recargar o al reabrir la app (ver session.js)
export const { id: myClientId, secret: myClientSecret } = await claimIdentity();

export const appState = {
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
    direction: 1,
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

// ==================== REFERENCIAS DOM ====================
const $ = (id) => document.getElementById(id);

export const els = {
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
  btnShareRoom: $('btn-share-room'),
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

// Estado de pantalla que escriben varios modulos (un import no se puede reasignar)
export const ui = {
  boardPeanaCanvas: null,
  isEditingMyName: false,
  rollAnimTimer: null,
  diceAnimating: false,
  // Al elegir para quien es la ficha: el ojo de la fila "Tú" oculta el selector para ver mis fichas
  peekMyTiles: false,
  eliminatedDismissed: false,
};

// Presencia del anfitrion vista desde este movil (la escriben conexion, presencia y protocolo)
export const netState = {
  lastHostMsgAt: 0,
  hostDroppedAt: 0,
  // Ultima vez que se oyo el latido de otro anfitrion (lo usa el anfitrion que vuelve tras recargar)
  foreignHostHeardAt: 0,
};
