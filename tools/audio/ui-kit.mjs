// Sonidos de interfaz comunes a El Caballero y Cubilete: toques cortos de madera y burbuja,
// afinados entre si. Cada receta: [funcion que devuelve la onda, volumen en dB].
import { SR, biquad, block, glock, hz, marimba, mix, modal, noiseHit, rnd } from './synth.mjs';

const TAU = Math.PI * 2;
// Tono que se desliza de una nota a otra: burbujas, muelles, silbidos
export const slide = (f0, f1, dur, { attack = 0.004, h2 = 0.12, curve = 1, wob = 0, wobHz = 0 } = {}) => {
  const x = new Float32Array(Math.ceil(dur * SR));
  let ph = 0;
  for (let i = 0; i < x.length; i++) {
    const k = i / x.length, t = i / SR;
    ph += (TAU * f0 * (f1 / f0) ** (k ** curve) * (1 + wob * Math.sin(TAU * wobHz * t) * (1 - k))) / SR;
    x[i] = (Math.sin(ph) + h2 * Math.sin(2 * ph)) * Math.min(1, t / attack) * (1 - k) ** 1.6;
  }
  return x;
};
// Soplo que barre de grave a agudo (o al reves)
export const whoosh = (dur, f0, f1, { q = 1.1, peak = 0.45 } = {}) => {
  const x = new Float32Array(Math.ceil(dur * SR));
  let lo = 0, band = 0;
  for (let i = 0; i < x.length; i++) {
    const k = i / x.length, f = 2 * Math.sin((Math.PI * f0 * (f1 / f0) ** k) / SR);
    lo += f * band; band += f * (rnd() * 2 - 1 - lo - band / q);
    x[i] = band * Math.sin(Math.PI * k ** (Math.log(0.5) / Math.log(peak))) ** 2;
  }
  return x;
};
export const paper = (dur, bright = 1) => { const x = mix([whoosh(dur, 1500 * bright, 4200 * bright, { q: 0.7, peak: 0.3 }), 1]); for (let i = 0; i < x.length; i++) x[i] *= 0.55 + 0.45 * Math.sin(i / 97) * Math.sin(i / 61); return x; };
export const notes = (inst, list, gap, v = 0.75, gain = 1) => mix(...list.map((n, i) => [inst(n, 0.4, v), gain, i * gap]));

// Tecla de madera: chasquido seco + cuerpo corto + una burbuja muy leve que le da "gomita"
const tap = (n, soft = 1) => { const f = hz(n); return mix([noiseHit(0.006, 0.004, [['bp', 3600, 0.8]]), 0.55 * soft], [modal(f, [[1, 1, 0.055], [2.71, 0.38, 0.026], [5.1, 0.14, 0.012]], 0.07), 0.6], [slide(f * 0.92, f * 1.28, 0.04), 0.28]); };

export const UI = {
  tap1: [() => tap('A5'), -21], tap2: [() => tap('B5'), -21], tap3: [() => tap('G5'), -21],
  key1: [() => tap('E6', 1.4), -26], key2: [() => tap('F#6', 1.4), -26],
  confirm: [() => mix([tap('E5'), 0.8], [marimba('G5', 0.2, 0.8), 0.6, 0.012], [marimba('C6', 0.3, 0.9), 0.75, 0.085], [glock('G6', 0.3, 0.5), 0.4, 0.085]), -18],
  back: [() => mix([tap('E5'), 0.7], [marimba('E5', 0.15, 0.6), 0.6, 0.008], [marimba('A4', 0.2, 0.6), 0.65, 0.07]), -20],
  on: [() => mix([tap('G5'), 0.9], [slide(620, 1180, 0.07), 0.35, 0.01], [glock('E6', 0.2, 0.5), 0.5, 0.05]), -20],
  off: [() => mix([tap('E5'), 0.9], [slide(880, 470, 0.08), 0.4, 0.01]), -20],
  open: [() => mix([whoosh(0.16, 700, 2600), 0.5], [slide(480, 900, 0.09), 0.45, 0.02], [marimba('E5', 0.2, 0.5), 0.35, 0.07]), -22],
  close: [() => mix([whoosh(0.14, 2300, 700), 0.5], [slide(820, 430, 0.09), 0.45, 0.01]), -22],
  page: [() => mix([paper(0.17), 1], [block(980, 0.4), 0.4, 0.1]), -22],
  select: [() => mix([tap('C6'), 0.8], [marimba('E5', 0.15, 0.8), 0.6, 0.004], [marimba('B5', 0.2, 0.8), 0.6, 0.055]), -19],
  error: [() => mix([block(330, 0.9), 1], [block(262, 0.9), 1, 0.11], [modal(165, [[1, 0.5, 0.18]], 0.2), 0.5, 0.11]), -17],
  toast: [() => mix([glock('G5', 0.4, 0.6), 0.8], [glock('D6', 0.4, 0.5), 0.6, 0.07]), -21],
  pick: [() => mix([tap('C5'), 0.7], [slide(420, 860, 0.09), 0.5]), -20],
  drop: [() => mix([block(520, 0.9), 0.9], [marimba('C5', 0.2, 0.7), 0.5], [slide(520, 330, 0.07), 0.3]), -18],
};
// Notas sueltas que el juego afina al vuelo (melodias de los animales, dado, ruleta...)
export const NOTES = {
  marimba72: [() => marimba('C5', 1, 0.85), -17], marimba84: [() => marimba('C6', 1, 0.85), -17],
  glock84: [() => glock('C6', 1, 0.7), -19], glock96: [() => glock('C7', 1, 0.7), -20],
};
// Limpieza de graves y brillo final, comun a todos
export const polish = (x) => biquad(biquad(x, 'hp', 60), 'hs', 6500, 0.7, 1);
