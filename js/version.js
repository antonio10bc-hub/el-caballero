// Aviso de version nueva: en cada despliegue Vercel genera version.json (tools/write-version.mjs).
// Se consulta al abrir, al volver a la pestana y cada minuto; si no coincide con el codigo cargado, avisa una sola vez.
// En local no existe version.json y no hace nada.
import { BUILD_VERSION } from './buildVersion.js';

const CHECK_MS = 60000;

export function watchForNewVersion(onNewVersion) {
  // Con el commit grabado en el codigo, un movil que arranca con codigo viejo (cache) se entera en la
  // primera consulta; en local ('dev') se toma como actual la primera version que se vea.
  let current = BUILD_VERSION !== 'dev' ? BUILD_VERSION : null;
  let notified = false;

  const check = async () => {
    if (notified) return;
    try {
      const r = await fetch(`version.json?_=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) return;
      const { version } = await r.json();
      if (!version) return;
      if (current === null) current = version;
      else if (version !== current) {
        notified = true;
        onNewVersion(version);
      }
    } catch (_) {
      // Sin red o sin version.json: se vuelve a mirar mas tarde
    }
  };

  check();
  setInterval(check, CHECK_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
}
