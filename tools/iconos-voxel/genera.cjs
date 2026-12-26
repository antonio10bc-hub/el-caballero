// Pinta los iconos de tools/iconos-voxel/modelos.js y los guarda en assets/. Necesita Playwright:
//   NODE_PATH=$(npm root -g) node tools/iconos-voxel/genera.cjs && python3 tools/optimize_images.py
const http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const RAIZ = path.resolve(__dirname, '../..');
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(RAIZ, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(RAIZ) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.setHeader('content-type', 'text/html'); return r.end('<body>'); } r.setHeader('content-type', f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream'); r.end(fs.readFileSync(f)); }).listen(0);
  const b = await chromium.launch(), p = await b.newPage({ deviceScaleFactor: 2 });
  await p.goto(`http://localhost:${srv.address().port}/`);
  const res = await p.evaluate(async () => {
    const { ICONOS } = await import('/tools/iconos-voxel/modelos.js'), L = await import('/js/lowpoly3d.js'), out = {};
    for (const [n, [id, lado, giro]] of Object.entries(ICONOS)) {
      const c = document.createElement('canvas'); c.width = c.height = 1; c.style = 'width:700px;height:700px'; c.dataset.noshadow = 1; document.body.append(c);
      L.renderLowPolyPeana(c, id, giro, 1, null, { zoom: 0.8, shiftY: 0 });
      const W = c.width, d = c.getContext('2d').getImageData(0, 0, W, W).data; let x0 = W, y0 = W, x1 = 0, y1 = 0;
      for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 20) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      const k = document.createElement('canvas'); k.width = k.height = lado; const g = k.getContext('2d'); g.imageSmoothingQuality = 'high'; const w = x1 - x0 + 1, h = y1 - y0 + 1, e = lado * 0.94 / Math.max(w, h);
      g.drawImage(c, x0, y0, w, h, (lado - w * e) / 2, (lado - h * e) / 2, w * e, h * e);
      out[n] = [k.toDataURL('image/png').split(',')[1], `${n}: ${W}px, ocupa ${w}x${h}${x0 < 2 || y0 < 2 || x1 > W - 3 || y1 > W - 3 ? ' RECORTADO' : ''}`];
    }
    return out;
  });
  for (const [n, [b64, nota]] of Object.entries(res)) { fs.writeFileSync(path.join(RAIZ, n === 'bag' ? 'assets/bag.png' : `assets/tiles/${n}.png`), Buffer.from(b64, 'base64')); console.log(nota); }
  await b.close(); srv.close();
})();
