// Utilidades de pantalla: vistas, toasts, ajustes, musica, version nueva y repintado de la vista actual.
import { sound } from '../audio.js';
import { buildHowTo, showHowToPage } from '../howto.js';
import { watchForNewVersion } from '../version.js';
import { reportToSim, SIM_SLOT } from '../core/sim.js';
import { clearTimeout, realSetTimeout, scheduleSpeedSync } from '../core/speed.js';
import { appState, els, maxDieValue, tileKindIcon, ui } from '../core/state.js';
import { saveRoomSnapshot, saveSession } from '../net/connection.js';
import { renderBoard, updateTileSizing } from './board.js';
import { closeOptionMenu, renderLobby } from './lobby.js';
import { hideRouletteScreen, renderBriefing } from './opening.js';
import { updateLobbyPeanaSizing } from './peana3d.js';
import { peekBackBtn } from './turnStage.js';

// ==================== IDENTIDAD Y UTILIDADES ====================
export function tryLockLandscape() {
  if (screen.orientation && typeof screen.orientation.lock === 'function') {
    screen.orientation.lock('landscape').catch(() => {});
  }
}

function setBadgeState(el, on) {
  if (!el) return;
  el.textContent = on ? 'ON' : 'OFF';
  el.className = `settings-badge ${on ? 'settings-badge-on' : 'settings-badge-off'}`;
}

export function renderAudioBadges() {
  const muted = sound.masterMuted;
  setBadgeState(els.musicStatusBadge, !muted && sound.isMusicOn());
  setBadgeState(els.sfxStatusBadge, !muted && sound.isSfxOn());
  setBadgeState(els.vibrationStatusBadge, sound.vibrationOn);
}

// Amortigua la musica ("detras de una puerta") cuando hay una ventana de ajustes o ayuda encima
export function syncMusicMuffled() {
  const installEl = document.getElementById('install-prompt');
  const modalOpen = Boolean(
    !els.settingsMenu.hidden ||
      !els.howto.hidden ||
      !els.bagInfo.hidden ||
      (installEl && !installEl.hidden)
  );
  sound.setMusicMuffled(modalOpen);
}

// Regla de mesa multipantalla:
// - En Inicio suena en cada movil.
// - Dentro de sala (Lobby, Briefing, Partida, Final) suena solo en el movil del anfitrion.
export function syncMusicState() {
  const view = appState.view;
  if (view === 'home') {
    sound.setMusicTrack('home');
    syncMusicMuffled();
    return;
  }
  if (!appState.isHost) {
    sound.setMusicTrack(null);
    return;
  }
  if (view === 'lobby') {
    sound.setMusicTrack('lobby');
  } else if (view === 'board') {
    const room = appState.room;
    if (room.turnState === 'briefing') {
      sound.setMusicTrack('briefing');
    } else if (room.turnState === 'finished') {
      sound.setMusicTrack('gameover');
    } else {
      const active = (room.players || []).filter((p) => !p.spectator);
      const alive = active.filter((p) => p.lives > 0 && !p.out);
      const inTension =
        active.length >= 2 && (alive.length <= 2 || alive.some((p) => p.lives === 1));
      sound.setMusicTrack(inTension ? 'board_tension' : 'board');
    }
  } else {
    sound.setMusicTrack(null);
  }
  syncMusicMuffled();
}
let toastTimer = null;

// ==================== UTILIDADES UI ====================
export function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('toast-visible');
  clearTimeout(toastTimer);
  toastTimer = realSetTimeout(() => {
    els.toast.classList.remove('toast-visible');
  }, 2400);
}

export function setHomeError(msg) {
  if (!msg) {
    els.homeError.hidden = true;
    els.homeError.textContent = '';
  } else {
    els.homeError.hidden = false;
    els.homeError.textContent = msg;
    sound.playError();
  }
}

// Version nueva desplegada: se recarga en cuanto no molesta (inicio o lobby).
// Al recargar se vuelve solo a la misma sala, asi que nadie pierde su sitio.
let newVersionPending = false;

function reloadIfNewVersion() {
  if (!newVersionPending || appState.view === 'board') return false;
  saveSession();
  if (appState.isHost && appState.room) saveRoomSnapshot();
  window.location.reload();
  return true;
}

export function startVersionWatch() {
  // En el simulador manda la mesa entera (sim.html recarga todos los moviles a la vez)
  if (SIM_SLOT) return;
  watchForNewVersion(() => {
    newVersionPending = true;
    if (!reloadIfNewVersion()) showToast('Hay una versión nueva: se cargará al terminar la partida');
  });
}

// Prueba: el movil que tiene el caballo en ese momento pone el fondo salmon (clase en <html>)
export function setKnightHere(on) {
  document.documentElement.classList.toggle('knight-here', Boolean(on) && appState.view === 'board');
}

export function switchView(viewName) {
  closeOptionMenu();
  if (viewName !== 'board') {
    hideRouletteScreen(true);
    setKnightHere(false);
    ui.peekMyTiles = false;
    if (peekBackBtn) peekBackBtn.hidden = true;
  }
  appState.view = viewName;
  if (viewName !== 'board' && reloadIfNewVersion()) return;
  ui.isEditingMyName = false;
  closeSettingsMenu();
  Object.entries(els.views).forEach(([key, node]) => {
    node.classList.toggle('view-active', key === viewName);
  });
  if (viewName === 'board') {
    requestAnimationFrame(updateTileSizing);
  } else if (viewName === 'lobby') {
    requestAnimationFrame(updateLobbyPeanaSizing);
  }
  syncMusicState();
}

function setSettingsExpanded(open) {
  const val = String(Boolean(open));
  els.btnSettings?.setAttribute('aria-expanded', val);
  els.btnSettingsHome?.setAttribute('aria-expanded', val);
  els.btnSettingsLobby?.setAttribute('aria-expanded', val);
}

export function openSettingsMenu() {
  sound.unlock();
  if (!els.settingsMenu.hidden) {
    closeSettingsMenu(true);
    return;
  }
  renderAudioBadges();
  if (els.lobbyExitBlock) els.lobbyExitBlock.hidden = appState.view !== 'board';
  els.lobbyConfirmBox.hidden = true;
  els.settingsMenu.hidden = false;
  setSettingsExpanded(true);
  sound.playModalOpen();
  syncMusicMuffled();
}

export function closeSettingsMenu(withSound = false) {
  const wasOpen = !els.settingsMenu.hidden;
  els.settingsMenu.hidden = true;
  els.lobbyConfirmBox.hidden = true;
  setSettingsExpanded(false);
  if (wasOpen && withSound) sound.playModalClose();
  syncMusicMuffled();
}

// ==================== RENDERIZADO ====================
export function renderCurrentView() {
  if (appState.view === 'lobby') renderLobby();
  if (appState.view === 'board') renderBoard();
  renderBriefing();
  syncMusicState();
  scheduleSpeedSync();
  reportToSim();
}

// Resumen: puesto, fichas lanzadas, vidas quitadas y eliminaciones de cada jugador
// ==================== AYUDA VISUAL: COMO SE JUEGA, BOLSA Y ANILLO DEL LOBBY ====================

export function openHowTo() {
  buildHowTo(els, { maxDieValue: maxDieValue(), tileKindIcon });
  closeSettingsMenu();
  showHowToPage(els, 0);
  els.howto.hidden = false;
  syncMusicMuffled();
}
