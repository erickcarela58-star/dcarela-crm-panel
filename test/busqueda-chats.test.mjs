// El buscador de personas y mensajes de la bandeja. Datos ficticios.
import test from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { chatsDe, creaBuscador, pintaResultados, resalta, creaFiltroDeBusqueda } from '../busqueda-chats.mjs';

const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
const tras = () => new Promise(s => setImmediate(s));
function banco(respuestas = {}) {
  const pedidos = [], pintados = [], relojes = [];
  const buscador = creaBuscador({ pide:async t => { pedidos.push(t); const r = respuestas[t]; return typeof r === 'function' ? r() : r ?? { ok:true, chats:[] }; },
    pinta:x => pintados.push(x), pausa:f => { relojes.push(f); return relojes.length; }, suelta:n => { if (n) relojes[n - 1] = null; } });
  const corre = async () => { const f = relojes.splice(0); f.forEach(x => x?.()); await tras(); await tras(); };
  return { buscador, pedidos, pintados, corre };
}

test('se busca al dejar de escribir, una sola vez y con lo último', async () => {
  const b = banco();
  for (const t of ['dec', 'deco', 'decoracion']) b.buscador.busca(t);
  await b.corre();
  assert.deepEqual(b.pedidos, ['decoracion']);
  assert.deepEqual(b.pintados.map(p => p.buscando), [true, true, true, false]);
});
test('una respuesta vieja que llega tarde no tapa a la nueva', async () => {
  let suelta; const b = banco({ vieja:() => new Promise(s => { suelta = s; }), nueva:{ ok:true, chats:[{ conversation_id:'n' }] } });
  b.buscador.busca('vieja'); await b.corre(); b.buscador.busca('nueva'); await b.corre();
  suelta({ ok:true, chats:[{ conversation_id:'v' }] }); await tras(); await tras();
  assert.equal(b.pintados.at(-1).texto, 'nueva');
});
test('si el servidor está ocupado se reintenta solo, y borrar el cuadro lo cancela', async () => {
  let n = 0; const b = banco({ hola:() => ++n < 3 ? { ok:false, status:429 } : { ok:true, chats:[] } });
  b.buscador.busca('hola'); for (let i = 0; i < 4; i++) await b.corre();
  assert.equal(n, 3); assert.equal(b.pintados.at(-1).r.ok, true);
  b.buscador.busca('hola mundo'); b.buscador.busca(''); await b.corre();
  assert.deepEqual(b.pintados.at(-1), { texto:'', r:null, buscando:false }); assert.ok(!b.pedidos.includes('hola mundo'));
});
test('se resalta sin mirar tildes ni mayúsculas, y sin abrir la puerta a HTML', () => {
  assert.equal(resalta('Decoración de GLOBOS', 'globos decoracion', esc), '<mark>Decoración</mark> de <mark>GLOBOS</mark>');
  assert.equal(resalta('<b>hola</b>', 'hola', esc), '&lt;b&gt;<mark>hola</mark>&lt;/b&gt;');
  assert.equal(resalta('Mi número es (809) 555-0101', '18095550101', esc), 'Mi número es (<mark>809) 555-0101</mark>');
  assert.equal(resalta('a.b', '.', esc), 'a<mark>.</mark>b');
});
test('los resultados van por chat, con su fecha y el salto al mensaje; quien ya sale en la lista no se repite', () => {
  const m = (id, texto, direction = 'in') => ({ id, texto, direction, created_at:'2026-06-01T10:00:00.000Z' });
  const r = { ok:true, mirados:40000, total_chats:3, chats:[{ conversation_id:'a', nombre:'Ana', por:'contacto', total:0, mensajes:[] }, { conversation_id:'b', nombre:'Beatriz', telefono:'18095550102', por:'contacto', total:0, mensajes:[], ignorado:true },
    { conversation_id:'c', nombre:'', telefono:'18095550103', por:'mensaje', total:7, mensajes:[m('m1', 'hola'), m('m2', 'hola', 'out')] }] };
  const html = pintaResultados({ r, texto:'hola', esc, fecha:() => '1 jun', telefono:t => 'T' + t, yaEnLista:new Set(['a']) });
  assert.doesNotMatch(html, />Ana</); assert.match(html, /Beatriz<em>ignorado<\/em>/);
  assert.match(html, /data-resconv="c" data-resmsg="m1" data-resfecha="2026-06-01/); assert.match(html, /<b>Usted:<\/b> <mark>hola/);
  assert.match(html, /T18095550103/); assert.match(html, /Ver los 7 de este chat/); assert.match(html, /Hay 2 chats más/);
  assert.match(pintaResultados({ r:{ ok:true, chats:[], mirados:40000 }, texto:'x', esc, fecha:String, telefono:String }), /40,000/);
});
test('con el servidor anterior también se agrupa', () => {
  const chats = chatsDe({ resultados:[{ id:'1', conversation_id:'a', contacto:'Ana', texto:'x' }, { id:'2', conversation_id:'a', contacto:'Ana', texto:'y' }] });
  assert.equal(chats.length, 1); assert.equal(chats[0].total, 2);
});

test('al escribir se pasa a «Todos» y al borrar vuelve el filtro que había', () => {
  const f = creaFiltroDeBusqueda();
  assert.equal(f.escribe('m', 'can:whatsapp_cloud'), 'todos');
  assert.equal(f.escribe('ma', 'todos'), 'todos');
  assert.equal(f.escribe('', 'todos'), 'can:whatsapp_cloud');
  assert.equal(f.escribe('', 'sinleer'), 'sinleer');
});
test('un filtro tocado mientras se busca manda, y se queda al borrar', () => {
  const f = creaFiltroDeBusqueda();
  f.escribe('maria', 'sinleer');
  assert.equal(f.elige('maria', 'can:instagram'), 'can:instagram');
  assert.equal(f.escribe('maria r', 'can:instagram'), 'can:instagram');
  assert.equal(f.escribe('  ', 'can:instagram'), 'can:instagram');
});

// La lista de verdad, sacada del panel, con chats inventados.
const PANEL = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const trozo = (desde, hasta) => { const i = PANEL.indexOf(desde), j = PANEL.indexOf(hasta, i); assert.ok(i > 0 && j > i, desde); return PANEL.slice(i, j); };
function lista({ filtro, texto }){
  const chat = (_id, customer_name, source, extra = {}) => ({ _id, customer_name, source, last_message_at:'2026-12-2' + extra.dia, ...extra });
  const CONVS = [chat('fijo', 'Pedro', 'whatsapp_cloud', { dia:4, pin:true, last_message_preview:'dile a maria' }), chat('web', 'María Web', 'whatsapp_qr', { dia:3 }), chat('ofi', 'Maria Oficial', 'whatsapp_cloud', { dia:2 }), chat('otro', 'Luis', 'whatsapp_cloud', { dia:1 })];
  const codigo = trozo('function sinTildes(v){', 'function telefonoParaChat') + trozo('function filtradas(){', '/* ---- Buscar dentro de los mensajes');
  return new Function('filtro', '$', 'CONVS', 'CONVS_IGNORADAS', 'CONVS_OCULTAS', 'CONVS_REDES', 'canalDe', 'claveOculta', 'anclado', codigo + ';return filtradas().map(c => c._id);')(
    filtro, () => ({ value:texto }), CONVS, [chat('ign', 'Maria Ignorada', 'whatsapp_qr', { dia:0 })], [chat('ocu', 'Maria Oculta', 'whatsapp_qr', { dia:0 })], [], c => c.source, () => 'x', c => c.pin === true);
}
test('buscar en «Todos» trae las dos líneas, ignorados y desvinculados; primero quien se llama así', () => {
  assert.deepEqual(lista({ filtro:'todos', texto:'maria' }), ['web', 'ofi', 'ign', 'ocu', 'fijo']);
  assert.deepEqual(lista({ filtro:'can:whatsapp_cloud', texto:'maria' }), ['ofi', 'fijo']);
  assert.equal(lista({ filtro:'todos', texto:'' })[0], 'fijo');
});
test('al escribir, la lista vuelve al primer resultado', () => {
  const oyente = trozo("$('buscaChat').addEventListener('input'", "$('buscaChat').addEventListener('keydown'");
  const orden = ['FILTRO_BUSCA.escribe', 'pintaChats()', "$('chats').scrollTop = 0", 'BUSCADOR.busca'].map(x => oyente.indexOf(x));
  assert.ok(orden[0] > 0 && orden.every((n, i) => !i || n > orden[i - 1]));
});
