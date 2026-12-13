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
  const piezas = () => new Function('fechaDeMensaje', 'instanteMsg',
    trozo(/function mimeBase\(mime\)\{[^\n]*\n/) + trozo(/function mimeDeMensaje\(m\)\{[\s\S]*?\n}\n/)
    + trozo(/function esFotoDelHilo[\s\S]*?(?=\/\/ La foto de un mensaje)/)
    + 'return { nombreDeFoto, comoJpg };')(m => new Date(m.created_at), m => Date.parse(m.created_at));

  test(pagina + ': el número sale del orden en el chat, no del orden en que se descarga', () => {
    const { nombreDeFoto } = piezas();
    const foto = (id, hora, extra = {}) => ({ id, direction: 'in', msg_type: 'image', created_at: '2026-12-13T' + hora, ...extra });
    const hilo = [foto('b', '10:05:00'), foto('a', '10:00:00'), foto('s', '10:01:00', { msg_type: 'sticker' }),
      foto('ayer', '10:00:00', { created_at: '2026-12-12T10:00:00' }), foto('mia', '10:02:00', { direction: 'out' })];
    const [b, a, , ayer, mia] = hilo;
    assert.equal(nombreDeFoto('Ana / Pérez.', b, hilo), 'Ana Pérez 13-12 02.jpg');
    assert.equal(nombreDeFoto('Ana', a, hilo), 'Ana 13-12 01.jpg');
    assert.equal(nombreDeFoto('', ayer, hilo), 'Foto 12-12 01.jpg');
    assert.equal(nombreDeFoto('Ana', mia, hilo), 'Ana 13-12 enviada 01.jpg');
  });

  test(pagina + ': un sticker no toma el número ni el nombre de una foto', async () => {
    const fotoDeMensaje = new Function('esFotoDelHilo', 'comoJpg', 'nombreDeFoto', 'numeroDeFoto', 'nombreDe', 'sel', 'MSGS', 'CONVS', 'CONVS_TODAS', 'CONVS_REDES',
      trozo(/async function fotoDeMensaje[\s\S]*?\n}\n/) + 'return fotoDeMensaje;')(
      m => m.msg_type === 'image', async b => b, () => 'Ana 13-12 01.jpg', null, () => 'Ana', 'c1', [], [], [], []);
    const blob = new Blob(['a'], { type: 'image/webp' });
    assert.equal(await fotoDeMensaje(blob, { id: 's', msg_type: 'sticker' }, 'image/webp'), null);
    assert.equal((await fotoDeMensaje(blob, { id: 'f', msg_type: 'image' }, 'image/webp')).nombre, 'Ana 13-12 01.jpg');
  });

  test(pagina + ': un JPG se guarda tal cual y lo que no se puede leer no se disfraza de JPG', async () => {
    const { comoJpg } = piezas(), foto = new Blob(['a'], { type: 'image/jpeg' });
    assert.equal(await comoJpg(foto, 'image/jpeg'), foto);
    assert.equal(await comoJpg(new Blob(['a']), 'image/heic'), null);
  });

  test(pagina + ': varias fotos van en JPG dentro del ZIP y «Guardar como» fija la extensión', () => {
    assert.match(html, /const foto = await fotoDeMensaje\(blob, m, tipo\);/);
    assert.match(html, /zipArchivosChat\(listos\)/);
    assert.match(html, /encode\(\(a\.foto\?''/);
    assert.match(html, /description: 'Foto JPG', accept: \{ 'image\/jpeg': \['\.jpg'\] \}/);
  });
}
