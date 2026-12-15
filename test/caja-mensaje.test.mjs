import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const css = readFileSync(new URL('../crm-chat.css', import.meta.url), 'utf8');
const fuente = html.match(/function ajustaCajaTexto\(\)\{[\s\S]*?\n}\n/)[0];

// Caja falsa: con los iconos al lado el texto se parte antes (menos letras por fila) que usando todo el ancho.
function monta(valor) {
  const clases = new Set();
  const vigilados = [];
  const marco = { clientWidth: 334, classList: { remove: c => clases.delete(c), toggle: (c, si) => (si ? clases.add(c) : clases.delete(c)) } };
  const caja = { value: valor, style: {}, closest: () => marco,
    get scrollHeight() { return 18 + 20 * Math.max(1, Math.ceil(this.value.length / (clases.has('multilinea') ? 40 : 25))); } };
  class Observador { constructor(fn) { this.fn = fn; } observe(el) { vigilados.push(el); } }
  const ajusta = new Function('$', 'window', 'ResizeObserver', fuente + 'return ajustaCajaTexto;')(
    () => caja, { ResizeObserver: Observador }, Observador);
  return { ajusta, caja, marco, clases, vigilados };
}

test('con varias líneas el texto pasa a usar todo el ancho; con una vuelve a la fila de siempre', () => {
  const m = monta('a'.repeat(120));
  m.ajusta();
  assert.ok(m.clases.has('multilinea'));
  assert.equal(m.caja.style.height, '78px');
  m.caja.value = 'Hola';
  m.ajusta();
  assert.ok(!m.clases.has('multilinea'));
  assert.equal(m.caja.style.height, '38px');
});

test('la decisión se toma con el ancho estrecho, así no salta entre las dos formas', () => {
  const m = monta('a'.repeat(30)); // dos filas al lado de los iconos, una sola a todo lo ancho
  for (let i = 0; i < 3; i++) {
    m.ajusta();
    assert.ok(m.clases.has('multilinea'));
    assert.equal(m.caja.style.height, '38px');
  }
});

test('el ancho se vigila en el cuadro, que no cambia al mover los iconos', () => {
  const m = monta('');
  m.ajusta();
  assert.deepEqual(m.vigilados, [m.marco]);
});

test('los iconos bajan a su propia fila sin esconder el botón de adjuntar', () => {
  const activa = '.caja-msg.multilinea:has(textarea:not(:placeholder-shown))';
  assert.ok(css.includes(activa + '{flex-wrap:wrap}'));
  assert.match(css, /\.multilinea:has\(textarea:not\(:placeholder-shown\)\) textarea\{order:-1;flex:0 0 100%\}/);
  assert.match(css, /\.multilinea:has\(textarea:not\(:placeholder-shown\)\) \.adjuntos\{margin-right:auto\}/);
  assert.doesNotMatch(css, /multilinea[^{}]*(#adjMas|\.adj\b|\.adjuntos)[^{}]*\{[^}]*display:none/);
});
