// El buzón flotante: cada chat una sola vez, con todos sus motivos. Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pendientesDelBuzon } from '../buzon-view.mjs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const AHORA = Date.parse('2026-12-22T15:00:00-04:00');
const hace = h => new Date(AHORA - h * 3600000).toISOString();
const reglas = { ahora: AHORA, avisos: new Map(), ignorada: c => !!c.ignored_at, sinContestar: c => c.ultimo_dir === 'in' && !(Date.parse(c.cola_omitida_at) >= Date.parse(c.last_message_at)),
  porConfirmar: c => c.session_status === 'confirmada' && Date.parse(c.scheduled_at) < AHORA, vencida: c => c.entrega?.tarde === true };
const tipos = x => x.razones.map(r => r.tipo);

test('un chat con varios motivos cuenta una sola vez y los enseña todos', () => {
  const c = { id: 'a', unread: 3, ultimo_dir: 'in', last_message_at: hace(2), human_handoff_required: true, human_handoff_requested_at: hace(2),
    session_status: 'confirmada', scheduled_at: hace(20), entrega: { tarde: true }, follow_up_at: hace(1) };
  const avisos = new Map([['h:a', { conv: c, detalle: 'Pidió hablar con alguien', cuando: AHORA }]]);
  const lista = pendientesDelBuzon([c], { ...reglas, avisos });
  assert.equal(lista.length, 1);
  assert.deepEqual(tipos(lista[0]), ['persona', 'contestar', 'seguimiento', 'sesion', 'entrega']);
  assert.equal(lista[0].detalle, 'Pidió hablar con alguien');
});

test('sin leer solo se dice si no está ya «sin contestar»', () => {
  assert.deepEqual(tipos(pendientesDelBuzon([{ id: 'a', unread: 1, ultimo_dir: 'out', last_message_at: hace(1) }], reglas)[0]), ['leer']);
});

test('«Atendido» lo saca; un mensaje nuevo lo devuelve; los ignorados y los tranquilos no salen', () => {
  const c = { id: 'a', unread: 2, ultimo_dir: 'in', last_message_at: hace(3), cola_omitida_at: hace(3), human_handoff_required: true, human_handoff_requested_at: hace(3) };
  assert.deepEqual(pendientesDelBuzon([c], reglas), []);
  assert.equal(pendientesDelBuzon([{ ...c, last_message_at: hace(1) }], reglas).length, 1);
  assert.deepEqual(pendientesDelBuzon([{ id: 'b', unread: 1, ultimo_dir: 'in', last_message_at: hace(1), ignored_at: hace(1) }, { id: 'c', unread: 0, ultimo_dir: 'out', last_message_at: hace(1) }], reglas), []);
});

test('lo viejo no llena el buzón', () => {
  assert.deepEqual(pendientesDelBuzon([
    { id: 'a', human_handoff_required: true, human_handoff_requested_at: hace(24 * 40), last_message_at: hace(24 * 40) },
    { id: 'b', session_status: 'confirmada', scheduled_at: hace(24 * 60), last_message_at: hace(24 * 60) },
    { id: 'c', follow_up_at: hace(24 * 40), ultimo_dir: 'out', last_message_at: hace(24 * 45) }], reglas), []);
  assert.deepEqual(tipos(pendientesDelBuzon([{ id: 'c', follow_up_at: hace(24 * 5), ultimo_dir: 'out', last_message_at: hace(24 * 9) }], reglas)[0]), ['seguimiento']);
});

test('primero quien pidió una persona y, a igual motivo, lo más reciente', () => {
  const c = (id, h, extra) => ({ id, ultimo_dir: 'in', last_message_at: hace(h), ...extra });
  const lista = pendientesDelBuzon([c('viejo', 30), c('nuevo', 1), c('persona', 50, { human_handoff_required: true, human_handoff_requested_at: hace(50) })], reglas);
  assert.deepEqual(lista.map(x => x.id), ['persona', 'nuevo', 'viejo']);
});

test('un aviso sin chat también sale, para poder ocultarlo', () => {
  const lista = pendientesDelBuzon([], { ...reglas, avisos: new Map([['q:1', { nombre: 'Cliente Ficticio', detalle: 'Tardó', cuando: AHORA }]]) });
  assert.equal(lista[0].clave, 'q:1'); assert.equal(lista[0].c, null);
});

test('el buzón no añade relojes ni peticiones y va suelto, no en la barra', () => {
  const bloque = html.slice(html.indexOf('// ===== Burbujas de atención'), html.indexOf('function avisaMensajesNuevos(){'));
  assert.ok(bloque.length > 1000);
  assert.doesNotMatch(bloque, /setInterval|setTimeout|onSnapshot|getDocs|fetch\(/);
  assert.equal((html.match(/id="atnBoton"/g) || []).length, 1);
  assert.ok(html.indexOf('id="atnBoton"') > html.indexOf('</main>'));
  assert.match(html, /function pintaCuentas\(\)\{[\s\S]{0,400}pintaAtencion\(\)/);
});
