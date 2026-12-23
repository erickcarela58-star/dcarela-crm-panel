// Las horas de la Agenda en el panel. Datos inventados; el servidor es de mentira.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { creaSelectorHoras, choquesPorFicha, chipChoque, avisoChoques, duracionTexto, estadoDeHora, horaCorta, pintaHoras, valorLocal } from '../agenda-horas-view.mjs';

const esc = v => String(v ?? '').replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
const DIA = '2027-01-11', a = hora => new Date(DIA + 'T' + hora + ':00-04:00').toISOString();
const cita = (id, nombre, de, hasta, firme = true) => ({ conversation_id: id, nombre, desde: a(de), hasta: a(hasta), firme, sucursal: 'dcarela' });
const respuesta = (extra = {}) => ({ ok: true, dia: DIA, sucursal: 'dcarela', duracion: 60, duracion_fabrica: 60, propia: { sucursal: 'dcarela', duracion: null }, cerrado: false, juntas: false, puede_forzar: false,
  citas: [cita('ana', 'Ana <Prueba>', '15:00', '16:00'), cita('tina', 'Tina Prueba', '17:00', '18:00', false), { conversation_id: 's', nombre: 'Sin Hora', desde: a('00:00'), hasta: a('01:00'), firme: false, sin_hora: true }],
  horas: [{ at: a('08:00'), estado: 'pasada' }, { at: a('14:00'), estado: 'libre' }, { at: a('15:00'), estado: 'ocupada', quien: 'Ana <Prueba>', ids: ['ana'] }, { at: a('17:00'), estado: 'libre', tentativas: ['Tina Prueba'] }], ...extra });

test('las horas se leen en hora de La Romana, sin depender del reloj del equipo', () => {
  assert.equal(horaCorta('2027-01-12T01:30:00.000Z'), '9:30 p. m.');assert.equal(horaCorta(a('12:00')), '12:00 p. m.');assert.equal(horaCorta(a('00:15')), '12:15 a. m.');
  assert.equal(valorLocal('2027-01-12T01:30:00.000Z'), '2027-01-11T21:30');
  assert.deepEqual([30, 60, 90, 120].map(duracionTexto), ['30 min', '1 hora', '1 hora y 30 min', '2 horas']);
});
test('una hora escrita a mano también dice si está libre, ocupada o por confirmar', () => {
  const de = (hora, extra) => { const r = estadoDeHora(DIA + 'T' + hora, respuesta(extra)); return [r.estado, r.citas?.map(x => x.conversation_id)]; };
  assert.deepEqual(de('15:45'), ['ocupada', ['ana']]);assert.deepEqual(de('14:01'), ['ocupada', ['ana']]);assert.deepEqual(de('14:00'), ['libre', []]);assert.deepEqual(de('16:00'), ['libre', []]);
  assert.deepEqual(de('16:30'), ['libre', ['tina']]);assert.deepEqual(de('14:00', { duracion: 90 }), ['ocupada', ['ana']]);assert.deepEqual(de('00:15'), ['libre', []], 'una cita sin hora no ocupa la medianoche');
  assert.equal(estadoDeHora('2027-01-12T15:00', respuesta()).estado, '', 'es otro día');assert.equal(estadoDeHora('', respuesta()).estado, '');
});
test('las ocupadas salen apagadas con quién las tiene; las que ya pasaron no salen', () => {
  const html = pintaHoras({ datos: respuesta(), local: DIA + 'T14:00', esc });
  const boton = at => html.match(new RegExp('<button[^>]*data-hora="' + at + '"[^>]*>.*?</button>'))?.[0] || '';
  assert.match(boton(a('15:00')), / disabled /);assert.match(boton(a('15:00')), /<small>Ana &lt;Prueba&gt;<\/small>/);
  assert.match(boton(a('14:00')), /aria-pressed="true"/);assert.doesNotMatch(boton(a('14:00')), /disabled/);
  assert.match(boton(a('17:00')), /tentativa.*Por confirmar: Tina Prueba/);assert.doesNotMatch(boton(a('17:00')), /disabled/);assert.equal(boton(a('08:00')), '');
  assert.match(html, /Hora libre: 2:00 p\. m\., 1 hora\./);assert.match(html, /todavía sin hora: Sin Hora\./);
  assert.match(pintaHoras({ datos: respuesta(), local: DIA + 'T15:30', esc }), /Esa hora está ocupada: Ana &lt;Prueba&gt; \(de 3:00 p\. m\. a 4:00 p\. m\.\)\. Elija otra/);
  assert.match(pintaHoras({ datos: respuesta(), local: DIA + 'T17:00', esc }), /Se puede agendar, pero está por confirmar: Tina Prueba/);
  assert.match(pintaHoras({ datos: respuesta({ cerrado: true, horas: [] }), local: '', esc }), /cerrado/);
});

// Un cuadro mínimo: solo lo que el selector toca.
function monta({ responde, ficha = { _id: 'luis' }, locales = [], confirma = async () => true }) {
  const partes = { sucursal: { value: '' }, horas: { innerHTML: '' }, '.opciones': { hidden: true } };
  let html = '';
  partes.duracion = { get innerHTML() { return html; }, set innerHTML(v) { html = v; this.value = v.match(/value="(\d+)" selected/)?.[1] || ''; }, value: '' };
  const oyentes = [], campo = { value: DIA + 'T10:00', addEventListener: (_, f) => oyentes.push(f) }, pedidos = [], elegidas = [];
  const donde = { isConnected: true, innerHTML: '', querySelector: s => s === '.agh-opciones' ? partes['.opciones'] : partes[s.match(/data-agh="(\w+)"/)[1]] };
  const s = creaSelectorHoras({ campo, donde, ficha: () => ficha, esc, confirma, locales: () => locales, nombre: c => c.nombre, alElegir: () => elegidas.push(campo.value),
    llama: async q => { pedidos.push(q); return responde(q); } });
  const toca = dataset => partes.horas.onclick({ target: { closest: () => ({ dataset, disabled: false }) } });
  return { s, partes, campo, pedidos, elegidas, toca, espera: () => new Promise(si => setImmediate(si)), cambia: async v => { campo.value = v; oyentes.forEach(f => f()); await new Promise(si => setImmediate(si)); } };
}
test('un toque pone la hora; cambiar de día, duración o sucursal vuelve a pedir y solo viaja lo que cambió', async () => {
  const m = monta({ responde: q => respuesta({ dia: q.dia, sucursal: q.sucursal || 'plaza-artesanal', duracion: q.duracion || 120, propia: { sucursal: 'plaza-artesanal', duracion: 120 } }) });
  await m.espera();
  assert.deepEqual(m.pedidos[0], { action: 'agendaHoras', operation: 'dia', dia: DIA, conversation_id: 'luis' }, 'la primera vez manda lo que la ficha tenga');
  assert.deepEqual([m.partes.sucursal.value, m.partes.duracion.value, m.partes['.opciones'].hidden, m.s.campos()], ['plaza-artesanal', '120', false, {}]);
  await m.toca({ hora: a('14:00') });
  assert.deepEqual([m.campo.value, m.elegidas], [DIA + 'T14:00', [DIA + 'T14:00']]);assert.equal(m.pedidos.length, 1, 'mismo día: no hace falta pedir');
  m.partes.duracion.value = '';m.partes.duracion.onchange();await m.espera();
  assert.deepEqual([m.pedidos.at(-1).sucursal, m.pedidos.at(-1).duracion], ['plaza-artesanal', 60]);assert.deepEqual(m.s.campos(), { reserva_duracion_min: null });
  m.partes.sucursal.value = 'dcarela';m.partes.sucursal.onchange();await m.espera();
  assert.deepEqual(m.s.campos(), { reserva_sucursal: 'dcarela', reserva_duracion_min: null });
  await m.cambia('2027-01-12T10:00');assert.equal(m.pedidos.at(-1).dia, '2027-01-12');
});
test('una respuesta vieja que llega tarde no pisa el día que se está mirando', async () => {
  const sueltas = [], m = monta({ responde: q => new Promise(si => sueltas.push(() => si(respuesta({ dia: q.dia, cerrado: q.dia !== DIA, horas: q.dia !== DIA ? [] : respuesta().horas })))) });
  await m.cambia('2027-01-12T10:00');sueltas[1]();await m.espera();sueltas[0]();await m.espera();
  assert.match(m.partes.horas.innerHTML, /cerrado/);
});
test('si otro la tomó mientras tanto, ofrece las cercanas; solo el dueño ve cómo ponerla encima y tras confirmar', async () => {
  const detail = { ocupada: [cita('ana', 'Ana Prueba', '15:00', '16:00')], libres: [a('14:00'), a('16:00')], puede_forzar: false }, rechazo = { ok: false, code: 'hora_ocupada', detail };
  let pregunta = '', dice = false;
  const m = monta({ responde: () => respuesta(), confirma: async t => { pregunta = t; return dice; } }), forzadas = [];
  await m.espera();
  assert.equal(m.s.rechazada({ ok: false, code: 'otro' }), false);assert.equal(m.s.rechazada({ ok: true }), false);
  assert.equal(m.s.rechazada(rechazo, ids => forzadas.push(ids)), true);
  assert.match(m.partes.horas.innerHTML, /ya está ocupada:<\/b> Ana Prueba \(de 3:00 p\. m\. a 4:00 p\. m\.\)/);assert.match(m.partes.horas.innerHTML, /Libres más cercanas.*2:00 p\. m\..*4:00 p\. m\./);
  assert.doesNotMatch(m.partes.horas.innerHTML, /forzar/, 'un empleado no lo ve');
  await m.toca({ hora: a('16:00') });await m.espera();assert.equal(m.campo.value, DIA + 'T16:00');assert.doesNotMatch(m.partes.horas.innerHTML, /agh-rechazo/);
  m.s.rechazada({ ...rechazo, detail: { ...detail, puede_forzar: true } }, ids => forzadas.push(ids));
  assert.match(m.partes.horas.innerHTML, /Poner encima de todos modos/);
  await m.toca({ aghForzar: '' });assert.deepEqual(forzadas, [], 'sin confirmar no se manda');assert.match(pregunta, /dos sesiones a la misma hora.*Ana Prueba/s);
  dice = true;await m.toca({ aghForzar: '' });assert.deepEqual(forzadas, [['ana']]);
  m.s.rechazada({ ...rechazo, detail: { ...detail, libres: ['2027-01-13T12:00:00.000Z'] } });assert.match(m.partes.horas.innerHTML, /Libres el miércoles, 13 de enero/);
});
test('el rechazo de «Por confirmar» sigue a la vista cuando llegan las horas del día', async () => {
  let suelta;const m = monta({ responde: () => new Promise(si => { suelta = () => si(respuesta()); }) }), forzadas = [];
  m.s.rechazada({ code: 'hora_ocupada', detail: { ocupada: [cita('ana', 'Ana Prueba', '15:00', '16:00')], libres: [a('14:00')], puede_forzar: true } }, ids => forzadas.push(ids));
  suelta();await m.espera();
  assert.match(m.partes.horas.innerHTML, /ya está ocupada:<\/b> Ana Prueba/);assert.match(m.partes.horas.innerHTML, /agh-forzar/);assert.equal(m.partes['.opciones'].hidden, false);
  await m.toca({ aghForzar: '' });assert.deepEqual(forzadas, [['ana']]);
});
test('con un servidor anterior avisa con lo que el panel ya tiene y no manda campos nuevos', async () => {
  const m = monta({ responde: () => ({ ok: false, status: 503 }), locales: [{ _id: 'ana', nombre: 'Ana Prueba', scheduled_at: a('10:30') }, { _id: 'luis', nombre: 'Él mismo', scheduled_at: a('10:00') }, { _id: 'x', nombre: 'Cancelada', scheduled_at: a('10:00'), session_status: 'cancelada' }] });
  await m.espera();
  assert.match(m.partes.horas.innerHTML, /Ojo: a esa hora ya está Ana Prueba \(10:30 a\. m\.\)\./);assert.equal(m.partes['.opciones'].hidden, true);assert.deepEqual(m.s.campos(), {});
  await m.cambia(DIA + 'T14:00');assert.equal(m.partes.horas.innerHTML, '');assert.equal(m.pedidos.length, 1, 'no insiste');
  const cortado = monta({ responde: () => ({ ok: false, red: true }) });await cortado.espera();await cortado.cambia(DIA + 'T11:00');assert.equal(cortado.pedidos.length, 2, 'sin conexión sí vuelve a pedir');
});
test('las citas que chocan se señalan en su fila y arriba, sin tocarlas', () => {
  const pares = [{ firme: true, citas: [cita('a', 'Ana', '15:00', '16:00'), cita('b', 'Beto <x>', '15:30', '16:30')] }, { firme: false, citas: [cita('a', 'Ana', '15:00', '16:00'), cita('c', 'Caro', '15:00', '16:00', false)] }];
  const mapa = choquesPorFicha(pares);
  assert.deepEqual(mapa.get('a').con.map(x => x.id), ['b', 'c']);
  assert.match(chipChoque(mapa.get('a'), esc), /chip agh-choca mal.*Choca con Beto &lt;x&gt; y 1 más/);assert.match(chipChoque(mapa.get('c'), esc), /chip agh-choca medio.*Choca con Ana</);assert.equal(chipChoque(undefined, esc), '');
  assert.match(avisoChoques(pares, esc), /2 parejas de citas caen a la misma hora.*1 con las dos confirmadas.*data-agchoque="a"/);assert.match(avisoChoques(pares.slice(0, 1), esc), /1 pareja de citas cae/);assert.equal(avisoChoques([], esc), '');
});
test('los dos cuadros usan el mismo selector, guardan con «forzar» aparte y las dos páginas son iguales', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.equal(html, readFileSync(new URL('../v2.html', import.meta.url), 'utf8'));
  for (const [nombre, hueco] of [['abreAgendar', 'agHoras'], ['abreRecordatorio', 'recHoras']]) {
    const i = html.indexOf('\nfunction ' + nombre + '('), f = html.slice(i, html.indexOf('\n}\n', i));
    assert.ok(f.includes('id="' + hueco + '"') && f.includes("$('" + hueco + "')"), nombre);assert.match(f, /horas\.campos\(\)/);assert.match(f, /if \(horas\.rechazada\(rr?, guarda\)\) return;/);assert.match(f, /onclick = \(\) => guarda\(\);/, 'el evento del clic no puede pasar por «forzar»');
  }
  assert.match(html, /fields:campos, \.\.\.\(forzar\?\.length \? \{forzar\} : \{\}\)/);
  assert.match(html, /r\.code === 'hora_ocupada' && r\.detail\) return abreRecordatorio\(c, \{ editarReserva:true, rechazo:r \}\)/);
  assert.match(html, /<link rel="stylesheet" href="\.\/agenda-horas\.css\?v=\d+">/);
});
