// ==================== ICONOS DE LAS FICHAS (CASILLAS) ====================
// Unico punto de entrada de los iconos de ficha en todo el juego: tablero, bolsa, ficha sacada,
// selector de jugador, fichas volando, ayuda de la bolsa, tutorial y pantalla final.
//
// Para cambiar los dibujos NO hace falta tocar codigo: sustituye los archivos de assets/tiles/
// (uno por tipo, mismo nombre). Lee assets/tiles/README.md para el estilo y las medidas.
// La casilla base usa normal.svg; las fichas especiales usan PNG con fondo transparente.

export const TILE_ICON_DIR = 'assets/tiles';

// Ruta del icono de un tipo de ficha (id de TILE_KINDS: normal, bomb, reverse, shield, heal, ice, spring)
export function tileIconUrl(kind) {
  // Solo ids sencillos: el tipo puede llegar de otro movil y acaba dentro de un innerHTML
  const id = /^[a-z]{1,12}$/.test(kind || '') ? kind : 'normal';
  const ext = id === 'normal' ? 'svg' : 'png';
  return `${TILE_ICON_DIR}/${id}.${ext}`;
}

// HTML del icono listo para insertar. Las medidas las pone el contenedor (clase .tile-icon en styles.css).
export function tileIconHtml(kind, extraClass = '') {
  return `<img class="tile-icon${extraClass ? ` ${extraClass}` : ''}" src="${tileIconUrl(kind)}" alt="" draggable="false">`;
}
