// Hallazgos de la revisión del panel v561. Todos los datos son ficticios.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { impide } from '../asistente-view.mjs';
import { pintaEmpleado } from '../empleado-view.mjs';
import { pintaBot } from '../bot-view.mjs';
import * as config from '../config-view.mjs';

const { pintaPresupuesto, pintaRelevo } = config, preguntaRelevo = (...a) => config.preguntaRelevo(...a);
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
const lee = nombre => readFileSync(new URL('../' + nombre, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const html = lee('index.html');
const corta = (desde, hasta) => { const i = html.indexOf(desde), f = html.indexOf(hasta, i); assert.ok(i >= 0 && f > i, desde); return html.slice(i, f); };
const funcion = nombre => corta('\nfunction ' + nombre + '(', '\n}\n') + '\n}\n';
const datos = extra => ({ ok:true, conClaude:true, conEquipo:true, trabajando:false, usdMes:1, topeUsd:50, turnos:[], propuestas:[], actividad:[], aviso:'', indicaciones:'', campanaDia:40, solo:{}, soloDia:{}, ...extra });

// ---- Sin modelo o sin saldo ----
const LLENO = { usdMes:50, topeUsd:50 }, SIN_MODELO = { conClaude:false };
test('«Empleado digital» deja mandar el encargo sin modelo o con el tope lleno, y dice por qué puede fallar', () => {
  const caja = h => h.match(/<textarea name="encargo"[^>]*>/)[0], boton = h => h.match(/<button class="btn-solido"[^>]*>Ponerlo a trabajar/)[0];
  for (const d of [LLENO, SIN_MODELO, { ...LLENO, sigueGratis:true }]) { const h = pintaEmpleado(datos(d), esc); assert.doesNotMatch(caja(h), / disabled/); assert.doesNotMatch(boton(h), / disabled/); }
  assert.match(pintaEmpleado(datos(LLENO), esc), /class="bot-aviso">Llegó al tope/); assert.match(pintaEmpleado(datos(SIN_MODELO), esc), /class="bot-aviso">Falta la clave/);
  assert.doesNotMatch(pintaEmpleado(datos({ ...LLENO, sigueGratis:true }), esc), /Llegó al tope/);
  const trabaja = pintaEmpleado(datos({ trabajando:true }), esc); assert.match(caja(trabaja), / disabled/); assert.match(boton(trabaja), / disabled/);
  assert.match(impide(datos(LLENO)), /tope/);
});

// ---- Lo anotado en sombra ----
const LINEA = { numero:'1', modo:'off', usd:0, topeUsd:15, relevo:'sombra' };
const bot = extra => ({ ok:true, puedeCambiar:true, conClaude:true, enHorario:true, actividad:[], nube:null, lineas:{ oficial:{ ...LINEA }, web:{ ...LINEA } }, ...extra });
const nota = extra => ({ linea:'web', conversation_id:'c1', nombre:'Ana <i>', accion:'responder', quien:'agente', motivo:'Precio <b>', texto:'El combo <u> cuesta…', resumen:'Pide XV <s>', at:'2026-12-22T14:00:00Z', ...extra });
test('lo anotado en sombra se lee entero, escapado y con acceso al chat', () => {
  const h = pintaBot(bot({ sombra:[nota(), nota({ conversation_id:null, accion:'persona', quien:'persona', texto:'' }), nota({ accion:'callar', quien:'bot', texto:'', resumen:'' }), nota({ accion:'<raro>', quien:'' })] }), [], esc);
  const lista = h.slice(h.indexOf('En sombra'));
  assert.match(lista, /no se envió nada/i); assert.equal(lista.match(/<li/g).length >= 4, true);
  assert.match(lista, /data-bot-chat="c1"[^>]*><b>Ana &lt;i&gt;/); assert.match(lista, /Precio &lt;b&gt;/); assert.match(lista, /El combo &lt;u&gt; cuesta/); assert.match(lista, /Pide XV &lt;s&gt;/);
  assert.match(lista, /contestaría el agente/); assert.match(lista, /pasaría a una persona/); assert.match(lista, /no contestaría/); assert.match(lista, /&lt;raro&gt;/);
  assert.match(lista, /WhatsApp Web/); assert.match(lista, /<button type="button" disabled/); assert.doesNotMatch(lista, /<[iusb]> |<raro>|undefined|null/);
});
test('sin nada anotado, la lista sale solo si alguna línea está en sombra', () => {
  assert.match(pintaBot(bot({ sombra:[] }), [], esc), /En sombra[\s\S]*Todavía no ha anotado nada/);
  const apagado = { oficial:{ ...LINEA, relevo:'off' }, web:{ ...LINEA, relevo:'off' } };
  assert.doesNotMatch(pintaBot(bot({ sombra:[], lineas:apagado }), [], esc), /En sombra/); assert.doesNotMatch(pintaBot(bot({ lineas:apagado }), [], esc), /En sombra/);
  assert.match(pintaBot(bot({ sombra:[nota()], lineas:apagado }), [], esc), /En sombra/);
});

// ---- Atención por turnos con la línea apagada desde WhatsApp ----
test('si el dueño apagó la línea oficial desde WhatsApp, la nota y la pregunta lo dicen', () => {
  const linea = { modo:'active', relevo:'active' }, b = apagada => ({ puedeCambiar:true, nube:{ relevo:'active', apagadoPorDueno:apagada }, lineas:{ oficial:linea, web:linea } });
  const [oficial, web] = pintaRelevo(b(true), esc).split('Atención por turnos en WhatsApp Web');
  assert.match(oficial, /Ahora no hace nada: esta línea se apagó desde WhatsApp/); assert.doesNotMatch(web, /no hace nada/); assert.doesNotMatch(pintaRelevo(b(false), esc), /no hace nada/);
  assert.match(preguntaRelevo(b(true), 'oficial'), /se apagó desde WhatsApp[\s\S]*Bot y permisos/); assert.doesNotMatch(preguntaRelevo(b(true), 'web'), /apag/); assert.doesNotMatch(preguntaRelevo(b(false), 'oficial'), /apag/);
  assert.match(preguntaRelevo({ ...b(false), lineas:{ oficial:{ modo:'off' } } }, 'oficial'), /Ahora esa línea está apagada/);
});

// ---- Cuándo vuelve Claude ----
test('con el total del mes agotado nunca se promete que Claude vuelve mañana', () => {
  const dueno = vuelve => ({ nombre:'Dueño', topeMes:15, gastadoMes:9, gastadoHoy:.1, cupoHoy:.6, libre:0, vuelve }), p = (usdMes, vuelve) => pintaPresupuesto({ usdMes, topeUsd:50, bolsas:{ dueno:dueno(vuelve) } }, esc);
  for (const h of [p(50, 'mes'), p(50, 'manana')]) { assert.match(h, /Se agotó el total del mes\. Claude vuelve el día 1/); assert.doesNotMatch(h, /mañana/); }
  assert.match(p(43, 'mes'), /Sin saldo para Claude hasta el día 1/); assert.match(p(20, 'manana'), /Claude vuelve mañana/);
});

// ---- Relectura de fichas ----
function relectura(lecturas) {
  const ficha = (id, extra) => ({ id, exists:() => true, data:() => ({ wa_phone:id, ...extra }) }), avisos = [], leidas = [];
  const sesion = { roster:{ uid:'u', recientes:new Set(), rows:new Map([['c1', ficha('c1')], ['c2', ficha('c2')]]) } };
  const p = (id, chats) => ({ id, tipo:'atendidos', estado:'hecha', datos:{ marcado_at:id, marcados:chats.map(c => ({ id:c })) } });
  const f = new Function('auth', 'sesion', 'getDoc', 'doc', 'db', 'aplicaPadronCrmWeb', 'convsDesdeServidor', 'avisa', corta('const ATENDIDOS_VISTOS', 'function aplicaPendientesCrmWeb').replaceAll('rosterCrmWeb', 'sesion.roster')
    + 'return { porReleer:atendidosPorReleer, relee:releeFichasCrmWeb };')({ currentUser:{ uid:'u' } }, sesion, async id => { leidas.push(id); const r = await lecturas(id, leidas.filter(x => x === id).length, sesion); return r ?? ficha(id, { atendido_at:'ya' }); }, (_, c, id) => id, null, () => {}, true, (...a) => avisos.push(a));
  f.porReleer([]);
  return { ...f, p, sesion, avisos, leidas };
}
test('la ficha que no se pudo leer se reintenta en el siguiente aviso del servidor; las demás, no', async () => {
  const r = relectura((id, vez) => { if (id === 'c2' && vez === 1) throw new Error('sin red'); }), lista = [r.p('m1', ['c1', 'c2'])];
  await r.relee(r.porReleer(lista)); assert.equal(r.sesion.roster.rows.get('c1').data().atendido_at, 'ya');
  const otra = r.porReleer(lista); assert.deepEqual(otra, ['c2']);
  await r.relee(otra); assert.equal(r.sesion.roster.rows.get('c2').data().atendido_at, 'ya'); assert.deepEqual(r.porReleer(lista), []); assert.deepEqual(r.avisos, []);
});
test('tras tres intentos se deja de insistir y se dice una sola vez', async () => {
  const r = relectura(() => { throw new Error('sin permiso'); }), lista = [r.p('m1', ['c1', 'c2'])];
  for (let i = 0; i < 6; i++) await r.relee(r.porReleer(lista));
  assert.equal(r.leidas.length, 6, 'tres por ficha'); assert.equal(r.avisos.length, 1); assert.match(r.avisos[0].join(' '), /Recargue/);
});
test('si la lista se cargó de nuevo a mitad de la lectura, no se pierde lo que faltaba; una ficha borrada no es un fallo', async () => {
  const r = relectura((id, vez, s) => { if (vez === 1) s.roster = { ...s.roster }; return vez === 1 ? null : { id, exists:() => false }; }), lista = [r.p('m1', ['c1'])];
  await r.relee(r.porReleer(lista)); const otra = r.porReleer(lista); assert.deepEqual(otra, ['c1']);
  await r.relee(otra); assert.deepEqual(r.porReleer(lista), []); assert.deepEqual(r.avisos, []);
});

// ---- Aviso al agendar ----
const canales = { canalDe:c => c.source, esOficial:c => c.source === 'whatsapp_cloud' };
const reserva = (...a) => new Function('canalDe', 'esOficial', corta('const VENTANA_OFICIAL_MS', '\nfunction pintaFichaActual(') + '\nreturn { puede:puedeAvisarReservaAhora, nota:notaAvisoReserva };')(...a);
test('al agendar se dice quién avisa de verdad: el panel, el sistema en unos minutos, o nadie', () => {
  const { puede, nota } = reserva(canales.canalDe, canales.esOficial), hace = h => new Date(Date.now() - h * 3600000).toISOString(), oficial = { source:'whatsapp_cloud', wa_phone:'18095550001' };
  assert.equal(puede({ ...oficial, last_customer_reply_at:hace(23) }), true); assert.equal(puede({ ...oficial, last_customer_reply_at:hace(23.7) }), false);
  assert.match(nota({ ...oficial, source:'whatsapp_qr', last_customer_reply_at:hace(90) }), /al guardar/);
  for (const c of [{ ...oficial, last_customer_reply_at:hace(30) }]) { assert.match(nota(c), /avisa solo por WhatsApp Web en unos minutos/); assert.doesNotMatch(nota(c, { firme:false }), /en unos minutos/); assert.match(nota(c, { firme:false }), /tentativa/); assert.match(nota(c, { editando:true }), /^Si cambia la fecha/); }
  for (const f of [{}, { firme:false }, { editando:true }]) assert.match(nota({ ...oficial, last_customer_reply_at:'' }, f), /nunca le ha escrito[\s\S]*Llámele/);
  assert.match(nota({ ...oficial, source:'whatsapp_qr' }), /No consta que le haya escrito[\s\S]*puede que no le llegue/);
  for (const c of [null, oficial, { ...oficial, wa_phone:'' }, { ...oficial, do_not_contact:true }, { ...oficial, reminders_opt_in:false }, { ...oficial, ignored_at:hace(1) }, { ...oficial, source:'instagram' }]) assert.doesNotMatch(nota(c), /en unos minutos|al guardar/);
});
test('los textos de la reserva tratan de usted y el servidor los reconoce como aviso de esa cita', () => {
  const trozos = [funcion('informaAvisoDeReserva'), corta('const VENTANA_OFICIAL_MS', '\nfunction pintaFichaActual('), corta('const textoAviso = ', 'Object.assign(elegido, campos);'), corta('const armaAviso = ', 'const refrescaAviso'), corta('id="recAvisar"', 'id="recAvisoCampo"')];
  for (const t of trozos) assert.doesNotMatch(t, /\b(?:te|tu|tus|necesitas|escríbenos|Revisa|repitas|guardes)\b/, t.slice(0, 60));
  // Igual que AVISO_DE_CITA en booking-reminders.cjs: si no lo reconoce, el cliente recibe dos avisos.
  for (const t of [trozos[2], trozos[3]]) assert.match(t, /\ble dejamos agendada su sesión/);
});

test('en la reservación del chat no se promete ni se marca el aviso a quien pidió no recibirlos', () => {
  for (const archivo of ['index.html', 'v2.html']) {
    const h = lee(archivo), trozo = (a, b) => { const i = h.indexOf(a), f = h.indexOf(b, i); assert.ok(i >= 0 && f > i, a); return h.slice(i, f); };
    const abre = new Function('canalDe', 'esOficial', 'cuadro', 'const redSocial = c => c.source === "instagram" ? "Instagram" : "", fechaLocal = () => "", instanteRD = v => new Date(v), nombreDe = () => "Ana", nombreReal = nombreDe, esc = v => String(v ?? ""), comboPickerHtml = () => "", canalRecordatorioHtml = comboPickerHtml, abreModal = h => { throw { h }; };'
      + trozo('const VENTANA_OFICIAL_MS', '\nfunction pintaFichaActual(') + trozo('\nfunction abreRecordatorio(', '\n}\n') + '\n}\nreturn (c, o) => { try { abreRecordatorio(c, o); } catch (e) { if (!e.h) throw e; return e.h; } };')(canales.canalDe, canales.esOficial);
    const mira = (c, o = { reserva:true }) => { const m = abre(c, o); return { casilla:m.match(/id="recAvisar"([^>]*)>/)[1], nota:m.match(/id="recAvisaNota">([^<]*)</)[1], campo:m.match(/id="recAvisoCampo"([^>]*)>/)[1] }; };
    const ficha = { wa_phone:'18095550001', last_customer_reply_at:new Date(Date.now() - 3600000).toISOString() };
    for (const source of ['whatsapp_qr', 'whatsapp_cloud', 'instagram']) {
      const si = mira({ ...ficha, source }); assert.match(si.casilla, / checked/); assert.match(si.nota, /Le llega/); assert.doesNotMatch(si.campo, /hidden/);
      for (const no of [{ do_not_contact:true }, { reminders_opt_in:false }, { all_messages_opt_out_at:'2026-12-01' }, { proactive_blocked_at:'2026-12-01' }])
        for (const o of [{ reserva:true }, { editarReserva:true }]) for (const tel of ['18095550001', '']) {
          const r = mira({ ...ficha, source, wa_phone:tel, ...no }, o);
          assert.match(r.casilla, / disabled/, source); assert.doesNotMatch(r.casilla, / checked/); assert.equal(r.nota, 'Esta persona no recibe avisos automáticos.'); assert.match(r.campo, /hidden/);
        }
    }
  }
});

// ---- Botones de reaccionar ----
function medios(respuestas) {
  const relojes = [], pedidas = [], ctx = { sel:{ _id:'c1', source:'whatsapp_qr' }, pintadas:0 };
  const f = new Function('ctx', 'llama', 'setTimeout', 'clearTimeout', 'auth', corta('let ACCIONES_MENSAJE_WEB', 'function pintaBotonesMediosWeb').replace(/\bsel\b/g, 'ctx.sel')
    + 'let MEDIOS_WEB, modoSeleccion = false; const CRM_WEB_RECUPERADO = true, CFG = {}, canalDe = c => c.source, pintaBotonesMediosWeb = () => {}, pintaBarraSeleccion = () => {}, pintaMensajes = () => { ctx.pintadas++; };'
    + 'return { revisa:revisaMediosWeb, reconecta:reconectaMediosWeb, reacciona:() => ACCIONES_MENSAJE_WEB.reactions };')(ctx,
    async () => { pedidas.push(1); const r = respuestas.shift() ?? { ok:false }; return r; }, (fn, ms) => relojes.push({ fn, ms, vivo:true }), n => { if (relojes[n - 1]) relojes[n - 1].vivo = false; }, { currentUser:{ uid:'u' } });
  const vence = async () => { const r = relojes.filter(x => x.vivo).at(-1); if (!r) return false; r.vivo = false; await r.fn(); await new Promise(s => setImmediate(s)); return true; };
  return { ...f, ctx, relojes, pedidas, vence };
}
const SI = { ok:true, media:true, ready:true, message_actions:{ reactions:true, own_messages:true } }, CAIDA = { ok:true, media:true, ready:false, reason:'offline', message_actions:{ reactions:false, own_messages:false } };
test('si la consulta falla o la línea está caída, se vuelve a preguntar y los botones salen', async () => {
  const m = medios([{ ok:false }, CAIDA, SI]);
  await m.revisa(); assert.equal(m.reacciona(), false); assert.ok(m.relojes[0].ms >= 2000 && m.relojes[0].ms <= 15000);
  await m.vence(); assert.equal(m.reacciona(), false); await m.vence(); assert.equal(m.reacciona(), true);
  assert.equal(await m.vence(), false, 'con la respuesta buena se deja de preguntar'); assert.equal(m.pedidas.length, 3);
});
test('se pregunta espaciado y sin rendirse, no con otro canal abierto, y al reconectar se empieza de nuevo', async () => {
  const m = medios([]); await m.revisa(); for (let n = 0; n < 9; n++) assert.ok(await m.vence());
  assert.equal(m.pedidas.length, 10); assert.equal(m.relojes.at(-1).ms, 60000, 'una vez por minuto');
  while (m.pedidas.length > 5) m.pedidas.pop(); await m.reconecta(); assert.equal(m.pedidas.length, 6); assert.ok(m.relojes.at(-1).vivo);
  m.ctx.sel = { _id:'c2', source:'instagram' }; await m.vence(); await m.reconecta(); assert.equal(m.pedidas.length, 6);
  m.ctx.sel = null; await m.reconecta(); assert.equal(m.pedidas.length, 6);
});
test('un fallo pasajero no borra lo que ya se sabía, y la pausa se vuelve a mirar', async () => {
  const m = medios([SI, { ok:false, status:503 }, { ...SI, line:'pausa', message_actions:{ reactions:false } }, { ...SI, line:'ok' }]);
  await m.revisa(); await m.revisa(); assert.equal(m.reacciona(), true); await m.vence(); assert.equal(m.reacciona(), false);
  await m.vence(); assert.equal(m.reacciona(), true, 'vuelve solo'); assert.equal(await m.vence(), false);
});
test('una respuesta atrasada no pisa a la nueva', async () => {
  let suelta; const m = medios([new Promise(r => { suelta = r; }), SI]);
  const vieja = m.revisa(); await m.revisa(); assert.equal(m.reacciona(), true); suelta({ ok:false }); await vieja; assert.equal(m.reacciona(), true); assert.equal(m.relojes.filter(r => r.vivo).length, 0);
});
test('volver la red o la línea hace preguntar otra vez', () => {
  assert.match(html, /addEventListener\('online', \(\) => \{[^\n]*reconectaMediosWeb\(\)/);
  const linea = new Function('avisos', 'let LINEA_QR = null, LINEA_QR_FUENTE = null, vistaActual = ""; const recalculaVisibles = () => {}, pintaCuentas = () => {}, pintaAvisoLinea = () => {}, $ = () => null, VISTA_CANALES = { refrescaRedes() {} }, lineaDesdeControl = p => p, reconectaMediosWeb = () => avisos.push(1);'
    + corta('function webCaido()', '\n') + funcion('fijaLineaQr') + 'return fijaLineaQr;');
  const avisos = [], fija = linea(avisos), estado = vinculado => ({ vinculado, hostVivo:true });
  fija(estado(true), { enVivo:true }); assert.equal(avisos.length, 0); fija(estado(false), { enVivo:true }); assert.equal(avisos.length, 0); fija(estado(true), { enVivo:true }); assert.equal(avisos.length, 1);
  fija({ ...estado(true), pausado:true }, { enVivo:true }); assert.equal(avisos.length, 1); fija(estado(true), { enVivo:true }); assert.equal(avisos.length, 2, 'también al quitar la pausa');
});

// ---- Clics reales y pantalla táctil, en un Chrome sin ventana ----
const CHROME = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(r => r && existsSync(r));
const opciones = { skip:CHROME ? false : 'No hay Chrome en este equipo.' };
async function chrome(cuerpo, ...extra) {
  const dir = mkdtempSync(join(tmpdir(), 'criterio-hallazgos-')), pagina = join(dir, 'p.html');
  writeFileSync(pagina, cuerpo);
  try {
    const salida = await new Promise((si, no) => execFile(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions', '--disable-background-networking', '--allow-file-access-from-files', '--user-data-dir=' + join(dir, 'perfil'), '--virtual-time-budget=4000', ...extra, '--dump-dom', pathToFileURL(pagina).href],
      { timeout:40000, maxBuffer:32 * 1024 * 1024 }, (e, t) => e ? no(e) : si(t)));
    return JSON.parse(salida.match(/<pre id="medidas"[^>]*>([^<]*)<\/pre>/)[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
  } finally { try { rmSync(dir, { recursive:true, force:true, maxRetries:10, retryDelay:200 }); } catch { /* Chrome puede tardar en soltar su perfil temporal. */ } }
}
const anota = f => 'try { document.querySelector("#medidas").textContent = JSON.stringify(await (' + f + ')()); } catch (e) { document.querySelector("#medidas").textContent = JSON.stringify({ error:String(e.stack).replace(/</g, "") }); }';
test('sin modelo o sin saldo el asistente manda «ya los atendí»; si el servidor dice que no, el texto queda escrito', opciones, async () => {
  const modulo = new URL('../asistente-view.mjs', import.meta.url).href;
  const r = await chrome('<!doctype html><meta charset="utf-8"><div id="c"></div><pre id="medidas"></pre><script type="module">import { createAsistente } from ' + JSON.stringify(modulo) + '; const casos = ' + JSON.stringify([datos(LLENO), datos(SIN_MODELO)]) + ';'
    + anota(async function () {
      const v = [];
      for (const d of casos) {
        const pedidos = [], avisos = [], espera = () => new Promise(s => setTimeout(s, 20)), caja = document.querySelector('#c');
        const a = createAsistente({ esc:t => String(t ?? ''), avisa:(...x) => avisos.push(x), confirma:async () => true, abreChat() {}, alCambiar:x => a.recibe(x),
          llama:async p => { if (p.operation === 'status') return d; pedidos.push(p); return { ok:false, status:409, error:'Se alcanzó el tope.' }; } });
        caja.innerHTML = ''; const n = document.createElement('div'); caja.append(n); a.monta(n); a.recibe(d); a.abre(true); await espera();
        const boton = n.querySelector('form button'), texto = n.querySelector('textarea'); texto.value = 'ya los atendí';
        const activo = !boton.disabled; boton.click(); await espera(); await espera();
        v.push({ activo, pedidos, avisos, queda:texto.value, aviso:n.querySelector('.asi-aviso').textContent });
      }
      return v;
    }) + '</script>');
  assert.equal(r.error, undefined);
  for (const x of r) { assert.equal(x.activo, true); assert.deepEqual(x.pedidos, [{ action:'crmEmpleado', operation:'trabaja', encargo:'ya los atendí' }]); assert.deepEqual(x.avisos, [['No se pudo completar', 'Se alcanzó el tope.']]); assert.equal(x.queda, 'ya los atendí'); assert.ok(x.aviso); }
});
let tactil;
before(async () => {
  if (!CHROME) return;
  const css = archivo => '<link rel="stylesheet" href="' + new URL('../' + archivo, import.meta.url).href + '">', estilos = [...html.slice(0, html.indexOf('<body')).matchAll(/<style[^>]*>[\s\S]*?<\/style>/g)].map(m => m[0]).join('');
  const inicio = html.indexOf("const menu = document.createElement('div');", html.indexOf("const globo = b.closest('[data-msg]');")), menu = html.slice(inicio, html.indexOf('menu.onclick = async e2', inicio));
  const reaccion = corta('function abreReaccion(', 'async function mandaReaccion(');
  const globo = (id, clase, texto) => '<div class="globo ' + clase + ' primero" data-msg="' + id + '"><button class="gaccion" aria-label="Opciones del mensaje">⌄</button><span class="gq"><button type="button" data-gq="reaccionar"></button></span>' + texto + '<span class="pie-globo">10:00</span></div>';
  tactil = await chrome('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width">' + estilos + css('crm-rediseno.css') + css('crm-chat.css') + css('css/erikc-premium.css')
    + '<body><div id="marco" style="position:fixed;left:0;top:0;width:375px;height:640px;overflow:hidden;display:flex;flex-direction:column"><div class="mensajes" id="mensajes" style="flex:1;overflow-y:auto">'
    + globo('a', 'entra', 'Sí') + globo('b', 'sale', 'Ok') + '<div style="height:700px;flex:none"></div>' + globo('c', 'entra', 'Vale') + globo('d', 'sale', 'Un mensaje ficticio bastante más largo para que el globo ocupe casi todo el ancho disponible.') + '</div></div><pre id="medidas" hidden></pre><script type="module">'
    + 'const sel = {}, MSGS = [], CRM_WEB_RECUPERADO = true, ACCIONES_MENSAJE_WEB = { reactions:true, own_messages:true }, REACCIONES = ' + html.match(/const REACCIONES = (\[[^\]]*\])/)[1] + ';'
    + 'const $ = id => document.getElementById(id), esc = t => t, seReacciona = () => true, porQueNoReacciona = () => "", REACCIONES_PROPIAS = new Map(), canalDe = () => "whatsapp_qr", infoEliminado = () => null, redSocial = () => null, reaccionesDelHilo = () => ({ porMensaje:new Map() });'
    + reaccion + 'function abreMenu(m, globo){' + menu + 'return menu;}'
    + anota(async function () {
      await document.fonts.ready;
      const marco = document.querySelector('#marco').getBoundingClientRect(), v = { hover:matchMedia('(hover:none)').matches, casos:[] };
      const dentro = n => { const r = n.getBoundingClientRect(); return r.width > 0 && r.left >= marco.left - 1 && r.right <= marco.right + 1 && r.top >= marco.top - 1 && r.bottom <= marco.bottom + 1; };
      const alcanza = n => { const r = n.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return n === t || n.contains(t); };
      for (const id of ['a', 'b', 'c', 'd']) {
        const g = document.querySelector('[data-msg="' + id + '"]'); g.scrollIntoView({ block:id < 'c' ? 'start' : 'end' });
        const b = g.querySelector('.gaccion'), m = { id:id, wamid:'w' + id, direction:'out', created_at:new Date().toISOString() }, x = { id, opacidad:Number(getComputedStyle(b).opacity), boton:alcanza(b) };
        const menu = abreMenu(m, g), r = menu.querySelector('[data-op="reaccionar"]');
        Object.assign(x, { menu:dentro(menu), hay:!!r, pulsa:!!r && alcanza(r) }); menu.remove();
        abreReaccion(m, g); const tira = g.querySelector('.reac-tira'); x.tira = dentro(tira); x.emojis = [...tira.children].every(alcanza); x.medidas = JSON.stringify(tira.getBoundingClientRect()); tira.remove();
        v.casos.push(x);
      }
      return v;
    }) + '</script></body></html>', '--window-size=600,900', '--blink-settings=primaryHoverType=1,availableHoverTypes=1,primaryPointerType=2,availablePointerTypes=2');
});
test('en una pantalla táctil, «Reaccionar» se alcanza por el menú del mensaje y nada queda cortado', opciones, () => {
  assert.equal(tactil.error, undefined); assert.equal(tactil.hover, true);
  for (const { id, opacidad, medidas, ...x } of tactil.casos) { assert.ok(opacidad >= .6, id + ': el botón del menú se ve'); assert.deepEqual(x, { boton:true, menu:true, hay:true, pulsa:true, tira:true, emojis:true }, id + ' ' + medidas); }
});
