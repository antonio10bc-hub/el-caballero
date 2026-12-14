// Compartir sala: enlace que mete directamente en la sala (?sala=CODIGO, lo lee init() en app.js).
// En el movil abre el menu de compartir del sistema (WhatsApp, etc.); si no hay, copia el enlace.
import { showToast } from './shell.js';

export function roomShareUrl(code) {
  const url = new URL(window.location.pathname, window.location.origin);
  url.searchParams.set('sala', code);
  return url.href;
}

// Copia sin la API del portapapeles (navegadores viejos o sin permiso)
function copyWithTextarea(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch (_) {
    ok = false;
  }
  ta.remove();
  return ok;
}

export async function shareRoomLink(code) {
  if (!code) return;
  const url = roomShareUrl(code);
  const text = `¡Únete a mi partida de El Caballero! Sala ${code}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: 'El Caballero', text, url });
      return;
    } catch (err) {
      // Cerrar el menu sin elegir nada no es un error; si falla de verdad, se copia el enlace
      if (err?.name === 'AbortError') return;
    }
  }
  let copied = false;
  try {
    await navigator.clipboard.writeText(url);
    copied = true;
  } catch (_) {
    copied = copyWithTextarea(url);
  }
  showToast(copied ? 'Enlace copiado: pégalo en WhatsApp' : `Comparte este enlace: ${url}`);
}
