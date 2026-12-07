import test from 'node:test';
import assert from 'node:assert/strict';
import { horaTexto, horarioCon, sinAcentos } from '../config-view.mjs';

test('writes times the way the business reads them', () => {
  assert.equal(horaTexto(480), '8:00 a. m.');
  assert.equal(horaTexto(750), '12:30 p. m.');
  assert.equal(horaTexto(1440), '12:00 a. m.');
});
test('changes one day without touching the others', () => {
  const antes = { lv:[480, 1140], sab:[480, 1080], dom:null };
  assert.deepEqual(horarioCon(antes, 'lv', { cierra:1080 }), { lv:[480, 1080], sab:[480, 1080], dom:null });
  assert.deepEqual(horarioCon(antes, 'sab', { abierto:false }).sab, null);
  assert.deepEqual(horarioCon(antes, 'dom', { abierto:true }).dom, [480, 1020]);
  assert.deepEqual(antes.dom, null);
});
test('search ignores accents and case', () => {
  assert.equal(sinAcentos('Configuración'), 'configuracion');
});
