// Motor 3D de las figuras de cartulina (los modelos estan en voxelModels.js): WebGL con z-buffer real (un unico contexto compartido)
// y Canvas 2D como respaldo si WebGL no esta disponible.
// Con normales exteriores corregidas, backface culling e iluminacion calida luminosa

import { getModelFaces } from './voxelModels.js';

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

const LOGICAL = 160;
// Movil modesto (poca memoria o pocos nucleos): menos pixeles y sin suavizado de bordes en el 3D
export const LOW_END =
  (navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4 || new URLSearchParams(location.search).has('lowend');
const MAX_DPR = LOW_END ? 1.5 : 2;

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

  const tris = getModelFaces(animalId);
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

    const depth = (pts[0].z + pts[2].z) / 2;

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
      fill: `rgb(${r},${g},${b})`,
    });
  }

  // Todas las caras son cuadros iguales: basta con pintarlas de atras adelante
  projected.sort((a, b) => a.depth - b.depth);
  for (const item of projected) {
    ctx.beginPath();
    ctx.moveTo(item.pts[0].sx, item.pts[0].sy);
    ctx.lineTo(item.pts[1].sx, item.pts[1].sy);
    ctx.lineTo(item.pts[2].sx, item.pts[2].sy);
    ctx.lineTo(item.pts[3].sx, item.pts[3].sy);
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
attribute vec3 aCara;  // sitio dentro de la cara (0 a 1) y zona
attribute vec4 aLados; // 1 canto de papel, -1 rincon, 0 liso
uniform vec4 uHop;   // scaleX, scaleY, offsetY, -
uniform vec2 uRotY;  // cos, sin
uniform vec2 uRotX;  // cos, sin
uniform vec2 uView;  // zoom, desplazamiento vertical (lienzo con aire para saltos)
varying vec3 vColor, vP, vN, vCara;
varying vec4 vLados;
varying float vLuz;
void main() {
  vP = aPos; vN = aNormal; vCara = aCara; vLados = aLados; vColor = aColor / 255.0;
  vec3 p = vec3(aPos.x * uHop.x, (aPos.y + 0.84) * uHop.y - 0.84 + uHop.z, aPos.z * uHop.x);
  float rx = p.x * uRotY.x - p.z * uRotY.y;
  float rz = p.x * uRotY.y + p.z * uRotY.x;
  float ry = p.y * uRotX.x - rz * uRotX.y;
  float rz2 = p.y * uRotX.y + rz * uRotX.x;
  float wc = 3.1 - rz2;
  gl_Position = vec4(rx * 1.768 * uView.x, (ry * 1.768 - 0.08 * wc) * uView.x + uView.y * wc, -rz2 * 0.5 * wc, wc);

  // La luz va con la camara: sol de arriba a la izquierda y relleno de frente, para que ninguna cara quede a contraluz
  float nrx = aNormal.x * uRotY.x - aNormal.z * uRotY.y;
  float nrz = aNormal.x * uRotY.y + aNormal.z * uRotY.x;
  vec3 nn = vec3(nrx, aNormal.y * uRotX.x - nrz * uRotX.y, aNormal.y * uRotX.y + nrz * uRotX.x);
  vLuz = 0.8 + 0.27 * max(0.0, dot(nn, vec3(-0.42, 0.76, 0.5))) + 0.13 * max(0.0, nn.z) - 0.1 * max(0.0, -aNormal.y);
}`;

const FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec3 vColor, vP, vN, vCara;
varying vec4 vLados;
varying float vLuz;
float azar(vec2 p) { return fract(sin(dot(p, vec2(12.9, 78.2))) * 437.5); }
void main() {
  vec2 q = vCara.xy;
  vec4 d = vec4(q.x, 1.0 - q.x, q.y, 1.0 - q.y);
  vec3 c = vColor;
  if (vCara.z > 0.5 && abs(vN.y) < 0.5) {
    // costado de carton ondulado: dos tapas claras y la onda en medio
    float a = abs(vN.x) > 0.5 ? vP.z : vP.x, v = (vP.y + 0.875) / 0.18, o = abs(fract(a * 7.4) * 2.0 - 1.0);
    c *= 0.74;
    c = mix(c, vec3(0.98, 0.84, 0.62), 1.0 - smoothstep(0.09, 0.16, abs(v - 0.2 - 0.6 * o)));
    c = mix(c, vec3(0.96, 0.8, 0.56), step(0.4, abs(v - 0.5)));
  } else {
    vec4 fuera = step(0.5, vLados) * (1.0 - smoothstep(0.1, 0.18, d));
    vec4 hondo = step(0.5, -vLados) * (1.0 - smoothstep(0.0, 0.9, d));
    c *= 1.0 - 0.2 * min(1.0, hondo.x + hondo.y + hondo.z + hondo.w);
    c = mix(c, vec3(1.0, 0.95, 0.82), 0.5 * max(max(fuera.x, fuera.y), max(fuera.z, fuera.w)));
  }
  float g = azar(floor(vP.xy * 70.0) + floor(vP.z * 70.0) * 0.37); // fibra del papel
  gl_FragColor = vec4(min(vec3(1.0), c * vLuz * (0.97 + 0.05 * g) * vec3(1.03, 1.0, 0.96)), 1.0);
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
      aCara: gl.getAttribLocation(prog, 'aCara'),
      aLados: gl.getAttribLocation(prog, 'aLados'),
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
    gl.enableVertexAttribArray(glState.aCara);
    gl.enableVertexAttribArray(glState.aLados);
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
  const caras = getModelFaces(animalId);
  // Intercalado: pos(3) normal(3) color(3) cara(3) lados(4)
  const data = new Float32Array(caras.length * 4 * 16);
  const index = new Uint16Array(caras.length * 6); // cada figura se queda muy por debajo de las 16383 caras que caben
  let o = 0;
  caras.forEach(({ p, n, color, lados, zona }, i) => {
    p.forEach((v, k) => { data.set([...v, ...n, ...color, k === 1 || k === 2 ? 1 : 0, k > 1 ? 1 : 0, zona, ...lados], o); o += 16; });
    index.set([0, 1, 2, 0, 2, 3].map((k) => i * 4 + k), i * 6);
  });
  const gl = st.gl;
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  const idx = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  mesh = { buf, idx, count: index.length };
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
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idx);
  gl.vertexAttribPointer(st.aPos, 3, gl.FLOAT, false, 64, 0);
  gl.vertexAttribPointer(st.aNormal, 3, gl.FLOAT, false, 64, 12);
  gl.vertexAttribPointer(st.aColor, 3, gl.FLOAT, false, 64, 24);
  gl.vertexAttribPointer(st.aCara, 3, gl.FLOAT, false, 64, 36);
  gl.vertexAttribPointer(st.aLados, 4, gl.FLOAT, false, 64, 48);
  gl.uniform4f(st.uHop, scaleX, scaleY, offsetY, 0);
  gl.uniform2f(st.uView, zoom, shiftY);
  gl.uniform2f(st.uRotY, Math.cos(angle), Math.sin(angle));
  gl.uniform2f(st.uRotX, Math.cos(0.32), Math.sin(0.32));
  gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);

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
