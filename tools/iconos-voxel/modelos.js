// Iconos de las fichas y de la bolsa, con los mismos cubos de cartulina que las figuras (js/voxelModels.js).
// Los pinta tools/iconos-voxel/genera.cjs y salen como PNG a assets/tiles/ y assets/bag.png: el juego no carga este archivo.
import { OBJETOS, luz, azar } from '../../js/voxelModels.js';
const KRAFT = [226, 166, 104], CREMA = [255, 246, 226], ORO = [252, 200, 70];
const tono = (c, k = 0.1) => (x, y, z) => luz(c, 1 + (azar(x >> 1, y >> 1, z >> 1) - 0.55) * k);
// plancha recortada: papel de color por delante y carton ondulado detras. f(x, y) da el color o null
const plancha = (M, r, f, z0 = -5, z1 = 1) => { for (let x = -r; x < r; x++) for (let y = -r; y < r; y++) { const c = f(x, y); if (!c) continue; for (let z = z0; z <= z1; z++) M.pon(x, y + 15, z, z > z1 - 3 ? tono(c, 0.07)(x, y, z) : KRAFT, z > z1 - 3 ? 0 : 1); } };
const destello = (M, x, y, z) => { M.caja(x, y - 2, z, x, y + 2, z, [255, 255, 255]).caja(x - 2, y, z, x + 2, y, z, [255, 255, 255]); };

OBJETOS.heal = (M) => {
  const V = [104, 200, 98];
  plancha(M, 14, (x, y) => { const a = Math.abs(x + 0.5), b = Math.abs(y + 0.5), fuera = (a < 5.5 && b < 13.5) || (b < 5.5 && a < 13.5); if (!fuera) return null; return (a < 3.5 && b < 11.5) || (b < 3.5 && a < 11.5) ? V : luz(V, 1.35); });
  destello(M, 8, 16, 2); M.pon(-2, 25, 2, CREMA).pon(-2, 24, 2, CREMA);
};
OBJETOS.shield = (M) => {
  const A = [92, 170, 232];
  const ancho = (y) => (y > 10 ? 0 : y > 0 ? 12.5 : 12.5 * Math.sqrt(Math.max(0, 1 - (y / -15) ** 2)) + 0.3);
  const dentro = (x, y, m) => { if (m && y > 6) return Math.abs(x + 0.5) < 9 && y < 7; const a = Math.abs(x + 0.5); const pico = y > 7 ? a < 3.5 || a > 8.5 || y < 9 : true; return y < 12 - m && y >= -15 + m && a < ancho(Math.min(10, y)) - m && (y < 10 || a < 3 - m) && pico; };
  plancha(M, 16, (x, y) => (!dentro(x, y, 0) ? null : dentro(x, y, 2.6) ? (x < 0 ? luz(A, 1.3) : A) : ORO));
  // estrella en relieve
  for (const [y, a] of [[5, 0], [4, 1], [3, 1], [2, 5], [1, 4], [0, 3], [-1, 3], [-2, 4]]) M.caja(-1 - a, 15 + y, 2, a, 15 + y, 3, CREMA);
  M.quita(-1, 13, 3).quita(0, 13, 3).quita(-1, 13, 2).quita(0, 13, 2);
};
OBJETOS.reverse = (M) => {
  const A = [84, 132, 232];
  plancha(M, 17, (x, y) => {
    const s = y >= 0 ? 1 : -1, u = (x + 0.5) * s, v = Math.abs(y + 0.5), r = Math.hypot(u, v);
    const arco = r > 7.5 && r < 13 && v > 1.5 && (u < 4 || v > 9);
    const punta = u >= 5 && u <= 13.5 && Math.abs(v - 9.5) < 7 - Math.max(0, u - 5) * 0.82;
    if (!arco && !punta) return null;
    return (arco && r > 9 && r < 11.5) || (punta && u > 6 && Math.abs(v - 9.5) < 5 - (u - 5) * 0.82) ? A : luz(A, 1.35);
  });
};
OBJETOS.ice = (M) => {
  const H = [150, 218, 244];
  M.taco(-11, 2, -11, 10, 23, 10, (x, y, z) => luz(H, 0.96 + azar(x >> 2, y >> 2, z >> 2) * 0.42));
  M.caja(-9, 5, 11, 8, 21, 11, (x, y) => (Math.abs(x - y + 15) < 2 || Math.abs(x - y + 9) < 1 ? [255, 255, 255] : luz(H, 1.22 + azar(x >> 1, y >> 1) * 0.2)));
  M.caja(-10, 24, -10, 9, 24, 9, [255, 255, 255]).caja(-11, 21, 3, -8, 24, 11, [255, 255, 255]).caja(4, 20, 8, 7, 24, 11, [255, 255, 255]).caja(-2, 22, 10, 1, 24, 11, [255, 255, 255]).caja(-6, 25, -6, 4, 25, 3, [255, 255, 255]); // nieve encima
  M.taco(10, 0, 5, 16, 6, 11, luz(H, 1.15)).taco(-15, 0, 7, -10, 4, 12, luz(H, 1.3)); destello(M, 4, 11, 12);
};
OBJETOS.spring = (M) => {
  const W = [178, 112, 66];
  const disco = (y0, y1, r, c) => { for (let x = -13; x < 13; x++) for (let z = -13; z < 13; z++) if (Math.hypot(x + 0.5, z + 0.5) < r) for (let y = y0; y <= y1; y++) M.pon(x, y, z, c(x, y, z)); };
  const madera = (y) => (x, _, z) => luz(W, (Math.hypot(x, z) | 0) % 4 === 0 ? 0.88 : 1.06 + y);
  disco(0, 1, 11.6, madera(0)); disco(2, 3, 12.6, () => [232, 92, 70]);
  for (let i = 0; i < 900; i++) { const a = (i / 900) * Math.PI * 6, y = 4 + (i / 900) * 18, c = i % 60 < 30 ? ORO : luz(ORO, 1.25); for (let q = 7; q <= 9.6; q += 0.5) for (let dy = 0; dy <= 1; dy++) M.pon(Math.floor(Math.cos(a) * q), Math.floor(y + dy), Math.floor(Math.sin(a) * q), c); }
  disco(24, 25, 12.6, () => [232, 92, 70]); disco(26, 27, 11.6, madera(0.1)); disco(28, 28, 4, () => CREMA);
};
OBJETOS.bolsa = (M) => {
  const T = [224, 172, 112], R = [160, 98, 56];
  const radio = (y) => (y < 3 ? 14 + y : y < 22 ? 17.6 - ((y - 9) / 13) ** 2 * (y > 9 ? 7.4 : 1.4) : y < 27 ? 8.4 - (y < 25 ? 0 : -1) : 9 + (y - 26) * 0.62);
  for (let y = 0; y <= 34; y++) for (let x = -19; x < 19; x++) for (let z = -19; z < 19; z++) {
    const a = Math.atan2(z + 0.5, x + 0.5), pliegue = (y > 15 ? Math.min(1, (y - 15) / 8) : 0) * Math.sin(a * 9), r = radio(y) + pliegue * 1.1, d = Math.hypot(x + 0.5, z + 0.5);
    if (d > r || (y > 30 && d < r - 2.4)) continue; // abierta por arriba
    M.pon(x, y, z, y > 32 ? luz(T, 1.35) : pliegue < -0.45 ? luz(T, 0.86) : luz(T, 0.97 + azar(x >> 1, y >> 1, z >> 1) * 0.12));
  }
  for (let y = 23; y <= 25; y++) for (let x = -12; x < 12; x++) for (let z = -12; z < 12; z++) { const d = Math.hypot(x + 0.5, z + 0.5); if (d > 7 && d < 10.6) M.pon(x, y, z, y === 24 ? luz(R, 1.25) : R); } // cuerda
  M.taco(-2, 22, 9, 1, 26, 12, R).par((k) => { k(-7, 23, 10, -3, 24, 12, luz(R, 1.2)); k(-8, 20, 11, -7, 24, 13, luz(R, 1.2)); k(-4, 14, 15, -4, 21, 15, R); k(-4, 18, 13, -3, 22, 15, R); k(-5, 11, 16, -3, 13, 18, ORO); });
  M.caja(-5, 2, 16, 4, 9, 18, KRAFT, 0).caja(-4, 3, 19, 3, 8, 19, [238, 92, 70]).caja(-2, 4, 20, 1, 7, 20, CREMA); // parche
  M.par((k) => { for (const y of [2, 5, 8]) k(-6, y, 17, -6, y, 18, CREMA); });
  // fichas que asoman
  M.taco(-5, 30, -5, 4, 43, -2, [246, 206, 146]).caja(-4, 31, -1, 3, 42, -1, [255, 236, 196]).taco(1, 29, 1, 9, 40, 4, [140, 204, 88]).caja(2, 30, 5, 8, 39, 5, luz([150, 210, 92], 1.35)).taco(-10, 29, 1, -3, 39, 4, [84, 150, 232]).caja(-9, 30, 5, -4, 38, 5, luz([92, 170, 232], 1.35));
};
export const ICONOS = { bomb: ['obj:bomb', 256, 0.35], heal: ['obj:heal', 256, 0.5], shield: ['obj:shield', 256, 0.5], reverse: ['obj:reverse', 256, 0.42], ice: ['obj:ice', 256, 0.62], spring: ['obj:spring', 256, 0.4], bag: ['obj:bolsa', 320, 0.3] };
