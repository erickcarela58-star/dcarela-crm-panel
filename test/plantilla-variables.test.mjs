// Las variables de las plantillas y la cita de un Estado. Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { citaEnPalabras, llevaFechaDeSistema, variablesMasivas } from '../plantilla-variables.mjs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const recordatorio = { parameter_keys:['fecha', 'hora'] };
const liso = t => t.replace(/[\u00a0\u202f]/g, ' ');

test('la fecha guardada por el sistema sale como se dice, en hora dominicana', () => {
  const { fecha, hora } = citaEnPalabras({ tentative_date:'2026-12-24T18:00:00.000Z' });
  assert.equal(fecha, 'jueves 24 de diciembre');
  assert.match(liso(hora), /^2:00 p\. ?m\.$/);
});
test('una cita de noche no se corre al día siguiente', () => {
  assert.equal(citaEnPalabras({ scheduled_at:'2026-12-25T01:30:00.000Z' }).fecha, 'jueves 24 de diciembre');
});
test('con solo el día no se inventa la hora, y una cita cancelada no se recuerda', () => {
  assert.deepEqual(citaEnPalabras({ tentative_date:'2026-12-24' }), { fecha:'jueves 24 de diciembre', hora:'' });
  assert.deepEqual(citaEnPalabras({ scheduled_at:'2026-12-24T18:00:00.000Z', session_status:'cancelada' }), { fecha:'', hora:'' });
  assert.deepEqual(citaEnPalabras({ tentative_date:'pronto' }), { fecha:'', hora:'' });
});
test('en un envío a varios, lo que no se sabe se dice en vez de poner «cliente»', () => {
  assert.deepEqual(variablesMasivas(recordatorio, {}, 'Ana Ficticia').faltan, ['fecha', 'hora']);
  assert.deepEqual(variablesMasivas({ parameter_keys:['nombre', 'combo'] }, { selected_combo_name:'Combo Alegría' }, 'Ana Ficticia'), { variables:['Ana', 'Combo Alegría'], faltan:[] });
  assert.deepEqual(variablesMasivas({ parameter_keys:['nombre'] }, {}, '').variables, ['cliente']);
});
test('una fecha de sistema se reconoce aunque la escriban a mano', () => {
  assert.ok(llevaFechaDeSistema(['2026-12-24T18:00:00.000Z'])); assert.ok(llevaFechaDeSistema(['el 2026-12-24']));
  assert.ok(!llevaFechaDeSistema(['jueves 24 de diciembre', '2:00 p. m.']));
});
test('el panel usa estas variables en los tres envíos y ya no pone la fecha cruda', () => {
  assert.doesNotMatch(html, /fecha: sel\.tentative_date/);
  assert.doesNotMatch(html, /\.split\(\/\\s\+\/\)\[0\] \|\| 'cliente';/);
  assert.equal(html.match(/variablesMasivas\(t, c, nombreReal\(c\)\)/g)?.length, 2);
  assert.match(html, /if \(llevaFechaDeSistema\(variables\)\)/);
});
test('la cita de un Estado se dibuja en fila propia, con o sin botón', () => {
  assert.match(html, /\.cita\[data-cita\],\.cita\[data-cita-estado\],\.cita:has\(>\.cita-foto\)\{display:flex/);
  assert.match(html, /button\.cita\{[^}]*width:100%/);
});
test('las dos páginas son la misma', () => {
  assert.equal(readFileSync(new URL('../v2.html', import.meta.url), 'utf8'), html);
});
