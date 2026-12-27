// «Estado y redes» en las fotos del chat: solo las nuestras, en buena calidad y sin un «no» del cliente. Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { esFotoPublicable, enAltaCalidad, avisoDePermiso, avisoDePersona } from '../estados-publica.mjs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const foto = extra => ({ id: 'm1', direction: 'out', msg_type: 'image', media_id: 'x', sender: 'agent', ...extra });

test('solo fotos enviadas por nosotros', () => {
  assert.equal(esFotoPublicable(foto(), 'image'), true);
  assert.equal(esFotoPublicable(foto({ msg_type: 'document' }), 'image'), true, 'la foto mandada como documento');
  for (const [m, tipo] of [[foto({ direction: 'in' }), 'image'], [foto({ sender: 'bot' }), 'image'], [foto(), 'video'], [foto(), 'sticker'],
    [foto({ _enviando: true }), 'image'], [foto({ pendiente_red: true }), 'image'], [foto({ metadata: { deleted: true } }), 'image'], [foto({ metadata: { vista_unica: true } }), 'image'],
    [foto({ id: '' }), 'image'], [foto({ delivery_status: 'failed' }), 'image'], [null, 'image']]) assert.equal(esFotoPublicable(m, tipo), false);
});

test('ni combos ni flyers ni recibos', () => {
  for (const extra of [{ media_filename: 'combo-bodas.jpg' }, { media_filename: 'Flyer navidad.png' }, { media_filename: 'catalogo.jpg' }, { body: 'Combo Rubí — RD$3,500' }, { media_filename: 'factura-12.png' }, { body: 'Te comparto estas opciones:' }])
    assert.equal(esFotoPublicable(foto(extra), 'image'), false, JSON.stringify(extra));
  assert.equal(esFotoPublicable(foto({ media_filename: 'DSC_0123.jpg', body: 'Aquí van tus fotos' }), 'image'), true);
});

test('la misma medida de alta calidad que la Fototeca', () => {
  assert.equal(enAltaCalidad(1600, 1067), true); assert.equal(enAltaCalidad(1067, 1600), true);
  assert.equal(enAltaCalidad(1280, 960), false); assert.equal(enAltaCalidad(1600, 900), false); assert.equal(enAltaCalidad(0, 0), false);
});

const p = publicar => ({ permiso: { publicar, menor: null, tutor: null } });
test('un «no» de cualquier sesión frena, aunque en otra conste un «sí»', () => {
  for (const e of [p(false), { ...p(null), anteriores: [p(null), p(false)] }, { ...p(true), anteriores: [p(false)] }, { ...p(false), anteriores: [p(true)] }]) assert.match(avisoDePermiso(e), /no permitió/i);
  for (const e of [null, undefined, {}, p(null), p(true), { ...p(null), anteriores: [p(true), {}] }]) assert.equal(avisoDePermiso(e), '');
});

test('vale el «no» anotado en el otro chat de la misma persona', () => {
  const chat = { wa_phone: '18095550103', entrega: p(true) };
  assert.match(avisoDePersona(chat, [{ wa_phone: '8095550103', entrega: p(false) }]), /no permitió/i);
  assert.match(avisoDePersona({ pos_client_id: 'c1' }, [{ pos_client_id: 'c1', wa_phone: '1', entrega: p(false) }]), /no permitió/i);
  assert.equal(avisoDePersona(chat, [{ wa_phone: '18095550199', entrega: p(false) }]), '');
  assert.equal(avisoDePersona({ entrega: p(null) }, [{ entrega: p(false) }]), '', 'dos fichas sin teléfono no son la misma persona');
});

const cuerpo = html.slice(html.indexOf('async function publicaFotosDelChat('), html.indexOf('// Los mensajes elegidos, en el orden del hilo'));
async function publica(entrega, otras = []){
  const pasos = [];
  const f = new Function('sel', 'fotoDelChat', 'MAX_PIEZAS', 'avisoDePersona', 'CONVS_TODAS', 'avisa', 'esBajoDemanda', 'adjuntoDe', 'fetch', 'createImageBitmap', 'enAltaCalidad', 'modoSeleccion', 've', 'PUBLICADOR', 'PERMISO_FOTOS', cuerpo + 'return publicaFotosDelChat;')(
    { entrega, wa_phone: '18095550103' }, () => true, 50, avisoDePersona, otras, (...a) => pasos.push(a.join(': ')), () => false, m => ({ url: m.url }), async url => { pasos.push('baja'); if (url === 'rota') throw new Error('x'); return { blob: async () => url }; },
    async () => ({ width: 1600, height: 1067, close(){} }), enAltaCalidad, false, v => pasos.push(v), { foto: b => pasos.push('publicador ' + b.length) }, { puedePublicar: async () => true });
  await f([{ url: 'a' }, { url: 'rota' }, { url: 'b' }]);
  return pasos;
}
test('con un «no» se dice y no se baja ni se prepara nada; sin él va la tanda entera sin casillas', async () => {
  const no = await publica({ ...p(true), anteriores: [p(false)] });
  assert.equal(no.length, 1); assert.match(no[0], /No se puede publicar.*no permitió/);
  assert.match((await publica(p(true), [{ wa_phone: '18095550103', entrega: p(false) }]))[0], /no permitió/);
  assert.deepEqual((await publica(p(null))).slice(-3), ['1 foto no va: No se abrieron o son pequeñas.', 'estados', 'publicador 2']);
  assert.doesNotMatch(cuerpo, /cuadroAqui|checkbox/);
});

test('la página ofrece el botón en la foto y en la selección, y toma la tanda completa', () => {
  assert.match(html, /data-gop="estado"/);
  assert.match(html, /data-bs="estado"/);
  assert.match(html, /publicaFotosDelChat\(tandaDeFotos\(m\), opArchivo\)/);
});
