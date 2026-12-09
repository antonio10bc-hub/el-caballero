// Paso de build en Vercel: escribe version.json con el commit desplegado.
// El juego y el simulador lo consultan para cargar solos la version nueva.
import { writeFileSync } from 'node:fs';

const version = process.env.VERCEL_GIT_COMMIT_SHA || `local-${Date.now()}`;
writeFileSync('version.json', JSON.stringify({ version, builtAt: new Date().toISOString() }) + '\n');
console.log(`version.json -> ${version}`);
