// Identidad del movil y sesion guardada para volver a la sala.
// - Recargar la pestana: sessionStorage (como siempre).
// - Cerrar la app (iOS la mata en segundo plano) y volver a abrirla: copia en localStorage que
//   caduca a las SESSION_MAX_AGE_MS. Se recupera el mismo jugador (id y clave) y la misma sala.
// - Dos pestanas a la vez no pueden ser el mismo jugador: cada una se queda un candado (Web Locks)
//   con su id; una pestana duplicada o abierta mientras la otra sigue viva saca un id nuevo.
// En el simulador los moviles son iframes de la misma pestana y comparten almacenamiento: cada uno usa sus claves.
const SIM_SLOT = (new URLSearchParams(window.location.search).get('sim') || '').replace(/[^0-9]/g, '');
const sfx = SIM_SLOT ? `_sim${SIM_SLOT}` : '';
const SESSION_KEY = `ec_session${sfx}`;
const SNAPSHOT_KEY = `ec_room_snapshot${sfx}`;
const ID_KEY = `ec_client_id${sfx}`;
const SECRET_KEY = `ec_client_secret${sfx}`;
const LAST_KEY = `ec_last_session${sfx}`;
export const SESSION_MAX_AGE_MS = 4 * 60 * 60 * 1000;

const store = (kind) => {
  try {
    return kind === 'local' ? window.localStorage : window.sessionStorage;
  } catch (_) {
    return null;
  }
};
const getJson = (s, key) => {
  try {
    return JSON.parse(s?.getItem(key) || 'null');
  } catch (_) {
    return null;
  }
};
const setItem = (s, key, value) => {
  try {
    s?.setItem(key, value);
  } catch (_) {
    // Sin almacenamiento (modo privado lleno...): no se podra volver
  }
};

function newId() {
  return 'p_' + Math.random().toString(36).slice(2, 10).padEnd(8, '0');
}
function newSecret() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// Candado de la pestana sobre su id: true si es suyo (o si el navegador no tiene Web Locks)
function holdIdLock(id) {
  if (!navigator.locks?.request) return Promise.resolve(true);
  return new Promise((resolve) => {
    navigator.locks
      .request(`ec-player-${id}${sfx}`, { ifAvailable: true }, (lock) => {
        resolve(Boolean(lock));
        // Se queda el candado mientras viva la pestana
        return lock ? new Promise(() => {}) : undefined;
      })
      .catch(() => resolve(true));
  });
}

function readLast() {
  const last = getJson(store('local'), LAST_KEY);
  if (!last || !last.id || !last.secret || !last.savedAt) return null;
  if (Date.now() - last.savedAt > SESSION_MAX_AGE_MS) return null;
  return last;
}

// Quien soy en esta pestana: { id, secret }
export async function claimIdentity() {
  const ss = store('session');
  let id = ss?.getItem(ID_KEY);
  let secret = ss?.getItem(SECRET_KEY);
  if (id && secret && (await holdIdLock(id))) return { id, secret };
  // Pestana nueva (o app reabierta): se recupera la ultima sesion si sigue viva y nadie la usa
  const last = readLast();
  if (last && last.id !== id && (await holdIdLock(last.id))) {
    setItem(ss, ID_KEY, last.id);
    setItem(ss, SECRET_KEY, last.secret);
    if (last.ses) setItem(ss, SESSION_KEY, JSON.stringify(last.ses));
    if (last.snap) setItem(ss, SNAPSHOT_KEY, JSON.stringify(last.snap));
    return { id: last.id, secret: last.secret };
  }
  // Id ya en uso en otra pestana (duplicada) o sin sesion: jugador nuevo, sin volver a ninguna sala
  do {
    id = newId();
  } while (!(await holdIdLock(id)));
  secret = newSecret();
  setItem(ss, ID_KEY, id);
  setItem(ss, SECRET_KEY, secret);
  try {
    ss?.removeItem(SESSION_KEY);
    ss?.removeItem(SNAPSHOT_KEY);
  } catch (_) {
    // Ignorar
  }
  return { id, secret };
}

function writeLast(patch) {
  const ss = store('session');
  const id = ss?.getItem(ID_KEY);
  const secret = ss?.getItem(SECRET_KEY);
  if (!id || !secret) return;
  const prev = getJson(store('local'), LAST_KEY);
  const base = prev && prev.id === id ? prev : { id, secret };
  setItem(store('local'), LAST_KEY, JSON.stringify({ ...base, ...patch, id, secret, savedAt: Date.now() }));
}

export function writeSession(data) {
  setItem(store('session'), SESSION_KEY, JSON.stringify(data));
  writeLast({ ses: data });
}

export function writeRoomSnapshot(code, room) {
  const snap = { code, room };
  setItem(store('session'), SNAPSHOT_KEY, JSON.stringify(snap));
  writeLast({ snap });
}

export function clearSavedSession() {
  try {
    store('session')?.removeItem(SESSION_KEY);
    store('session')?.removeItem(SNAPSHOT_KEY);
    store('local')?.removeItem(LAST_KEY);
  } catch (_) {
    // Ignorar
  }
}

// Devuelve { ses, snap } o null si no hay nada legible
export function readSavedSession() {
  const ss = store('session');
  const ses = getJson(ss, SESSION_KEY);
  const snap = getJson(ss, SNAPSHOT_KEY);
  return ses || snap ? { ses, snap } : null;
}
