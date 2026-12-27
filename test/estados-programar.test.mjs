// Programar un Estado a mano, el visor que no se queda cargando y lo que dice el calendario. Datos inventados, sin red. Necesita linkedom en NODE_PATH.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { creaPublicador, cuandoRD } from '../estados-publica.mjs';
import { creaCalendarioEstados } from '../estados-calendario.mjs';
import Cola from '../estados-cola.js';

const { parseHTML } = createRequire(import.meta.url)('linkedom');
const pagina = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const tramo = (de, hasta) => { const a = pagina.indexOf(de), b = pagina.indexOf(hasta, a); assert.ok(a >= 0 && b > a, 'no se halló ' + de); return pagina.slice(a, b); };
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const espera = async () => { for (let i = 0; i < 40; i++) await null; };
const AHORA = Date.parse('2026-12-25T16:00:00Z');   // 12:00 del mediodía en República Dominicana

// ---- El visor ----
function visor({ fila, medios = {}, completo = async () => '' }) {
  const { document } = parseHTML('<html><body>' + ['stBarras', 'stQuienAv', 'stQuienN', 'stQuienT', 'stBorrar', 'stEscena', 'stPie'].map(i => '<div id="' + i + '"></div>').join('') + '</body></html>');
  const relojes = [], pedidas = [], arranques = [];
  const ST = { visor: { modo: 'mios', i: 0, gi: 0, grupos: [{ tel: '', lista: [fila] }] } };
  const $ = id => document.getElementById(id);
  const deps = { document, $, ST, esc, MEDIOS: new Map(), stActual: () => fila, stCierraVisor() {}, cancelAnimationFrame() {}, escuchaVistasEstados() {}, stAdelanta() {}, stVisto: () => true,
    stAvatarPropio: () => '', stAvatar: () => '', stNombre: () => '', stCuando: () => '', ROL_ACTUAL: 'admin', ST_PALETA: ['#000000'], ST_FUENTES: ['x'], ST_DURACION_MS: 6000, ST_ICO: {},
    stArranca: ms => arranques.push(ms), stPintaAbajo() {}, stMini: async () => '', llama: async () => ({}),
    setTimeout: (f, ms) => { relojes.push({ f, ms }); return relojes.length; }, clearTimeout: n => { if (relojes[n - 1]) relojes[n - 1].f = () => {}; },
    urlDeMedio: async id => { pedidas.push(id); return id in medios ? medios[id] : 'blob:' + id; },
    pideMedioCompleto: async id => { pedidas.push('completo ' + id); return completo(); } };
  const codigo = tramo('function stImgVisor(', '\n') + '\n' + tramo('// Sin archivo, el indicador', 'function stPintaAbajo(){');
  new Function(...Object.keys(deps), codigo + 'return stMuestra;')(...Object.values(deps))();
  return { document, pedidas, relojes, arranques, escena: $('stEscena') };
}
const mio = extra => ({ _id: 'p1', id: 'p1', kind: 'image', sent_at: '2026-12-25T10:00:00Z', foto_id: 'foto1', ...extra });

test('si la foto falla en un Estado «bajo demanda», se pide completo como con «Ver»', async () => {
  const p = visor({ fila: mio({ media_store: 'bajo_demanda' }), medios: { foto1: '' }, completo: async () => 'blob:completa' });
  await espera();
  assert.deepEqual(p.pedidas, ['foto1', 'completo p1']);
  assert.equal(p.escena.querySelector('img').getAttribute('src'), 'blob:completa');
  assert.equal(p.escena.querySelector('.cargando'), null);
});

test('el visor nunca se queda cargando: ni si falla, ni si el pedido no contesta', async () => {
  for (const opciones of [{ fila: mio({}), medios: { foto1: '' } }, { fila: mio({ media_store: 'bajo_demanda' }), medios: { foto1: '' } },
    { fila: mio({ foto_id: '', media_store: 'bajo_demanda' }) }, { fila: mio({ kind: 'video', media_store: 'bajo_demanda' }) }]) {
    const p = visor(opciones);
    await espera();
    assert.equal(p.escena.querySelector('.cargando'), null);
    assert.match(p.escena.textContent, /No se pudo cargar/);
  }
  const q = visor({ fila: mio({}), medios: { foto1: new Promise(() => {}) } });
  q.relojes.filter(r => r.ms > 5000).forEach(r => r.f());
  await espera();
  assert.equal(q.escena.querySelector('.cargando'), null);
  assert.match(q.escena.textContent, /No se pudo cargar/);
});

test('mientras llega el archivo completo, a los 5 s el visor sigue su camino', async () => {
  const p = visor({ fila: mio({ media_store: 'bajo_demanda' }), medios: { foto1: '' }, completo: () => new Promise(() => {}) });
  await espera();
  p.relojes.filter(r => r.ms === 5000).forEach(r => r.f());
  assert.equal(p.arranques.length, 1);
});

// ---- La ventana de publicar ----
function publicador({ programable = async () => true, confirma = async () => true, linea = '18095550000', hora = AHORA, listo = true } = {}) {
  const { document } = parseHTML('<html><body><div id="modal"></div></body></html>');
  globalThis.document = document; globalThis.localStorage = { getItem: () => JSON.stringify(['instagram_historia']), setItem() {} };
  URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {};
  const encoladas = [], avisos = [], preguntas = [];
  const pub = creaPublicador({ esc, avisa: (t, d) => avisos.push(t + ': ' + (d || '')), problemaVideo: async () => '', paleta: ['#000'], fuentes: ['x'], permiso: async () => true, programable, ahora: () => hora,
    confirma: async t => { preguntas.push(t); return confirma(t); },
    cierraModal: () => { document.getElementById('modal').className = 'modal'; },
    abreModal: h => { const m = document.getElementById('modal'); m.className = 'modal on'; m.innerHTML = '<div class="caja">' + h + '</div>'; return m; },
    llama: async () => ({ ok: true, data: { linea, listo, conteo: { todos: { total: 1234 } }, redes: { instagram: { lista: true } } } }),
    encola: async piezas => { encoladas.push(...piezas); } });
  const q = s => document.querySelector(s);
  const boton = () => q('[data-ep-publica]');
  const pulsa = async () => { boton().dispatchEvent(new document.defaultView.Event('click', { bubbles: true })); await espera(); };
  const cambia = async (sel, valor) => { const e = q(sel); assert.ok(e, 'no existe ' + sel); if (valor === true) e.checked = true; else if (e.localName === 'select') Object.defineProperty(e, 'value', { value: valor, configurable: true }); else e.value = valor; e.dispatchEvent(new document.defaultView.Event('change', { bubbles: true })); await espera(); };
  const abre = async (n = 1, cuando) => { pub.foto(Array.from({ length: n }, () => new Blob(['x'], { type: 'image/jpeg' })), null, cuando); await espera(); };
  return { pub, document, q, boton, pulsa, cambia, abre, encoladas, avisos, preguntas };
}

test('la hora de República Dominicana se dice en 12 h', () => {
  assert.equal(cuandoRD('2027-01-01T18:00:00Z'), 'viernes 1 de enero a las 2:00 p. m.');
  assert.equal(cuandoRD('2027-01-01T04:00:00Z'), 'viernes 1 de enero a las 12:00 a. m.');
});

test('«Ahora» es lo de siempre; con un servidor anterior ni se ofrece programar', async () => {
  for (const programable of [async () => true, async () => false]) {
    const p = publicador({ programable });
    await p.abre(); await p.pulsa();
    assert.equal(p.encoladas.length, 1);
    assert.equal('publicar_at' in p.encoladas[0], false);
    assert.deepEqual(p.encoladas[0].audience, { audience: 'todos' });
    assert.deepEqual(p.encoladas[0].redes, ['instagram_historia']);
    assert.equal(p.preguntas.length, 0);
  }
  const p = publicador({ programable: async () => false });
  await p.abre();
  assert.equal(p.q('.ep-cuando input'), null);
});

test('«Programar» confirma día, hora y a quién, y manda publicar_at con las redes marcadas', async () => {
  const p = publicador();
  await p.abre(3);
  await p.cambia('[data-ep-cuando="programar"]', true);
  await p.cambia('[data-ep-dia]', '2027-01-01');
  await p.cambia('[data-ep-hora]', '14:00');
  assert.match(p.boton().textContent, /Programar/);
  assert.match(p.q('.ep-cuando').textContent, /Las 3 se programan a la misma hora/);
  assert.match(p.q('[data-ep-hora]').textContent, /2:00 p\. m\./);
  await p.pulsa();
  assert.match(p.preguntas[0], /viernes 1 de enero a las 2:00 p\. m\..*todos los contactos \(1,234\) y en /s);
  assert.deepEqual(p.encoladas.map(j => [j.publicar_at, j.audience.publicar_at, j.redes]), Array(3).fill(['2027-01-01T18:00:00.000Z', '2027-01-01T18:00:00.000Z', ['instagram_historia']]));
  assert.equal(p.avisos.length, 0, 'no se dice «programado» antes de que conteste el servidor');
});

test('fuera de 10 minutos a 30 días, o sin confirmar, no se encola nada', async () => {
  for (const [dia, hora] of [['2026-12-25', '12:00'], ['2027-02-01', '10:00'], ['', '10:00']]) {
    const p = publicador();
    await p.abre(); await p.cambia('[data-ep-cuando="programar"]', true); await p.cambia('[data-ep-dia]', dia); await p.cambia('[data-ep-hora]', hora); await p.pulsa();
    assert.equal(p.encoladas.length, 0); assert.equal(p.preguntas.length, 0); assert.match(p.avisos[0], /10 minutos y 30 días/);
  }
  const q = publicador({ confirma: async () => false });
  await q.abre(); await q.cambia('[data-ep-cuando="programar"]', true); await q.pulsa();
  assert.equal(q.encoladas.length, 0);
});

test('abierta desde un día del calendario trae el día puesto, y sin permiso del servidor no publica al momento', async () => {
  const p = publicador();
  await p.abre(1, { dia: '2027-01-03', programar: true });
  assert.equal(p.q('[data-ep-dia]').getAttribute('value'), '2027-01-03');
  await p.pulsa();
  assert.match(p.encoladas[0].publicar_at, /^2027-01-03/);
  const q = publicador({ programable: async () => false });
  await q.abre(1, { dia: '2027-01-03', programar: true });
  assert.ok(q.boton().disabled);
  assert.match(q.q('.ep-cuando').textContent, /no permite programar/);
  await q.pulsa();
  assert.equal(q.encoladas.length, 0);
});

test('el foco se queda en «Programar» al repintar', async () => {
  const p = publicador();
  await p.abre();
  const enfocados = [];
  const proto = Object.getPrototypeOf(p.q('[data-ep-cuando="programar"]'));
  const antes = proto.focus; proto.focus = function () { enfocados.push(this.getAttribute('data-ep-cuando')); };
  try { await p.cambia('[data-ep-cuando="programar"]', true); } finally { proto.focus = antes; }
  assert.deepEqual(enfocados, ['programar']);
});

test('desde el «+» y eligiendo el archivo, el día sigue puesto', async () => {
  const p = publicador();
  let elector;
  const crea = p.document.createElement.bind(p.document);
  p.document.createElement = n => { const e = crea(n); if (n === 'input') { elector = e; e.click = () => {}; } return e; };
  p.pub.foto(undefined, undefined, { dia: '2027-01-03', programar: true });
  Object.defineProperty(elector, 'files', { value: [new Blob(['x'], { type: 'image/jpeg' })] });
  elector.onchange(); await espera();
  assert.equal(p.q('[data-ep-dia]').getAttribute('value'), '2027-01-03');
  assert.match(p.boton().textContent, /Programar/);
});

test('hoy casi a medianoche, «Programar» propone la hora que viene del día siguiente', async () => {
  const p = publicador({ hora: Date.parse('2026-12-26T03:40:00Z') });   // 11:40 p. m. del 25
  await p.abre(1, { dia: '2026-12-25' });
  await p.cambia('[data-ep-cuando="programar"]', true);
  assert.equal(p.q('[data-ep-dia]').getAttribute('value'), '2026-12-26');
  assert.equal(p.q('[data-ep-hora] option[selected]').getAttribute('value'), '00:15');
});

// ---- La cola y la entrega al servidor ----
const almacen = () => { const g = new Map(); return { g, all: async () => [...g.values()], put: async js => { for (const j of js) g.set(j.id, { ...j }); }, del: async id => g.delete(id) }; };
test('lo que el servidor ya programó sale de la cola del navegador; lo de ahora sigue como antes', async () => {
  const store = almacen(), vistos = [];
  const cola = Cola.crear({ store, consultar: async () => ({ ok: true, data: [] }), preparar: async j => ({ ok: true, cuerpo: { request_id: j.id, ...j.audience } }),
    publicar: async c => ({ ok: true, data: { id: 's-' + c.request_id, status: 'pending', ...(c.publicar_at && { publicar_at: c.publicar_at }) } }), resultado: (j, f) => vistos.push(f) });
  await cola.add([{ id: 'a', created_at: new Date().toISOString(), kind: 'text', audience: { publicar_at: '2027-01-01T18:00:00.000Z' } }, { id: 'b', created_at: new Date().toISOString(), kind: 'text', audience: {} }]);
  await cola.run();
  assert.deepEqual(cola.snapshot().map(j => j.id), ['b']);
  assert.deepEqual([...store.g.keys()], ['b']);
  assert.equal(vistos[0].publicar_at, '2027-01-01T18:00:00.000Z');
});

async function entrega(cuerpo, { lista, respuesta }) {
  const enviadas = [], avisos = [];
  const f = new Function('llama', 'avisa', 'cuandoRD', 'programacionEstados', tramo('async function stqPublica(', '\n}\n') + '\n}\nreturn stqPublica;')(
    async c => { enviadas.push(c); return respuesta; }, (t, d) => avisos.push(t + ': ' + d), cuandoRD, async () => lista);
  return { r: await f(cuerpo), enviadas, avisos };
}
const PROG = { action: 'statusPost', publicar_at: '2027-01-01T18:00:00.000Z' };
test('lo programado solo se entrega si el servidor sigue admitiéndolo, y se dice cuando lo confirma', async () => {
  const bien = await entrega(PROG, { lista: { ok: true, programar: true }, respuesta: { ok: true, data: { id: 's1', publicar_at: PROG.publicar_at, total: 1234 } } });
  assert.match(bien.avisos[0], /Programado.*viernes 1 de enero a las 2:00 p\. m\..*1,234.*cerrar el panel/);
  for (const lista of [{ ok: true }, { ok: false, status: 503, code: 'migration_in_progress' }]) {
    const no = await entrega(PROG, { lista, respuesta: {} });
    assert.equal(no.enviadas.length, 0); assert.equal(no.r.ok, false); assert.equal(Cola.espera(no.r), false);
  }
  const corte = await entrega(PROG, { lista: { ok: false, red: true }, respuesta: {} });
  assert.equal(corte.enviadas.length, 0); assert.equal(Cola.espera(corte.r), true);
  const sin = await entrega(PROG, { lista: { ok: true, programar: true }, respuesta: { ok: true, data: { id: 's1' } } });
  assert.match(sin.avisos[0], /no confirmó la programación/i);
  const ahora = await entrega({ action: 'statusPost' }, { lista: { ok: false }, respuesta: { ok: true, data: { id: 's2' } } });
  assert.equal(ahora.enviadas.length, 1); assert.equal(ahora.avisos.length, 0);
});

test('la consulta de «se puede programar» pide el día de hoy de República Dominicana', async () => {
  const pedidos = [];
  const f = new Function('llama', 'Date', tramo('function stgDia(', '\n') + '\n' + tramo('async function programacionEstados(', '\n}\n') + '\n}\nreturn programacionEstados;')(
    async c => { pedidos.push(c); return { ok: true }; }, class extends Date { static now() { return Date.parse('2026-12-26T03:00:00Z'); } });
  await f();
  assert.deepEqual(pedidos, [{ action: 'estadosPlan', operation: 'lista', desde: '2026-12-25', hasta: '2026-12-25' }]);
});

test('sin confirmación del servidor, ni la cola ni «Mis estados» dicen programado', async () => {
  const job = { id: 'a', created_at: new Date().toISOString(), kind: 'text', publicar_at: '2027-01-01T18:00:00.000Z', audience: {} };
  const guardado = almacen(), filas = [];
  const cola = Cola.crear({ store: guardado, consultar: async () => ({ ok: true, data: [] }), preparar: async () => ({ ok: true, cuerpo: {} }),
    publicar: async () => ({ ok: true, data: { id: 's1', status: 'pending' } }), resultado: (j, fila) => filas.push({ ...j, ...fila }) });
  await cola.add([job]); await cola.run();
  assert.equal(filas[0].publicar_at, undefined);
  assert.equal(cola.snapshot()[0].publicar_at, undefined);
  assert.equal(guardado.g.get('a').publicar_at, undefined);
});

// ---- El calendario ----
const item = extra => ({ id: 'i1', origen: 'manual', fecha: '2026-12-26', hora: '14:00', texto: 'Aviso', canales: ['whatsapp_estado'], estado: 'programado', mini_id: 'm1', puede_quitar: true, ...extra });
function calendario(respuestas, extra = {}) {
  const { document } = parseHTML('<html><body><section id="cal"></section><div id="modal"></div></body></html>');
  const avisos = [], idos = [], $ = id => document.getElementById(id);
  const panel = creaCalendarioEstados({ esc, doc: document, ahora: () => AHORA, jefe: () => true, angosto: () => false, avisa: (t, d) => avisos.push([t, d].filter(Boolean).join(': ')), confirma: async () => true,
    abreModal: h => { const m = $('modal'); m.className = 'modal on'; m.innerHTML = '<div class="caja">' + h + '</div>'; return m; }, cierraModal: () => { $('modal').className = 'modal'; },
    urlDeMedio: async id => 'blob:' + id, publicar: (t, c) => idos.push([t, c]), llama: async () => respuestas.shift(), ...extra });
  const pulsa = async (sel, donde = $('cal')) => { const b = donde.querySelector(sel); assert.ok(b, 'no existe ' + sel); (donde === $('cal') ? donde : donde.querySelector('.caja')).onclick({ target: b }); await espera(); };
  return { panel, avisos, idos, $, pulsa, abre: async () => { panel.abre($('cal')); await espera(); } };
}
const lista = (items = [item()], extra = {}) => ({ ok: true, items, ...extra });

test('sin permiso (403) se enseña lo que dice el servidor, sin «Reintentar»', async () => {
  const p = calendario([{ ok: false, status: 403, error: 'Su usuario no puede ver el calendario.' }]);
  await p.abre();
  assert.match(p.$('cal').textContent, /Su usuario no puede ver el calendario\./);
  assert.equal(p.$('cal').querySelector('[data-ec="reintentar"]'), null);
});

test('con «programar», el «+» abre la ventana con el día puesto; hoy ofrece las dos', async () => {
  const p = calendario([lista([], { programar: true })]);
  await p.abre();
  await p.pulsa('[data-dia="2026-12-26"] [data-ec="nuevo"]');
  await p.pulsa('[data-ec="publicar"][data-t="foto"]', p.$('modal'));
  await p.pulsa('[data-dia="2026-12-25"] [data-ec="nuevo"]');
  assert.match(p.$('modal').textContent, /ahora o programar/);
  await p.pulsa('[data-ec="publicar"][data-t="texto"]', p.$('modal'));
  assert.deepEqual(p.idos, [['foto', { dia: '2026-12-26', programar: true }], ['texto', { dia: '2026-12-25', programar: false }]]);
});

test('lo programado a mano se quita y se repone, y dice de dónde es', async () => {
  const p = calendario([lista(), { ok: true, item: item({ estado: 'quitado' }) }, { ok: true, item: item() }]);
  await p.abre();
  await p.pulsa('[data-ec="item"]');
  assert.match(p.$('modal').textContent, /Programado a mano/);
  await p.pulsa('[data-ec="quita"]', p.$('modal'));
  assert.match(p.avisos[0], /^Quitada/);
  await p.pulsa('[data-ec="item"]'); await p.pulsa('[data-ec="quita"]', p.$('modal'));
  assert.match(p.avisos[1], /Programada otra vez/);
});

test('si «quita» solo quedó pedido, se enseña tal cual y no se dice «quitada»', async () => {
  const frase = 'Pedido, puede que ya esté saliendo.';
  for (const r of [{ ok: true, pedido: true, aviso: frase, item: item({ motivo: frase }) }, { ok: true, aviso: frase }, { ok: true, mensaje: frase }, { ok: true, item: item({ motivo: frase }) }]) {
    const p = calendario([lista(), r, lista()]);
    await p.abre(); await p.pulsa('[data-ec="item"]'); await p.pulsa('[data-ec="quita"]', p.$('modal'));
    assert.deepEqual(p.avisos, [frase]);
  }
});

test('reponer sin efecto no dice que esté saliendo', async () => {
  const p = calendario([lista([item({ estado: 'quitado' })]), { ok: true, item: item({ estado: 'quitado' }) }, lista()]);
  await p.abre(); await p.pulsa('[data-ec="item"]'); await p.pulsa('[data-ec="quita"]', p.$('modal'));
  assert.doesNotMatch(p.avisos[0], /saliendo/);
});

// ---- «Mis estados» ----
test('lo programado dice «Programado para el …», no «Enviando»', () => {
  const futura = new Date(Date.now() + 3 * 86400000).toISOString();
  const fila = { id: 'p', kind: 'text', body: 'Aviso', status: 'pending', created_at: new Date().toISOString(), publicar_at: futura };
  const deps = { STG: { publicados: [fila] }, ST: { borrados: new Set(), mios: [] }, STQ: { jobs: [{ id: 'q', phase: 'uploading', publicar_at: futura }] }, stqFilas: () => [], stVencePublicacion: () => 0,
    ES_ETIQUETAS: {}, STG_ESTADO: { pending: ['Enviando estado', 'espera'] }, cuandoRD, stMios: () => [], stAvatarPropio: () => '<div class="av">DC</div>', MEDIOS: new Map(), esc, stCuando: () => '', stAro: () => '' };
  const api = new Function(...Object.keys(deps), tramo('function stgElementos(){', 'function stgHace(') + tramo('function stFilaMia(', '// La lista sale por tandas') + 'return { stgElementos, stFilaMia };')(...Object.values(deps));
  const [e] = api.stgElementos();
  assert.equal(e.chip[0], 'Programado para el ' + cuandoRD(futura));
  assert.doesNotMatch(api.stFilaMia(), /Enviando/);
});

// El servidor no pone lo programado en statusList hasta su hora: solo llega por el calendario.
test('tras recargar, lo programado sigue en «Mis estados» porque se lee del calendario', async () => {
  const futura = new Date(Date.now() + 3 * 86400000).toISOString(), pedidos = [], STG = { publicados: [] };
  const fila = extra => ({ id: 'stpost_1', origen: 'manual', estado: 'programado', at: futura, texto: 'Aviso', foto_id: 'fbs:f', mini_id: 'fbs:m', ...extra });
  const deps = { STG, ST: { borrados: new Set() }, stqFilas: () => [], stVencePublicacion: () => Date.now() + 1000, ES_ETIQUETAS: {}, STG_ESTADO: {}, cuandoRD, stgPinta() {}, NEGOCIO: 'x', NEGOCIO_PRINCIPAL: 'x', auth: { currentUser: { uid: 'u1' } },
    llama: async c => { pedidos.push(c); return { ok: true, items: [fila(), fila({ id: 'auto', origen: 'automatico' }), fila({ id: 'ya', estado: 'quitado' }), fila({ id: 'r', estado: 'retenido', motivo: 'Falta el permiso.' })] }; } };
  STG.publicados = [{ id: 'quitada', status: 'pending', publicar_at: futura }];   // lo que dejó la cola y ya se quitó en el calendario
  const api = new Function(...Object.keys(deps), tramo('function stgDia(', '\n') + '\n' + tramo('async function stgCargaProgramados(', '\n}\n') + '\n}\n' + tramo('function stgElementos(){', 'function stgHace(')
    + 'return { stgCargaProgramados, stgElementos };')(...Object.values(deps));
  await api.stgCargaProgramados();
  assert.equal(pedidos[0].operation, 'lista');
  const es = api.stgElementos();
  assert.deepEqual(es.map(e => [e.clave, e.chip[0], e.foto]), [['stpost_1', 'Programado para el ' + cuandoRD(futura), 'fbs:f'], ['r', 'Retenido: Falta el permiso.', 'fbs:f']]);
  STG.publicados = [{ id: 'stpost_1', status: 'sent', sent_at: new Date().toISOString() }];
  assert.equal(api.stgElementos().filter(e => e.clave === 'stpost_1').length, 1, 'cuando ya salió no se repite');
});

test('si la sesión cambia mientras contesta, lo programado del anterior no entra', async () => {
  const auth = { currentUser: { uid: 'u1' } }, STG = { publicados: [] };
  const f = new Function('llama', 'stgDia', 'STG', 'stgPinta', 'auth', 'NEGOCIO', 'NEGOCIO_PRINCIPAL', tramo('async function stgCargaProgramados(', '\n}\n') + '\n}\nreturn stgCargaProgramados;')(
    async () => { auth.currentUser = null; return { ok: true, items: [{ id: 'a', origen: 'manual', estado: 'programado' }] }; }, () => '2026-12-25', STG, () => {}, auth, 'x', 'x');
  await f();
  assert.equal(STG.programados, undefined);
  assert.equal(pagina.match(/STG\.programados = \[\]; CALENDARIO_ESTADOS\.cierra\(\)/g)?.length, 2, 'al cerrar sesión o cambiar de usuario se borra');
});

test('un video «bajo demanda» propio abre por «Ver completo»', async () => {
  const p = visor({ fila: mio({ kind: 'video', media_store: 'bajo_demanda' }) });
  await espera();
  assert.deepEqual(p.pedidas, ['completo p1']);
});

test('al programar sin WhatsApp conectado no se promete que sale al reconectar', async () => {
  const p = publicador({ listo: false });
  await p.abre();
  assert.match(p.q('.ep-redes').textContent, /sale al reconectar/);
  await p.cambia('[data-ep-cuando="programar"]', true);
  assert.match(p.q('.ep-redes').textContent, /conectado a esa hora/);
  assert.doesNotMatch(p.q('.ep-redes').textContent, /sale al reconectar/);
});
