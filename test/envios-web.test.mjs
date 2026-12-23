// Escribir y enviar siempre se puede: cada texto va por su cuenta y nada dudoso se repite. Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { citaParaEnvio, creaEnvios, globoDeEnvio, pieEnvio } from '../envios-web.mjs';

const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
const respira = async () => { for (let i = 0; i < 12; i++) await new Promise(s => setImmediate(s)); };
function banco({ contesta = () => ({ ok:true, status:'queued' }), guardado = new Map(), red = { hay:true } } = {}) {
  const b = { reloj:Date.parse('2026-12-23T20:00:00.000Z'), pedidos:[], finales:[], pausas:[], guardado, red, contesta };
  let n = 0;
  b.envios = creaEnvios({ almacen:{ getItem:k => guardado.get(k) ?? null, setItem:(k, v) => guardado.set(k, v), removeItem:k => guardado.delete(k) }, clave:'k',
    llama:async c => { b.pedidos.push(c); return b.contesta(c); }, sinServidor:r => r.code === 'local_server_unavailable', enLinea:() => red.hay, nuevoId:() => 'id' + (++n) + '-' + guardado.size,
    ahora:() => b.reloj, pausa:(f, ms) => { b.pausas.push({ f, ms }); return b.pausas.length; }, termina:e => b.finales.push(e.estado) });
  b.pasa = async ms => { b.reloj += ms; const toca = b.pausas.splice(0); toca.filter(p => p.ms <= ms).forEach(p => p.f()); b.pausas.push(...toca.filter(p => p.ms > ms)); await respira(); };
  b.mandados = () => b.pedidos.filter(p => p.action === 'send');
  return b;
}

test('un envío en cola no impide mandar el siguiente, y cada uno se pide una sola vez y en orden', async () => {
  const b = banco();
  b.envios.envia({ conv:'c1', text:'Uno' }); b.envios.envia({ conv:'c1', text:'Dos' }); b.envios.envia({ conv:'c2', text:'Otro chat' }); await respira();
  assert.deepEqual(b.mandados().filter(p => p.conversation_id === 'c1').map(p => p.text), ['Uno', 'Dos']);
  assert.deepEqual(b.envios.de('c1').map(e => e.estado), ['cola', 'cola']);
  for (let i = 0; i < 5; i++) await b.pasa(3000);
  assert.equal(b.mandados().length, 3, 'preguntar por el estado no lo manda otra vez');
  b.contesta = () => ({ ok:true, status:'submitted', wamid:'W' }); await b.pasa(3000);
  assert.deepEqual(b.finales, ['enviado', 'enviado', 'enviado']); assert.equal(b.guardado.size, 0);
});
test('uno atascado no detiene al siguiente más de unos segundos', async () => {
  const b = banco({ contesta:c => c.text === 'Uno' ? new Promise(() => {}) : { ok:true, status:'queued' } });
  b.envios.envia({ conv:'c1', text:'Uno' }); b.envios.envia({ conv:'c1', text:'Dos' }); await respira();
  assert.equal(b.mandados().length, 1); await b.pasa(10000); assert.equal(b.mandados().length, 2);
});
test('sin señal del puente queda «En cola» con la hora límite, y sale solo si vuelve', async () => {
  const b = banco({ contesta:() => ({ ok:true, status:'queued', linea:false }) });
  b.envios.envia({ conv:'c1', text:'Hola' }); await respira();
  const pie = pieEnvio(b.envios.de('c1')[0], esc, { hora:ms => new Date(ms).toISOString().slice(11, 16) });
  assert.match(pie, /En cola\./); assert.match(pie, /WhatsApp Web no responde/); assert.match(pie, /20:05/, 'cinco minutos, ni uno más'); assert.doesNotMatch(pie, /<button/);
  b.contesta = () => ({ ok:true, status:'submitted', wamid:'W1' }); await b.pasa(3000);
  assert.equal(globoDeEnvio(b.envios.de('c1')[0]).delivery_status, 'sent');
});
test('lo que venció se dice y se repite solo si la persona lo pide, con otro identificador', async () => {
  const b = banco(); b.envios.envia({ conv:'c1', text:'Hola <b>' }); await respira();
  b.contesta = c => c.action === 'send' ? { ok:true, status:'queued' } : { ok:true, status:'expired' }; await b.pasa(3000);
  const e = b.envios.de('c1')[0]; assert.equal(e.estado, 'no_salio'); assert.deepEqual(b.finales, ['no_salio']);
  assert.match(pieEnvio(e, esc), /No salió\. WhatsApp Web no respondió a tiempo/); assert.match(pieEnvio(e, esc), /data-envio="repite"/);
  for (let i = 0; i < 4; i++) await b.pasa(60000); assert.equal(b.mandados().length, 1, 'nunca solo');
  b.envios.repite(e.id); await respira(); assert.equal(b.mandados().length, 2); assert.notEqual(b.mandados()[1].request_id, e.id);
});
test('lo dudoso no ofrece repetirse, no frena lo demás, y un acuse tardío lo resuelve', async () => {
  const b = banco({ contesta:c => c.action === 'send' ? { ok:true, status:'queued' } : { ok:true, status:'review' } });
  b.envios.envia({ conv:'c1', text:'Uno' }); await respira(); await b.pasa(3000);
  const e = b.envios.de('c1')[0]; assert.equal(e.estado, 'dudoso'); assert.doesNotMatch(pieEnvio(e, esc), /Enviar otra vez/);
  b.envios.repite(e.id); await respira(); assert.equal(b.mandados().length, 1);
  b.envios.envia({ conv:'c1', text:'Dos' }); await respira(); assert.equal(b.mandados().length, 2);
  b.contesta = () => ({ ok:true, status:'submitted', wamid:'W' }); await b.pasa(3000); assert.deepEqual(b.envios.de('c1').map(x => x.estado), ['enviado', 'enviado']);
});
test('una respuesta incierta se comprueba; si el servidor no lo tiene se dice, sin mandarlo solo', async () => {
  const b = banco({ contesta:c => c.action === 'send' ? { ok:false, status:504 } : { ok:false, status:404 } });
  b.envios.envia({ conv:'c1', text:'Hola' }); await respira(); await b.pasa(3000);
  assert.equal(b.envios.de('c1')[0].estado, 'comprobando', 'puede venir en camino');
  await b.pasa(15000); const e = b.envios.de('c1')[0]; assert.equal(e.estado, 'no_salio'); assert.equal(b.mandados().length, 1);
  b.envios.repite(e.id); await respira(); assert.equal(b.mandados()[1].request_id, e.id, 'el mismo identificador: si el primero llega tarde, sale uno solo');
});
test('rechazado de una vez: no salió, con su motivo, y se distingue para devolver el texto al cuadro', async () => {
  const b = banco({ contesta:() => ({ ok:false, status:409, error:'Este contacto tiene bloqueados los mensajes.' }) });
  await b.envios.envia({ conv:'c1', text:'Hola' });
  const e = b.envios.de('c1')[0]; assert.equal(e.rechazado, true); assert.match(e.motivo, /bloqueados/);
  b.contesta = () => ({ ok:false, status:503, code:'local_server_unavailable' }); await b.envios.envia({ conv:'c1', text:'Otro' });
  assert.equal(b.envios.de('c1')[1].rechazado, true); await b.pasa(60000); assert.equal(b.pedidos.length, 2);
});
test('sin internet espera y sale al volver, pero no pasados sus cinco minutos', async () => {
  const b = banco({ red:{ hay:false } }); b.envios.envia({ conv:'c1', text:'Hola' }); await respira();
  assert.equal(b.pedidos.length, 0); assert.match(pieEnvio(b.envios.de('c1')[0], esc), /No hay internet/);
  b.red.hay = true; b.envios.vuelveLaRed(); await respira(); assert.equal(b.mandados().length, 1);
  b.red.hay = false; b.envios.envia({ conv:'c1', text:'Tarde' }); await respira(); b.reloj += 6 * 60000; b.red.hay = true; b.envios.vuelveLaRed(); await respira();
  assert.equal(b.mandados().length, 1); assert.equal(b.envios.de('c1')[1].estado, 'no_salio');
});
test('si al volver la red el pedido falla, se comprueba y no se pide otra vez solo', async () => {
  const b = banco({ red:{ hay:false } }); b.envios.envia({ conv:'c1', text:'Hola' }); await respira(); b.red.hay = true;
  b.contesta = () => ({ ok:false, status:502 }); b.envios.vuelveLaRed(); await respira();
  assert.equal(b.envios.de('c1')[0].estado, 'comprobando'); assert.match(pieEnvio(b.envios.de('c1')[0], esc), /Comprobando/);
  await b.pasa(3000); assert.equal(b.pedidos.at(-1).action, 'status'); b.envios.vuelveLaRed(); await respira(); assert.equal(b.mandados().length, 1);
  const c = banco({ red:{ hay:false } }); c.envios.envia({ conv:'c1', text:'Hola' }); await respira(); c.red.hay = true;
  c.contesta = () => ({ ok:false, status:503, code:'local_server_unavailable' }); c.envios.vuelveLaRed(); await respira(); assert.equal(c.envios.de('c1')[0].estado, 'no_salio');
  c.envios.vuelveLaRed(); await respira(); assert.equal(c.mandados().length, 1, 'lo que no salió espera a la persona');
});
test('lo escrito sin internet dice la hora límite desde que el servidor lo recibe, y el panel no lo da por vencido solo', async () => {
  const b = banco({ red:{ hay:false }, contesta:() => ({ ok:true, status:'queued', linea:false }) }); b.envios.envia({ conv:'c1', text:'Hola' }); await respira();
  const antes = Date.parse(b.envios.de('c1')[0].at); await b.pasa(4 * 60000); b.red.hay = true; b.envios.vuelveLaRed(); await respira();
  assert.ok(Date.parse(b.envios.de('c1')[0].at) - antes >= 4 * 60000); await b.pasa(4 * 60000); assert.equal(b.envios.de('c1')[0].estado, 'cola');
});
test('sin permiso para preguntar no se queda comprobando para siempre', async () => {
  const b = banco({ contesta:c => c.action === 'send' ? { ok:true, status:'queued' } : { ok:false, status:403 } }); b.envios.envia({ conv:'c1', text:'Hola' }); await respira();
  await b.pasa(121000); assert.equal(b.envios.de('c1')[0].estado, 'dudoso');
});
test('al recargar la página se pregunta por lo pendiente sin mandarlo, también lo que dejó la versión anterior', async () => {
  const guardado = new Map(), a = banco({ guardado }); a.envios.envia({ conv:'c1', text:'Hola' }); await respira();
  const b = banco({ guardado }); b.envios.adopta({ id:'viejo', conv:'c1', text:'De antes' }); b.envios.sigue(); await b.pasa(3000);
  assert.deepEqual(b.pedidos.map(p => p.action), ['status', 'status']); assert.deepEqual(b.envios.de('c1').map(e => e.text), ['Hola', 'De antes']);
  guardado.set('k', '{roto'); assert.deepEqual(banco({ guardado }).envios.de('c1'), []);
});
test('el texto que se escribe mientras suben archivos sale detrás de ellos', async () => {
  const b = banco(); let listo; b.envios.detras('c1', new Promise(s => { listo = s; })); b.envios.envia({ conv:'c1', text:'Esas son' }); await b.pasa(20000);
  assert.equal(b.mandados().length, 0); assert.equal(b.envios.de('c1')[0].text, 'Esas son', 'y mientras tanto se ve'); listo(); await respira(); assert.equal(b.mandados().length, 1);
});
test('la cita viaja con su mensaje y se ve en el globo', async () => {
  const b = banco(), cita = citaParaEnvio({ id:'m1', wamid:'W0', body:'¿Cuánto cuesta?', direction:'in' });
  await b.envios.envia({ conv:'c1', text:'RD$ 5,900', cita }); assert.equal(b.mandados()[0].reply_to, 'm1');
  assert.equal(globoDeEnvio(b.envios.de('c1')[0]).metadata.responde_a.texto, '¿Cuánto cuesta?');
});
