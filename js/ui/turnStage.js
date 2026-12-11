// Pantalla de turno: dado 3D, bolsa, aviso de turno, elegir jugador y mirar mis fichas.
import { sound } from '../audio.js';
import { getAnimalLabel } from '../lowpoly3d.js';
import { ensureTileColors } from '../rules.js';
import { applyPlayerColor, getPlayerColor } from './colors.js';
import { pipsHtml } from './icons.js';
import { clearTimeout, ms, setTimeout } from '../core/speed.js';
import { appState, dieFaceMap, els, myClientId, network, roomSettings, tileKind, tileKindIcon, ui } from '../core/state.js';
import { currentTurnPlayer, getTargetCandidates, hostHandleSendTiles } from '../host/turn.js';
import { renderBoard } from './board.js';
import { playThrowAnimation } from './fx.js';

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

// ==================== ANIMACIONES: BOLSA, LANZAR Y RECIBIR ====================
let bagRevealUntil = 0;
let bagRevealKind = null;

export function playBagRevealAnimation(kind) {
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
let overlayWasActive = false;
export let peekBackBtn = null;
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
      ui.peekMyTiles = false;
      renderTurnStage();
    });
    document.body.appendChild(peekBackBtn);
  }
  peekBackBtn.hidden = !show;
}

// ==================== ANIMACIONES SINCRONIZADAS ====================
export function playDiceRollAnimation(rollEvent) {
  if (ui.rollAnimTimer) clearTimeout(ui.rollAnimTimer);
  buildDiceFaces();
  ui.diceAnimating = true;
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

  ui.rollAnimTimer = setTimeout(() => {
    ui.rollAnimTimer = null;
    ui.diceAnimating = false;
    setDiceLanded(true);
    rollRevealedTurnNo = appState.room.turnNo;
    if (appState.view === 'board') renderBoard();
    const n = rollEvent.numberValue;
    diceResultText = `¡${getAnimalLabel(appState.room.animal)} avanza ${n}!`;
    sound.playDiceResult(n);
    if (appState.view === 'board') renderTurnStage();
  }, 1350);
}

// Antes de tirar: a donde puede llegar el caballo con 1, 2 o 3.
// Al salir el resultado solo queda el numero que ha salido hasta que el caballo salta.
export let rollRevealedTurnNo = null;

// ==================== PANTALLA DE TURNO: AVISO, DADOS 3D Y ELEGIR JUGADOR ====================
const TURN_INTRO_MS = 1600;
let shownIntroTurnNo = null;
let introUntil = 0;
let introTimer = null;

export function renderTurnStage() {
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
  if (!(isMyTurn && state === 'choosing_target')) ui.peekMyTiles = false;
  if (mode === 'target' && ui.peekMyTiles) mode = 'none';
  updatePeekBackButton(ui.peekMyTiles && appState.view === 'board');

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
      els.diceHint.classList.toggle('dice-hint-result', !ui.diceAnimating && Boolean(diceResultText));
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
    ui.peekMyTiles = true;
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
