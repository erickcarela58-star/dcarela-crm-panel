// El buscador de todo, el menú corto y los recorridos. Lo que se ve en pantalla se prueba además con el banco (e2e/banco-agenda.cjs del servidor).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as G from '../guia-crm.mjs';
import { GRUPOS_MENU, agrupaMenu } from '../panel-vistas.mjs';

const pagina = fs.readFileSync(new URL('../v2.html', import.meta.url), 'utf8');
const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const ids = GRUPOS_MENU.flatMap(([, e]) => e.flatMap(([, v]) => v.map(([id]) => id)));
const grupos = agrupaMenu(ids.map(id => ({ id, nombre: id, icono: '' })));

test('el menú corto deja a la vista lo de cada día y no pierde ninguna pantalla', () => {
  const { diarias, resto } = G.menuSencillo(grupos);
  assert.deepEqual(diarias.map(e => e.nombre), ['Hoy', 'Conversaciones', 'Agenda', 'Agentes', 'Clientes', 'Conectar redes']);
  const todas = [...diarias, ...resto.flatMap(g => g.entradas)].flatMap(e => e.vistas.map(v => v.id));
  assert.deepEqual([...todas].sort(), [...ids].sort());
  assert.ok(resto.every(g => g.entradas.length));
  assert.deepEqual(G.menuSencillo([]), { diarias: [], resto: [] });
});

test('se encuentra con las palabras de quien atiende, con o sin tildes', () => {
  const primero = q => G.buscaTodo(q)[0]?.id;
  for (const [q, id] of [['mover una cita', 'mover'], ['cambiar la fecha de una sesión', 'mover'], ['reagendar', 'mover'], ['AGENDAR', 'agendar'], ['quién falta por contestar', 'responder'], ['cuanto debe', 'debe'], ['recibo', 'factura'], ['flyer', 'crear'], ['vincular whatsapp', 'canales'], ['subir una historia', 'estado']]) assert.equal(primero(q), id, q);
  assert.equal(G.buscaTodo('').length, 6);
  assert.deepEqual(G.buscaTodo('zzz').map(r => r.tipo), ['mensajes']);
});

test('encuentra pantallas y clientes, y siempre ofrece buscar en los chats', () => {
  const pantallas = [{ id: 'plantillas', nombre: 'Plantillas', entrada: 'Campañas', ayuda: 'Mensajes aprobados por Meta' }], clientes = [{ id: 'c1', nombre: 'Yadira Báez', telefono: '18095550106' }, { id: 'c2', nombre: 'Ana <b>', telefono: '18095550107' }];
  const b = q => G.buscaTodo(q, { pantallas, clientes });
  assert.deepEqual(b('plantillas')[0], { tipo: 'pantalla', id: 'plantillas', texto: 'Plantillas', nota: 'Pantalla, en Campañas' });
  assert.equal(b('baez')[0].id, 'c1'); assert.equal(b('809-555-0106')[0].id, 'c1'); assert.equal(b('meta')[0].id, 'plantillas');
  assert.deepEqual(b('baez').at(-1), { tipo: 'mensajes', id: 'baez', texto: 'Buscar «baez» en los chats', nota: 'En nombres, teléfonos y mensajes' });
  assert.ok(G.buscaTodo('ana', { clientes: Array.from({ length: 3000 }, (_, i) => ({ id: i, nombre: 'Ana ' + i, telefono: '' })) }).length <= 9);
  const html = G.resultadosHtml(b('ana'), esc); assert.doesNotMatch(html, /Ana <b>/); assert.match(html, /aria-selected="true"/);
  assert.match(G.resultadosHtml([], esc), /No encontré nada/);
});

test('cada acción lleva a una pantalla que existe y cada recorrido señala piezas de la página', () => {
  for (const a of G.ACCIONES) assert.ok(ids.includes(a.vista), a.id);
  for (const [id, pasos] of Object.entries(G.RECORRIDOS)) {
    assert.ok(ids.includes(id)); assert.ok(pasos.length <= 5, 'corto');
    for (const p of pasos) for (const [, marca] of p.en.matchAll(/#([A-Za-z]\w+)|\[(?:data-)[\w-]+/g)) if (marca && !marca.startsWith('vista')) assert.ok(pagina.includes(marca), marca);
  }
  // Las acciones que hacen algo más que abrir la pantalla están conectadas; ninguna envía.
  const hacer = pagina.slice(pagina.indexOf('const HACER_CRM = {'), pagina.indexOf('const BUSCA_TODO'));
  for (const id of ['agendar', 'mover', 'responder', 'nuevo']) assert.match(hacer, new RegExp('\\b' + id + ':'));
  assert.doesNotMatch(hacer, /llama\(|envia/);
  assert.equal(pagina, fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8'));
});

test('lo ya visto no se vuelve a ofrecer, y sin almacenamiento no falla', () => {
  const m = new Map(), almacen = { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  G.anotaVisto('agenda', almacen); G.anotaVisto('hoy', almacen); G.anotaVisto('agenda', almacen);
  assert.deepEqual([...G.leeVistos(almacen)], ['agenda', 'hoy']);
  const roto = { getItem() { throw Error(); }, setItem() { throw Error(); } };
  G.anotaVisto('hoy', roto); assert.equal(G.leeVistos(roto).size, 0);
});

test('el cuadro se maneja con el teclado y devuelve el foco', () => {
  const { parseHTML } = createRequire(import.meta.url)('linkedom');
  const { document, Event } = parseHTML('<html><body><button id="b"></button></body></html>');
  const elegidos = [], c = G.creaBuscaTodo({ esc, doc: document, fuentes: () => ({}), alElegir: r => elegidos.push(r.id) });
  const HTMLElement = Object.getPrototypeOf(Object.getPrototypeOf(document.body)); if (!HTMLElement.scrollIntoView) document.defaultView.Element.prototype.scrollIntoView = () => {};
  c.abre(); c.abre(); assert.equal(document.querySelectorAll('.gc-velo').length, 1, 'no se abre dos veces');
  const tecla = key => { const e = new Event('keydown', { bubbles: true, cancelable: true }); e.key = key; document.querySelector('.gc-caja input').dispatchEvent(e); };
  tecla('ArrowDown'); tecla('Enter'); assert.deepEqual(elegidos, [G.buscaTodo('')[1].id]); assert.equal(c.abierto(), false);
  c.abre(); tecla('Escape'); assert.equal(c.abierto(), false); assert.equal(elegidos.length, 1);
});

test('en el teléfono quedan a un toque Hoy, Chats, Agenda, Agentes y Clientes', () => {
  assert.deepEqual(G.barraTelefono(grupos).map(v => [v.id, v.nombre]), G.BARRA_TEL);
  assert.match(pagina, /id="barraTel"/);
});

test('la barra del teléfono no ofrece lo que esa persona no tiene', () => {
  const pocos = agrupaMenu(['conversations', 'agenda', 'estados'].map(id => ({ id, nombre: id, icono: '' })));
  assert.deepEqual(G.barraTelefono(pocos).map(v => v.id), ['conversations', 'agenda']);
});

test('lo que la cabecera estrecha del chat quita (buscar, agendar, etapa) sigue en «Más opciones»', () => {
  const css = fs.readFileSync(new URL('../crm-chat.css', import.meta.url), 'utf8');
  assert.match(css, /\.cabecera :is\(#masBuscar,#masAgendar,#masCotizar\)\{display:block\}/); assert.match(css, /\.cabecera #masEtapa\{display:block\}/);
  for (const mas of ['buscar', 'agendar', 'etapa']) assert.ok(pagina.includes('data-mas="' + mas + '"'));
});

test('«Ya la conozco» quita la invitación de todas las pantallas y la ayuda sigue ofreciendo el recorrido', () => {
  assert.ok(pagina.includes("leeVistos().has('*')"));
  assert.ok(pagina.includes("anotaVisto(no.dataset.gcNo); if (no.dataset.gcNo !== VISTO_MANUAL) anotaVisto('*'); quitaInvitacion();"));
  assert.ok(pagina.includes('#ayudaEnsena'));
  const guardado = new Map(), almacen = { getItem:k => guardado.get(k) ?? null, setItem:(k, v) => guardado.set(k, v) };
  G.anotaVisto('hoy', almacen); G.anotaVisto('*', almacen);
  assert.deepEqual([...G.leeVistos(almacen)], ['hoy', '*']);
});
test('quien atiende ve a diario solo lo suyo; lo de quien dirige sigue en «Más opciones»', () => {
  const { diarias, resto } = G.menuSencillo(grupos, false), ids = l => l.flatMap(e => e.vistas.map(v => v.id));
  for (const id of G.DE_QUIEN_DIRIGE) { assert.ok(!ids(diarias).includes(id)); assert.ok(resto.some(g => ids(g.entradas).includes(id))); }
  assert.ok(!G.barraTelefono(grupos, false).some(v => v.id === 'agentes'));
});
