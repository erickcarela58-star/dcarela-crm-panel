// «Ya los atendí», fechas por confirmar, atención por turnos y presupuesto. Todos los datos son ficticios.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { pintaCharla } from '../asistente-view.mjs';
import { pintaEmpleado, pintaTarjeta, quePasa } from '../empleado-view.mjs';
import { fechaApartada, pendientesDelBuzon } from '../buzon-view.mjs';
import { pintaPresupuesto, pintaRelevo } from '../config-view.mjs';
import { pintaResumen } from '../cola-view.mjs';

const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
// Los turnos se llaman como los nombra el servidor: «encargo-<uuid>» y «dia-AAAA-MM-DD».
const LISTA = 'encargo-aaaaaaaa-0000-4000-8000-000000000001', HECHA = 'bbbbbbbb-0000-4000-8000-000000000002', OTRA = 'encargo-cccccccc-0000-4000-8000-000000000003', DIA = 'dia-2026-12-22';
const CHATS = [{ id:'c1', nombre:'Ana <i>' }, { id:'c2', nombre:'Berta' }];
const ofrece = { operacion:'atendidos', texto:'Ya los atendí', turno:LISTA, ids:['c1', 'c2'], chats:CHATS };
const turno = (id, extra) => ({ id, encargo:'¿Quién espera?', informe:'Esperan dos personas.', estado:'listo', usd:0, pasos:1, inicio:'2026-12-22T14:00:00Z', fin:'2026-12-22T14:01:00Z', chats:CHATS, ofrece:null, ...extra });
const datos = extra => ({ ok:true, conClaude:true, conEquipo:true, trabajando:false, usdMes:1, topeUsd:50, turnos:[], propuestas:[], actividad:[], aviso:'', indicaciones:'', campanaDia:40, solo:{}, soloDia:{}, ...extra });
const marcada = (d, extra) => ({ id:HECHA, tipo:'atendidos', titulo:'Marcar atendidos: 2 chats', motivo:'', estado:'hecha', resultado:'2 chats marcados <como> atendidos.', decidida_at:'2026-12-22T14:05:00Z',
  datos:{ chats:CHATS, personas:2, origen:'boton', marcados:CHATS, omitidos:[], marcado_at:'2026-12-22T14:05:00Z', se_puede_deshacer:true, ...d }, ...extra });

test('el botón sale solo si el servidor lo ofrece y nunca mientras trabaja', () => {
  assert.match(pintaCharla(datos({ turnos:[turno(LISTA, { ofrece })] }), esc), /data-asi-atendidos="encargo-aaaaaaaa-0000-4000-8000-000000000001">Ya los atendí</);
  for (const t of [turno(LISTA), turno(LISTA, { ofrece:undefined }), turno(LISTA, { ofrece:{ ...ofrece, ids:[] } })]) assert.doesNotMatch(pintaCharla(datos({ turnos:[t] }), esc), /data-asi-atendidos/);
  assert.doesNotMatch(pintaCharla(datos({ trabajando:true, turnos:[turno(LISTA, { ofrece, estado:'trabajando' })] }), esc), /data-asi-atendidos/);
});
test('lo marcado sale debajo de su lista, escapado y con «Deshacer» solo si se puede', () => {
  const nueva = turno(OTRA, { encargo:'Otra cosa', chats:[], inicio:'2026-12-22T14:03:00Z' });
  const html = pintaCharla(datos({ turnos:[nueva, turno(LISTA)], propuestas:[marcada()] }), esc);
  assert.ok(html.indexOf('data-emp-deshace') < html.indexOf('Otra cosa'), 'va con la lista que nombra a esas personas');
  assert.match(html, /marcados &lt;como&gt; atendidos/); assert.doesNotMatch(html, /Por aprobar/);
  const deshecha = pintaCharla(datos({ turnos:[turno(LISTA, { ofrece })], propuestas:[marcada({ se_puede_deshacer:false, deshecho_at:'2026-12-22T14:06:00Z' }, { resultado:'Deshecho: Berta.' })] }), esc);
  assert.match(deshecha, /Deshecho: Berta/); assert.doesNotMatch(deshecha, /data-emp-deshace/); assert.match(deshecha, /data-asi-atendidos/);
});
test('una lista posterior a la marca no se da por atendida', () => {
  const html = pintaCharla(datos({ turnos:[turno(DIA, { inicio:'2026-12-22T20:00:00Z', ofrece:{ ...ofrece, turno:DIA } })], propuestas:[marcada()] }), esc);
  assert.doesNotMatch(html, /data-emp-deshace/); assert.match(html, /data-asi-atendidos="dia-2026-12-22"/);
});
test('«ya los atendí» escrito se aprueba en su tarjeta, y «Deshacer» también está en «Hechas»', () => {
  const p = marcada({ origen:'lista', se_puede_deshacer:false }, { estado:'propuesta', resultado:'' }), html = pintaTarjeta(p, esc);
  assert.equal(quePasa(p), 'Marcar atendidos'); assert.match(html, /data-emp-decide="si">Marcar atendidos/);
  assert.match(html, /data-emp-chat="c1">Ana &lt;i&gt;</); assert.doesNotMatch(html, /<i>/);
  assert.match(pintaEmpleado(datos({ propuestas:[marcada()] }), esc), /data-emp-deshace="bbbbbbbb/);
  assert.doesNotMatch(pintaEmpleado(datos({ propuestas:[marcada({ se_puede_deshacer:false })] }), esc), /data-emp-deshace/);
});
test('un chat en espera dice qué día vuelve; uno cerrado, no', () => {
  const p = como => ({ id:'x', tipo:'cierre', titulo:'t', estado:'propuesta', datos:{ conversacion:'c1', como, nota:'n', regreso_at:'2027-01-05T13:00:00Z' } });
  assert.match(pintaTarjeta(p('espera'), esc), /Vuelve el martes, 5 de enero, o antes/); assert.match(pintaTarjeta(p('cerrar'), esc), /Vuelve solo si el cliente escribe/);
});

const AHORA = Date.parse('2026-12-22T22:30:00-04:00');   // ya es 23 en UTC
const buzon = convs => pendientesDelBuzon(convs, { ahora:AHORA, ignorada:c => !!c.ignored_at, porConfirmar:() => false, vencida:() => false });
test('una fecha apartada de hoy en adelante sale aunque esté «Atendido»; pasada, confirmada, pagada o cancelada, no', () => {
  const c = { id:'a', session_status:'por_confirmar', reservation_status:'fecha_tentativa', tentative_date:'2026-12-24T18:00:00.000Z', atendido_at:'2026-12-22T20:00:00Z', lifecycle_stage:'perdido' };
  const [f] = buzon([c]);
  assert.equal(f.razones[0].tipo, 'fecha'); assert.match(f.razones[0].texto, /^Por confirmar: jueves, 24 de diciembre, 2:00/);
  assert.equal(buzon([{ ...c, tentative_date:'2026-12-22' }]).length, 1, 'hoy todavía cuenta');
  assert.doesNotMatch(buzon([{ ...c, tentative_date:'2026-12-23' }])[0].razones[0].texto, /:\d\d/, 'sin hora no se inventa una');
  assert.match(buzon([{ ...c, tentative_date:'2026-12-23' }])[0].razones[0].texto, /miércoles, 23/);
  for (const x of [{ tentative_date:'2026-12-21' }, { tentative_date:'' }, { session_status:'confirmada' }, { session_status:'cancelada' }, { session_status:'asistio' }, { session_status:'no_asistio' }, { reservation_status:'cancelado' }, { reservation_status:'abonado' }, { merged_into:'z' }, { ignored_at:'2026-12-01T00:00:00Z' }])
    assert.deepEqual(buzon([{ ...c, ...x }]), [], JSON.stringify(x));
  const enAgenda = { id:'b', scheduled_at:'2026-12-26T15:00:00Z', session_status:'por_confirmar' };
  assert.ok(fechaApartada(enAgenda, AHORA)); assert.equal(fechaApartada({ ...enAgenda, session_status:'confirmada' }, AHORA), 0); assert.equal(fechaApartada(null, AHORA), 0);
});
test('las fechas van juntas, la más cercana primero, y antes que los seguimientos', () => {
  const c = (id, dia) => ({ id, session_status:'por_confirmar', tentative_date:dia });
  assert.deepEqual(buzon([{ id:'s', follow_up_at:'2026-12-22T20:00:00Z' }, c('lejos', '2026-12-30'), c('cerca', '2026-12-23')]).map(x => x.id), ['cerca', 'lejos', 's']);
});
test('en «Hoy» el grupo sale solo si el servidor lo manda y no cambia el contador', () => {
  const pinta = apartados => pintaResumen({ resumen:{ contador:4, bandejas:{}, apartados, relleno:{ completo:true } }, bandeja:'por_confirmar', ocultas:[], listas:{} }, esc);
  assert.match(pinta({ con_cita:5, por_confirmar:2 }), /data-cola-bandeja="por_confirmar"[^>]*>Fechas por confirmar <b>2</); assert.match(pinta({ con_cita:5, por_confirmar:2 }), /También están en «Con cita»/);
  assert.match(pinta({ con_cita:5, por_confirmar:0 }), /Fechas por confirmar <b>0</);
  assert.doesNotMatch(pinta({ con_cita:5 }), /data-cola-bandeja="por_confirmar"/);
});

test('tras marcar o deshacer se releen las fichas que no llegan solas, con la otra línea de la persona, y una sola vez', async () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), trozo = html.slice(html.indexOf('const ATENDIDOS_VISTOS'), html.indexOf('function aplicaPendientesCrmWeb'));
  const ficha = (id, wa_phone, extra) => ({ id, exists:() => true, data:() => ({ wa_phone, ...extra }) });
  const roster = { uid:'u', recientes:new Set(['c2']), rows:new Map([ficha('c1', '1'), ficha('c1b', '1'), ficha('c2', '2'), ficha('c3', '3')].map(f => [f.id, f])) }, leidas = [];
  let pintadas = 0;
  const { porReleer, relee } = new Function('auth', 'rosterCrmWeb', 'getDoc', 'doc', 'db', 'aplicaPadronCrmWeb', 'convsDesdeServidor', trozo + 'return { porReleer:atendidosPorReleer, relee:releeFichasCrmWeb };')(
    { currentUser:{ uid:'u' } }, roster, async id => { leidas.push(id); return ficha(id, '1', { atendido_at:'ya' }); }, (_, c, id) => id, null, () => { pintadas++; }, true);
  assert.deepEqual(porReleer([marcada({}, { id:'vieja' })]), [], 'lo que ya estaba al entrar no se relee');
  const ids = porReleer([marcada({}, { id:'vieja' }), marcada()]);
  assert.deepEqual(ids, ['c1', 'c2']); assert.deepEqual(porReleer([marcada()]), []);
  await relee(ids);
  assert.deepEqual(leidas, ['c1', 'c1b']); assert.equal(roster.rows.get('c1b').data().atendido_at, 'ya'); assert.equal(pintadas, 1);
  assert.deepEqual(porReleer([marcada({ deshecho_at:'2026-12-22T14:06:00Z', devueltos:[CHATS[1]] })]), ['c2']);
});

const bot = (relevo, extra) => ({ ok:true, puedeCambiar:true, nube:{ relevo }, lineas:{ oficial:{ numero:'1', modo:'off', relevo }, web:{ numero:'2', modo:'off', relevo } }, ...extra });
const puestos = html => [...html.matchAll(/data-relevo="(\w+)"[^>]*aria-pressed="true"/g)].map(x => x[1]);
test('la atención por turnos se ve apagada de fábrica, y sin el dato no se puede tocar', () => {
  assert.deepEqual(puestos(pintaRelevo(bot('off'), esc)), ['off', 'off']); assert.doesNotMatch(pintaRelevo(bot('off'), esc), / disabled/);
  for (const b of [bot(undefined), bot('raro')]) { const html = pintaRelevo(b, esc); assert.deepEqual(puestos(html), ['off', 'off']); assert.equal(html.match(/ disabled/g).length, 6); assert.match(html, /todavía no la tiene/); }
  assert.equal(pintaRelevo(bot('off', { puedeCambiar:false }), esc).match(/ disabled/g).length, 6);
  assert.match(pintaRelevo(bot('sombra'), esc), /no envía nada\. Ahora no hace nada: el bot de esta línea está apagado/);
  assert.equal(pintaRelevo(bot('active', { nube:{ relevo:'off' } }), esc).match(/Cloudflare/g).length, 1, 'solo la línea oficial vive allá');
});
test('el presupuesto dice cada parte, lo prestado y cuándo vuelve', () => {
  const b = (nombre, extra) => ({ nombre, topeMes:18, gastadoMes:3.1, gastadoHoy:.2, cupoHoy:.6, libre:.4, vuelve:'manana', ...extra });
  const html = pintaPresupuesto({ usdMes:4, topeUsd:50, bolsas:{ clientes:b('Clientes <b>'), dueno:b('Dueño', { libre:1.4 }), manana:b('Mañana', { libre:0 }), marketing:b('Marketing', { libre:0, vuelve:'mes' }) } }, esc);
  assert.match(html, /Clientes &lt;b&gt;/); assert.match(html, /US\$3\.10 de US\$18\.00 al mes/); assert.match(html, /US\$4\.00 de US\$50\.00 al mes/);
  assert.match(html, /gastó US\$0\.20 y puede gastar US\$0\.40 más\./); assert.match(html, /US\$1\.40 más, contando lo que le prestan/); assert.match(html, /Claude vuelve mañana/); assert.match(html, /hasta el día 1/);
  assert.equal(pintaPresupuesto(null, esc), ''); assert.match(pintaPresupuesto({ error:'<x>' }, esc), /&lt;x&gt;[\s\S]*data-cf-gasto-otra/); assert.doesNotMatch(pintaPresupuesto({ bolsas:{ a:{} } }, esc), /NaN|undefined US/);
});

// ---- Los clics, con los módulos reales en un Chrome sin ventana y un servidor de mentira ----
const CHROME = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(r => r && existsSync(r));
const opciones = { skip:CHROME ? false : 'No hay Chrome en este equipo.' };
async function pulsa(createAsistente, createConfigView, d) {
  const espera = () => new Promise(r => setTimeout(r, 30)), pedidos = [], avisos = [], preguntas = [], v = {};
  const escribe = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
  const respuestas = { atendidos:d.marcado, deshace:d.deshecho, status:d.listado };
  let falla = false;
  const llama = async c => {
    pedidos.push(c); await espera();
    if (c.action === 'crmEmpleado' && c.operation === 'gasto') return d.gasto;
    if (c.action === 'crmEmpleado') return falla && c.operation === 'atendidos' ? { ok:false, status:409, error:'Esos chats ya se marcaron.' } : respuestas[c.operation];
    if (c.operation === 'relevo') return { ...d.bot, lineas:{ ...d.bot.lineas, [c.linea]:{ ...d.bot.lineas[c.linea], relevo:c.relevo } } };
    return c.action === 'crmBot' ? d.bot : { ok:false };
  };
  const confirma = async t => { preguntas.push(t); return false; }, avisa = (a, b) => avisos.push([a, b]);
  const caja = document.querySelector('#atnCharla');
  const a = createAsistente({ esc:escribe, llama, avisa, confirma, abreChat() {}, alCambiar:r => a.recibe(r) });
  a.monta(caja); a.recibe(d.listado); a.abre(true); await espera(); await espera(); pedidos.length = 0;
  const boton = s => caja.querySelector(s);
  boton('[data-asi-atendidos]').click(); boton('[data-asi-atendidos]').click(); await espera(); await espera();
  v.marca = pedidos.splice(0); v.focoDeshacer = document.activeElement === boton('[data-emp-deshace]'); v.quedaBoton = !!boton('[data-asi-atendidos]');
  boton('[data-emp-deshace]').click(); await espera(); await espera();
  v.deshace = pedidos.splice(0); v.vuelve = !!boton('[data-asi-atendidos]'); v.focoVuelve = document.activeElement === boton('[data-asi-atendidos]');
  falla = true; boton('[data-asi-atendidos]').click(); await espera(); await espera(); await espera();
  v.trasFallo = pedidos.splice(0).map(p => p.operation); v.avisos = avisos.splice(0); v.preguntas = preguntas.splice(0);

  const hueco = (id, html) => { const n = document.createElement('div'); n.innerHTML = html; document.querySelector('#lienzo').append(n); return n; }, nada = () => {};
  createConfigView({ esc:escribe, llama, avisa, confirma, hueco, etiquetasElegidas:() => [], etiquetasContadas:() => [], ignoradosHtml:() => '', cableaIgnorados:nada, pintaUsuarios:nada, pintaAvisos:nada, aplica:nada, negocio:() => ({}), ir:nada })();
  await espera(); await espera(); await espera(); await espera(); pedidos.length = 0;
  const lienzo = document.querySelector('#lienzo');
  v.presupuesto = /Clientes ficticios/.test(lienzo.querySelector('[data-cf-gasto]').textContent);
  lienzo.querySelector('[data-relevo-linea=web][data-relevo=sombra]').click(); await espera(); await espera();
  v.sombra = pedidos.splice(0); v.puesto = lienzo.querySelector('[data-relevo-linea=web][aria-pressed=true]').dataset.relevo; v.sinPreguntar = !preguntas.length;
  lienzo.querySelector('[data-relevo-linea=oficial][data-relevo=active]').click(); await espera(); await espera();
  v.encender = { pedidos:pedidos.splice(0), pregunta:preguntas[0] };
  document.querySelector('#medidas').textContent = JSON.stringify(v);
}
let v;
before(async () => {
  if (!CHROME) return;
  const d = { listado:datos({ turnos:[turno(LISTA, { ofrece })] }), marcado:datos({ turnos:[turno(LISTA)], propuestas:[marcada({}, { resultado:'2 chats marcados como atendidos.' })] }),
    deshecho:datos({ turnos:[turno(LISTA, { ofrece })], propuestas:[marcada({ se_puede_deshacer:false, deshecho_at:'2026-12-22T14:06:00Z' }, { resultado:'Deshecho: Berta.' })] }),
    bot:bot('off'), gasto:{ ok:true, usdMes:1, topeUsd:50, bolsas:{ clientes:{ nombre:'Clientes ficticios', topeMes:18, gastadoMes:1, gastadoHoy:0, cupoHoy:.6, libre:.6, vuelve:'manana' } } } };
  const pagina = '<!doctype html><meta charset="utf-8"><body><div id="atnCharla"></div><div id="lienzo"></div><pre id="medidas" hidden></pre><script type="module">import { createAsistente } from "/asistente-view.mjs"; import { createConfigView } from "/config-view.mjs";'
    + 'try { await (' + pulsa + ')(createAsistente, createConfigView, ' + JSON.stringify(d).replace(/</g, '\\u003c') + '); } catch (e) { document.querySelector("#medidas").textContent = JSON.stringify({ error:String(e.stack) }); }</script>';
  const servidor = createServer((q, r) => {
    const ruta = q.url.split('?')[0], archivo = new URL('../' + basename(ruta), import.meta.url);
    if (ruta === '/') return r.setHeader('content-type', 'text/html').end(pagina);
    if (!/^\/[\w-]+\.mjs$/.test(ruta) || !existsSync(archivo)) return r.writeHead(404).end();
    r.setHeader('content-type', 'text/javascript').end(readFileSync(archivo));
  });
  await new Promise(listo => servidor.listen(0, '127.0.0.1', listo));
  const perfil = mkdtempSync(join(tmpdir(), 'criterio-v561-'));
  try {
    const salida = await new Promise((si, no) => execFile(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions', '--disable-background-networking', '--user-data-dir=' + perfil, '--virtual-time-budget=5000', '--dump-dom', 'http://127.0.0.1:' + servidor.address().port + '/'],
      { timeout:40000, maxBuffer:32 * 1024 * 1024 }, (error, texto) => error ? no(error) : si(texto)));
    v = JSON.parse(salida.match(/<pre id="medidas"[^>]*>([^<]*)<\/pre>/)[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
    assert.equal(v.error, undefined);
  } finally {
    servidor.closeAllConnections(); servidor.close();
    try { rmSync(perfil, { recursive:true, force:true, maxRetries:10, retryDelay:200 }); } catch { /* Chrome puede tardar en soltar su perfil temporal. */ }
  }
});
test('un solo toque marca, sin preguntar y sin repetirse, y «Deshacer» devuelve el botón', opciones, () => {
  assert.deepEqual(v.marca, [{ action:'crmEmpleado', operation:'atendidos', turno:LISTA, ids:['c1', 'c2'] }]);
  assert.deepEqual(v.preguntas, []); assert.equal(v.quedaBoton, false); assert.equal(v.focoDeshacer, true);
  assert.deepEqual(v.deshace, [{ action:'crmEmpleado', operation:'deshace', id:HECHA }]); assert.equal(v.vuelve, true); assert.equal(v.focoVuelve, true);
  assert.deepEqual(v.avisos[0], ['Listo', '2 chats marcados como atendidos.']);
});
test('si el servidor dice que ya no se puede, se avisa y se vuelve a preguntar', opciones, () => {
  assert.deepEqual(v.trasFallo, ['atendidos', 'status']); assert.deepEqual(v.avisos.at(-1), ['No se pudo completar', 'Esos chats ya se marcaron.']);
});
test('el interruptor manda solo sus claves, nunca el modo de la línea, y encender se confirma', opciones, () => {
  assert.deepEqual(v.sombra, [{ action:'crmBot', operation:'relevo', linea:'web', relevo:'sombra' }]); assert.equal(v.puesto, 'sombra'); assert.equal(v.sinPreguntar, true);
  assert.deepEqual(v.encender.pedidos, []); assert.match(v.encender.pregunta, /clientes reales por WhatsApp oficial\. Ahora esa línea está apagada/); assert.equal(v.presupuesto, true);
});
