// Entrada de la app: enlaza los botones y eventos de usuario, el puente del simulador (sim.html) y arranca (init).
// El resto vive en modulos: core/ (estado, velocidad, temporizadores), net/ (conexion, presencia, protocolo),
// host/ (logica del anfitrion) y ui/ (pantallas y animaciones).
import { shareRoomLink } from './ui/share.js';
import * as rules from './rules.js';
import { sound } from './audio.js';
import { bindHowTo, renderBagInfo } from './howto.js';
import { setupInstallable } from './install.js';
import { loadMqtt } from './network.js';
import { buildTrack, cleanRoomCodeInput, isValidRoomCode, TILE_KINDS } from './rules.js';
import { initUiIcons } from './ui/icons.js';
import { postToSim, reportToSim, SIM_SLOT, URL_PARAMS } from './core/sim.js';
import { clearAllGameTimers, realSetTimeout, setTimeout } from './core/speed.js';
import { appState, countTileKindsOnBoard, els, myClientId, network, tileKindIcon, ui } from './core/state.js';
import { stopTurnTimers } from './core/timers.js';
import { createRoom, joinRoom, leaveRoom, resumeSavedSession } from './net/connection.js';
import { returnToLobby, setGameSpeed, startGameFromLobby, startNewRoundAsHost } from './host/room.js';
import { hostHandleDrawnOk, hostHandleDrawTile, hostHandleRollDice, hostSync } from './host/turn.js';
import { placeReceivedTile, renderBoard, updateTileSizing } from './ui/board.js';
import { closeOptionMenu, openOptionMenu, optionMenuEl } from './ui/lobby.js';
import { resume3DLoop, start3DLoop, updateLobbyPeanaSizing } from './ui/peana3d.js';
import { closeReactMenu, openReactMenu, reactMenu } from './ui/reactions.js';
import {
  closeSettingsMenu,
  openHowTo,
  openSettingsMenu,
  renderAudioBadges,
  renderCurrentView,
  setHomeError,
  startVersionWatch,
  syncMusicMuffled,
  syncMusicState,
  tryLockLandscape,
} from './ui/shell.js';

// ==================== PUENTE DEL SIMULADOR (sim.html) ====================
function setSoundMuted(muted) {
  sound.setMasterMuted(muted);
  renderAudioBadges();
}

// Solo simulador: termina la partida al momento para ver la pantalla final
function debugFinishGame(winnerIndex) {
  const room = appState.room;
  if (!room || room.phase !== 'playing') return;
  // Corta todo lo pendiente del turno (pasos del caballo, pisotones, ruleta...) para que no siga la partida
  clearAllGameTimers();
  stopTurnTimers();
  const players = room.players.filter((p) => !p.spectator);
  const winner = players[Math.min(winnerIndex, players.length - 1)];
  if (!winner) return;
  room.stats = room.stats || {};
  room.outOrder = [];
  players.forEach((p) => {
    const st = (room.stats[p.id] = room.stats[p.id] || { sent: 0, dmg: 0, kills: 0, bombs: 0 });
    if (!st.sent) Object.assign(st, { sent: 1 + Math.floor(Math.random() * 5), dmg: Math.floor(Math.random() * 4), kills: Math.floor(Math.random() * 2), bombs: Math.floor(Math.random() * 2) });
    if (p.id !== winner.id) {
      p.lives = 0;
      p.out = true;
      room.outOrder.push(p.id);
    }
  });
  room.turnState = 'finished';
  room.endedAt = Date.now();
  room.winnerId = winner.id;
  hostSync();
}

function bindSimBridge(resumed = false) {
  if (!SIM_SLOT) return;
  // Gancho para pruebas automaticas del simulador
  window.__ec = { appState, TILE_KINDS, buildTrack, sound, leaveRoom, myClientId };
  if (URL_PARAMS.get('mute') === '1') setSoundMuted(true);
  if (URL_PARAMS.has('music')) sound.setMusic(URL_PARAMS.get('music') !== '0');
  if (URL_PARAMS.has('sfx')) sound.setSfx(URL_PARAMS.get('sfx') !== '0');
  renderAudioBadges();

  // Si se toca en cualquier movil del simulador, avisamos al padre para desbloquear el audio del anfitrion
  const notifyGesture = () => postToSim({ type: 'gesture' });
  window.addEventListener('pointerdown', notifyGesture, { passive: true, capture: true });

  window.addEventListener('message', (e) => {
    const msg = e.data;
    if (!msg || msg.source !== 'ec-sim-parent') return;
    if (msg.type === 'start' && appState.isHost && appState.room?.phase === 'lobby') startGameFromLobby();
    if (msg.type === 'speed' && appState.room) setGameSpeed(msg.speed);
    if (msg.type === 'mute') setSoundMuted(Boolean(msg.muted));
    if (msg.type === 'audio') {
      if (typeof msg.music === 'boolean') sound.setMusic(msg.music);
      if (typeof msg.sfx === 'boolean') sound.setSfx(msg.sfx);
      renderAudioBadges();
      syncMusicState();
    }
    if (msg.type === 'unlock-audio') {
      sound.unlock();
      syncMusicState();
    }
    if (msg.type === 'debug-win' && appState.isHost) debugFinishGame(msg.winnerIndex || 0);
  });
  realSetTimeout(() => {
    if (resumed) return reportToSim();
    if (URL_PARAMS.get('autocreate') === '1') createRoom();
    const code = cleanRoomCodeInput(URL_PARAMS.get('join'));
    if (isValidRoomCode(code)) {
      els.inputCode.value = code;
      joinRoom();
    }
    reportToSim();
  }, 50);
}

// ==================== EVENTOS DE USUARIO ====================
function bindEvents() {
  els.btnForceLandscape.addEventListener('click', () => {
    sound.unlock();
    sound.playConfirm();
    tryLockLandscape();
    document.body.classList.add('rotate-bypassed');
    resume3DLoop();
    requestAnimationFrame(updateTileSizing);
  });

  // Tocar la peana de Inicio da un toque amistoso con su voz amortiguada
  els.homeCanvas.addEventListener('click', () => {
    sound.unlock();
    sound.playAnimalVote(appState.preferredAnimal);
  });

  els.btnCreate.addEventListener('click', createRoom);
  els.btnJoin.addEventListener('click', joinRoom);
  let lastCodeVal = '';
  els.inputCode.addEventListener('input', () => {
    const clean = cleanRoomCodeInput(els.inputCode.value);
    els.inputCode.value = clean;
    if (clean !== lastCodeVal) {
      sound.unlock();
      sound.playKeyTick();
      lastCodeVal = clean;
    }
    setHomeError('');
  });
  els.inputCode.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') joinRoom();
  });

  els.btnLobbyLeave.addEventListener('click', () => {
    sound.playBack();
    leaveRoom();
  });

  // Como se juega (inicio y ajustes) e info de la bolsa
  els.btnHowtoHome.addEventListener('click', () => {
    sound.unlock();
    sound.playModalOpen();
    openHowTo();
  });
  const closeHowTo = () => {
    if (els.howto.hidden) return;
    sound.playModalClose();
    els.howto.hidden = true;
    syncMusicMuffled();
  };
  els.btnHowtoClose.addEventListener('click', closeHowTo);
  els.howto.addEventListener('click', (e) => {
    if (e.target === els.howto) closeHowTo();
  });
  bindHowTo(els, sound, { onClose: syncMusicMuffled });

  els.btnShareRoom.addEventListener('click', () => {
    sound.playClick();
    shareRoomLink(appState.roomCode);
  });

  els.btnBagInfo.addEventListener('click', (e) => {
    e.stopPropagation();
    sound.unlock();
    const opening = els.bagInfo.hidden;
    if (opening) {
      renderBagInfo(els, { onBoard: countTileKindsOnBoard(), drawn: appState.room.drawnCount || {}, odds: rules.tileDrawOdds(appState.room), tileKindIcon });
      sound.playModalOpen();
    } else {
      sound.playModalClose();
    }
    els.bagInfo.hidden = !opening;
    syncMusicMuffled();
  });
  document.addEventListener('click', (e) => {
    if (!els.bagInfo.hidden && !els.bagInfo.contains(e.target)) {
      els.bagInfo.hidden = true;
      sound.playModalClose();
      syncMusicMuffled();
    }
  });
  els.btnStartGame.addEventListener('click', startGameFromLobby);

  // Ajustes (disponibles en Inicio, Lobby y Tablero)
  const onGearClick = (e) => {
    e.stopPropagation();
    openSettingsMenu();
  };
  els.btnSettings.addEventListener('click', onGearClick);
  els.btnSettingsHome?.addEventListener('click', onGearClick);
  els.btnSettingsLobby?.addEventListener('click', onGearClick);

  els.settingsMenu.addEventListener('click', (e) => {
    e.stopPropagation();
    // Tocar el fondo oscuro cierra los ajustes
    if (e.target === els.settingsMenu) closeSettingsMenu(true);
  });

  els.btnSettingsClose.addEventListener('click', () => {
    closeSettingsMenu(true);
  });

  document.addEventListener('click', () => {
    if (!els.settingsMenu.hidden) closeSettingsMenu(true);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!els.settingsMenu.hidden) closeSettingsMenu(true);
    else if (!els.howto.hidden) closeHowTo();
  });

  renderAudioBadges();

  els.btnMusicToggle.addEventListener('click', () => {
    sound.unlock();
    if (sound.masterMuted) sound.setMasterMuted(false);
    const next = !sound.isMusicOn();
    sound.setMusic(next);
    renderAudioBadges();
    sound.playToggle(next);
    syncMusicState();
    postToSim({ type: 'audio-state', music: sound.isMusicOn(), sfx: sound.isSfxOn() });
  });

  els.btnSfxToggle.addEventListener('click', () => {
    sound.unlock();
    if (sound.masterMuted) sound.setMasterMuted(false);
    const next = !sound.isSfxOn();
    if (!next) sound.playToggle(false);
    sound.setSfx(next);
    renderAudioBadges();
    if (next) sound.playToggle(true);
    postToSim({ type: 'audio-state', music: sound.isMusicOn(), sfx: sound.isSfxOn() });
  });

  els.btnVibrationToggle.addEventListener('click', () => {
    sound.unlock();
    const next = !sound.vibrationOn;
    sound.setVibration(next);
    renderAudioBadges();
    sound.playToggle(next);
    if (next) sound.vibrate(60);
  });

  els.lobbyOptions.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-option]');
    if (!btn || !appState.isHost) return;
    sound.unlock();
    sound.playModalOpen();
    openOptionMenu(btn);
  });
  document.addEventListener('pointerdown', (e) => {
    if (optionMenuEl && !optionMenuEl.contains(e.target) && !e.target.closest('[data-option]')) {
      sound.playModalClose();
      closeOptionMenu();
    }
  });
  window.addEventListener('resize', closeOptionMenu);

  els.btnBackLobby.addEventListener('click', () => {
    sound.playClick();
    els.lobbyConfirmBox.hidden = false;
  });

  els.btnConfirmCancel.addEventListener('click', () => {
    sound.playBack();
    els.lobbyConfirmBox.hidden = true;
  });

  els.btnConfirmYes.addEventListener('click', () => {
    sound.playBack();
    returnToLobby();
  });

  // Turnos y 2 dados
  els.btnPlaceLeft.addEventListener('click', () => placeReceivedTile('left'));
  els.btnPlaceRight.addEventListener('click', () => placeReceivedTile('right'));

  els.bagTap.addEventListener('click', () => {
    if (els.bagTap.disabled) return;
    sound.unlock();
    els.bagTap.disabled = true;
    if (appState.isHost) {
      hostHandleDrawTile(myClientId);
    } else {
      network.sendToHost({ type: 'DRAW_TILE' });
    }
  });

  els.btnDrawnOk.addEventListener('click', () => {
    if (els.btnDrawnOk.disabled) return;
    sound.playConfirm();
    els.btnDrawnOk.disabled = true;
    if (appState.isHost) hostHandleDrawnOk(myClientId);
    else network.sendToHost({ type: 'DRAWN_OK' });
  });

  els.diceTap.addEventListener('click', () => {
    if (els.diceTap.disabled) return;
    sound.unlock();
    els.diceTap.disabled = true;
    if (appState.isHost) {
      hostHandleRollDice(myClientId);
    } else {
      network.sendToHost({ type: 'ROLL_DICE' });
    }
  });

  els.tableRadar.addEventListener('click', (e) => {
    const node = e.target.closest('.radar-medallion');
    if (!node) return;
    e.stopPropagation();
    if (reactMenu && reactMenu.dataset.for === node.dataset.playerId) {
      sound.playModalClose();
      return closeReactMenu();
    }
    openReactMenu(node);
    if (reactMenu) reactMenu.dataset.for = node.dataset.playerId;
  });
  document.addEventListener('click', (e) => {
    if (reactMenu && !reactMenu.contains(e.target)) {
      sound.playModalClose();
      closeReactMenu();
    }
  });

  els.btnPlayAgain.addEventListener('click', () => {
    sound.unlock();
    sound.playGameStart();
    startNewRoundAsHost(false); // solo lo tiene el anfitrion (ver ui/gameOver.js)
  });

  els.btnKeepWatching.addEventListener('click', () => {
    sound.playBack();
    ui.eliminatedDismissed = true;
    renderBoard();
  });

  els.btnGameOverLeave.addEventListener('click', () => {
    sound.playBack();
    leaveRoom(appState.isHost ? '' : 'Has salido de la sala');
  });

  els.btnNewRound.addEventListener('click', () => {
    sound.unlock();
    sound.playGameStart();
    startNewRoundAsHost(false);
  });

  window.addEventListener('resize', () => {
    updateTileSizing();
    updateLobbyPeanaSizing();
  });
  window.addEventListener('orientationchange', () => {
    setTimeout(() => {
      updateTileSizing();
      updateLobbyPeanaSizing();
    }, 120);
  });
  // En móvil real el hueco de las peanas cambia sin 'resize' fiable (giro, barra del
  // navegador, fuentes, chips de ajustes): se recalcula siempre que cambie su tamaño real
  if ('ResizeObserver' in window) {
    let lastW = 0, lastH = 0;
    new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (Math.abs(width - lastW) < 1 && Math.abs(height - lastH) < 1) return;
      lastW = width; lastH = height;
      updateLobbyPeanaSizing();
    }).observe(els.lobbyPeanaGrid);
  }

  // Al recargar o cerrar no hay despedida: la ultima voluntad del broker (DROPPED) avisa y el sitio
  // se conserva. Despedirse aqui hacia que todos tomaran el relevo a la vez o perdieran su puesto.
}

// ==================== ARRANQUE ====================
function init() {
  initUiIcons(() => renderCurrentView());
  // Enlace compartido (?sala=CODIGO): entra directo en esa sala. El parametro se quita de la barra
  // de direcciones para que recargar no vuelva a entrar (recargar ya vuelve solo a la sala guardada)
  const params = new URLSearchParams(window.location.search);
  const sala = cleanRoomCodeInput(params.get('sala'));
  const linkCode = isValidRoomCode(sala) ? sala : '';
  if (linkCode) {
    els.inputCode.value = linkCode;
    params.delete('sala');
    const rest = params.toString();
    history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
  }

  bindEvents();
  // La escena 3D, despues de pintar la portada: prepararla bloquea los moviles lentos
  requestAnimationFrame(() => realSetTimeout(start3DLoop, 120));
  const resumed = resumeSavedSession({ preferCode: linkCode });
  if (linkCode && !resumed && !SIM_SLOT) joinRoom();
  bindSimBridge(resumed);
  syncMusicState();
  startVersionWatch();
  setupInstallable({ isSim: Boolean(SIM_SLOT), getView: () => appState.view, sound, onModalChange: syncMusicMuffled });
  // La red se descarga cuando el movil esta libre, para que Crear/Entrar no esperen
  const idle = window.requestIdleCallback || ((fn) => realSetTimeout(fn, 1500));
  idle(() => loadMqtt().catch(() => {}), { timeout: 4000 });
}

init();

// Volver a Sobremesa sale de la app: hace falta un segundo toque para confirmarlo
document.querySelectorAll('.settings-item-home').forEach((link) => {
  const label = link.querySelector('span');
  const text = label.textContent;
  let timer;
  const disarm = () => { delete link.dataset.armed; label.textContent = text; };
  link.addEventListener('click', (e) => {
    clearTimeout(timer);
    if (link.dataset.armed) { timer = setTimeout(disarm, 300); return; }
    e.preventDefault();
    e.stopPropagation();
    link.dataset.armed = '1';
    label.textContent = '¿Salir? Toca otra vez';
    timer = setTimeout(disarm, 3500);
  });
});
