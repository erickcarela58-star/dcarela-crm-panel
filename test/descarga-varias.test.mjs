import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const fuente = html.match(/async function porTandas\([\s\S]*?\n}\n/)[0];
const porTandas = new Function(fuente + 'return porTandas;')();

const espera = ms => new Promise(r => setTimeout(r, ms));

test('baja varios a la vez, con tope, y conserva el orden elegido', async () => {
  let enCurso = 0, maximo = 0;
  const lista = Array.from({ length: 12 }, (_, i) => i);
  const salida = await porTandas(lista, 5, async n => {
    enCurso++; maximo = Math.max(maximo, enCurso);
    await espera((12 - n) % 4);
    enCurso--;
    return 'archivo-' + n;
  });
  assert.equal(maximo, 5);
  assert.deepEqual(salida, lista.map(n => 'archivo-' + n));
});

test('una lista vacía o corta no deja obreros de más', async () => {
  assert.deepEqual(await porTandas([], 5, async x => x), []);
  assert.deepEqual(await porTandas([1], 5, async x => x * 2), [2]);
});

test('la descarga múltiple usa las tandas y admite 100 archivos', () => {
  assert.match(html, /await porTandas\(a\.conArchivo,DESCARGAS_A_LA_VEZ/);
  assert.match(html, /const DESCARGA_TOPE_ARCHIVOS = 100;/);
});
