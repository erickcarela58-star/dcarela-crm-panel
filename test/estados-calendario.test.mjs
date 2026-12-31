// «Mis estados»: fotos nítidas, rótulos de lo automático y el calendario de lo programado (estadosPlan). Datos inventados, sin red. Necesita linkedom en NODE_PATH.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { creaCalendarioEstados, rango, hora12 } from '../estados-calendario.mjs';

const { parseHTML } = createRequire(import.meta.url)('linkedom');
const lee = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const pagina = lee('index.html');
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MALO = '"><img src=x onerror=alert(1)>';
const espera = async () => { for (let i = 0; i < 40; i++) await null; };
const tramo = (de, hasta) => { const a = pagina.indexOf(de), b = pagina.indexOf(hasta, a); assert.ok(a >= 0 && b > a, 'no se halló ' + de); return pagina.slice(a, b); };

// ---- La galería de la página, con sus propias funciones ----
function galeria({ filas = [], medios = {}, mios = [] } = {}) {
  const { document, window } = parseHTML('<html><body><section id="stGaleria"></section><div id="modal"></div><div id="lista"></div></body></html>');
  const MEDIOS = new Map(), pedidas = [];
  const STG = { publicados: filas, error: '', cargando: false, leidoEn: 0 };
  const deps = {
    document, window, $: id => document.getElementById(id), esc, MEDIOS, STG, ST: { borrados: new Set(), mios },
    medioReintentable: () => false,
    urlDeMedio: async id => { pedidas.push(id); if (MEDIOS.has(id)) return MEDIOS.get(id); const u = id in medios ? await medios[id] : 'blob:' + id; MEDIOS.set(id, u); return u; },
    stqFilas: () => [], stVencePublicacion: () => Date.now() + 1e7, textoDeRedes: () => [], ES_ETIQUETAS: {}, esCuando: v => String(v),
    creaSesiones: () => ({ html: () => '', clic() {}, carga() {} }), llama: async () => ({ ok: true }), llamaInterna: async () => ({}), avisa() {}, cuadroAqui() {}, confirmaAqui() {},
    abreModal: html => { document.getElementById('modal').innerHTML = html; }, cierraModal() {}, stVisor() {}, stgCarga() {}, STQ: { cola: null, jobs: [] },
    ROL_ACTUAL: 'admin', NEGOCIO: 'dcarela', NEGOCIO_PRINCIPAL: 'dcarela', vistaActual: 'estados', CALENDARIO_ESTADOS: { abre() {}, cierra() {} },
    stAro: () => '', stAvatarPropio: () => '<div class="av">DC</div>', stCuando: () => 'hoy', stMios: () => mios, iniciales: () => 'DC', CFG: {},
  };
  const codigo = tramo('const STG_ESTADO = ', '// ---- Calendario de lo programado') + tramo('function stFilaMia(', '// La lista sale por tandas');
  const api = new Function(...Object.keys(deps), codigo + 'return { stgElementos, stgPinta, stgDetalle, stgFusiona, stFilaMia };')(...Object.values(deps));
  return { ...api, document, MEDIOS, pedidas, STG, g: document.getElementById('stGaleria') };
}
const ahora = () => new Date().toISOString();
const fila = extra => ({ id: 'e1', kind: 'image', status: 'sent', sent_at: ahora(), created_at: ahora(), body: 'Fotos de boda', media_thumb: 'data:image/jpeg;base64,AAAA', media_id: 'grande1', ...extra });

test('la rejilla pide la miniatura buena y el detalle la foto completa, sin cortar', async () => {
  const p = galeria({ filas: [fila({ foto_id: 'foto1', mini_id: 'mini1' })] });
  p.stgPinta(); await espera();
  assert.deepEqual(p.pedidas, ['mini1']);
  const img = p.g.querySelector('.stg-media img');
  assert.equal(img.getAttribute('src'), 'blob:mini1');
  assert.doesNotMatch(img.className, /borrosa|chica/);
  p.stgDetalle('e1'); await espera();
  assert.ok(p.pedidas.includes('foto1'));
  assert.equal(p.document.querySelector('#modal img').getAttribute('src'), 'blob:foto1');
});

test('mientras carga se difumina; sin ninguna buena se enseña pequeña, nunca estirada', async () => {
  let suelta;
  const p = galeria({ filas: [fila({ mini_id: 'lenta' })], medios: { lenta: new Promise(r => { suelta = r; }) } });
  p.stgPinta(); await espera();
  assert.match(p.g.querySelector('.stg-media img').className, /stg-borrosa/);
  suelta(''); await espera();
  assert.match(p.g.querySelector('.stg-media img').className, /stg-chica/);
  assert.doesNotMatch(p.g.querySelector('.stg-media img').className, /stg-borrosa/);
  const q = galeria({ filas: [fila({ media_id: '' })] });
  q.stgPinta();
  assert.match(q.g.querySelector('.stg-media img').className, /stg-chica/);
});

test('sin miniatura vieja también se pide la buena, y si falla queda el aviso', async () => {
  const p = galeria({ filas: [fila({ media_thumb: '', mini_id: 'mini2' })] });
  p.stgPinta(); await espera();
  assert.equal(p.g.querySelector('.stg-media img').getAttribute('src'), 'blob:mini2');
  const q = galeria({ filas: [fila({ media_thumb: '', mini_id: 'rota', media_id: '' })], medios: { rota: '' } });
  q.stgPinta(); await espera(); q.stgPinta();
  assert.match(q.g.querySelector('.stg-media').textContent, /Sin miniatura/);
});

test('al volver a pintar no se pide otra vez y se conserva la misma imagen', async () => {
  const p = galeria({ filas: [fila({ mini_id: 'mini3' })] });
  p.stgPinta(); await espera();
  const antes = p.g.querySelector('.stg-media img');
  p.stgPinta(); await espera();
  assert.deepEqual(p.pedidas, ['mini3']);
  assert.equal(p.g.querySelector('.stg-media img'), antes);
});

test('una relectura sin miniatura no borra la que ya había', () => {
  const p = galeria({ filas: [fila({ mini_id: 'mini4', foto_id: 'foto4' })] });
  p.stgFusiona([fila({ mini_id: '', foto_id: undefined })]);
  assert.equal(p.STG.publicados[0].mini_id, 'mini4');
  assert.equal(p.STG.publicados[0].foto_id, 'foto4');
});

test('lo del planificador dice «Publicado solo»; los lotes del CRM siguen como estaban', () => {
  const p = galeria({ filas: [fila({ id: 'a', origen: 'telefono', automatico: true }), fila({ id: 'b', origen: 'telefono' }),
    fila({ id: 'c', automatico: true, pendientes: 500, destinatarios: 1500, enviados: 1000 })] });
  const [a, b, c] = p.stgElementos();
  assert.equal(a.chip[0], 'Publicado solo');
  assert.equal(b.chip[0], 'Publicado desde WhatsApp');
  assert.match(c.chip[0], /Enviando por lotes/);
  p.stgDetalle('a');
  assert.match(p.document.getElementById('modal').textContent, /Planificador \(salió solo\)/);
  assert.doesNotMatch(p.document.getElementById('modal').textContent, /WhatsApp \/ teléfono|elegida en WhatsApp/);
});

test('el planificador marca también filas que no vienen del teléfono; un lote parado sigue en rojo', () => {
  const p = galeria({ filas: [fila({ id: 'a', automatico: true, vistas: 9 }),
    fila({ id: 'b', automatico: true, pendientes: 500, destinatarios: 1500, enviados: 1000, resto_total: 500 })] });
  const [a, b] = p.stgElementos();
  assert.equal(a.chip[0], 'Publicado solo');
  assert.match(b.chip[0], /Faltan 500/);
  assert.equal(b.anillo, 'mal');
});

test('sin texto el título es «Foto» con su categoría; el texto va escapado', () => {
  const p = galeria({ filas: [fila({ id: 'a', body: '', categoria: 'bodas' }), fila({ id: 'b', body: '' }), fila({ id: 'c', body: MALO, mini_id: MALO })] });
  assert.deepEqual(p.stgElementos().slice(0, 2).map(e => e.titulo), ['Foto · Bodas', 'Foto']);
  p.stgPinta();
  assert.equal(p.g.querySelector('[onerror]'), null);
});

test('«Mi estado» enseña la última foto', () => {
  const p = galeria({ mios: [fila({ id: 'v', mini_id: 'vieja' }), fila({ id: 'n', mini_id: 'nueva' }), fila({ id: 't', kind: 'text', media_id: '', media_thumb: '' })] });
  p.document.getElementById('lista').innerHTML = p.stFilaMia();
  assert.equal(p.document.querySelector('#lista [data-avatar]').getAttribute('data-avatar'), 'nueva');
  p.MEDIOS.set('nueva', 'blob:nueva');
  p.document.getElementById('lista').innerHTML = p.stFilaMia();
  assert.equal(p.document.querySelector('#lista img.av').getAttribute('src'), 'blob:nueva');
});

test('la cabecera ofrece «Calendario»', () => {
  const p = galeria();
  p.stgPinta();
  assert.match(p.g.querySelector('[data-stgcal]').textContent, /Calendario/);
});

// ---- El calendario ----
test('el mes y la semana empiezan en lunes y cruzan de año', () => {
  assert.deepEqual([rango('semana', '2027-01-01').desde, rango('semana', '2027-01-01').hasta], ['2026-12-28', '2027-01-03']);
  const m = rango('mes', '2026-12-25');
  assert.deepEqual([m.desde, m.hasta, m.dias.length], ['2026-11-30', '2027-01-03', 35]);
  assert.equal(rango('mes', '2026-08-15').dias.length, 42);
  assert.deepEqual([hora12('00:05'), hora12('12:00'), hora12('18:30'), hora12('')], ['12:05 a. m.', '12:00 p. m.', '6:30 p. m.', '']);
});

const item = extra => ({ id: 'i1', origen: 'automatico', fecha: '2026-12-25', hora: '14:00', texto: 'Promoción de Navidad', categoria: 'bodas', canales: ['whatsapp_estado'], estado: 'programado', motivo: '', foto_id: 'f1', mini_id: 'm1', puede_quitar: true, ...extra });
const lista = (items = [item()], extra = {}) => ({ ok: true, actualizado_at: '2026-12-25T14:00:00Z', en_pausa: false, items, ...extra });
const VIEJO = { ok: false, status: 503, code: 'migration_in_progress', error: 'Todavía no está disponible.' };
const RED = { ok: false, red: true, error: 'Failed to fetch' };

function monta({ respuestas = [], jefe = true, confirma = async () => true, extra = {} } = {}) {
  const { document } = parseHTML('<html><body><section id="cal"></section><div id="modal"></div></body></html>');
  const pedidas = [], avisos = [], idos = [], fotos = [], sueltas = [];
  const $ = id => document.getElementById(id);
  const panel = creaCalendarioEstados({ esc, doc: document, ahora: () => Date.parse('2026-12-25T16:00:00Z'), jefe: () => jefe, angosto: () => false,
    avisa: (t, d) => avisos.push([t, d].filter(Boolean).join(': ')), confirma, abreModal: html => { const m = $('modal'); m.className = 'modal on'; m.innerHTML = '<div class="caja">' + html + '</div>'; return m; },
    cierraModal: () => { $('modal').className = 'modal'; $('modal').innerHTML = ''; },
    urlDeMedio: async id => { fotos.push(id); return 'blob:' + id; }, suelta: id => sueltas.push(id),
    irPlanificador: f => idos.push('plan ' + f), programar: f => idos.push('programar ' + f), publicar: t => idos.push('publicar ' + t), volver: () => idos.push('volver'),
    llama: c => { pedidas.push(c); const r = respuestas.shift(); return r && typeof r.then === 'function' ? r : r ? Promise.resolve(r) : new Promise(res => { c.contesta = res; }); }, ...extra });
  const caja = $('cal');
  const pulsa = async (sel, donde = caja) => { const b = donde.querySelector(sel); assert.ok(b, 'no existe ' + sel); (donde === caja ? caja : $('modal').querySelector('.caja')).onclick({ target: b }); await espera(); };
  const abre = async () => { panel.abre(caja); await espera(); };
  return { panel, caja, document, $, pulsa, abre, pedidas, avisos, idos, fotos, sueltas };
}

test('pide el mes entero a la vista y pinta tarjetas con foto, hora, canal y estado', async () => {
  const p = monta({ respuestas: [lista([item({ canales: ['whatsapp_estado', 'instagram_muro', 'facebook_muro'] })])] });
  await p.abre();
  assert.deepEqual(p.pedidas[0], { action: 'estadosPlan', operation: 'lista', desde: '2026-11-30', hasta: '2027-01-03' });
  const t = p.caja.querySelector('[data-ec="item"]');
  assert.match(t.textContent, /2:00 p\. m\./);
  assert.match(t.getAttribute('aria-label'), /WhatsApp, Instagram y Facebook.*Programado.*Promoción de Navidad/);
  assert.ok(t.querySelector('.ec-estado'));
  assert.equal(t.querySelector('img').getAttribute('src'), 'blob:m1');
});

test('en el mes caben tres por día y el resto en «+N más», que abre el día en orden de hora', async () => {
  const items = Array.from({ length: 8 }, (_, i) => item({ id: 'i' + i, hora: String(20 - i).padStart(2, '0') + ':00', mini_id: 'm' + i }));
  const p = monta({ respuestas: [lista(items)] });
  await p.abre();
  const dia = p.caja.querySelector('[data-dia="2026-12-25"]');
  assert.equal(dia.querySelectorAll('[data-ec="item"]').length, 3);
  assert.match(dia.querySelector('[data-ec="dia"].ec-mas').textContent, /\+5 más/);
  await p.pulsa('[data-dia="2026-12-25"] .ec-mas');
  const horas = [...p.$('modal').querySelectorAll('[data-ec="item"] .ec-hora')].map(e => e.textContent);
  assert.equal(horas.length, 8);
  assert.equal(horas[0], '1:00 p. m.');
});

test('semana, anterior, siguiente, «Hoy» y filtros', async () => {
  const p = monta({ respuestas: [lista(), lista(), lista(), lista([item(), item({ id: 'i2', canales: ['instagram_muro'], texto: 'Solo Instagram' })])] });
  await p.abre();
  await p.pulsa('[data-ec="vista"][data-v="semana"]');
  assert.deepEqual([p.pedidas[1].desde, p.pedidas[1].hasta], ['2026-12-21', '2026-12-27']);
  await p.pulsa('[data-ec="sig"]');
  assert.equal(p.pedidas[2].desde, '2026-12-28');
  await p.pulsa('[data-ec="hoy"]');
  assert.equal(p.pedidas[3].desde, '2026-12-21');
  await p.pulsa('[data-ec="filtro"][data-f="instagram"]');
  assert.equal(p.pedidas.length, 4);
  assert.equal(p.caja.querySelectorAll('[data-ec="item"]').length, 1);
  await p.pulsa('[data-ec="filtro"][data-f="facebook"]');
  assert.match(p.caja.textContent, /No hay publicaciones con este filtro/);
});

test('la respuesta tardía de otro mes no pinta encima', async () => {
  const p = monta();
  await p.abre();
  await p.pulsa('[data-ec="sig"]');
  p.pedidas[1].contesta(lista([item({ fecha: '2027-01-10', texto: 'De enero' })])); await espera();
  p.pedidas[0].contesta(lista([item({ texto: 'De diciembre' })])); await espera();
  assert.match(p.caja.textContent, /Enero de 2027/);
  assert.deepEqual([...p.caja.querySelectorAll('[data-ec="item"]')].map(e => /De enero/.test(e.getAttribute('aria-label'))), [true]);
});

test('con un servidor anterior se dice; con un corte se ofrece «Reintentar»', async () => {
  const p = monta({ respuestas: [VIEJO] });
  await p.abre();
  assert.match(p.caja.textContent, /El calendario estará disponible al actualizar el servidor/);
  assert.equal(p.caja.querySelector('[data-ec="reintentar"]'), null);
  const q = monta({ respuestas: [RED, lista()] });
  await q.abre();
  assert.ok(q.caja.querySelector('[role="alert"]'));
  await q.pulsa('[data-ec="reintentar"]');
  assert.ok(q.caja.querySelector('[data-ec="item"]'));
});

test('avisa de la pausa y de una lista atrasada; vacío y cargando se dicen', async () => {
  const p = monta();
  await p.abre();
  assert.match(p.caja.textContent, /Cargando/);
  p.pedidas[0].contesta(lista([], { en_pausa: true, actualizado_at: '2026-12-23T10:00:00Z' })); await espera();
  assert.match(p.caja.textContent, /en pausa/);
  assert.match(p.caja.textContent, /La lista puede estar atrasada/);
  assert.match(p.caja.textContent, /No hay publicaciones en estas fechas/);
});

test('el detalle enseña foto grande y datos, y «Quitar» pide confirmación', async () => {
  const preguntas = [];
  const p = monta({ respuestas: [lista([item({ motivo: 'Espera su hora' })]), { ok: true, item: item({ estado: 'quitado', motivo: 'Lo quitó el dueño' }) }],
    confirma: async t => { preguntas.push(t); return true; } });
  await p.abre();
  await p.pulsa('[data-ec="item"]');
  const m = p.$('modal');
  assert.equal(m.querySelector('.ec-det img').getAttribute('src'), 'blob:f1');
  assert.match(m.textContent, /Promoción de Navidad/);
  assert.match(m.textContent, /viernes 25 de diciembre.*2:00 p\. m\./i);
  assert.match(m.textContent, /Programado.*Espera su hora/);
  await p.pulsa('[data-ec="quita"]', m);
  assert.equal(preguntas.length, 1);
  assert.deepEqual(p.pedidas[1], { action: 'estadosPlan', operation: 'quita', id: 'i1', valor: true });
  assert.match(p.caja.querySelector('[data-ec="item"]').getAttribute('aria-label'), /Quitado/);
});

test('sin confirmar, sin permiso o sin poder quitar, no se envía nada', async () => {
  const p = monta({ respuestas: [lista()], confirma: async () => false });
  await p.abre(); await p.pulsa('[data-ec="item"]'); await p.pulsa('[data-ec="quita"]', p.$('modal'));
  assert.equal(p.pedidas.length, 1);
  for (const opciones of [{ respuestas: [lista()], jefe: false }, { respuestas: [lista([item({ puede_quitar: false })])] }]) {
    const q = monta(opciones);
    await q.abre(); await q.pulsa('[data-ec="item"]');
    assert.equal(q.$('modal').querySelector('[data-ec="quita"]'), null);
  }
});

test('si la respuesta de «quita» queda en duda, se dice y se vuelve a leer', async () => {
  const p = monta({ respuestas: [lista(), RED, lista([item({ estado: 'quitado' })])] });
  await p.abre(); await p.pulsa('[data-ec="item"]'); await p.pulsa('[data-ec="quita"]', p.$('modal'));
  assert.match(p.avisos.join(' '), /Sin confirmación/);
  assert.equal(p.pedidas[2].operation, 'lista');
  assert.match(p.caja.querySelector('[data-ec="item"]').getAttribute('aria-label'), /Quitado/);
});

test('si «quita» contesta sin la publicación, se vuelve a leer el calendario', async () => {
  const p = monta({ respuestas: [lista(), { ok: true, id: 'i1', valor: true }, lista([item({ estado: 'quitado' })])] });
  await p.abre(); await p.pulsa('[data-ec="item"]'); await p.pulsa('[data-ec="quita"]', p.$('modal'));
  assert.equal(p.pedidas[2].operation, 'lista');
  assert.match(p.caja.querySelector('[data-ec="item"]').getAttribute('aria-label'), /Quitado/);
});

test('lo quitado ofrece «Volver a programar»; lo de sesiones no abre el Planificador', async () => {
  const p = monta({ respuestas: [lista([item({ origen: 'contenido', estado: 'quitado' })])] });
  await p.abre(); await p.pulsa('[data-ec="item"]');
  assert.match(p.$('modal').querySelector('[data-ec="quita"]').textContent, /Volver a programar/);
  await p.pulsa('[data-ec="plan"]', p.$('modal'));
  assert.deepEqual(p.idos, ['plan 2026-12-25']);
  const q = monta({ respuestas: [lista([item({ origen: 'sesion', estado: 'publicado', vistas: 87 })])] });
  await q.abre(); await q.pulsa('[data-ec="item"]');
  assert.equal(q.$('modal').querySelector('[data-ec="plan"]'), null);
  assert.match(q.$('modal').textContent, /87/);
});

test('lo automático no ofrece el Planificador, donde no está', async () => {
  const p = monta({ respuestas: [lista()] });
  await p.abre(); await p.pulsa('[data-ec="item"]');
  assert.equal(p.$('modal').querySelector('[data-ec="plan"]'), null);
});

test('una respuesta de «quita» cortada a medias queda en duda', async () => {
  const p = monta({ respuestas: [lista(), { ok: false, incompleta: true }, lista()] });
  await p.abre(); await p.pulsa('[data-ec="item"]'); await p.pulsa('[data-ec="quita"]', p.$('modal'));
  assert.match(p.avisos.join(' '), /Sin confirmación/);
});

test('los canales llevan icono y, al repintar, el cuadro abierto sigue pidiendo sus fotos', async () => {
  const vistas = [];
  globalThis.IntersectionObserver = class { constructor() { this.v = new Set(); } observe(x) { this.v.add(x); vistas.push(x); } unobserve(x) { this.v.delete(x); } disconnect() { this.v.clear(); vistas.length = 0; } };
  try {
    const p = monta({ respuestas: [lista([item({ canales: ['whatsapp_estado', 'instagram_muro', 'facebook_muro'] })])] });
    await p.abre(); await p.pulsa('[data-ec="item"]');
    assert.equal(p.caja.querySelectorAll('.ec-canales svg[aria-hidden="true"]').length, 3);
    await p.pulsa('[data-ec="filtro"][data-f="whatsapp"]');
    assert.ok(vistas.includes(p.$('modal').querySelector('img[data-ecfoto]')));
  } finally { delete globalThis.IntersectionObserver; }
});

test('el «+» sale de hoy en adelante y lleva a lo que ya existe', async () => {
  const p = monta({ respuestas: [lista()] });
  await p.abre();
  assert.equal(p.caja.querySelector('[data-dia="2026-12-24"] [data-ec="nuevo"]'), null);
  await p.pulsa('[data-dia="2026-12-26"] [data-ec="nuevo"]');
  assert.deepEqual(p.idos, ['programar 2026-12-26']);
  // Sin programar desde aquí: se dice, y «publicar ahora» solo para hoy.
  const q = monta({ respuestas: [lista()], extra: { programar: null } });
  await q.abre();
  await q.pulsa('[data-dia="2026-12-26"] [data-ec="nuevo"]');
  assert.match(q.$('modal').textContent, /todavía no se puede programar/);
  assert.equal(q.$('modal').querySelector('[data-ec="publicar"]'), null);
  await q.pulsa('[data-dia="2026-12-25"] [data-ec="nuevo"]');
  await q.pulsa('[data-ec="publicar"][data-t="foto"]', q.$('modal'));
  assert.deepEqual(q.idos, ['publicar foto']);
});

test('todo texto del servidor va escapado', async () => {
  const p = monta({ respuestas: [lista([item({ id: MALO, texto: MALO, motivo: MALO, categoria: MALO, canales: [MALO], estado: MALO, origen: MALO, hora: MALO })])] });
  await p.abre();
  await p.pulsa('[data-ec="item"]');
  assert.equal(p.caja.querySelector('[onerror]'), null);
  assert.equal(p.$('modal').querySelector('[onerror]'), null);
});

test('las fotos se piden una vez y se sueltan al salir', async () => {
  const p = monta({ respuestas: [lista()] });
  await p.abre();
  await p.pulsa('[data-ec="filtro"][data-f="whatsapp"]');
  assert.deepEqual(p.fotos, ['m1']);
  p.panel.cierra();
  assert.deepEqual(p.sueltas, ['m1']);
  assert.equal(p.caja.innerHTML, '');
});

// ---- La página ----
test('el calendario de la página abre, vuelve, se cierra al cambiar de vista y no suelta fotos en uso', async () => {
  const { document } = parseHTML('<html><body><div id="vista-estados"><section id="stGaleria"><button data-stgcal></button></section><section id="stCalendario"></section></div><img src="blob:en-pantalla"></body></html>');
  const hechos = [], revocadas = [], oyentes = {}, MEDIOS = new Map([['usada', 'blob:usada'], ['suya', 'blob:suya'], ['pantalla', 'blob:en-pantalla']]);
  let opciones, vistaActual = 'estados';
  const deps = { document, window: { addEventListener: (n, f) => { oyentes[n] = f; } }, $: id => document.getElementById(id),
    creaCalendarioEstados: o => { opciones = o; return { abre: c => hechos.push('abre ' + c.id), cierra: () => hechos.push('cierra') }; },
    llama() {}, esc, avisa() {}, confirmaAqui() {}, abreModal() {}, cierraModal() {}, urlDeMedio() {}, ROL_ACTUAL: 'admin', CRM_WEB_RECUPERADO: true,
    vistaHabilitada: () => true, stgPinta: () => hechos.push('pinta'), stgCargaProgramados() {}, PUBLICADOR: { foto: () => hechos.push('foto'), texto() {} }, CONT: {},
    ve: v => hechos.push('ve ' + v), cargaDiaContenido: async d => hechos.push('dia ' + d), MEDIOS, STG: { publicados: [{ mini_id: 'usada' }] }, ST: { mios: [] },
    URL: { revokeObjectURL: u => revocadas.push(u) }, estado: () => vistaActual };
  const codigo = tramo('// ---- Calendario de lo programado', 'function montaEstados(').replace(/\bvistaActual\b/g, 'estado()');
  const api = new Function(...Object.keys(deps), codigo + 'return { stgAbreCalendario, stgSueltaFoto };')(...Object.values(deps));
  const clases = document.getElementById('vista-estados').classList;
  assert.equal(opciones.programar, null);
  api.stgAbreCalendario();
  assert.ok(clases.contains('stg-cal'));
  opciones.volver();
  assert.deepEqual(hechos, ['abre stCalendario', 'cierra', 'pinta']);
  api.stgAbreCalendario();
  oyentes['dcarela-vista']();
  assert.ok(clases.contains('stg-cal'), 'seguir en Estados no lo cierra');
  vistaActual = 'conversations'; oyentes['dcarela-vista']();
  assert.ok(!clases.contains('stg-cal'));
  opciones.irPlanificador('2027-01-03');
  assert.deepEqual([deps.CONT.tab, deps.CONT.mes, hechos.at(-2), hechos.at(-1)], ['calendario', '2027-01', 've contenido', 'dia 2027-01-03']);
  for (const id of ['usada', 'pantalla', 'suya']) api.stgSueltaFoto(id);
  assert.deepEqual(revocadas, ['blob:suya']);
  assert.deepEqual([...MEDIOS.keys()], ['usada', 'pantalla']);
});

test('las dos pantallas son idénticas y cargan el módulo', () => {
  assert.equal(pagina, lee('v2.html'));
  assert.match(pagina, /from '\.\/estados-calendario\.mjs\?v=583'/);
  assert.match(pagina, /href="\.\/estados-calendario\.css\?v=584"/);
  assert.match(pagina, /c\.action === 'estadosPlan' && c\.operation === 'lista'/);
  assert.doesNotMatch(lee('estados-calendario.mjs'), /^import /m);
  assert.match(pagina, /\.st-anillo img\.av\{[^}]*object-position:50% 20%/);
  assert.doesNotMatch(lee('estados-calendario.css'), /\.ec-semana span\{/);
});
