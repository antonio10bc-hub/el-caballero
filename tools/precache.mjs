// Lista de archivos que el service worker guarda para abrir sin conexion (sw.js, entre los
// marcadores PRECACHE). Se saca del disco para que no se olvide ninguno al anadir una imagen o un modulo.
//   node tools/precache.mjs --write   reescribe la lista de sw.js
// El test tests/precache.test.mjs falla si la lista de sw.js no coincide con el disco.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BEGIN = '// PRECACHE:BEGIN';
const END = '// PRECACHE:END';

const walk = (dir) =>
  existsSync(path.join(ROOT, dir))
    ? readdirSync(path.join(ROOT, dir)).flatMap((f) => {
        const rel = `${dir}/${f}`;
        return statSync(path.join(ROOT, rel)).isDirectory() ? walk(rel) : [rel];
      })
    : [];

export function precacheList() {
  const rootFiles = ['index.html', 'styles.css', 'manifest.json', ...readdirSync(ROOT).filter((f) => /\.png$/.test(f)).sort()];
  return [
    './',
    ...rootFiles,
    ...walk('css').filter((f) => f.endsWith('.css')).sort(),
    ...walk('js').filter((f) => f.endsWith('.js')).sort(),
    ...walk('assets').filter((f) => /\.(png|svg|webp)$/.test(f)).sort(),
    // La musica no: pesa y se guarda sola la primera vez que suena
    ...walk('assets').filter((f) => /sfx\.m4a$/.test(f)).sort(),
    ...walk('vendor').filter((f) => f.endsWith('.js')).sort(),
    ...walk('fonts').filter((f) => f.endsWith('.woff2')).sort(),
  ];
}

export function readSwList(swSource) {
  const a = swSource.indexOf(BEGIN);
  const b = swSource.indexOf(END);
  if (a < 0 || b < 0) throw new Error('sw.js sin marcadores PRECACHE');
  return [...swSource.slice(a, b).matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

export function writeSwList(swSource, list) {
  const a = swSource.indexOf(BEGIN);
  const b = swSource.indexOf(END);
  const body = list.map((f) => `  '${f}',`).join('\n');
  return `${swSource.slice(0, a)}${BEGIN}\n${body}\n  ${swSource.slice(b)}`;
}

if (process.argv.includes('--write')) {
  const swPath = path.join(ROOT, 'sw.js');
  writeFileSync(swPath, writeSwList(readFileSync(swPath, 'utf8'), precacheList()));
  console.log(`sw.js: ${precacheList().length} archivos en la copia sin conexion`);
}
