import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('cambiar de vista conserva el estado del historial, para que Atrás no pida toques de más', () => {
  for (const archivo of ['index.html', 'v2.html']) {
    const html = readFileSync(new URL('../' + archivo, import.meta.url), 'utf8');
    assert.match(html, /history\.replaceState\(history\.state, '', '#' \+ \(marcada \|\| id\)\)/);
    assert.doesNotMatch(html, /history\.replaceState\(null, '', '#' \+ \(marcada/);
  }
});
