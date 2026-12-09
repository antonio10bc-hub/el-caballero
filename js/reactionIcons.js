// ==================== ICONOS DE LAS REACCIONES ====================
// Unico punto de entrada de las caras que se mandan los jugadores (menu, burbuja y cara grande).
//
// Para cambiar los dibujos NO hace falta tocar codigo: pon un PNG por reaccion en assets/reactions/
// con el nombre de su id (laugh.png, angry.png, cry.png, clap.png). Lee assets/reactions/README.md.
// Mientras falte una imagen, se muestra su emoji de reserva.

export const REACTION_DIR = 'assets/reactions';

// Orden del menu. id = nombre del archivo; emoji = reserva si no hay imagen
export const REACTIONS = [
  { id: 'laugh', emoji: '😂', label: 'Risa' },
  { id: 'angry', emoji: '😠', label: 'Enfado' },
  { id: 'cry', emoji: '😭', label: 'Llanto' },
  { id: 'clap', emoji: '👏', label: 'Aplauso' },
];

export const REACTION_IDS = REACTIONS.map((r) => r.id);

export function reactionUrl(id) {
  return `${REACTION_DIR}/${id}.png`;
}

// HTML de la cara: la imagen si existe; si falla al cargar, el emoji
export function reactionIconHtml(id, extraClass = '') {
  const r = REACTIONS.find((x) => x.id === id);
  if (!r) return '';
  const cls = `reaction-icon${extraClass ? ` ${extraClass}` : ''}`;
  return `<span class="${cls}" role="img" aria-label="${r.label}"><img src="${reactionUrl(id)}" alt="" draggable="false" onerror="this.replaceWith(document.createTextNode('${r.emoji}'))"></span>`;
}
