// Los botones que el dueño usa a diario. Si una actualización quita uno, esta prueba falla y no se publica.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { atajoEn, buscaRapidas, aplicaAtajo } from '../atajos-respuesta.mjs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const funcion = nombre => { const i = html.indexOf('\nfunction ' + nombre + '('); assert.ok(i > 0, 'falta ' + nombre); return html.slice(i, html.indexOf('\n}\n', i) + 2); };
const canal = funcion('esOficial') + "\nfunction canalDe(c){ return c.source; }\nlet modoHd=false;\n";
const menu = new Function('c', canal + funcion('menuAdjuntar') + '\nreturn menuAdjuntar(c);');
const COMUNES = ['adjImg', 'adjHd', 'adjCamara', 'adjDoc', 'adjCombo', 'adjCotiza', 'adjRapida', 'adjUbica', 'adjTarjeta'];
const OBLIGATORIOS = { whatsapp_qr: [...COMUNES, 'adjGif'], whatsapp_cloud: [...COMUNES, 'adjGif', 'adjTpl'], instagram: COMUNES, facebook: COMUNES };

for (const [source, ids] of Object.entries(OBLIGATORIOS)) test('el menú «+» de ' + source + ' conserva todos sus botones', () => {
  const m = menu({ source });
  for (const id of ids) assert.ok(m.includes('id="' + id + '"'), 'se perdió ' + id);
});
test('cada botón del menú tiene quien lo atienda, y el cuadro conserva los suyos', () => {
  for (const id of new Set(Object.values(OBLIGATORIOS).flat())) assert.ok(html.split("$('" + id + "')").length > 1 || html.split("'" + id + "'").length > 2, id + ' no hace nada');
  for (const id of ['adjMas', 'adjEmoji', 'adjMic', 'btnEnviar', 'recCancelar', 'recEnviar', 'citaX', 'busChat', 'texto']) assert.ok(html.includes('id="' + id + '"'), 'se perdió ' + id);
});
test('el menú de un mensaje conserva sus opciones', () => {
  for (const op of ['citar', 'reaccionar', 'reenviar', 'seleccionar', 'destacar', 'fijar', 'info', 'copiar', 'editar', 'retirar']) assert.ok(html.includes('data-op="' + op + '"'), 'se perdió ' + op);
});
test('reaccionar vale en las dos líneas de WhatsApp y nunca en una nota interna ni en Instagram', () => {
  const f = new Function('sel', 'm', "const CRM_WEB_RECUPERADO=true,ACCIONES_MENSAJE_WEB={reactions:true};" + canal + funcion('seReacciona') + '\nreturn seReacciona(m);');
  assert.equal(f({ source: 'whatsapp_cloud' }, { wamid: 'wamid.A1' }), true);
  assert.equal(f({ source: 'whatsapp_qr' }, { wamid: '3EB0A1' }), true);
  assert.equal(f({ source: 'whatsapp_cloud' }, { wamid: '' }), false);
  assert.equal(f({ source: 'instagram' }, { wamid: 'mid.1' }), false);
});
test('«:», «/» y «:/» abren las respuestas rápidas; un enlace, una hora o una carita no', () => {
  for (const [t, busca] of [[':', ''], ['/', ''], [':/', ''], ['/pre', 'pre'], ['Hola :ubi', 'ubi'], ['Hola\n:/niños', 'niños']]) assert.equal(atajoEn(t, t.length)?.busca, busca, t);
  for (const t of ['https://', 'https:/', '3:30', ':)', ': )', 'y/o', 'Precio:', 'fin / otro']) assert.equal(atajoEn(t, t.length), null, t);
});
test('el atajo se cambia por la respuesta sin tocar lo demás y ordena por parecido', () => {
  const filas = [{ title: 'Horario', body: 'Abrimos a las 9' }, { title: 'Precio quinceañera', body: 'Desde…', categoria: 'quince' }, { title: 'Niños', body: 'Precio infantil' }, { title: 'Vacía', body: '' }];
  assert.deepEqual(buscaRapidas(filas, 'pre').map(f => f.title), ['Precio quinceañera', 'Niños']);
  assert.deepEqual(buscaRapidas(filas, 'ninos').map(f => f.title), ['Niños']);
  assert.equal(buscaRapidas(filas, '', 'quince')[0].title, 'Precio quinceañera'); assert.equal(buscaRapidas(filas).length, 3);
  const t = 'Hola /hor, gracias', a = atajoEn(t, 9);
  assert.deepEqual(aplicaAtajo(t, a, 'Abrimos a las 9'), { valor: 'Hola Abrimos a las 9, gracias', cursor: 20 });
});
