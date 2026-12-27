// Qué mensajes no llegaron y qué se puede hacer con cada uno. Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { avisoDeCita, avisoDeCitaHtml, esRechazo, marcaSinEntregar, motivoNoEntregado, noEntregado, pieNoEntregado, porReenviar, queHacer, salidasHtml, sinEntregarDe, ultimoSinEntregar, venceAcuse } from '../no-entregado.mjs';

const AHORA = Date.parse('2026-12-23T20:00:00.000Z'), hace = min => new Date(AHORA - min * 60000).toISOString();
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
const mio = (id, min, x = {}) => ({ _id:id, id, direction:'out', msg_type:'text', body:'Mensaje ' + id, created_at:hace(min), delivery_status:'sent', metadata:{ crm_web_request_id:'r-' + id }, ...x });
const suyo = (id, min) => ({ _id:id, id, direction:'in', msg_type:'text', body:'Hola', created_at:hace(min) });
const ctx = (x = {}) => ({ ahora:AHORA, ...x });

test('sin acuse a quien nunca había escrito: sin confirmar, pasados diez minutos', () => {
  const m = mio('a', 30);
  assert.equal(noEntregado(m, [m], ctx()), true);
  assert.equal(noEntregado(mio('b', 2), [], ctx()), false, 'todavía puede llegar el acuse');
  assert.equal(venceAcuse([mio('b', 2)], ctx()), AHORA + 8 * 60000, 'se vuelve a mirar cuando se cumplan');
  assert.equal(noEntregado(mio('c', 30, { delivery_status:'delivered' }), [], ctx()), false);
  assert.equal(noEntregado(mio('d', 30, { metadata:{} }), [], ctx()), false, 'lo enviado desde el teléfono no se juzga');
});
test('que el cliente escriba después no hace llegar lo viejo: sigue no entregado y ya se puede repetir', () => {
  const m = mio('a', 300), hilo = [m, suyo('x', 60)];
  assert.equal(noEntregado(m, hilo, ctx({ ultimaDelCliente:hace(60) })), true);
  assert.equal(queHacer(m, hilo, ctx({ ultimaDelCliente:hace(60) })), 'reenviar');
  assert.equal(queHacer(m, [m], ctx()), 'no_escribe');
});
test('si la persona ya había escrito, o no se sabe, no se afirma que no llegó', () => {
  const m = mio('a', 30);
  assert.equal(noEntregado(m, [suyo('x', 90), m], ctx()), false);
  assert.equal(noEntregado(m, [m], ctx({ ultimaDelCliente:hace(9999) })), false, 'lo dice la ficha aunque el mensaje no esté cargado');
  assert.equal(noEntregado(m, [m], ctx({ incompleto:true })), false);
  assert.equal(noEntregado({ ...m, delivery_status:'failed' }, [m], ctx({ incompleto:true })), true, 'un rechazo sí es seguro');
});
test('lo que ya se envió otra vez no se vuelve a ofrecer', () => {
  const m = mio('a', 300), otra = mio('b', 5, { body:m.body, metadata:{ crm_web_request_id:'r2', reenvio_de:'a' } }), hilo = [m, suyo('x', 60), otra];
  assert.equal(queHacer(m, hilo, ctx()), 'repetido');
  assert.match(pieNoEntregado(m, hilo, ctx(), esc), /Sin confirmar; se envió otra vez/);
  assert.equal(queHacer(m, [m, suyo('x', 60), mio('c', 5, { body:m.body })], ctx()), 'repetido', 'también si lo escribieron a mano');
});
test('por el número oficial manda la ventana de 24 horas, y en redes no hay plantillas', () => {
  const m = mio('a', 300, { delivery_status:'failed', delivery_error:'131047' });
  assert.equal(queHacer(m, [m], ctx({ oficial:true, ultimaDelCliente:hace(4 * 1440) })), 'ventana');
  assert.equal(queHacer(m, [m, suyo('x', 60)], ctx({ oficial:true })), 'reenviar');
  assert.equal(queHacer(m, [m], ctx({ red:true })), 'red');
  assert.doesNotMatch(pieNoEntregado(m, [m], ctx({ red:true }), esc), /<button/);
  assert.match(motivoNoEntregado(m, { oficial:true }), /131047/);
});
test('el aviso del chat cuenta solo lo que todavía hace falta', () => {
  const viejo = mio('v', 60 * 24 * 40, { delivery_status:'failed', delivery_error:'500' }), a = mio('a', 300, { delivery_status:'failed', delivery_error:'463' }), b = mio('b', 200, { delivery_status:'failed' });
  assert.deepEqual(porReenviar([mio('d', 300), suyo('x', 60)], ctx()), [], 'una duda no se empuja a repetir');
  assert.deepEqual(porReenviar([viejo, a, b, suyo('x', 60)], ctx()).map(m => m._id), ['a', 'b']);
  assert.deepEqual(porReenviar([a, b, suyo('x', 60), mio('c', 30, { delivery_status:'delivered' })], ctx()), [], 'ya hubo conversación');
});
test('cada estado ofrece su botón, y mientras sale no se puede pulsar dos veces', () => {
  const m = mio('a"><i>', 300), hilo = [m, suyo('x', 60)];
  const pie = pieNoEntregado(m, hilo, ctx(), esc);
  assert.match(pie, /data-otra-vez="a&quot;&gt;&lt;i&gt;"/); assert.match(pie, />Enviar otra vez</);
  assert.match(pieNoEntregado(m, hilo, ctx(), esc, 'enviando'), /disabled>Enviando…</);
  assert.doesNotMatch(pieNoEntregado(m, hilo, ctx(), esc, 'dudoso'), /<button/);
  assert.match(pieNoEntregado(m, [m], ctx(), esc), /data-hacer-llegar/);
});
test('en la lista, lo que no llegó nunca lleva ✓, y se distingue lo último de lo anterior', () => {
  const c = { ultimo_dir:'out', ultimo_entrega:'sent', last_message_at:hace(30), sin_entregar:hace(30) + '!,' + hace(300) + '!' };
  assert.equal(sinEntregarDe(c, AHORA).n, 2); assert.equal(ultimoSinEntregar(c, AHORA), true);
  assert.match(marcaSinEntregar(c, AHORA), /No entregado \(2\)/);
  const escribio = { ...c, ultimo_dir:'in', last_message_at:hace(5), last_customer_reply_at:hace(5) };
  assert.match(marcaSinEntregar(escribio, AHORA), /2 sin entregar ·/); assert.match(marcaSinEntregar(escribio, AHORA), /Ya le escribió/);
  assert.equal(ultimoSinEntregar({ ...c, last_message_at:hace(1) }, AHORA), false, 'lo último es otro mensaje');
  assert.equal(marcaSinEntregar({ ultimo_dir:'out', ultimo_entrega:'sent', sin_entregar:hace(3), last_message_at:hace(3) }, AHORA), '', 'aún no pasan los diez minutos');
  assert.match(marcaSinEntregar({ ultimo_dir:'out', ultimo_entrega:'failed', last_message_at:hace(3) }, AHORA), /No entregado/);
  assert.equal(marcaSinEntregar({ ultimo_dir:'out', ultimo_entrega:'read' }, AHORA), '');
});
test('la cita solo dice «entregado» con el acuse, y si no llegó lleva al mensaje', () => {
  assert.equal(avisoDeCita({}, AHORA), null);
  assert.equal(avisoDeCita({ aviso_estado:'entregado' }, AHORA).clase, 'llego');
  assert.equal(avisoDeCita({ aviso_estado:'sin_acuse', aviso_at:hace(2) }, AHORA).clase, 'espera');
  const fallo = { _id:'c1', aviso_estado:'fallo', aviso_at:hace(30), aviso_chat:'c2', aviso_msg:'m9' };
  assert.equal(avisoDeCita(fallo, AHORA).clase, 'fallo');
  assert.match(avisoDeCitaHtml(fallo, esc, AHORA), /data-aviso-chat="c2" data-aviso-msg="m9"/);
});
test('sin acuse nunca se afirma que no llegó: solo un rechazo de WhatsApp lo prueba', () => {
  const m = mio('a', 30), no = /no le lleg|no llegó|no entregad|no lo entregó/i;
  assert.equal(esRechazo(m), false); assert.equal(esRechazo({ ...m, delivery_status:'failed' }), true);
  for (const hilo of [[m], [m, suyo('x', 5)]]) {
    assert.doesNotMatch(pieNoEntregado(m, hilo, ctx(), esc), no); assert.match(pieNoEntregado(m, hilo, ctx(), esc), /no ha confirmado/);
  }
  assert.doesNotMatch(motivoNoEntregado(m), no);
  const c = { ultimo_dir:'out', ultimo_entrega:'sent', last_message_at:hace(30), sin_entregar:hace(30) };
  assert.equal(sinEntregarDe(c, AHORA).n, 0); assert.match(marcaSinEntregar(c, AHORA), /✓ Sin confirmar/); assert.doesNotMatch(marcaSinEntregar(c, AHORA), no);
  assert.match(marcaSinEntregar({ ...c, sin_entregar:hace(30) + ',' + hace(300) + '!' }, AHORA), /✓ Sin confirmar/, 'aunque uno anterior fuera rechazado');
  assert.equal(marcaSinEntregar({ ...c, ultimo_dir:'in', last_message_at:hace(5), last_customer_reply_at:hace(5) }, AHORA), '', 'si contestó, no hay nada que avisar');
  assert.match(avisoDeCitaHtml({ aviso_estado:'sin_acuse', aviso_at:hace(30), aviso_chat:'c2' }, esc, AHORA), /data-aviso-chat="c2".*Recordatorio sin confirmar/);
});
test('las salidas no llevan el texto en ningún enlace', () => {
  const html = salidasHtml({ nombre:'Ana <b>', telefono:'18095550101', texto:'Texto <privado>', numeroOficial:'849-524-5620' }, esc);
  assert.match(html, /href="https:\/\/wa\.me\/18095550101"/); assert.match(html, /href="tel:\+18095550101"/); assert.match(html, /Ana &lt;b&gt;/);
  assert.doesNotMatch(html, /href="[^"]*privado/); assert.doesNotMatch(html, /data-salida="otra-vez"/);
  assert.match(salidasHtml({ nombre:'Ana', telefono:'', texto:'' }, esc), /no tiene un número/);
});
test('las dos páginas son la misma y usan estas reglas', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.equal(html, readFileSync(new URL('../v2.html', import.meta.url), 'utf8'));
  assert.doesNotMatch(html, /sinEntregaAContactoNuevo/);
  assert.match(html, /soloAprobadas === true \? estadoMeta\(t\) === 'APPROVED'/);
});

test('las dos páginas piden al servidor quién avisó de la cita', () => {
  for (const pagina of ['index.html', 'v2.html']) {
    const campos = readFileSync(new URL('../' + pagina, import.meta.url), 'utf8').match(/const CAMPOS_CRM_WEB = .*/)[0];
    assert.ok(campos.includes("'reserva_avisada'"), pagina);
  }
});
