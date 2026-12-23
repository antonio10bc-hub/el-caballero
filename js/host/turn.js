// Anfitrion: flujo del turno (bolsa, lanzar, colocar, dado, saltos, casilla, eliminacion). Sin DOM: la
// parte visual se llama desde ui/.
import * as rules from '../rules.js';
import { sound } from '../audio.js';
import { STOMP_IMPACT_MS } from '../peanaMotion.js';
import { REACTION_IDS } from '../reactionIcons.js';
import {
  applyLivesChange,
  buildTrack,
  consumeTile,
  eliminateQuitters,
  ensureTileColors,
  gameResult,
  hopFlipsDirection,
  landingOutcome,
  MAX_TILES,
  nextKnightIndex,
  removeEliminated,
} from '../rules.js';
import {
  appState,
  CHAIN_PAUSE_MS,
  dieFaceMap,
  drawRandomTileKind,
  getNextAliveTurnIndex,
  LEAD_TIME_MS,
  myClientId,
  network,
} from '../core/state.js';
import { stopTurnTimers, turnTimeout } from '../core/timers.js';
import { runRoulette } from './opening.js';
import { addTileToPlayer, broadcastState } from './room.js';
import { renderBoard } from '../ui/board.js';
import {
  handleKnightImpactEvent,
  handleKnightStomp,
  handleTileDrawnEvent,
  handleTilesSentEvent,
  scheduleStepLanding,
  showEliminationCard,
} from '../ui/fx.js';
import { handleReactionEvent } from '../ui/reactions.js';
import { playDiceRollAnimation } from '../ui/turnStage.js';

// ==================== FLUJO DEL TURNO (host) ====================
// 1) bolsa -> 2) ficha revelada -> 3) elegir destino (yo u otro) -> 4) el receptor la coloca
// 5) dado de pasos -> 6) foco en el caballo -> 7) saltos -> 8) efecto de la casilla -> siguiente turno
const THROW_MS = 1300;
const SELF_THROW_MS = 800;
const ROLL_HOLD_MS = 2600;
const KNIGHT_SPOTLIGHT_MS = 1400;
export const LANDING_PAUSE_MS = 2000;
const RELOCATE_PAUSE_MS = 1600;
const REVERSE_PAUSE_MS = 450;
// Tiempo entre saltos del caballo
const HOP_INTERVAL_MS = 620;
const ELIM_ROULETTE_DELAY_MS = 1800;

export function currentTurnPlayer() {
  return appState.room.players[appState.room.turnIndex] || null;
}

export function beginTurn(index) {
  const room = appState.room;
  room.turnIndex = index;
  room.turnState = 'waiting_draw';
  room.turnNo = (room.turnNo || 0) + 1;
  room.drawnTile = null;
  room.pendingTiles = null;
  room.lastRoll = null;
}

export function hostSync() {
  broadcastState();
  renderBoard();
}

export function getTargetCandidates() {
  return appState.room.players.filter(
    (p, i) => p.lives > 0 && ensureTileColors(p, i).length < MAX_TILES
  );
}

export function hostHandleDrawTile(requesterId) {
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

export function hostHandleDrawnOk(requesterId) {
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

export function hostHandleSendTiles(requesterId, targetId) {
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

  turnTimeout(() => {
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

export function hostHandlePlaceReceived(requesterId, side) {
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

export function hostHandleRollDice(requesterId) {
  if (!appState.isHost || appState.room.phase !== 'playing') return;
  if (appState.room.turnState !== 'waiting_roll') return;
  const player = currentTurnPlayer();
  if (!player || player.id !== requesterId) return;

  const dieFaces = Object.values(dieFaceMap());
  const numberValue = dieFaces[Math.floor(Math.random() * dieFaces.length)];
  appState.room.turnState = 'rolling';
  appState.room.lastRoll = { playerId: player.id, playerName: player.name, numberValue };
  hostSync();

  const rollEvent = { type: 'DICE_ROLL', playerId: player.id, playerName: player.name, numberValue };
  network.broadcast(rollEvent);
  playDiceRollAnimation(rollEvent);

  turnTimeout(() => {
    if (appState.room.phase !== 'playing') return;
    // Vuelve el tablero para todos y se resalta el caballo antes de moverlo
    appState.room.turnState = 'knight_ready';
    hostSync();
    turnTimeout(() => {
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
    turnTimeout(resolveKnightLanding, 450);
    return;
  }
  triggerHostStep(null, { stepNo: totalSteps - remainingSteps + 1, stepTotal: totalSteps });
  let hopInterval = HOP_INTERVAL_MS;
  // Cambio de sentido a mitad de recorrido: gira en ese momento y los pasos que quedan van hacia atras
  const slot = buildTrack(appState.room.players)[appState.room.knightGlobalIndex];
  if (hopFlipsDirection(slot, remainingSteps)) {
    appState.room.direction *= -1;
    // El aviso llega cuando el caballo ya ha caido en la ficha (mismo margen que el paso)
    turnTimeout(() => applyTileDamage(slot, 0, 'reverse'), LEAD_TIME_MS + 30, { real: true });
    hopInterval += REVERSE_PAUSE_MS;
  }
  turnTimeout(() => {
    runKnightHopSequence(remainingSteps - 1, totalSteps);
  }, hopInterval);
}

// ==================== REACCIONES ENTRE JUGADORES ====================
// Toca el numero de otro jugador en la barra de arriba y mandale una cara
const lastReactAt = new Map();

export function hostHandleReact(fromId, toId, r) {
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

const playerStats = (id) => rules.playerStats(appState.room, id);

function applyTileDamage(slot, amount, effect) {
  const res = applyLivesChange(appState.room, slot, amount);
  if (!res) return;
  const { victim, healed } = res;
  const impactMsg = {
    type: 'KNIGHT_IMPACT',
    effect,
    damage: amount,
    victimId: victim.id,
    victimName: victim.name,
    tileIndex: slot.tileIndex,
    remainingLives: victim.lives,
    healed,
    direction: appState.room.direction,
  };
  network.broadcast(impactMsg);
  handleKnightImpactEvent(impactMsg);
}

function resolveKnightLanding(chain = 0) {
  if (!appState.isHost || appState.room.phase !== 'playing') return;
  const room = appState.room;
  const track = buildTrack(room.players);
  const landed = track[room.knightGlobalIndex];
  if (!landed) {
    finishTurnAfterLanding();
    return;
  }
  // Las reglas de cada casilla estan en rules.js (landingOutcome); aqui se anima y se avisa
  const outcome = landingOutcome(track, landed, room.direction, chain);
  // Siempre hay pison: la peana salta, se queda en el aire y cae; al caer se aplica la casilla
  stompThen(landed, () => {
    if (outcome.flip) room.direction *= -1;
    if (outcome.consume) consumeTile(room, landed);
    applyTileDamage(landed, outcome.damage, outcome.effect);
    if (outcome.chain) {
      // El caballo se mueve otra vez (hielo / muelle) y vuelve a resolver donde caiga
      broadcastState();
      turnTimeout(() => {
        if (appState.room.phase !== 'playing') return;
        triggerHostStep(outcome.chain.forced, outcome.chain.extra);
        turnTimeout(() => resolveKnightLanding(chain + 1), 700);
      }, CHAIN_PAUSE_MS);
      return;
    }
    finishTurnAfterLanding();
  });
}

// Pison: la peana salta, se queda en el aire y cae de golpe; justo al caer se resuelve la casilla
function stompThen(landed, apply) {
  const stomp = { type: 'KNIGHT_STOMP', playerId: landed.playerId, tileIndex: landed.tileIndex };
  network.broadcast(stomp);
  handleKnightStomp(stomp);
  turnTimeout(() => {
    if (appState.room.phase !== 'playing') return;
    apply();
  }, STOMP_IMPACT_MS);
}

// Alguien se ha ido de la partida: en cuanto la mesa espera un toque (nada se esta moviendo) se le
// elimina y sigue quien tenia el turno, o el siguiente si era el suyo.
const WAITING_STATES = ['waiting_draw', 'drawing', 'choosing_target', 'placing_received', 'waiting_roll'];
export function hostRemoveQuitters() {
  const room = appState.room;
  if (!appState.isHost || room?.phase !== 'playing' || !WAITING_STATES.includes(room.turnState)) return;
  if (!room.players.some((p) => p.quit && p.lives > 0)) return;
  stopTurnTimers();
  room.drawnTile = null;
  room.pendingTiles = null;
  room.turnState = 'moving_knight';
  room.turnIndex = (room.turnIndex - 1 + room.players.length) % room.players.length;
  finishTurnAfterLanding();
}

export function finishTurnAfterLanding() {
  eliminateQuitters(appState.room);
  const result = gameResult(appState.room);
  if (result.over) {
    broadcastState();
    turnTimeout(() => {
      if (appState.room.phase !== 'playing') return;
      appState.room.turnState = 'finished';
      appState.room.endedAt = Date.now();
      appState.room.winnerId = result.winnerId;
      hostSync();
    }, LANDING_PAUSE_MS);
    return;
  }
  broadcastState();
  turnTimeout(() => {
    if (appState.room.phase !== 'playing') return;
    // Si alguien ha quedado eliminado: sus fichas salen de la mesa y una ruleta
    // (como la de apertura) decide al azar en que jugador vivo aparece el caballo
    const deadNow = removeEliminated(appState.room);
    if (deadNow.length) {
      appState.activeKnight = null;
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
        turnTimeout(() => {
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

export function triggerHostStep(forcedGlobal = null, extra = {}) {
  if (!appState.isHost) return;
  const track = buildTrack(appState.room.players);
  if (track.length === 0) return;

  const nextGlobal = nextKnightIndex(appState.room, track, forcedGlobal);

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
    executeAt: Date.now() + LEAD_TIME_MS,
    ...extra,
  };

  network.broadcast(stepPayload);
  scheduleStepLanding(stepPayload);
}
