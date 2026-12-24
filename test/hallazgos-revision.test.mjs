// Hallazgos de la revisión: cada botón dice lo que pasa y nada se da por hecho. Datos inventados y sin red.
// Ejecutar con NODE_PATH apuntando a una instalación de linkedom.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createRequire } from 'node:module';
import { createSesiones, pintaFilas, pintaFicha } from '../sesiones-trabajo-view.mjs';
import * as redes from '../sesiones-redes-view.mjs';
import { confirmaPropuesta } from '../empleado-view.mjs';

const { parseHTML } = createRequire(import.meta.url)('linkedom');
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
const vuelta = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };
const plano = x => JSON.parse(JSON.stringify(x));
const pages = ['index.html', 'v2.html'];
const read = n => readFileSync(new URL('../' + n, import.meta.url), 'utf8');
const trozo = (s, desde, hasta) => { const a = s.indexOf(desde), b = s.indexOf(hasta, a); assert.ok(a >= 0 && b > a, desde); return s.slice(a, b); };
const dudosas = [{ ok:false, red:true }, { ok:false, tiempo:true }, { ok:false, incompleta:true }, { ok:false, status:502, error:'error 502' }];
const fila = (id, extra) => ({ id, fuente:'estados', titulo:'Fila ' + id, estado:'espera', dice:'Espera su aprobación', at:'2026-12-24T12:00:00Z', foto:false, ...extra });

async function monta(t, filas) {
  t.mock.timers.enable({ apis:['setTimeout', 'setInterval'] });
  const { document, window } = parseHTML('<html><body><div id="x"></div></body></html>'), raiz = document.getElementById('x');
  globalThis.document = document; globalThis.matchMedia = () => ({ matches:false });
  const pedidos = [], avisos = [], dicho = [];
  const llama = c => new Promise(resolve => {
    if (c.operation === 'sesiones') return resolve({ ok:true, dias:14, usdMes:0, topeUsd:12, fuentes:[{ clave:'estados', nombre:'Estados', leida:true, cuentas:{ espera:filas.length } }], sesiones:filas });
    pedidos.push({ c, resolve });
  });
  const responde = async (que, r) => { const p = pedidos.find(x => !x.hecho && x.c.operation === que); assert.ok(p, 'no hay pedido de ' + que); p.hecho = true; p.resolve(r); await vuelta(); };
  const vista = createSesiones({ esc, llama, avisa:(...a) => avisos.push(a), confirma:async x => { dicho.push(x); return true; }, abreChat() {}, irA() {}, visible:() => false, sinServidor() {} });
  vista.monta(raiz); await vista.carga(); await vuelta();
  const pulsa = async sel => { const b = raiz.querySelector(sel); assert.ok(b, 'no está ' + sel); b.dispatchEvent(new window.Event('click', { bubbles:true })); await vuelta(); };
  t.after(() => { delete globalThis.document; delete globalThis.matchMedia; });
  return { pulsa, abre:id => pulsa('.trb-filas [data-trb-abre="' + id + '"]'), responde, avisos, dicho };
}
const fichaCarrusel = estado => ({ ok:true, carrusel:{ estado, laminas:3, estilos:[], notas:[] } });

test('aprobar un carrusel pide confirmación con su nombre y avisa que puede salir ya en Facebook', async t => {
  const m = await monta(t, [fila('carruseles:c1', { fuente:'carruseles', titulo:'Carrusel de Ana Prueba · XV', foto:true })]);
  await m.abre('carruseles:c1'); await m.responde('carrusel', fichaCarrusel('permiso'));
  await m.pulsa('[data-sr="carrusel_aprueba"]');
  assert.match(m.dicho[0] || '', /Carrusel de Ana Prueba · XV[\s\S]*puede salir ya en Facebook/);
  await m.responde('carrusel_aprueba', { ok:false, red:true, error:'Failed to fetch' });
  assert.equal(m.avisos.at(-1).join(' '), 'Sin confirmación Mire la cuenta antes de repetir.');
});

test('en Redes, aprobar y publicar sin música nombran el carrusel y no dan por fallido lo dudoso', async () => {
  for (const [op, estado, dice] of [['carrusel_aprueba', 'permiso', /carrusel de Ana Prueba[\s\S]*Facebook/i], ['carrusel_sin_musica', 'a_mano', /carrusel de Ana Prueba[\s\S]*sin canción/i]]) {
    for (const r of dudosas) {
      const dicho = [], avisos = [], pedidos = []; let acepta = false;
      const c = redes.creaSesiones({ llama:async x => { pedidos.push(x.operation); return x.operation === 'carrusel' ? fichaCarrusel(estado) : r; }, avisa:(...a) => avisos.push(a), confirma:async x => { dicho.push(x); return acepta; }, esc, repinta() {} });
      const s = { id:'c1', cliente:'Ana Prueba' }, b = () => ({ disabled:false, textContent:'', closest:() => null });
      await c.carrusel(b(), s, 'carrusel');
      await c.carrusel(b(), s, op); assert.match(dicho[0] || '', dice); assert.equal(pedidos.includes(op), false, 'sin permiso no se manda');
      acepta = true; await c.carrusel(b(), s, op);
      assert.deepEqual(avisos.at(-1), ['Sin confirmación', 'Mire la cuenta antes de repetir.']);
    }
  }
});

test('al aprobar una propuesta se dice su resultado real, nunca «hecho»', async t => {
  const id = '00000000-0000-4000-8000-000000000001', P = 'propuesta:' + id;
  const m = await monta(t, [fila(P)]);
  await m.abre(P);
  const ficha = { ok:true, id:P, propuesta:{ id, tipo:'publicacion', titulo:'Idea', datos:{ canal:'instagram', texto:'x' }, estado:'propuesta' }, decide:true };
  await m.responde('sesion_ficha', ficha);
  await m.pulsa('[data-emp-decide="si"]');
  await m.responde('decide', { ok:true, propuestas:[{ id, estado:'hecha', resultado:'El flyer quedó en el Planificador por aprobar.' }] });
  assert.deepEqual(m.avisos.at(-1), ['Aprobado', 'El flyer quedó en el Planificador por aprobar.']);
  await m.pulsa('[data-emp-decide="si"]'); await m.responde('decide', { ok:true });
  assert.deepEqual(m.avisos.at(-1), ['Aprobado', 'Mire abajo cómo va.']);
});

test('una aprobada de Instagram que no sale sola no dice «Sale»', () => {
  const s = fila('planificador:a', { fuente:'planificador', estado:'programada', dice:'Aprobada', cuando:'2026-12-26T22:00:00Z' });
  const datos = { fuentes:[{ clave:'planificador', nombre:'Planificador', leida:true, cuentas:{ programada:1 } }], sesiones:[s] };
  const lista = x => pintaFilas({ ...datos, sesiones:[x] }, { estado:'', fuente:'' }, '', esc), ficha = x => pintaFicha(x, null, esc);
  assert.match(lista(s), /Aprobada, falta publicarla/); assert.doesNotMatch(lista(s), /sale /);
  assert.match(ficha(s), /Aprobada, falta publicarla[\s\S]*Está para el/); assert.doesNotMatch(ficha(s), /Sale el/);
  for (const dice of ['Lista para salir', 'En cola']) { assert.doesNotMatch(lista({ ...s, dice }), /sale /); assert.doesNotMatch(ficha({ ...s, dice }), /Sale el/); }
  assert.match(lista({ ...s, sola:true }), /sale /); assert.match(ficha({ ...s, sola:true }), /Sale el/);
});

test('la confirmación de publicar una pieza la nombra, con su fecha y hora', async () => {
  const dicho = [];
  await confirmaPropuesta({ tipo:'pieza', titulo:'Publicar en Instagram: Sus quince', datos:{ accion:'publicar', canal:'instagram', formato:'imagen', titular:'Sus quince', fecha:'2026-12-26', hora:'18:00', texto:'Reserve' } }, '', {}, { avisa() {}, confirma:async x => { dicho.push(x); return true; } });
  assert.match(dicho[0], /«Sus quince» · 2026-12-26 18:00[\s\S]*Reserve/);
});

for (const page of pages) {
  const s = read(page);
  test(page + ': «Ya pasaron» no incluye lo que salió o va en camino, y lo incierto sigue en atención', () => {
    const c = {}; runInNewContext(trozo(s, 'const EN_CURSO_V528', '\nfunction botonesPublicarV528') + trozo(s, 'function separaPasadasV575', 'function pasadasHtmlV575') + ';globalThis.f=separaPasadasV575', c);
    const g = (id, k, ...estados) => ({ id, k, fecha:'2026-12-20', hora:'10:00', piezas:estados.map(estado => ({ estado })) });
    const r = c.f([g('pub-apr', 'programada', 'publicada', 'aprobada'), g('pub-pro', 'pendiente', 'publicada', 'propuesta'), g('inc-pro', 'incierta', 'sin_confirmar', 'propuesta'),
      g('env-apr', 'incierta', 'enviada', 'aprobada'), g('cola-apr', 'procesando', 'encola', 'aprobada'), g('fall-pub', 'error', 'fallida', 'publicada'), g('sola', 'programada', 'aprobada', 'vencida')], '2026-12-24');
    assert.deepEqual(plano(r.pasadas.map(x => x.id)), ['sola']);
    assert.deepEqual(plano(r.decidir.map(x => x.id)), ['pub-pro'], 'lo incierto va a atención, no a decidir');
  });

  test(page + ': publicar, aprobar y descartar sin respuesta clara no dicen que falló', async () => {
    const SIN = ['Sin confirmación', 'Mire la cuenta antes de repetir.'];
    for (const mala of dudosas) {
      const avisos = [];
      const c = { dudoso:redes.dudoso, SIN_CONFIRMAR:redes.SIN_CONFIRMAR, avisa:(...a) => avisos.push(a), confirmaAqui:async () => true, llama:async () => mala, pluralV528:() => '', cargaContenido() {},
        RED_V528:{ instagram:'Instagram' }, PIEZAS_V528:new Map([['a', { id:'a', canal:'instagram', estado:'propuesta' }], ['b', { id:'b', canal:'instagram', estado:'aprobada' }]]), cualPiezaV575:() => 'x', tieneBorradorPublicacionV250:() => false, refrescaTrasPublicarV528() {}, String };
      runInNewContext(trozo(s, 'function avisoPublicacionInmediataV308', '\n// Cada composición') + trozo(s, 'async function publicaRedV528(b){', 'function refrescaTrasPublicarV528(')
        + trozo(s, 'async function clicResumenV528(b){', '// ── Campañas: atajos') + ';globalThis.a={publicaRedV528,clicResumenV528,avisoPublicacionInmediataV308}', c);
      for (const id of ['a', 'b']) await c.a.publicaRedV528({ dataset:{ pub528:id }, querySelector:() => null });
      for (const r528 of ['aprueba', 'descarta']) await c.a.clicResumenV528({ dataset:{ r528, ids:'a' } });
      assert.deepEqual(plano(avisos), [SIN, SIN, SIN, SIN]);
      assert.deepEqual(plano(c.a.avisoPublicacionInmediataV308(mala)), SIN);
      assert.deepEqual(plano(c.a.avisoPublicacionInmediataV308({ ok:false, error:'Falta una foto.' })), ['No se pudo publicar', 'Falta una foto.']);
    }
    assert.match(s, /import \{ creaSesiones, dudoso, SIN_CONFIRMAR \} from '\.\/sesiones-redes-view\.mjs/);
  });

  test(page + ': si los grupos no se leen, se dice y «Reintentar» los pide otra vez', async t => {
    const { document, window } = parseHTML('<html><body><div id="c"></div></body></html>'), cuerpo = document.getElementById('c');
    const respuestas = [{ ok:false, tiempo:true, error:'signal timed out' }, { ok:false, error:'<b>sin base</b>' }, { ok:true, grupos:[{ id:'g', nombre:'Grupo de prueba' }] }];
    const c = { CONT:{ items:[], tab:'paquete', activos:[], propias:[] }, $:() => cuerpo, guardaMesContenidoV294() {}, periodoListaContenido:() => ({ desde:'a', hasta:'b' }), claveTareaContenido:() => 'yo',
      llama:async x => x.action === 'contenidoGrupos' ? respuestas.shift() : { ok:true, items:[] }, esc, MINIS_CONTENIDO:{ vigila() {}, prepara:l => l }, revisionContenidoEnlace() {},
      piezasPautaNavidad:() => [], ROL_ACTUAL:'agent', CRM_WEB_RECUPERADO:false, cotzCuando:String, contDia:String };
    runInNewContext('const pintaContenido=()=>pintaPaquete($("c"));' + trozo(s, 'function pintaPaquete(cuerpo){', 'function pintaFechasNicho(') + trozo(s, 'async function cargaContenido(){', 'function cambiaTabContenido(')
      + trozo(s, 'async function clicResumenV528(b){', '// ── Campañas: atajos') + trozo(s, 'async function clicContenido(ev){', "  if (CONT.tab === 'banco'") + '}\n;globalThis.a={cargaContenido,clicContenido}', c);
    cuerpo.addEventListener('click', ev => { void c.a.clicContenido(ev); });
    await c.a.cargaContenido();
    assert.match(cuerpo.textContent, /tardó demasiado/); assert.doesNotMatch(cuerpo.textContent, /signal timed out/);
    await c.a.cargaContenido();
    assert.doesNotMatch(cuerpo.innerHTML, /Todavía no has agregado grupos/); assert.equal(cuerpo.querySelector('[role="alert"] b'), null, 'el motivo va escapado');
    assert.match(cuerpo.textContent, /No se pudieron leer sus grupos/);
    cuerpo.querySelector('[role="alert"] button').dispatchEvent(new window.Event('click', { bubbles:true })); await vuelta();
    assert.match(cuerpo.textContent, /Grupo de prueba/); assert.equal(cuerpo.querySelector('[role="alert"]'), null);
  });
}
