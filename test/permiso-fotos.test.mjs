// «Permiso de fotos»: la marca del chat, pedir el permiso, el freno al publicar y la lista de pendientes. Datos inventados, sin red. Necesita linkedom en NODE_PATH.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { creaPermisoFotos, textoMarca, textoPedido, claseDeSesion, primerNombre } from '../permiso-fotos-view.mjs';
import { creaPublicador } from '../estados-publica.mjs';
import Cola from '../estados-cola.js';

const { parseHTML } = createRequire(import.meta.url)('linkedom');
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MALO = '"><img src=x onerror=alert(1)>';
const espera = async () => { for (let i = 0; i < 30; i++) await null; };
const dato = (estado, extra = {}) => ({ ok: true, publicar: estado === 'si', estado, motivo: '', texto: estado === 'si' ? '' : 'Explicación del sistema.', dicho: estado === 'si' ? null : 'porfavor no publicar esas fotos', desde: null, origen: 'cliente', mensaje_id: 'm1', mensaje_at: '2026-12-20T19:00:00Z', puede_levantar: false, ...extra });
const VIEJO = { ok: false, status: 503, code: 'migration_in_progress', error: 'Todavía no está disponible.' };
const RED = { ok: false, red: true, error: 'Failed to fetch' };

// `llama` contesta lo que diga la cola, o se queda esperando (cuerpo.contesta).
function monta({ respuestas = [], confirma = async () => true, jefe = false, activo = true, ficha = { canal: 'web' }, ahora, tope } = {}) {
  const { document } = parseHTML('<html><body><div id="chat"></div><div id="modal"></div><div id="pfLista"></div></body></html>');
  const pedidas = [], avisos = [], preguntas = [], repintados = [];
  let serie = 0;
  const $ = id => document.getElementById(id);
  const panel = creaPermisoFotos({ esc, doc: document, activo: () => activo, jefe: () => jefe, repinta: id => repintados.push(id),
    avisa: (t, d) => avisos.push([t, d].filter(Boolean).join(': ')), confirma: async t => { preguntas.push(t); return confirma(t); },
    abreModal: html => { const m = $('modal'); m.className = 'modal on'; m.innerHTML = '<div class="caja" tabindex="-1">' + html + '</div>'; return m; },
    cierraModal: () => { $('modal').className = 'modal'; }, urlDeMedio: async id => 'blob:' + id,
    datosPedido: () => ficha, ...(ahora && { ahora }), ...(tope && { tope }), uuid: () => 'pedido-' + (++serie),
    llama: cuerpo => { pedidas.push(cuerpo); const r = respuestas.shift(); return r && typeof r.then === 'function' ? r : r ? Promise.resolve(r) : new Promise(res => { cuerpo.contesta = res; }); } });
  const abre = async id => { $('chat').innerHTML = panel.hueco({ id }) + '<div class="menu"><button data-mas="permiso" id="masPermiso" hidden>Permiso de fotos</button></div>'; panel.cablea({ id }); await espera(); };
  const marca = () => $('permisoMarca');
  const pulsa = async sel => { const b = $('pfLista').querySelector(sel); assert.ok(b, 'no existe ' + sel); $('pfLista').onclick({ target: b }); await espera(); };
  const detalle = async (id = 'a') => { panel.detalle(id); await espera(); };
  const botonModal = async que => { const b = $('modal').querySelector('[data-pf="' + que + '"]'); assert.ok(b, 'no existe ' + que); $('modal').querySelector('.pf-det').onclick({ target: b }); await espera(); };
  const hoja = () => $('modal').querySelector('.pf-hoja');
  const menor = async v => { const i = hoja().querySelector('[data-pf-menor]'); i.checked = v; hoja().onchange({ target: i }); await espera(); };
  const escribe = async v => { const i = hoja().querySelector('[data-pf-texto]'); i.value = v; hoja().oninput({ target: i }); await espera(); };
  const envia = async () => { const b = hoja().querySelector('[data-pf="enviar"]'); hoja().onclick({ target: b }); await espera(); };
  const enviadas = () => pedidas.filter(x => x.operation === 'pregunta');
  const abreHoja = async (id = 'a') => { await abre(id); await detalle(id); await botonModal('pedir'); };
  return { panel, pedidas, avisos, preguntas, repintados, document, $, abre, marca, pulsa, detalle, botonModal, menor, hoja, escribe, envia, enviadas, abreHoja };
}

test('la marca dice lo que toca, y con «si» no hay marca', async () => {
  for (const [estado, frase] of [['no', 'No publicar sus fotos'], ['duda', 'Pregunte antes de publicar']]) {
    const p = monta({ respuestas: [dato(estado)] });
    await p.abre('a');
    assert.equal(p.marca().textContent, frase);
    assert.ok(p.marca().querySelector('button[aria-haspopup="dialog"]'));
    assert.deepEqual(p.pedidas[0], { action: 'permisoFotos', operation: 'lee', conversation_id: 'a' });
  }
  const p = monta({ respuestas: [dato('si')] });
  await p.abre('a');
  assert.equal(p.marca().textContent, '');
});

test('«esperar» dice el día solo si es una fecha por venir, sin correrla un día', () => {
  const ahora = Date.parse('2026-12-25T15:00:00Z');
  assert.equal(textoMarca(dato('esperar', { desde: '2027-01-05' }), ahora), 'No publicar hasta el 5 de enero');
  assert.equal(textoMarca(dato('esperar', { desde: '2026-12-01' }), ahora), 'No publicar todavía');
  assert.equal(textoMarca(dato('esperar'), ahora), 'No publicar todavía');
});

test('el detalle enseña lo que escribió y cuándo, escapado; «sí» solo si puede levantar', async () => {
  const p = monta({ respuestas: [dato('no', { dicho: MALO }), dato('no', { dicho: MALO })] });
  await p.abre('a'); await p.detalle();
  const m = p.$('modal');
  assert.equal(m.querySelectorAll('img').length, 0);
  assert.ok(m.textContent.includes(MALO));
  assert.match(m.textContent, /20 dic/);
  assert.equal(m.querySelector('[data-pf="si"]'), null);
  assert.equal(m.querySelector('[data-pf="no"]'), null, 'ya está en no');
  const d = monta({ respuestas: [dato('duda', { puede_levantar: true })] });
  await d.abre('a'); await d.detalle();
  assert.ok(d.$('modal').querySelector('[data-pf="si"]'));
  assert.ok(d.$('modal').querySelector('[data-pf="no"]'));
});

test('marcar «no» desde el menú, aunque el sistema no lo haya detectado', async () => {
  const p = monta({ respuestas: [dato('si'), dato('si'), dato('no', { texto: '', mensaje_id: null })] });
  await p.abre('a');
  assert.equal(p.$('masPermiso').hidden, false);
  await p.detalle(); await p.botonModal('no');
  assert.deepEqual(p.pedidas[2], { action: 'permisoFotos', operation: 'marca', conversation_id: 'a', valor: 'no' });
  assert.equal(p.marca().textContent, 'No publicar sus fotos');
  assert.equal(p.repintados.at(-1), 'a');
});

test('«Sí» pide confirmación, y un 403 se explica sin cambiar la marca', async () => {
  let si = false;
  const p = monta({ respuestas: [dato('no', { puede_levantar: true }), dato('no', { puede_levantar: true }), { ok: false, status: 403, error: 'no' }], confirma: async () => si });
  await p.abre('a'); await p.detalle(); await p.botonModal('si');
  assert.equal(p.preguntas.length, 1); assert.equal(p.pedidas.length, 2);
  si = true; await p.botonModal('si');
  assert.equal(p.pedidas[2].valor, 'si');
  assert.match(p.avisos.at(-1), /dueño o un administrador/);
  assert.equal(p.marca().textContent, 'No publicar sus fotos');
});

test('«Sí» lleva lo que se tenía delante; si entró algo nuevo se dice y se vuelve a leer', async () => {
  const visto = 'a'.repeat(64), mas = { puede_levantar: true, visto };
  const p = monta({ respuestas: [dato('duda', mas), dato('duda', mas), { ok: false, status: 409, code: 'permiso_cambio', error: 'x' }, dato('no', { puede_levantar: true, visto: 'b'.repeat(64) })], confirma: async () => true });
  await p.abre('a'); await p.detalle(); await p.botonModal('si'); await espera();
  assert.equal(p.pedidas[2].visto, visto);
  assert.match(p.avisos.at(-1), /Llegó algo nuevo/);
  assert.equal(p.pedidas[3].operation, 'lee');
  assert.equal(p.marca().textContent, 'No publicar sus fotos');
});

test('si cambió el chat mientras se confirmaba, no se marca nada', async () => {
  let contesta;
  const p = monta({ respuestas: [dato('no', { puede_levantar: true }), dato('no', { puede_levantar: true }), dato('si')], confirma: () => new Promise(r => { contesta = r; }) });
  await p.abre('a'); await p.detalle(); await p.botonModal('si');
  await p.abre('b'); contesta(true); await espera();
  assert.equal(p.pedidas.filter(x => x.operation === 'marca').length, 0);
  assert.match(p.avisos.at(-1), /Cambió la conversación/);
});

test('una respuesta tardía no pinta otro chat, y una lectura vieja no pisa lo marcado', async () => {
  const p = monta();
  await p.abre('a'); await p.abre('b');
  p.pedidas[1].contesta(dato('si')); await espera();
  p.pedidas[0].contesta(dato('no')); await espera();
  assert.equal(p.marca().textContent, '');
  const q = monta({ respuestas: [dato('si')] });
  await q.abre('a');
  q.panel.mira('a', [{ id: 'm0', direction: 'in' }]);
  q.panel.mira('a', [{ id: 'm0', direction: 'in' }, { id: 'm2', direction: 'in' }]);   // relectura que se queda en el aire
  await q.detalle(); await q.botonModal('no');
  q.pedidas.at(-1).contesta(dato('no')); await espera();
  q.pedidas[1].contesta(dato('si')); await espera();
  assert.equal(q.marca().textContent, 'No publicar sus fotos');
});

test('una lectura por chat abierto, y otra solo cuando llega un mensaje suyo', async () => {
  const p = monta({ respuestas: [dato('si'), dato('no', { mensaje_id: 'm3' })] });
  await p.abre('a');
  const msgs = [{ id: 'm1', direction: 'in', conversation_id: 'a' }];
  for (let i = 0; i < 5; i++) p.panel.mira('a', msgs);
  p.panel.mira('a', [...msgs, { id: 's1', direction: 'out' }]);
  p.panel.mira('a', [{ id: 'm0', direction: 'in' }, ...msgs]);           // anteriores cargados
  p.panel.mira('a', [{ id: 'z', direction: 'in', conversation_id: 'otro' }]);
  assert.equal(p.pedidas.length, 1);
  p.panel.mira('a', [...msgs, { id: 'm3', direction: 'in' }]); await espera();
  assert.equal(p.pedidas.length, 2);
  assert.equal(p.marca().textContent, 'No publicar sus fotos');
});

test('la marca junto al mensaje que lo causó', async () => {
  const p = monta({ respuestas: [dato('no', { mensaje_id: 'wamid.1' })] });
  await p.abre('a');
  assert.match(p.panel.marcaMensaje('a', { id: 'x', wamid: 'wamid.1' }), /No publicar sus fotos/);
  assert.equal(p.panel.marcaMensaje('a', { id: 'x' }), '');
  assert.equal(p.panel.marcaMensaje('b', { wamid: 'wamid.1' }), '');
});

test('publicar: solo con «si»; con no, duda o esperar se explica', async () => {
  const si = monta({ respuestas: [dato('si')] });
  assert.equal(await si.panel.puedePublicar('a'), true);
  assert.equal(si.avisos.length, 0);
  for (const r of [dato('no'), dato('duda'), dato('esperar'), dato('si', { publicar: false })]) {
    const p = monta({ respuestas: [r] });
    assert.equal(await p.panel.puedePublicar('a'), false);
    assert.match(p.avisos[0], /No se puede publicar/);
  }
});

test('publicar mientras se lee espera la respuesta, y vuelve a mirar aunque ya se supiera', async () => {
  const p = monta();
  await p.abre('a');
  let dice;
  void p.panel.puedePublicar('a').then(v => { dice = v; }); await espera();
  assert.equal(dice, undefined);
  assert.equal(p.pedidas.length, 1, 'aprovecha la lectura en curso');
  p.pedidas[0].contesta(dato('si')); await espera();
  assert.equal(dice, true);
  void p.panel.puedePublicar('a').then(v => { dice = v; }); await espera();
  p.pedidas[1].contesta(dato('no')); await espera();
  assert.equal(dice, false);
});

test('sin red no publica y lo dice', async () => {
  const p = monta({ respuestas: [dato('si'), RED] });
  await p.abre('a');
  assert.equal(await p.panel.puedePublicar('a'), false);
  assert.match(p.avisos[0], /No se pudo comprobar/);
});

test('con el servidor de hoy (503 migration_in_progress) no se enseña nada, se publica y a los 60 s se vuelve a preguntar', async () => {
  let reloj = Date.parse('2026-12-25T12:00:00Z');
  const p = monta({ respuestas: [VIEJO, dato('no')], ahora: () => reloj });
  await p.abre('a');
  assert.equal(p.marca().textContent, '');
  assert.equal(p.$('masPermiso').hidden, true);
  reloj += 59000;
  assert.equal(await p.panel.puedePublicar('a'), true);
  assert.equal(p.pedidas.length, 1);
  reloj += 2000;
  assert.equal(await p.panel.puedePublicar('a'), false);
  assert.equal(p.pedidas.length, 2);
});

test('cualquier otro fallo es «no se pudo comprobar» y no publica, ni siquiera el primero', async () => {
  for (const mala of [{ ok: false, status: 404, error: 'error 404' }, { ok: false, status: 404, error: 'not_found' }, { ok: false, status: 404, error: 'Chat de Central no encontrado.' },
    { ok: false, status: 400, error: 'Acción de chat no admitida.' }, { ok: false, status: 501, code: 'action_not_migrated' }, { ok: false, status: 503, code: 'local_server_busy' }, { ok: false, status: 500 }]) {
    const p = monta({ respuestas: [mala] });
    assert.equal(await p.panel.puedePublicar('a'), false, mala.status + ' ' + mala.error);
    assert.match(p.avisos[0], /No se pudo comprobar/);
  }
});

test('un 404 suelto después de haber contestado bien no abre la puerta', async () => {
  const p = monta({ respuestas: [dato('no'), { ok: false, status: 404, error: 'conversacion_no_existe' }] });
  await p.abre('a');
  assert.equal(await p.panel.puedePublicar('b'), false);
});

test('en otra sucursal no se consulta nada', async () => {
  const p = monta({ activo: false });
  await p.abre('a');
  assert.equal(await p.panel.puedePublicar('a'), true);
  assert.equal(p.pedidas.length, 0);
});

// ---- Pedir permiso ----
const ADULTO = '¡Hola, Ana! Le saludamos de D\' Carela. Nos encantó cómo quedaron las fotos de su sesión de pareja. ¿Nos permite publicar algunas en nuestro Estado y redes? Si prefiere que no, no hay ningún problema: solo díganos.';
const MENOR = '¡Hola, Ana! Le saludamos de D\' Carela. Nos encantó cómo quedaron las fotos de la sesión infantil. Como aparece un menor, necesitamos el permiso de su madre, padre o tutor. ¿Nos autoriza a publicar algunas en nuestro Estado y redes? Si prefiere que no, no hay ningún problema: solo díganos.';

test('los dos textos, con nombre y sin él, y la clase de sesión', () => {
  assert.equal(textoPedido('Ana', claseDeSesion('Sesión de pareja'), false), ADULTO);
  assert.equal(textoPedido('Ana', claseDeSesion('Infantil'), true), MENOR);
  assert.match(textoPedido('', claseDeSesion(''), false), /^¡Hola! Le saludamos.*las fotos de su sesión\. /);
  for (const [t, menor] of [['Infantil', true], ['XV', true], ['quinceañera', true], ['Cumpleaños infantil', true], ['Cumpleaños', false], ['Boda', false], ['', false]]) assert.equal(claseDeSesion('', t).menor, menor, t);
});

test('solo un nombre de verdad', () => {
  assert.equal(primerNombre('ana maría pérez'), 'Ana');
  assert.equal(primerNombre('JOSÉ'), 'José');
  for (const n of ['', '+18095550000', '🌸🌸', 'ana23', 'Cliente', 'Sra. Pérez', 'Mami', 'A']) assert.equal(primerNombre(n), '', n);
});

const PAREJA = { canal: 'web', nombre: 'Ana Prueba', categoria: 'Sesión de pareja' };
const enviada = { ok: true, modo: 'botones', estado: 'duda', origen: 'pregunta' };

test('la hoja trae el texto editable y no envía nada hasta «Enviar»', async () => {
  const p = monta({ ficha: PAREJA, respuestas: [dato('si'), dato('si'), enviada, dato('duda', { origen: 'pregunta' })] });
  await p.abreHoja();
  assert.equal(p.hoja().querySelector('[data-pf-texto]').value, ADULTO);
  assert.equal(p.hoja().querySelector('[data-pf-menor]').hasAttribute('checked'), false);
  assert.equal(p.enviadas().length, 0);
  await p.envia();
  assert.deepEqual(p.enviadas(), [{ action: 'permisoFotos', operation: 'pregunta', conversation_id: 'a', texto: ADULTO, menor: false, request_id: 'pedido-1' }]);
  assert.doesNotMatch(p.$('modal').className, /\bon\b/);
  assert.equal(p.marca().textContent, 'Pregunte antes de publicar');
  assert.match(p.avisos.at(-1), /Pregunta enviada/);
});

test('vista previa: botones en el oficial, números en WhatsApp Web', async () => {
  const of = monta({ ficha: { ...PAREJA, canal: 'oficial' }, respuestas: [dato('si'), dato('si')] });
  await of.abreHoja();
  const botones = [...of.hoja().querySelectorAll('.pf-respuesta')].map(x => x.textContent);
  assert.deepEqual(botones, ['Sí, publíquenlas', 'Prefiero que no']);
  const web = monta({ ficha: PAREJA, respuestas: [dato('si'), dato('si')] });
  await web.abreHoja();
  const vista = web.hoja().querySelector('.pf-vista').textContent;
  assert.match(vista, /Responda 1: Sí, publíquenlas/); assert.match(vista, /Responda 2: Prefiero que no/);
  assert.match(vista, /no salen botones/);
  assert.equal(web.hoja().querySelectorAll('.pf-respuesta').length, 0);
  await web.escribe(MALO + ' con veinte letras o más');
  assert.equal(web.hoja().querySelectorAll('img').length, 0);
});

test('menor: viene marcado según la sesión, cambia el texto y no pisa lo editado sin preguntar', async () => {
  let si = false;
  const p = monta({ ficha: { canal: 'web', nombre: 'Ana', categoria: 'Infantil' }, respuestas: [dato('duda'), dato('duda'), { ...enviada, modo: 'texto' }, dato('duda')], confirma: async () => si });
  await p.abreHoja();
  const texto = () => p.hoja().querySelector('[data-pf-texto]').value;
  assert.equal(texto(), MENOR);
  await p.menor(false); assert.doesNotMatch(texto(), /tutor/); assert.equal(p.preguntas.length, 0);
  await p.menor(true); assert.equal(texto(), MENOR);
  await p.escribe('Un texto escrito por mí, bien largo');
  await p.menor(false); assert.equal(texto(), 'Un texto escrito por mí, bien largo'); assert.equal(p.preguntas.length, 1);
  si = true; await p.menor(true); assert.equal(texto(), MENOR);
  await p.envia();
  assert.equal(p.enviadas()[0].menor, true);
});

test('el texto lleva de 20 a 900 letras', async () => {
  const p = monta({ ficha: PAREJA, respuestas: [dato('si'), dato('si')] });
  await p.abreHoja();
  for (const [t, vale] of [['corto', false], ['   a            ', false], ['x'.repeat(901), false], ['x'.repeat(20), true], ['x'.repeat(900), true]]) {
    await p.escribe(t);
    assert.equal(p.hoja().querySelector('[data-pf="enviar"]').hasAttribute('disabled'), !vale, t.length + ' letras');
  }
  await p.escribe('corto'); await p.envia();
  assert.equal(p.enviadas().length, 0);
});

test('doble toque: un solo envío', async () => {
  const p = monta({ ficha: PAREJA, respuestas: [dato('si'), dato('si')] });
  await p.abreHoja(); await p.envia(); await p.envia();
  assert.equal(p.enviadas().length, 1);
});

test('resultado incierto: «Mire el chat», sin reintento solo, y el mismo request_id al repetir', async () => {
  for (const mala of [RED, { ok: false, status: 500 }, { ok: false, status: 504, outcomeUnknown: true }]) {
    const p = monta({ ficha: PAREJA, respuestas: [dato('si'), dato('si'), mala, dato('si'), dato('si'), enviada, dato('duda', { origen: 'pregunta' })] });
    await p.abreHoja(); await p.envia();
    assert.match(p.hoja().textContent, /Mire el chat antes de repetir/);
    assert.equal(p.enviadas().length, 1);
    p.$('modal').className = 'modal';
    await p.detalle(); await p.botonModal('pedir'); await p.envia();
    assert.deepEqual(p.enviadas().map(x => x.request_id), ['pedido-1', 'pedido-1']);
  }
});

test('un 409 enseña el motivo del servidor', async () => {
  const p = monta({ ficha: PAREJA, respuestas: [dato('si'), dato('si'), { ok: false, status: 409, error: 'La plantilla todavía no está aprobada.' }] });
  await p.abreHoja(); await p.envia();
  assert.match(p.hoja().textContent, /La plantilla todavía no está aprobada\./);
  assert.match(p.$('modal').className, /\bon\b/);
});

test('oficial con más de 24 horas: plantilla aprobada, sin texto que editar', async () => {
  const p = monta({ ficha: { canal: 'oficial', fueraDeVentana: true, nombre: 'Ana' }, respuestas: [dato('si'), dato('si'), { ...enviada, modo: 'plantilla' }, dato('duda', { origen: 'pregunta' })] });
  await p.abreHoja();
  assert.equal(p.hoja().querySelector('textarea'), null);
  assert.match(p.hoja().textContent, /24 horas.*plantilla aprobada.*texto fijo/);
  await p.envia();
  assert.equal(p.enviadas().length, 1);
  assert.match(p.avisos.at(-1), /plantilla/);
});

test('si cambió el chat con la hoja abierta, no se envía', async () => {
  const p = monta({ ficha: PAREJA, respuestas: [dato('si'), dato('si'), dato('si')] });
  await p.abreHoja(); await p.abre('b'); await p.envia();
  assert.equal(p.enviadas().length, 0);
  assert.match(p.avisos.at(-1), /No se envió/);
});

test('no se ofrece con «no», «esperar», ya preguntado ni en otros canales', async () => {
  for (const [r, ficha] of [[dato('no'), PAREJA], [dato('esperar'), PAREJA], [dato('duda', { origen: 'pregunta' }), PAREJA], [dato('si'), { canal: null }]]) {
    const p = monta({ respuestas: [r, r], ficha });
    await p.abre('a'); await p.detalle();
    assert.equal(!!p.$('modal').querySelector('[data-pf="pedir"]'), false, r.estado);
  }
  const p = monta({ respuestas: [dato('duda', { origen: 'pregunta' })] });
  await p.abre('a'); await p.detalle();
  assert.match(p.$('modal').textContent, /Ya se le preguntó el 20 dic.*Falta su respuesta\./);
  const q = monta({ respuestas: [dato('duda', { origen: 'pregunta', mensaje_at: null })] });
  await q.abre('a'); await q.detalle();
  assert.match(q.$('modal').textContent, /Ya se le preguntó\. Falta su respuesta\./);
});

test('al reabrir el detalle se vuelve a leer: si ya se preguntó, no se ofrece otra vez', async () => {
  const p = monta({ respuestas: [dato('si'), dato('si'), dato('duda', { origen: 'pregunta' })], ficha: PAREJA });
  await p.abre('a'); await p.detalle(); await p.detalle();
  assert.equal(!!p.$('modal').querySelector('[data-pf="pedir"]'), false);
});

test('menor sin clase de sesión conocida: «su sesión»', () => {
  assert.match(textoPedido('', claseDeSesion(''), true), /las fotos de su sesión\. Como aparece un menor/);
});

test('si la lista o los volantes no se pueden leer, se dice', async () => {
  const p = monta({ respuestas: [dato('si'), RED] });
  await p.abre('a'); await p.panel.cargaLista(); await espera();
  assert.equal(p.panel.hayLista(), true);
  assert.match(p.$('pfLista').textContent, /No se pudo leer\. Pulse Actualizar\./);
  const q = monta({ jefe: true, respuestas: [{ ok: true, pendientes: [] }, RED] });
  await q.panel.cargaLista(); await espera();
  assert.match(q.$('pfLista').textContent, /No se pudieron leer las imágenes frenadas/);
});

test('si cambia la forma de envío con la hoja abierta, el primer toque no envía', async () => {
  for (const [antes, despues] of [[true, false], [false, true]]) {
    const ficha = { canal: 'oficial', fueraDeVentana: antes, nombre: 'Ana' };
    const p = monta({ ficha, respuestas: [dato('si'), dato('si'), enviada, dato('duda', { origen: 'pregunta' })] });
    await p.abreHoja();
    ficha.fueraDeVentana = despues;
    await p.envia();
    assert.equal(p.enviadas().length, 0);
    assert.match(p.hoja().textContent, /Cambió la forma de envío\. Revise antes de enviar\./);
    assert.equal(!!p.hoja().querySelector('textarea'), !despues);
    await p.envia();
    assert.equal(p.enviadas().length, 1);
  }
});

test('tras un incierto, un 409 no cambia el request_id y el texto queda fijo', async () => {
  const en409 = { ok: false, status: 409, error: 'Todavía se está enviando.' };
  const p = monta({ ficha: PAREJA, respuestas: [dato('si'), dato('si'), { ok: false, status: 500 }, dato('si'), en409, dato('si'), en409] });
  await p.abreHoja(); await p.envia();
  assert.equal(p.hoja().querySelector('textarea').hasAttribute('readonly'), true);
  assert.equal(p.hoja().querySelector('[data-pf-menor]').hasAttribute('disabled'), true);
  await p.envia();
  assert.match(p.hoja().textContent, /Todavía se está enviando\. Mire el chat antes de repetir\./);
  p.$('modal').className = 'modal';
  await p.detalle(); await p.botonModal('pedir'); await p.envia();
  assert.deepEqual(p.enviadas().map(x => x.request_id), ['pedido-1', 'pedido-1', 'pedido-1']);
});

test('el canal de la ficha abierta: oficial, WhatsApp Web, Instagram y red oculta', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  // index.html va con CRLF o LF: se normaliza antes de recortar cada función entera.
  const plano = html.replace(/\r\n/g, '\n');
  const funcion = nombre => { const a = plano.indexOf('\nfunction ' + nombre + '('), b = plano.indexOf('\n}\n', a); assert.ok(a >= 0 && b > a, nombre); return plano.slice(a, b + 3); };
  const unaLinea = plano.match(/\nfunction esOficial\(c\)\{.*\}\n/)[0];
  const codigo = unaLinea + ['canalDe', 'redOculta', 'datosPedidoDePermiso'].map(funcion).join('');
  const canal = (source, redes = true) => new Function('sel', 'CANALES', 'REDES_ACTIVAS', 'ultimoDelCliente', 'nombreReal', codigo + "return datosPedidoDePermiso('a').canal;")(
    { id: 'a', source }, { whatsapp_cloud: 1, whatsapp_qr: 1, instagram: 1, facebook: 1, marketplace: 1 }, redes, () => null, () => 'Ana');
  assert.equal(canal('whatsapp_cloud'), 'oficial');
  assert.equal(canal('whatsapp_qr'), 'web');
  assert.equal(canal('whatsapp_qr_plaza'), 'web');
  assert.equal(canal('instagram'), null);
  assert.equal(canal('instagram', false), null);
  const fuera = horas => new Function('sel', 'CANALES', 'REDES_ACTIVAS', 'ultimoDelCliente', 'nombreReal', codigo + "return datosPedidoDePermiso('a').fueraDeVentana;")(
    { id: 'a', source: 'whatsapp_cloud' }, { whatsapp_cloud: 1 }, true, () => Date.now() - horas * 3600000, () => 'Ana');
  assert.equal(fuera(23.85), false);
  assert.equal(fuera(23.95), true);
});

// ---- Lo que pidió la revisión ----
test('solo se cita `dicho`; sin él no hay «Lo que escribió», y la voz se nombra', async () => {
  const ver = async extra => {
    const r = dato('no', extra), p = monta({ respuestas: [r, r, r] });
    await p.abre('a'); await p.detalle(); await p.panel.puedePublicar('a');
    return [p.$('modal').textContent, p.avisos[0]];
  };
  let [cuadro, aviso] = await ver({});
  assert.match(cuadro, /Lo que escribió.*porfavor no publicar esas fotos/); assert.match(aviso, /«porfavor no publicar esas fotos»/);
  assert.doesNotMatch(cuadro + aviso, /Explicación del sistema/);
  [cuadro, aviso] = await ver({ dicho: null });
  assert.doesNotMatch(cuadro + aviso, /Lo que escribió|Escribió|Explicación del sistema|«/);
  [cuadro, aviso] = await ver({ origen: 'voz' });
  assert.match(cuadro, /Dijo en una nota de voz/); assert.match(aviso, /Dijo en una nota de voz: «porfavor/);
  [cuadro] = await ver({ origen: 'voz', dicho: null });
  assert.match(cuadro, /Dijo en una nota de voz/);
});

test('«esperar» con publicar: true se permite y no lleva marca', async () => {
  const p = monta({ respuestas: [dato('esperar', { publicar: true, desde: '2026-12-01' }), dato('esperar', { publicar: true })] });
  await p.abre('a');
  assert.equal(p.marca().textContent, '');
  assert.equal(await p.panel.puedePublicar('a'), true);
  assert.equal(p.avisos.length, 0);
});

test('`pregunta` sin respuesta: al vencer queda incierto, con el mismo request_id y sin «Enviando…»', async () => {
  const nunca = new Promise(() => {});
  const p = monta({ tope: 5, ficha: PAREJA, respuestas: [dato('si'), dato('si'), nunca, dato('si'), enviada, dato('duda', { origen: 'pregunta' })] });
  await p.abreHoja(); await p.envia();
  await new Promise(r => setTimeout(r, 30)); await espera();
  assert.match(p.hoja().textContent, /Mire el chat antes de repetir/);
  assert.equal(p.hoja().querySelector('[data-pf="enviar"]').textContent, 'Enviar');
  await p.envia();
  assert.deepEqual(p.enviadas().map(x => x.request_id), ['pedido-1', 'pedido-1']);
});

test('`marca` sin respuesta: al vencer dice «Sin confirmar» y se puede volver a tocar', async () => {
  const p = monta({ tope: 5, jefe: true, respuestas: [dato('si'), dato('si'), new Promise(() => {}), dato('si')] });
  await p.abre('a'); await p.detalle(); await p.botonModal('no');
  await new Promise(r => setTimeout(r, 30)); await espera();
  assert.match(p.avisos.at(-1), /Sin confirmar/);
  assert.equal(p.$('modal').querySelector('[data-pf="no"]').hasAttribute('disabled'), false);
});

test('quien no puede deshacer un «no» confirma antes de marcarlo', async () => {
  let si = false;
  const p = monta({ respuestas: [dato('si'), dato('si'), dato('no', { dicho: null })], confirma: async () => si });
  await p.abre('a'); await p.detalle(); await p.botonModal('no');
  assert.match(p.preguntas[0], /Solo el dueño o un administrador/);
  assert.equal(p.pedidas.filter(x => x.operation === 'marca').length, 0);
  si = true; await p.botonModal('no');
  assert.equal(p.pedidas.filter(x => x.operation === 'marca').length, 1);
  const q = monta({ jefe: true, respuestas: [dato('si'), dato('si'), dato('no')] });
  await q.abre('a'); await q.detalle(); await q.botonModal('no');
  assert.equal(q.preguntas.length, 0);
});

test('lectura fallida: aviso discreto con «Reintentar», y el menú sigue', async () => {
  const p = monta({ respuestas: [RED, dato('no')] });
  await p.abre('a');
  assert.match(p.marca().textContent, /No se pudo comprobar el permiso/);
  assert.equal(p.$('masPermiso').hidden, false);
  const b = p.marca().querySelector('[data-pf="releer"]');
  assert.equal(b.textContent, 'Reintentar');
  p.marca().onclick({ target: b }); await espera();
  assert.equal(p.marca().textContent, 'No publicar sus fotos');
});

test('cuando llega la transcripción de una nota de voz se vuelve a leer, aunque no sea la última', async () => {
  const p = monta({ respuestas: [dato('si'), dato('no')] });
  await p.abre('a');
  const msgs = [{ id: 'v1', direction: 'in' }, { id: 'm2', direction: 'in' }];
  p.panel.mira('a', msgs); p.panel.mira('a', msgs);
  assert.equal(p.pedidas.length, 1);
  p.panel.mira('a', [{ ...msgs[0], audio_transcript: 'no las publiquen' }, msgs[1]]); await espera();
  assert.equal(p.pedidas.length, 2);
  assert.equal(p.marca().textContent, 'No publicar sus fotos');
});

test('en la lista, a quien ya se le preguntó sale «Falta su respuesta» con el día', async () => {
  const p = monta({ respuestas: [{ ok: true, pendientes: [{ conversation_id: 'x', nombre: 'Luis', estado: 'duda', origen: 'pregunta', mensaje_at: '2026-12-20T19:00:00Z', dicho: null }] }] });
  await p.panel.cargaLista(); await espera();
  const t = p.$('pfLista').textContent;
  assert.match(t, /Falta su respuesta/); assert.match(t, /Se le preguntó el 20 dic/);
  assert.doesNotMatch(t, /«|Pregunte antes/);
});

const leePagina = () => readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const funcionDe = (html, nombre) => { const a = html.indexOf('\nasync function ' + nombre + '('), b = html.indexOf('\n}\n', a); assert.ok(a >= 0 && b > a, nombre); return html.slice(a, b + 3); };

function publicador(permiso) {
  const { document } = parseHTML('<html><body><div id="modal"></div></body></html>');
  globalThis.document = document; globalThis.localStorage = { getItem: () => JSON.stringify(['instagram_historia', 'facebook_muro']), setItem() {} };
  URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => {};
  const guardado = new Map(), encoladas = [];
  const store = { all: async () => [...guardado.values()].map(j => structuredClone({ ...j, blob: null })), put: async js => { for (const j of js) guardado.set(j.id, { ...j }); }, del: async id => guardado.delete(id) };
  const pub = creaPublicador({ esc, avisa() {}, problemaVideo: async () => '', paleta: ['#000'], fuentes: ['x'], permiso,
    cierraModal: () => { document.getElementById('modal').className = 'modal'; },
    abreModal: h => { const m = document.getElementById('modal'); m.className = 'modal on'; m.innerHTML = '<div class="caja">' + h + '</div>'; return m; },
    llama: async () => ({ ok: true, data: { linea: '1', listo: true, conteo: { todos: { total: 5 } }, redes: { instagram: { lista: true }, facebook: { lista: true } } } }),
    encola: async piezas => { encoladas.push(...piezas); await Cola.crear({ store, preparar: null, publicar: null, consultar: null }).add(piezas); } });
  const pulsa = async () => { document.querySelector('[data-ep-publica]').dispatchEvent(new document.defaultView.Event('click', { bubbles: true })); for (let i = 0; i < 20; i++) await espera(); };
  const abre = async (origen, n = 2) => { pub.foto(Array.from({ length: n }, () => new Blob(['x'], { type: 'image/jpeg' })), origen); await espera(); document.querySelector('textarea').value = 'mi texto'; };
  return { document, store, encoladas, abre, pulsa };
}

test('el origen de cada foto llega a `statusPost`, con sus redes, aunque se recargue la página', async () => {
  const preguntados = [], p = publicador(async id => { preguntados.push(id); return true; });
  await p.abre({ conversacion: 'chat-1', mensajes: ['m-1', 'm-2'] }); await p.pulsa();
  assert.deepEqual(preguntados, ['chat-1']);
  const stqPrepara = new Function('comprimeHdPuente', 'miniaturaParaEnviar', 'subeEnTrozos', 'fotogramaDeVideo', 'vistasDe', funcionDe(leePagina(), 'stqPrepara') + 'return stqPrepara;')(
    async () => ({ type: 'image/jpeg' }), async () => '', async () => ({ ok: true, cuerpo: { media_ref: 'r' } }), null, null);
  const cuerpos = [];
  const cola = Cola.crear({ store: p.store, preparar: (j, progreso) => stqPrepara(j, progreso, () => true), consultar: async () => ({ ok: true, data: [] }),
    publicar: async c => { cuerpos.push(c); return { ok: true, data: { id: 's' + cuerpos.length, status: 'pending' } }; } });
  await cola.run();
  assert.deepEqual(cuerpos.map(c => [c.permiso_conversacion, c.permiso_mensaje, c.redes]), [['chat-1', 'm-1', ['instagram_historia', 'facebook_muro']], ['chat-1', 'm-2', ['instagram_historia', 'facebook_muro']]]);
});

test('al pulsar «Publicar» se vuelve a preguntar: si cambió, no sale y la ventana queda como estaba', async () => {
  let deja = false;
  const p = publicador(async () => deja);
  await p.abre({ conversacion: 'chat-1', mensajes: ['m-1', 'm-2'] }); await p.pulsa();
  assert.equal(p.encoladas.length, 0);
  assert.match(p.document.getElementById('modal').className, /\bon\b/);
  assert.equal(p.document.querySelector('textarea').value, 'mi texto');
  assert.equal(p.document.querySelector('[data-ep-publica]').disabled, false);
  deja = true; await p.pulsa();
  assert.equal(p.encoladas.length, 2);
});

test('sin origen (fotos del equipo) no se pregunta ni se añade nada', async () => {
  const p = publicador(async () => { throw new Error('no debe preguntar'); });
  await p.abre(undefined, 1); await p.pulsa();
  assert.equal(p.encoladas.length, 1);
  assert.equal('permiso_conversacion' in p.encoladas[0], false);
});

test('«Estado y redes» y «Subir a mi estado» entregan de qué chat y mensaje sale cada foto', async () => {
  const html = leePagina(), recibido = [];
  const PUBLICADOR = { foto: (b, o) => recibido.push([b, o]) }, PERMISO_FOTOS = { puedePublicar: async () => true };
  const traer = async url => { if (url === 'rota') throw new Error('x'); return { blob: async () => url }; };
  const publica = new Function('sel', 'fotoDelChat', 'MAX_PIEZAS', 'avisoDePersona', 'CONVS_TODAS', 'avisa', 'esBajoDemanda', 'adjuntoDe', 'fetch', 'createImageBitmap', 'enAltaCalidad', 'modoSeleccion', 've', 'PUBLICADOR', 'PERMISO_FOTOS',
    funcionDe(html, 'publicaFotosDelChat') + 'return publicaFotosDelChat;')({ id: 'chat-1' }, () => true, 50, () => '', [], () => {}, () => false, m => ({ url: m.url }), traer,
    async () => ({ close() {} }), () => true, false, () => {}, PUBLICADOR, PERMISO_FOTOS);
  await publica([{ id: 'm1', url: 'a' }, { id: 'm2', url: 'rota' }, { id: 'm3', url: 'c' }]);
  assert.deepEqual(recibido.pop(), [['a', 'c'], { conversacion: 'chat-1', mensajes: ['m1', 'm3'] }]);
  const a = html.indexOf('  if (botonEstado) botonEstado.onclick = async () => {'), b = html.indexOf('  const actualizaEnviar = () => {', a);
  const boton = { isConnected: true }, modal = { classList: { contains: () => true } };
  new Function('botonEstado', 'sel', 'chatOrigen', '$', 'PERMISO_FOTOS', 'imagenesParaEstado', 'adjuntoDe', 'urlDeMedio', 'fetch', 'avisa', 'cierraModal', 'saleSeleccion', 've', 'PUBLICADOR', html.slice(a, b))(
    boton, { id: 'chat-2' }, 'chat-2', () => modal, PERMISO_FOTOS, [{ id: 'n1', url: 'a' }, { id: 'n2' }, { id: 'n3', url: 'c' }], m => ({ url: m.url }), async () => '', traer, () => {}, () => {}, () => {}, () => {}, PUBLICADOR);
  await boton.onclick();
  assert.deepEqual(recibido.pop(), [['a', 'c'], { conversacion: 'chat-2', mensajes: ['n1', 'n3'] }]);
});

test('un chat abierto mientras el servidor era anterior se recupera solo pasado el minuto', async () => {
  let reloj = Date.parse('2026-12-25T12:00:00Z');
  const p = monta({ respuestas: [VIEJO, dato('no'), dato('no')], ahora: () => reloj });
  await p.abre('a'); await p.abre('b');
  assert.equal(p.pedidas.length, 1);
  const msgs = [{ id: 'm1', direction: 'in' }];
  p.panel.mira('b', msgs);
  reloj += 61000;
  p.panel.mira('b', msgs); p.panel.mira('b', msgs); await espera();
  assert.equal(p.pedidas.length, 2);
  assert.equal(p.marca().textContent, 'No publicar sus fotos');
  p.marca().onclick({ target: p.marca().querySelector('button') }); await espera();
  assert.ok(p.$('modal').querySelector('.pf-det'));
});

test('en la lista, un «esperar» ya cumplido no sale aunque no venga `publicar`', async () => {
  const fila = (nombre, desde) => ({ conversation_id: nombre, nombre, estado: 'esperar', desde, origen: 'texto' });
  const p = monta({ ahora: () => Date.parse('2026-12-25T15:00:00Z'), respuestas: [{ ok: true, pendientes: [fila('Pasada', '2026-12-25'), fila('Futura', '2027-01-05'), fila('Sinfecha', null)] }] });
  await p.panel.cargaLista(); await espera();
  const t = p.$('pfLista').textContent;
  assert.doesNotMatch(t, /Pasada/); assert.match(t, /Futura/); assert.match(t, /Sinfecha/);
  assert.equal(p.panel.cuentaLista(), 2);
});

test('si la pregunta venció pero ya consta, «Enviar» no dice que no se envió', async () => {
  const p = monta({ ficha: PAREJA, respuestas: [dato('si'), dato('si'), { ok: false, status: 500 }, dato('duda', { origen: 'pregunta' })] });
  await p.abreHoja(); await p.envia(); await p.envia();
  assert.match(p.hoja().textContent, /La pregunta ya consta\. Mire el chat antes de repetir\./);
  assert.equal(p.enviadas().length, 1);
});

test('lo que manda el servidor: `dicho_voz` y el día en que se preguntó (`preguntado_at`)', async () => {
  const voz = dato('no', { origen: 'pregunta', dicho: 'no, gracias', dicho_voz: true });
  const p = monta({ respuestas: [voz, voz] });
  await p.abre('a'); await p.detalle();
  assert.match(p.$('modal').textContent, /Dijo en una nota de voz/);
  const q = dato('duda', { origen: 'pregunta', preguntado_at: '2026-12-18T15:00:00Z', mensaje_at: null });
  const r = monta({ respuestas: [q, q, { ok: true, pendientes: [{ ...q, conversation_id: 'x', nombre: 'Luis' }] }] });
  await r.abre('a'); await r.detalle();
  assert.match(r.$('modal').textContent, /Ya se le preguntó el 18 dic/);
  await r.panel.cargaLista(); await espera();
  assert.match(r.$('pfLista').textContent, /Se le preguntó el 18 dic/);
});

// ---- Lista y volantes ----
test('la lista de pendientes: nombre, texto, fecha y «Abrir chat», todo escapado', async () => {
  const p = monta({ respuestas: [{ ok: true, pendientes: [{ conversation_id: 'c1', nombre: MALO, estado: 'no', texto: MALO, mensaje_at: '2026-12-20T19:00:00Z' }] }] });
  await p.panel.cargaLista(); await espera();
  const l = p.$('pfLista');
  assert.equal(l.querySelectorAll('img').length, 0);
  assert.match(l.textContent, /20 dic/);
  assert.match(l.textContent, /No publicar sus fotos/);
  assert.equal(l.querySelector('[data-avi-chat]').getAttribute('data-avi-chat'), 'c1');
  assert.equal(p.panel.hayLista(), true);
  assert.deepEqual(p.pedidas.map(x => x.operation), ['lista'], 'sin ser dueño no se piden volantes');
});

test('la lista con un servidor anterior no aparece', async () => {
  const p = monta({ respuestas: [VIEJO], jefe: true });
  await p.panel.cargaLista(); await espera();
  assert.equal(p.panel.hayLista(), false);
  assert.equal(p.$('pfLista').textContent, '');
});

test('volantes frenados: miniatura, confirmación y se vuelve a leer', async () => {
  let si = false;
  const volantes = { ok: true, pendientes: [{ sha256: 'abc', media_id: 'fbs:1', enviados: 5, objetan: 1 }] };
  const p = monta({ jefe: true, confirma: async () => si, respuestas: [{ ok: true, pendientes: [] }, volantes, { ok: true }, { ok: true, pendientes: [] }, { ok: true, pendientes: [] }] });
  await p.panel.cargaLista(); await espera();
  assert.equal(p.$('pfLista').querySelector('img').getAttribute('src'), 'blob:fbs:1');
  assert.ok(p.$('pfLista').querySelector('img').getAttribute('alt'));
  await p.pulsa('[data-pf="volante"]');
  assert.equal(p.pedidas.length, 2);
  si = true; await p.pulsa('[data-pf="volante"]');
  assert.deepEqual(p.pedidas[2], { action: 'permisoFotos', operation: 'volante', sha256: 'abc', valor: true });
  assert.equal(p.$('pfLista').querySelector('[data-pf="volante"]'), null);
});

// ---- La página ----
const lee = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
test('las dos pantallas son idénticas, cargan el módulo y frenan los dos caminos', () => {
  const t = lee('index.html').replace(/\r\n/g, '\n');
  assert.equal(lee('index.html'), lee('v2.html'));
  assert.match(t, /from '\.\/permiso-fotos-view\.mjs\?v=583'/);
  assert.match(t, /href="\.\/permiso-fotos\.css\?v=584"/);
  assert.match(t, /c\.action === 'permisoFotos' && \['lee', 'lista', 'volantes'\]\.includes\(c\.operation\)/);
  assert.match(t, /data-mas="permiso"/);
  assert.match(t, /PERMISO_FOTOS\.olvida\(\)/);
  const reenvio = t.slice(t.indexOf('botonEstado.onclick'), t.indexOf('const actualizaEnviar'));
  assert.match(reenvio, /PERMISO_FOTOS\.puedePublicar/);
  assert.ok(reenvio.indexOf('puedePublicar') < reenvio.indexOf('fetch('), 'frena antes de bajar la foto');
  assert.doesNotMatch(lee('permiso-fotos-view.mjs'), /^import /m);
});

const pagina = lee('index.html').replace(/\r\n/g, '\n');
const funcion = pagina.slice(pagina.indexOf('async function publicaFotosDelChat('), pagina.indexOf('// Los mensajes elegidos, en el orden del hilo'));
async function publica(puede, { cambiaChat = false } = {}) {
  const pasos = [], estado = { sel: { id: 'a' } };
  const deps = { fotoDelChat: () => true, MAX_PIEZAS: 50, avisoDePersona: () => '', CONVS_TODAS: [], avisa: t => pasos.push(t), esBajoDemanda: () => false, adjuntoDe: m => ({ url: m.url }),
    fetch: async url => { pasos.push('baja'); if (cambiaChat) estado.sel = { id: 'b' }; return { blob: async () => url }; }, createImageBitmap: async () => ({ width: 1600, height: 1067, close() {} }),
    enAltaCalidad: () => true, modoSeleccion: false, ve: v => pasos.push(v), PUBLICADOR: { foto: () => pasos.push('publicador') },
    PERMISO_FOTOS: { puedePublicar: async id => { pasos.push('pregunta ' + id); return puede(pasos); } } };
  // «sel» es una variable de la página que puede cambiar a mitad: se lee siempre la de ahora.
  const f = new Function('estado', ...Object.keys(deps), funcion.replace(/\bsel\b/g, 'estado.sel') + 'return publicaFotosDelChat;')(estado, ...Object.values(deps));
  await f([{ url: 'a' }]);
  return pasos;
}
test('el botón de la foto y la selección preguntan antes de bajar y otra vez antes de abrir el publicador', async () => {
  assert.deepEqual(await publica(() => true), ['pregunta a', 'baja', 'pregunta a', 'estados', 'publicador']);
  assert.deepEqual(await publica(() => false), ['pregunta a']);
  assert.deepEqual(await publica(p => !p.includes('baja')), ['pregunta a', 'baja', 'pregunta a']);
  assert.deepEqual(await publica(() => true, { cambiaChat: true }), ['pregunta a', 'baja', 'No se publicó']);
});

test('«Cancelar» mientras se comprueba no publica, aunque se abra otro cuadro', async () => {
  let contesta;
  const p = publicador(() => new Promise(r => { contesta = r; }));
  await p.abre({ conversacion: 'chat-1', mensajes: ['m-1'] }, 1); await p.pulsa();
  const m = p.document.getElementById('modal');
  m.className = 'modal on'; m.innerHTML = '<div class="caja" id="otro">Otro cuadro</div>';
  contesta(true); for (let i = 0; i < 20; i++) await espera();
  assert.equal(p.encoladas.length, 0);
  assert.match(m.className, /\bon\b/);
  assert.ok(p.document.getElementById('otro'));
});

test('tras un freno por el permiso, «Reintentar» vuelve a subir la foto', async () => {
  const guardado = new Map(), store = { all: async () => [...guardado.values()], put: async js => { for (const j of [].concat(js)) guardado.set(j.id, j); }, del: async id => guardado.delete(id) };
  const enviados = []; let subidas = 0;
  const cola = Cola.crear({ store, consultar: async () => ({ ok: true, data: [] }), preparar: async () => ({ ok: true, cuerpo: { media_upload_id: 's' + ++subidas } }),
    publicar: async c => { enviados.push(c.media_upload_id); return enviados.length === 1 ? { ok: false, status: 409, error: 'No publicar' } : { ok: true, data: { id: 'st', status: 'pending' } }; } });
  await cola.add([{ id: 'a', created_at: new Date().toISOString(), kind: 'image', blob: new Blob(['x']), permiso_conversacion: 'chat-1', permiso_mensaje: 'm-1' }]);
  await cola.run(); await cola.retry('a');
  assert.deepEqual(enviados, ['s1', 's2']);
});

test('una foto del disco frenada por parecido también se vuelve a subir al reintentar; otro 409 conserva la subida', async () => {
  for (const [code, esperado] of [['permiso_fotos', ['s1', 's2']], ['otro_rechazo', ['s1', 's1']]]) {
    const filas = new Map(), enviados = []; let subidas = 0;
    const store = { all: async () => [...filas.values()].map(j => ({ ...j })), put: async js => { for (const j of [].concat(js)) filas.set(j.id, { ...j }); }, del: async id => { filas.delete(id); } };
    const cola = Cola.crear({ store, consultar: async () => ({ ok: true, data: [] }), preparar: async () => ({ ok: true, cuerpo: { media_upload_id: 's' + ++subidas } }),
      publicar: async c => { enviados.push(c.media_upload_id); return enviados.length === 1 ? { ok: false, status: 409, code, error: 'No' } : { ok: true, data: { id: 'st', status: 'pending' } }; } });
    await cola.add([{ id: 'a', created_at: new Date().toISOString(), kind: 'image', blob: new Blob(['x']) }]);
    await cola.run(); await cola.retry('a');
    assert.deepEqual(enviados, esperado, code);
  }
});

test('sin WhatsApp Web, la foto sacada de un chat espera sin volver a subirse', async () => {
  const filas = new Map(), enviados = []; let subidas = 0, reloj = Date.now();
  const store = { all: async () => [...filas.values()].map(j => ({ ...j })), put: async js => { for (const j of [].concat(js)) filas.set(j.id, { ...j }); }, del: async id => { filas.delete(id); } };
  const cola = Cola.crear({ store, ahora: () => reloj, consultar: async () => ({ ok: true, data: [] }), preparar: async () => ({ ok: true, cuerpo: { media_upload_id: 's' + ++subidas } }),
    publicar: async c => { enviados.push(c.media_upload_id); return enviados.length < 3 ? { ok: false, status: 409, code: 'wa_web_offline', error: 'WhatsApp Web no está conectado.' } : { ok: true, data: { id: 'st', status: 'pending' } }; } });
  await cola.add([{ id: 'a', created_at: new Date(reloj).toISOString(), kind: 'video', blob: new Blob(['x']), permiso_conversacion: 'chat-1', permiso_mensaje: 'm-1' }]);
  await cola.run(); reloj += 11000; await cola.run(); reloj += 11000; await cola.run();
  assert.deepEqual(enviados, ['s1', 's1', 's1']);
  assert.equal(cola.snapshot()[0].phase, 'accepted');
});

test('una respuesta buena acaba con lo de «servidor anterior»', () => {
  const t = lee('permiso-fotos-view.mjs');
  assert.equal(t.split('conocido = true; anteriorHasta = 0;').length, 3);
});
