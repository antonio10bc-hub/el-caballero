// Aviso de version nueva: en cada despliegue Vercel genera version.json (tools/write-version.mjs).
// Se consulta al abrir, al volver a la pestana y cada minuto; si cambia, avisa una sola vez.
// En local no existe version.json y no hace nada.
const CHECK_MS = 60000;

export function watchForNewVersion(onNewVersion) {
  let current = null;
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
