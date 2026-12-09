// Iconos SVG y mini dibujos (dados, fichas, corazones) que comparten las pantallas.
//
// ICONOS DE INTERFAZ CAMBIABLES POR IMAGEN: corazon, trofeo, corona, lapiz, caballo, engranaje y movil girando.
// Si existe assets/ui/<id>.png se usa esa imagen en todo el juego; si no, el dibujo SVG de abajo.
// No hace falta tocar codigo para cambiarlos: lee assets/ui/README.md.
export const UI_ICON_DIR = 'assets/ui';
export const UI_ICON_IDS = ['heart', 'trophy', 'crown', 'pencil', 'horse', 'gear', 'rotate-phone', 'arrow-btn'];
const uiAvailable = new Set();
export const hasUiIcon = (id) => uiAvailable.has(id);
export const uiIconUrl = (id) => `${UI_ICON_DIR}/${id}.png`;
const uiImg = (id, cls = '') => `<img class="ui-icon ui-icon-${id}${cls ? ` ${cls}` : ''}" src="${uiIconUrl(id)}" alt="" draggable="false" aria-hidden="true">`;

export const DIE_PIP_MAP = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

export let SHIELD_SVG = `
  <svg viewBox="0 0 24 24" class="shield-svg heart-svg" aria-hidden="true">
    <path d="M12 21 C 5 15.5 2 12 2 8.2 C 2 5.2 4.3 3 7.1 3 C 9.1 3 10.8 4.1 12 5.9 C 13.2 4.1 14.9 3 16.9 3 C 19.7 3 22 5.2 22 8.2 C 22 12 19 15.5 12 21 Z" fill="#ef6b6b" stroke="#4a2c1a" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M6.5 6.2 C 5.4 6.6 4.8 7.6 4.9 8.8" fill="none" stroke="#ffd2cc" stroke-width="1.8" stroke-linecap="round"/>
  </svg>
`;

export let CROWN_SVG = `
  <svg viewBox="0 0 24 24" class="host-crown-svg" fill="currentColor" aria-hidden="true">
    <polygon points="3,18 5,7 10,12 12,5 14,12 19,7 21,18"/>
  </svg>
`;

export let EDIT_PENCIL_SVG = `
  <svg viewBox="0 0 24 24" class="edit-pencil-svg" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" aria-hidden="true">
    <path d="M16.5 3.5l4 4L8 20H4v-4L16.5 3.5z"/>
  </svg>
`;

export let ARROW_UP_SVG = `
  <svg class="ui-svg-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="square" aria-hidden="true">
    <path d="M18 15l-6-6-6 6"/>
  </svg>
`;

export let ARROW_DOWN_SVG = `
  <svg class="ui-svg-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="square" aria-hidden="true">
    <path d="M6 9l6 6 6-6"/>
  </svg>
`;

export let DIE_ANIMAL_SVG = `
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <polygon points="4,20 20,20 18,16 6,16"/>
    <polygon points="7,16 8,8 5,8 7,4 14,3 17,6 16,16"/>
  </svg>
`;

export const DIE_TILE_SVG = `
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M4 4h4v3h2V4h4v3h2V4h4v6l-2 2v8H6v-8l-2-2V4z"/>
  </svg>
`;

export const HEART_MINI = (lost = false) =>
  uiAvailable.has('heart') ? uiImg('heart', `mini-heart${lost ? ' mini-heart-lost' : ''}`) :
  `<svg viewBox="0 0 24 24" class="mini-heart${lost ? ' mini-heart-lost' : ''}"><path d="M12 21 C 5 15.5 2 12 2 8.2 C 2 5.2 4.3 3 7.1 3 C 9.1 3 10.8 4.1 12 5.9 C 13.2 4.1 14.9 3 16.9 3 C 19.7 3 22 5.2 22 8.2 C 22 12 19 15.5 12 21 Z"/></svg>`;

export function pipsHtml(value) {
  const pips = DIE_PIP_MAP[value] || DIE_PIP_MAP[1];
  let html = '';
  for (let i = 0; i < 9; i++) html += `<span class="${pips.includes(i) ? 'pip' : ''}"></span>`;
  return html;
}

export function miniDie(n) {
  return `<span class="mini-die">${pipsHtml(n)}</span>`;
}

export function miniTile(extra = '', cls = '') {
  return `<span class="mini-tile ${cls}">${extra}</span>`;
}

// Trofeo plano para la pantalla final (sin emojis)
export let TROPHY_SVG = `
<svg class="trophy-svg" viewBox="0 0 32 32" aria-hidden="true">
  <path d="M9 4h14v7a7 7 0 0 1-14 0V4z" fill="#ffcf57" stroke="#8a5a14" stroke-width="2" stroke-linejoin="round"/>
  <path d="M9 7H5v2a5 5 0 0 0 5 5M23 7h4v2a5 5 0 0 1-5 5" fill="none" stroke="#8a5a14" stroke-width="2" stroke-linecap="round"/>
  <path d="M16 18v5M11 28h10l-1.5-5h-7z" fill="#ffcf57" stroke="#8a5a14" stroke-width="2" stroke-linejoin="round"/>
  <path d="M12.5 6.5v4" stroke="#fff6d0" stroke-width="2" stroke-linecap="round"/>
</svg>`;

// Comprueba que imagenes hay en assets/ui/ y las pone en lugar de los dibujos. onChange: volver a pintar.
export function initUiIcons(onChange = () => {}) {
  UI_ICON_IDS.forEach((id) => {
    const probe = new Image();
    probe.onload = () => {
      uiAvailable.add(id);
      if (id === 'heart') SHIELD_SVG = uiImg('heart', 'shield-svg heart-svg');
      if (id === 'crown') CROWN_SVG = uiImg('crown', 'host-crown-svg');
      if (id === 'pencil') EDIT_PENCIL_SVG = uiImg('pencil', 'edit-pencil-svg');
      if (id === 'horse') DIE_ANIMAL_SVG = uiImg('horse', 'horse-icon');
      if (id === 'trophy') TROPHY_SVG = uiImg('trophy', 'trophy-svg');
      if (id === 'arrow-btn') {
        ARROW_UP_SVG = uiImg('arrow-btn', 'ui-svg-sm');
        ARROW_DOWN_SVG = uiImg('arrow-btn', 'ui-svg-sm arrow-down-flip');
      }
      // Iconos fijos del HTML (engranaje, movil girando): el contenedor lleva data-ui-icon
      document.querySelectorAll(`[data-ui-icon="${id}"] > svg`).forEach((svg) => {
        svg.insertAdjacentHTML('afterend', uiImg(id, svg.getAttribute('class') || ''));
        svg.remove();
      });
      onChange(id);
    };
    probe.src = uiIconUrl(id);
  });
}
