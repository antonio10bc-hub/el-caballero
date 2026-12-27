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
  // Hasta 20 jugadores por sala (MAX_PLAYERS): un color para cada uno
  { id: 'lime', label: 'Lima', light: '#f1f8dc', bg: '#c6e27a', border: '#93b23f', text: '#3a4a0c' },
  { id: 'brown', label: 'Marrón', light: '#f3e9e0', bg: '#c9a27e', border: '#9a7350', text: '#3f2814' },
  { id: 'salmon', label: 'Salmón', light: '#fff0ec', bg: '#ffc4b5', border: '#c2958a', text: '#473733' },
  { id: 'sky', label: 'Celeste', light: '#eaf7fc', bg: '#a9def5', border: '#80a9ba', text: '#2f3e45' },
  { id: 'indigo', label: 'Añil', light: '#e7e8fa', bg: '#9fa3ea', border: '#797cb2', text: '#2d2e42' },
  { id: 'mint', label: 'Menta', light: '#ecfaf3', bg: '#b5ecd0', border: '#8ab39e', text: '#33423a' },
  { id: 'fuchsia', label: 'Fucsia', light: '#fae3f7', bg: '#ec8fe0', border: '#b36daa', text: '#42283f' },
  { id: 'maroon', label: 'Granate', light: '#f3e2e5', bg: '#cf8a98', border: '#9d6974', text: '#3a272b' },
  { id: 'olive', label: 'Oliva', light: '#eeeede', bg: '#b9bd7c', border: '#8d905e', text: '#343523' },
  { id: 'gray', label: 'Gris', light: '#f0f1f2', bg: '#c3c7cc', border: '#94979b', text: '#373839' },
  { id: 'slate', label: 'Pizarra', light: '#e7eaee', bg: '#9fa9bd', border: '#798090', text: '#2d2f35' },
  { id: 'sand', label: 'Arena', light: '#f9f5ea', bg: '#e6d6ac', border: '#afa383', text: '#403c30' },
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
