// Motor 3D Low-Poly: WebGL con z-buffer real (un unico contexto compartido)
// y Canvas 2D como respaldo si WebGL no esta disponible.
// Con normales exteriores corregidas, backface culling e iluminacion calida luminosa

export const ANIMALS = [
  { id: 'horse', label: 'Caballo' },
  { id: 'frog', label: 'Rana' },
  { id: 'fox', label: 'Zorro' },
  { id: 'chicken', label: 'Gallina' },
  { id: 'duck', label: 'Pato' },
  { id: 'sheep', label: 'Oveja' },
  { id: 'penguin', label: 'Pingüino' },
  { id: 'cat', label: 'Gato' },
  { id: 'crab', label: 'Cangrejo' },
  { id: 'capybara', label: 'Capibara' },
];

export function getAnimalLabel(id) {
  const found = ANIMALS.find((a) => a.id === id);
  return found ? found.label : 'Caballo';
}

let boxCounter = 0;
const BOX_BOUNDS = new Map();
const LOGICAL = 160;
// Movil modesto (poca memoria o pocos nucleos): menos pixeles y sin suavizado de bordes en el 3D
export const LOW_END =
  (navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4 || new URLSearchParams(location.search).has('lowend');
const MAX_DPR = LOW_END ? 1.5 : 2;

function makeBox(cx, cy, cz, sx, sy, sz, color) {
  const group = ++boxCounter;
  BOX_BOUNDS.set(group, {
    min: [cx - sx / 2, cy - sy / 2, cz - sz / 2],
    max: [cx + sx / 2, cy + sy / 2, cz + sz / 2],
    center: [cx, cy, cz],
  });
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
  // Caras orientadas con normales hacia afuera
  const faces = [
    [0, 2, 1], [0, 3, 2], // atras (-z)
    [4, 5, 6], [4, 6, 7], // frente (+z)
    [0, 4, 7], [0, 7, 3], // izquierda (-x)
    [1, 2, 6], [1, 6, 5], // derecha (+x)
    [3, 7, 6], [3, 6, 2], // arriba (+y)
    [0, 1, 5], [0, 5, 4], // abajo (-y)
  ];
  return faces.map(([a, b, c]) => ({ p: [v[a], v[b], v[c]], color, group }));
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

    // Tapa superior crema porcelana (normal +Y)
    tris.push({ p: [[0, yTop, 0], t2, t1], color: [255, 245, 224] });
    // Bisel dorado miel (normal exterior radial)
    tris.push({ p: [t1, t2, m2], color: [246, 196, 86] });
    tris.push({ p: [t1, m2, m1], color: [246, 196, 86] });
    // Base madera miel clara (normal exterior radial)
    tris.push({ p: [m1, m2, b2], color: [214, 158, 108] });
    tris.push({ p: [m1, b2, b1], color: [214, 158, 108] });
  }
  return tris;
}

const MODEL_CACHE = new Map();

function getModelTriangles(animalId) {
  if (MODEL_CACHE.has(animalId)) return MODEL_CACHE.get(animalId);

  // Objetos (bomba...) van sin peana; los animales van sobre su peana
  const tris = animalId.startsWith('obj:') ? [] : [...makePedestalTriangles()];

  if (animalId === 'obj:bomb') {
    // Bomba voxel: esfera hecha de bloques + capuchon, mecha y chispa
    const body = [74, 68, 96];
    const bodyLight = [120, 114, 146];
    const cy = -0.34;
    tris.push(...makeBox(0, cy, 0, 0.74, 0.74, 0.74, body));
    tris.push(...makeBox(0, cy, 0, 0.96, 0.5, 0.5, body));
    tris.push(...makeBox(0, cy, 0, 0.5, 0.96, 0.5, body));
    tris.push(...makeBox(0, cy, 0, 0.5, 0.5, 0.96, body));
    tris.push(...makeBox(0, cy, 0, 0.88, 0.62, 0.62, body));
    tris.push(...makeBox(0, cy, 0, 0.62, 0.62, 0.88, body));
    tris.push(...makeBox(0, cy, 0, 0.62, 0.88, 0.62, body));
    // brillo
    tris.push(...makeBox(-0.2, cy + 0.2, 0.34, 0.16, 0.16, 0.16, bodyLight));
    tris.push(...makeBox(-0.3, cy + 0.06, 0.3, 0.1, 0.1, 0.1, bodyLight));
    // capuchon metalico
    tris.push(...makeBox(0, cy + 0.52, 0, 0.3, 0.14, 0.3, [168, 168, 182]));
    tris.push(...makeBox(0, cy + 0.6, 0, 0.22, 0.06, 0.22, [200, 200, 212]));
    // mecha
    tris.push(...makeBox(0, cy + 0.7, 0, 0.08, 0.16, 0.08, [150, 104, 64]));
    tris.push(...makeBox(0.06, cy + 0.8, 0, 0.08, 0.08, 0.08, [150, 104, 64]));
    tris.push(...makeBox(0.13, cy + 0.86, 0, 0.08, 0.08, 0.08, [150, 104, 64]));
    // chispa
    tris.push(...makeBox(0.2, cy + 0.94, 0, 0.16, 0.16, 0.16, [255, 200, 64]));
    tris.push(...makeBox(0.2, cy + 0.94, 0, 0.08, 0.24, 0.08, [255, 128, 60]));
    tris.push(...makeBox(0.2, cy + 0.94, 0, 0.24, 0.08, 0.08, [255, 128, 60]));
  }

  if (animalId.startsWith('obj:')) {
    // sin animal
  } else if (animalId === 'frog') {
    tris.push(...makeBox(0, -0.24, 0, 0.84, 0.44, 0.72, [104, 204, 122]));
    tris.push(...makeBox(0, -0.34, 0.12, 0.64, 0.22, 0.56, [224, 245, 178]));
    tris.push(...makeBox(0, -0.02, 0.14, 0.68, 0.26, 0.5, [118, 218, 134]));
    tris.push(...makeBox(-0.26, 0.2, 0.24, 0.22, 0.22, 0.22, [255, 253, 245]));
    tris.push(...makeBox(0.26, 0.2, 0.24, 0.22, 0.22, 0.22, [255, 253, 245]));
    tris.push(...makeBox(-0.26, 0.2, 0.35, 0.1, 0.1, 0.05, [48, 34, 26]));
    tris.push(...makeBox(0.26, 0.2, 0.35, 0.1, 0.1, 0.05, [48, 34, 26]));
    tris.push(...makeBox(-0.42, -0.4, -0.1, 0.2, 0.32, 0.32, [82, 176, 104]));
    tris.push(...makeBox(0.42, -0.4, -0.1, 0.2, 0.32, 0.32, [82, 176, 104]));
    tris.push(...makeBox(0, 0.22, -0.02, 0.38, 0.18, 0.34, [238, 104, 82]));
    tris.push(...makeBox(0, 0.38, -0.04, 0.22, 0.2, 0.2, [238, 104, 82]));
  } else if (animalId === 'fox') {
    tris.push(...makeBox(0, -0.22, 0, 0.52, 0.42, 0.76, [244, 138, 74]));
    tris.push(...makeBox(0, -0.24, 0.34, 0.36, 0.3, 0.14, [255, 248, 234]));
    tris.push(...makeBox(0, 0.18, 0.34, 0.46, 0.38, 0.42, [250, 148, 82]));
    tris.push(...makeBox(0, 0.12, 0.62, 0.24, 0.18, 0.26, [255, 248, 234]));
    tris.push(...makeBox(0, 0.16, 0.76, 0.1, 0.08, 0.06, [54, 38, 30]));
    tris.push(...makeBox(-0.18, 0.45, 0.28, 0.14, 0.24, 0.12, [104, 68, 52]));
    tris.push(...makeBox(0.18, 0.45, 0.28, 0.14, 0.24, 0.12, [104, 68, 52]));
    tris.push(...makeBox(-0.15, 0.22, 0.55, 0.08, 0.08, 0.04, [48, 34, 26]));
    tris.push(...makeBox(0.15, 0.22, 0.55, 0.08, 0.08, 0.04, [48, 34, 26]));
    tris.push(...makeBox(0, -0.02, -0.56, 0.26, 0.28, 0.46, [250, 148, 82]));
    tris.push(...makeBox(0, 0.04, -0.82, 0.22, 0.22, 0.16, [255, 248, 234]));
    tris.push(...makeBox(-0.16, -0.46, 0.24, 0.13, 0.22, 0.13, [104, 68, 52]));
    tris.push(...makeBox(0.16, -0.46, 0.24, 0.13, 0.22, 0.13, [104, 68, 52]));
    tris.push(...makeBox(-0.16, -0.46, -0.24, 0.13, 0.22, 0.13, [104, 68, 52]));
    tris.push(...makeBox(0.16, -0.46, -0.24, 0.13, 0.22, 0.13, [104, 68, 52]));
  } else if (animalId === 'chicken') {
    tris.push(...makeBox(0, -0.16, 0, 0.62, 0.54, 0.66, [255, 250, 238]));
    tris.push(...makeBox(0, 0.24, 0.22, 0.38, 0.36, 0.38, [255, 250, 238]));
    tris.push(...makeBox(0, 0.49, 0.22, 0.12, 0.22, 0.28, [238, 84, 72]));
    tris.push(...makeBox(0, 0.1, 0.42, 0.12, 0.12, 0.08, [238, 84, 72]));
    tris.push(...makeBox(0, 0.22, 0.48, 0.16, 0.14, 0.22, [252, 194, 62]));
    tris.push(...makeBox(-0.19, 0.28, 0.34, 0.06, 0.08, 0.08, [48, 34, 26]));
    tris.push(...makeBox(0.19, 0.28, 0.34, 0.06, 0.08, 0.08, [48, 34, 26]));
    tris.push(...makeBox(0, 0.08, -0.44, 0.26, 0.36, 0.26, [244, 234, 214]));
    tris.push(...makeBox(-0.14, -0.48, 0, 0.1, 0.2, 0.1, [244, 168, 52]));
    tris.push(...makeBox(0.14, -0.48, 0, 0.1, 0.2, 0.1, [244, 168, 52]));
  } else if (animalId === 'duck') {
    tris.push(...makeBox(0, -0.22, -0.02, 0.58, 0.44, 0.82, [226, 212, 186]));
    tris.push(...makeBox(0, -0.18, 0.36, 0.44, 0.34, 0.22, [168, 104, 68]));
    tris.push(...makeBox(0, 0.04, 0.34, 0.34, 0.1, 0.32, [255, 250, 238]));
    tris.push(...makeBox(0, 0.26, 0.34, 0.34, 0.36, 0.36, [72, 156, 98]));
    tris.push(...makeBox(0, 0.2, 0.62, 0.24, 0.12, 0.3, [250, 206, 72]));
    tris.push(...makeBox(-0.17, 0.3, 0.42, 0.05, 0.08, 0.08, [42, 30, 22]));
    tris.push(...makeBox(0.17, 0.3, 0.42, 0.05, 0.08, 0.08, [42, 30, 22]));
    tris.push(...makeBox(0, -0.08, -0.48, 0.32, 0.24, 0.26, [146, 122, 96]));
    tris.push(...makeBox(-0.14, -0.48, 0.04, 0.12, 0.16, 0.18, [242, 152, 58]));
    tris.push(...makeBox(0.14, -0.48, 0.04, 0.12, 0.16, 0.18, [242, 152, 58]));
  } else if (animalId === 'sheep') {
    tris.push(...makeBox(0, -0.14, 0, 0.72, 0.58, 0.84, [255, 248, 234]));
    tris.push(...makeBox(0, 0.18, 0.02, 0.58, 0.18, 0.68, [255, 252, 244]));
    tris.push(...makeBox(0, 0.08, 0.48, 0.36, 0.34, 0.36, [104, 84, 72]));
    tris.push(...makeBox(0, 0.28, 0.44, 0.38, 0.14, 0.32, [255, 252, 244]));
    tris.push(...makeBox(-0.24, 0.12, 0.46, 0.16, 0.1, 0.12, [104, 84, 72]));
    tris.push(...makeBox(0.24, 0.12, 0.46, 0.16, 0.1, 0.12, [104, 84, 72]));
    tris.push(...makeBox(-0.11, 0.14, 0.67, 0.08, 0.08, 0.04, [255, 252, 242]));
    tris.push(...makeBox(0.11, 0.14, 0.67, 0.08, 0.08, 0.04, [255, 252, 242]));
    tris.push(...makeBox(-0.2, -0.46, 0.26, 0.14, 0.22, 0.14, [104, 84, 72]));
    tris.push(...makeBox(0.2, -0.46, 0.26, 0.14, 0.22, 0.14, [104, 84, 72]));
    tris.push(...makeBox(-0.2, -0.46, -0.26, 0.14, 0.22, 0.14, [104, 84, 72]));
    tris.push(...makeBox(0.2, -0.46, -0.26, 0.14, 0.22, 0.14, [104, 84, 72]));
  } else if (animalId === 'penguin') {
    // Pinguino rechoncho low-poly: espalda azul-carbon calido, barriga crema y pico naranja
    tris.push(...makeBox(0, -0.1, -0.04, 0.56, 0.72, 0.48, [58, 66, 84]));
    tris.push(...makeBox(0, -0.14, 0.16, 0.42, 0.56, 0.18, [255, 250, 238]));
    tris.push(...makeBox(0, 0.34, 0.02, 0.46, 0.36, 0.42, [58, 66, 84]));
    tris.push(...makeBox(0, 0.3, 0.22, 0.34, 0.24, 0.08, [255, 250, 238]));
    tris.push(...makeBox(0, 0.24, 0.34, 0.18, 0.12, 0.2, [246, 158, 46]));
    tris.push(...makeBox(-0.11, 0.36, 0.27, 0.08, 0.08, 0.04, [30, 22, 18]));
    tris.push(...makeBox(0.11, 0.36, 0.27, 0.08, 0.08, 0.04, [30, 22, 18]));
    tris.push(...makeBox(-0.34, -0.1, 0.02, 0.12, 0.44, 0.22, [46, 52, 68]));
    tris.push(...makeBox(0.34, -0.1, 0.02, 0.12, 0.44, 0.22, [46, 52, 68]));
    tris.push(...makeBox(-0.16, -0.5, 0.12, 0.18, 0.1, 0.26, [246, 158, 46]));
    tris.push(...makeBox(0.16, -0.5, 0.12, 0.18, 0.1, 0.26, [246, 158, 46]));
  } else if (animalId === 'cat') {
    // Gato atigrado naranja miel con collar rojo y cola levantada
    tris.push(...makeBox(0, -0.22, 0, 0.5, 0.42, 0.72, [244, 162, 74]));
    tris.push(...makeBox(0, -0.02, 0.1, 0.52, 0.12, 0.16, [224, 126, 46]));
    tris.push(...makeBox(0, -0.02, -0.14, 0.52, 0.12, 0.14, [224, 126, 46]));
    tris.push(...makeBox(0, -0.14, 0.32, 0.44, 0.12, 0.16, [232, 82, 64]));
    tris.push(...makeBox(0, 0.18, 0.34, 0.48, 0.42, 0.42, [248, 172, 84]));
    tris.push(...makeBox(0, 0.08, 0.54, 0.28, 0.18, 0.12, [255, 248, 232]));
    tris.push(...makeBox(0, 0.14, 0.61, 0.08, 0.06, 0.04, [232, 114, 118]));
    tris.push(...makeBox(-0.16, 0.46, 0.34, 0.14, 0.2, 0.12, [244, 162, 74]));
    tris.push(...makeBox(0.16, 0.46, 0.34, 0.14, 0.2, 0.12, [244, 162, 74]));
    tris.push(...makeBox(-0.14, 0.22, 0.56, 0.08, 0.1, 0.04, [42, 30, 22]));
    tris.push(...makeBox(0.14, 0.22, 0.56, 0.08, 0.1, 0.04, [42, 30, 22]));
    tris.push(...makeBox(0, 0.12, -0.44, 0.14, 0.52, 0.14, [236, 146, 60]));
    tris.push(...makeBox(-0.16, -0.46, 0.22, 0.13, 0.22, 0.13, [255, 248, 232]));
    tris.push(...makeBox(0.16, -0.46, 0.22, 0.13, 0.22, 0.13, [255, 248, 232]));
    tris.push(...makeBox(-0.16, -0.46, -0.22, 0.13, 0.22, 0.13, [255, 248, 232]));
    tris.push(...makeBox(0.16, -0.46, -0.22, 0.13, 0.22, 0.13, [255, 248, 232]));
  } else if (animalId === 'crab') {
    // Cangrejo low-poly coral terracota con pinzas alzadas y ojos saltones
    tris.push(...makeBox(0, -0.28, 0, 0.84, 0.34, 0.62, [232, 92, 66]));
    tris.push(...makeBox(0, -0.1, -0.02, 0.66, 0.14, 0.48, [244, 114, 84]));
    tris.push(...makeBox(-0.22, 0.06, 0.2, 0.14, 0.22, 0.14, [255, 252, 242]));
    tris.push(...makeBox(0.22, 0.06, 0.2, 0.14, 0.22, 0.14, [255, 252, 242]));
    tris.push(...makeBox(-0.22, 0.1, 0.28, 0.08, 0.08, 0.04, [36, 24, 18]));
    tris.push(...makeBox(0.22, 0.1, 0.28, 0.08, 0.08, 0.04, [36, 24, 18]));
    // Pinzas levantadas
    tris.push(...makeBox(-0.48, -0.08, 0.28, 0.22, 0.28, 0.32, [244, 112, 82]));
    tris.push(...makeBox(0.48, -0.08, 0.28, 0.22, 0.28, 0.32, [244, 112, 82]));
    tris.push(...makeBox(-0.48, 0.08, 0.38, 0.16, 0.12, 0.22, [212, 74, 52]));
    tris.push(...makeBox(0.48, 0.08, 0.38, 0.16, 0.12, 0.22, [212, 74, 52]));
    // Patitas laterales
    tris.push(...makeBox(-0.48, -0.44, 0.08, 0.22, 0.14, 0.12, [196, 68, 48]));
    tris.push(...makeBox(0.48, -0.44, 0.08, 0.22, 0.14, 0.12, [196, 68, 48]));
    tris.push(...makeBox(-0.46, -0.44, -0.16, 0.22, 0.14, 0.12, [196, 68, 48]));
    tris.push(...makeBox(0.46, -0.44, -0.16, 0.22, 0.14, 0.12, [196, 68, 48]));
  } else if (animalId === 'capybara') {
    // Capibara tranquila: cuerpo de barril marron, cabeza cuadrada con hocico ancho y una mandarina encima
    const fur = [176, 124, 82];
    const furDark = [142, 98, 62];
    const muzzle = [122, 84, 56];
    tris.push(...makeBox(0, -0.2, -0.02, 0.6, 0.46, 0.86, fur));
    tris.push(...makeBox(0, 0.04, -0.06, 0.52, 0.08, 0.7, furDark));
    tris.push(...makeBox(0, 0.1, 0.46, 0.44, 0.4, 0.42, fur));
    tris.push(...makeBox(0, 0.02, 0.72, 0.4, 0.28, 0.16, muzzle));
    tris.push(...makeBox(-0.09, 0.1, 0.8, 0.06, 0.05, 0.03, [48, 32, 22]));
    tris.push(...makeBox(0.09, 0.1, 0.8, 0.06, 0.05, 0.03, [48, 32, 22]));
    tris.push(...makeBox(-0.15, 0.22, 0.68, 0.07, 0.06, 0.04, [36, 24, 18]));
    tris.push(...makeBox(0.15, 0.22, 0.68, 0.07, 0.06, 0.04, [36, 24, 18]));
    tris.push(...makeBox(-0.17, 0.33, 0.34, 0.1, 0.08, 0.08, furDark));
    tris.push(...makeBox(0.17, 0.33, 0.34, 0.1, 0.08, 0.08, furDark));
    // Mandarina en la cabeza
    tris.push(...makeBox(0, 0.37, 0.46, 0.17, 0.14, 0.17, [250, 152, 42]));
    tris.push(...makeBox(0.04, 0.46, 0.46, 0.08, 0.04, 0.06, [92, 172, 82]));
    tris.push(...makeBox(-0.18, -0.48, 0.26, 0.14, 0.18, 0.14, furDark));
    tris.push(...makeBox(0.18, -0.48, 0.26, 0.14, 0.18, 0.14, furDark));
    tris.push(...makeBox(-0.18, -0.48, -0.3, 0.14, 0.18, 0.14, furDark));
    tris.push(...makeBox(0.18, -0.48, -0.3, 0.14, 0.18, 0.14, furDark));
  } else {
    // Caballo crema luminoso con crin coral calida y montura dorada
    tris.push(...makeBox(0, -0.2, 0, 0.56, 0.44, 0.86, [255, 246, 228]));
    tris.push(...makeBox(0, -0.1, -0.02, 0.6, 0.28, 0.34, [236, 98, 74]));
    tris.push(...makeBox(0, 0.06, -0.02, 0.44, 0.08, 0.3, [252, 202, 76]));
    tris.push(...makeBox(0, 0.26, 0.28, 0.34, 0.56, 0.34, [255, 246, 228]));
    tris.push(...makeBox(0, 0.48, 0.52, 0.3, 0.28, 0.46, [248, 232, 206]));
    tris.push(...makeBox(0, 0.54, 0.04, 0.16, 0.44, 0.24, [236, 92, 68]));
    tris.push(...makeBox(-0.12, 0.7, 0.26, 0.1, 0.18, 0.1, [248, 232, 206]));
    tris.push(...makeBox(0.12, 0.7, 0.26, 0.1, 0.18, 0.1, [248, 232, 206]));
    tris.push(...makeBox(-0.15, 0.52, 0.46, 0.05, 0.08, 0.08, [52, 34, 24]));
    tris.push(...makeBox(0.15, 0.52, 0.46, 0.05, 0.08, 0.08, [52, 34, 24]));
    tris.push(...makeBox(0, -0.1, -0.52, 0.16, 0.34, 0.2, [236, 92, 68]));
    tris.push(...makeBox(-0.18, -0.46, 0.28, 0.14, 0.24, 0.14, [152, 108, 76]));
    tris.push(...makeBox(0.18, -0.46, 0.28, 0.14, 0.24, 0.14, [152, 108, 76]));
    tris.push(...makeBox(-0.18, -0.46, -0.28, 0.14, 0.24, 0.14, [152, 108, 76]));
    tris.push(...makeBox(0.18, -0.46, -0.28, 0.14, 0.24, 0.14, [152, 108, 76]));
  }

  MODEL_CACHE.set(animalId, tris);
  return tris;
}

function orderBoxes(groups, cam, groupDepth) {
  const n = groups.length;
  const eps = 1e-4;
  const avg = (g) => { const d = groupDepth.get(g); return d.sum / d.n; };
  // behind[i] = lista de cajas que deben pintarse despues de i
  const after = groups.map(() => []);
  const indeg = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const A = BOX_BOUNDS.get(groups[i]);
    for (let j = i + 1; j < n; j++) {
      const B = BOX_BOUNDS.get(groups[j]);
      let order = 0; // -1: A antes que B, 1: B antes que A
      for (let ax = 0; ax < 3 && !order; ax++) {
        if (A.max[ax] <= B.min[ax] + eps) {
          if (cam[ax] >= B.min[ax]) order = -1;
          else if (cam[ax] <= A.max[ax]) order = 1;
        } else if (B.max[ax] <= A.min[ax] + eps) {
          if (cam[ax] >= A.min[ax]) order = 1;
          else if (cam[ax] <= B.max[ax]) order = -1;
        }
      }
      if (order === -1) { after[i].push(j); indeg[j]++; }
      else if (order === 1) { after[j].push(i); indeg[i]++; }
    }
  }
  // Kahn; ante empate o ciclo, la caja mas lejana primero
  const result = [];
  const done = new Array(n).fill(false);
  for (let k = 0; k < n; k++) {
    let pick = -1;
    for (let i = 0; i < n; i++) {
      if (done[i] || indeg[i] > 0) continue;
      if (pick < 0 || avg(groups[i]) < avg(groups[pick])) pick = i;
    }
    if (pick < 0) {
      for (let i = 0; i < n; i++) {
        if (done[i]) continue;
        if (pick < 0 || avg(groups[i]) < avg(groups[pick])) pick = i;
      }
    }
    done[pick] = true;
    result.push(groups[pick]);
    for (const j of after[pick]) indeg[j]--;
  }
  return result;
}

function renderPeana2D(canvas, animalId, angle, hopProgress = 1, particles = null) {
  // Resolucion interna = tamano en pantalla x devicePixelRatio (max 2)
  const cssSize = canvas.clientWidth || LOGICAL;
  const target = Math.max(LOGICAL, Math.min(GL_SIZE, Math.round(cssSize * Math.min(window.devicePixelRatio || 1, MAX_DPR))));
  if (canvas.width !== target) {
    canvas.width = target;
    canvas.height = target;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const k = canvas.width / LOGICAL;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.lineJoin = 'round';
  ctx.lineWidth = 0.7;
  // Todo se dibuja en un espacio logico de 160x160
  const w = LOGICAL;
  const h = LOGICAL;

  const tris = getModelTriangles(animalId);
  const cosY = Math.cos(angle);
  const sinY = Math.sin(angle);
  const cosX = Math.cos(0.32);
  const sinX = Math.sin(0.32);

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

  // Sombra de contacto calida y suave debajo de la peana
  const shadowScale = Math.max(0.55, 1 - offsetY * 0.65);
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.82, w * 0.28 * shadowScale, h * 0.08 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(116, 74, 38, 0.24)';
  ctx.fill();

  const projected = [];
  const groupDepth = new Map();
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
      const sx = w * 0.5 + rx * fov * (w * 0.34);
      const sy = h * 0.54 - ry * fov * (h * 0.34);
      return { x: rx, y: ry, z: rz2, sx, sy };
    });

    const ux = pts[1].x - pts[0].x;
    const uy = pts[1].y - pts[0].y;
    const uz = pts[1].z - pts[0].z;
    const vx = pts[2].x - pts[0].x;
    const vy = pts[2].y - pts[0].y;
    const vz = pts[2].z - pts[0].z;

    // Normal exterior en espacio de camara (camara mirando desde +Z hacia 0)
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;

    // Profundidad media de la caja entera (incluidas caras ocultas) para un orden estable
    const depth = (pts[0].z + pts[1].z + pts[2].z) / 3;
    const group = tri.group || 0;
    if (group) {
      const gd = groupDepth.get(group);
      if (gd) { gd.sum += depth; gd.n += 1; } else groupDepth.set(group, { sum: depth, n: 1 });
    }

    // Backface culling: ocultar caras que apuntan hacia atras (-Z)
    if (nz <= 0) continue;

    const len = Math.hypot(nx, ny, nz) || 1;
    const nnx = nx / len;
    const nny = ny / len;
    const nnz = nz / len;

    // Luz principal de dia calida desde frente-arriba-derecha + luz de relleno suave
    const keyDot = Math.max(0, nnx * 0.32 + nny * 0.68 + nnz * 0.66);
    const fillDot = Math.max(0, -nnx * 0.45 + nny * 0.35 + nnz * 0.5);
    const shade = Math.min(1.16, 0.72 + keyDot * 0.38 + fillDot * 0.12);

    // Sutil rebote de luz crema solar en caras iluminadas
    const warmLift = keyDot > 0.45 ? 10 : 0;
    const r = Math.min(255, Math.round(tri.color[0] * shade + warmLift));
    const g = Math.min(255, Math.round(tri.color[1] * shade + warmLift * 0.75));
    const b = Math.min(255, Math.round(tri.color[2] * shade + warmLift * 0.35));

    projected.push({
      pts,
      depth,
      group,
      fill: `rgb(${r},${g},${b})`,
    });
  }

  // Orden de pintado: primero la peana, luego las cajas en orden topologico segun
  // la camara (si dos cajas estan separadas en un eje, la del lado de la camara va
  // delante). Evita que patas o crines "atraviesen" el cuerpo y que parpadeen.
  const camRz = 3.1 * cosX;
  const camModel = [
    (camRz * sinY) / scaleX,
    (3.1 * sinX + 0.84 - offsetY) / scaleY - 0.84,
    (camRz * cosY) / scaleX,
  ];
  const byGroup = new Map();
  const base = [];
  for (const item of projected) {
    if (!item.group) { base.push(item); continue; }
    let list = byGroup.get(item.group);
    if (!list) { list = []; byGroup.set(item.group, list); }
    list.push(item);
  }
  base.sort((a, b) => a.depth - b.depth);
  const ordered = orderBoxes([...byGroup.keys()], camModel, groupDepth);
  const drawList = base;
  for (const g of ordered) drawList.push(...byGroup.get(g));

  for (const item of drawList) {
    ctx.beginPath();
    ctx.moveTo(item.pts[0].sx, item.pts[0].sy);
    ctx.lineTo(item.pts[1].sx, item.pts[1].sy);
    ctx.lineTo(item.pts[2].sx, item.pts[2].sy);
    ctx.closePath();
    ctx.fillStyle = item.fill;
    ctx.fill();
    // Trazo del mismo color para tapar las rendijas claras entre triangulos
    ctx.strokeStyle = item.fill;
    ctx.stroke();
  }

  if (particles && particles.length > 0) {
    for (const pt of particles) {
      if (pt.life <= 0) continue;
      const size = Math.max(2, Math.round(pt.size * pt.life));
      ctx.fillStyle = pt.color;
      ctx.globalAlpha = Math.max(0, Math.min(1, pt.life));
      ctx.fillRect(pt.x - size / 2, pt.y - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}


// ==================== WEBGL ====================
const GL_SIZE = 768;
// El lienzo WebGL compartido mide lo justo para el dibujo mas grande reciente: copiar un lienzo
// de 768px para pintar una peana de 150px costaba 4 veces mas en cada fotograma.
function fitGLSize(st, target) {
  st.maxRecent = Math.max(st.maxRecent, target);
  if (++st.renders % 120 === 0) {
    if (st.maxRecent * 1.5 < st.size) resizeGL(st, st.maxRecent);
    st.maxRecent = target;
  }
  if (target > st.size) resizeGL(st, target);
}
function resizeGL(st, target) {
  st.size = Math.min(GL_SIZE, Math.ceil(target / 64) * 64);
  st.canvas.width = st.size;
  st.canvas.height = st.size;
}
let glState = null; // null = sin probar, false = no disponible

const VS = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec3 aColor;
uniform vec4 uHop;   // scaleX, scaleY, offsetY, -
uniform vec2 uRotY;  // cos, sin
uniform vec2 uRotX;  // cos, sin
uniform vec2 uView;  // zoom, desplazamiento vertical (lienzo con aire para saltos)
varying vec3 vColor, vP;
void main() {
  vP = aPos;
  vec3 p = vec3(aPos.x * uHop.x, (aPos.y + 0.84) * uHop.y - 0.84 + uHop.z, aPos.z * uHop.x);
  float rx = p.x * uRotY.x - p.z * uRotY.y;
  float rz = p.x * uRotY.y + p.z * uRotY.x;
  float ry = p.y * uRotX.x - rz * uRotX.y;
  float rz2 = p.y * uRotX.y + rz * uRotX.x;
  float wc = 3.1 - rz2;
  gl_Position = vec4(rx * 1.768 * uView.x, (ry * 1.768 - 0.08 * wc) * uView.x + uView.y * wc, -rz2 * 0.5 * wc, wc);

  vec3 n = aNormal;
  float nrx = n.x * uRotY.x - n.z * uRotY.y;
  float nrz = n.x * uRotY.y + n.z * uRotY.x;
  float nry = n.y * uRotX.x - nrz * uRotX.y;
  float nrz2 = n.y * uRotX.y + nrz * uRotX.x;
  vec3 nn = normalize(vec3(nrx, nry, nrz2));
  float keyDot = max(0.0, nn.x * 0.32 + nn.y * 0.68 + nn.z * 0.66);
  float fillDot = max(0.0, -nn.x * 0.45 + nn.y * 0.35 + nn.z * 0.5);
  float shade = min(1.16, 0.72 + keyDot * 0.38 + fillDot * 0.12);
  float lift = keyDot > 0.45 ? 10.0 : 0.0;
  vColor = min(vec3(255.0), aColor * shade + vec3(lift, lift * 0.75, lift * 0.35)) / 255.0;
}`;

const FS = `
precision mediump float;
varying vec3 vColor, vP;
void main() {
  // cartón: tono de cartulina y grano de papel por cubo
  float g = fract(sin(dot(floor(vP * 14.0), vec3(12.9, 78.2, 37.7))) * 43758.5);
  float lum = dot(vColor, vec3(0.3, 0.59, 0.11));
  vec3 c = mix(vec3(lum), vColor, 1.1) * vec3(1.0, 0.94, 0.82);
  gl_FragColor = vec4(c * (0.95 + 0.06 * g), 1.0);
}`;

// Si el movil pierde el contexto WebGL (memoria, cambio de app), se vuelve a probar al rato
// con un lienzo nuevo en vez de quedarse para siempre en el dibujo 2D, que es mas caro
let glRetryAt = 0;
function initGL() {
  if (glState === false && glRetryAt && performance.now() >= glRetryAt) {
    glRetryAt = 0;
    glState = null;
  }
  if (glState !== null) return glState;
  glState = false;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const gl = canvas.getContext('webgl', { antialias: !LOW_END, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: false });
    if (!gl) return glState;
    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      return sh;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.clearColor(0, 0, 0, 0);
    glState = {
      canvas,
      gl,
      aPos: gl.getAttribLocation(prog, 'aPos'),
      aNormal: gl.getAttribLocation(prog, 'aNormal'),
      aColor: gl.getAttribLocation(prog, 'aColor'),
      uHop: gl.getUniformLocation(prog, 'uHop'),
      uView: gl.getUniformLocation(prog, 'uView'),
      uRotY: gl.getUniformLocation(prog, 'uRotY'),
      uRotX: gl.getUniformLocation(prog, 'uRotX'),
      meshes: new Map(),
      size: 64,
      maxRecent: 0,
      renders: 0,
    };
    gl.enableVertexAttribArray(glState.aPos);
    gl.enableVertexAttribArray(glState.aNormal);
    gl.enableVertexAttribArray(glState.aColor);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      glState = false;
      glRetryAt = performance.now() + 2000;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      glState = null;
      glRetryAt = 0;
    });
  } catch (err) {
    console.warn('WebGL no disponible, se usa Canvas 2D', err);
    glState = false;
  }
  return glState;
}

function getMesh(st, animalId) {
  let mesh = st.meshes.get(animalId);
  if (mesh) return mesh;
  const tris = getModelTriangles(animalId);
  // Intercalado: pos(3) normal(3) color(3)
  const data = new Float32Array(tris.length * 3 * 9);
  let o = 0;
  for (const tri of tris) {
    const [a, b, c] = tri.p;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const v of tri.p) {
      data[o++] = v[0]; data[o++] = v[1]; data[o++] = v[2];
      data[o++] = nx; data[o++] = ny; data[o++] = nz;
      data[o++] = tri.color[0]; data[o++] = tri.color[1]; data[o++] = tri.color[2];
    }
  }
  const gl = st.gl;
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  mesh = { buf, count: tris.length * 3 };
  st.meshes.set(animalId, mesh);
  return mesh;
}

function hopParams(hopProgress) {
  let offsetY = 0, scaleX = 1, scaleY = 1;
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
  return { offsetY, scaleX, scaleY };
}

// view: { zoom, shiftY } para dibujar en un lienzo mas grande (escalado por CSS) sin cambiar el tamano del modelo
export function renderLowPolyPeana(canvas, animalId, angle, hopProgress = 1, particles = null, view = null) {
  const st = initGL();
  if (!st) return renderPeana2D(canvas, animalId, angle, hopProgress, particles);
  const zoom = view?.zoom || 1;
  const shiftY = view?.shiftY || 0;

  const cssSize = canvas.clientWidth || LOGICAL;
  const target = Math.max(LOGICAL, Math.min(GL_SIZE, Math.round((cssSize / zoom) * Math.min(window.devicePixelRatio || 1, MAX_DPR))));
  if (canvas.width !== target) {
    canvas.width = target;
    canvas.height = target;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, target, target);

  const { offsetY, scaleX, scaleY } = (typeof hopProgress === 'object' ? hopProgress : hopParams(hopProgress));
  const k = target / LOGICAL;
  const w = LOGICAL;
  const h = LOGICAL;

  // Sombra de contacto (2D, por debajo del modelo)
  const kz = k * zoom;
  const viewTx = [kz, 0, 0, kz, (k * w * (1 - zoom)) / 2, (k * h * (1 - zoom - shiftY)) / 2];
  ctx.setTransform(...viewTx);
  const shadowScale = Math.max(0.55, 1 - offsetY * 0.65);
  if (!canvas.dataset.noshadow) {
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.82, w * 0.28 * shadowScale, h * 0.08 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(116, 74, 38, 0.24)';
    ctx.fill();
  }

  // Modelo en WebGL sobre el lienzo compartido y copiado al canvas destino
  const gl = st.gl;
  fitGLSize(st, target);
  const mesh = getMesh(st, animalId);
  gl.viewport(0, 0, target, target);
  gl.enable(gl.SCISSOR_TEST);
  gl.scissor(0, 0, target, target);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.disable(gl.SCISSOR_TEST);
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
  gl.vertexAttribPointer(st.aPos, 3, gl.FLOAT, false, 36, 0);
  gl.vertexAttribPointer(st.aNormal, 3, gl.FLOAT, false, 36, 12);
  gl.vertexAttribPointer(st.aColor, 3, gl.FLOAT, false, 36, 24);
  gl.uniform4f(st.uHop, scaleX, scaleY, offsetY, 0);
  gl.uniform2f(st.uView, zoom, shiftY);
  gl.uniform2f(st.uRotY, Math.cos(angle), Math.sin(angle));
  gl.uniform2f(st.uRotX, Math.cos(0.32), Math.sin(0.32));
  gl.drawArrays(gl.TRIANGLES, 0, mesh.count);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(st.canvas, 0, st.size - target, target, target, 0, 0, target, target);

  if (particles && particles.length > 0) {
    ctx.setTransform(...viewTx);
    for (const pt of particles) {
      if (pt.life <= 0) continue;
      const size = Math.max(2, Math.round(pt.size * pt.life));
      ctx.fillStyle = pt.color;
      ctx.globalAlpha = Math.max(0, Math.min(1, pt.life));
      ctx.fillRect(pt.x - size / 2, pt.y - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

export function createImpactParticles(w, h, power = 1) {
  const colors = ['#fff9d6', '#ffd25a', '#f7a541', '#ffffff'];
  const list = [];
  const count = Math.round(12 * power);
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 + (Math.random() * 0.3 - 0.15);
    const speed = (1.4 + Math.random() * 2.1) * power;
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
