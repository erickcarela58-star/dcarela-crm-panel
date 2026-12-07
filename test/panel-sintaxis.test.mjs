import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

// Un error de sintaxis en el script del panel deja a todos en la pantalla de entrada.
for (const nombre of ['index.html', 'v2.html']) {
  test('el script de ' + nombre + ' se puede interpretar', () => {
    const pagina = readFileSync(new URL('../' + nombre, import.meta.url), 'utf8');
    const modulos = [...pagina.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)];
    assert.ok(modulos.length);
    for (const [, codigo] of modulos) {
      const r = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: codigo, encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr.slice(0, 600));
    }
  });
}
