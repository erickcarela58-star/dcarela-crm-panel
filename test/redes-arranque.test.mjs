import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('al entrar se pregunta si Instagram y Messenger están encendidos, también con el servidor propio', () => {
  assert.match(html, /\n\s*if \(vistaHabilitada\('conversations'\)\) cargaEstadoRedes\(\);/);
});
