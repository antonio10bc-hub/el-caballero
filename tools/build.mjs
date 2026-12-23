// Paso de build en Vercel:
// 1. Escribe version.json con el commit desplegado (el juego y el simulador lo consultan para cargar solos la version nueva).
// 2. sw.js: nombre de la copia sin conexion con el commit (cada despliegue guarda una copia nueva y borra
//    la anterior, sin subir el numero a mano) y lista de archivos sacada del disco (tools/precache.mjs).
// 3. Con esbuild: une los estilos de css/ en styles.css y los modulos de js/ en js/app.js (una descarga de
//    cada, en vez de unas cincuenta) y los minifica. esbuild llega con npx; si falla, se sirve el codigo tal cual.
import { writeFileSync, readFileSync, readdirSync, statSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { precacheList, writeSwList } from './precache.mjs';

const version = process.env.VERCEL_GIT_COMMIT_SHA || `local-${Date.now()}`;
writeFileSync('version.json', JSON.stringify({ version, builtAt: new Date().toISOString() }) + '\n');
console.log(`version.json -> ${version}`);

// Solo en el despliegue (o con --minify): en local se trabaja con el codigo legible
if (!process.env.VERCEL && !process.argv.includes('--minify')) process.exit(0);

// El codigo sabe con que commit se publico (js/version.js lo compara con version.json)
writeFileSync('js/buildVersion.js', `export const BUILD_VERSION = ${JSON.stringify(String(version))};\n`);

const ESBUILD = 'esbuild@0.25.12';
const esbuild = (args) => execFileSync('npx', ['--yes', ESBUILD, ...args, '--log-level=warning'], { stdio: 'inherit' });

// Estilos: styles.css importa los archivos de css/ por capas; se juntan en uno
let cssBundled = false;
if (/@import/.test(readFileSync('styles.css', 'utf8'))) {
  try {
    esbuild(['styles.css', '--bundle', '--outfile=styles.css', '--allow-overwrite', '--external:*.woff2', '--external:*.png', '--external:*.svg']);
    // Las rutas externas se copian tal cual: las de css/ (../fonts/...) pasan a ser relativas a la raiz
    const bundled = readFileSync('styles.css', 'utf8').replace(/url\((['"]?)\.\.\//g, 'url($1');
    if (/url\((['"]?)\.\.\//.test(bundled)) throw new Error('quedan rutas ../ en styles.css');
    writeFileSync('styles.css', bundled);
    cssBundled = true;
    console.log('styles.css: estilos de css/ unidos en un archivo');
  } catch (err) {
    console.log('No se pudieron unir los estilos: se sirven por separado', err.message);
  }
}

const walk = (dir) =>
  readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

// Modulos: index.html solo carga js/app.js; con todo dentro, los demas ya no hacen falta
try {
  const all = walk('js').filter((f) => f.endsWith('.js'));
  esbuild(['js/app.js', '--bundle', '--format=esm', '--target=es2022', '--outfile=js/app.bundle.tmp', '--allow-overwrite']);
  writeFileSync('js/app.js', readFileSync('js/app.bundle.tmp'));
  rmSync('js/app.bundle.tmp');
  all.filter((f) => path.normalize(f) !== path.normalize('js/app.js')).forEach((f) => rmSync(f));
  console.log(`js/app.js: ${all.length} modulos unidos en un archivo`);
} catch (err) {
  console.log('No se pudieron unir los modulos: se sirven por separado', err.message);
}

const files = [...walk('js').filter((f) => f.endsWith('.js')), 'styles.css'];
const size = () => files.reduce((n, f) => n + readFileSync(f).length, 0);
const before = size();
try {
  esbuild([...files, '--minify', '--legal-comments=none', '--outdir=.', '--outbase=.', '--allow-overwrite']);
  console.log(`minificado: ${files.length} archivos, ${Math.round(before / 1024)} KB -> ${Math.round(size() / 1024)} KB`);
} catch (err) {
  console.log('No se pudo minificar: se sirve sin minificar', err.message);
}

// Service worker: copia con el nombre del commit y lista de archivos al dia
const cacheName = `ec-${String(version).replace(/[^a-z0-9-]/gi, '').slice(0, 12)}`;
let sw = readFileSync('sw.js', 'utf8').replace(/const CACHE = '[^']*';/, `const CACHE = '${cacheName}';`);
// Con los estilos unidos, las partes de css/ ya no hacen falta sin conexion
const list = precacheList().filter((f) => !(cssBundled && f.startsWith('css/')));
sw = writeSwList(sw, list);
writeFileSync('sw.js', sw);
console.log(`sw.js -> ${cacheName}, ${list.length} archivos`);
