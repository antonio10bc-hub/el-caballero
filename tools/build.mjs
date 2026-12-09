// Paso de build en Vercel:
// 1. Escribe version.json con el commit desplegado (el juego y el simulador lo consultan para cargar solos la version nueva).
// 2. Minifica en el sitio js/**/*.js y styles.css con esbuild (sin empaquetar: los modulos siguen igual).
//    esbuild llega con npx (sin node_modules en la web publicada); si falla, se sirve el codigo tal cual.
import { writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const version = process.env.VERCEL_GIT_COMMIT_SHA || `local-${Date.now()}`;
writeFileSync('version.json', JSON.stringify({ version, builtAt: new Date().toISOString() }) + '\n');
console.log(`version.json -> ${version}`);

// Solo en el despliegue (o con --minify): en local se trabaja con el codigo legible
if (!process.env.VERCEL && !process.argv.includes('--minify')) process.exit(0);

const walk = (dir) =>
  readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

const files = [...walk('js').filter((f) => f.endsWith('.js')), 'styles.css'];
const size = () => files.reduce((n, f) => n + readFileSync(f).length, 0);
const before = size();
try {
  execFileSync(
    'npx',
    ['--yes', 'esbuild@0.25.12', ...files, '--minify', '--legal-comments=none', '--outdir=.', '--outbase=.', '--allow-overwrite', '--log-level=warning'],
    { stdio: 'inherit' }
  );
  console.log(`minificado: ${files.length} archivos, ${Math.round(before / 1024)} KB -> ${Math.round(size() / 1024)} KB`);
} catch (err) {
  console.log('No se pudo minificar: se sirve sin minificar', err.message);
}
