// Reacciones entre jugadores: menu, envio y burbujas.
import { sound } from '../audio.js';
import { REACTION_IDS, reactionIconHtml, REACTIONS } from '../reactionIcons.js';
import { getPlayerColor, miniBadge } from './colors.js';
import { realSetTimeout, setTimeout } from '../core/speed.js';
import { appState, els, myClientId, network } from '../core/state.js';
import { hostHandleReact } from '../host/turn.js';

function sendReaction(toId, r) {
  sound.unlock();
  sound.playReactionSend();
  if (appState.isHost) hostHandleReact(myClientId, toId, r);
  else network.sendToHost({ type: 'REACT', to: toId, r });
}

export function handleReactionEvent(msg) {
  const room = appState.room;
  const fromId = msg.by || msg.from;
  const from = room?.players.find((p) => p.id === fromId);
  if (!from || !REACTION_IDS.includes(msg.r)) return;
  // Burbuja pequena que sale del numero de quien la manda y vuela al de quien la recibe (la ve toda la mesa)
  const medallion = (id) => els.tableRadar.querySelector(`.radar-medallion[data-player-id="${CSS.escape(id)}"]`);
  const target = medallion(msg.to);
  const source = medallion(fromId);
  if (target) {
    const r = target.getBoundingClientRect();
    const bubble = document.createElement('span');
    bubble.className = 'react-bubble';
    bubble.innerHTML = reactionIconHtml(msg.r) + miniBadge(room.players.indexOf(from) + 1, from.color);
    bubble.style.left = `${r.left + r.width / 2}px`;
    bubble.style.top = `${r.bottom}px`;
    document.body.appendChild(bubble);
    if (source && source !== target && bubble.animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const s = source.getBoundingClientRect();
      const dx = s.left + s.width / 2 - (r.left + r.width / 2);
      const dy = s.bottom - r.bottom;
      bubble.style.animation = 'none';
      bubble.animate(
        [
          { opacity: 0, transform: `translate(${dx}px, ${dy}px) scale(.5)` },
          { opacity: 1, transform: `translate(${dx}px, ${dy + 6}px) scale(1.1)`, offset: 0.15 },
          { opacity: 1, transform: 'translate(0, 6px) scale(1.15)', offset: 0.5, easing: 'ease-out' },
          { opacity: 1, transform: 'translate(0, 10px) scale(1)', offset: 0.85 },
          { opacity: 0, transform: 'translate(0, 20px) scale(.9)' },
        ],
        { duration: 1900, easing: 'ease-in-out', fill: 'both' }
      );
    }
    realSetTimeout(() => bubble.remove(), 1950);
  }
  if (msg.to !== myClientId) {
    if (appState.isHost) setTimeout(() => sound.playReaction(msg.r), 260);
    return;
  }
  // A quien va dirigida: cara grande en el centro con el nombre de quien la manda
  const c = getPlayerColor(from);
  const big = document.createElement('div');
  big.className = 'react-big';
  big.innerHTML = `<span class="react-face">${reactionIconHtml(msg.r)}</span><span class="react-from" style="--pc-bg:${c.bg};--pc-border:${c.border};--pc-text:${c.text}"></span>`;
  big.querySelector('.react-from').textContent = from.name;
  document.body.appendChild(big);
  sound.playReaction(msg.r);
  sound.vibrate(30);
  realSetTimeout(() => big.remove(), 2200);
}

export let reactMenu = null;
export function closeReactMenu() {
  reactMenu?.remove();
  reactMenu = null;
}

export function openReactMenu(node) {
  const toId = node.dataset.playerId;
  closeReactMenu();
  if (!toId || toId === myClientId) return;
  const player = appState.room?.players.find((p) => p.id === toId);
  if (!player) return;
  sound.unlock();
  sound.playModalOpen();
  const r = node.getBoundingClientRect();
  reactMenu = document.createElement('div');
  reactMenu.className = 'react-menu';
  reactMenu.style.left = `${Math.min(window.innerWidth - 110, Math.max(110, r.left + r.width / 2))}px`;
  reactMenu.style.top = `${r.bottom + 8}px`;
  const title = document.createElement('div');
  title.className = 'react-menu-title';
  title.textContent = `Para ${player.name}`;
  const row = document.createElement('div');
  row.className = 'react-menu-row';
  REACTIONS.forEach(({ id: face, label }) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = label;
    b.innerHTML = reactionIconHtml(face);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      sendReaction(toId, face);
      closeReactMenu();
    });
    row.appendChild(b);
  });
  reactMenu.append(title, row);
  document.body.appendChild(reactMenu);
}
