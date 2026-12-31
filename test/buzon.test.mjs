// El buzón flotante: cada chat una sola vez, con todos sus motivos. Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { comoQuedo, pendientesDelBuzon } from '../buzon-view.mjs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const AHORA = Date.parse('2026-12-22T15:00:00-04:00');
const hace = h => new Date(AHORA - h * 3600000).toISOString();
const reglas = { ahora: AHORA, ignorada: c => !!c.ignored_at, porConfirmar: c => c.session_status === 'confirmada' && Date.parse(c.scheduled_at) < AHORA, vencida: c => c.entrega?.tarde === true };
const tipos = x => x.razones.map(r => r.tipo), buzon = (convs, extra) => pendientesDelBuzon(convs, { ...reglas, ...extra });

test('un chat sin atender no va al buzón, aunque esté sin leer, sin contestar o pida una persona', () => {
  assert.deepEqual(buzon([
    { id: 'a', unread: 4, ultimo_dir: 'in', last_message_at: hace(2) },
    { id: 'b', ultimo_dir: 'in', last_message_at: hace(2), human_handoff_required: true, human_handoff_requested_at: hace(2) }]), []);
});

test('un chat con varios pendientes cuenta una sola vez y los enseña todos', () => {
  const lista = buzon([{ id: 'a', session_status: 'confirmada', scheduled_at: hace(20), entrega: { tarde: true }, follow_up_at: hace(1), last_message_at: hace(2) }]);
  assert.equal(lista.length, 1);
  assert.deepEqual(tipos(lista[0]), ['seguimiento', 'sesion', 'entrega']);
});

test('con la venta hecha no sale el seguimiento de antes; el que se puso después, sí', () => {
  const c = { id: 'a', lifecycle_stage: 'cliente', session_status: 'asistio', attended_at: hace(48), last_message_at: hace(40) };
  assert.deepEqual(buzon([{ ...c, follow_up_at: hace(60) }]), []);
  assert.deepEqual(buzon([{ ...c, attended_at: null, follow_up_at: hace(60) }]), []);
  assert.deepEqual(tipos(buzon([{ ...c, follow_up_at: hace(3) }])[0]), ['seguimiento']);
  assert.deepEqual(tipos(buzon([{ ...c, entrega: { tarde: true } }])[0]), ['entrega'], 'lo que se debe entregar sigue pendiente');
});

test('cerrado, perdido, ignorado, ya atendido, enviado o todavía sin llegar su hora: no sale', () => {
  const c = { id: 'a', follow_up_at: hace(3), last_message_at: hace(30) };
  assert.equal(buzon([c]).length, 1);
  for (const extra of [{ lifecycle_stage: 'cerrado' }, { lifecycle_stage: 'perdido' }, { status: 'closed' }, { merged_into: 'x' }, { ignored_at: hace(1) },
    { atendido_at: hace(1) }, { follow_up_sent_at: hace(1) }, { follow_up_at: hace(-3) }, { follow_up_at: hace(24 * 40) }]) assert.deepEqual(buzon([{ ...c, ...extra }]), [], JSON.stringify(extra));
  assert.equal(buzon([{ ...c, atendido_at: hace(9) }]).length, 1, 'atenderlo antes de su hora no lo da por hecho');
});

test('las sugerencias del asistente van primero y solo las que esperan decisión', () => {
  const p = (id, estado) => ({ id, estado, tipo: 'tarea', titulo: 'Llamar a la clienta ficticia', motivo: 'Quedó en confirmar', created_at: hace(5) });
  const lista = buzon([{ id: 'a', follow_up_at: hace(1), last_message_at: hace(2) }], { sugerencias: [p('1', 'propuesta'), p('2', 'hecha')] });
  assert.deepEqual(lista.map(x => x.clave), ['s:1', 'c:a']);
  assert.equal(lista[0].nombre, 'Llamar a la clienta ficticia'); assert.equal(lista[0].c, null);
});

test('la lista de chats dice cómo quedó: cerrado con la venta hecha, en espera si falta algo, nada si el cliente espera', () => {
  const dice = (c, extra) => comoQuedo(c, { ahora: AHORA, ...extra })?.texto || '';
  assert.equal(dice({ lifecycle_stage: 'cliente' }), 'Cerrado: venta hecha');
  assert.equal(dice({ lifecycle_stage: 'cliente', entrega: { estado: 'en_produccion' } }), 'En espera: entrega');
  assert.equal(dice({ lifecycle_stage: 'cliente', entrega: { estado: 'entregado' } }), 'Cerrado: venta hecha');
  assert.equal(dice({ lifecycle_stage: 'reservado', scheduled_at: hace(-48), session_status: 'confirmada' }), 'En espera: tiene cita');
  assert.equal(dice({ lifecycle_stage: 'interesado', follow_up_at: hace(-24) }), 'En espera: seguimiento puesto');
  assert.equal(dice({ lifecycle_stage: 'cliente' }, { espera: true }), '');
  assert.equal(dice({ lifecycle_stage: 'interesado' }), '');
});

// 29/12: suelto encima de la pantalla tapaba contenido; ahora tiene sitio fijo en la cabecera.
test('el buzón no añade relojes, pregunta solo lo suyo y tiene sitio en la cabecera', () => {
  const bloque = html.slice(html.indexOf('// ===== Asistente y buzón (v556'), html.indexOf('function avisaMensajesNuevos(){'));
  assert.ok(bloque.length > 1000);
  assert.doesNotMatch(bloque, /setInterval|setTimeout|onSnapshot|getDocs|fetch\(/);
  assert.deepEqual([...new Set(bloque.match(/action:'\w+'/g))], ["action:'crmEmpleado'"]);
  assert.equal((html.match(/id="atnBoton"/g) || []).length, 1);
  const cabecera = html.slice(html.indexOf('<header class="barra">'), html.indexOf('</header>', html.indexOf('<header class="barra">')));
  assert.ok(cabecera.includes('id="atnBoton"'));
  assert.match(html, /function pintaCuentas\(\)\{[\s\S]{0,400}pintaAtencion\(\)/);
});
