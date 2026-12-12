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

const tarjeta = new Function('esc', html.match(/function pesoLegible\(n\)\{[\s\S]*?\nfunction tarjetaArchivo\(a, etiqueta, m\)\{[\s\S]*?\n}\n/)[0] + 'return tarjetaArchivo;')(s => String(s));
test('un archivo borrado a la semana dice dónde verlo, no que no se guardó', () => {
  const html1 = tarjeta({ nombre: 'recibo.pdf · borrado a los 7 días', mime: 'application/pdf' }, 'Documento', { media_borrado_at: '2026-12-08T10:25:00.000Z' });
  assert.match(html1, /ya no está en el CRM; véalo en WhatsApp/);
  assert.doesNotMatch(html1, /no se guardó/);
  assert.match(tarjeta({}, 'Foto', {}), /el archivo no se guardó/);
});
test('el panel pide el campo que marca el borrado', () => {
  assert.match(html, /const CAMPOS_MENSAJE_CRM_WEB = \[[^\]]*'media_borrado_at'/);
});

const rotuloLegible = new Function(html.match(/const ROTULOS = \{[\s\S]*?\nfunction rotuloLegible\(v\)\{[\s\S]*?\n}\n/)[0] + 'return rotuloLegible;')();
test('los rótulos internos se leen en español y el texto del cliente no cambia', () => {
  assert.equal(rotuloLegible('[reaction]'), 'Reacción');
  assert.equal(rotuloLegible('[unsupported]'), 'Mensaje no compatible');
  assert.equal(rotuloLegible('[documento]'), 'Documento');
  assert.equal(rotuloLegible('Hola [aparte]'), 'Hola [aparte]');
  assert.equal(rotuloLegible('[otra cosa]'), '[otra cosa]');
});
