// El buscador de personas y mensajes de la bandeja. Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chatsDe, creaBuscador, pintaResultados, resalta } from '../busqueda-chats.mjs';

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
