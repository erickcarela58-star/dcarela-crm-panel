// 24/12/2026: el mismo video dos veces en el hilo, y uno ya enviado que seguía «En cola». Datos inventados.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { sinCopias } from '../copias-hd.mjs';

const video = (wamid, extra = {}) => ({ wamid, conversation_id:'c1', direction:'in', msg_type:'video', media_id:'fbs:' + wamid, ...extra });
const copia = (de, hd = true) => ({ metadata:{ copia_de:{ wamid:de, hd } } });
const ven = lista => sinCopias(lista).map(m => m.wamid);

test('del normal y su HD se ve solo el HD, llegue el que llegue primero', () => {
  assert.deepEqual(ven([video('N'), video('HD', copia('N')), video('otro')]), ['HD', 'otro']);
  assert.deepEqual(ven([video('HD', copia('N')), video('N')]), ['HD']);
});
test('se queda el normal si el HD aún no tiene archivo o el navegador puede no abrirlo', () => {
  assert.deepEqual(ven([video('N'), video('HD', { ...copia('N'), media_id:null })]), ['N']);
  assert.deepEqual(ven([video('N'), video('HEVC', copia('N', false))]), ['N']);
});
test('nunca se esconde algo que WhatsApp no marcó como copia, ni un mensaje de otro sentido, otro tipo o eliminado', () => {
  assert.deepEqual(ven([video('A'), video('B')]), ['A', 'B']);
  assert.deepEqual(ven([video('HD', copia('no-llego'))]), ['HD']);
  assert.deepEqual(ven([video('N', { direction:'out' }), video('X', copia('N'))]), ['N', 'X']);
  assert.deepEqual(ven([video('N', { msg_type:'image' }), video('X', copia('N'))]), ['N', 'X']);
  assert.deepEqual(ven([video('N'), video('X', { metadata:{ ...copia('N').metadata, deleted:true } })]), ['N', 'X']);
  assert.deepEqual(ven([video('N', copia('N'))]), ['N']);
});

for (const archivo of ['index.html', 'v2.html']) {
  const html = readFileSync(new URL('../' + archivo, import.meta.url), 'utf8');
  const trozo = (a, b) => { const i = html.indexOf(a), f = html.indexOf(b, i); assert.ok(i > 0 && f > i, a); return html.slice(i, f); };
  test(`${archivo}: el globo de un video desaparece en cuanto llega el enviado, y no antes`, () => {
    const c = createContext({ ENVIANDO:[], MSGS:[], pintaMensajes(){}, PENDIENTES_WEB:null, ENVIOS_WEB:null, globoDeEnvio:e => e,
      instanteMsg:m => Date.parse(m.created_at), esBajoDemanda:() => false });
    runInContext(trozo('const VIDA_ENVIANDO_MS', '// Lo que no llegó: las reglas') + trozo('function globosEnviando(', '// A que mensaje contesta este.'), c);
    const llamada = trozo("apuntaEnviando({conv:conversation,tipo:a.tipo,body:pie", '\n');
    runInContext("conversation='c1';pie='';a={tipo:'video',mime:'video/mp4'};r={id:'pedido-1'};" + llamada, c);
    assert.equal(c.globosEnviando('c1').length, 1);
    const enviado = id => ({ conversation_id:'c1', direction:'out', msg_type:'video', body:'[video]', media_id:'fbs:x', created_at:new Date().toISOString(), metadata:{ crm_web_request_id:id } });
    c.MSGS = [enviado('otro-pedido')]; assert.equal(c.globosEnviando('c1').length, 1, 'otro video no lo retira');
    c.MSGS = [enviado('pedido-1')]; assert.equal(c.globosEnviando('c1').length, 0);
  });
  test(`${archivo}: el hilo pasa por sinCopias`, () => assert.match(html, /const ordenados = sinCopias\(MSGS\)\.concat\(/));
}
