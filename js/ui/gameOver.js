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
    confettiTimer = setInterval(spawnConfetti, 180);
  } else if (!iWon) {
    stopConfetti();
  }
}
