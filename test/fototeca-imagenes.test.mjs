import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

// 9/12/2026: el inyector no mostraba ninguna foto porque pedía las miniaturas a la función vieja de Firebase.
const pages = ['index.html', 'v2.html'];
const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const linea = (source, inicio) => {
  const a = source.indexOf(inicio);
  assert.ok(a >= 0, inicio);
  return source.slice(a, source.indexOf('\n', a));
};

for (const page of pages) {
  test(page + ': las fotos del inyector salen del mismo servidor que el resto del panel', () => {
    const codigo = linea(read(page), 'const PORTAFOLIO_URL');
    const base = 'https://dcarela-api.dcarela-compufoto.workers.dev/functions/';
    const url = runInNewContext(codigo + ';PORTAFOLIO_URL', {CFG: {firebaseFunctionsBase: base}});
    assert.ok(url.startsWith(base), url);
    assert.doesNotMatch(url, /run\.app|cloudfunctions\.net/);
  });

  test(page + ': una miniatura que no carga deja un recuadro con texto', () => {
    const fuente = read(page);
    assert.match(fuente, /onerror="pfSinVista\(this,/);
    const codigo = linea(fuente, 'window.pfSinVista=');
    let puesto = null;
    const documento = {createElement: () => ({})};
    const ventana = {};
    runInNewContext(codigo.replace('window.', 'ventana.'), {ventana, document: documento});
    ventana.pfSinVista({replaceWith: d => { puesto = d; }}, 1);
    assert.equal(puesto.className, 'pf-sin-vista');
    assert.ok(puesto.textContent.length > 0);
  });
}
