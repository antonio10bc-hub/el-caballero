// Pantallas de la apertura: ruleta amarilla, cartel grande y pantalla de "listos".
import { sound } from '../audio.js';
import { getPlayerColor, miniBadge } from './colors.js';
import { escapeHtml } from './html.js';
import { DIE_ANIMAL_SVG, HEART_MINI, miniTile } from './icons.js';
import { clearTimeout, ms, realSetTimeout, setTimeout } from '../core/speed.js';
import { appState, els, myClientId, network } from '../core/state.js';
import { pendingStepTimers } from '../core/timers.js';
import { BANNER_MS, hostMarkReady, ROULETTE_NAME_MS } from '../host/opening.js';

let rouletteStepSeq = 0;

export function scheduleRouletteTick(msg) {
  const localExecuteAt = msg.executeAt - appState.clockOffsetMs;
  const delay = Math.max(0, Math.min(800, localExecuteAt - Date.now()));
  const timer = realSetTimeout(() => {
    pendingStepTimers.delete(timer);
    if (appState.view !== 'board') return;
    highlightRadar(msg.playerId);
    const isMine = msg.playerId === myClientId;
    rouletteStepSeq += 1;
    if (!isMine) {
      hideRouletteScreen();
      if (msg.final) sound.playRouletteLock();
      else sound.playRouletteTick(rouletteStepSeq, false);
      return;
    }
    showRouletteScreen(msg);
    if (msg.final) {
      sound.playRouletteLock();
      sound.vibrate([40, 40, 80]);
    } else {
      sound.playRouletteTick(rouletteStepSeq, true);
    }
  }, delay);
  pendingStepTimers.add(timer);
}

// Pantalla entera amarilla en el movil al que le toca la ruleta: "Empieza..." mientras gira
// y, cuando frena, el nombre de quien empieza (o donde aparece la peana) en grande
let rouletteEl = null;
let rouletteHideTimer = null;
function showRouletteScreen(msg) {
  clearTimeout(rouletteHideTimer);
  if (!rouletteEl || !rouletteEl.isConnected) {
    rouletteEl = document.createElement('div');
    rouletteEl.className = 'roulette-screen';
    rouletteEl.innerHTML = '<span class="roulette-kicker"></span><span class="roulette-text"></span>';
    document.body.appendChild(rouletteEl);
  }
  const opening = msg.kind !== 'roulette';
  const kicker = rouletteEl.querySelector('.roulette-kicker');
  const text = rouletteEl.querySelector('.roulette-text');
  rouletteEl.classList.toggle('roulette-final', Boolean(msg.final));
  rouletteEl.classList.remove('roulette-out');
  if (msg.final) {
    kicker.textContent = opening ? 'Empieza' : 'La peana aparece en';
    text.textContent = msg.name || '';
    // Se va justo antes de que caiga la peana en su ficha
    rouletteHideTimer = realSetTimeout(() => hideRouletteScreen(), ms(ROULETTE_NAME_MS) - 150);
  } else {
    kicker.textContent = '';
    text.textContent = opening ? 'Empieza...' : 'Aparece...';
  }
  rouletteEl.classList.add('roulette-on');
  // Reinicia el golpe de entrada en cada paso de la ruleta
  text.style.animation = 'none';
  void text.offsetWidth;
  text.style.animation = '';
}

export function hideRouletteScreen(now = false) {
  clearTimeout(rouletteHideTimer);
  if (!rouletteEl || !rouletteEl.classList.contains('roulette-on')) return;
  if (now) {
    rouletteEl.classList.remove('roulette-on', 'roulette-final', 'roulette-out');
    return;
  }
  rouletteEl.classList.add('roulette-out');
  rouletteHideTimer = realSetTimeout(() => rouletteEl?.classList.remove('roulette-on', 'roulette-final', 'roulette-out'), 260);
}

function highlightRadar(playerId) {
  els.tableRadar.querySelectorAll('.radar-medallion').forEach((node) => {
    node.classList.toggle('radar-medallion-roulette', node.dataset.playerId === playerId);
  });
}

// Cartel grande en el centro de todos los moviles
export function showBanner(text) {
  const el = document.createElement('div');
  el.className = 'game-banner';
  const span = document.createElement('span');
  span.textContent = text;
  el.appendChild(span);
  document.body.appendChild(el);
  sound.playBanner();
  setTimeout(() => el.remove(), BANNER_MS);
}
let briefingEl = null;
export let briefingTapped = false;
let briefingWasOn = false;
let briefingPrevReadyCount = 0;

function onBriefingTap() {
  const room = appState.room;
  if (room.phase !== 'playing' || room.turnState !== 'briefing') return;
  if (room.readyIds?.includes(myClientId)) return;
  sound.unlock();
  const total = room.players.filter((p) => !p.spectator && p.connected !== false).length;
  const nextCount = (room.readyIds?.length || 0) + 1;
  sound.playReadyTick(nextCount, total, true);
  sound.vibrate(14);
  briefingTapped = true;
  briefingPrevReadyCount = Math.max(briefingPrevReadyCount, nextCount);
  if (appState.isHost) {
    hostMarkReady(myClientId);
    return;
  }
  // Se marca ya en mi pantalla; el anfitrion lo confirma con el siguiente estado
  if (!room.readyIds) room.readyIds = [];
  room.readyIds.push(myClientId);
  network.sendToHost({ type: 'READY' });
  renderBriefing();
}

function briefingPanels() {
  const bagArt = els.bagTap.querySelector('.bag-svg')?.outerHTML || '';
  const panel = (n, art, text) =>
    `<div class="briefing-panel"><span class="briefing-num">${n}</span><div class="briefing-art">${art}</div><p>${text}</p></div>`;
  const arrow = '<span class="briefing-arrow" aria-hidden="true">›</span>';
  return (
    panel(1, `<span class="briefing-bag">${bagArt}</span>`, 'Saca fichas del saco') +
    arrow +
    panel(2, `${miniTile()}<span class="howto-arrow">➜</span><span class="howto-stack">${miniBadge(2, 'blue')}${miniBadge(1, 'red')}</span>`, 'Repártelas como quieras') +
    arrow +
    panel(3, `<span class="howto-horse">${DIE_ANIMAL_SVG}</span>${miniTile()}<b class="howto-dmg">−1</b>${HEART_MINI()}`, 'Si el caballero cae en una casilla tuya, te quita una vida')
  );
}

export function renderBriefing() {
  const room = appState.room;
  const on = appState.view === 'board' && room?.phase === 'playing' && room.turnState === 'briefing';
  if (!on) {
    if (briefingEl) briefingEl.hidden = true;
    briefingTapped = false;
    briefingWasOn = false;
    briefingPrevReadyCount = 0;
    return;
  }
  if (!briefingEl || !briefingEl.isConnected) {
    briefingEl = document.createElement('div');
    briefingEl.className = 'briefing-screen';
    briefingEl.innerHTML = `<div class="briefing-panels">${briefingPanels()}</div><div class="briefing-cta"></div><div class="briefing-players"></div>`;
    briefingEl.addEventListener('click', onBriefingTap);
    document.body.appendChild(briefingEl);
  }
  briefingEl.hidden = false;
  const ready = room.readyIds || [];
  const players = room.players.filter((p) => !p.spectator);
  if (!briefingWasOn) {
    briefingWasOn = true;
    briefingPrevReadyCount = ready.length;
    sound.playBriefingOpen();
  } else if (ready.length > briefingPrevReadyCount) {
    const need = players.filter((p) => p.connected !== false).length;
    sound.playReadyTick(ready.length, need, false);
    briefingPrevReadyCount = ready.length;
  }
  const amReady = ready.includes(myClientId);
  briefingEl.classList.toggle('briefing-me-ready', amReady);
  briefingEl.querySelector('.briefing-cta').textContent = amReady ? '¡Listo! Esperando a los demás…' : 'Haz tap cuando estés listo';
  const list = briefingEl.querySelector('.briefing-players');
  const html = players
    .map((p) => {
      const c = getPlayerColor(p);
      const isReady = ready.includes(p.id);
      const cls = `briefing-player${isReady ? ' briefing-player-ready' : ''}${p.id === myClientId ? ' briefing-player-me' : ''}`;
      return `<div class="${cls}" data-pid="${escapeHtml(p.id)}"><span class="briefing-badge" style="--pc-bg:${c.bg};--pc-border:${c.border};--pc-text:${c.text}">${room.players.indexOf(p) + 1}<span class="briefing-tick" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span></span><span class="briefing-name"></span></div>`;
    })
    .join('');
  if (list.dataset.html !== html) {
    list.dataset.html = html;
    list.innerHTML = html;
    list.querySelectorAll('.briefing-player').forEach((el, i) => {
      el.querySelector('.briefing-name').textContent = players[i].name;
    });
  }
}
