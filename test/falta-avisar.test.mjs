// A quien nunca ha escrito no le llega nada por WhatsApp Web: la agenda lo dice y ofrece las salidas. Datos inventados.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { avisoDeCita, avisoDeCitaHtml, faltaAvisar, listaFaltaHtml, salidasHtml } from '../no-entregado.mjs';

const AHORA = Date.parse('2026-12-25T14:00:00.000Z'), MIN = 60000;
const hace = m => new Date(AHORA - m * MIN).toISOString(), en = h => new Date(AHORA + h * 60 * MIN).toISOString();
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);

test('«Falta avisarle»: no enviado, rechazado o sin acuse pasados diez minutos', () => {
  const c = x => ({ _id:'c1', scheduled_at:en(4), ...x });
  assert.ok(faltaAvisar(c({ aviso_falta:'sin_enviar' }), AHORA));
  assert.ok(faltaAvisar(c({ aviso_falta:'fallo' }), AHORA));
  assert.equal(faltaAvisar(c({ aviso_falta:'sin_acuse', aviso_falta_at:hace(9) }), AHORA), '');
  assert.match(faltaAvisar(c({ aviso_falta:'sin_acuse', aviso_falta_at:hace(11) }), AHORA), /no ha confirmado/);
  assert.equal(faltaAvisar(c({ aviso_falta:'sin_enviar', scheduled_at:hace(1) }), AHORA), '', 'solo citas futuras');
  assert.match(avisoDeCitaHtml(c({ aviso_falta:'sin_enviar' }), esc, AHORA), /data-aviso-falta="c1"[^>]*>Falta avisarle</);
  assert.equal(avisoDeCita(c({ aviso_falta:'avisado', aviso_estado:'fallo' }), AHORA), null, 'ya le avisaron');
  assert.equal(avisoDeCita(c({ aviso_estado:'fallo' }), AHORA).clase, 'fallo', 'con un servidor anterior, como antes');
});
test('la lista de la agenda pone las de hoy arriba y destacadas', () => {
  const fila = (id, h, x = {}) => ({ c:{ _id:id, scheduled_at:en(h), aviso_falta:'sin_enviar', ...x }, iso:en(h) });
  const html = listaFaltaHtml([fila('manana', 24), fila('hoy', 4), fila('ok', 5, { aviso_falta:'' }), fila('hoy', 4)], c => c._id, esc, AHORA);
  assert.deepEqual([...html.matchAll(/data-aviso-falta="(\w+)"/g)].map(m => m[1]), ['hoy', 'manana']);
  assert.match(html, /class="agfalta-fila hoy" data-aviso-falta="hoy"/); assert.match(html, /Falta avisarle \(2\)/);
  assert.equal(listaFaltaHtml([], c => c._id, esc, AHORA), '');
});
test('las salidas ofrecen «Ya le avisé» solo si se pide, y siguen sin llevar el texto en ningún enlace', () => {
  const base = { nombre:'Ana', telefono:'18095550101', texto:'Texto privado', numeroOficial:'849-524-5620' };
  const html = salidasHtml({ ...base, intro:'La cita quedó guardada.', avisada:true, chat:true }, esc);
  assert.match(html, /data-salida="avisada"/); assert.match(html, /data-salida="chat"/); assert.match(html, /La cita quedó guardada\./);
  assert.doesNotMatch(html, /href="[^"]*privado/);
  assert.doesNotMatch(salidasHtml(base, esc), /data-salida="(avisada|chat)"/);
});

const pagina = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
function avisaCon({ respuesta, ficha = { _id:'c1' }, canal = 'whatsapp_qr', oficialAbierto = false, sinAvisos = false }){
  const hechos = [];
  const desde = pagina.indexOf('\nasync function avisaOSalidas('); assert.ok(desde >= 0, 'avisaOSalidas');
  const ctx = createContext({ canalDe:() => canal, redSocial:() => canal === 'instagram' ? 'Instagram' : null, sinAvisosAutomaticos:() => sinAvisos, esOficial:() => oficialAbierto, puedeAvisarReservaAhora:() => oficialAbierto,
    llama:async p => { hechos.push('pregunta:' + p.operation); return respuesta; }, ponAvisoFalta:(c, v) => hechos.push('falta:' + v),
    abreSalidasDeAviso:(c, t, r, solo) => hechos.push(solo ? 'salidas-solo' : 'salidas'), enviaAvisoDeReserva:async () => { hechos.push('envia'); return { ok:true }; }, informaAvisoDeReserva:() => {} });
  runInContext(pagina.slice(desde, pagina.indexOf('\n}\n', desde) + 3), ctx);
  return async opciones => { await ctx.avisaOSalidas(ficha, 'Hola', { marcada:true, cerrada:false, firme:true, ...opciones }); return hechos; };
}
test('si no consta que haya escrito, antes de enviar se pregunta con las salidas', async () => {
  assert.deepEqual(await avisaCon({ respuesta:{ ok:true, web:'nunca_escribio' } })(), ['pregunta:status', 'falta:sin_enviar', 'salidas']);
  assert.deepEqual(await avisaCon({ canal:'whatsapp_cloud', respuesta:{ ok:true, web:'nunca_escribio' } })({ marcada:false, cerrada:true }), ['pregunta:status', 'falta:sin_enviar', 'salidas-solo']);
});
test('si no se sabe (servidor anterior o sin respuesta) o sale por el oficial abierto, como hoy', async () => {
  assert.deepEqual(await avisaCon({ respuesta:{ ok:true } })(), ['pregunta:status', 'envia']);
  assert.deepEqual(await avisaCon({ respuesta:{ ok:false } })(), ['pregunta:status', 'envia']);
  assert.deepEqual(await avisaCon({ canal:'whatsapp_cloud', oficialAbierto:true })(), ['envia']);
  assert.deepEqual(await avisaCon({ canal:'instagram', respuesta:{ ok:true, web:'nunca_escribio' } })(), ['envia'], 'por una red sale como siempre');
  assert.deepEqual(await avisaCon({ canal:'instagram', respuesta:{ ok:true, web:'nunca_escribio' } })({ marcada:false, cerrada:true }), []);
  assert.deepEqual(await avisaCon({ respuesta:{ ok:true } })({ marcada:false, cerrada:true }), ['pregunta:status']);
  assert.deepEqual(await avisaCon({})({ marcada:false, cerrada:false }), [], 'si usted desmarcó «avisar», nada');
});
test('las dos vías de agendar pasan por la comprobación y la agenda tiene la lista', () => {
  assert.equal(pagina.match(/await avisaOSalidas\(/g)?.length, 3, 'agendar, el recordatorio y mover en la Agenda');
  assert.equal(pagina.match(/informaAvisoDeReserva\(await enviaAvisoDeReserva/g)?.length, 1);
  assert.match(pagina, /id="agFalta"/); assert.match(pagina, /operation:'avisado'/);
});

test('«enviar de todos modos» va primero; con la cita encima, llamar va destacado', () => {
  const base = { nombre:'Ana', telefono:'18095550101', texto:'Texto', numeroOficial:'849-524-5620', avisada:true };
  const orden = h => [...h.matchAll(/data-salida="([\w-]+)"/g)].map(m => m[1]);
  const html = salidasHtml({ ...base, envia:true }, esc);
  assert.deepEqual(orden(html), ['enviar', 'oficial', 'llamar', 'telefono', 'avisada']);
  assert.match(html, /Enviar por WhatsApp de todos modos/); assert.doesNotMatch(html, /destacada|no envía nada todavía\.<\/p>$/);
  assert.match(salidasHtml({ ...base, envia:true, urgente:true }, esc), /class="agcanal salida destacada" data-salida="llamar"/);
  assert.doesNotMatch(salidasHtml(base, esc), /data-salida="enviar"|destacada/);
});

function trozo(nombre){
  const desde = pagina.indexOf('\n' + nombre); assert.ok(desde >= 0, nombre);
  return pagina.slice(desde, pagina.indexOf('\n}\n', desde) + 3);
}
function abre({ ficha, recien = true, enviado = { ok:true, status:'submitted' }, fresca, estado = { ok:true }, solo }){
  const visto = { html:null, avisos:[], envios:[], chats:[] };
  const panel = { onclick:null };
  const ctx = createContext({ salidasHtml:p => { visto.html = p; return ''; }, esc, TEL_TXT:{ oficial:'x' }, nombreDe:() => 'Ana', telefonoParaChat:t => t, faltaAvisar:() => 'falta',
    abreModal:() => {}, $:() => ({ querySelector:() => panel }), cierraModal:() => {}, buscaConv:() => fresca, canalDe:c => c.source, pintaAgenda:() => {},
    avisa:(a, b) => visto.avisos.push(a + ' | ' + b), informaAvisoDeReserva:r => visto.avisos.push('informa ' + r.error),
    ponEnFicha:(c, v) => Object.assign(c, v), ponAvisoFalta:(c, v) => Object.assign(c, { aviso_falta:v }), enviaAvisoDeReserva:async (c, t) => { visto.envios.push([c.id || c._id, c.source, t]); return enviado; },
    llama:async p => { if (p.action === 'agendaCanales') return estado; visto.chats.push([p.action, p.linea]); return { ok:true, conversation_id:'web-1' }; }, Date, setTimeout });
  runInContext(trozo('async function enviaPorWebDeTodosModos(') + trozo('function abreSalidasDeAviso('), ctx);
  ctx.abreSalidasDeAviso(ficha, 'Hola', recien, solo);
  const toca = salida => panel.onclick({ target:{ closest:() => ({ dataset:{ salida }, disabled:false }) } });
  return { visto, toca };
}
const manual = (horas, x = {}) => ({ _id:'c1', source:'agenda_manual', wa_phone:'18095550101', scheduled_at:new Date(Date.now() + horas * 3600000).toISOString(), ...x });
test('antes de enviar lo dice sin afirmar; enviar abre el chat de WhatsApp Web, manda una vez y promete avisar en la agenda', async () => {
  const ficha = manual(48), { visto, toca } = abre({ ficha });
  assert.match(visto.html.intro, /No consta que esta persona le haya escrito a este número: puede que no le llegue/);
  assert.deepEqual([visto.html.envia, visto.html.urgente], [true, false]); assert.deepEqual(visto.envios, [], 'abrir no envía');
  await toca('enviar');
  assert.deepEqual(visto.chats, [['startChat', 'web']]); assert.deepEqual(visto.envios, [['web-1', 'whatsapp_qr', 'Hola']]);
  assert.match(visto.avisos.join(), /El CRM le avisará en la agenda si no llega/); assert.equal(ficha.aviso_falta, 'sin_acuse');
});
test('con menos de 3 horas recomienda llamar; desde el chip no se ofrece reenviar; si el sistema ya lo envió no se duplica', async () => {
  assert.equal(abre({ ficha:manual(2) }).visto.html.urgente, true);
  assert.equal(abre({ ficha:manual(2), recien:false }).visto.html.urgente, true);
  assert.equal(abre({ ficha:manual(48), recien:false }).visto.html.envia, false);
  const ficha = manual(48), { visto, toca } = abre({ ficha, fresca:{ ...ficha, reserva_recordatorios:{ alta:ficha.scheduled_at } } });
  await toca('enviar');
  assert.deepEqual(visto.envios, []); assert.match(visto.avisos.join(), /Ya se le avisó/);
  const falla = abre({ ficha:manual(48), enviado:{ ok:false, error:'sin puente' } }); await falla.toca('enviar');
  assert.deepEqual(falla.visto.avisos, ['informa sin puente']);
});

test('si el servidor dice que el aviso ya salió no se envía, aunque la copia del panel sea vieja', async () => {
  const { visto, toca } = abre({ ficha:manual(48), estado:{ ok:true, ya_salio:true } });
  await toca('enviar');
  assert.deepEqual([visto.envios, visto.chats], [[], []]); assert.match(visto.avisos.join(), /Ya se le avisó/);
});
test('en las fichas que avisa el sistema se dice que saldrá solo; en un chat de WhatsApp Web no', () => {
  assert.match(abre({ ficha:manual(48), solo:true }).visto.html.intro, /Si no elige nada, el sistema lo enviará solo en unos minutos[^]*pulse «Ya le avisé»/);
  assert.doesNotMatch(abre({ ficha:manual(48) }).visto.html.intro, /enviará solo/);
});

test('la cita enseña quién avisó y a qué hora; la de otra cita no', () => {
  const c = { _id:'c1', scheduled_at:en(4), aviso_falta:'avisado', reserva_avisada:{ cita:en(4), nombre:'Ana <b>', at:'2026-12-25T13:05:00.000Z' } };
  assert.match(avisoDeCita(c, AHORA).texto, /^Avisado por Ana <b> · 9:05/);
  assert.match(avisoDeCitaHtml(c, esc, AHORA), /Avisado por Ana &lt;b&gt;/);
  assert.equal(avisoDeCita({ ...c, scheduled_at:en(8), aviso_falta:'' }, AHORA), null);
  assert.match(avisoDeCita({ ...c, aviso_falta:'sin_enviar' }, AHORA).texto, /Falta avisarle/, 'si después volvió a faltar, se dice');
});
test('«Ya le avisé» dice si un aviso ya iba saliendo y deja quién avisó en la cita', async () => {
  const ficha = manual(48), { visto, toca } = abre({ ficha, estado:{ ok:true, enviando:true, avisada:{ cita:'x', nombre:'Ana' } } });
  await toca('avisada');
  assert.match(visto.avisos.join(), /ya estaba saliendo/); assert.equal(ficha.reserva_avisada.nombre, 'Ana');
});
test('la plantilla que se abre desde una cita viaja marcada con esa cita', () => {
  assert.match(pagina, /abrePlantillaOficial\(c, false, opcion, c\.scheduled_at\)/);
  assert.match(pagina, /cita_aviso:CITA_DE_PLANTILLA\.cita/);
});
