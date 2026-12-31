// El navegador guarda cada archivo por su URL: si cambia y conserva su `?v=`, se sigue usando la copia publicada.
// versiones-publicadas.json sale del panel publicado (3b946834): huella de cada archivo cargado con `?v=` y los números que llevaba.
// Al publicar otra versión hay que regenerarlo desde ese commit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const raiz = new URL('../', import.meta.url);
const lee = nombre => readFileSync(new URL(nombre, raiz), 'utf8').replace(/\r\n/g, '\n');
const publicado = JSON.parse(readFileSync(new URL('./versiones-publicadas.json', import.meta.url), 'utf8'));

test('ningún archivo cambiado respecto a lo publicado conserva su ?v=', () => {
  const fuentes = [...readdirSync(raiz).filter(n => /\.(html|mjs|js|css)$/.test(n)), ...readdirSync(new URL('css/', raiz)).map(n => 'css/' + n)];
  const viejos = new Set();
  for (const fuente of fuentes) for (const [, nombre, v] of lee(fuente).matchAll(/([A-Za-z0-9_\-/]+\.(?:css|mjs|js))\?v=(\d+)/g)) {
    const antes = publicado.archivos[nombre.replace(/^\//, '')], ruta = nombre.replace(/^\//, '');
    if (!antes || !antes.v.includes(v) || !existsSync(new URL(ruta, raiz))) continue;
    if (createHash('sha256').update(lee(ruta)).digest('hex') !== antes.sha) viejos.add(ruta + '?v=' + v + ' en ' + fuente);
  }
  assert.deepEqual([...viejos], []);
});
