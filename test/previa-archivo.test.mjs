import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const fuente = html.match(/const PREVIAS = \{[\s\S]*?\nfunction previaHtml\(c\)\{[\s\S]*?\n}\n/)[0];
const { previaDeArchivo, previaHtml } = new Function('esc', 'previaLegible', fuente + 'return { previaDeArchivo, previaHtml };')(
  s => String(s).replace(/</g, '&lt;'), c => String(c.last_message_preview || ''));

test('la nota de voz muestra su duración, como en WhatsApp', () => {
  assert.equal(previaDeArchivo({ ultimo_tipo: 'audio', ultimo_segundos: '2', ultimo_pie: '[Audio]' }).texto, 'Mensaje de voz (0:02)');
  assert.equal(previaDeArchivo({ ultimo_tipo: 'voice', ultimo_segundos: 75 }).texto, 'Mensaje de voz (1:15)');
  assert.equal(previaDeArchivo({ last_message_preview: '[nota de voz]' }).texto, 'Mensaje de voz');
});
test('foto y video usan su texto si lo traen', () => {
  assert.equal(previaDeArchivo({ ultimo_tipo: 'image', ultimo_pie: '[Imagen]' }).texto, 'Foto');
  assert.equal(previaDeArchivo({ ultimo_tipo: 'video', ultimo_pie: 'Mira <esto>' }).texto, 'Mira <esto>');
  assert.match(previaHtml({ ultimo_tipo: 'video', ultimo_pie: 'Mira <esto>' }), /ico-previa.*Mira &lt;esto>/);
});
test('un texto se muestra igual que antes', () => {
  assert.equal(previaDeArchivo({ last_message_preview: 'Hola' }), null);
  assert.equal(previaHtml({ last_message_preview: 'Hola' }), 'Hola');
});
