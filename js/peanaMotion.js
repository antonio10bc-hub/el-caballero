// Movimiento de la peana del tablero: quieta respirando, salto al avanzar y pison antes de cada casilla

export const STOMP_IMPACT_MS = 950;

export const STOMP_TOTAL_MS = 1300;

export const BOARD_HOP_MS = 460;

export const lerp = (a, b, k) => a + (b - a) * k;

export function boardPeanaMotion(peanaAnim, now, gameSpeed) {
  const ms = (v) => v / gameSpeed;
  const t = now - peanaAnim.start;
  if (peanaAnim.kind === 'stomp' && t < ms(STOMP_TOTAL_MS)) {
    const p = t * gameSpeed;
    if (p < 120) {
      // Coge impulso
      const s = Math.sin((p / 120) * Math.PI * 0.5);
      return { offsetY: 0, scaleX: 1 + 0.14 * s, scaleY: 1 - 0.18 * s };
    }
    if (p < 380) {
      // Sube rapido
      const k = (p - 120) / 260;
      const e = 1 - Math.pow(1 - k, 3);
      return { offsetY: e * 0.95, scaleX: lerp(0.84, 0.96, k), scaleY: lerp(1.24, 1.06, k) };
    }
    if (p < 800) {
      // Se queda un momento en el aire
      const k = (p - 380) / 420;
      return { offsetY: 0.95 + Math.sin(k * Math.PI) * 0.05, scaleX: lerp(0.96, 1, k), scaleY: lerp(1.06, 1, k) };
    }
    if (p < STOMP_IMPACT_MS) {
      // Cae de golpe
      const k = (p - 800) / (STOMP_IMPACT_MS - 800);
      return { offsetY: 0.95 * (1 - k * k), scaleX: lerp(1, 0.86, k), scaleY: lerp(1, 1.3, k) };
    }
    // Aplastamiento con rebote
    const k = (p - STOMP_IMPACT_MS) / (STOMP_TOTAL_MS - STOMP_IMPACT_MS);
    const s = Math.cos(k * Math.PI * 2.5) * Math.pow(1 - k, 1.5) * 0.34;
    return { offsetY: 0, scaleX: 1 + s * 0.8, scaleY: 1 - s };
  }
  if (peanaAnim.kind === 'hop' && t < ms(BOARD_HOP_MS)) {
    const p = t * gameSpeed / BOARD_HOP_MS;
    if (p < 0.6) {
      const k = p / 0.6;
      return { offsetY: (1 - k * k) * 0.78, scaleX: lerp(0.84, 1, k), scaleY: lerp(1.2, 1, k) };
    }
    const k = (p - 0.6) / 0.4;
    const s = Math.sin(k * Math.PI) * (1 - k * 0.3) * 0.2;
    return { offsetY: 0, scaleX: 1 + s, scaleY: 1 - s };
  }
  // Quieta, respirando
  const b = Math.sin(now * 0.004) * 0.022;
  return { offsetY: 0, scaleX: 1 - b * 0.5, scaleY: 1 + b };
}
