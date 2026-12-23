// Arreglista: convierte acordes y melodias escritas a mano en una pista en bucle.
import * as S from './synth.mjs';

const Q = { maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], 7: [0, 4, 7, 10], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9], '7sus4': [0, 5, 7, 10], 9: [0, 4, 10, 14] };
export function chord(name) {
  const m = /^([A-G][#b]?)(.+)$/.exec(name), root = S.midi(`${m[1]}3`) % 12;
  return { root, tones: Q[m[2]].map((i) => (root + i) % 12) };
}
// Voces del acorde juntas alrededor de un centro: los cambios se mueven poco, como en un teclado
export const voicing = (c, center) => c.tones.map((t) => { let n = t; while (n < center - 6) n += 12; return n; }).sort((a, b) => a - b);

export function track({ bpm, swing = 0.5, chords, seed = 7, reverb = 0.95, lufs = -18 }, play) {
  S.setSeed(seed);
  const bars = chords.length, spb = 60 / bpm, mx = new S.Mixer(bars * 4 * spb, { loop: true });
  // Pulsos a segundos: las corcheas a contratiempo se retrasan con el swing
  const sec = (b) => { const w = Math.floor(b), f = b - w; return (w + (f < 0.5 ? f * 2 * swing : swing + (f - 0.5) * 2 * (1 - swing))) * spb; };
  const human = () => (S.rnd() - 0.5) * 0.009;
  const at = (b) => sec(b) + human();
  const vel = (v) => v * (0.9 + S.rnd() * 0.2);
  // Un compas puede llevar dos acordes: 'Em7 A7'
  const harm = chords.map((c) => c.split(' ').map(chord));
  const chordAt = (bar, beat) => { const h = harm[((bar % bars) + bars) % bars]; return h[h.length > 1 && beat >= 2 ? 1 : 0]; };
  const api = {
    S, bars, spb, chordAt, vel,
    hit: (x, b, gain = 1, pan = 0, send = 0.15) => mx.add(x, at(b), gain, pan, send),
    note: (inst, n, b, len, v, gain = 1, pan = 0, send = 0.2) => mx.add(inst(n, Math.max(0.05, sec(b + len) - sec(b)) * 0.93, vel(v)), at(b), gain, pan, send),
    // Melodia: un texto por compas, 'NOTA duracion' en pulsos; r = silencio
    melody(inst, from, lines, { v = 0.7, gain = 1, pan = 0, send = 0.28, up = 0 } = {}) {
      lines.forEach((line, i) => {
        const p = line.trim().split(/\s+/);
        let b = (from + i) * 4;
        const total = p.reduce((a, x, k) => a + (k % 2 ? +x : 0), 0);
        if (total !== 4) throw new Error(`Compas de ${total} pulsos: ${line}`);
        for (let k = 0; k < p.length; k += 2) { if (p[k] !== 'r') api.note(inst, S.midi(p[k]) + up, b, +p[k + 1], v, gain, pan, send); b += +p[k + 1]; }
      });
    },
    // Acorde repetido en ciertos pulsos de cada compas
    comp(inst, beats, { center = 62, len = 0.4, v = 0.55, gain = 1, pan = 0, send = 0.2, roll = 0.008, from = 0, to = bars } = {}) {
      for (let bar = from; bar < to; bar++) beats.forEach((bt, k) => voicing(chordAt(bar, bt), center).forEach((n, i, all) => mx.add(inst(n, len * spb, vel(v)), at(bar * 4 + bt) + (k % 2 ? all.length - 1 - i : i) * roll, gain, pan + (i - 1.5) * 0.06, send)));
    },
    // Bajo: [pulso, grado (r raiz, 5 quinta, 8 octava, a = paso hacia el siguiente acorde), duracion]
    bassline(pattern, { v = 0.8, gain = 1, low = 33, from = 0, to = bars } = {}) {
      for (let bar = from; bar < to; bar++) for (const [bt, deg, len] of pattern) {
        const c = chordAt(bar, bt), base = (r) => { let n = r; while (n < low) n += 12; return n; };
        let n = base(c.root);
        if (deg === '5') n += c.tones.includes((c.root + 7) % 12) ? 7 : 6;
        if (deg === '8') n += 12;
        if (deg === 'a') { const next = base(chordAt(bar + 1, 0).root); n = next + (n > next ? 2 : -1); if (!chordAt(bar + 1, 0).tones.includes(n % 12) && n < next) n = next - 1; }
        api.note(S.bass, n, bar * 4 + bt, len, v, gain, 0, 0.04);
      }
    },
    groove(fn, beats, { gain = 1, pan = 0, send = 0.1, every = 1, from = 0, to = bars, on = 0 } = {}) {
      for (let bar = from; bar < to; bar++) if (bar % every === on) beats.forEach((b) => { const [bt, v] = Array.isArray(b) ? b : [b, 0.6]; mx.add(fn(vel(v)), at(bar * 4 + bt), gain, pan, send); });
    },
  };
  play(api);
  mx.reverb(reverb);
  for (const c of [mx.l, mx.r]) { S.biquad(c, 'hp', 38); S.biquad(c, 'hs', 5000, 0.7, 1.5); }
  return S.master([mx.l, mx.r], lufs);
}
