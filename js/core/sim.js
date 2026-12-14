// Parametros del simulador (sim.html) y aviso de estado al padre.
import { gameSpeed } from './speed.js';
import { appState, myClientId } from './state.js';

// ==================== SIMULADOR (sim.html) ====================
// Cada movil del simulador es un iframe con ?sim=N: identidad, nombre y sonido propios
export const URL_PARAMS = new URLSearchParams(window.location.search);
export const SIM_SLOT = (URL_PARAMS.get('sim') || '').replace(/[^0-9]/g, '');
export const SIM_NAME = (URL_PARAMS.get('name') || '').trim().slice(0, 16);

export function postToSim(payload) {
  if (!SIM_SLOT || window.parent === window) return;
  window.parent.postMessage({ source: 'ec-sim', sim: Number(SIM_SLOT), ...payload }, '*');
}

export function reportToSim() {
  if (!SIM_SLOT) return;
  const room = appState.room;
  postToSim({
    type: 'status',
    view: appState.view,
    isHost: appState.isHost,
    roomCode: appState.roomCode,
    phase: room?.phase || null,
    players: room?.players?.length || 0,
    // Puesto en la mesa (orden del menu, 0 = primero): el simulador coloca los moviles en ese orden
    seat: room?.players ? room.players.findIndex((p) => p.id === myClientId) : -1,
    gameSpeed,
    me: room?.players?.find((p) => p.id === myClientId) || null,
  });
}
