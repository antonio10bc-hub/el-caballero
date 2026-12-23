// Tablero: fila de fichas, radar de jugadores, alcance del dado y barra de turno.
import * as rules from '../rules.js';
import { sound } from '../audio.js';
import { playKnightBurst } from '../effects.js';
import { getAnimalLabel } from '../lowpoly3d.js';
import { buildTrack, ensureTileColors, ensureTileKinds } from '../rules.js';
import { applyPlayerColor, getPlayerColor } from './colors.js';
import { DIE_ANIMAL_SVG, miniDie, SHIELD_SVG } from './icons.js';
import { appState, els, maxDieValue, maxLives, myClientId, network, tileKind, tileKindIcon, ui } from '../core/state.js';
import { currentTurnPlayer, hostHandlePlaceReceived } from '../host/turn.js';
import { boardPlayerId, shownPlayerId } from './botBoard.js';
import { damagedTile, playReceiveAnimation, receiveReadyAt } from './fx.js';
import { renderGameOver } from './gameOver.js';
import { mountPeanaOnCard } from './peana3d.js';
import { setKnightHere } from './shell.js';
import { renderTurnStage, rollRevealedTurnNo } from './turnStage.js';

// Ultimas vidas vistas de cada jugador (para animar las que se pierden)
const seenLives = new Map();

// ==================== AUTOESCALADO DE FILA HORIZONTAL ====================
export function updateTileSizing() {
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

// Parte 2: en la pantalla del receptor, estallido con la ficha y vuelo al montón
let receivedAnimSeq = null;

let lastPlacedSide = null;
let lastSpotlightKey = null;

export function placeReceivedTile(side) {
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

export function renderBoard() {
  const players = appState.room.players;
  // Casi siempre soy yo; a ratos, un bot al que este movil le ensena las fichas (ver botBoard.js)
  const shownId = boardPlayerId();
  const prevShown = { id: els.tilesRow.dataset.playerId, colors: els.tilesRow.dataset.colors };
  const myIndex = players.findIndex((p) => p.id === shownId);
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
  els.boardPlayerName.textContent = me.bot ? `${me.name} (bot)` : me.name;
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
  const prevLives = seenLives.has(shownId) ? seenLives.get(shownId) : currentLives;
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
    if (p.id !== shownId && p.lives < prev) {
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

  ui.boardPeanaCanvas = null;
  els.tilesRow.innerHTML = '';
  els.tilesRow.dataset.playerId = shownId;
  els.tilesRow.dataset.colors = myColors.join();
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
  const placingBot = pending && shownId !== myClientId && pending.targetId === shownId;
  els.incomingPile.hidden = !placingMine && !placingBot;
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
  if (placingBot) {
    els.incomingText.textContent = `${tileKind(pending.kind).label} de ${pending.fromId === shownId ? 'la bolsa' : pending.fromName}`;
    els.incomingPile.querySelector('.incoming-stack').innerHTML = tileKindIcon(pending.kind);
  }
  // Ficha recien colocada por el bot: los colores se alternan, asi que dicen a que lado ha ido
  if (shownId !== myClientId && prevShown.id === shownId && prevShown.colors.split(',').length === myColors.length - 1) {
    lastPlacedSide = myColors.slice(1).join() === prevShown.colors ? 'left' : 'right';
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
    const isOnMyPhone = appState.activeKnight.playerId === shownId;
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
          damagedTile.playerId === shownId &&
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

export let reachBorderEl = null;
function renderRollPreview() {
  const reach = getRollReach();
  const mine = reach.filter((r) => r.slot.playerId === shownPlayerId());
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

export function renderTurnDock() {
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
