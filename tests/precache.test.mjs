// La copia sin conexion del service worker (sw.js) tiene todos los archivos de la app
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { ROOT, precacheList, readSwList } from '../tools/precache.mjs';

test('sw.js guarda todos los archivos de la app (si falla: node tools/precache.mjs --write)', () => {
  const sw = readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.deepEqual(readSwList(sw), precacheList());
  for (const f of precacheList()) if (f !== './') assert.ok(existsSync(path.join(ROOT, f)), f);
});

test('manifest: iconos que existen, uno de 192 y otro de 512, id y scope', () => {
  const m = JSON.parse(readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  for (const icon of m.icons) assert.ok(existsSync(path.join(ROOT, icon.src)), icon.src);
  const sizes = m.icons.map((i) => i.sizes);
  assert.ok(sizes.includes('192x192') && sizes.includes('512x512'));
  assert.equal(m.id, '/');
  assert.equal(m.scope, '/');
  const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.equal(html.match(/name="theme-color" content="([^"]+)"/)[1], m.theme_color);
});
