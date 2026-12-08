import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const trozo = patron => html.match(patron)[0];

test('un chat que espera a una persona solo sube el contador: ni ventana de Windows ni sonido', () => {
  const ATN = { vistos: new Set(), avisos: new Map() };
  let pintado = 0;
  const burbuja = new Function('ATN', 'pintaAtencion', 'Notification', 'suenaTono', 'avisosSilenciados',
    trozo(/function burbujaAtencion\([\s\S]*?\n}\n/) + 'return burbujaAtencion;')(
    ATN, () => { pintado++; }, class { constructor() { assert.fail('no debe salir ventana'); } }, () => assert.fail('no debe sonar'), () => false);
  burbuja({ clave: 'h:1', titulo: 'Atención pendiente', nombre: 'Cliente' });
  burbuja({ clave: 'h:1', titulo: 'Atención pendiente', nombre: 'Cliente' });
  assert.equal(ATN.avisos.size, 1);
  assert.equal(pintado, 1);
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
