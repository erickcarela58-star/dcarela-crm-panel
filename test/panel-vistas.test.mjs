import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { GRUPOS_MENU, agrupaMenu, entradaDe, puntosDelDia, estadoCita, teclaEnChats } from '../panel-vistas.mjs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);

test('cada vista del panel sale una sola vez en el menú', () => {
  const bloque = html.slice(html.indexOf('const VISTAS = ['), html.indexOf('/* ---- Accesos a la bandeja de Meta'));
  const vistas = [...bloque.matchAll(/\{ id:'([a-z]+)'/g)].map(m => ({ id: m[1] }));
  assert.ok(vistas.length > 20);
  const salen = agrupaMenu(vistas).flatMap(g => g.entradas.flatMap(e => e.vistas.map(v => v.id)));
  assert.deepEqual([...salen].sort(), vistas.map(v => v.id).sort());
  assert.deepEqual(GRUPOS_MENU.flatMap(([, entradas]) => entradas.flatMap(([, pantallas]) => pantallas.map(([id]) => id))).filter(id => !vistas.some(v => v.id === id)), []);
});

test('un grupo sin vistas permitidas no se dibuja', () => {
  const menu = agrupaMenu([{ id:'reminders' }, { id:'agenda' }]);
  assert.deepEqual(menu.map(g => [g.nombre, g.entradas.map(e => e.nombre)]), [['Atender', ['Hoy', 'Agenda']]]);
  assert.equal(entradaDe(menu, 'reminders').nombre, 'Hoy'); assert.equal(entradaDe(menu, 'planning'), null);
});

test('cada cita es un punto con el color que pidió el dueño', () => {
  const cita = (session_status, firme = true) => ({ iso:'2026-12-08T10:00', firme, tipo:'sesion', c:{ n:'Ana <b>', session_status } });
  assert.equal(estadoCita(cita('asistio')).clase, 'hecha');
  assert.equal(estadoCita(cita('confirmada')).clase, 'firme');
  assert.equal(estadoCita(cita('por_confirmar')).clase, 'espera');
  assert.equal(estadoCita(cita('', false)).clase, 'espera');
  assert.equal(estadoCita(cita('cancelada')).clase, 'fuera');
  assert.equal(estadoCita(cita('confirmada'), { pasada: () => true }).sinMarcar, true);
  assert.equal(estadoCita(cita('confirmada'), { pasada: () => true }).clase, 'espera');
  assert.equal(estadoCita(cita('asistio'), { pasada: () => true }).clase, 'hecha');
  const h = puntosDelDia([cita('asistio'), ...Array.from({ length: 13 }, () => cita('confirmada'))], { esc, hora: () => '10:00', nombre: c => c.n });
  assert.match(h, /<i class="hecha" title="10:00 · Ana &lt;b&gt; · Realizada">/);
  assert.match(h, /<em>\+2<\/em>/);
});

test('con teclado se abre un chat y no se pisa un botón de dentro', () => {
  const abiertos = [], fila = { matches: () => true, dataset:{ conv:'c1' } };
  const ev = (target, key) => ({ target, key, preventDefault(){} });
  assert.equal(teclaEnChats(ev(fila, 'Enter'), id => abiertos.push(id)), true);
  assert.equal(teclaEnChats(ev({ matches: () => false }, 'Enter'), id => abiertos.push(id)), false);
  assert.deepEqual(abiertos, ['c1']);
});
