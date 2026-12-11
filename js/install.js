// App instalable: service worker (abre sin conexion) y, la primera vez, aviso para instalar la app
const INSTALL_ASKED_KEY = 'ec_install_asked';
let deferredInstall = null;

export function setupInstallable({ isSim, getView, sound, onModalChange }) {
  if (isSim) return;
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (standalone || localStorage.getItem(INSTALL_ASKED_KEY)) return;
  const prompt = document.getElementById('install-prompt');
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const show = (ios) => {
    if (localStorage.getItem(INSTALL_ASKED_KEY) || getView() !== 'home') return;
    localStorage.setItem(INSTALL_ASKED_KEY, '1');
    document.getElementById('install-ios').hidden = !ios;
    document.getElementById('btn-install-yes').hidden = ios;
    document.getElementById('btn-install-no').textContent = ios ? 'Entendido' : 'Ahora no';
    prompt.hidden = false;
    sound.playModalOpen();
    onModalChange?.();
  };
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstall = e;
    window.setTimeout(() => show(false), 1200);
  });
  if (isIOS) window.setTimeout(() => show(true), 1500);
  document.getElementById('btn-install-yes').addEventListener('click', async () => {
    sound.playConfirm();
    prompt.hidden = true;
    onModalChange?.();
    if (!deferredInstall) return;
    deferredInstall.prompt();
    try {
      await deferredInstall.userChoice;
    } catch (_) {
      // Ignorar
    }
    deferredInstall = null;
  });
  document.getElementById('btn-install-no').addEventListener('click', () => {
    sound.playModalClose();
    prompt.hidden = true;
    onModalChange?.();
  });
  prompt.addEventListener('click', (e) => {
    if (e.target === prompt) {
      sound.playModalClose();
      prompt.hidden = true;
      onModalChange?.();
    }
  });
}
