// Animaciones sincronizadas del tablero: eventos de ficha, lanzar / recibir, impacto, pasos y caida del caballo.
import { sound } from '../audio.js';
import {
  bounce,
  flashScreenEdges,
  flyTiles,
  playBombExplosion,
  playHeartBreak,
  playKnightBurst,
  playShieldBlock,
  pulseEdges,
} from '../effects.js';
import { getPlayerColor } from './colors.js';
import { escapeHtml } from './html.js';
import { DIE_ANIMAL_SVG } from './icons.js';
import { ms, realSetTimeout, setTimeout } from '../core/speed.js';
import { appState, els, myClientId, tileKind, tileKindIcon, ui } from '../core/state.js';
import { pendingStepTimers } from '../core/timers.js';
import { LANDING_PAUSE_MS } from '../host/turn.js';
import { reachBorderEl, renderBoard, renderTurnDock } from './board.js';
import { boardPlayerId, shownPlayerId } from './botBoard.js';
import { mountPeanaOnCard, startPeanaStomp } from './peana3d.js';
import { setKnightHere, showToast } from './shell.js';
import { playBagRevealAnimation } from './turnStage.js';

export function handleKnightStomp(msg) {
  const isMine = msg.playerId === shownPlayerId();
  if (isMine || appState.isHost) sound.playStompUp();
  if (!isMine || !ui.boardPeanaCanvas) return;
  startPeanaStomp();
  sound.vibrate(20);
}

export function handleTileDrawnEvent(msg) {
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

export function handleTilesSentEvent(msg) {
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

// Parte 1: en la pantalla del que tira, la ficha sale disparada hacia el jugador elegido
export function playThrowAnimation(targetBtn, kind) {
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
export let receiveReadyAt = 0;

export function playReceiveAnimation(kind) {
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

function pulseKnightStepEdges() {
  pulseEdges('orange');
}

// Aviso breve y visual de eliminacion: [X] fuera · sus fichas se van · caballo -> [Y]
export function showEliminationCard(msg) {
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

export let damagedTile = null;

export function handleKnightImpactEvent(impactMsg) {
  const effect = impactMsg.effect || 'normal';
  const isMine = impactMsg.victimId === shownPlayerId();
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
    playShieldBlock(card, { mine: isMine });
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
        ? `¡Curación! ${impactMsg.victimName} gana 1 vida y la curación se gasta`
        : `¡Curación! ${impactMsg.victimName} ya tenía todas sus vidas y la curación se gasta`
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

export function scheduleStepLanding(stepMsg) {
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

  // El caballo entra o sale de las fichas de un bot que ensena este movil: se cambia de tablero
  if (boardPlayerId() !== shownPlayerId()) renderBoard();
  const isOnMyPhone = knight.playerId === shownPlayerId();

  els.tilesStage.classList.toggle('tiles-stage-reverse', appState.room.direction === -1);
  els.tilesStage.classList.toggle('tiles-stage-has-knight', isOnMyPhone);
  setKnightHere(isOnMyPhone);

  const medallions = els.tableRadar.querySelectorAll('.radar-medallion');
  medallions.forEach((node) => {
    node.classList.toggle('radar-medallion-active', node.dataset.playerId === knight.playerId);
  });

  ui.boardPeanaCanvas = null;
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
