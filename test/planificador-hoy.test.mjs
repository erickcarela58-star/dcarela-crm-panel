import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const lee = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const trozo = (s, desde, hasta) => { const a = s.indexOf(desde), b = s.indexOf(hasta, a); assert.ok(a >= 0 && b > a, desde); return s.slice(a, b); };
const plano = v => JSON.parse(JSON.stringify(v));
const espera = () => new Promise(r => setImmediate(r));

for (const pagina of ['index.html', 'v2.html']) {
  const s = lee(pagina);
  const titulos = trozo(s, 'function tituloPiezaV528(x)', 'function miniV528(');

  test(pagina + ': hoy y lo que viene primero, por hora; lo pasado sin publicar va aparte', () => {
    const c = { EN_CURSO_V528:['publicando', 'encola', 'enviada', 'sin_confirmar'] }; runInNewContext(trozo(s, 'function separaPasadasV575(', 'function pasadasHtmlV575(') + ';globalThis.f=separaPasadasV575', c);
    const g = (id, fecha, hora, estado) => ({ id, fecha, hora, piezas:[{ estado }] });
    const r = c.f([g('m', '2026-12-26', '17:00', 'propuesta'), g('v', '2026-12-02', '09:00', 'aprobada'), g('h', '2026-12-24', '18:30', 'propuesta'), g('p', '2026-12-10', '09:00', 'propuesta'), g('ok', '2026-12-01', '09:00', 'publicada')], '2026-12-24');
    assert.deepEqual(plano(r.decidir.map(x => x.id)), ['h', 'm']);
    assert.deepEqual(plano(r.pasadas.map(x => x.id)), ['p', 'v']);
  });

  test(pagina + ': sin titular, el nombre sale del texto y nunca es un objeto', () => {
    const c = { BANCO_CATS:{ xv:'Quinceañeras' }, contDia:f => f, contHora12:h => h }; runInNewContext(titulos + ';globalThis.t=tituloPiezaV528;globalThis.q=cualPiezaV575', c);
    assert.equal(c.t({ titular:{ l1:'' }, texto:'Trae las pijamas a juego. Nosotros ponemos el set completo' }), 'Trae las pijamas a juego. Nosotros ponemos el');
    assert.equal(c.t({ titular:{ l1:'' }, texto:'', categoria:'xv' }), 'Quinceañeras');
    assert.equal(c.q({ titular:{ l1:'La alegría' }, fecha:'2026-12-24', hora:'18:30' }), '«La alegría» · 2026-12-24 · 18:30');
  });

  test(pagina + ': una lectura colgada se corta y una publicación nunca', () => {
    const c = { AbortSignal:{ timeout:ms => ({ ms }) } }; runInNewContext(trozo(s, 'const LLAMADAS_LENTAS', 'const callFn') + ';globalThis.f=senalDeLlamada', c);
    for (const x of [{ action:'contenidoLista' }, { action:'contenidoGrupos', operation:'list' }, { action:'crmEmpleado', operation:'sesion_ficha' }]) assert.equal(c.f(x).ms, 25000);
    for (const x of [{ action:'contenidoPublica' }, { action:'contenidoAprueba' }, { action:'contenidoGrupos', operation:'publicado' }, { action:'crmEmpleado', operation:'decide' }]) assert.equal(c.f(x), undefined);
  });

  test(pagina + ': tras una lectura cortada se puede reintentar sin recargar la página', async () => {
    const cuerpo = { innerHTML:'' }, respuestas = [{ ok:false, tiempo:true, error:'signal timed out' }, { ok:true, items:[{ id:'a' }] }]; let pintadas = 0;
    const c = { CONT:{ items:[], tab:'resumen', activos:[] }, $:() => cuerpo, guardaMesContenidoV294() {}, periodoListaContenido:() => ({ desde:'2026-12-01', hasta:'2026-12-31' }), claveTareaContenido:() => 'yo',
      llama:async x => x.action === 'contenidoGrupos' ? { ok:true, grupos:[] } : respuestas.shift(), esc:String, MINIS_CONTENIDO:{ vigila() {}, prepara:l => l }, pintaContenido:() => { pintadas++; }, revisionContenidoEnlace() {} };
    runInNewContext(trozo(s, 'async function cargaContenido(){', 'function cambiaTabContenido(') + ';globalThis.f=cargaContenido', c);
    await c.f(); assert.match(cuerpo.innerHTML, /tardó demasiado[\s\S]*data-r528="recarga"/); assert.equal(c.CONT.cargando, false);
    await c.f(); assert.equal(pintadas, 1); assert.equal(c.CONT.items[0].id, 'a');
  });

  test(pagina + ': se publica la pieza que nombra la pregunta, aunque la lista cambie mientras tanto', async () => {
    const pedidos = [], preguntas = []; let responde;
    const c = { RED_V528:{ whatsapp_estado:'Estado de WhatsApp' }, BANCO_CATS:{}, contDia:f => f, contHora12:h => h, PIEZAS_V528:new Map([['a', { id:'a', canal:'whatsapp_estado', estado:'aprobada', titular:{ l1:'La de hoy' }, fecha:'2026-12-24', hora:'18:30' }]]),
      tieneBorradorPublicacionV250:() => false, confirmaAqui:t => { preguntas.push(t); return new Promise(r => { responde = r; }); }, llama:async x => { pedidos.push(x); return { ok:true }; }, avisa() {}, avisoPublicacionInmediataV308:() => ['ok'], refrescaTrasPublicarV528() {}, String };
    runInNewContext(titulos + trozo(s, 'async function publicaRedV528(b){', 'function refrescaTrasPublicarV528(') + ';globalThis.f=publicaRedV528', c);
    const b = { dataset:{ pub528:'a' }, querySelector:() => null }, va = c.f(b);
    b.dataset.pub528 = 'b'; c.PIEZAS_V528.set('a', { id:'a', titular:{ l1:'Otra' } });
    responde(true); await va; await espera();
    assert.match(preguntas[0], /«La de hoy» · 2026-12-24 · 18:30/);
    assert.deepEqual(plano(pedidos), [{ action:'contenidoPublica', id:'a' }]);
  });
}
