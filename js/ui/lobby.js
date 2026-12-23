// Lobby: opciones de sala, lista de jugadores, renombrar y arrastrar filas (anfitrion).
import { reportToSim } from '../core/sim.js';
import { sound } from '../audio.js';
import { getAnimalLabel } from '../lowpoly3d.js';
import { MAX_PLAYERS, MIN_PLAYERS, ROOM_OPTIONS } from '../rules.js';
import { applyPlayerColor, ensurePlayerColors, PLAYER_COLORS } from './colors.js';
import { ARROW_DOWN_SVG, ARROW_UP_SVG, CROWN_SVG, EDIT_PENCIL_SVG } from './icons.js';
import { clearTimeout, setTimeout } from '../core/speed.js';
import { appState, els, myClientId, network, roomSettings, tallyAnimalVotes, ui } from '../core/state.js';
import { addBot, removeBot } from '../host/bots.js';
import { broadcastState, reorderPlayer, setRoomOption } from '../host/room.js';
import { ensureLobbyPeanaGridBuilt, lobbyPeanaSlots, updateLobbyPeanaSizing } from './peana3d.js';
import { showToast } from './shell.js';

function renderLobbyOptions() {
  const settings = roomSettings();
  const host = appState.isHost;
  els.lobbyOptions.innerHTML = Object.entries(ROOM_OPTIONS)
    .map(([key, opt]) => {
      const text = opt.label(settings[key]);
      return host
        ? `<button type="button" class="lobby-option" data-option="${key}" aria-haspopup="listbox" title="Cambiar">${text}${EDIT_PENCIL_SVG}</button>`
        : `<span class="lobby-option lobby-option-ro">${text}</span>`;
    })
    .join('');
}

// Desplegable de una opcion de sala (solo anfitrion, en el lobby)
export let optionMenuEl = null;
export function closeOptionMenu() {
  if (optionMenuEl) optionMenuEl.remove();
  optionMenuEl = null;
}
export function openOptionMenu(btn) {
  const key = btn.dataset.option;
  const opt = ROOM_OPTIONS[key];
  const wasOpen = optionMenuEl && optionMenuEl.dataset.option === key;
  closeOptionMenu();
  if (!opt || wasOpen) return;
  const current = roomSettings()[key];
  const menu = document.createElement('div');
  menu.className = 'lobby-option-menu';
  menu.dataset.option = key;
  menu.setAttribute('role', 'listbox');
  menu.innerHTML = opt.values
    .map((v) => `<button type="button" role="option" class="lobby-option-item${v === current ? ' is-current' : ''}" data-value="${v}">${opt.label(v)}</button>`)
    .join('');
  document.body.appendChild(menu);
  const r = btn.getBoundingClientRect();
  const w = Math.max(r.width, menu.offsetWidth);
  menu.style.minWidth = `${r.width}px`;
  menu.style.left = `${Math.max(6, Math.min(r.left, window.innerWidth - w - 6))}px`;
  const below = r.bottom + 4;
  menu.style.top = below + menu.offsetHeight > window.innerHeight - 6 ? `${Math.max(6, r.top - menu.offsetHeight - 4)}px` : `${below}px`;
  menu.addEventListener('click', (e) => {
    const item = e.target.closest('[data-value]');
    if (!item) return;
    sound.playOptionSelect();
    const raw = item.dataset.value;
    setRoomOption(key, opt.values.find((v) => String(v) === raw));
    closeOptionMenu();
  });
  optionMenuEl = menu;
}

function submitMyRename(rawName) {
  ui.isEditingMyName = false;
  const clean = String(rawName || '').trim().slice(0, 16);
  if (!clean || clean === appState.myName) {
    renderLobby();
    return;
  }

  appState.myName = clean;
  localStorage.setItem('ec_player_name', clean);

  if (appState.isHost) {
    const me = appState.room.players.find((p) => p.id === myClientId);
    if (me) me.name = clean;
    broadcastState();
    renderLobby();
  } else {
    network.sendToHost({ type: 'RENAME', name: clean });
    renderLobby();
  }
  sound.playConfirm();
  showToast('Nombre actualizado');
}

export function renderLobby() {
  const players = appState.room.players;
  const myIndex = players.findIndex((p) => p.id === myClientId);
  const myVote = appState.room.animalVotes?.[myClientId] || null;
  const { counts, totalVotes, leaders } = tallyAnimalVotes(appState.room);

  if (appState.isHost && ensurePlayerColors(players)) broadcastState();
  els.lobbyMySeat.textContent = myIndex >= 0 ? `#${myIndex + 1}` : '#';
  applyPlayerColor(els.lobbyMySeat, myIndex >= 0 ? players[myIndex].color : null);
  els.lobbyMyRole.textContent = appState.isHost ? 'Anfitrión' : 'Jugador';
  renderLobbyOptions();
  const myColor = myIndex >= 0 ? PLAYER_COLORS.find((c) => c.id === players[myIndex].color) : null;
  els.lobbySeatBanner.classList.toggle('seat-banner-colored', Boolean(myColor));
  if (myColor) {
    els.lobbySeatBanner.style.setProperty('--pc-light', myColor.light);
    els.lobbySeatBanner.style.setProperty('--pc-border', myColor.border);
  }

  ensureLobbyPeanaGridBuilt();
  lobbyPeanaSlots.forEach((slot) => {
    const count = counts[slot.id] || 0;
    const isLeading = totalVotes > 0 && leaders.includes(slot.id);
    const isMine = myVote === slot.id;

    slot.btn.classList.toggle('peana-slot-leading', isLeading);
    slot.btn.classList.toggle('peana-slot-mine', isMine);

    if (count > 0) {
      const prevText = slot.badge.textContent;
      slot.badge.textContent = String(count);
      if (slot.badge.hidden || prevText !== String(count)) {
        slot.badge.hidden = false;
        slot.badge.style.animation = 'none';
        void slot.badge.offsetWidth;
        slot.badge.style.animation = '';
      }
    } else {
      slot.badge.hidden = true;
      slot.badge.textContent = '';
    }
  });

  requestAnimationFrame(updateLobbyPeanaSizing);

  els.lobbyPlayerCount.textContent = String(players.length);
  reportToSim(); // el simulador recoloca los moviles si ha cambiado el orden
  els.lobbyReorderHint.hidden = !(appState.isHost && players.length > 1);

  els.btnStartGame.hidden = !appState.isHost;
  els.btnStartGame.disabled = players.length < MIN_PLAYERS;
  els.btnStartGame.title = els.btnStartGame.disabled ? `Hacen falta ${MIN_PLAYERS} jugadores` : '';
  els.lobbyWaitHost.hidden = appState.isHost;

  // No interrumpir el input de edicion de nombre si llegan votos mientras escribes
  if (ui.isEditingMyName || lobbyDrag?.active) return;

  // FLIP: recordar donde estaba cada fila para animar el cambio de puesto
  const prevRowTops = new Map();
  els.lobbyPlayerList.querySelectorAll(':scope > .player-row[data-pid]').forEach((row) => {
    prevRowTops.set(row.dataset.pid, row.getBoundingClientRect().top);
  });
  els.lobbyPlayerList.classList.toggle('player-list-host', appState.isHost && players.length > 1);
  els.lobbyPlayerList.innerHTML = '';
  if (players.length === 0) {
    const li = document.createElement('li');
    li.className = 'player-row';
    li.innerHTML = `<span class="player-tags">Esperando respuesta de la sala ${appState.roomCode}...</span>`;
    els.lobbyPlayerList.appendChild(li);
  } else {
    players.forEach((p, idx) => {
      const isMe = p.id === myClientId;
      const li = document.createElement('li');
      li.className = `player-row ${isMe ? 'player-row-me' : ''}`;
      li.dataset.pid = p.id;
      if (isMe) li.title = 'Pulsa para cambiar tu nombre';
      if (appState.isHost && players.length > 1) {
        li.addEventListener('pointerdown', (e) => lobbyRowPointerDown(e, li));
      }

      const left = document.createElement('div');
      left.className = 'player-left';

      const seatNum = document.createElement('span');
      seatNum.className = 'player-seat-num';
      seatNum.textContent = String(idx + 1);
      applyPlayerColor(seatNum, p.color);
      const pc = PLAYER_COLORS.find((c) => c.id === p.color);
      if (pc) {
        li.classList.add('player-row-colored');
        li.style.setProperty('--pc-light', pc.light);
        li.style.setProperty('--pc-border', pc.border);
      }

      const nameWrap = document.createElement('div');
      nameWrap.className = 'player-name-wrap';

      const nameEl = document.createElement('div');
      nameEl.className = 'player-name';
      if (p.isHost) {
        nameEl.insertAdjacentHTML('beforeend', CROWN_SVG);
      }
      const nameSpan = document.createElement('span');
      nameSpan.textContent = p.name + (isMe ? ' (tú)' : '');
      nameEl.appendChild(nameSpan);
      if (isMe) {
        nameEl.insertAdjacentHTML('beforeend', EDIT_PENCIL_SVG);
      }

      const tagsEl = document.createElement('div');
      tagsEl.className = 'player-tags';
      const voteForPlayer = appState.room.animalVotes?.[p.id];
      tagsEl.textContent = voteForPlayer
        ? `${p.isHost ? 'Anfitrión' : 'Jugador'} · ${getAnimalLabel(voteForPlayer)}`
        : p.isHost
          ? 'Anfitrión'
          : p.bot
            ? 'Bot'
            : 'Jugador';
      if (p.connected === false) {
        li.classList.add('player-row-offline');
        tagsEl.textContent = 'Desconectado…';
      }

      nameWrap.append(nameEl, tagsEl);
      left.append(seatNum, nameWrap);

      const right = document.createElement('div');
      right.className = 'player-right';

      if (appState.isHost && players.length > 1) {
        const upBtn = document.createElement('button');
        upBtn.className = 'reorder-btn';
        upBtn.setAttribute('aria-label', 'Subir puesto');
        upBtn.innerHTML = ARROW_UP_SVG;
        upBtn.disabled = idx === 0;
        upBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          reorderPlayer(idx, -1);
        });

        const downBtn = document.createElement('button');
        downBtn.className = 'reorder-btn';
        downBtn.setAttribute('aria-label', 'Bajar puesto');
        downBtn.innerHTML = ARROW_DOWN_SVG;
        downBtn.disabled = idx === players.length - 1;
        downBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          reorderPlayer(idx, 1);
        });

        right.append(upBtn, downBtn);
      }

      if (appState.isHost && p.bot) {
        const rmBtn = document.createElement('button');
        rmBtn.className = 'reorder-btn bot-remove-btn';
        rmBtn.type = 'button';
        rmBtn.setAttribute('aria-label', `Quitar a ${p.name}`);
        rmBtn.title = 'Quitar bot';
        rmBtn.textContent = '✕';
        rmBtn.addEventListener('click', () => removeBot(p.id));
        right.append(rmBtn);
      }

      if (isMe) {
        li.addEventListener('click', () => {
          if (ui.isEditingMyName || Date.now() < lobbyDragClickBlockUntil) return;
          ui.isEditingMyName = true;
          sound.playClick();

          nameWrap.innerHTML = '';
          const form = document.createElement('form');
          form.className = 'inline-edit-form';

          const input = document.createElement('input');
          input.type = 'text';
          input.className = 'inline-name-input';
          input.maxLength = 16;
          input.value = p.name;
          input.setAttribute('aria-label', 'Nuevo nombre');

          const okBtn = document.createElement('button');
          okBtn.type = 'submit';
          okBtn.className = 'btn btn-gold btn-xs';
          okBtn.textContent = 'OK';

          form.append(input, okBtn);
          nameWrap.appendChild(form);

          form.addEventListener('click', (ev) => ev.stopPropagation());
          form.addEventListener('submit', (ev) => {
            ev.preventDefault();
            submitMyRename(input.value);
          });
          input.addEventListener('keydown', (ev) => {
            if (ev.key === 'Escape') {
              sound.playBack();
              ui.isEditingMyName = false;
              renderLobby();
            }
          });
          input.addEventListener('blur', () => {
            setTimeout(() => {
              if (ui.isEditingMyName && document.activeElement !== okBtn) {
                submitMyRename(input.value);
              }
            }, 120);
          });

          input.focus();
          input.select();
        });
      }

      li.append(left, right);
      els.lobbyPlayerList.appendChild(li);
    });
    // Sitio libre: el anfitrion puede sentar un bot
    if (appState.isHost && players.length < MAX_PLAYERS) {
      const li = document.createElement('li');
      li.className = 'player-row-ghost';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'btn-add-bot';
      btn.className = 'add-bot-btn';
      btn.textContent = '＋ Añadir bot';
      btn.addEventListener('click', () => {
        addBot();
        document.getElementById('btn-add-bot')?.scrollIntoView({ block: 'nearest' });
      });
      li.append(btn);
      els.lobbyPlayerList.appendChild(li);
    }
    animateLobbyRowMoves(prevRowTops);
  }
}

function animateLobbyRowMoves(prevRowTops) {
  if (!prevRowTops.size) return;
  els.lobbyPlayerList.querySelectorAll(':scope > .player-row[data-pid]').forEach((row) => {
    const before = prevRowTops.get(row.dataset.pid);
    if (before === undefined) return;
    const dy = before - row.getBoundingClientRect().top;
    if (Math.abs(dy) < 1) return;
    row.animate(
      [{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }],
      { duration: 320, easing: 'cubic-bezier(.22,1.2,.36,1)' },
    );
  });
}

// ==================== LOBBY: ARRASTRAR FILAS (anfitrion) ====================
// Mantener pulsada una fila la "coge"; al arrastrar, las demas se apartan para
// mostrar donde caera; al soltar se fija el nuevo orden.
const LOBBY_HOLD_MS = 320;
const LOBBY_HOLD_SLOP = 10;
let lobbyDrag = null;
let lobbyDragClickBlockUntil = 0;

function lobbyRowPointerDown(e, li) {
  if (!appState.isHost || ui.isEditingMyName || lobbyDrag) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (e.target.closest('button, input, form')) return;
  if (appState.room.players.length < 2) return;
  lobbyDrag = { li, pid: li.dataset.pid, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, active: false };
  lobbyDrag.timer = setTimeout(startLobbyDrag, LOBBY_HOLD_MS);
  li.classList.add('player-row-pressing');
  window.addEventListener('pointermove', onLobbyDragMove, { passive: false });
  window.addEventListener('pointerup', onLobbyDragEnd);
  window.addEventListener('pointercancel', onLobbyDragEnd);
}

function startLobbyDrag() {
  const d = lobbyDrag;
  if (!d || !d.li.isConnected) { stopLobbyDrag(); return; }
  const listEl = els.lobbyPlayerList;
  const rows = [...listEl.querySelectorAll(':scope > .player-row[data-pid]')];
  rows.forEach((r) => r.getAnimations().forEach((a) => a.finish()));
  // Coordenadas de contenido (sumando el scroll) para que la lista pueda desplazarse durante el arrastre
  d.scroll0 = listEl.scrollTop;
  const rects = rows.map((r) => {
    const b = r.getBoundingClientRect();
    return { top: b.top + d.scroll0, bottom: b.bottom + d.scroll0, height: b.height };
  });
  d.startY += d.scroll0;
  d.lastClientY = d.startY - d.scroll0;
  d.rows = rows;
  d.mids = rects.map((r) => r.top + r.height / 2);
  d.from = rows.indexOf(d.li);
  d.to = d.from;
  const own = rects[d.from];
  const gap = rows.length > 1 ? rects[1].top - rects[0].bottom : 0;
  d.step = own.height + gap;
  d.minDy = rects[0].top - own.top;
  d.maxDy = rects[rects.length - 1].bottom - own.bottom;
  d.ownMid = d.mids[d.from];
  d.active = true;
  d.li.classList.remove('player-row-pressing');
  d.li.classList.add('player-row-dragging');
  els.lobbyPlayerList.classList.add('player-list-dragging');
  sound.playDragPick();
  sound.vibrate(15);
  layoutLobbyDrag(0);
  d.raf = requestAnimationFrame(lobbyDragAutoScroll);
}

function lobbyDragDy() {
  const d = lobbyDrag;
  const y = d.lastClientY + els.lobbyPlayerList.scrollTop;
  return Math.max(d.minDy, Math.min(d.maxDy, y - d.startY));
}

// Cerca del borde de arriba o de abajo, la lista se desplaza sola
function lobbyDragAutoScroll() {
  const d = lobbyDrag;
  if (!d?.active) return;
  const listEl = els.lobbyPlayerList;
  const box = listEl.getBoundingClientRect();
  const zone = Math.min(48, box.height / 4);
  let v = 0;
  if (d.lastClientY < box.top + zone) v = -Math.ceil(((box.top + zone - d.lastClientY) / zone) * 9);
  else if (d.lastClientY > box.bottom - zone) v = Math.ceil(((d.lastClientY - (box.bottom - zone)) / zone) * 9);
  if (v) {
    const before = listEl.scrollTop;
    listEl.scrollTop = before + v;
    if (listEl.scrollTop !== before) layoutLobbyDrag(lobbyDragDy());
  }
  d.raf = requestAnimationFrame(lobbyDragAutoScroll);
}

function layoutLobbyDrag(dy) {
  const d = lobbyDrag;
  const center = d.ownMid + dy;
  let to = 0;
  d.mids.forEach((m, k) => { if (k !== d.from && m < center) to++; });
  if (to !== d.to) sound.playDragTick();
  d.to = to;
  d.rows.forEach((row, k) => {
    let seat = k;
    if (k === d.from) {
      row.style.transform = `translateY(${dy}px) scale(1.02)`;
      seat = to;
    } else {
      let shift = 0;
      if (d.from < k && k <= to) { shift = -d.step; seat = k - 1; }
      else if (to <= k && k < d.from) { shift = d.step; seat = k + 1; }
      row.style.transform = shift ? `translateY(${shift}px)` : '';
    }
    const num = row.querySelector('.player-seat-num');
    if (num) num.textContent = String(seat + 1);
  });
}

function onLobbyDragMove(e) {
  const d = lobbyDrag;
  if (!d || e.pointerId !== d.pointerId) return;
  if (!d.active) {
    if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > LOBBY_HOLD_SLOP) stopLobbyDrag();
    return;
  }
  e.preventDefault();
  d.lastClientY = e.clientY;
  layoutLobbyDrag(lobbyDragDy());
}

function onLobbyDragEnd(e) {
  const d = lobbyDrag;
  if (!d || e.pointerId !== d.pointerId) return;
  if (!d.active) { stopLobbyDrag(); return; }
  lobbyDragClickBlockUntil = Date.now() + 400;
  const list = appState.room.players;
  const from = list.findIndex((p) => p.id === d.pid);
  const to = Math.min(d.to, list.length - 1);
  stopLobbyDrag();
  if (from >= 0 && to !== from) {
    const [moved] = list.splice(from, 1);
    list.splice(to, 0, moved);
    sound.playDragDrop();
    broadcastState();
  } else {
    sound.playBack();
  }
  renderLobby(); // las filas se asientan con la animacion FLIP desde donde se soltaron
}

// Con una fila cogida, el dedo no debe desplazar la lista ni la pagina
document.addEventListener('touchmove', (e) => { if (lobbyDrag?.active) e.preventDefault(); }, { passive: false });

function stopLobbyDrag() {
  const d = lobbyDrag;
  if (!d) return;
  clearTimeout(d.timer);
  cancelAnimationFrame(d.raf);
  d.li.classList.remove('player-row-pressing', 'player-row-dragging');
  els.lobbyPlayerList.classList.remove('player-list-dragging');
  window.removeEventListener('pointermove', onLobbyDragMove);
  window.removeEventListener('pointerup', onLobbyDragEnd);
  window.removeEventListener('pointercancel', onLobbyDragEnd);
  lobbyDrag = null;
}
