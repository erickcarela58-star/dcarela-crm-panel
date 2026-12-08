import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const trozo = patron => html.match(patron)[0];

const chats = { web: { source: 'whatsapp_qr' }, oficial: { source: 'whatsapp_cloud' }, ig: { source: 'instagram' } };
const canalDe = c => c.source;
const reenviaMensaje = new Function('CRM_WEB_RECUPERADO', 'buscaConv', 'canalDe', 'llama', 'endpointWeb', 'crypto',
  trozo(/function reenviaMensaje\(m, destId\)\{[\s\S]*?\n}\n/) + 'return reenviaMensaje;')(
  true, id => chats[id], canalDe, (cuerpo, opciones) => ({ cuerpo, opciones }), n => '/' + n, { randomUUID: () => 'uuid' });

test('a la línea oficial se reenvía el mensaje guardado, con su archivo', () => {
  const r = reenviaMensaje({ id: 'm1', body: '[image]' }, 'oficial');
  assert.deepEqual(r.cuerpo, { action: 'forwardOficial', request_id: 'uuid', conversation_id: 'oficial', message_id: 'm1' });
  assert.equal(r.opciones.endpoint, '/crmWebSend');
});

test('WhatsApp Web y las demás redes salen como antes', () => {
  assert.equal(reenviaMensaje({ id: 'm1', body: 'Hola' }, 'web').cuerpo.action, 'forward');
  assert.deepEqual(reenviaMensaje({ id: 'm1', body: 'Hola' }, 'ig').cuerpo, { action: 'sendText', conversation_id: 'ig', body: 'Hola' });
});

test('un mensaje guardado sin «id» dentro conserva el de su documento', () => {
  const filas = new Function('instanteMsg', trozo(/function filasDeMensajes\(s\)\{[\s\S]*?\n}\n/) + 'return filasDeMensajes;')(() => 0);
  const doc = (id, data) => ({ id, data: () => data });
  const [sin, con] = filas({ docs: [doc('d1', { wamid: 'w1' }), doc('d2', { id: 'm2' })] });
  assert.equal(reenviaMensaje(sin, 'oficial').cuerpo.message_id, 'd1');
  assert.equal(reenviaMensaje(sin, 'web').cuerpo.message_id, 'd1');
  assert.equal(con.id, 'm2');
});

test('al reenviar un archivo aparecen los chats de las dos líneas de WhatsApp', () => {
  const filtro = trozo(/\.filter\(c => !conArchivo \|\| [^\n]*\)\n/).trim().replace(/^\.filter\(/, '').replace(/\)$/, '');
  const pasa = new Function('conArchivo', 'canalDe', 'return ' + filtro)(true, canalDe);
  assert.deepEqual(Object.values(chats).map(pasa), [true, true, false]);
});
