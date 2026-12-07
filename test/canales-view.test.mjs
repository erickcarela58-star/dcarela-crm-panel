import test from 'node:test';
import assert from 'node:assert/strict';
import { estadoDeLinea, ultimoMensaje, filasDeCanales, estadoMarketplace, pintaTabla, controlesLinea } from '../canales-view.mjs';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
const base = { oficial: { lista: true }, web: true, p: { status:'connected', host_online: true }, bot: { oficial:'prueba', web:'off' }, redesActivas: false,
  redes: { instagram: { lista: true }, facebook: { lista: false, motivo:'Sin permiso <b>' }, tiktok: { lista: false, motivo:'Falta conectarlo' } },
  conteo: { whatsapp_cloud: 1, whatsapp_qr: 812, instagram: 4, facebook: 0, marketplace: 17 }, ultimo: { whatsapp_cloud:'Último ayer', whatsapp_qr:'Último ahora mismo', instagram:'Último hace 3 días', facebook:'', marketplace:'Último ayer' },
  numeros: { oficial:'849-524-5620', web:'809-757-5644' }, accesos: { ig:'https://ig', fb:'https://fb', mp:'https://mp' } };

test('la línea solo figura conectada si la sesión y la PC responden', () => {
  assert.equal(estadoDeLinea({ status:'connected', host_online: true }).tono, 'ok');
  assert.equal(estadoDeLinea({ status:'connected', host_online: false }).texto, 'La PC no responde');
  assert.equal(estadoDeLinea({ status:'connected', paused: true }).texto, 'Envíos en pausa');
  assert.equal(estadoDeLinea({ status:'code_ready' }).texto, 'Vinculando');
  assert.equal(estadoDeLinea({}).texto, 'Sin vincular');
});

test('el último mensaje se dice en palabras', () => {
  const ahora = Date.parse('2026-12-07T12:00:00Z');
  assert.equal(ultimoMensaje([null, '2026-12-07T11:20:00Z', '2026-12-01T00:00:00Z'], ahora), 'Último hace 40 min');
  assert.equal(ultimoMensaje(['2026-12-06T11:00:00Z'], ahora), 'Último ayer');
  assert.equal(ultimoMensaje([], ahora), 'Sin mensajes todavía');
});

test('cada canal sale una vez y dice lo que hace', () => {
  const filas = filasDeCanales(base), de = id => filas.find(f => f.id === id);
  assert.deepEqual(filas.map(f => f.id), ['whatsapp_cloud', 'whatsapp_qr', 'instagram', 'facebook', 'marketplace', 'tiktok']);
  assert.equal(de('whatsapp_cloud').mensajes.texto, '1 chat');
  assert.equal(de('whatsapp_qr').mensajes.texto, '812 chats');
  assert.equal(de('whatsapp_cloud').bot, 'Solo su chat, en prueba');
  assert.equal(de('instagram').mensajes.enlace, 'https://ig');
  assert.deepEqual(de('marketplace').mensajes, { texto:'17 chats', bandeja:'marketplace' });
  assert.equal(estadoMarketplace('2026-12-07T11:50:00Z', Date.parse('2026-12-07T12:00:00Z')).texto, 'Conectado');
  assert.equal(estadoMarketplace('2026-12-07T10:00:00Z', Date.parse('2026-12-07T12:00:00Z')).tono, 'mal');
  assert.equal(de('tiktok').conexion.texto, 'Falta conectarlo');
  assert.equal(filasDeCanales({ ...base, redes: null }).find(f => f.id === 'instagram').conexion.texto, 'Sin comprobar');
});

test('la tabla escapa los textos y deja los chats guardados a mano', () => {
  const html = pintaTabla(filasDeCanales(base), { esc, logos: {}, webAbierto: false, controles: controlesLinea({ esc, numero:'18097575644', pausa:'<x>' }) });
  assert.ok(!html.includes('<b>"') && html.includes('Sin permiso &lt;b&gt;') && html.includes('&lt;x&gt;'));
  assert.match(html, /data-ver-bandeja="instagram">Ver 4 guardados/);
  for (const id of ['bridgePairBtn', 'bridgePauseBtn', 'bridgeActivateBtn', 'bridgeHistoryBtn', 'bridgeRebuildBtn', 'bridgeLogoutBtn', 'bridgeCancelPair']) assert.equal(html.split('id="' + id + '"').length, 2, id);
});

test('pide el estado del bot con la operación que el servidor admite', async () => {
  const { creaCanales } = await import('../canales-view.mjs');
  const pedidas = [], caja = { firstElementChild: null, innerHTML: '' };
  const vista = creaCanales({ $: () => caja, esc: String, llama: async c => { pedidas.push(c); return { ok: false }; }, chats: () => [], canalDe: () => '', telefono: String,
    logos: {}, accesos: {}, numeroOficial: '', numeroWeb: '', redesActivas: () => false, leidoMarketplace: async () => '', motivoPausa: () => '', linea: { pon() {} } });
  await vista.pinta();
  assert.equal(pedidas.find(c => c.action === 'crmBot').operation, 'status');
});
