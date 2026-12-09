// ==================== ICONOS DE LAS FICHAS (CASILLAS) ====================
// Unico punto de entrada de los iconos de ficha en todo el juego: tablero, bolsa, ficha sacada,
// selector de jugador, fichas volando, ayuda de la bolsa, tutorial y pantalla final.
//
// Para cambiar los dibujos NO hace falta tocar codigo: sustituye los archivos de assets/tiles/
// (uno por tipo, mismo nombre). Lee assets/tiles/README.md para el estilo y las medidas.
// Si se anade un tipo nuevo en js/rules.js (TILE_KINDS), basta con crear assets/tiles/<id>.svg.

export const TILE_ICON_DIR = 'assets/tiles';

// Ruta del icono de un tipo de ficha (id de TILE_KINDS: normal, bomb, reverse, shield, heal, ice, spring)
export function tileIconUrl(kind) {
  return `${TILE_ICON_DIR}/${kind || 'normal'}.svg`;
}

// HTML del icono listo para insertar. Las medidas las pone el contenedor (clase .tile-icon en styles.css).
export function tileIconHtml(kind, extraClass = '') {
  return `<img class="tile-icon${extraClass ? ` ${extraClass}` : ''}" src="${tileIconUrl(kind)}" alt="" draggable="false">`;
}
