// Como se juega: tres paginas (la mesa, el caballo y las fichas especiales)
import { TILE_KINDS } from './rules.js';
import { tileIconHtml } from './tileIcons.js';
import { DIE_ANIMAL_SVG, HEART_MINI, TROPHY_SVG, miniDie, miniTile } from './ui/icons.js';
import { PLAYER_COLORS, miniBadge } from './ui/colors.js';

let HOWTO_PAGES = [];
let howtoPage = 0;

export function buildHowTo(els, { maxDieValue, tileKindIcon }) {
  if (els.howtoGrid.dataset.built) return;
  els.howtoGrid.dataset.built = '1';
  const bagArt = els.bagTap.querySelector('.bag-svg').outerHTML;
  const ring = `<svg viewBox="-3 -3 106 76" class="howto-ring">
      <ellipse cx="50" cy="35" rx="30" ry="21" fill="#f1dcb6"/>
      <ellipse cx="50" cy="35" rx="40" ry="29" fill="none" stroke="#d98e16" stroke-width="2" stroke-dasharray="4 4"/>
      <path d="M86 26 l4 6 l-7 1" fill="none" stroke="#d98e16" stroke-width="2.4" stroke-linecap="round"/>
      ${[[50, 6], [90, 35], [50, 64], [10, 35]]
        .map(([x, y], i) => `<rect x="${x - 10}" y="${y - 6}" width="20" height="12" rx="3" fill="${PLAYER_COLORS[i].bg}" stroke="#3d2b1f" stroke-width="1.6"/>`)
        .join('')}
    </svg>`;
  const step = (n, art, text) =>
    `<div class="howto-step"><span class="howto-num">${n}</span><div class="howto-art">${art}</div><p>${text}</p></div>`;
  const dice = maxDieValue > 3 ? `${miniDie(1)}${miniDie(3)}${miniDie(6)}` : `${miniDie(1)}${miniDie(2)}${miniDie(3)}`;
  const hop = `<span class="howto-hop"><span class="howto-horse">${DIE_ANIMAL_SVG}</span><svg viewBox="0 0 90 20" class="howto-arcs"><path d="M8 18 Q22 0 36 18 M36 18 Q50 0 64 18 M64 18 Q76 4 86 14" fill="none" stroke="#d98e16" stroke-width="2.4" stroke-dasharray="3 3"/></svg><span class="howto-tiles">${miniTile()}${miniTile('', 'mini-tile-alt')}${miniTile()}</span></span>`;
  const special = (kind, effect, text) => {
    const k = TILE_KINDS[kind];
    const icon = tileIconHtml(kind);
    return `<div class="howto-special"><span class="mini-tile howto-special-tile">${icon}</span><div class="howto-special-txt"><b>${k.label}</b><span class="howto-special-fx">${effect}</span><p>${text}</p></div></div>`;
  };
  HOWTO_PAGES = [
    {
      title: 'Cómo se juega',
      html: `<div class="howto-grid">
        ${step(1, ring, 'Poned los móviles en círculo')}
        ${step(2, `<span class="howto-bag">${bagArt}</span>`, 'En tu turno, saca una ficha')}
        ${step(3, `${miniTile()}<span class="howto-arrow">➜</span><span class="howto-stack">${miniBadge(2, 'blue')}${miniBadge(1, 'red')}</span>`, 'Dásela a otro… o quédatela')}
        ${step(4, `<span class="howto-plus">+</span>${miniTile()}${miniTile('', 'mini-tile-alt')}<span class="howto-plus">+</span>`, 'Se coloca a un lado de su fila')}
      </div>`,
    },
    {
      title: 'El caballo',
      html: `<div class="howto-grid">
        ${step(5, dice, `Tira el dado: de 1 a ${maxDieValue}`)}
        ${step(6, hop, 'El caballo salta de móvil en móvil')}
        ${step(7, `${miniTile()}<b class="howto-dmg">−1</b>${HEART_MINI()}`, 'Si cae en una ficha tuya, pierdes 1 vida')}
        ${step(8, `<span class="howto-win">${TROPHY_SVG}</span>${HEART_MINI()}`, 'El último con vidas gana')}
      </div>`,
    },
    {
      title: 'Fichas especiales',
      html: `<div class="howto-specials">
        ${special('bomb', `<b class="howto-dmg">−2</b>${HEART_MINI()}${HEART_MINI()}`, 'Pierdes 2 vidas.')}
        ${special('reverse', `<b class="howto-rev">⇄</b><b class="howto-dmg">−1</b>${HEART_MINI()}`, 'El caballo da la vuelta. Si cae justo aquí, pierdes 1 vida. Solo sale una por partida.')}
        ${special('shield', `<b class="howto-rev">0</b>${HEART_MINI(true)}`, 'Para un golpe y se rompe.')}
        ${special('heal', `<b class="howto-heal">+1</b>${HEART_MINI()}`, 'Ganas 1 vida en vez de perderla.')}
        ${special('ice', `<b class="howto-rev">+1 ➜</b>`, 'Resbala y avanza 1 casilla más.')}
        ${special('spring', `<b class="howto-rev">➜ siguiente</b>`, 'Salta a la primera casilla del jugador siguiente.')}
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
