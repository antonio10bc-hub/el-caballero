// Anfitrion: apertura de la partida (ruleta de quien empieza, peana, cartel) y pantalla de "listos".
import { buildTrack } from '../rules.js';
import { setTimeout } from '../core/speed.js';
import { appState, LEAD_TIME_MS, network } from '../core/state.js';
import { turnTimeout } from '../core/timers.js';
import { broadcastState } from './room.js';
import { beginTurn, hostSync, triggerHostStep } from './turn.js';
import { scheduleRouletteTick, showBanner } from '../ui/opening.js';
import { renderCurrentView } from '../ui/shell.js';

// ==================== APERTURA: RULETA, PEANA, VUELTA Y "¡EMPEZAMOS!" ====================
// 1) ruleta: la pantalla del movil al que le toca se pone amarilla entera con "Empieza..." y va
//    pasando de movil en movil hasta frenar en uno al azar, que se queda amarillo con su nombre
// 2) la peana cae en su ficha y se queda ahi  3) cartel  4) turno 1 de ese jugador
const OPENING_FIRST_MS = 900;
export const ROULETTE_NAME_MS = 1900;
const OPENING_START_PAUSE_MS = 1200;
export const BANNER_MS = 1700;
export const BANNER_TEXTS = { start: '¡Empezamos!' };

export function runOpeningSequence() {
  if (!appState.isHost) return;
  const players = appState.room.players;
  // Empieza alguien que este en la mesa: ni desconectados ni espectadores
  const present = players.filter((p) => p.connected !== false && !p.spectator && p.lives > 0);
  const candidates = present.length ? present : players.filter((p) => !p.spectator && p.lives > 0);
  runRoulette(candidates, 'opening', OPENING_FIRST_MS, (chosen) => openingShowPeana(players.indexOf(chosen)));
}

// Ruleta de pantallas amarillas por los candidatos (en orden de mesa) que frena en uno al azar.
// Solo sigue mientras la partida este en el estado indicado.
export function runRoulette(candidates, state, firstDelay, onDone) {
  const n = candidates.length;
  if (n === 0) return;
  const winner = Math.floor(Math.random() * n);
  const laps = n <= 2 ? 3 : 2;
  const totalTicks = laps * n + winner + 1;
  let tick = 0;

  const nextTick = () => {
    if (appState.room.phase !== 'playing' || appState.room.turnState !== state) return;
    const final = tick === totalTicks - 1;
    const p = candidates[tick % n];
    const msg = { type: 'ROULETTE_TICK', playerId: p.id, name: p.name, kind: state, final, executeAt: Date.now() + LEAD_TIME_MS };
    network.broadcast(msg);
    scheduleRouletteTick(msg);
    tick += 1;
    if (final) {
      turnTimeout(() => {
        if (appState.room.phase !== 'playing' || appState.room.turnState !== state) return;
        onDone(candidates[winner]);
      }, ROULETTE_NAME_MS + LEAD_TIME_MS);
      return;
    }
    // Frena poco a poco: rapido al principio, lento al final
    const t = tick / totalTicks;
    turnTimeout(nextTick, 230 + 820 * t * t);
  };
  turnTimeout(nextTick, firstDelay);
}

function openingShowPeana(winner) {
  if (appState.room.phase !== 'playing' || appState.room.turnState !== 'opening') return;
  const players = appState.room.players;
  const track = buildTrack(players);
  const slot = track.find((t) => t.playerId === players[winner].id);
  if (!slot) return;
  // La peana cae en su ficha y se queda ahi (sin vuelta a la mesa)
  triggerHostStep(slot.globalIndex, { appear: true });
  turnTimeout(() => {
    if (appState.room.phase !== 'playing' || appState.room.turnState !== 'opening') return;
    network.broadcast({ type: 'BANNER', key: 'start' });
    showBanner(BANNER_TEXTS.start);
    turnTimeout(() => {
      if (appState.room.phase !== 'playing') return;
      beginTurn(winner);
      hostSync();
    }, BANNER_MS);
  }, OPENING_START_PAUSE_MS);
}

// ==================== PANTALLA "¿LISTOS?" (antes de la primera ruleta) ====================
// Amarillo a pantalla completa con tres vinetas de reglas y los jugadores abajo, apagados
// hasta que cada uno toca la pantalla. Cuando estan todos (los conectados), empieza la ruleta.
const BRIEFING_GO_DELAY_MS = 900;
let briefingGoTimer = null;

export function hostMarkReady(id) {
  const room = appState.room;
  if (room.phase !== 'playing' || room.turnState !== 'briefing') return;
  if (!room.readyIds) room.readyIds = [];
  if (!room.readyIds.includes(id)) room.readyIds.push(id);
  broadcastState();
  renderCurrentView();
  maybeFinishBriefing();
}

// Todos los conectados listos: se deja ver el ultimo tic un momento y arranca la ruleta
export function maybeFinishBriefing() {
  const room = appState.room;
  if (!appState.isHost || room.phase !== 'playing' || room.turnState !== 'briefing' || briefingGoTimer) return;
  const need = room.players.filter((p) => !p.spectator && p.connected !== false);
  if (!need.length || !need.every((p) => room.readyIds?.includes(p.id))) return;
  briefingGoTimer = setTimeout(() => {
    briefingGoTimer = null;
    if (!appState.isHost || room !== appState.room || room.phase !== 'playing' || room.turnState !== 'briefing') return;
    room.turnState = 'opening';
    broadcastState();
    renderCurrentView();
    runOpeningSequence();
  }, BRIEFING_GO_DELAY_MS);
}
