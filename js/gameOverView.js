// Pantalla final: clasificación con el ganador destacado y destacados de la partida
import { TILE_KINDS } from './rules.js';
import { tileIconHtml } from './tileIcons.js';
import { SHIELD_SVG, HEART_MINI, TROPHY_SVG } from './ui/icons.js';
import { getPlayerColor } from './ui/colors.js';
import { escapeHtml } from './ui/html.js';

// Clasificación: el ganador en un marco destacado con su peana; el resto en filas grandes
export function renderGameSummary(els, room, ctx) {
  const { myClientId } = ctx;
  const order = [room.winnerId, ...[...(room.outOrder || [])].reverse()].filter(Boolean);
  room.players.forEach((p) => {
    if (!order.includes(p.id) && !p.spectator) order.push(p.id);
  });
  const players = order.map((id) => room.players.find((p) => p.id === id)).filter(Boolean);
  const statsOf = (p) => room.stats?.[p.id] || { sent: 0, dmg: 0, kills: 0 };
  const statCells = (st) =>
    `<span class="go-stat" title="Fichas lanzadas">${tileIconHtml('normal')}${st.sent}</span>` +
    `<span class="go-stat" title="Vidas quitadas">${SHIELD_SVG}${st.dmg}</span>` +
    `<span class="go-stat go-stat-kill" title="Eliminados">✕${st.kills}</span>`;
  const badge = (p) => {
    const c = getPlayerColor(p);
    return `<span class="elim-badge" style="--pc-bg:${c.bg};--pc-border:${c.border};--pc-text:${c.text}">${room.players.indexOf(p) + 1}</span>`;
  };
  const winner = room.winnerId ? players[0] : null;
  const rest = winner ? players.slice(1) : players;
  renderWinner(els, room, winner, { iWon: winner?.id === myClientId, badge, statCells: statCells(winner ? statsOf(winner) : {}) });
  els.goSummary.innerHTML = rest
    .map((p, i) => `<div class="go-row${p.id === myClientId ? ' go-me' : ''}">
        <span class="go-pos">${i + (winner ? 2 : 1)}</span>${badge(p)}
        <span class="go-name">${escapeHtml(p.name)}${p.id === myClientId ? ' <small>(tú)</small>' : ''}</span>
        <span class="go-stats">${statCells(statsOf(p))}</span></div>`)
    .join('');
  els.goSummary.hidden = rest.length === 0;
  renderHighlights(els, room, ctx);
}

// Marco de ganador: peana bailando, trofeo y, si ganas tú, los destellos del voto de peana
function renderWinner(els, room, winner, { iWon, badge, statCells }) {
  if (!winner) {
    els.goPodium.hidden = true;
    els.goPodium.dataset.key = '';
    return;
  }
  const key = `${winner.id}|${winner.name}|${iWon}`;
  if (els.goPodium.dataset.key === key) return;
  els.goPodium.dataset.key = key;
  els.goPodium.innerHTML = `<div class="go-winner${iWon ? ' peana-slot-leading go-winner-me' : ''}">
      <div class="go-winner-ribbon">${TROPHY_SVG}<span>Ganador</span></div>
      <div class="go-winner-peana">
        <span class="peana-vfx-aura"></span><span class="peana-vfx-rays"></span>
        <canvas id="go-peana" class="go-peana" width="160" height="160"></canvas>
        <span class="peana-vfx-sparks"><span class="vfx-dot vd1"></span><span class="vfx-dot vd2"></span><span class="vfx-dot vd3"></span><span class="vfx-dot vd4"></span></span>
      </div>
      <div class="go-winner-info">
        <div class="go-winner-name">${badge(winner)}<b>${escapeHtml(winner.name)}</b>${iWon ? '<small>(tú)</small>' : ''}</div>
        <div class="go-stats">${statCells}</div>
      </div>
    </div>`;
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
  const items = [`<span class="go-hl"><b>${turns}</b> ${turns === 1 ? "turno" : "turnos"} · ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}</span>`];
  const dmg = best('dmg');
  if (dmg) items.push(`<span class="go-hl">${HEART_MINI()} Más daño: <b>${escapeHtml(dmg.who.name)}</b> (${dmg.val})</span>`);
  const bombs = best('bombs');
  if (bombs) items.push(`<span class="go-hl">${tileKindIcon('bomb')} Más bombas: <b>${escapeHtml(bombs.who.name)}</b> (${bombs.val})</span>`);
  const sent = best('sent');
  if (sent && !bombs) items.push(`<span class="go-hl">${tileIconHtml('normal')} Más fichas lanzadas: <b>${escapeHtml(sent.who.name)}</b> (${sent.val})</span>`);
  els.goHighlights.innerHTML = items.join('');
  els.goHighlights.hidden = false;
}
