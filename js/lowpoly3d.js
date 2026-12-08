// Motor 3D Low-Poly estilo PS1/N64 en Canvas 2D puro
// Renderiza una peana octogonal 3D con distintos animales facetados y particulas de impacto

export const ANIMALS = [
  { id: 'horse', label: 'Caballo' },
  { id: 'frog', label: 'Rana' },
  { id: 'fox', label: 'Zorro' },
  { id: 'chicken', label: 'Gallina' },
  { id: 'duck', label: 'Pato' },
  { id: 'sheep', label: 'Oveja' },
];

export function getAnimalLabel(id) {
  const found = ANIMALS.find((a) => a.id === id);
  return found ? found.label : 'Caballo';
}

function makeBox(cx, cy, cz, sx, sy, sz, color) {
  const hx = sx / 2;
  const hy = sy / 2;
  const hz = sz / 2;
  const v = [
    [cx - hx, cy - hy, cz - hz],
    [cx + hx, cy - hy, cz - hz],
    [cx + hx, cy + hy, cz - hz],
    [cx - hx, cy + hy, cz - hz],
    [cx - hx, cy - hy, cz + hz],
    [cx + hx, cy - hy, cz + hz],
    [cx + hx, cy + hy, cz + hz],
    [cx - hx, cy + hy, cz + hz],
  ];
  const faces = [
    [0, 1, 2], [0, 2, 3],
    [5, 4, 7], [5, 7, 6],
    [4, 0, 3], [4, 3, 7],
    [1, 5, 6], [1, 6, 2],
    [3, 2, 6], [3, 6, 7],
    [4, 5, 1], [4, 1, 0],
  ];
  return faces.map(([a, b, c]) => ({ p: [v[a], v[b], v[c]], color }));
}

function makePedestalTriangles() {
  const tris = [];
  const sides = 8;
  const rTop = 0.72;
  const rMid = 0.78;
  const rBot = 0.88;
  const yTop = -0.56;
  const yMid = -0.66;
  const yBot = -0.86;

  for (let i = 0; i < sides; i++) {
    const a1 = (i / sides) * Math.PI * 2;
    const a2 = ((i + 1) / sides) * Math.PI * 2;
    const t1 = [Math.cos(a1) * rTop, yTop, Math.sin(a1) * rTop];
    const t2 = [Math.cos(a2) * rTop, yTop, Math.sin(a2) * rTop];
    const m1 = [Math.cos(a1) * rMid, yMid, Math.sin(a1) * rMid];
    const m2 = [Math.cos(a2) * rMid, yMid, Math.sin(a2) * rMid];
    const b1 = [Math.cos(a1) * rBot, yBot, Math.sin(a1) * rBot];
    const b2 = [Math.cos(a2) * rBot, yBot, Math.sin(a2) * rBot];

    // Tapa superior arenisca miel
    tris.push({ p: [[0, yTop, 0], t2, t1], color: [242, 214, 158] });
    // Bisel dorado calido
    tris.push({ p: [t1, t2, m2], color: [228, 168, 62] });
    tris.push({ p: [t1, m2, m1], color: [228, 168, 62] });
    // Base madera/terracota tostada
    tris.push({ p: [m1, m2, b2], color: [152, 96, 58] });
    tris.push({ p: [m1, b2, b1], color: [152, 96, 58] });
  }
  return tris;
}

const MODEL_CACHE = new Map();

function getModelTriangles(animalId) {
  if (MODEL_CACHE.has(animalId)) return MODEL_CACHE.get(animalId);

  const tris = [...makePedestalTriangles()];

  if (animalId === 'frog') {
    // Rana N64 rechoncha con ojos saltones
    tris.push(...makeBox(0, -0.24, 0, 0.84, 0.44, 0.72, [64, 174, 92]));
    tris.push(...makeBox(0, -0.34, 0.12, 0.64, 0.22, 0.56, [188, 224, 134]));
    tris.push(...makeBox(0, -0.02, 0.14, 0.68, 0.26, 0.5, [76, 192, 102]));
    tris.push(...makeBox(-0.26, 0.2, 0.24, 0.22, 0.22, 0.22, [252, 248, 232]));
    tris.push(...makeBox(0.26, 0.2, 0.24, 0.22, 0.22, 0.22, [252, 248, 232]));
    tris.push(...makeBox(-0.26, 0.2, 0.35, 0.1, 0.1, 0.05, [30, 22, 18]));
    tris.push(...makeBox(0.26, 0.2, 0.35, 0.1, 0.1, 0.05, [30, 22, 18]));
    tris.push(...makeBox(-0.42, -0.4, -0.1, 0.2, 0.32, 0.32, [46, 136, 72]));
    tris.push(...makeBox(0.42, -0.4, -0.1, 0.2, 0.32, 0.32, [46, 136, 72]));
    // Sombrerito rojo picudo guino calido
    tris.push(...makeBox(0, 0.22, -0.02, 0.38, 0.18, 0.34, [218, 78, 56]));
    tris.push(...makeBox(0, 0.38, -0.04, 0.22, 0.2, 0.2, [218, 78, 56]));
  } else if (animalId === 'fox') {
    // Zorro low-poly naranja tostado y crema
    tris.push(...makeBox(0, -0.22, 0, 0.52, 0.42, 0.76, [232, 114, 48]));
    tris.push(...makeBox(0, -0.24, 0.34, 0.36, 0.3, 0.14, [250, 236, 208]));
    tris.push(...makeBox(0, 0.18, 0.34, 0.46, 0.38, 0.42, [242, 126, 56]));
    tris.push(...makeBox(0, 0.12, 0.62, 0.24, 0.18, 0.26, [250, 236, 208]));
    tris.push(...makeBox(0, 0.16, 0.76, 0.1, 0.08, 0.06, [34, 24, 20]));
    tris.push(...makeBox(-0.18, 0.45, 0.28, 0.14, 0.24, 0.12, [74, 46, 36]));
    tris.push(...makeBox(0.18, 0.45, 0.28, 0.14, 0.24, 0.12, [74, 46, 36]));
    tris.push(...makeBox(-0.15, 0.22, 0.55, 0.08, 0.08, 0.04, [34, 24, 20]));
    tris.push(...makeBox(0.15, 0.22, 0.55, 0.08, 0.08, 0.04, [34, 24, 20]));
    tris.push(...makeBox(0, -0.02, -0.56, 0.26, 0.28, 0.46, [242, 126, 56]));
    tris.push(...makeBox(0, 0.04, -0.82, 0.22, 0.22, 0.16, [250, 236, 208]));
    tris.push(...makeBox(-0.16, -0.46, 0.24, 0.13, 0.22, 0.13, [74, 46, 36]));
    tris.push(...makeBox(0.16, -0.46, 0.24, 0.13, 0.22, 0.13, [74, 46, 36]));
    tris.push(...makeBox(-0.16, -0.46, -0.24, 0.13, 0.22, 0.13, [74, 46, 36]));
    tris.push(...makeBox(0.16, -0.46, -0.24, 0.13, 0.22, 0.13, [74, 46, 36]));
  } else if (animalId === 'chicken') {
    // Gallina poligonal crema con cresta roja y pico dorado
    tris.push(...makeBox(0, -0.16, 0, 0.62, 0.54, 0.66, [252, 244, 224]));
    tris.push(...makeBox(0, 0.24, 0.22, 0.38, 0.36, 0.38, [252, 244, 224]));
    tris.push(...makeBox(0, 0.49, 0.22, 0.12, 0.22, 0.28, [218, 56, 48]));
    tris.push(...makeBox(0, 0.1, 0.42, 0.12, 0.12, 0.08, [218, 56, 48]));
    tris.push(...makeBox(0, 0.22, 0.48, 0.16, 0.14, 0.22, [244, 178, 42]));
    tris.push(...makeBox(-0.19, 0.28, 0.34, 0.06, 0.08, 0.08, [32, 22, 18]));
    tris.push(...makeBox(0.19, 0.28, 0.34, 0.06, 0.08, 0.08, [32, 22, 18]));
    tris.push(...makeBox(0, 0.08, -0.44, 0.26, 0.36, 0.26, [232, 218, 192]));
    tris.push(...makeBox(-0.14, -0.48, 0, 0.1, 0.2, 0.1, [234, 152, 34]));
    tris.push(...makeBox(0.14, -0.48, 0, 0.1, 0.2, 0.1, [234, 152, 34]));
  } else if (animalId === 'duck') {
    // Pato real low-poly cabeza verde bosque, cuerpo arena y pico ocre
    tris.push(...makeBox(0, -0.22, -0.02, 0.58, 0.44, 0.82, [198, 182, 154]));
    tris.push(...makeBox(0, -0.18, 0.36, 0.44, 0.34, 0.22, [132, 76, 48]));
    tris.push(...makeBox(0, 0.04, 0.34, 0.34, 0.1, 0.32, [248, 240, 222]));
    tris.push(...makeBox(0, 0.26, 0.34, 0.34, 0.36, 0.36, [44, 122, 72]));
    tris.push(...makeBox(0, 0.2, 0.62, 0.24, 0.12, 0.3, [236, 192, 52]));
    tris.push(...makeBox(-0.17, 0.3, 0.42, 0.05, 0.08, 0.08, [26, 20, 16]));
    tris.push(...makeBox(0.17, 0.3, 0.42, 0.05, 0.08, 0.08, [26, 20, 16]));
    tris.push(...makeBox(0, -0.08, -0.48, 0.32, 0.24, 0.26, [112, 92, 72]));
    tris.push(...makeBox(-0.14, -0.48, 0.04, 0.12, 0.16, 0.18, [224, 134, 38]));
    tris.push(...makeBox(0.14, -0.48, 0.04, 0.12, 0.16, 0.18, [224, 134, 38]));
  } else if (animalId === 'sheep') {
    // Oveja mullida low-poly lana crema y cara oscura calida
    tris.push(...makeBox(0, -0.14, 0, 0.72, 0.58, 0.84, [246, 236, 214]));
    tris.push(...makeBox(0, 0.18, 0.02, 0.58, 0.18, 0.68, [252, 244, 226]));
    tris.push(...makeBox(0, 0.08, 0.48, 0.36, 0.34, 0.36, [66, 54, 48]));
    tris.push(...makeBox(0, 0.28, 0.44, 0.38, 0.14, 0.32, [252, 244, 226]));
    tris.push(...makeBox(-0.24, 0.12, 0.46, 0.16, 0.1, 0.12, [66, 54, 48]));
    tris.push(...makeBox(0.24, 0.12, 0.46, 0.16, 0.1, 0.12, [66, 54, 48]));
    tris.push(...makeBox(-0.11, 0.14, 0.67, 0.08, 0.08, 0.04, [250, 244, 230]));
    tris.push(...makeBox(0.11, 0.14, 0.67, 0.08, 0.08, 0.04, [250, 244, 230]));
    tris.push(...makeBox(-0.2, -0.46, 0.26, 0.14, 0.22, 0.14, [66, 54, 48]));
    tris.push(...makeBox(0.2, -0.46, 0.26, 0.14, 0.22, 0.14, [66, 54, 48]));
    tris.push(...makeBox(-0.2, -0.46, -0.26, 0.14, 0.22, 0.14, [66, 54, 48]));
    tris.push(...makeBox(0.2, -0.46, -0.26, 0.14, 0.22, 0.14, [66, 54, 48]));
  } else {
    // Caballo por defecto: marfil calido, crin terracota/carmesi y silla dorada
    tris.push(...makeBox(0, -0.2, 0, 0.56, 0.44, 0.86, [242, 228, 200]));
    tris.push(...makeBox(0, -0.1, -0.02, 0.6, 0.28, 0.34, [212, 74, 52]));
    tris.push(...makeBox(0, 0.06, -0.02, 0.44, 0.08, 0.3, [242, 184, 54]));
    tris.push(...makeBox(0, 0.26, 0.28, 0.34, 0.56, 0.34, [242, 228, 200]));
    tris.push(...makeBox(0, 0.48, 0.52, 0.3, 0.28, 0.46, [226, 206, 174]));
    tris.push(...makeBox(0, 0.54, 0.04, 0.16, 0.44, 0.24, [212, 68, 48]));
    tris.push(...makeBox(-0.12, 0.7, 0.26, 0.1, 0.18, 0.1, [226, 206, 174]));
    tris.push(...makeBox(0.12, 0.7, 0.26, 0.1, 0.18, 0.1, [226, 206, 174]));
    tris.push(...makeBox(-0.15, 0.52, 0.46, 0.05, 0.08, 0.08, [34, 22, 16]));
    tris.push(...makeBox(0.15, 0.52, 0.46, 0.05, 0.08, 0.08, [34, 22, 16]));
    tris.push(...makeBox(0, -0.1, -0.52, 0.16, 0.34, 0.2, [212, 68, 48]));
    tris.push(...makeBox(-0.18, -0.46, 0.28, 0.14, 0.24, 0.14, [108, 72, 48]));
    tris.push(...makeBox(0.18, -0.46, 0.28, 0.14, 0.24, 0.14, [108, 72, 48]));
    tris.push(...makeBox(-0.18, -0.46, -0.28, 0.14, 0.24, 0.14, [108, 72, 48]));
    tris.push(...makeBox(0.18, -0.46, -0.28, 0.14, 0.24, 0.14, [108, 72, 48]));
  }

  MODEL_CACHE.set(animalId, tris);
  return tris;
}

export function renderLowPolyPeana(canvas, animalId, angle, hopProgress = 1, particles = null) {
  const ctx = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const tris = getModelTriangles(animalId);
  const cosY = Math.cos(angle);
  const sinY = Math.sin(angle);
  const cosX = Math.cos(0.34);
  const sinX = Math.sin(0.34);

  // Salto elastico suave al aterrizar
  let offsetY = 0;
  let scaleX = 1;
  let scaleY = 1;
  if (hopProgress < 1) {
    if (hopProgress < 0.55) {
      const k = hopProgress / 0.55;
      offsetY = (1 - k * k) * 0.52;
      scaleX = 0.88 + 0.12 * k;
      scaleY = 1.12 - 0.12 * k;
    } else {
      const k = (hopProgress - 0.55) / 0.45;
      const squash = Math.sin(k * Math.PI);
      scaleX = 1 + squash * 0.11;
      scaleY = 1 - squash * 0.11;
    }
  }

  // Sombra poligonal debajo de la peana
  const shadowScale = Math.max(0.55, 1 - offsetY * 0.65);
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.81, w * 0.28 * shadowScale, h * 0.08 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(28, 13, 6, 0.42)';
  ctx.fill();

  const projected = [];
  for (const tri of tris) {
    const pts = tri.p.map(([x, y, z]) => {
      const sx0 = x * scaleX;
      const sy0 = (y + 0.84) * scaleY - 0.84 + offsetY;
      const sz0 = z * scaleX;

      const rx = sx0 * cosY - sz0 * sinY;
      const rz = sx0 * sinY + sz0 * cosY;
      const ry = sy0 * cosX - rz * sinX;
      const rz2 = sy0 * sinX + rz * cosX;

      const fov = 2.6 / (3.1 - rz2);
      // Snap de vertices PS1 cada 2px para look retro nitido
      const sx = Math.round((w * 0.5 + rx * fov * (w * 0.34)) * 0.5) * 2;
      const sy = Math.round((h * 0.54 - ry * fov * (h * 0.34)) * 0.5) * 2;
      return { x: rx, y: ry, z: rz2, sx, sy };
    });

    const ux = pts[1].x - pts[0].x;
    const uy = pts[1].y - pts[0].y;
    const uz = pts[1].z - pts[0].z;
    const vx = pts[2].x - pts[0].x;
    const vy = pts[2].y - pts[0].y;
    const vz = pts[2].z - pts[0].z;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;

    // Luz calida de atardecer arriba-derecha
    const dot = (nx * 0.42 + ny * 0.76 + nz * 0.5) / len;
    const shade = Math.max(0.45, Math.min(1.18, 0.58 + dot * 0.56));
    const depth = (pts[0].z + pts[1].z + pts[2].z) / 3;

    // Toque dorado calido en las caras iluminadas
    const r = Math.min(255, Math.round(tri.color[0] * shade + (dot > 0.35 ? 12 : 0)));
    const g = Math.min(255, Math.round(tri.color[1] * shade + (dot > 0.35 ? 6 : 0)));
    const b = Math.min(255, Math.round(tri.color[2] * shade));

    projected.push({
      pts,
      depth,
      fill: `rgb(${r},${g},${b})`,
    });
  }

  projected.sort((a, b) => a.depth - b.depth);
  for (const item of projected) {
    ctx.beginPath();
    ctx.moveTo(item.pts[0].sx, item.pts[0].sy);
    ctx.lineTo(item.pts[1].sx, item.pts[1].sy);
    ctx.lineTo(item.pts[2].sx, item.pts[2].sy);
    ctx.closePath();
    ctx.fillStyle = item.fill;
    ctx.fill();
  }

  // Particulas poligonales de impacto dorado
  if (particles && particles.length > 0) {
    for (const pt of particles) {
      if (pt.life <= 0) continue;
      const size = Math.max(2, Math.round(pt.size * pt.life));
      ctx.fillStyle = pt.color;
      ctx.globalAlpha = Math.max(0, Math.min(1, pt.life));
      ctx.fillRect(Math.round(pt.x - size / 2), Math.round(pt.y - size / 2), size, size);
    }
    ctx.globalAlpha = 1;
  }
}

export function createImpactParticles(w, h) {
  const colors = ['#fff2a6', '#f4b838', '#f08c38', '#ffd966'];
  const list = [];
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2 + (Math.random() * 0.3 - 0.15);
    const speed = 1.4 + Math.random() * 2.1;
    list.push({
      x: w * 0.5 + Math.cos(ang) * (w * 0.12),
      y: h * 0.76 + Math.sin(ang) * (h * 0.04),
      vx: Math.cos(ang) * speed,
      vy: -1.4 - Math.random() * 2.2,
      size: 5 + Math.random() * 4,
      life: 1.0,
      color: colors[i % colors.length],
    });
  }
  return list;
}

export function stepParticles(particles) {
  let alive = false;
  for (const pt of particles) {
    if (pt.life <= 0) continue;
    pt.x += pt.vx;
    pt.y += pt.vy;
    pt.vy += 0.16;
    pt.life -= 0.045;
    if (pt.life > 0) alive = true;
  }
  return alive;
}
