// Como se juega: dos paginas (las ilustraciones de la partida y las fichas especiales)
import { TILE_KINDS } from './rules.js';
import { DIE_ANIMAL_SVG, HEART_MINI, miniTile } from './ui/icons.js';

let HOWTO_PAGES = [];
let howtoPage = 0;

// Las 3 ilustraciones de la partida (assets/howto): las usan la primera pagina de Como se juega y la
// pantalla de "listos" al empezar. El texto va aparte (no dentro de la imagen) para que se lea nitido.
export const HOWTO_ILLUSTRATIONS = [
  { src: 'assets/howto/bag.webp', text: 'Saca fichas y repártelas como quieras' },
  { src: 'assets/howto/jump.webp', text: 'Tira el dado y el caballo saltará entre los móviles' },
  { src: 'assets/howto/hit.webp', text: 'Si el caballo cae en una casilla tuya, te quita una vida' },
];

// Una vineta con numero, ilustracion y texto (cls: prefijo de clases, howto o briefing)
export function illustrationCard(cls, n, { src, text }) {
  return `<div class="${cls}-illu-card"><span class="${cls}-num">${n}</span><img class="${cls}-illu" src="${src}" alt="" width="960" height="575" decoding="async"><p>${text}</p></div>`;
}

export function buildHowTo(els) {
  if (els.howtoGrid.dataset.built) return;
  els.howtoGrid.dataset.built = '1';
  const special = (kind, effect, text) => {
    const k = TILE_KINDS[kind];
    // Ilustracion de la ficha (assets/howto/special-*.webp, recortada de la lamina de fichas especiales)
    return `<div class="howto-special"><img class="howto-special-illu" src="assets/howto/special-${kind}.webp" alt="" width="320" height="280" decoding="async"><div class="howto-special-txt"><b>${k.label}</b><span class="howto-special-fx">${effect}</span><p>${text}</p></div></div>`;
  };
  HOWTO_PAGES = [
    {
      title: 'Cómo se juega',
      html: `<div class="howto-illus">${HOWTO_ILLUSTRATIONS.map((il, i) => illustrationCard('howto', i + 1, il)).join('')}</div>`,
    },
    {
      title: 'Fichas especiales',
      html: `<div class="howto-specials">
        ${special('bomb', `<b class="howto-dmg">−2</b>${HEART_MINI()}${HEART_MINI()}`, 'Pierdes 2 vidas.')}
        ${special('reverse', `<b class="howto-rev">⇄</b><b class="howto-dmg">−1</b>${HEART_MINI()}`, 'Da la vuelta. Si cae justo aquí, pierdes 1 vida. Solo una por partida.')}
        ${special('shield', `<b class="howto-rev">0</b>${HEART_MINI(true)}`, 'Para un golpe y se rompe.')}
        ${special('heal', `<b class="howto-heal">+1</b>${HEART_MINI()}`, 'Ganas 1 vida en vez de perderla.')}
        ${special('ice', `<b class="howto-rev">+1 ➜</b>`, 'Resbala y avanza 1 casilla más.')}
        ${special('spring', `<b class="howto-rev">➜ siguiente</b>`, 'Salta a la primera casilla del siguiente jugador.')}
      </div>`,
    },
  ];
  els.howtoGrid.innerHTML = HOWTO_PAGES.map((pg, i) => `<div class="howto-page" data-page="${i}">${pg.html}</div>`).join('');
  els.howtoDots.innerHTML = HOWTO_PAGES.map((_, i) => `<button type="button" class="howto-dot" data-page="${i}" aria-label="Página ${i + 1}"></button>`).join('');
}

export function showHowToPage(els, i) {
  howtoPage = Math.max(0, Math.min(HOWTO_PAGES.length - 1, i));
  els.howtoGrid.querySelectorAll('.howto-page').forEach((el) => {
    el.hidden = Number(el.dataset.page) !== howtoPage;
  });
  els.howtoDots.querySelectorAll('.howto-dot').forEach((el) => {
    el.classList.toggle('is-on', Number(el.dataset.page) === howtoPage);
  });
  els.howtoTitle.textContent = HOWTO_PAGES[howtoPage].title;
  els.btnHowtoPrev.disabled = howtoPage === 0;
  const last = howtoPage === HOWTO_PAGES.length - 1;
  els.btnHowtoNext.textContent = last ? '¡A jugar!' : 'Siguiente ›';
}

export function bindHowTo(els, sound, { onClose } = {}) {
  els.btnHowtoPrev.addEventListener('click', () => {
    if (howtoPage > 0) {
      sound.playPageFlip();
      showHowToPage(els, howtoPage - 1);
    }
  });
  els.btnHowtoNext.addEventListener('click', () => {
    if (howtoPage >= HOWTO_PAGES.length - 1) {
      sound.playConfirm();
      els.howto.hidden = true;
      onClose?.();
    } else {
      sound.playPageFlip();
      showHowToPage(els, howtoPage + 1);
    }
  });
  els.howtoDots.addEventListener('click', (e) => {
    const d = e.target.closest('[data-page]');
    if (!d) return;
    const next = Number(d.dataset.page);
    if (next !== howtoPage) {
      sound.playPageFlip();
      showHowToPage(els, next);
    }
  });
  // Deslizar para cambiar de pagina
  let howtoTouchX = null;
  els.howtoGrid.addEventListener('touchstart', (e) => { howtoTouchX = e.touches[0].clientX; }, { passive: true });
  els.howtoGrid.addEventListener('touchend', (e) => {
    if (howtoTouchX === null) return;
    const dx = e.changedTouches[0].clientX - howtoTouchX;
    howtoTouchX = null;
    if (Math.abs(dx) > 40) {
      const next = Math.max(0, Math.min(HOWTO_PAGES.length - 1, howtoPage + (dx < 0 ? 1 : -1)));
      if (next !== howtoPage) {
        sound.playPageFlip();
        showHowToPage(els, next);
      }
    }
  }, { passive: true });
}

// Probabilidad en %: las que pueden salir nunca se ven como 0 % (minimo "<1 %")
export function formatOdds(p) {
  if (!(p > 0)) return '0 %';
  const pct = p * 100;
  if (pct < 1) return '<1 %';
  return `${Math.round(pct)} %`;
}

// Ayuda de la bolsa: cada ficha, su efecto, su probabilidad real de salir ahora (opcion de
// especiales de la sala y tipos al maximo incluidos, ver tileDrawOdds) y su maximo en la mesa
export function renderBagInfo(els, { onBoard, drawn = {}, odds = {}, tileKindIcon }) {
  const effect = {
    normal: `<b>−1</b>${HEART_MINI()}`,
    bomb: `<b>−2</b>${HEART_MINI()}${HEART_MINI()}`,
    reverse: `<b class="bag-info-rev">⇄</b><b>−1</b>${HEART_MINI()}`,
    shield: `<b class="bag-info-rev">0</b>${HEART_MINI(true)}`,
    heal: `<b class="bag-info-heal">+1</b>${HEART_MINI()}`,
    ice: `<b class="bag-info-rev">+1 ➜</b>`,
    spring: `<b class="bag-info-rev">➜ #</b>`,
  };
  els.bagInfo.innerHTML =
    `<div class="bag-info-head"><span class="howto-horse">${DIE_ANIMAL_SVG}</span><span class="howto-arrow">➜</span>${miniTile()}<span class="howto-arrow">=</span></div>` +
    Object.entries(TILE_KINDS)
      .map(([id, k]) => {
        const usedUp = k.perGame && (drawn[id] || 0) >= k.perGame;
        const limit = usedUp ? '<span class="bag-info-max">agotada</span>' : k.max ? `<span class="bag-info-max">${onBoard[id] || 0}/${k.max}</span>` : '<span class="bag-info-max">∞</span>';
        return `<div class="bag-info-row"><span class="bag-info-icon">${tileKindIcon(id)}</span><span class="bag-info-name">${k.label}</span><span class="bag-info-fx">${effect[id] || ''}</span><span class="bag-info-odds" title="Probabilidad de que salga ahora">${formatOdds(odds[id])}</span>${limit}</div>`;
      })
      .join('');
}
