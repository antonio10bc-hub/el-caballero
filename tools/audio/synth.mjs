// Estudio de sonido sin dependencias: instrumentos modelados, percusion, reverb y mezcla.
// Lo usan music.mjs y sfx.mjs; render.mjs escribe los archivos. No se carga en el juego.
export const SR = 44100;
const TAU = Math.PI * 2;

// Azar repetible: la misma receta da siempre el mismo archivo
let seed = 1;
export const setSeed = (n) => { seed = n >>> 0 || 1; };
export const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const noise = () => rnd() * 2 - 1;

const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const midi = (n) => {
  if (typeof n === 'number') return n;
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(n);
  return 12 * (+m[3] + 1) + STEP[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
};
export const hz = (n) => 440 * 2 ** ((midi(n) - 69) / 12);
const buf = (sec) => new Float32Array(Math.ceil(sec * SR));

// ==================== FILTROS ====================
export function biquad(x, type, f, q = 0.707, db = 0) {
  const w = (TAU * Math.min(f, SR * 0.45)) / SR, c = Math.cos(w), al = Math.sin(w) / (2 * q), A = 10 ** (db / 40);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'lp') [b0, b1, b2, a0, a1, a2] = [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al];
  else if (type === 'hp') [b0, b1, b2, a0, a1, a2] = [(1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + al, -2 * c, 1 - al];
  else if (type === 'bp') [b0, b1, b2, a0, a1, a2] = [al, 0, -al, 1 + al, -2 * c, 1 - al];
  else if (type === 'peak') [b0, b1, b2, a0, a1, a2] = [1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A];
  else {
    const s = 2 * Math.sqrt(A) * al; // 'hs': agudos
    [b0, b1, b2, a0, a1, a2] = [A * (A + 1 + (A - 1) * c + s), -2 * A * (A - 1 + (A + 1) * c), A * (A + 1 + (A - 1) * c - s), A + 1 - (A - 1) * c + s, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - s];
  }
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i], y = (b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y;
  }
  return x;
}
const fadeOut = (x, sec = 0.012) => {
  const n = Math.min(x.length, Math.floor(sec * SR));
  for (let i = 0; i < n; i++) x[x.length - 1 - i] *= i / n;
  return x;
};

// Suma de modos (barras, campanas, madera): [proporcion, volumen, segundos hasta -60 dB]
export function modal(f, modes, dur, { attack = 0.0008, glide = 0, glideT = 0.02 } = {}) {
  const x = buf(dur);
  for (const [ratio, amp, t60] of modes) {
    if (f * ratio > 17000) continue;
    const k = 6.91 / t60;
    let ph = rnd() * 0.3;
    for (let i = 0; i < x.length; i++) {
      const t = i / SR;
      ph += (TAU * f * ratio * (1 + glide * Math.exp(-t / glideT))) / SR;
      x[i] += Math.sin(ph) * amp * Math.exp(-k * t);
    }
  }
  const n = Math.max(1, Math.floor(attack * SR));
  for (let i = 0; i < n; i++) x[i] *= i / n;
  return fadeOut(x);
}
export function noiseHit(dur, t60, filters = [], attack = 0.0005) {
  const x = buf(dur), k = 6.91 / t60, n = Math.max(1, attack * SR);
  for (let i = 0; i < x.length; i++) x[i] = noise();
  for (const f of filters) biquad(x, ...f);
  for (let i = 0; i < x.length; i++) x[i] *= Math.exp((-k * i) / SR) * Math.min(1, i / n);
  return fadeOut(x);
}
export const mix = (...parts) => {
  const len = Math.max(...parts.map(([b, , at = 0]) => b.length + Math.round(at * SR)));
  const out = new Float32Array(len);
  for (const [b, g = 1, at = 0] of parts) {
    const o = Math.round(at * SR);
    for (let i = 0; i < b.length; i++) out[i + o] += b[i] * g;
  }
  return out;
};

// ==================== INSTRUMENTOS (nota, duracion en segundos, fuerza 0-1) ====================
export const marimba = (n, _d, v = 0.8) => {
  const f = hz(n), T = Math.min(1.5, 0.95 * (440 / f) ** 0.55);
  return mix(
    [modal(f, [[1, 1, T], [3.93, 0.26 * v, T * 0.28], [9.1, 0.1 * v, T * 0.1]], T * 1.05), 0.8 * v],
    [noiseHit(0.03, 0.022, [['bp', Math.min(2600, f * 3.2), 0.9]]), 0.3 * v], // el golpe de la baqueta
  );
};
export const vibes = (n, d, v = 0.7) => {
  const f = hz(n), T = 3.2 * (440 / f) ** 0.4, x = modal(f, [[1, 1, T], [4, 0.16 * v, T * 0.35], [10.1, 0.035 * v, T * 0.08]], Math.min(d + 0.5, T), { attack: 0.002 });
  const off = d * SR;
  for (let i = 0; i < x.length; i++) {
    x[i] *= (0.88 + 0.12 * Math.sin((TAU * 4.6 * i) / SR)) * v * 0.6;
    if (i > off) x[i] *= Math.exp(-(i - off) / (0.12 * SR));
  }
  return x;
};
export const glock = (n, _d, v = 0.7) => {
  const f = hz(n), T = 1.3 * (1047 / f) ** 0.5;
  return mix([modal(f, [[1, 1, T], [2.76, 0.22 * v, T * 0.45], [5.4, 0.08 * v, T * 0.2]], T, { attack: 0.0012 }), 0.42 * v]);
};
// Cuerda pulsada (Karplus-Strong) con cuerpo de madera
function pluck(n, d, v, { t60, bright, pick, body, release = 0.05 }) {
  const f = hz(n), N = SR / f, damp = 0.5 - 0.42 * bright * (0.6 + 0.4 * v);
  const L = Math.floor(N - damp - 0.3), frac = N - damp - L, ap = (1 - frac) / (1 + frac), g = 10 ** (-3 / (f * t60));
  let ex = new Float32Array(L);
  for (let i = 0; i < L; i++) ex[i] = noise();
  biquad(ex, 'lp', 1400 + 6500 * bright * v, 0.6);
  const p = Math.max(1, Math.round(L * pick));
  ex = ex.map((s, i) => s - ex[(i + L - p) % L]);
  const mean = ex.reduce((a, b) => a + b, 0) / L, peak = ex.reduce((a, b) => Math.max(a, Math.abs(b - mean)), 1e-9);
  const line = ex.map((s) => (s - mean) / peak), x = buf(d + release * 4);
  let i0 = 0, last = 0, ax = 0, ay = 0;
  const off = d * SR;
  for (let i = 0; i < x.length; i++) {
    const s = line[i0], lpd = (1 - damp) * s + damp * last;
    last = s;
    const y = ap * lpd + ax - ap * ay; // afina entre dos muestras
    ax = lpd; ay = y;
    line[i0] = y * g;
    i0 = (i0 + 1) % L;
    x[i] = s * (i > off ? Math.exp(-(i - off) / (release * SR)) : 1);
  }
  for (const [bf, q, db] of body) biquad(x, 'peak', bf, q, db);
  for (let i = 0; i < x.length; i++) x[i] *= v * 0.5;
  return fadeOut(x);
}
export const uke = (n, d, v = 0.7) => pluck(n, d, v, { t60: 0.9, bright: 0.62, pick: 0.28, body: [[330, 1.4, 5], [620, 1.6, 3], [2600, 0.8, -3]], release: 0.035 });
export const guitar = (n, d, v = 0.7) => pluck(n, d, v, { t60: 1.8, bright: 0.45, pick: 0.22, body: [[110, 1.5, 3], [220, 1.4, 4], [3000, 0.8, -4]], release: 0.05 });
export const pizz = (n, _d, v = 0.7) => pluck(n, 0.16, v, { t60: 0.32, bright: 0.4, pick: 0.3, body: [[290, 1.2, 5], [900, 1, 2]], release: 0.05 });
// Contrabajo: cuerda grave mas un fundamental redondo, con golpe de dedo
export const bass = (n, d, v = 0.8) => {
  const f = hz(n), s = pluck(n, d, v, { t60: 1.6, bright: 0.22, pick: 0.18, body: [[95, 1, 4], [700, 0.8, 3]], release: 0.04 });
  const b = modal(f, [[1, 1, 1.5], [2, 0.5, 0.9], [3, 0.2, 0.5]], s.length / SR, { attack: 0.005, glide: 0.012 });
  const off = d * SR;
  for (let i = 0; i < b.length; i++) if (i > off) b[i] *= Math.exp(-(i - off) / (0.035 * SR));
  const x = mix([s, 0.75], [b, 0.42 * v], [noiseHit(0.02, 0.015, [['bp', 900, 0.8]]), 0.1 * v]);
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * 1.5) / 1.5;
  return x;
};
// Piano electrico (FM: cuerpo suave y un tintineo al atacar)
export const epiano = (n, d, v = 0.6) => {
  const f = hz(n), x = buf(d + 0.35), off = d * SR;
  for (let i = 0; i < x.length; i++) {
    const t = i / SR, m = Math.sin(TAU * f * t) * (0.9 * v * Math.exp(-t * 3.2) + 0.12), bell = Math.sin(TAU * f * 14 * t) * 0.22 * v * Math.exp(-t * 22);
    x[i] = (Math.sin(TAU * f * t + m) + 0.35 * Math.sin(TAU * f * 1.003 * t + (f * 14 < 15000 ? bell : 0))) * Math.exp(-t * 1.5) * v * 0.42 * Math.min(1, t / 0.003) * (i > off ? Math.exp(-(i - off) / (0.07 * SR)) : 1);
  }
  return fadeOut(x);
};
// Silbido / flauta suave: entra desde un poco abajo, vibra al sostener y lleva algo de aire
export const whistle = (n, d, v = 0.6) => {
  const f = hz(n), len = d + 0.09, x = buf(len), air = buf(len);
  for (let i = 0; i < air.length; i++) air[i] = noise();
  biquad(air, 'bp', f, 9);
  let ph = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / SR, vib = Math.min(1, Math.max(0, (t - 0.16) / 0.25)) * 0.006 * Math.sin(TAU * 5.4 * t);
    ph += (TAU * f * (1 - 0.022 * Math.exp(-t / 0.022) + vib)) / SR;
    const env = Math.min(1, t / 0.028) * (t > d ? Math.exp(-(t - d) / 0.022) : 1);
    x[i] = (Math.sin(ph) + 0.13 * Math.sin(2 * ph) + 0.05 * Math.sin(3 * ph) + air[i] * 0.55) * env * v * 0.42;
  }
  return fadeOut(x);
};

// ==================== PERCUSION ====================
export const kick = (v = 0.8) => mix([modal(54, [[1, 1, 0.26], [1.6, 0.25, 0.1]], 0.3, { glide: 1.5, glideT: 0.018, attack: 0.002 }), v * 0.9], [noiseHit(0.012, 0.01, [['lp', 2600]]), v * 0.16]);
export const shaker = (v = 0.5, long = false) => noiseHit(long ? 0.11 : 0.06, long ? 0.1 : 0.045, [['hp', 5200], ['peak', 7800, 1.2, 5]], long ? 0.028 : 0.01).map((s) => s * v * 0.32);
export const brush = (v = 0.5) => mix([noiseHit(0.2, 0.17, [['bp', 3300, 0.45]], 0.006), v * 0.5], [modal(190, [[1, 1, 0.09], [1.6, 0.5, 0.06]], 0.1), v * 0.16]);
export const snap = (v = 0.6) => mix([noiseHit(0.09, 0.055, [['bp', 2250, 2.2]]), v * 1.5], [modal(1750, [[1, 1, 0.03], [1.47, 0.5, 0.02]], 0.04), v * 0.3]);
export const clap = (v = 0.6) => mix(...[0, 0.009, 0.019, 0.027].map((t, i) => [noiseHit(i === 3 ? 0.14 : 0.02, i === 3 ? 0.1 : 0.013, [['bp', 1500, 0.9], ['hp', 700]]), v * (i === 3 ? 1.1 : 0.7), t]));
export const rim = (v = 0.6) => mix([modal(840, [[1, 1, 0.045], [2.1, 0.6, 0.03], [3.4, 0.25, 0.018]], 0.06), v * 0.5], [noiseHit(0.01, 0.007, [['hp', 2500]]), v * 0.2]);
export const block = (f, v = 0.6) => mix([modal(f, [[1, 1, 0.09], [2.57, 0.3, 0.045], [4.1, 0.1, 0.02]], 0.11), v * 0.6], [noiseHit(0.008, 0.006, [['bp', 3200, 0.8]]), v * 0.25]);
export const bongo = (f, v = 0.6) => mix([modal(f, [[1, 1, 0.2], [1.59, 0.45, 0.11], [2.14, 0.25, 0.07]], 0.24, { glide: 0.14, glideT: 0.012 }), v * 0.6], [noiseHit(0.018, 0.013, [['bp', 2100, 0.8]]), v * 0.22]);
export const triangle = (v = 0.4) => modal(4180, [[1, 0.6, 1.1], [1.51, 0.5, 0.9], [2.33, 0.35, 0.7]], 1.1).map((s) => s * v * 0.2);
export const hat = (v = 0.4) => noiseHit(0.05, 0.04, [['hp', 7800]]).map((s) => s * v * 0.4);

// ==================== MESA DE MEZCLAS ====================
// loop: lo que se pasa del final (colas, reverb) vuelve al principio, asi que el bucle no tiene costura
export class Mixer {
  constructor(sec, { loop = false } = {}) {
    this.n = Math.round(sec * SR);
    this.loop = loop;
    [this.l, this.r, this.s] = [0, 0, 0].map(() => new Float32Array(this.n));
  }
  add(x, at, gain = 1, pan = 0, send = 0.15) {
    const a = ((pan + 1) * Math.PI) / 4, gl = Math.cos(a) * gain * 1.414, gr = Math.sin(a) * gain * 1.414;
    let o = Math.round(at * SR);
    if (this.loop) o = ((o % this.n) + this.n) % this.n;
    for (let i = 0; i < x.length; i++) {
      let k = o + i;
      if (k >= this.n) { if (!this.loop) break; k %= this.n; }
      if (k < 0) continue;
      this.l[k] += x[i] * gl; this.r[k] += x[i] * gr; this.s[k] += x[i] * gain * send;
    }
  }
  // Sala pequena de madera: 8 lineas de retardo cruzadas con agudos amortiguados
  reverb(sec = 0.9, wet = 1) {
    const D = [1031, 1327, 1523, 1801, 2053, 2311, 2621, 2903], lines = D.map((d) => new Float32Array(d)), lp = D.map(() => 0);
    const g = D.map((d) => 10 ** ((-3 * d) / (SR * sec))), pre = Math.round(0.011 * SR);
    for (let pass = this.loop ? 0 : 1; pass < 2; pass++) {
      for (let i = 0; i < this.n; i++) {
        const j = i - pre, x = j >= 0 ? this.s[j] : this.loop ? this.s[j + this.n] : 0;
        let sum = 0;
        const o = lines.map((ln, k) => { lp[k] += 0.42 * (ln[(i + pass * this.n) % D[k]] - lp[k]); sum += lp[k]; return lp[k]; });
        for (let k = 0; k < 8; k++) lines[k][(i + pass * this.n) % D[k]] = x * (k % 2 ? 1 : -1) * 0.5 + g[k] * (o[k] - sum / 4);
        if (pass) { this.l[i] += (o[0] + o[2] - o[4] + o[6]) * wet; this.r[i] += (o[1] - o[3] + o[5] + o[7]) * wet; }
      }
    }
    return this;
  }
}

// Volumen percibido aproximado (graves fuera, agudos algo arriba), solo donde hay sonido
export function loudness(chs) {
  const e = chs.map((c) => biquad(biquad(Float32Array.from(c), 'hp', 90, 0.6), 'hs', 1700, 0.7, 4)), W = Math.round(0.1 * SR), bl = [];
  for (let i = 0; i + W <= e[0].length; i += W) { let s = 0; for (const c of e) for (let k = i; k < i + W; k++) s += c[k] * c[k]; bl.push(s / W); }
  const top = Math.max(...bl, 1e-12), ok = bl.filter((b) => b > top * 0.01);
  return -0.7 + 10 * Math.log10(ok.reduce((a, b) => a + b, 0) / Math.max(1, ok.length) + 1e-12);
}
// Lleva la mezcla a un volumen dado y redondea los picos sin recortar
export function master(chs, lufs, ceil = 0.89) {
  const g = 10 ** ((lufs - loudness(chs)) / 20), k = 0.6 * ceil;
  for (const c of chs) for (let i = 0; i < c.length; i++) {
    const v = c[i] * g, a = Math.abs(v);
    c[i] = a <= k ? v : Math.sign(v) * (k + (ceil - k) * Math.tanh((a - k) / (ceil - k)));
  }
  return chs;
}

export function wav(chs) {
  const n = chs[0].length, c = chs.length, b = Buffer.alloc(44 + n * c * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * c * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(c, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * c * 2, 28); b.writeUInt16LE(c * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * c * 2, 40);
  for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(chs[k][i] * 32767 + rnd() - rnd()))), 44 + (i * c + k) * 2);
  return b;
}
