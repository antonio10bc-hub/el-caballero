// Bucle 3D: peanas votables del lobby, peana del tablero y de la pantalla final.
import { sound } from '../audio.js';
import { ANIMALS, createImpactParticles, LOW_END, renderLowPolyPeana, stepParticles } from '../lowpoly3d.js';
import { BOARD_HOP_MS, boardPeanaMotion, STOMP_IMPACT_MS, STOMP_TOTAL_MS } from '../peanaMotion.js';
import { wakeLock } from '../wakeLock.js';
import { gameSpeed, ms } from '../core/speed.js';
import { appState, els, myClientId, ui } from '../core/state.js';
import { voteLobbyAnimal } from '../host/room.js';

let peanaHopStart = 0;
let peanaParticles = [];
// Peana del tablero: quieta mirando hacia donde avanza; salta al avanzar y hace un pison antes de un golpe
let peanaAnim = { kind: 'hop', start: 0 };
let peanaStompImpacted = true;
let boardPeanaAngle = null;
// El lienzo de la peana del tablero se agranda x1.6 por CSS (desde abajo) para que los saltos no se corten
const BOARD_PEANA_VIEW = { zoom: 1 / 1.6, shiftY: 1 / 1.6 - 1 };

export function startPeanaStomp() {
  peanaAnim = { kind: 'stomp', start: performance.now() };
  peanaStompImpacted = false;
}
let rafId = null;

// ==================== BUCLE 3D EN TIEMPO REAL ====================
// Estado de animacion de las 6 peanas votables en el Lobby
export const lobbyPeanaSlots = new Map();

export function ensureLobbyPeanaGridBuilt() {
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

export function updateLobbyPeanaSizing() {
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
// En reposo: la peana de inicio gira a 30 (20); en el lobby hay hasta 10 peanas girando y en el
// tablero la peana solo "respira", asi que van a menos fotogramas
const FPS_IDLE = { home: LOW_END ? 20 : 30, lobby: LOW_END ? 10 : 15, board: LOW_END ? 12 : 15 };
// Mismo criterio que el aviso de girar el movil (css/components/dialogs.css)
const PORTRAIT_MQ = window.matchMedia('(orientation: portrait) and (hover: none) and (pointer: coarse) and (max-width: 760px)');
// Nada que pintar: app oculta o tapada por el aviso de girar el movil. El bucle se para del todo.
function scenePaused() {
  return document.hidden || (PORTRAIT_MQ.matches && !document.body.classList.contains('rotate-bypassed'));
}
export function resume3DLoop() {
  if (!scenePaused()) start3DLoop();
}
document.addEventListener('visibilitychange', resume3DLoop);
PORTRAIT_MQ.addEventListener?.('change', resume3DLoop);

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

export function start3DLoop() {
  if (rafId) return;
  let last = 0;
  const loop = (now) => {
    if (scenePaused()) {
      rafId = null;
      return;
    }
    rafId = requestAnimationFrame(loop);
    const view = appState.view;
    let busy = false;
    if (view === 'lobby') {
      for (const slot of lobbyPeanaSlots.values()) {
        if (slot.particles.length > 0 || (slot.hopStart > 0 && now - slot.hopStart < ms(340))) { busy = true; break; }
      }
    } else if (view === 'board') {
      // La peana del ganador salta sin parar en la pantalla final: a fotogramas de movimiento
      busy = boardPeanaBusy(now) || !els.gameOver.hidden;
    }
    const fps = busy ? FPS_MOTION : FPS_IDLE[view] || FPS_IDLE.home;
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
    if (view === 'board' && ui.boardPeanaCanvas && ui.boardPeanaCanvas.isConnected) {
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
      renderLowPolyPeana(ui.boardPeanaCanvas, appState.room.animal || 'horse', boardPeanaAngle, motion, peanaParticles, BOARD_PEANA_VIEW);
    }
    const goPeana = !els.gameOver.hidden && document.getElementById('go-peana');
    if (goPeana && !els.goPodium.hidden) {
      const cycle = (now % 1100) / 1100;
      renderLowPolyPeana(goPeana, appState.room.animal || 'horse', angle * 1.4, cycle < 0.5 ? cycle * 2 : 1, null);
    }
  };
  rafId = requestAnimationFrame(loop);
}

export function mountPeanaOnCard(card, triggerHop = false) {
  const existing = card.querySelector('.peana-3d-canvas');
  if (existing) existing.remove();

  const canvas = document.createElement('canvas');
  canvas.className = 'peana-3d-canvas';
  canvas.width = 160;
  canvas.height = 160;
  card.appendChild(canvas);
  ui.boardPeanaCanvas = canvas;

  if (triggerHop) {
    peanaHopStart = performance.now();
    peanaAnim = { kind: 'hop', start: peanaHopStart };
    peanaStompImpacted = true;
    peanaParticles = createImpactParticles(160, 160);
  }
}
