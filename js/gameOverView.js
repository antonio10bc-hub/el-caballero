// Pantalla final: podio con la peana, destacados de la partida y tabla de puestos
import { TILE_KINDS } from './rules.js';
import { tileIconHtml } from './tileIcons.js';
import { SHIELD_SVG, HEART_MINI } from './ui/icons.js';
import { getPlayerColor } from './ui/colors.js';

// Anillo de la mesa en el lobby: el orden de la lista es el orden real del circulo
export function renderGameSummary(els, room, ctx) {
  const { myClientId } = ctx;
  const order = [room.winnerId, ...[...(room.outOrder || [])].reverse()];
  room.players.forEach((p) => {
    if (!order.includes(p.id) && !p.spectator) order.push(p.id);
  });
  const rows = order
    .map((id) => room.players.find((p) => p.id === id))
    .filter(Boolean)
    .map((p, rank) => {
      const st = room.stats?.[p.id] || { sent: 0, dmg: 0, kills: 0 };
      const c = getPlayerColor(p);
      return `<tr class="${p.id === myClientId ? 'go-me' : ''}">
        <td class="go-rank">${rank === 0 ? '🏆' : rank + 1}</td>
        <td><span class="elim-badge" style="--pc-bg:${c.bg};--pc-border:${c.border};--pc-text:${c.text}">${room.players.indexOf(p) + 1}</span></td>
        <td class="go-name">${p.name}</td>
        <td>${st.sent}</td><td>${st.dmg}</td><td>${st.kills}</td></tr>`;
    })
    .join('');
  els.goSummary.hidden = false;
  els.gameOver.querySelector('.game-over-card').classList.add('has-summary');
  renderPodium(els, room, order);
  renderHighlights(els, room, ctx);
  els.goSummary.innerHTML = `<table>
    <thead><tr><th></th><th></th><th></th>
      <th title="Fichas lanzadas a otros">${tileIconHtml('normal')}</th>
      <th title="Vidas quitadas">${SHIELD_SVG}</th>
      <th title="Jugadores eliminados">✕</th></tr></thead>
    <tbody>${rows}</tbody></table>`;
}

// Podio: 2o, 1o y 3o; la peana de la partida baila encima del ganador
function renderPodium(els, room, order) {
  const top = order.slice(0, 3).map((id) => room.players.find((p) => p.id === id)).filter(Boolean);
  const key = top.map((p) => p.id).join(',');
  if (els.goPodium.dataset.key === key) return;
  els.goPodium.dataset.key = key;
  const slot = (p, place) => {
    if (!p) return '';
    const c = getPlayerColor(p);
    return `<div class="go-step go-step-${place}" style="--pc-bg:${c.bg};--pc-border:${c.border};--pc-text:${c.text};--pc-light:${c.light}">
      ${place === 1 ? '<canvas id="go-peana" class="go-peana" width="160" height="160"></canvas>' : ''}
      <div class="go-step-name">${p.name}</div>
      <div class="go-step-block"><span>${place === 1 ? '🏆' : place}</span></div>
    </div>`;
  };
  els.goPodium.innerHTML = `${slot(top[1], 2)}${slot(top[0], 1)}${slot(top[2], 3)}`;
  els.goPodium.hidden = false;
}

function renderHighlights(els, room, { tileKindIcon }) {
  const best = (field) => {
    let who = null;
    let val = 0;
    room.players.forEach((p) => {
      const v = room.stats?.[p.id]?.[field] || 0;
      if (v > val) {
        val = v;
        who = p;
      }
    });
    return who ? { who, val } : null;
  };
  const turns = Math.max(1, (room.turnNo || 0) - (room.startTurnNo || room.turnNo || 0) + 1);
  const secs = room.startedAt ? Math.round(((room.endedAt || Date.now()) - room.startedAt) / 1000) : 0;
  const items = [`<span class="go-hl"><b>${turns}</b> turnos · ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}</span>`];
  const dmg = best('dmg');
  if (dmg) items.push(`<span class="go-hl">${HEART_MINI()} Más daño: <b>${dmg.who.name}</b> (${dmg.val})</span>`);
  const bombs = best('bombs');
  if (bombs) items.push(`<span class="go-hl">${tileKindIcon('bomb')} Más bombas: <b>${bombs.who.name}</b> (${bombs.val})</span>`);
  const sent = best('sent');
  if (sent && !bombs) items.push(`<span class="go-hl">${tileIconHtml('normal')} Más fichas lanzadas: <b>${sent.who.name}</b> (${sent.val})</span>`);
  els.goHighlights.innerHTML = items.join('');
  els.goHighlights.hidden = false;
}
