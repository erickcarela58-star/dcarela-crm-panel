// Lo que no salió y el servidor intenta otra vez: se ve igual tras cerrar el navegador y nunca se crea otra solicitud. Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaEnvios, globoDeEnvio, pieEnvio } from '../envios-web.mjs';
import { creaPendientes, envioDePendiente, pieReaccion, textoReintento } from '../reintentos-chat.mjs';

const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
const respira = async () => { for (let i = 0; i < 12; i++) await new Promise(s => setImmediate(s)); };
const R = { intento:2, at:'2026-12-23T22:10:00.000Z', hasta:'2026-12-24T01:00:00.000Z' }, ahora = Date.parse('2026-12-23T22:07:00.000Z');
const ver = { hora:ms => new Date(ms).toISOString().slice(11, 16), dia:ms => new Date(ms - 4 * 3600000).toISOString().slice(0, 10), ahora };
const fila = x => ({ request_id:'r1', status:'queued', texto:'Hola <b>', created_at:'2026-12-23T22:00:00.000Z', mio:true, reintento:R, ...x });

test('dice el intento y la hora; con la línea caída o en pausa dice qué espera', () => {
  assert.equal(textoReintento(R, ver), 'Se reintenta solo · intento 2, 22:10');
  assert.equal(textoReintento({ ...R, at:'2026-12-24T12:00:00.000Z' }, ver), 'Se reintenta solo · intento 2, mañana, 12:00');
  assert.match(textoReintento({ ...R, linea:'desconectada' }, ver), /cuando vuelva WhatsApp Web, hasta las 01:00/);
  assert.match(textoReintento({ ...R, linea:'pausa' }, ver), /en pausa/);
});
test('el globo trae «Enviar ahora» y «Cancelar»; con la línea detenida solo «Cancelar»', () => {
  const pie = pieEnvio(envioDePendiente(fila(), 'c1'), esc, ver);
  assert.match(pie, /data-envio="ya" data-envio-id="r1"/); assert.match(pie, /data-envio="cancela"/); assert.doesNotMatch(pie, /fallo/);
  const parada = pieEnvio(envioDePendiente(fila({ reintento:{ ...R, linea:'desconectada' } }), 'c1'), esc, ver);
  assert.doesNotMatch(parada, /Enviar ahora/); assert.match(parada, /Cancelar/);
});
test('lo de otra persona dice quién lo escribió, y un nombre raro no se cuela como código', () => {
  const pie = pieEnvio(envioDePendiente(fila({ mio:false, autor:'<img src=x>' }), 'c1'), esc, ver);
  assert.match(pie, /Lo escribió &lt;img/); assert.doesNotMatch(pie, /<img/);
  assert.match(pieEnvio(envioDePendiente(fila({ mio:false, recordatorio:true }), 'c1'), esc, ver), /Recordatorio de cita/);
});
test('agotado: dice el motivo; lo dudoso no ofrece enviarse', () => {
  const pie = pieEnvio(envioDePendiente(fila({ status:'canceled', reason:'agotado', reintento:undefined }), 'c1'), esc, ver);
  assert.match(pie, /No salió\. Se intentó varias veces/); assert.match(pie, /data-envio="repite"/);
  assert.doesNotMatch(pieEnvio(envioDePendiente(fila({ status:'review', reintento:undefined }), 'c1'), esc, ver), /data-envio="(ya|repite)"/);
});
test('un archivo se ve con su miniatura o con su nombre, sin pedir nada', () => {
  const thumb = 'data:image/jpeg;base64,AAAA', g = m => globoDeEnvio(envioDePendiente(fila({ texto:'Mire', media:m }), 'c1'));
  assert.equal(g({ kind:'image', mime:'image/jpeg', filename:'a.jpg', size:9, thumb }).media_url, thumb);
  const doc = g({ kind:'document', mime:'application/pdf', filename:'lista.pdf', size:9 }); assert.equal(doc.msg_type, 'text'); assert.equal(doc.body, 'Archivo: lista.pdf\nMire');
});
test('la reacción que espera o que no salió se dice bajo su mensaje', () => {
  const o = { request_id:'x1', message_id:'m1', emoji:'👍', status:'queued', reintento:R };
  assert.match(pieReaccion(o, esc, ver), /La reacción 👍: se reintenta sola · intento 2/);
  assert.match(pieReaccion({ ...o, status:'canceled', reintento:undefined }, esc, ver), /no salió.*Enviar otra vez/);
  assert.equal(pieReaccion({ ...o, reintento:undefined }, esc, ver), ''); assert.equal(pieReaccion(null, esc), '');
});

function banco(contesta){
  const b = { pedidos:[], relojes:[], abierto:'c1', cambios:0 };
  b.p = creaPendientes({ llama:async c => { b.pedidos.push(c); return contesta(c, b); }, abierto:() => b.abierto, cambia:() => b.cambios++,
    pausa:f => { b.relojes.push(f); return b.relojes.length; }, borra:() => { b.relojes = []; } });
  b.pasa = async () => { b.relojes.splice(0).forEach(f => f()); await respira(); };
  return b;
}
test('se pregunta al abrir y solo mientras quede algo en el chat que se está viendo', async () => {
  let mensajes = [fila()]; const b = banco(() => ({ ok:true, mensajes, reacciones:[] }));
  await b.p.carga('c1'); assert.equal(b.p.mensajes('c1').length, 1); assert.equal(b.cambios, 1);
  await b.pasa(); assert.equal(b.pedidos.length, 2); assert.equal(b.cambios, 1, 'igual que antes: no se repinta');
  mensajes = []; await b.pasa(); assert.equal(b.p.mensajes('c1').length, 0); assert.equal(b.relojes.length, 0);
  mensajes = [fila()]; await b.p.carga('c1'); b.abierto = 'c2'; await b.pasa(); assert.equal(b.pedidos.length, 4, 'al irse a otro chat no se pregunta más');
});
test('un servidor anterior no la conoce: se pregunta una vez y no más', async () => {
  const b = banco(() => ({ ok:false, status:400 })); await b.p.carga('c1'); await b.p.carga('c1'); assert.equal(b.pedidos.length, 1);
});
test('un corte no borra lo que se veía, y lo cancelado o repetido no se enseña', async () => {
  let r = { ok:true, mensajes:[fila(), fila({ request_id:'r2', status:'canceled', reason:'cancelado' })], reacciones:[] }; const b = banco(() => r);
  await b.p.carga('c1'); assert.deepEqual(b.p.mensajes('c1').map(e => e.id), ['r1']);
  r = { ok:false, status:503 }; await b.pasa(); assert.equal(b.p.mensajes('c1').length, 1); assert.equal(b.relojes.length, 1);
});
test('lo que se escribió aquí pasa a reintentarse sin mandarse otra vez, y si se cancela desaparece', async () => {
  const pedidos = [], pausas = []; let r = { ok:true, status:'queued' };
  const envios = creaEnvios({ almacen:{ getItem:() => null, setItem(){}, removeItem(){} }, clave:'k', llama:async c => { pedidos.push(c); return r; }, sinServidor:() => false,
    enLinea:() => true, nuevoId:() => 'id1', pausa:f => { pausas.push(f); return 1; }, termina(){ throw new Error('no ha terminado'); } });
  const pasa = async () => { pausas.splice(0).forEach(f => f()); await respira(); };
  envios.envia({ conv:'c1', text:'Hola' }); await respira(); r = { ok:true, status:'queued', reintento:R }; await pasa();
  assert.match(pieEnvio(envios.de('c1')[0], esc, ver), /intento 2/); assert.equal(pedidos.filter(p => p.action === 'send').length, 1);
  r = { ok:true, status:'canceled', reason:'cancelado' }; await pasa(); assert.equal(envios.de('c1').length, 0);
});
test('los botones del chat actúan sobre la misma solicitud; con un servidor anterior se escribe de nuevo', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), i = html.indexOf('async function tocaEnvioWeb'), f = html.slice(i, html.indexOf('\n}', i));
  assert.match(f, /PENDIENTES_WEB\.opera\(id, seguir \? 'now' : 'cancel'\)/); assert.match(f, /r\.status\) === 400 && mio/);
  assert.equal(html, readFileSync(new URL('../v2.html', import.meta.url), 'utf8'));
});
