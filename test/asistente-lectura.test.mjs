// Lo que se lee en el asistente no se mueve solo. Usa el módulo y los estilos reales en un Chrome sin ventana, con perfil propio y datos ficticios.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

const CHROME = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(r => r && existsSync(r));
const opciones = { skip:CHROME ? false : 'No hay Chrome en este equipo.' };
const archivo = nombre => readFileSync(new URL('../' + nombre, import.meta.url), 'utf8');

// Corre dentro de la página; deja sus medidas escritas en el documento.
function mide(createAsistente) {
  const $ = s => document.querySelector(s), medidas = {};
  const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
  const pasos = n => Array.from({ length:n }, (_, i) => ({ id:i, quien:'Ventas', texto:'Paso ' + i, detalle:'d', estado:'listo', inicio:Date.now() - 9000, fin:Date.now() - 1000 }));
  const estado = n => ({ ok:true, conClaude:true, conEquipo:true, trabajando:true, usdMes:1, topeUsd:12, plan:[], actividad:pasos(n),
    turnos:[{ id:'t1', encargo:'Encargo', informe:'', estado:'trabajando', inicio:new Date().toISOString(), fin:null, plan:[], actividad:[] }],
    propuestas:[1, 2, 3].map(i => ({ id:'m' + i, tipo:'mensaje', estado:'propuesta', titulo:'Mensaje ' + i, motivo:'x', datos:{ texto:'Hola ' + i, linea:'web', conversacion:'c' } })) });
  const a = createAsistente({ esc, llama:async () => ({ ok:false }), avisa() {}, confirma:async () => false, abreChat() {}, alCambiar() {} });
  a.monta($('#atnCharla')); a.recibe(estado(8)); a.abre(true);
  const c = $('.asi-cuerpo'), bloque = clave => $('[data-asi-bloque="' + clave + '"]'), linea = () => $('[data-asi-abre]');
  const y = () => $('[data-emp-id=m2]').getBoundingClientRect().top;
  const crece = () => { const antes = y(); a.recibe(estado(12)); const movio = Math.round(y() - antes); a.recibe(estado(8)); return movio; };
  const asomaProceso = () => { const n = bloque('proceso:t1'); c.scrollTop = n.offsetTop + n.offsetHeight - 30; };

  linea().focus(); c.scrollTop = bloque('propuesta:m2').offsetTop - 20;
  medidas.focoFuera = crece();
  linea().focus({ preventScroll:true }); asomaProceso();
  medidas.focoEnLineaPegada = crece();
  document.activeElement.blur(); asomaProceso();
  medidas.sinFoco = crece();
  c.scrollTop = bloque('proceso:t1').offsetTop - 12;
  const arriba = linea().getBoundingClientRect().top; a.recibe(estado(12));
  medidas.lineaALaVista = Math.round(linea().getBoundingClientRect().top - arriba);

  a.recibe(estado(60)); c.scrollTop = 900; linea().focus({ preventScroll:true }); linea().click();
  const caja = c.getBoundingClientRect(), l = linea().getBoundingClientRect();
  medidas.plegada = { abierta:linea().getAttribute('aria-expanded'), seVe:l.top >= caja.top && l.bottom <= caja.bottom, conFoco:document.activeElement === linea() };

  const sitio = () => [getComputedStyle($('#atnBoton')).position, getComputedStyle($('#atnLista')).top], vista = $('#vista-conversations');
  medidas.conFicha = sitio();
  vista.classList.remove('on'); $('#vista-hoy').classList.add('on');
  medidas.otraPantalla = sitio();
  $('#medidas').textContent = JSON.stringify(medidas);
}

// Corre en ancho de teléfono: con la lista abierta, qué queda encima en el centro de cada diálogo y del aviso.
function tapa() {
  const $ = s => document.querySelector(s);
  const encima = caja => { const r = caja.getBoundingClientRect(), n = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return caja.contains(n); };
  const lista = encima($('#atnLista'));
  $('#aviso').className = 'on'; $('#aviso').style.cssText = 'transition:none;pointer-events:auto'; $('#aviso').textContent = 'No se pudo confirmar';
  const aviso = encima($('#aviso')); $('#aviso').className = '';
  $('#dialogo').classList.add('on'); const ventana = encima($('#dialogo .caja'));
  $('#dialogo').style.zIndex = '1000'; const confirmacion = encima($('#dialogo .caja'));
  $('#medidas').textContent = JSON.stringify({ lista, aviso, ventana, confirmacion });
}

let medidas, telefono;
before(async () => {
  if (!CHROME) return;
  const css = [...archivo('index.html').matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1]).join('\n') + archivo('bot-view.css');
  const movil = '<!doctype html><meta charset="utf-8"><style>' + css + archivo('crm-rediseno.css') + '</style><body><div class="atn-lista" id="atnLista"></div><div id="aviso"></div><div class="modal" id="dialogo"><div class="caja">¿Confirmar?</div></div><pre id="medidas" hidden></pre>'
    + '<script type="module">try { (' + tapa + ')(); } catch (e) { document.querySelector("#medidas").textContent = JSON.stringify({ error:e.message }); }</script>';
  const pagina = '<!doctype html><meta charset="utf-8"><style>' + css + '</style><body class="con-buzon"><div id="app" class="on"><div class="vista on" id="vista-conversations"><aside class="ficha on" id="ficha"></aside></div><div class="vista" id="vista-hoy"></div></div>'
    + '<button class="atn-boton" id="atnBoton"></button><div class="atn-lista con-charla" id="atnLista"><div class="atn-cab"><b>Asistente</b></div><div id="atnCharla"></div></div><pre id="medidas" hidden></pre>'
    + '<script type="module">import { createAsistente } from "/asistente-view.mjs"; try { (' + mide + ')(createAsistente); } catch (e) { document.querySelector("#medidas").textContent = JSON.stringify({ error:e.message }); }</script>';
  const servidor = createServer((q, r) => {
    const ruta = q.url.split('?')[0], nombre = basename(ruta);
    if (ruta === '/') return r.setHeader('content-type', 'text/html').end(pagina);
    if (ruta === '/movil') return r.setHeader('content-type', 'text/html').end(movil);
    if (!/^[\w-]+\.mjs$/.test(nombre) || !existsSync(new URL('../' + nombre, import.meta.url))) return r.writeHead(404).end();
    r.setHeader('content-type', 'text/javascript').end(archivo(nombre));
  });
  await new Promise(listo => servidor.listen(0, '127.0.0.1', listo));
  const perfil = mkdtempSync(join(tmpdir(), 'asistente-lectura-'));
  try {
    const vuelca = async (ruta, ventana) => {
      return new Promise((si, no) => execFile(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions', '--disable-background-networking', '--user-data-dir=' + perfil, '--window-size=' + ventana, '--dump-dom', 'http://127.0.0.1:' + servidor.address().port + ruta],
      { timeout:40000, maxBuffer:32 * 1024 * 1024 }, (error, texto) => error ? no(error) : si(texto)));
    };
    const lee = salida => JSON.parse(salida.match(/<pre id="medidas"[^>]*>([^<]*)<\/pre>/)[1]);
    medidas = lee(await vuelca('/', '1366,768'));
    telefono = lee(await vuelca('/movil', '500,800'));
    assert.equal(medidas.error, undefined); assert.equal(telefono.error, undefined);
  } finally {
    servidor.closeAllConnections(); servidor.close();
    try { rmSync(perfil, { recursive:true, force:true, maxRetries:10, retryDelay:200 }); } catch { /* Chrome puede tardar en soltar su perfil temporal. */ }
  }
});

test('con el foco en la línea del trabajo, la tarjeta que se lee no se mueve al llegar pasos', opciones, () => {
  assert.equal(medidas.focoFuera, 0); assert.equal(medidas.focoEnLineaPegada, 0);
});
test('sin foco, si el trabajo solo asoma arriba, la tarjeta tampoco se mueve', opciones, () => {
  assert.equal(medidas.sinFoco, 0);
});
test('mirando el trabajo desde su inicio, la línea se queda en su sitio', opciones, () => {
  assert.equal(medidas.lineaALaVista, 0);
});
test('plegar los pasos desde la línea pegada arriba la deja a la vista y con el foco', opciones, () => {
  assert.deepEqual(medidas.plegada, { abierta:'false', seVe:true, conFoco:true });
});
// 29/12: el botón dejó de flotar porque tapaba tarjetas y «Añadir etiqueta»; vive en la cabecera y la lista sale siempre debajo de ella.
test('el botón no flota y la lista sale del mismo sitio, con ficha o sin ella', opciones, () => {
  assert.equal(medidas.conFicha[0], 'relative'); assert.match(medidas.conFicha[1], /^\d+px$/);
  assert.deepEqual(medidas.otraPantalla, medidas.conFicha);
});
// 29/12: la lista con z-index 9000 tapaba en el teléfono la confirmación, los avisos y las ventanas.
test('en el teléfono la lista del asistente no tapa avisos, ventanas ni la confirmación', opciones, () => {
  assert.deepEqual(telefono, { lista:true, aviso:true, ventana:true, confirmacion:true });
});
