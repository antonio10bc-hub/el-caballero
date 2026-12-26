// La bolsa, con los mismos cubos de cartulina que las figuras (js/voxelModels.js).
// La pinta tools/iconos-voxel/genera.cjs en assets/bag.png: el juego no carga este archivo. Las fichas (assets/tiles/) son ilustraciones y no salen de aqui.
import { OBJETOS, luz, azar } from '../../js/voxelModels.js';
const KRAFT = [226, 166, 104], CREMA = [255, 246, 226], ORO = [252, 200, 70];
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
export const ICONOS = { bag: ['obj:bolsa', 320, 0.3] };
