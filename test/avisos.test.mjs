import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const trozo = patron => html.match(patron)[0];

test('un chat que espera a una persona no abre ventanas ni entra al buzón: se ve en la lista y en «Hoy»', () => {
  assert.doesNotMatch(html, /burbujaAtencion|vigilaAtencion/);
  assert.match(html, /pon\('Espera a una persona', 'espera'\)/);
});

test('el tono predeterminado son tres campanitas que se solapan', () => {
  const notas = [];
  const nodo = () => ({ frequency: {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, start(t) { notas.push([this.frequency.value, t]); }, stop() {} });
  const ac = { state: 'running', currentTime: 0, destination: {}, createOscillator: nodo, createGain: nodo };
  const suena = new Function('window', 'let audioAviso = null;\n'
    + trozo(/const TONOS_AVISO = [^\n]*\n/) + trozo(/const VOLUMEN_AVISO = [^\n]*\n/) + trozo(/function suenaTono\(nombre\)\{[\s\S]*?\n}\n/) + 'return suenaTono;')(
    { AudioContext: function () { return ac; } });
  suena('whatsapp');
  assert.equal(notas.length, 6);
  assert.ok(notas.at(-1)[1] < .3);
});
