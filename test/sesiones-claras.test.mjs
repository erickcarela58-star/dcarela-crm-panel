// «Sesiones de trabajo» montada de verdad (linkedom) con un servidor de mentira que contesta cuando la prueba quiere.
// Ejecutar con NODE_PATH apuntando a una instalación de linkedom. Los datos son inventados y no hay red.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createSesiones, pintaFiltros, pintaFilas, pintaFicha } from '../sesiones-trabajo-view.mjs';
import { pintaTarjeta } from '../empleado-view.mjs';

const { parseHTML } = createRequire(import.meta.url)('linkedom');
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
const vuelta = async () => { for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r)); };
const fila = (id, extra) => ({ id, fuente:'estados', titulo:'Fila ' + id, estado:'espera', dice:'Aprobada, falta publicarla', at:'2026-12-24T12:00:00Z', foto:true, ...extra });
const pieza = (texto, extra) => ({ ok:true, titulo:'Título ' + texto, texto, canal:'Estado de WhatsApp', imagen:'data:x', publicable:true, ...extra });
const A = 'planificador:a', B = 'planificador:b', P = 'propuesta:00000000-0000-4000-8000-000000000001';

async function monta(t, filas, { acepta = () => true } = {}) {
  t.mock.timers.enable({ apis:['setTimeout', 'setInterval'] });
  const { document, window } = parseHTML('<html><body><div id="x"></div></body></html>'), raiz = document.getElementById('x');
  globalThis.document = document; globalThis.matchMedia = () => ({ matches:false });
  const pedidos = [], avisos = [], dicho = [], lista = { sesiones:filas };
  const responde = async (que, r) => { const p = pedidos.find(x => !x.hecho && (x.c.operation || x.c.action) === que && (!r.de || x.c.id === r.de)); assert.ok(p, 'no hay pedido de ' + que); p.hecho = true; p.resolve(r); await vuelta(); };
  const llama = c => new Promise(resolve => {
    if (c.operation === 'sesiones') return resolve({ ok:true, dias:14, usdMes:0, topeUsd:12, fuentes:[{ clave:'estados', nombre:'Estados', leida:true, cuentas:{ espera:lista.sesiones.length } }], sesiones:lista.sesiones });
    pedidos.push({ c, resolve });
  });
  const vista = createSesiones({ esc, llama, avisa:(...a) => avisos.push(a), confirma:async texto => { dicho.push(texto); return acepta(); }, abreChat() {}, irA() {}, visible:() => false, sinServidor() {} });
  vista.monta(raiz); await vista.carga(); await vuelta();
  const $ = sel => raiz.querySelector(sel);
  const pulsa = async sel => { const b = typeof sel === 'string' ? $(sel) : sel; assert.ok(b, 'no está ' + sel); b.dispatchEvent(new window.Event('click', { bubbles:true })); await vuelta(); };
  const abre = id => pulsa('.trb-filas [data-trb-abre="' + id + '"]');
  const charla = () => $('.trb-charla').innerHTML;
  const enviados = accion => pedidos.filter(x => (x.c.operation || x.c.action) === accion).map(x => x.c);
  t.after(() => { delete globalThis.document; delete globalThis.matchMedia; });
  return { $, pulsa, abre, charla, responde, enviados, avisos, dicho, lista, vista };
}

test('la respuesta tardía de otra fila no se pinta y se publica solo lo que se ve', async t => {
  const m = await monta(t, [fila(A), fila(B)]);
  await m.abre(A); assert.match(m.charla(), /Abriendo/); assert.doesNotMatch(m.charla(), /No se pudo abrir/);
  await m.abre(B);
  await m.responde('sesion_ficha', { de:A, ...pieza('texto de A') });
  assert.doesNotMatch(m.charla(), /texto de A/); assert.match(m.charla(), /Abriendo/); assert.equal(m.$('[data-trb-publica]'), null);
  await m.responde('sesion_ficha', { de:B, ...pieza('texto de B') });
  await m.pulsa('[data-trb-publica]');
  assert.deepEqual(m.enviados('contenidoPublica'), [{ action:'contenidoPublica', id:'b' }]); assert.match(m.dicho[0], /Estado de WhatsApp.*\n\nTítulo texto de B\n\ntexto de B$/s);
});
test('un botón pintado para otra pieza no llama al servidor', async t => {
  const m = await monta(t, [fila(A), fila(B)]);
  await m.abre(B); await m.responde('sesion_ficha', pieza('B', { decide:true, aprobable:true }));
  m.$('[data-trb-de]').setAttribute('data-trb-de', A);
  await m.pulsa('[data-trb-publica]'); await m.pulsa('[data-trb-pieza="si"]'); await m.pulsa('[data-trb-pieza="no"]');
  assert.equal(m.dicho.length + m.enviados('contenidoPublica').length + m.enviados('contenidoAprueba').length + m.enviados('contenidoRechaza').length, 0);
});
test('si se abre otra fila mientras se pregunta, no se publica; dos clics preguntan y publican una vez', async t => {
  let suelta; const m = await monta(t, [fila(A), fila(B)], { acepta:() => new Promise(r => { suelta = r; }) });
  await m.abre(A); await m.responde('sesion_ficha', pieza('A'));
  await m.pulsa('[data-trb-publica]'); await m.abre(B); suelta(true); await vuelta();
  assert.equal(m.enviados('contenidoPublica').length, 0); assert.equal(m.avisos.at(-1)[0], 'No se publicó');
  await m.responde('sesion_ficha', { de:B, ...pieza('B') });
  const boton = m.$('[data-trb-publica]');
  await m.pulsa(boton); await m.pulsa(boton); suelta(true); await vuelta(); await m.pulsa(boton);
  assert.equal(m.dicho.length, 2); assert.deepEqual(m.enviados('contenidoPublica').map(c => c.id), ['b']);
});
test('el resultado de publicar se dice sin dar por hecho lo que no se confirmó, y nunca se repite solo', async t => {
  const m = await monta(t, [fila(A)]);
  await m.abre(A);
  for (const [r, dice] of [[{ ok:true, en_cola:true }, /^En camino, falta confirmar/], [{ ok:true, sin_confirmar:true }, /^En camino/], [{ ok:true, ya:true }, /^Ya se había enviado/], [{ ok:true }, /^Publicado/],
    [{ ok:false, error:'Falta una foto.' }, /^No se publicó,Falta una foto\./], [{ ok:false, red:true, error:'Failed to fetch' }, /^Sin confirmar: mire la cuenta antes de repetir/]]) {
    await m.responde('sesion_ficha', pieza('A'));
    await m.pulsa('[data-trb-publica]'); await m.responde('contenidoPublica', r);
    assert.match(m.avisos.at(-1).join(), dice);
  }
  await m.responde('sesion_ficha', pieza('A'));
  await m.pulsa('[data-trb-publica]'); t.mock.timers.tick(120_000); await vuelta();
  assert.match(m.avisos.at(-1)[0], /^Sin confirmar/); assert.equal(m.enviados('contenidoPublica').length, 7);
});
test('lo que no contesta en 20 segundos se dice, se puede reintentar y no deja trabada la pantalla', async t => {
  const m = await monta(t, [fila(A), fila('asistente:t', { fuente:'asistente', foto:false })]);
  await m.abre(A); t.mock.timers.tick(20_000); await vuelta();
  assert.match(m.charla(), /No se pudo abrir.*data-trb-reabre/s);
  await m.pulsa('[data-trb-reabre]'); assert.match(m.charla(), /Abriendo/); assert.equal(m.enviados('sesion_ficha').length, 2);
  await m.abre('asistente:t'); t.mock.timers.tick(20_000); await vuelta();
  assert.match(m.charla(), /No se pudo abrir.*data-trb-reabre/s);
});
test('abrir otra fila mientras algo se guarda cambia el contenido y lo pide', async t => {
  const m = await monta(t, [fila(A), fila(B), fila('asistente:t', { fuente:'asistente', foto:false })]);
  await m.abre(A); await m.responde('sesion_ficha', pieza('A', { decide:true, aprobable:true }));
  await m.pulsa('[data-trb-pieza="si"]');
  await m.abre(B); assert.doesNotMatch(m.charla(), /Título A|>A</); await m.responde('sesion_ficha', { de:B, ...pieza('texto de B') }); assert.match(m.charla(), /texto de B/);
  await m.abre('asistente:t'); assert.match(m.charla(), /Abriendo/); assert.equal(m.enviados('sesion').length, 1);
});
test('una propuesta se abre aunque no tenga foto, se decide con su tarjeta y pasa a la siguiente', async t => {
  const m = await monta(t, [fila(P, { foto:false, dice:'Espera su aprobación' }), fila(B)]);
  await m.abre(P);
  const id = P.slice(10), propuesta = { id, tipo:'estado', titulo:'Estado nuevo', datos:{ texto:'Feliz Navidad' }, estado:'propuesta' };
  await m.responde('sesion_ficha', { ok:true, id:P, propuesta, campanaDia:25, decide:true });
  assert.match(m.charla(), /Feliz Navidad.*data-emp-decide="si">Publicar Estado/s);
  m.lista.sesiones = [fila(B)];
  await m.pulsa('[data-emp-decide="si"]'); assert.match(m.dicho[0], /Feliz Navidad/);
  await m.responde('decide', { ok:true });
  assert.deepEqual(m.enviados('decide'), [{ action:'crmEmpleado', operation:'decide', id, aprobar:true }]);
  assert.equal(m.enviados('sesion_ficha').at(-1).id, B);
});
test('aprobada una de Instagram, pasa a la siguiente y salta las que se suben a mano', async t => {
  const H = 'planificador:h', m = await monta(t, [fila(A), fila(H, { a_mano:true }), fila(B)]);
  await m.abre(A); await m.responde('sesion_ficha', pieza('A', { canal:'Instagram', decide:true, aprobable:true }));
  m.lista.sesiones = [fila(H, { a_mano:true }), fila(A, { a_mano:true }), fila(B)];
  await m.pulsa('[data-trb-pieza="si"]'); await m.responde('contenidoAprueba', { ok:true, hechas:['a'] });
  assert.equal(m.enviados('sesion_ficha').at(-1).id, B);
});
test('el botón de una publicación dice que aprobar no publica', () => {
  const p = canal => ({ id:'p', tipo:'publicacion', titulo:'t', datos:{ canal, texto:'x', fecha:'2026-12-26', hora:'18:00', idea_visual:'y' } });
  assert.match(pintaTarjeta(p('whatsapp_estado'), esc), /Aprobar y hacer el flyer.*Aprobar no publica\. Después verá el flyer en Estados para aprobarlo y publicarlo\./s);
  assert.match(pintaTarjeta(p('instagram'), esc), /en el Planificador para aprobarlo y publicarlo/);
  const v = canal => pintaFicha(fila(A), null, esc, { ok:true, imagen:'data:x', texto:'x', canal, decide:true, aprobable:true });
  assert.match(v('Estado de WhatsApp'), /Aprobar no publica\./); assert.match(v('Instagram'), /Aprobar no publica ahora\./); assert.doesNotMatch(v('Instagram'), /data-trb-publica/);
});
test('lo que ya pasó va en su filtro y al final; un servidor anterior no lo enseña', () => {
  const datos = { fuentes:[{ clave:'estados', nombre:'Estados', leida:true, cuentas:{ espera:1, pasada:7 } }], sesiones:[fila(A), fila(B, { estado:'pasada', titulo:'Vieja' })] };
  assert.match(pintaFiltros(datos, { estado:'', fuente:'' }, esc), /Todas <b>1<\/b>.*Terminadas.*Ya pasaron <b>7<\/b><\/button>$/);
  assert.doesNotMatch(pintaFilas(datos, { estado:'', fuente:'' }, '', esc), /Vieja|no caben/); assert.match(pintaFilas(datos, { estado:'pasada', fuente:'' }, '', esc), /Vieja.*Hay 6 más/s);
  assert.doesNotMatch(pintaFiltros({ fuentes:[{ leida:true, cuentas:{ espera:1 } }], sesiones:[] }, { estado:'', fuente:'' }, esc), /Ya pasaron/);
});
test('el carrusel y la conversación actúan sobre lo que se abrió', async t => {
  const C = 'carruseles:c1', H = 'asistente:t';
  const m = await monta(t, [fila(C, { fuente:'carruseles', foto:true }), fila(H, { fuente:'asistente', foto:false })]);
  await m.abre(C); assert.match(m.charla(), /Abriendo/);
  await m.responde('carrusel', { ok:true, carrusel:{ estado:'permiso', laminas:3, leyenda:'Texto del carrusel' } });
  assert.match(m.charla(), /Texto del carrusel/);
  await m.pulsa('[data-sr="carrusel_aprueba"]');
  assert.deepEqual(m.enviados('carrusel_aprueba'), [{ action:'sesionesRedes', operation:'carrusel_aprueba', id:'c1' }]);
  await m.abre(H); assert.match(m.charla(), /Abriendo/);
  const propuesta = { id:'p9', turno:'t', tipo:'tarea', titulo:'Llamar', datos:{ fecha:'2026-12-26' }, estado:'propuesta' };
  await m.responde('sesion', { ok:true, id:H, turnos:[{ id:'t', encargo:'Encargo', informe:'Listo.', estado:'listo', usd:0, inicio:'2026-12-24T12:00:00Z', plan:[], actividad:[] }], propuestas:[propuesta] });
  await m.pulsa('[data-emp-decide="si"]');
  assert.deepEqual(m.enviados('decide'), [{ action:'crmEmpleado', operation:'decide', id:'p9', aprobar:true }]);
});
test('si aprobar una propuesta no tiene respuesta clara, no se dice que falló', async t => {
  const m = await monta(t, [fila(P, { foto:false })]);
  await m.abre(P);
  const propuesta = { id:P.slice(10), tipo:'estado', titulo:'Estado', datos:{ texto:'x' }, estado:'propuesta' }, ficha = { ok:true, id:P, propuesta, campanaDia:25, decide:true };
  await m.responde('sesion_ficha', ficha);
  await m.pulsa('[data-emp-decide="si"]'); await m.responde('decide', { ok:false, red:true, error:'Failed to fetch' });
  assert.match(m.avisos.at(-1)[0], /^Sin confirmar/);
  await m.pulsa('[data-emp-decide="si"]'); t.mock.timers.tick(120_000); await vuelta();
  assert.match(m.avisos.at(-1)[0], /^Sin confirmar/); assert.equal(m.enviados('decide').length, 2, 'solo los dos clics');
});
