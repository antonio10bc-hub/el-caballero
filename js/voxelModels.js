// Figuras de voxeles de cartulina: cada animal es una rejilla de cubos pequenos y de ella salen solo las caras que se ven.
// x hacia la derecha (el eje de simetria pasa por x = -0.5), y = 0 es la tapa de la peana, z hacia delante.

const U = 0.045; // lado de un cubo
const SUELO = -0.56; // altura de la tapa de la peana
const OJO = [50, 34, 30];
const BRILLO = [255, 255, 255];
const NARANJA = [250, 166, 60];
const azar = (x, y = 0, z = 0) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
const luz = (c, k) => c.map((v) => Math.max(0, Math.min(255, k > 1 ? v + (255 - v) * (k - 1) : v * k)));

class Rejilla {
  constructor() { this.v = new Map(); }
  clave(x, y, z) { return (x + 64) * 16384 + (y + 64) * 128 + z + 64; }
  // zona 1: costado de carton ondulado
  pon(x, y, z, c, zona = 0) { this.v.set(this.clave(x, y, z), [x, y, z, typeof c === 'function' ? c(x, y, z) : c, zona]); return this; }
  quita(x, y, z) { this.v.delete(this.clave(x, y, z)); return this; }
  hay(x, y, z) { return this.v.has(this.clave(x, y, z)); }
  caja(x0, y0, z0, x1, y1, z1, c, zona) { for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) this.pon(x, y, z, c, zona); return this; }
  // caja con los cantos matados
  taco(x0, y0, z0, x1, y1, z1, c) { for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) if ((x === x0 || x === x1) + (y === y0 || y === y1) + (z === z0 || z === z1) < 2) this.pon(x, y, z, c); return this; }
  bola(cx, cy, cz, a, b, d, c) { for (let x = Math.floor(cx - a); x <= cx + a; x++) for (let y = Math.floor(cy - b); y <= cy + b; y++) for (let z = Math.floor(cz - d); z <= cz + d; z++) if (((x - cx) / a) ** 2 + ((y - cy) / b) ** 2 + ((z - cz) / d) ** 2 <= 1) this.pon(x, y, z, c); return this; }
  // lo mismo a los dos lados: f recibe un ayudante que espeja las x
  par(f) { for (const s of [-1, 1]) f((a, y0, z0, b, y1, z1, c) => (s < 0 ? this.caja(a, y0, z0, b, y1, z1, c) : this.caja(-1 - b, y0, z0, -1 - a, y1, z1, c)), s); return this; }
  // ojos con brillo, vistos de frente (z) o en los costados de la cabeza
  ojos(x, y, z, ancho = 2, alto = 3) { return this.par((c, s) => { c(x, y, z, x + ancho - 1, y + alto - 1, z, OJO); this.pon(s < 0 ? x + ancho - 1 : -1 - x, y + alto - 1, z, BRILLO); }); }
  ojosLado(x, y, z, alto = 3) { return this.par((c) => { c(x, y, z, x, y + alto - 1, z + 1, OJO); c(x, y + alto - 1, z + 1, x, y + alto - 1, z + 1, BRILLO); }); }
  mofletes(x, y, z, c = [248, 158, 138]) { return this.par((k) => k(x, y, z, x + 1, y, z, c)); }
}

const mancha = (c, k = 0.1) => (x, y, z) => luz(c, 1 + (azar(x >> 1, y >> 1, z >> 1) - 0.6) * k);

function peana(M) {
  const disco = (r, y0, y1, c, zona) => { for (let x = -20; x < 20; x++) for (let z = -20; z < 20; z++) if (Math.hypot(x + 0.5, z + 0.5) <= r) for (let y = y0; y <= y1; y++) M.pon(x, y, z, typeof c === 'function' ? c(x, y, z) : c, zona); };
  disco(18.6, -7, -4, [226, 166, 104], 1);
  disco(17.2, -3, -2, [248, 192, 72]);
  disco(16, -1, -1, (x, y, z) => (Math.hypot(x + 0.5, z + 0.5) > 13.6 ? [255, 246, 226] : (x >> 1) + (z >> 1) & 1 ? [150, 210, 92] : [140, 201, 82]));
  for (const [x, z] of [[-12, 5], [10, -6], [9, 8], [-10, -7]]) M.pon(x, 0, z, [118, 182, 66]).pon(x, 1, z, [150, 210, 92]).pon(x + 1, 0, z, [118, 182, 66]);
  M.pon(-11, 0, 8, [118, 182, 66]).pon(-11, 1, 8, [255, 246, 226]).pon(12, 0, 2, [118, 182, 66]).pon(12, 1, 2, [250, 206, 84]);
}

const patas = (M, x, w, z0, z1, l, alto, c, pie) => M.par((k) => { for (const z of [z0, z1]) { k(x, 2, z, x + w - 1, alto, z + l - 1, c); k(x, 0, z, x + w - 1, 1, z + l - 1, pie); } });

const MODELOS = {
  horse(M) {
    const C = [255, 243, 220], S = [246, 226, 192], CRIN = [238, 92, 70], CUERO = [150, 92, 58], ORO = [252, 200, 70], MANTA = [74, 144, 204];
    patas(M, -6, 4, 4, -9, 4, 6, C, [122, 82, 60]);
    M.par((k) => { k(-6, 2, 4, -3, 2, 7, S); k(-6, 2, -9, -3, 2, -6, S); });
    M.taco(-7, 5, -10, 6, 14, 8, mancha(C, 0.06)).caja(-4, 5, -7, 3, 5, 5, S);
    M.caja(-8, 8, -5, 7, 15, 3, MANTA).caja(-8, 7, -5, 7, 7, 3, ORO).caja(-7, 7, -4, 6, 15, 2, MANTA); // manta con fleco
    M.par((k) => { for (const z of [-4, -2, 0, 2]) k(-8, 6, z, -8, 6, z, ORO); k(-8, 10, -2, -8, 12, 0, ORO); k(-8, 11, -1, -8, 11, -1, MANTA); });
    M.taco(-6, 15, -5, 5, 17, 3, CUERO).caja(-4, 18, -5, 3, 19, -4, luz(CUERO, 0.85)).caja(-1, 18, 2, 0, 19, 3, ORO); // silla
    M.par((k) => { k(-9, 7, -1, -9, 13, -1, CUERO); k(-9, 5, -2, -9, 6, 0, ORO); }); // estribos
    M.caja(-7, 9, 5, 6, 10, 9, CUERO).pon(-1, 9, 10, ORO).pon(0, 9, 10, ORO); // pretal
    for (let i = 0; i < 9; i++) M.taco(-4, 13 + i, 3 + (i >> 1), 3, 15 + i, 10 + (i >> 1), C); // cuello
    M.taco(-5, 20, 5, 4, 28, 13, C).taco(-4, 19, 11, 3, 25, 18, S).caja(-3, 20, 18, 2, 23, 18, [240, 206, 176]);
    M.pon(-3, 22, 19, OJO).pon(2, 22, 19, OJO).caja(-2, 20, 19, 1, 20, 19, [196, 120, 100]);
    M.ojosLado(-6, 24, 10).par((k) => { k(-5, 21, 12, -5, 21, 13, [248, 176, 150]); k(-5, 29, 6, -4, 31, 7, C); k(-4, 29, 8, -4, 30, 8, [248, 176, 150]); });
    M.caja(-5, 22, 15, 4, 22, 15, CUERO).caja(-5, 25, 14, 4, 25, 14, CUERO).par((k) => { k(-5, 22, 14, -5, 25, 14, CUERO); k(-5, 22, 15, -5, 22, 16, ORO); }); // brida
    for (let i = 0; i < 16; i++) M.caja(-2, 14 + i, 1 + (i >> 1) - (i % 3 === 0), 1, 15 + i, 4 + (i >> 1), luz(CRIN, i & 1 ? 1 : 1.08)); // crin
    M.caja(-2, 29, 8, 1, 30, 12, CRIN).caja(-2, 27, 13, 1, 29, 14, luz(CRIN, 1.08)).caja(-1, 25, 14, 0, 27, 15, CRIN);
    M.taco(-2, 10, -14, 1, 14, -10, CRIN).caja(-2, 4, -15, 1, 12, -13, (x, y) => luz(CRIN, x & 1 ? 1 : 1.1)).caja(-1, 2, -15, 0, 4, -14, luz(CRIN, 0.9));
  },
  frog(M) {
    const V = [108, 206, 104], O = [76, 174, 88], B = [236, 248, 186], R = [238, 92, 74], ORO = [252, 202, 74];
    M.taco(-9, 0, -8, 8, 9, 6, mancha(V, 0.12)).taco(-7, 1, 4, 6, 8, 7, B);
    M.par((k) => { k(-12, 1, -7, -9, 7, 1, O); k(-13, 0, -3, -9, 1, 5, V); for (const x of [-13, -11, -9]) k(x, 0, 6, x, 0, 7, ORO); k(-8, 0, 7, -6, 3, 8, V); for (const x of [-9, -7, -5]) k(x, 0, 9, x, 0, 10, ORO); });
    M.taco(-10, 9, -7, 9, 17, 8, mancha(V, 0.08)).caja(-8, 10, 9, 7, 11, 9, B).caja(-9, 12, 9, 8, 12, 9, [58, 122, 74]).pon(-9, 13, 9, [58, 122, 74]).pon(8, 13, 9, [58, 122, 74]);
    M.caja(-2, 10, 9, 1, 11, 9, [246, 134, 128]).mofletes(-8, 14, 9).pon(-2, 15, 9, [58, 122, 74]).pon(1, 15, 9, [58, 122, 74]);
    M.par((k) => { k(-9, 16, 1, -4, 21, 7, V); k(-8, 17, 8, -5, 21, 8, [255, 253, 245]); k(-7, 17, 9, -6, 20, 9, OJO); k(-6, 20, 9, -6, 20, 9, BRILLO); k(-9, 22, 2, -4, 22, 7, O); k(-8, 6, -9, -7, 7, -8, O); k(-10, 14, -4, -10, 15, -2, O); });
    M.par((k) => { k(-5, 18, -5, -5, 18, -4, O); }); // corona
    M.caja(-4, 18, -4, 3, 20, 1, ORO).caja(-3, 18, -3, 2, 21, 0, R); for (const [x, z] of [[-4, -4], [-4, 1], [3, -4], [3, 1], [-1, 1], [0, 1]]) M.caja(x, 21, z, x, 23, z, ORO); M.caja(-1, 19, 2, 0, 20, 2, [92, 170, 224]);
  },
  fox(M) {
    const N = [248, 136, 62], B = [255, 247, 232], O = [96, 60, 48], VERDE = [82, 168, 132];
    patas(M, -5, 3, 4, -7, 3, 5, N, O); M.par((k) => { k(-5, 2, 4, -3, 3, 6, O); k(-5, 2, -7, -3, 3, -5, O); });
    M.taco(-6, 4, -8, 5, 13, 7, mancha(N, 0.1)).caja(-3, 4, -6, 2, 4, 5, B).taco(-4, 5, 6, 3, 12, 8, B);
    M.caja(-6, 12, 3, 5, 13, 8, VERDE).caja(1, 7, 9, 3, 12, 9, VERDE).caja(1, 7, 9, 3, 7, 9, B).caja(1, 9, 9, 3, 9, 9, luz(VERDE, 1.3)); // bufanda
    M.taco(-8, 13, 2, 7, 22, 11, mancha(N, 0.08)); M.par((k) => { k(-9, 14, 4, -8, 17, 9, B); k(-7, 13, 12, -4, 16, 12, B); });
    M.taco(-4, 13, 11, 3, 17, 16, B).caja(-1, 16, 16, 0, 17, 17, OJO).caja(-2, 17, 12, 1, 18, 15, N).caja(-1, 14, 17, 0, 14, 17, [176, 92, 74]);
    M.ojos(-6, 17, 12).mofletes(-8, 15, 12).par((k) => { k(-7, 21, 12, -5, 21, 12, O); k(-8, 22, 4, -4, 24, 7, N); k(-7, 25, 5, -5, 26, 7, N); k(-7, 27, 5, -6, 28, 6, O); k(-7, 23, 8, -5, 25, 8, O); k(-6, 23, 8, -6, 24, 8, [248, 178, 150]); });
    for (let i = 0; i < 9; i++) { const r = [2, 3, 4, 4, 5, 5, 4, 3, 2][i]; M.bola(-0.5, 8 + i * 1.5, -10 - Math.sin(i / 3) * 4, r, r, r * 0.9, i > 5 ? B : mancha(N, 0.12)); }
  },
  chicken(M) {
    const B = [255, 250, 238], S = [240, 228, 206], R = [236, 78, 66], P = [252, 190, 56];
    M.par((k) => { k(-5, 1, 0, -4, 4, 1, P); k(-6, 0, 0, -3, 0, 1, P); for (const x of [-6, -4]) k(x, 0, 2, x, 0, 4, P); k(-5, 0, -2, -4, 0, -1, P); });
    M.bola(-0.5, 10, -1, 8.6, 7.4, 9.4, mancha(B, 0.05)).taco(-6, 13, 0, 5, 24, 9, B);
    M.par((k) => { k(-10, 7, -5, -9, 13, 3, S); k(-10, 6, -6, -10, 9, 0, B); k(-10, 5, -7, -10, 7, -3, S); k(-11, 9, -3, -10, 11, 1, B); });
    for (const [y, z, l] of [[12, -11, 5], [15, -12, 5], [18, -13, 4]]) M.caja(-3, y - 2, z, 2, y + l - 2, z + 2, y & 1 ? S : B); M.caja(-2, 18, -14, 1, 21, -13, R);
    M.caja(-1, 25, 2, 0, 28, 4, R).caja(-1, 25, 5, 0, 27, 7, R).caja(-1, 24, 8, 0, 26, 10, R).caja(-1, 27, 5, 0, 29, 6, luz(R, 1.1));
    M.taco(-3, 17, 9, 2, 20, 14, P).caja(-3, 18, 10, 2, 18, 13, luz(P, 0.82)).par((k) => k(-3, 13, 10, -2, 16, 11, R)); M.ojos(-5, 19, 10).mofletes(-6, 17, 10);
    M.caja(-6, 12, 1, 5, 13, 9, [92, 160, 214]).caja(-2, 9, 10, 1, 12, 10, [252, 206, 84]).caja(-1, 8, 10, 0, 8, 10, OJO); // cencerro
  },
  duck(M) {
    const G = [232, 218, 192], O = [172, 106, 68], V = [60, 158, 96], B = [255, 250, 238], P = [252, 204, 66], A = [84, 142, 208];
    M.par((k) => { k(-5, 1, 0, -4, 3, 1, NARANJA); k(-6, 0, 0, -3, 0, 4, NARANJA); k(-6, 0, 5, -6, 0, 5, NARANJA); k(-3, 0, 5, -3, 0, 5, NARANJA); });
    M.bola(-0.5, 8.5, -1.5, 8, 6.2, 11, mancha(G, 0.08)).taco(-6, 5, 5, 5, 14, 9, mancha(O, 0.1));
    M.par((k) => { k(-9, 7, -8, -8, 12, 3, luz(G, 0.86)); k(-10, 8, -6, -9, 11, 1, luz(G, 0.78)); k(-10, 9, -5, -10, 10, -2, A); k(-10, 11, -5, -10, 11, -2, B); });
    M.taco(-3, 10, -15, 2, 14, -10, [126, 98, 76]).caja(-1, 14, -14, 0, 17, -12, V).caja(-4, 14, 3, 3, 16, 8, B);
    M.taco(-7, 16, 1, 6, 26, 10, mancha(V, 0.12)).caja(-3, 27, 2, 2, 27, 7, luz(V, 1.12)).caja(-1, 28, 2, 0, 29, 4, V);
    M.taco(-5, 17, 10, 4, 20, 17, P).caja(-4, 18, 11, 3, 18, 17, luz(P, 0.8)).pon(-2, 20, 14, luz(P, 0.7)).pon(1, 20, 14, luz(P, 0.7)); M.ojos(-6, 21, 11).mofletes(-6, 19, 11, [120, 196, 130]);
  },
  sheep(M) {
    const L = (x, y, z) => luz([255, 249, 236], 0.93 + azar(x >> 1, y >> 1, z >> 1) * 0.1), P = [116, 88, 78], R = [238, 98, 80];
    patas(M, -6, 3, 4, -8, 3, 5, P, [70, 50, 46]);
    M.bola(-0.5, 11, -1, 8.8, 7, 9.6, L); for (let i = 0; i < 44; i++) { const h = 1 - (i / 44) * 1.6, a = i * 2.4, q = Math.sqrt(Math.max(0, 1 - h * h)); M.bola(Math.round(-0.5 + Math.cos(a) * q * 8), Math.round(11 + h * 6.4), Math.round(-1 + Math.sin(a) * q * 9), 2.6, 2.4, 2.6, L); }
    M.taco(-6, 10, 7, 5, 20, 15, mancha(P, 0.08)).caja(-4, 11, 16, 3, 14, 16, luz(P, 1.14)).caja(-1, 13, 17, 0, 14, 17, OJO).caja(-2, 11, 17, 1, 11, 17, [226, 140, 130]);
    for (const [x, y, z] of [[-5, 20, 9], [-1, 21, 11], [4, 20, 9], [-3, 22, 8], [2, 22, 8], [0, 20, 13], [-4, 19, 13], [3, 19, 13]]) M.bola(x, y, z, 2.6, 2.3, 2.6, L);
    M.par((k) => { k(-5, 15, 16, -4, 17, 16, BRILLO); k(-4, 15, 16, -4, 16, 16, OJO); k(-10, 16, 9, -7, 18, 11, P); k(-9, 16, 12, -7, 17, 12, [226, 150, 140]); }); M.mofletes(-6, 13, 16, [206, 116, 104]);
    M.caja(-6, 9, 8, 5, 10, 14, R).caja(-1, 7, 15, 0, 9, 15, [252, 206, 84]).taco(-2, 12, -13, 1, 16, -9, L);
  },
  penguin(M) {
    const N = [62, 74, 104], B = [255, 250, 238], R = [238, 92, 74];
    M.par((k) => { k(-7, 0, -1, -3, 1, 6, NARANJA); for (const x of [-7, -5, -3]) k(x, 0, 7, x, 0, 7, NARANJA); });
    M.taco(-8, 1, -6, 7, 15, 5, mancha(N, 0.1)).taco(-6, 2, 4, 5, 14, 7, B).caja(-3, 1, -8, 2, 3, -6, N);
    M.par((k) => { k(-10, 5, -2, -9, 13, 2, luz(N, 0.86)); k(-11, 3, -1, -10, 7, 2, N); });
    M.taco(-8, 15, -5, 7, 25, 6, mancha(N, 0.08)); M.par((k) => { k(-6, 16, 7, -1, 21, 7, B); k(-6, 22, 7, -3, 22, 7, B); }); M.caja(-1, 21, 7, 0, 23, 7, N);
    M.ojos(-5, 18, 8).mofletes(-7, 16, 8).taco(-3, 16, 7, 2, 18, 11, NARANJA).caja(-2, 17, 8, 1, 17, 11, luz(NARANJA, 0.8)).caja(-2, 18, 8, 1, 18, 11, NARANJA);
    M.caja(-9, 13, -7, 8, 15, 7, R).caja(3, 7, 8, 6, 14, 8, R).caja(3, 7, 8, 6, 7, 8, B).caja(3, 10, 8, 6, 10, 8, luz(R, 1.3)); // bufanda
    M.caja(-8, 24, -5, 7, 25, 6, B).taco(-7, 25, -4, 6, 29, 5, R).bola(-0.5, 31, 0.5, 2.6, 2.2, 2.6, B); // gorro
  },
  cat(M) {
    const N = [250, 170, 78], O = [226, 122, 46], B = [255, 247, 230], R = [232, 78, 64];
    const raya = (x, y, z) => ((z + 20) % 5 < 2 && y > 8 ? O : luz(N, 1 + (azar(x, y, z) - 0.6) * 0.06));
    patas(M, -5, 3, 3, -7, 3, 5, N, B); M.taco(-6, 4, -8, 5, 13, 6, raya).caja(-3, 4, -6, 2, 4, 4, B).taco(-4, 5, 5, 3, 11, 7, B);
    M.caja(-6, 11, 2, 5, 12, 8, R).caja(-1, 9, 9, 0, 11, 9, [252, 206, 84]).pon(-1, 9, 10, OJO);
    M.taco(-8, 13, 1, 7, 23, 10, N).taco(-5, 13, 10, 4, 17, 12, B).caja(-1, 16, 13, 0, 17, 13, [240, 122, 122]).caja(-3, 14, 13, -2, 14, 13, [176, 92, 74]).caja(1, 14, 13, 2, 14, 13, [176, 92, 74]).caja(-1, 15, 13, 0, 15, 13, [176, 92, 74]);
    M.ojos(-6, 17, 11).mofletes(-8, 15, 11).caja(-1, 21, 11, 0, 23, 11, O).par((k) => { k(-4, 22, 11, -4, 23, 11, O); k(-9, 17, 4, -8, 17, 7, O); k(-9, 19, 4, -8, 19, 7, O); k(-8, 24, 3, -4, 25, 6, N); k(-8, 26, 3, -5, 27, 6, N); k(-7, 28, 4, -6, 28, 5, O); k(-7, 24, 7, -5, 26, 7, [250, 176, 160]); k(-11, 15, 11, -9, 15, 11, B); k(-11, 17, 11, -9, 17, 11, B); });
    for (let i = 0; i < 17; i++) M.caja(-2, 9 + i, -10 - Math.round(Math.sin(i / 5) * 3), 1, 10 + i, -8 - Math.round(Math.sin(i / 5) * 3), i > 13 ? B : i % 5 < 2 ? O : N);
  },
  crab(M) {
    const R = [240, 92, 66], C = [252, 134, 96], O = [204, 66, 50], B = [255, 250, 238];
    M.par((k) => { for (const z of [-6, -2, 2]) { k(-12, 3, z, -9, 5, z + 1, O); k(-14, 1, z, -12, 4, z + 1, R); k(-15, 0, z, -14, 1, z + 1, O); } });
    M.taco(-10, 3, -7, 9, 11, 7, mancha(R, 0.12)).taco(-8, 10, -6, 7, 13, 5, mancha(C, 0.08)).caja(-7, 3, 7, 6, 5, 8, [255, 214, 178]);
    for (const [x, z] of [[-5, -3], [3, -4], [-1, 1], [5, 1], [-6, 2]]) M.caja(x, 14, z, x + 1, 14, z + 1, [255, 176, 134]);
    M.par((k) => { k(-6, 13, 3, -4, 17, 5, C); k(-7, 17, 2, -3, 21, 6, B); k(-6, 18, 7, -5, 20, 7, OJO); k(-5, 20, 7, -5, 20, 7, BRILLO);
      k(-13, 7, 5, -10, 10, 9, O); k(-15, 9, 6, -10, 15, 12, R); k(-15, 15, 6, -13, 20, 11, R); k(-11, 15, 7, -10, 18, 11, C); k(-15, 20, 7, -14, 21, 10, O); k(-13, 15, 7, -12, 16, 11, [255, 214, 178]); });
    M.mofletes(-8, 8, 8, [255, 176, 150]).caja(-2, 7, 8, 1, 7, 8, [120, 40, 34]).pon(-3, 8, 8, [120, 40, 34]).pon(2, 8, 8, [120, 40, 34]).caja(-1, 6, 8, 0, 6, 8, [255, 160, 150]);
  },
  capybara(M) {
    const C = [186, 128, 82], O = [146, 98, 62], H = [128, 86, 60];
    patas(M, -6, 3, 4, -9, 3, 5, O, [92, 62, 46]);
    M.taco(-7, 3, -11, 6, 14, 7, (x, y, z) => luz(C, 0.92 + azar(x, y >> 1, z) * 0.16)).caja(-4, 14, -9, 3, 14, 5, O);
    M.taco(-6, 11, 5, 5, 22, 14, (x, y, z) => luz(C, 0.94 + azar(x, y >> 1, z) * 0.12)).taco(-5, 11, 13, 4, 18, 19, H).caja(-3, 16, 19, 2, 17, 19, [74, 48, 38]).pon(-3, 15, 20, OJO).pon(2, 15, 20, OJO).caja(-2, 13, 20, 1, 13, 20, [84, 54, 42]);
    M.ojosLado(-7, 18, 12, 2).par((k) => { k(-6, 20, 14, -5, 20, 14, O); k(-7, 22, 7, -5, 24, 8, O); k(-6, 23, 9, -6, 23, 9, [224, 160, 130]); k(-6, 14, 17, -6, 14, 18, [232, 150, 130]); });
    M.caja(-7, 11, 4, 6, 12, 7, [92, 160, 214]).caja(-7, 10, 5, 6, 10, 6, [255, 246, 226]); // toalla
    M.bola(-0.5, 25.2, 9.5, 3.6, 3, 3.6, mancha([252, 154, 42], 0.12)).pon(-1, 28, 9, [120, 84, 52]).caja(0, 28, 9, 2, 28, 10, [104, 180, 84]);
  },
};

const OBJETOS = {
  bomb(M) {
    const N = [78, 72, 104], G = [176, 176, 192], K = [186, 128, 78];
    M.bola(-0.5, 7, -0.5, 10.4, 10.4, 10.4, (x, y, z) => luz(N, 0.94 + azar(x >> 1, y >> 1, z >> 1) * 0.12)); M.caja(-6, 11, 7, -4, 13, 7, [168, 162, 196]).caja(-7, 9, 7, -6, 10, 7, [138, 132, 168]);
    M.ojos(-5, 6, 9, 3, 4).caja(-2, 3, 10, 1, 3, 10, [240, 120, 104]).pon(-3, 4, 9, [240, 120, 104]).pon(2, 4, 9, [240, 120, 104]); M.par((k) => { k(-6, 6, 8, -3, 9, 9, [255, 252, 244]); k(-5, 6, 10, -4, 8, 10, OJO); k(-4, 8, 10, -4, 8, 10, BRILLO); k(-6, 11, 9, -4, 11, 9, luz(N, 0.6)); });
    M.taco(-5, 16, -5, 4, 19, 4, G).caja(-4, 20, -4, 3, 20, 3, luz(G, 1.3));
    for (let i = 0; i < 7; i++) M.caja(-1 + (i >> 1), 21 + Math.min(i, 5), -1, (i >> 1), 22 + Math.min(i, 5), 0, i & 1 ? K : luz(K, 1.25));
    M.bola(4, 28, -0.5, 2.6, 2.6, 2.6, [255, 206, 70]); for (const [x, y, z] of [[4, 32, -1], [8, 28, -1], [4, 28, 3], [4, 28, -5], [7, 31, -1], [1, 31, -1]]) M.caja(x, y, z, x, y, z + (z === -1 ? 1 : 0), [255, 124, 58]);
  },
};

// eje normal, ejes del plano (derecha y arriba, vistos desde fuera)
const CARAS = [[[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]];
const cache = new Map();

/** Caras visibles de una figura: { p: 4 esquinas, n: normal, color, lados: [izq, der, abajo, arriba], zona }.
 *  Cada lado vale 1 si ahi se dobla hacia fuera (canto de papel), -1 si es un rincon y 0 si sigue liso. */
export function getModelFaces(id) {
  if (cache.has(id)) return cache.get(id);
  const M = new Rejilla();
  if (id.startsWith('obj:')) OBJETOS[id.slice(4)]?.(M);
  else { (MODELOS[id] || MODELOS.horse)(M); const cuerpo = new Rejilla(); peana(cuerpo); for (const [k, v] of M.v) cuerpo.v.set(k, v); M.v = cuerpo.v; }
  const caras = [];
  for (const [x, y, z, color, zona] of M.v.values()) for (const [f, u, w] of CARAS) {
    if (M.hay(x + f[0], y + f[1], z + f[2])) continue;
    if (f[1] < 0 && y === -7) continue; // el culo de la peana no se ve
    const lado = (s, d) => (M.hay(x + d[0] * s + f[0], y + d[1] * s + f[1], z + d[2] * s + f[2]) ? -1 : M.hay(x + d[0] * s, y + d[1] * s, z + d[2] * s) ? 0 : 1);
    const p = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => [0, 1, 2].map((k) => { const v = [x + 0.5, y + 0.5, z + 0.5][k] + f[k] * 0.5 + u[k] * (i - 0.5) + w[k] * (j - 0.5); return v * U + (k === 1 ? SUELO : 0); }));
    caras.push({ p, n: f, color, lados: [lado(-1, u), lado(1, u), lado(-1, w), lado(1, w)], zona });
  }
  cache.set(id, caras);
  return caras;
}

export { Rejilla, OBJETOS, luz, azar }; // para tools/iconos-voxel
