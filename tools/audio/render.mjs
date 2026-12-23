// Genera los sonidos del juego: node tools/audio/render.mjs [musica|sfx|nombre de pista]
// Necesita macOS (afconvert). Escribe assets/audio/*.m4a y js/audio-data.js.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SR, biquad, loudness, setSeed, wav } from './synth.mjs';
import { polish } from './ui-kit.mjs';
import { TRACKS } from './music.mjs';
import { SFX } from './sfx.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'assets/audio'), DATA = path.join(ROOT, 'js/audio-data.js');
const PAD = 0.12; // el bucle se guarda con un trozo de mas por cada lado: el corte nunca cae en el borde del archivo
const what = process.argv[2] || 'todo';
mkdirSync(OUT, { recursive: true });

function encode(name, chs, kbps) {
  const tmp = path.join(OUT, `${name}.wav`), file = path.join(OUT, `${name}.m4a`);
  writeFileSync(tmp, wav(chs));
  execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', String(kbps * 1000), '-q', '127', '-s', '2', tmp, file]);
  if (process.env.WAV) writeFileSync(path.join(process.env.WAV, `${name}.wav`), readFileSync(tmp));
  rmSync(tmp);
  console.log(`${name}: ${(chs[0].length / SR).toFixed(1)} s, ${Math.round(statSync(file).size / 1024)} KB, ${loudness(chs).toFixed(1)} LUFS`);
}

// Volumen de un efecto: el del tramo de 30 ms que mas suena, corregido como lo oye el oido
function level(x, db) {
  const e = biquad(biquad(Float32Array.from(x), 'hp', 150, 0.6), 'hs', 1700, 0.7, 4), W = Math.round(0.03 * SR);
  let sum = 0, top = 1e-12;
  for (let i = 0; i < e.length; i++) { sum += e[i] ** 2 - (i >= W ? e[i - W] ** 2 : 0); top = Math.max(top, sum / W); }
  const g = 10 ** (db / 20) / Math.sqrt(top);
  return x.map((v) => { const s = v * g, a = Math.abs(s); return a < 0.6 ? s : Math.sign(s) * (0.6 + 0.35 * Math.tanh((a - 0.6) / 0.35)); });
}

const old = existsSync(DATA) ? await import(DATA) : {};
const loops = { ...old.LOOPS };
for (const [name, make] of Object.entries(TRACKS)) {
  if (!['todo', 'musica', name].includes(what)) continue;
  const chs = make(), n = chs[0].length, p = Math.round(PAD * SR);
  loops[name] = +(n / SR).toFixed(5);
  encode(`music-${name}`, chs.map((c) => { const o = new Float32Array(n + 2 * p); for (let i = 0; i < o.length; i++) o[i] = c[(i - p + n) % n]; return o; }), 80);
}

let sprite = old.SPRITE;
if (['todo', 'sfx'].includes(what)) {
  // Todos los efectos seguidos en un archivo. El primer pitido marca el inicio: cada navegador
  // descodifica con un pequeno retraso distinto y asi el juego lo mide y lo descuenta.
  const GAP = 0.05, parts = [];
  let t = 0.3;
  sprite = {};
  for (const [name, [make, db]] of Object.entries(SFX)) {
    setSeed([...name].reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
    const x = level(polish(make()), db);
    sprite[name] = [+t.toFixed(4), +(x.length / SR).toFixed(4)];
    parts.push([x, Math.round(t * SR)]);
    t += x.length / SR + GAP;
  }
  const all = new Float32Array(Math.ceil((t + 0.1) * SR));
  for (let i = 0; i < 220; i++) all[Math.round(0.1 * SR) + i] = 0.8 * Math.sin((i / 220) * Math.PI * 20);
  for (const [x, o] of parts) all.set(x, o);
  encode('sfx', [all], 72);
}
const known = Object.fromEntries(Object.keys(TRACKS).filter((k) => loops[k]).map((k) => [k, loops[k]]));
writeFileSync(DATA, `// Generado por tools/audio/render.mjs: no editar a mano.
export const LOOP_PAD = ${PAD};
// Pistas: segundos que dura el bucle
export const LOOPS = ${JSON.stringify(known, null, 2)};
// Efectos dentro de sfx.m4a: [inicio, duracion]. El pitido de referencia esta en SPRITE_MARK
export const SPRITE_MARK = 0.1;
export const SPRITE = ${JSON.stringify(sprite || {}, null, 2).replace(/\[\s+([\d.]+),\s+([\d.]+)\s+\]/g, '[$1, $2]')};
`);
