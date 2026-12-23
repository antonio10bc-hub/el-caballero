// Mensajes de red: validacion del remitente y manejadores del anfitrion y de los moviles.
import { sound } from '../audio.js';
import { ANIMALS, getAnimalLabel } from '../lowpoly3d.js';
import {
  buildTrack,
  cleanPlayerName,
  isPlausibleRoomVersion,
  isValidPlayerId,
  MAX_PLAYERS,
  sanitizeRoomState,
} from '../rules.js';
import { pickFreePlayerColor } from '../ui/colors.js';
import { wakeLock } from '../wakeLock.js';
import { applyGameSpeed, clearTimeout } from '../core/speed.js';
import { appState, myClientId, netState, network, ui } from '../core/state.js';
import { clearPendingSteps, pendingStepTimers, stopTurnTimers } from '../core/timers.js';
import { joinRetryTimer, joinTimeoutTimer, leaveRoom, moveToNewRoomCode, roomCodeLooksTaken } from './connection.js';
import {
  currentHostId,
  HOST_SILENCE_MS,
  lastSeen,
  lobbySeatMemory,
  markPlayerOffline,
  markPlayerSeen,
  shouldYieldHostTo,
  stepDownAsHost,
} from './presence.js';
import { BANNER_TEXTS, hostMarkReady } from '../host/opening.js';
import { broadcastState, makePlayerRecord, normalizeBoardIndices } from '../host/room.js';
import {
  hostHandleDrawnOk,
  hostHandleDrawTile,
  hostHandlePlaceReceived,
  hostHandleReact,
  hostHandleRollDice,
  hostHandleSendTiles,
  hostRemoveQuitters,
} from '../host/turn.js';
import {
  handleKnightImpactEvent,
  handleKnightStomp,
  handleTileDrawnEvent,
  handleTilesSentEvent,
  scheduleStepLanding,
  showEliminationCard,
} from '../ui/fx.js';
import { briefingTapped, renderBriefing, scheduleRouletteTick, showBanner } from '../ui/opening.js';
import { handleReactionEvent } from '../ui/reactions.js';
import { renderCurrentView, showToast, switchView } from '../ui/shell.js';
import { playDiceRollAnimation } from '../ui/turnStage.js';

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
export const hostSecrets = new Map();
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

function isRoomMember(id) {
  return Boolean(appState.room?.players?.some((p) => p.id === id));
}

export function handleNetworkMessage(msg) {
  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;
  // Lo que yo mismo publico tambien me llega: no hay nada que hacer con ello
  if (msg.from === myClientId) return;
  if (!isValidPlayerId(msg.from)) return;
  // Un bot vive en el anfitrion y no manda nada por la red: seria alguien haciendose pasar por el
  if (appState.room?.players?.some((p) => p.id === msg.from && p.bot)) return;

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
      if (msg.from === currentHostId()) netState.hostDroppedAt = Date.now();
      return;
    }
    const hostId = currentHostId();
    const fromHost = msg.from === hostId;
    // Cualquier mensaje del anfitrion (estado, pasos, latido...) demuestra que sigue vivo
    if (fromHost && msg.type !== 'HOST_CLOSED') {
      netState.lastHostMsgAt = Date.now();
      netState.hostDroppedAt = 0;
    }
    if (msg.type === 'STATE' || msg.type === 'HOST_BEAT') {
      if (!fromHost && hostId && !isRoomMember(msg.from)) return;
      if (msg.type === 'HOST_BEAT' && !fromHost) netState.foreignHostHeardAt = Date.now();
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
  return Boolean(netState.hostDroppedAt) || Date.now() - netState.lastHostMsgAt >= HOST_SILENCE_MS / 2;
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
        // Se va a proposito: queda eliminado y sus fichas salen de la mesa (quien solo miraba, se quita)
        const p = appState.room.players[idx];
        const last = appState.room.turnState === 'finished';
        markPlayerOffline(msg.from);
        if (!last) p.quit = true;
        hostRemoveQuitters();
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
export function requestStateSync(force = false) {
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
        ui.boardPeanaCanvas = null;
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
        // Se ha ido a proposito: quien tome el relevo le elimina de la partida
        const old = appState.room.players.find((p) => p.id === msg.from);
        if (old && appState.room.phase === 'playing') old.quit = true;
        netState.lastHostMsgAt = Date.now() - HOST_SILENCE_MS;
        netState.hostDroppedAt = 0;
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
