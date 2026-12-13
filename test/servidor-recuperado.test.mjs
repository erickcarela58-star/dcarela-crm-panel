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

test('el envío masivo no marca chats del 5644 en el servidor recuperado y sigue con los demás', async () => {
  for (const file of paginas) {
    const codigo = trozo(lee(file), 'async function abreMensajesMasivos(origen){', '/* ---- Anuncios de Meta');
    const abre = async (recuperado, chats) => {
      const avisos = []; let html = '';
      const context = createContext({ CRM_WEB_RECUPERADO:recuperado, CONVS:chats, MM_TOPE:1, MM_PAUSA_BURBUJAS:0, MM_PAUSA_PERSONAS:0,
        esc, nombreDe:c => c.id, nombreReal:c => c.id, llevaDormido:() => 3, mmBloqueo:() => '', mmPartes:() => ['hola'],
        canalDe:c => c.source, redSocial:() => false, cargaPlantillas:async () => [],
        avisa:(...a) => avisos.push(a.join(' | ')),
        abreModal:h => { html = h; return { querySelectorAll:() => [], querySelector:() => null, addEventListener(){} }; },
        $:() => ({}), });
      runInContext(codigo, context);
      await context.abreMensajesMasivos('etapa:nuevo');
      return { html, avisos };
    };
    const qr = { id:'qr-demo', source:'whatsapp_qr', last_customer_reply_at:new Date().toISOString() };
    const api = { id:'api-demo', source:'whatsapp_cloud', last_customer_reply_at:new Date().toISOString() };
    const mixto = await abre(true, [qr, api]);
    assert.match(mixto.html, /data-mmsel="api-demo"/, file);
    assert.doesNotMatch(mixto.html, /data-mmsel="qr-demo"/);
    assert.match(mixto.html, /envío masivo por el 5644 no está abierto/);
    const soloQr = await abre(true, [qr]);
    assert.equal(soloQr.html, '');
    assert.match(soloQr.avisos[0], /5644 no está abierto/);
    assert.match((await abre(false, [qr])).html, /data-mmsel="qr-demo"/);
  }
});
