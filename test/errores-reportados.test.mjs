// Fallos reportados el 16/12: cada prueba reproduce uno con datos ficticios, sacando las funciones reales del panel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { citaParaEnvio, creaEnvios } from '../envios-web.mjs';
import { creaPendientes, esAnterior, textoReintento, MOTIVOS_SERVIDOR } from '../reintentos-chat.mjs';

const lee = nombre => readFileSync(new URL('../' + nombre, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const html = lee('index.html');

// Una función de nivel superior del panel, por su nombre (también las de una sola línea).
function fn(nombre, pagina = html) {
  const i = pagina.search(new RegExp('^(async )?function ' + nombre + '\\(', 'm'));
  assert.ok(i >= 0, 'no existe la función de nivel superior ' + nombre);
  const una = pagina.slice(i, pagina.indexOf('\n', i));
  return /\}\s*$/.test(una) && !/\{\s*$/.test(una) ? una : pagina.slice(i, pagina.indexOf('\n}\n', i) + 3);
}
// Una sentencia de nivel superior que empieza por «inicio» y ocupa una línea.
function linea(inicio) {
  const i = html.indexOf('\n' + inicio);
  assert.ok(i >= 0, 'no existe la línea ' + inicio);
  return html.slice(i + 1, html.indexOf('\n', i + 1));
}
function contexto(globales, codigo) {
  const ctx = vm.createContext(globales);
  vm.runInContext(codigo, ctx);
  return ctx;
}
const nodo = extra => ({ disabled: false, hidden: true, innerHTML: '', value: '', title: '', textContent: '', isConnected: true, dataset: {}, ...extra });
const caja$ = els => id => els[id] || (els[id] = nodo({ id }));

test('las dos páginas del panel siguen siendo la misma', () => {
  assert.equal(lee('v2.html'), html);
});

/* ---- «Sesión realizada» con el chat abierto ------------------------------ */
test('marcar «Sesión realizada» del chat abierto avisa y repinta sin ReferenceError', async () => {
  const hechos = [];
  const sel = { id: 'chat-ficticio', session_status: 'confirmada', lifecycle_stage: 'reservado' };
  const ficha = { contains: () => false, querySelector: () => null };
  const ctx = contexto({
    sel, SESION_PASOS: { hechos: new Map(), ocupados: new Set() }, vistaActual: 'agenda', confirmaAqui: async () => true, nombreDe: () => 'Cliente Ficticio', FICHA_PULSADA: false,
    llama: async () => ({ ok: true, session_status: 'asistio', lifecycle_stage: 'cliente', attended_at: '2026-12-16T12:00:00Z' }),
    pintaFlujoChat: () => hechos.push('flujo'), pintaChats: () => hechos.push('lista'), pintaCuentas: () => hechos.push('cuentas'),
    pintaAgenda: () => hechos.push('agenda'), pintaFichaActual: () => hechos.push('ficha'), avisa: t => hechos.push('aviso:' + t),
    $: id => id === 'ficha' ? ficha : null, document: { activeElement: null },
  }, ['fichaOcupada', 'repintaFicha', 'marcaSesionRealizada'].map(n => fn(n)).join('\n'));
  await ctx.marcaSesionRealizada(sel, {});
  assert.deepEqual(hechos, ['flujo', 'ficha', 'lista', 'cuentas', 'agenda', 'aviso:Sesión realizada']);
});

/* ---- La ficha no se come clics ni lo escrito ----------------------------- */
function fichaDePrueba() {
  const hechos = [];
  const hijo = tag => ({ tagName: tag, matches: s => s.split(',').includes(tag.toLowerCase()) });
  const nota = hijo('TEXTAREA'), boton = hijo('BUTTON');
  let guardando = null;
  const ficha = { contains: n => n === nota || n === boton, querySelector: () => guardando };
  const document = { activeElement: null };
  const ctx = contexto({ sel: { id: 'c1' }, FICHA_PULSADA: false, document, $: () => ficha,
    pintaFichaActual: () => hechos.push('ficha') }, fn('fichaOcupada') + '\n' + fn('repintaFicha'));
  return { ctx, document, nota, boton, hechos, guarda: v => { guardando = v; } };
}

test('la ficha solo aplaza el repintado mientras se escribe, se pulsa o se guarda', () => {
  const f = fichaDePrueba();
  f.document.activeElement = f.boton;              // el foco que queda en un botón tras cerrar un cuadro
  f.ctx.repintaFicha();
  assert.deepEqual(f.hechos, ['ficha']);
  f.document.activeElement = f.nota;               // escribiendo una nota
  f.ctx.repintaFicha();
  assert.equal(f.hechos.length, 1);
  assert.equal(f.ctx.repintaFicha.pendiente, true);
  f.document.activeElement = f.boton; f.ctx.FICHA_PULSADA = true;   // el dedo sigue sobre «Guardar nota»
  f.ctx.repintaFicha();
  assert.equal(f.hechos.length, 1);
  f.ctx.FICHA_PULSADA = false; f.guarda({});       // la nota se está guardando
  f.ctx.repintaFicha();
  assert.equal(f.hechos.length, 1);
  f.guarda(null);
  f.ctx.repintaFicha();
  assert.equal(f.hechos.length, 2);
  assert.equal(f.ctx.repintaFicha.pendiente, false);
});

test('lo escrito sin guardar vuelve al repintar la ficha del mismo chat, no en otro', () => {
  const els = {};
  const $ = caja$(els);
  const ctx = contexto({ $ }, fn('borradorDeFicha') + '\n' + fn('devuelveBorradorDeFicha'));
  els.ficha = nodo({ dataset: { chat: 'c1' } });
  els.notaNueva = nodo({ value: 'Quiere el 20 a las 3' }); els.etqNueva = nodo({ value: 'vip' });
  const borrador = ctx.borradorDeFicha('c1');
  els.notaNueva = nodo(); els.etqNueva = nodo();
  ctx.devuelveBorradorDeFicha('c1', borrador);
  assert.equal(els.notaNueva.value, 'Quiere el 20 a las 3');
  assert.equal(els.etqNueva.value, 'vip');
  els.notaNueva = nodo({ value: 'x' });
  assert.equal(ctx.borradorDeFicha('c2'), null);
});

/* ---- Chats que WhatsApp Web no puede contestar --------------------------- */
function compositor(chat) {
  const els = {};
  els.conversacion = nodo({ classList: { toggle() {} } });
  const ctx = contexto({ $: caja$(els), sel: chat, CRM_WEB_RECUPERADO: true, NEGOCIO: 'dcarela', MEDIOS_WEB: { ok: true }, BOTONES_MEDIOS_WEB: [],
    LINEA_QR: { numero: '18097575644', vinculado: true, hostVivo: true }, sucursalEnConsulta: () => false,
    avisoRedOculta: () => ({ bloquea: false }), webCaido: () => false, canalDe: () => 'whatsapp_qr',
    soloDigitos: v => String(v || '').replace(/\D/g, ''), esc: s => s, telefonoLegible: s => s, MOTIVO_PAUSA: {}, enlaceMeta: () => '', document: { querySelector: () => null } },
    ['lineaDe', 'estadoQr', 'avisoLineaQr', 'motivoSinEnvioWeb', 'pintaAvisoLinea'].map(n => fn(n)).join('\n'));
  ctx.pintaAvisoLinea();
  return { bloqueado: els.texto.disabled && els.btnEnviar.disabled, aviso: els.avisoLinea.hidden ? '' : els.avisoLinea.innerHTML };
}
const chatQr = extra => ({ source: 'whatsapp_qr', business_number: '18097575644', wa_phone: '18095550100', ...extra });

test('el cuadro se bloquea y explica por qué en los chats que el servidor rechaza', () => {
  for (const [extra, texto] of [
    [{ business_number: '18094785620' }, /Línea desvinculada.*Nuevo chat/],
    [{ business_number: null }, /sin línea.*Nuevo chat/],
    [{ merged_into: 'otra' }, /unida a otra/],
    [{ wa_phone: '' }, /no tiene un número/],
    [{ wa_phone: '18097575644' }, /propia línea/],
    [{ source: 'whatsapp_bridge' }, /no entró por el WhatsApp Web actual/],
  ]) {
    const r = compositor(chatQr(extra));
    assert.ok(r.bloqueado, JSON.stringify(extra));
    assert.match(r.aviso, texto, JSON.stringify(extra));
  }
});

test('un chat de la línea activa se sigue pudiendo contestar', () => {
  for (const extra of [{}, { wa_phone: '123456789012345', wa_lid_only: true }]) {
    const r = compositor(chatQr(extra));
    assert.equal(r.bloqueado, false);
    assert.equal(r.aviso, '');
  }
});

/* ---- Mensajes del servidor en español ------------------------------------ */
function llamada(status, cuerpo, pedido) {
  const i = html.indexOf('async function llamaInterna('), f = html.indexOf('// Las llamadas a la IA', i);
  const ctx = contexto({ auth: { currentUser: { getIdToken: async () => 'falso' } }, API: 'https://example.test/functions/crmApi',
    NEGOCIO: 'dcarela', senalDeLlamada: () => undefined, fetch: async () => Response.json(cuerpo, { status }) }, html.slice(i, f));
  return ctx.llamaInterna(pedido || { action: 'saveContact' });
}

test('con SERVICIOS apagado no salen códigos en inglés y se distingue lo que no salió de lo dudoso', async () => {
  const apagado = await llamada(503, { error: 'local_server_unavailable', retryable: true });
  assert.match(apagado.error, /no está disponible.*No se hizo ningún cambio/);
  assert.equal(apagado.code, 'local_server_unavailable');
  assert.equal(apagado.outcomeUnknown, false);
  const ocupado = await llamada(503, { error: 'local_server_busy', retryable: true });
  assert.match(ocupado.error, /ocupado/);
  for (const cuerpo of [{ error: 'local_server_disconnected', outcomeUnknown: true }, { error: 'local_server_unavailable', outcomeUnknown: true }]) {
    const r = await llamada(503, cuerpo);
    assert.match(r.error, /revisa si quedó hecho/);
    assert.equal(r.outcomeUnknown, true);
    assert.equal(r.code, cuerpo.error);
  }
});

test('un envío sin confirmar y un rechazo de Meta no se quedan en «service_unavailable»', async () => {
  const sinConfirmar = await llamada(504, { error: 'service_unavailable', code: 'meta_sin_confirmar' }, { action: 'sendText' });
  assert.match(sinConfirmar.error, /no confirmó el envío\. Revisa el chat/);
  assert.equal(sinConfirmar.code, 'meta_sin_confirmar');
  const rechazo = await llamada(502, { error: 'service_unavailable', code: '131047' }, { action: 'send' });
  assert.match(rechazo.error, /Meta rechazó el envío \[131047\]/);
  assert.equal(rechazo.code, '131047');
  const conMotivo = await llamada(502, { error: 'Meta rechazó el envío: fuera de plazo', code: '131047' });
  assert.equal(conMotivo.error, 'Meta rechazó el envío: fuera de plazo');
  const otro = await llamada(500, { error: 'service_unavailable', code: null });
  assert.doesNotMatch(otro.error, /service_unavailable/);
  assert.match(otro.error, /no pudo completar/);
});

test('el rechazo de WhatsApp Web dice qué hacer', async () => {
  const r = await llamada(404, { error: 'Conversación de WhatsApp Web no encontrada.', code: 'wa_web_chat' }, { action: 'send' });
  assert.match(r.error, /Nuevo chat/);
  assert.equal(r.code, 'wa_web_chat');
});

test('el aviso no afirma que no salió cuando no se sabe si salió', () => {
  const ctx = contexto({}, fn('envioDudoso') + '\n' + fn('tituloFalloEnvio'));
  const sinConfirmar = 'Envío sin confirmar, revisa el chat';
  assert.equal(ctx.tituloFalloEnvio({ code: 'meta_sin_confirmar' }), sinConfirmar);
  assert.equal(ctx.tituloFalloEnvio({ code: 'local_server_timeout', outcomeUnknown: true }), sinConfirmar);
  assert.equal(ctx.tituloFalloEnvio({ code: 'local_server_disconnected', outcomeUnknown: true }, 'No se pudo enviar la plantilla'), sinConfirmar);
  assert.equal(ctx.tituloFalloEnvio({ code: 'local_server_unavailable', outcomeUnknown: false }), 'No se pudo enviar');
  assert.equal(ctx.tituloFalloEnvio({ code: '131047' }), 'No se pudo enviar');
  assert.equal(ctx.tituloFalloEnvio(undefined, 'No se pudo enviar la plantilla'), 'No se pudo enviar la plantilla');
  assert.match(html, /avisa\(tituloFalloEnvio\(r, 'No se pudo enviar la plantilla'\)/);
  assert.match(html, /avisa\(tituloFalloEnvio\(falloRes\)/);
  assert.match(html, /avisa\(tituloFalloEnvio\(falloQr\)/);
  assert.match(html, /'Reenvío sin confirmar, revisa el chat'/);
});

test('el relevo que no espera la respuesta de SERVICIOS se explica en español y como dudoso', async () => {
  const r = await llamada(504, { error: 'local_server_timeout', outcomeUnknown: true, retryable: false }, { action: 'sendText' });
  assert.match(r.error, /tardó demasiado.*revisa si quedó hecho/);
  assert.equal(r.outcomeUnknown, true);
  assert.equal(r.code, 'local_server_timeout');
});

test('el aviso de reserva no dice «no salió» si el relevo perdió o no esperó la respuesta', () => {
  const titulos = [], detalles = [];
  const ctx = contexto({ avisa: (t, d) => { titulos.push(t); detalles.push(d); }, textoReintento, traduceErrorMeta: e => e }, fn('envioDudoso') + '\n' + fn('informaAvisoDeReserva'));
  for (const code of ['local_server_timeout', 'local_server_disconnected'])
    ctx.informaAvisoDeReserva({ ok: false, code, outcomeUnknown: true, error: 'x' });
  ctx.informaAvisoDeReserva({ ok: false, code: 'local_server_unavailable', outcomeUnknown: false, error: 'x' });
  assert.deepEqual(titulos, ['La cita se guardó; aviso sin confirmar', 'La cita se guardó; aviso sin confirmar', 'La cita se guardó; el aviso no salió']);
  // Si el servidor lo va a intentar otra vez, se dice: así nadie lo escribe de nuevo a mano.
  ctx.informaAvisoDeReserva({ ok: true, status: 'queued', reintento: { intento: 2, at: '2026-12-23T22:10:00.000Z', hasta: '2026-12-24T00:00:00.000Z' } });
  assert.equal(titulos.at(-1), 'La cita se guardó; el aviso todavía no sale'); assert.match(detalles.at(-1), /Se reintenta solo.*intento 2.*No lo repita/);
});

/* ---- Envío manual con el servidor apagado -------------------------------- */
async function envioManual(respuesta) {
  const els = { texto: nodo({ value: 'Hola, con gusto' }), btnEnviar: nodo(), waManualEstado: nodo() };
  const pedidos = [], avisos = [], guardado = new Map(), relojes = [];
  const ctx = contexto({
    $: id => els[id], auth: { currentUser: { uid: 'u1' } }, CFG: { firebaseFunctionsBase: 'https://example.test' }, ENVIANDO: [], COLA: [], citando: null,
    sessionStorage: { getItem: k => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v), removeItem: k => guardado.delete(k) },
    crypto: { randomUUID: () => 'envio-1' }, avisa: (t, d) => avisos.push(t + ': ' + d), pintaMensajes: () => {}, ajustaCajaTexto: () => {},
    cancelaCita: () => {}, sel: { id: 'c1' }, navigator: { onLine: true }, endpointWeb: x => x, citaParaEnvio, nombreDe: () => '', buscaConv: () => ({}),
    creaEnvios: o => creaEnvios({ ...o, nuevoId: () => 'envio-1', pausa: f => { relojes.push(f); return relojes.length; } }), creaPendientes, esAnterior, MOTIVOS_SERVIDOR, pintaBotonesMediosWeb: () => {}, revisaMediosWeb: async () => {}, sucursalEnConsulta: () => false,
    NEGOCIO: 'dcarela', setTimeout: f => { f(); }, llama: async cuerpo => { if (cuerpo.action === 'pending') return { ok: false, status: 400 }; pedidos.push(cuerpo.action); return respuesta(cuerpo); },
  }, fn('noSalioDelTodo') + '\n' + html.slice(html.indexOf('let ENVIOS_WEB = null'), html.indexOf('// La confirmación de una cita usa el mismo despacho durable')));
  ctx.cableaEnvioManualWeb({ id: 'c1' });
  await els.btnEnviar.onclick();
  for (let i = 0; i < 4; i++) { for (let j = 0; j < 9; j++) await new Promise(r => setImmediate(r)); relojes.splice(0).forEach(f => f()); }
  return { els, pedidos, avisos, guardado, envios: ctx.enviosWeb().de('c1') };
}

test('con el servidor apagado el texto vuelve al cuadro enseguida y el chat no queda bloqueado', async () => {
  for (const code of ['local_server_unavailable', 'local_server_busy']) {
    const r = await envioManual(() => ({ ok: false, status: 503, code, outcomeUnknown: false, error: 'x' }));
    assert.deepEqual(r.pedidos, ['send'], code);
    assert.equal(r.els.texto.value, 'Hola, con gusto');
    assert.equal(r.els.btnEnviar.disabled, false);
    assert.equal(r.guardado.size, 0);
    assert.match(r.avisos.join(), /el mensaje no salió/i);
  }
});

test('si no se sabe si llegó, se sigue comprobando y se puede escribir otra cosa', async () => {
  const r = await envioManual(c => c.action === 'send'
    ? { ok: false, status: 503, code: 'local_server_disconnected', outcomeUnknown: true, error: 'x' }
    : { ok: false, status: 503, error: 'x' });
  assert.ok(r.pedidos.filter(a => a === 'status').length > 1);
  assert.equal(r.els.texto.value, '');
  assert.equal(r.els.btnEnviar.disabled, false);
  assert.deepEqual([r.envios.length, r.envios[0].estado, r.pedidos.filter(a => a === 'send').length], [1, 'comprobando', 1]);
});

test('los avisos automáticos por WhatsApp Web no quedan «en revisión» si nunca salieron', async () => {
  const pedidos = [];
  const ctx = contexto({ CFG: {}, crypto: { randomUUID: () => 'x' }, setTimeout: f => f(),
    llama: async c => { pedidos.push(c.action); return { ok: false, status: 503, code: 'local_server_unavailable', outcomeUnknown: false, error: 'apagado' }; } },
    fn('noSalioDelTodo') + '\n' + fn('enviaTextoWebDurable'));
  const r = await ctx.enviaTextoWebDurable('c1', 'Hola');
  assert.equal(r.ok, false);
  assert.deepEqual(pedidos, ['send']);
});

/* ---- Buscador con el servidor caído -------------------------------------- */
test('si falla la lista de clientes de la Caja, no se vuelve a pedir en bucle', async () => {
  let pedidos = 0, repintados = 0, ahora = 1_000_000;
  const ctx = contexto({ Date: { now: () => ahora }, $: () => ({ value: 'ana' }), pintaChats: () => { repintados++; ctx.clientesDeCaja(); },
    llama: async () => { pedidos++; return pedidos > 20 ? { ok: true, data: [] } : { ok: false, status: 503 }; } },
    linea('let CLIENTES_CAJA') + '\n' + fn('clientesDeCaja'));
  ctx.clientesDeCaja();
  for (let i = 0; i < 30; i++) await new Promise(r => setImmediate(r));
  assert.equal(pedidos, 1);
  assert.equal(repintados, 0);
  ahora += 61_000;
  ctx.clientesDeCaja();
  assert.equal(pedidos, 2);
});

/* ---- Cola de Estados ----------------------------------------------------- */
test('con WhatsApp Web desconectado los Estados esperan en vez de fallar', async () => {
  const Cola = createRequire(import.meta.url)('../estados-cola.js');
  const filas = new Map();
  const store = { all: async () => [...filas.values()], put: async js => js.forEach(j => filas.set(j.id, { ...j })), del: async id => filas.delete(id) };
  const cola = Cola.crear({ store, preparar: async () => ({ ok: true, cuerpo: { action: 'statusPost' } }),
    publicar: async () => ({ ok: false, status: 409, code: 'wa_web_offline', error: 'WhatsApp Web no está conectado.' }), consultar: async () => ({ ok: true, data: [] }) });
  await cola.add([{ id: 'e1', created_at: new Date().toISOString() }, { id: 'e2', created_at: new Date(Date.now() + 1).toISOString() }]);
  await cola.run();
  assert.deepEqual(cola.snapshot().map(j => j.phase), ['waiting', 'queued']);
});

/* ---- Permisos que solo se apagan desde la ficha -------------------------- */
test('la ficha no ofrece el sentido de un permiso que el servidor no admite', () => {
  const ctx = contexto({ CRM_WEB_RECUPERADO: true }, fn('sentidoCerrado'));
  for (const campo of ['reminders_opt_in', 'followups_opt_in', 'marketing_opt_in']) {
    assert.equal(ctx.sentidoCerrado(campo, false), true, campo + ' apagado no se puede encender');
    assert.equal(ctx.sentidoCerrado(campo, true), false, campo + ' encendido se puede apagar');
  }
  assert.equal(ctx.sentidoCerrado('auto_template_paused', true), true);
  assert.equal(ctx.sentidoCerrado('auto_template_paused', false), false);
  assert.equal(ctx.sentidoCerrado('human_handoff_required', false), false);
  ctx.CRM_WEB_RECUPERADO = false;
  assert.equal(ctx.sentidoCerrado('marketing_opt_in', false), false);
});

/* ---- Teléfono ------------------------------------------------------------ */
test('en el teléfono hay botón para volver y el Atrás del navegador cierra el chat', () => {
  assert.match(html, /id="btnVolver" aria-label="Volver a las conversaciones"/);
  const clases = new Set(['chat-abierto']);
  const pila = [null];
  const history = { get state() { return pila.at(-1); }, pushState: s => pila.push(s), back: () => pila.pop() };
  let grabaciones = 0, estrecha = true;
  const ctx = contexto({ history, window: { matchMedia: () => ({ matches: estrecha }) }, abortaGrabacion: () => grabaciones++, CHAT_TAREAS: { cierra() {}, oculta() {} },
    document: { body: { classList: { remove: c => clases.delete(c), add: c => clases.add(c), contains: c => clases.has(c) } } }, $: () => null },
    ['pantallaEstrecha', 'chatTapado', 'apuntaChatEnHistorial', 'cierraChatEnTelefono', 'vuelveALaLista'].map(n => fn(n)).join('\n'));
  ctx.apuntaChatEnHistorial();
  ctx.apuntaChatEnHistorial();
  assert.equal(pila.length, 2, 'una sola entrada de historial por chat abierto');
  assert.equal(ctx.chatTapado(), false);
  ctx.vuelveALaLista();
  assert.equal(pila.length, 1);
  assert.equal(clases.has('chat-abierto'), false);
  assert.equal(ctx.chatTapado(), true, 'con la lista delante el chat no se da por leído');
  assert.equal(grabaciones, 1);
  estrecha = false;
  ctx.apuntaChatEnHistorial();
  assert.equal(pila.length, 1, 'en computadora no se toca el historial');
  assert.equal(ctx.chatTapado(), false);
  assert.match(html, /addEventListener\('popstate'/);
  assert.match(html, /body:not\(\.chat-abierto\) \.conversacion\{display:none!important\}/);
  assert.match(fn('marcaLeidoCrm'), /chatTapado\(\)/);
});

test('el ancho fijo de la ficha no pisa la ficha del teléfono', () => {
  const css = lee('crm-chat.css');
  const regla = css.indexOf('.ficha{width:min(340px,27vw)}');
  assert.ok(regla >= 0);
  assert.match(css.slice(Math.max(0, regla - 40), regla), /@media\(min-width:1081px\)\{\s*$/);
});

/* ---- Botón «?» ----------------------------------------------------------- */
test('el botón de ayuda solo se ve donde hay ayuda', () => {
  assert.match(html, /btn\.hidden = !AYUDAS\[vistaActual\]/);
  assert.match(html, /addEventListener\('dcarela-vista'/);
  assert.match(fn('ve'), /dispatchEvent\(new CustomEvent\('dcarela-vista'\)\)/);
});

test('el aviso de reserva y la cola pendiente no dicen «no salió» si WhatsApp no confirmó', async () => {
  const avisos = [];
  const ctx = contexto({ avisa: (t, d) => avisos.push([t, d]), traduceErrorMeta: e => e }, fn('envioDudoso') + '\n' + fn('informaAvisoDeReserva'));
  ctx.informaAvisoDeReserva({ ok: false, code: 'meta_sin_confirmar', error: 'WhatsApp no confirmó el envío.' });
  ctx.informaAvisoDeReserva({ ok: false, code: '131047', error: 'Meta rechazó el envío' });
  assert.equal(avisos[0][0], 'La cita se guardó; aviso sin confirmar');
  assert.equal(avisos[1][0], 'La cita se guardó; el aviso no salió');
  assert.match(html, /avisa\(tituloFalloEnvio\(r, 'Un mensaje pendiente no salió'\)/);
  assert.match(html, /avisa\(r\.estado==='sin_confirmar'\?'Envío sin confirmar':'No se pudo enviar el archivo',detalle\)/);
});

/* ---- La ficha no pierde el sitio de quien la está leyendo ---------------- */
function fichaDibujada(grupos, extra = {}) {
  const enfocados = [];
  const detalles = grupos.map(([titulo, open]) => {
    const resumen = { firstChild: { textContent: titulo + ' ' }, focus: () => enfocados.push(titulo) };
    return { open, dataset: {}, resumen, querySelector: () => resumen };
  });
  const cuerpo = { scrollTop: 0, querySelectorAll: () => detalles, ...extra };
  return { detalles, cuerpo, enfocados };
}
function contextoDeLugar() {
  const seccion = { offsetHeight: 120, style: { removeProperty() { this.minHeight = ''; } } };
  const cajas = { notasLista: { closest: () => seccion } };
  const ficha = { dataset: { chat: 'c1' }, vista: null, querySelector: () => ficha.vista.cuerpo };
  const document = { activeElement: null };
  const ctx = contexto({ $: id => id === 'ficha' ? ficha : cajas[id] || null, document },
    [linea('const CARGAS_FICHA'), fn('grupoDeCarga'), fn('resumenDeGrupo'), fn('tituloDeGrupo'), fn('lugarDeFicha'), fn('devuelveLugarDeFicha')].join('\n'));
  return { ctx, ficha, document, seccion };
}
const abiertos = v => v.detalles.map(d => d.open);

test('al repintar el mismo chat se conservan las secciones abiertas, el desplazamiento y el foco', async () => {
  const { ctx, ficha, document, seccion } = contextoDeLugar();
  const de = () => fichaDibujada([['Etiquetas', true], ['Notas internas', true], ['Datos del trato', false]]);
  ficha.vista = de();
  ctx.devuelveLugarDeFicha(null, []);
  ficha.vista.detalles[0].open = false; ficha.vista.detalles[2].open = true;   // lo que hace la persona
  ficha.vista.cuerpo.scrollTop = 200;
  document.activeElement = ficha.vista.detalles[2].resumen;
  for (let vez = 0; vez < 2; vez++) {                                          // dos mensajes seguidos
    const lugar = ctx.lugarDeFicha('c1');
    ficha.vista = de();
    let cargado; const carga = new Promise(r => { cargado = r; });
    ctx.devuelveLugarDeFicha(lugar, [carga]);
    assert.deepEqual(abiertos(ficha.vista), [false, true, true]);
    assert.equal(ficha.vista.cuerpo.scrollTop, 200);
    assert.deepEqual(ficha.vista.enfocados, ['Datos del trato']);
    assert.equal(seccion.style.minHeight, '120px');                   // mientras llegan las notas
    cargado(); await new Promise(r => setImmediate(r));
    assert.equal(seccion.style.minHeight, '');
    document.activeElement = ficha.vista.detalles[2].resumen;
  }
});

test('una sección que ahora nace abierta se ve, y otro chat empieza de cero', () => {
  const { ctx, ficha } = contextoDeLugar();
  ficha.vista = fichaDibujada([['Ignorar en el CRM', false]]);
  ctx.devuelveLugarDeFicha(null, []);
  const lugar = ctx.lugarDeFicha('c1');
  ficha.vista = fichaDibujada([['Ignorar en el CRM', true]]);                   // llegó una propuesta
  ctx.devuelveLugarDeFicha(lugar, []);
  assert.deepEqual(abiertos(ficha.vista), [true]);
  assert.equal(ctx.lugarDeFicha('c2'), null);
});

test('pintaFicha toma el sitio antes de rehacer la ficha y lo devuelve al final', () => {
  const cuerpo = fn('pintaFicha');
  assert.ok(cuerpo.indexOf('lugarDeFicha(') < cuerpo.indexOf("$('ficha').innerHTML"));
  assert.ok(cuerpo.indexOf('devuelveLugarDeFicha(') > cuerpo.indexOf('personalizaFicha()'));
});
