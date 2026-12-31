import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pintaClave } from '../clave-claude-view.mjs';
const esc = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const usos = [{ clave:'empleado', nombre:'Empleado digital', modo:'active' }, { clave:'web', nombre:'Bot de WhatsApp Web', modo:'off' }, { clave:'oficial', nombre:'Bot oficial', modo:'off', aparte:true }];

test('sin clave la pide y no ofrece probar ni quitar', () => {
  const h = pintaClave({ hay:false, origen:null, usos }, esc);
  assert.match(h, /Falta/); assert.match(h, /type="password"/); assert.match(h, /autocomplete="off"/);
  assert.doesNotMatch(h, /data-clave-prueba|data-clave-quita/);
  assert.match(h, /esperando la clave/);
});
test('puesta desde el panel se prueba y se quita; la del equipo no se quita desde aquí', () => {
  assert.match(pintaClave({ hay:true, origen:'panel', guardada:'2026-12-27T12:00:00Z', usos }, esc), /data-clave-quita/);
  const equipo = pintaClave({ hay:true, origen:'equipo', usos }, esc);
  assert.match(equipo, /data-clave-prueba/); assert.doesNotMatch(equipo, /data-clave-quita/); assert.match(equipo, /para que sirva en las dos/);
});
test('dice quién la usa y no pinta nada sin escapar', () => {
  const h = pintaClave({ hay:true, origen:'panel', ilegible:true, prueba:{ dice:'<b>x' }, usos }, esc);
  assert.match(h, /Empleado digital<\/b> <span>La usa</); assert.match(h, /WhatsApp Web<\/b> <span>Apagado</); assert.match(h, /su propia clave/);
  assert.match(h, /&lt;b>x/); assert.match(h, /no se pudo abrir/);
});
test('es el primer apartado de Configuración', () => {
  assert.match(readFileSync(new URL('../config-view.mjs', import.meta.url), 'utf8'), /APARTADOS = Object\.freeze\(\[\s*\['clave', 'Clave de Claude'/);
});
