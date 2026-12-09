// Sesion guardada para volver a la sala al recargar (sessionStorage).
// En el simulador los moviles son iframes de la misma pestana y comparten sessionStorage: cada uno usa sus claves.
const SIM_SLOT = (new URLSearchParams(window.location.search).get('sim') || '').replace(/[^0-9]/g, '');
const SESSION_KEY = SIM_SLOT ? `ec_session_sim${SIM_SLOT}` : 'ec_session';
const SNAPSHOT_KEY = SIM_SLOT ? `ec_room_snapshot_sim${SIM_SLOT}` : 'ec_room_snapshot';

export function writeSession(data) {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(data));
  } catch (_) {
    // Sin almacenamiento: no se podra volver al recargar
  }
}

export function writeRoomSnapshot(code, room) {
  try {
    sessionStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ code, room }));
  } catch (_) {
    // Ignorar
  }
}

export function clearSavedSession() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SNAPSHOT_KEY);
  } catch (_) {
    // Ignorar
  }
}

// Devuelve { ses, snap } o null si no hay nada legible
export function readSavedSession() {
  try {
    return {
      ses: JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null'),
      snap: JSON.parse(sessionStorage.getItem(SNAPSHOT_KEY) || 'null'),
    };
  } catch (_) {
    return null;
  }
}
