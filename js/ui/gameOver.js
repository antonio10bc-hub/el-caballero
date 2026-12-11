// Pantalla final: resumen, podio y confeti; aviso de eliminado.
import { sound } from '../audio.js';
import { renderGameSummary } from '../gameOverView.js';
import { getPlayerColor } from './colors.js';
import { ms, setTimeout } from '../core/speed.js';
import { appState, els, myClientId, tileKindIcon, ui } from '../core/state.js';
import { renderBoard } from './board.js';

// Pantalla final: tapa tablero y UI, confeti continuo; solo el anfitrion reinicia
let confettiTimer = null;
let winnerConfettiColors = null;
// Colores vivos de confeti; los del ganador se mezclan con ellos (no los sustituyen)
const CONFETTI_COLORS = ['#ff4d6d', '#ffb703', '#3ecf6e', '#3a86ff', '#8338ec', '#ff7b00', '#ff5ec4', '#00c2d1', '#ffe14d'];
const CONFETTI_MAX = 130;
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)');

function confettiColor() {
  const pool = winnerConfettiColors && Math.random() < 0.3 ? winnerConfettiColors : CONFETTI_COLORS;
  return pool[Math.floor(Math.random() * pool.length)];
}

// Una pieza: tira, cuadrado, circulo o serpentina, con doble cara que gira en 3D al caer
function makeConfettiPiece() {
  const c = document.createElement('span');
  const shape = Math.random();
  const size = 7 + Math.random() * 7;
  c.className = 'confetti';
  c.style.setProperty('--c', confettiColor());
  if (shape < 0.45) {
    c.style.width = `${size * 0.55}px`;
    c.style.height = `${size * 1.5}px`;
  } else if (shape < 0.7) {
    c.style.width = c.style.height = `${size}px`;
  } else if (shape < 0.85) {
    c.classList.add('confetti-dot');
    c.style.width = c.style.height = `${size * 0.8}px`;
  } else {
    c.classList.add('confetti-curl');
    c.style.width = `${size * 0.45}px`;
    c.style.height = `${size * 2.4}px`;
  }
  return c;
}

// Lluvia continua: cae balanceandose y dando vueltas (sin salirse por los lados: la capa recorta)
function spawnConfetti() {
  const layer = els.confettiLayer;
  if (appState.view !== 'board' || appState.room.turnState !== 'finished') {
    clearInterval(confettiTimer);
    confettiTimer = null;
    layer.replaceChildren();
    els.gameOver.hidden = true;
    return;
  }
  if (layer.childElementCount > CONFETTI_MAX) return;
  const count = REDUCED_MOTION.matches ? 1 : 5;
  for (let i = 0; i < count; i++) {
    const c = makeConfettiPiece();
    c.style.left = `${Math.random() * 100}%`;
    const sway = 18 + Math.random() * 40;
    const drift = (Math.random() - 0.5) * 120;
    const spin = (Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 720);
    const flip = 540 + Math.random() * 900;
    const frames = [];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      const x = drift * t + Math.sin(t * Math.PI * 3) * sway;
      frames.push({ transform: `translate(${x}px, calc(${t * 112}vh - 20px)) rotate(${spin * t}deg) rotateX(${flip * t}deg)` });
    }
    const anim = c.animate(frames, { duration: 3400 + Math.random() * 2600, easing: 'linear' });
    anim.onfinish = () => c.remove();
    layer.appendChild(c);
  }
}

// Salva inicial: dos cañones desde las esquinas de abajo que suben en arco y caen
function burstConfetti() {
  const layer = els.confettiLayer;
  if (REDUCED_MOTION.matches) return;
  const w = layer.clientWidth || window.innerWidth;
  const h = layer.clientHeight || window.innerHeight;
  for (let i = 0; i < 70; i++) {
    const fromLeft = i % 2 === 0;
    const c = makeConfettiPiece();
    c.style.left = fromLeft ? '0px' : `${w}px`;
    c.style.top = `${h}px`;
    const dir = fromLeft ? 1 : -1;
    const vx = dir * (w * (0.15 + Math.random() * 0.4));
    const up = h * (0.55 + Math.random() * 0.45);
    const spin = (Math.random() - 0.5) * 1440;
    const flip = 720 + Math.random() * 1080;
    const frames = [];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      // Sube rapido y cae despacio (parabola con algo de frenado lateral)
      const x = vx * (1 - (1 - t) * (1 - t));
      const y = -up * 4 * t * (1 - t) + h * 0.35 * t * t;
      frames.push({ transform: `translate(${x}px, ${y}px) rotate(${spin * t}deg) rotateX(${flip * t}deg)`, opacity: t > 0.85 ? 1 - (t - 0.85) / 0.15 : 1 });
    }
    const anim = c.animate(frames, { duration: 1800 + Math.random() * 900, easing: 'cubic-bezier(.2,.6,.4,1)', delay: Math.random() * 220 });
    anim.onfinish = () => c.remove();
    layer.appendChild(c);
  }
}

// Eliminado: sin vidas mientras los demas siguen jugando (se puede seguir mirando)
let eliminatedSeenAt = 0;

function stopConfetti() {
  if (confettiTimer) clearInterval(confettiTimer);
  confettiTimer = null;
  els.confettiLayer.replaceChildren();
}

let lastGameOverAudioKey = '';

export function renderGameOver() {
  const room = appState.room;
  const playing = room.phase === 'playing';
  const over = playing && room.turnState === 'finished';
  const me = room.players.find((p) => p.id === myClientId);
  const isOut = playing && !over && room.players.length > 1 && me && me.lives <= 0;
  if (!isOut) {
    eliminatedSeenAt = 0;
    ui.eliminatedDismissed = false;
  } else if (!eliminatedSeenAt) {
    // dejamos ver el efecto de la casilla antes del cartel
    eliminatedSeenAt = Date.now();
    setTimeout(() => renderBoard(), 1900);
  }
  const showOut = isOut && !ui.eliminatedDismissed && Date.now() - eliminatedSeenAt >= ms(1800);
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
    burstConfetti();
    confettiTimer = setInterval(spawnConfetti, 160);
  } else if (!iWon) {
    stopConfetti();
  }
}
