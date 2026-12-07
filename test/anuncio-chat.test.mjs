import test from 'node:test';
import assert from 'node:assert/strict';
import { pintaAnuncioDelChat, llegoPorAnuncio, mensajeDelAnuncio, createAnuncioDelChat } from '../anuncio-chat.mjs';
const esc = v => String(v).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const chat = { id:'a', anuncio_id:'11111', anuncio_titular:'Tus <b>quince</b>', anuncio_texto:'Agenda', anuncio_visto_en:'2026-12-06T22:00:00Z' };

test('anuncio: solo en chats que llegaron por uno y con todo el texto escapado', () => {
  assert.equal(llegoPorAnuncio({}), false);
  assert.equal(llegoPorAnuncio({ anuncio_clid:'x' }), true);
  const html = pintaAnuncioDelChat(chat, null, esc);
  assert.match(html, /Llegó por un anuncio/); assert.ok(!html.includes('<b>quince')); assert.ok(!html.includes('<img'));
});
test('anuncio: no acepta imágenes ni enlaces de otro sitio', () => {
  const html = pintaAnuncioDelChat({ ...chat, anuncio_url:'javascript:alert(1)' }, { imagen:'https://otro.com/a.jpg" onerror="x', enlace:'https://instagram.com.otro.com/p/1' }, esc);
  assert.ok(!html.includes('<img') && !html.includes('<a '));
  const bien = pintaAnuncioDelChat(chat, { imagen:'data:image/jpeg;base64,AAAA', enlace:'https://www.instagram.com/p/1/' }, esc);
  assert.match(bien, /^<a class="anc-tarjeta" href="https:\/\/www\.instagram\.com/); assert.equal(bien.match(/<img/g).length, 1);
});
test('anuncio: va en el primer mensaje del cliente desde que se vio', () => {
  const t = m => Date.parse(m.at);
  const mensajes = [{ id:1, direction:'in', at:'2026-11-01T10:00:00Z' }, { id:2, direction:'out', at:'2026-12-06T22:00:00Z' }, { id:3, direction:'in', at:'2026-12-06T21:59:00Z' }];
  assert.equal(mensajeDelAnuncio(chat, mensajes, t).id, 3);
  assert.equal(mensajeDelAnuncio({ anuncio_id:'1' }, mensajes, t).id, 1);
  assert.equal(mensajeDelAnuncio(chat, [], t), null);
});
test('anuncio: pide la imagen una sola vez y repinta al llegar', async () => {
  let pedidos = 0, repintados = [], suelta;
  const tarjeta = createAnuncioDelChat({ esc, repinta:id => repintados.push(id), llama:() => { pedidos++; return new Promise(r => { suelta = r; }); } });
  assert.equal(tarjeta({ id:'b' }), '');
  assert.match(tarjeta(chat), /quince/); tarjeta(chat);
  suelta({ ok:true, titulo:'Del servidor' }); await new Promise(r => setImmediate(r));
  assert.match(tarjeta(chat), /Del servidor/);
  assert.equal(pedidos, 1); assert.deepEqual(repintados, ['a']);
});
