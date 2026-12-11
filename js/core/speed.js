// Velocidad de juego (x1 / x3) y temporizadores escalados. Todo modulo que marque el ritmo del juego
// importa de aqui setTimeout / clearTimeout / ms; realSetTimeout es tiempo real (red, toasts).
// ==================== VELOCIDAD DE JUEGO (x1 / x3) ====================
// La elige el anfitrion y viaja en el estado de la sala. Escala los temporizadores del juego
// (los modulos que importan este setTimeout) y las animaciones CSS / Web Animations (playbackRate).
export const GAME_SPEEDS = [1, 3];
export let gameSpeed = 1;
export const ms = (value) => value / gameSpeed;
export const realSetTimeout = window.setTimeout.bind(window);
// Sombrea setTimeout en cada modulo que lo importa de aqui: el ritmo del juego va a gameSpeed.
// Lo que no es ritmo de juego (red, sincronizacion, toasts) usa realSetTimeout.
const gameTimers = new Set();
export function setTimeout(fn, delay = 0, ...args) {
  const id = realSetTimeout(() => {
    gameTimers.delete(id);
    fn(...args);
  }, ms(delay));
  gameTimers.add(id);
  return id;
}
export function clearTimeout(id) {
  gameTimers.delete(id);
  window.clearTimeout(id);
}
export function clearAllGameTimers() {
  gameTimers.forEach((id) => window.clearTimeout(id));
  gameTimers.clear();
}

// A x3 cada animacion nueva arranca ya acelerada: las CSS al empezar (animationstart / transitionrun)
// y las de Web Animations al crearse. Sin recorrer todas las animaciones en cada fotograma.
function speedUpTarget(e) {
  if (gameSpeed === 1 || !e.target?.getAnimations) return;
  for (const anim of e.target.getAnimations()) {
    if (anim.playbackRate !== gameSpeed) anim.playbackRate = gameSpeed;
  }
}
// Tras cada repintado de pantalla, una pasada (cubre las animaciones CSS con retraso antes de empezar)
let speedSyncPending = false;
export function scheduleSpeedSync() {
  if (gameSpeed === 1 || speedSyncPending) return;
  speedSyncPending = true;
  requestAnimationFrame(() => {
    speedSyncPending = false;
    syncAnimationRates();
  });
}
document.addEventListener('animationstart', speedUpTarget, true);
document.addEventListener('transitionrun', speedUpTarget, true);
if (typeof Element.prototype.animate === 'function') {
  const nativeAnimate = Element.prototype.animate;
  Element.prototype.animate = function animate(...args) {
    const anim = nativeAnimate.apply(this, args);
    if (gameSpeed !== 1) anim.playbackRate = gameSpeed;
    return anim;
  };
}

export function applyGameSpeed(speed) {
  const next = GAME_SPEEDS.includes(Number(speed)) ? Number(speed) : 1;
  if (next !== gameSpeed) {
    gameSpeed = next;
    document.documentElement.dataset.speed = String(next);
    syncAnimationRates();
  }
}

function syncAnimationRates() {
  if (typeof document.getAnimations !== 'function') return;
  for (const anim of document.getAnimations()) {
    if (anim.playbackRate !== gameSpeed) anim.playbackRate = gameSpeed;
  }
}
