import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

for (const pagina of ['index.html', 'v2.html']) {
  const html = readFileSync(new URL('../' + pagina, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const trozo = re => {
    const hallado = html.match(re);
    assert.ok(hallado, 'no se encontró en ' + pagina + ': ' + re);
    return hallado[0];
  };
  const piezas = () => new Function(
    trozo(/const FOTOS_NUMERADAS = [\s\S]*?(?=\/\/ La foto de un mensaje)/)
    + 'return { numeroDeFoto, nombreDeFoto, comoJpg };')();
  const almacen = () => { const d = {}; return { getItem: k => d[k] ?? null, setItem: (k, v) => { d[k] = v; } }; };

  test(pagina + ': las fotos de un chat se numeran en orden y cada una conserva su número', () => {
    const { numeroDeFoto, nombreDeFoto } = piezas(), a = almacen();
    assert.deepEqual(['x', 'y', 'x', 'z'].map(id => numeroDeFoto('chat1', id, a)), [1, 2, 1, 3]);
    assert.equal(numeroDeFoto('chat2', 'x', a), 1);
    assert.equal(nombreDeFoto('Ana / Pérez.', 2), 'Ana Pérez 02.jpg');
    assert.equal(nombreDeFoto('', 11), 'Foto 11.jpg');
  });

  test(pagina + ': un JPG se guarda tal cual y lo que no se puede leer no se disfraza de JPG', async () => {
    const { comoJpg } = piezas(), foto = new Blob(['a'], { type: 'image/jpeg' });
    assert.equal(await comoJpg(foto, 'image/jpeg'), foto);
    assert.equal(await comoJpg(new Blob(['a']), 'image/heic'), null);
  });

  test(pagina + ': varias fotos bajan sueltas en JPG y «Guardar como» fija la extensión', () => {
    assert.match(html, /const foto = await fotoDeMensaje\(blob, m, tipo\);/);
    assert.match(html, /if\(listos\.length>1&&listos\.every\(f=>f\.foto\)\)/);
    assert.match(html, /description: 'Foto JPG', accept: \{ 'image\/jpeg': \['\.jpg'\] \}/);
  });
}
