// Colores pastel de los jugadores y ayudas para pintarlos

export const PLAYER_COLORS = [
  { id: 'red', label: 'Rojo', light: '#fde6e3', bg: '#f49189', border: '#d2665c', text: '#5a1f1a' },
  { id: 'blue', label: 'Azul', light: '#e3eefc', bg: '#8fb8ee', border: '#5c8bcf', text: '#17345c' },
  { id: 'green', label: 'Verde', light: '#e5f6e3', bg: '#98d694', border: '#66ad61', text: '#1f4a1d' },
  { id: 'yellow', label: 'Amarillo', light: '#fef6d9', bg: '#f8d872', border: '#d3ac36', text: '#4f3b06' },
  { id: 'purple', label: 'Morado', light: '#f0e8fa', bg: '#bea0e6', border: '#8f6fc4', text: '#36205a' },
  { id: 'orange', label: 'Naranja', light: '#feebdc', bg: '#f8ae76', border: '#d97f42', text: '#56280a' },
  { id: 'pink', label: 'Rosa', light: '#fdebf4', bg: '#f2a5cc', border: '#d0729f', text: '#5a1a3c' },
  { id: 'teal', label: 'Turquesa', light: '#e2f5f3', bg: '#86d3cd', border: '#4ea69f', text: '#11423f' },
  // Hasta 10 jugadores por sala (MAX_PLAYERS): un color para cada uno
  { id: 'lime', label: 'Lima', light: '#f1f8dc', bg: '#c6e27a', border: '#93b23f', text: '#3a4a0c' },
  { id: 'brown', label: 'Marrón', light: '#f3e9e0', bg: '#c9a27e', border: '#9a7350', text: '#3f2814' },
];

export function pickFreePlayerColor(players) {
  const used = new Set(players.map((p) => p.color));
  const free = PLAYER_COLORS.find((c) => !used.has(c.id));
  return (free || PLAYER_COLORS[players.length % PLAYER_COLORS.length]).id;
}

export function ensurePlayerColors(players) {
  let changed = false;
  players.forEach((p, i) => {
    if (!p.color) {
      p.color = pickFreePlayerColor(players.slice(0, i).concat(players.slice(i + 1)).filter((o) => o.color));
      changed = true;
    }
  });
  return changed;
}

export function applyPlayerColor(el, colorId) {
  const c = PLAYER_COLORS.find((x) => x.id === colorId);
  if (!c) {
    el.classList.remove('player-colored');
    return;
  }
  el.classList.add('player-colored');
  el.style.setProperty('--pc-bg', c.bg);
  el.style.setProperty('--pc-border', c.border);
  el.style.setProperty('--pc-text', c.text);
  el.title = c.label;
}

export function getPlayerColor(player) {
  return PLAYER_COLORS.find((c) => c.id === player?.color) || PLAYER_COLORS[0];
}

export function miniBadge(n, colorId) {
  const c = PLAYER_COLORS.find((x) => x.id === colorId) || PLAYER_COLORS[0];
  return `<span class="elim-badge" style="--pc-bg:${c.bg};--pc-border:${c.border};--pc-text:${c.text}">${n}</span>`;
}
