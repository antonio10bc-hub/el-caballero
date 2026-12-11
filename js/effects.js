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

// Escudo que para el golpe: cupula azul sobre la casilla que aguanta el pison, onda y el escudo
// partiendose en dos. En el movil del dueno, ademas, un brillo azul suave en los bordes.
// Todo va en una capa fija del tamano de la pantalla con overflow oculto: nunca desborda.
export function playShieldBlock(card, { mine = false } = {}) {
  if (!card || typeof card.getBoundingClientRect !== 'function') return;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const r = card.getBoundingClientRect();
  const layer = document.createElement('div');
  layer.className = 'shield-block-fx';
  layer.setAttribute('aria-hidden', 'true');
  Object.assign(layer.style, { position: 'fixed', inset: '0', overflow: 'hidden', pointerEvents: 'none', zIndex: '1500' });
  const size = Math.min(Math.max(r.width, r.height) * 1.25, Math.min(window.innerWidth, window.innerHeight) * 0.9);
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const place = (el, w, h = w) =>
    Object.assign(el.style, { position: 'absolute', left: `${cx - w / 2}px`, top: `${cy - h / 2}px`, width: `${w}px`, height: `${h}px` });

  const dome = document.createElement('div');
  place(dome, size);
  Object.assign(dome.style, {
    borderRadius: '50%',
    background: 'radial-gradient(circle at 38% 32%, rgba(255,255,255,.85) 0 8%, rgba(150,205,255,.55) 22%, rgba(60,140,235,.38) 55%, rgba(40,110,220,.15) 70%, transparent 72%)',
    boxShadow: '0 0 0 3px rgba(90,170,255,.9) inset',
  });
  const ring = document.createElement('div');
  place(ring, size);
  Object.assign(ring.style, { borderRadius: '50%', border: '4px solid #5fb0ff' });
  const icon = (side) => {
    const el = document.createElement('div');
    place(el, size * 0.46);
    const clip = side === 'l' ? 'polygon(0 0, 52% 0, 44% 35%, 56% 60%, 46% 100%, 0 100%)' : 'polygon(52% 0, 100% 0, 100% 100%, 46% 100%, 56% 60%, 44% 35%)';
    el.style.clipPath = clip;
    el.innerHTML =
      '<svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M12 2.5 4 5.6v6.1c0 4.7 3.3 8.6 8 9.8 4.7-1.2 8-5.1 8-9.8V5.6z" fill="#4f9cf0" stroke="#1d4f8f" stroke-width="1.4" stroke-linejoin="round"/><path d="M12 5.2 6.6 7.3v4.4c0 3.3 2.2 6 5.4 7z" fill="#8cc6ff"/></svg>';
    return el;
  };
  const left = icon('l');
  const right = icon('r');
  layer.append(dome, ring, left, right);
  if (mine) {
    const glow = document.createElement('div');
    Object.assign(glow.style, {
      position: 'absolute',
      inset: '0',
      background: 'radial-gradient(ellipse at center, transparent 55%, rgba(70,150,240,.45) 85%, rgba(50,130,235,.7) 100%)',
    });
    layer.prepend(glow);
    glow.animate([{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], { duration: 1100, easing: 'ease-out', fill: 'forwards' });
  }
  document.body.appendChild(layer);

  const total = reduced ? 700 : 1300;
  if (reduced) {
    layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: total, easing: 'ease-out', fill: 'forwards' });
  } else {
    dome.animate(
      [
        { transform: 'scale(.35)', opacity: 0 },
        { transform: 'scale(1.08)', opacity: 1, offset: 0.22 },
        { transform: 'scale(.96)', opacity: 1, offset: 0.34 },
        { transform: 'scale(1)', opacity: 0.95, offset: 0.55 },
        { transform: 'scale(1.12)', opacity: 0 },
      ],
      { duration: total, easing: 'ease-out', fill: 'forwards' }
    );
    ring.animate(
      [
        { transform: 'scale(.6)', opacity: 0 },
        { transform: 'scale(.9)', opacity: 1, offset: 0.25 },
        { transform: 'scale(1.35)', opacity: 0 },
      ],
      { duration: total * 0.8, delay: 120, easing: 'ease-out', fill: 'forwards' }
    );
    const crack = (el, dx, rot) =>
      el.animate(
        [
          { transform: 'translate(0,0) scale(.4) rotate(0)', opacity: 0 },
          { transform: 'translate(0,0) scale(1.1) rotate(0)', opacity: 1, offset: 0.2 },
          { transform: 'translate(0,0) scale(1) rotate(0)', opacity: 1, offset: 0.5 },
          { transform: `translate(${dx}px, ${size * 0.22}px) scale(.95) rotate(${rot}deg)`, opacity: 0 },
        ],
        { duration: total, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' }
      );
    crack(left, -size * 0.16, -24);
    crack(right, size * 0.16, 24);
  }
  setTimeout(() => layer.remove(), total + 250);
}
