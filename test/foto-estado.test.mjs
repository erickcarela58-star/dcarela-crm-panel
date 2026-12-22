// «Estado y redes» en las fotos del chat: solo las nuestras, en buena calidad y con permiso marcado. Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { esFotoPublicable, enAltaCalidad, avisoDePermiso, permisoAnotado } from '../estados-publica.mjs';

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

test('avisa si la ficha dice que no hay permiso', () => {
  assert.equal(avisoDePermiso(null), ''); assert.equal(avisoDePermiso({ publicar: true, menor: false }), '');
  assert.match(avisoDePermiso({ publicar: false }), /no permitió/i);
  assert.match(avisoDePermiso({ publicar: true, menor: true, tutor: false }), /menor/i);
  assert.equal(avisoDePermiso({ publicar: true, menor: true, tutor: true }), '');
});

test('un «no» de una sesión anterior sigue avisando aunque la entrega nueva aún no lo haya preguntado', () => {
  const sinPreguntar = { publicar: null, menor: null, tutor: null, at: null }, no = { publicar: false, menor: false, tutor: false, at: '2026-11-01T15:00:00.000Z' };
  assert.match(avisoDePermiso(permisoAnotado({ permiso: sinPreguntar, anteriores: [{ permiso: sinPreguntar }, { permiso: no }] })), /no permitió/i);
  assert.equal(avisoDePermiso(permisoAnotado({ permiso: { ...no, publicar: true }, anteriores: [{ permiso: no }] })), '', 'manda la última respuesta');
  for (const e of [null, undefined, {}, { permiso: sinPreguntar }]) assert.equal(permisoAnotado(e), null);
  assert.match(html, /avisoDePermiso\(permisoAnotado\(chat\?\.entrega\)\)/);
});

test('la página ofrece el botón en la foto y en la selección, y «Programar» sigue oculto', () => {
  assert.match(html, /data-gop="estado"/);
  assert.match(html, /data-bs="estado"/);
  assert.match(html, /const PROGRAMAR_FOTOS = CFG\.programarPublicacion === true/);
  assert.doesNotMatch(readFileSync(new URL('../crm-config.js', import.meta.url), 'utf8'), /programarPublicacion/);
});
