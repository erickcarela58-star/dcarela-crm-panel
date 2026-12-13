// Lo que el servidor recuperado todavía rechaza no se ofrece en el panel.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createContext, runInContext } from 'node:vm';

const paginas = ['index.html', 'v2.html'];
const lee = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const trozo = (html, desde, hasta) => {
  const a = html.indexOf(desde), b = html.indexOf(hasta, a);
  assert.ok(a >= 0 && b > a, 'no encuentro: ' + desde);
  return html.slice(a, b);
};
const esc = v => String(v ?? '');

test('el cuadro de llamar no ofrece la llamada oficial que el servidor rechaza', () => {
  for (const file of paginas) {
    const codigo = trozo(lee(file), 'function llamaAlContacto(c){', 'async function llamaPorOficial(c){');
    const cuadro = (recuperado, tel) => {
      let html = '';
      const context = createContext({ CRM_WEB_RECUPERADO:recuperado, LLAMADA:{estado:'idle'}, TEL_TXT:{oficial:'849-000-0000'},
        esc, nombreDe:() => 'Cliente demo', abreModal:h => { html = h; }, $:() => ({ querySelector:() => ({}) }), avisa(){}, cierraModal(){} });
      runInContext(codigo, context);
      context.llamaAlContacto({ wa_phone:tel });
      return html;
    };
    const recuperado = cuadro(true, '18095550101');
    assert.doesNotMatch(recuperado, /data-oficial/, file);
    assert.match(recuperado, /href="tel:\+18095550101"/);
    assert.match(cuadro(true, ''), /no tiene teléfono/);
    assert.match(cuadro(false, '18095550101'), /data-oficial/);
  }
});
