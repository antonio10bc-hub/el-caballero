// Un bot no tiene movil: sus fichas las ensena, cuando pasa algo en ellas, el movil de la persona que
// tiene justo antes en la mesa (asi el caballo recorre la mesa en orden). El resto del tiempo, cada uno ve las suyas.
import { setTimeout } from '../core/speed.js';
import { appState, els, myClientId } from '../core/state.js';
import { renderBoard } from './board.js';

const KNIGHT_STATES = ['opening', 'roulette', 'knight_ready', 'moving_knight'];
// Tras colocar un bot su ficha, su tablero se queda un momento para que se vea donde ha ido
const PLACED_HOLD_MS = 1100;
let hold = null;

// Quien ensena las fichas de un bot
function carrierOf(players, botIndex) {
  for (let k = 1; k < players.length; k++) {
    const p = players[(botIndex - k + players.length) % players.length];
    if (!p.bot && !p.spectator && p.connected !== false) return p.id;
  }
  return players.find((p) => p.isHost)?.id;
}

// De quien son las fichas que tocan ahora en esta pantalla (mias, o de un bot que llevo)
export function boardPlayerId() {
  const { players, turnState, pendingTiles, turnIndex } = appState.room;
  const carried = (id) => {
    const i = players.findIndex((p) => p.id === id);
    return i >= 0 && players[i].bot && !players[i].out && carrierOf(players, i) === myClientId;
  };
  const placing = turnState === 'placing_received' && pendingTiles?.targetId;
  if (placing) {
    if (!carried(placing)) return myClientId;
    hold = { id: placing, until: 0 };
    return placing;
  }
  const knightOn = appState.activeKnight?.playerId;
  if (KNIGHT_STATES.includes(turnState)) {
    hold = null;
    return knightOn && carried(knightOn) ? knightOn : myClientId;
  }
  if (hold && turnState === 'waiting_roll' && players[turnIndex]?.id !== myClientId && carried(hold.id)) {
    if (!hold.until) {
      hold.until = Date.now() + PLACED_HOLD_MS;
      setTimeout(() => {
        hold = null;
        if (appState.view === 'board') renderBoard();
      }, PLACED_HOLD_MS);
    }
    return hold.id;
  }
  hold = null;
  return myClientId;
}

// De quien son las fichas pintadas en este momento
export const shownPlayerId = () => els.tilesRow.dataset.playerId || myClientId;
