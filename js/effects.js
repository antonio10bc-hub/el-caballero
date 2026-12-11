// Efectos visuales sueltos (solo DOM): destellos de borde, corazon roto, explosion, fichas volando...
// No conocen el estado de la partida: reciben lo que necesitan como argumentos.
import { sound } from './audio.js';
import { hasUiIcon, uiIconUrl } from './ui/icons.js';

// Corazon que se parte por la mitad en el centro de la pantalla
export function playHeartBreak(damage) {
  damage = Math.max(0, Math.round(Number(damage) || 0));
  const heart = 'M12 21 C 5 15.5 2 12 2 8.2 C 2 5.2 4.3 3 7.1 3 C 9.1 3 10.8 4.1 12 5.9 C 13.2 4.1 14.9 3 16.9 3 C 19.7 3 22 5.2 22 8.2 C 22 12 19 15.5 12 21 Z';
  const crack = '12,5.9 10.4,9 13.2,12 10.8,15 12.6,18 12,21';
  const half = (side) => `<svg viewBox="0 0 24 24" class="hb-half hb-${side}"><clipPath id="hb-clip-${side}"><polygon points="${
    side === 'l' ? `0,0 12,0 ${crack} 12,24 0,24` : `24,0 12,0 ${crack} 12,24 24,24`
  }"/></clipPath><path d="${heart}" clip-path="url(#hb-clip-${side})" fill="#ef6b6b" stroke="#4a2c1a" stroke-width="0.9" stroke-linejoin="round"/><path d="M6.5 6.2 C 5.4 6.6 4.8 7.6 4.9 8.8" fill="none" stroke="#ffd2cc" stroke-width="1.6" stroke-linecap="round" clip-path="url(#hb-clip-${side})"/></svg>`;
  // Con imagen propia de corazon (assets/ui/heart.png): la misma grieta recortando la imagen
  const crackPct = '50% 24.6%, 43.3% 37.5%, 55% 50%, 45% 62.5%, 52.5% 75%, 50% 87.5%';
  const halfImg = (side) =>
    `<img src="${uiIconUrl('heart')}" alt="" class="hb-half hb-${side}" style="object-fit:contain;clip-path:polygon(${
      side === 'l' ? `0 0, 50% 0, ${crackPct}, 50% 100%, 0 100%` : `100% 0, 50% 0, ${crackPct}, 50% 100%, 100% 100%`
    })">`;
  const halves = hasUiIcon('heart') ? halfImg('l') + halfImg('r') : half('l') + half('r');
  const el = document.createElement('div');
  el.className = 'heart-break';
  el.innerHTML = `<div class="hb-heart">${halves}</div><span class="hb-label">−${damage}</span>`;
  document.body.appendChild(el);
  sound.playHeartBreak();
  setTimeout(() => el.remove(), 1900);
}

// Destello en los bordes de la pantalla (naranja: aqui esta el caballo; rojo: pierdes vidas)
export function flashScreenEdges(kind) {
  const el = document.createElement('div');
  el.className = `edge-flash edge-flash-${kind}`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1100);
}

// Destello naranja por cada paso del caballo, en el movil donde cae: si salta a otro
// movil, el destello salta con el. Un solo elemento que se reinicia en cada paso.
const edgePulseEls = {};
export function pulseEdges(color = 'orange', strong = false) {
  let el = edgePulseEls[color];
  if (!el || !el.isConnected) {
    el = document.createElement('div');
    el.className = `edge-flash edge-flash-${color} edge-flash-step`;
    document.body.appendChild(el);
    edgePulseEls[color] = el;
  }
  el.classList.remove('edge-flash-step-on', 'edge-flash-strong');
  void el.offsetWidth;
  el.classList.add('edge-flash-step-on');
  if (strong) el.classList.add('edge-flash-strong');
}

// VFX sobre la casilla del caballo: onda y rayos naranjas
export function playKnightBurst(card) {
  const r = card.getBoundingClientRect();
  const fx = document.createElement('div');
  fx.className = 'knight-burst';
  fx.style.left = `${r.left + r.width / 2}px`;
  fx.style.top = `${r.top + r.height / 2}px`;
  fx.style.setProperty('--size', `${Math.max(r.width, r.height) * 1.1}px`);
  fx.innerHTML = '<span class="kb-rays"></span><span class="kb-ring"></span><span class="kb-ring kb-ring-2"></span>';
  document.body.appendChild(fx);
  setTimeout(() => fx.remove(), 1300);
}

export function flyTiles(count, from, toRect, { stagger = 120, duration = 700, arc = -120, big = false, icon = '', onEach } = {}) {
  const tx = toRect.left + toRect.width / 2;
  const ty = toRect.top + toRect.height / 2;
  for (let i = 0; i < count; i++) {
    const el = document.createElement('div');
    el.className = `fly-tile ${i % 2 ? 'fly-tile-alt' : ''} ${big ? 'fly-tile-big' : ''}`;
    if (icon) el.innerHTML = icon;
    document.body.appendChild(el);
    const fx = from.x + (i - (count - 1) / 2) * 14;
    const mx = (fx + tx) / 2;
    const my = Math.min(from.y, ty) + arc;
    const spin = (i % 2 ? -1 : 1) * (300 + i * 40);
    const anim = el.animate(
      [
        { transform: `translate(${fx}px, ${from.y}px) translate(-50%, -50%) rotate(0deg) scale(1)` },
        { transform: `translate(${mx}px, ${my}px) translate(-50%, -50%) rotate(${spin / 2}deg) scale(${big ? 1.5 : 1.2})`, offset: 0.5 },
        { transform: `translate(${tx}px, ${ty}px) translate(-50%, -50%) rotate(${spin}deg) scale(0.7)` },
      ],
      { duration, delay: i * stagger, easing: 'cubic-bezier(0.3, 0, 0.4, 1)', fill: 'both' }
    );
    anim.onfinish = () => {
      el.remove();
      if (onEach) onEach(i);
    };
  }
}

export function bounce(el) {
  if (!el) return;
  el.classList.remove('bounce-hit');
  void el.offsetWidth;
  el.classList.add('bounce-hit');
}

// ¡PUM! Destello, onda, texto y trozos voxel saliendo despedidos + temblor de pantalla
export function playBombExplosion(card, damage) {
  damage = Math.max(0, Math.round(Number(damage) || 0));
  const r = card ? card.getBoundingClientRect() : null;
  const x = r ? r.left + r.width / 2 : window.innerWidth / 2;
  const y = r ? r.top + r.height / 2 : window.innerHeight / 2;
  const fx = document.createElement('div');
  fx.className = 'boom-fx';
  fx.style.left = `${x}px`;
  fx.style.top = `${y}px`;
  fx.innerHTML = `<span class="boom-flash"></span><span class="boom-ring"></span><strong class="boom-text">¡PUM!</strong><small class="boom-sub">-${damage} vidas</small>`;
  document.body.appendChild(fx);
  const colors = ['#3a3448', '#5c5670', '#ffc840', '#ff8a3c', '#e2785f', '#fff4e0'];
  for (let i = 0; i < 18; i++) {
    const d = document.createElement('span');
    d.className = 'boom-debris';
    d.style.background = colors[i % colors.length];
    const size = 8 + Math.random() * 12;
    d.style.width = `${size}px`;
    d.style.height = `${size}px`;
    fx.appendChild(d);
    const ang = (i / 18) * Math.PI * 2 + Math.random() * 0.4;
    const dist = 90 + Math.random() * 110;
    d.animate(
      [
        { transform: 'translate(-50%, -50%) rotate(0deg) scale(1)', opacity: 1 },
        {
          transform: `translate(calc(-50% + ${Math.cos(ang) * dist}px), calc(-50% + ${Math.sin(ang) * dist + 40}px)) rotate(${360 + Math.random() * 360}deg) scale(0.4)`,
          opacity: 0,
        },
      ],
      { duration: 900 + Math.random() * 300, easing: 'cubic-bezier(0.1, 0.7, 0.3, 1)', fill: 'forwards' }
    );
  }
  const shell = document.getElementById('app');
  shell.classList.remove('screen-shake');
  void shell.offsetWidth;
  shell.classList.add('screen-shake');
  setTimeout(() => sound.playBombDebris(), 140);
  setTimeout(() => fx.remove(), 1700);
}
