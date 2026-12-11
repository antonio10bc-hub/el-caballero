// Temporizadores del turno del anfitrion (con epoca) y de los pasos del caballo programados.
import { clearTimeout, realSetTimeout, setTimeout } from './speed.js';
import { appState, ui } from './state.js';

// Temporizadores del turno (solo anfitrion): van todos en un grupo con una "epoca". Parar el turno
// los cancela todos y, por si alguno ya estaba en marcha, el de una epoca anterior no hace nada.
// Asi no quedan cadenas sueltas (salto, pison, ruleta...) tras un relevo, volver al lobby o ganar.
const turnTimers = new Set();
let turnEpoch = 0;
export function turnTimeout(fn, delay, { real = false } = {}) {
  const epoch = turnEpoch;
  const run = () => {
    turnTimers.delete(id);
    if (epoch !== turnEpoch || !appState.isHost) return;
    fn();
  };
  // real: tiempo de red (margen de los pasos), no se acelera con la velocidad de juego
  const id = real ? realSetTimeout(run, delay) : setTimeout(run, delay);
  turnTimers.add(id);
  return id;
}
export const pendingStepTimers = new Set();

export function clearPendingSteps() {
  for (const t of pendingStepTimers) clearTimeout(t);
  pendingStepTimers.clear();
}

export function stopTurnTimers() {
  turnEpoch += 1;
  turnTimers.forEach((id) => clearTimeout(id));
  turnTimers.clear();
  if (ui.rollAnimTimer) {
    clearTimeout(ui.rollAnimTimer);
    ui.rollAnimTimer = null;
  }
  ui.diceAnimating = false;
}
