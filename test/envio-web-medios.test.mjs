// Un clic nunca manda dos veces. Servidor de mentira; nada sale a ninguna parte.
// node --test test/envio-web-medios.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto, randomUUID } from 'node:crypto';
import { enviaAdjuntoWeb, tipoDeEnvio, resumenDeEnvios, TROZO_WEB } from '../envio-web-medios.js';

// Un servidor con la regla real: un identificador = como mucho una fila.
function servidor({ falla = () => null } = {}) {
  const filas = new Map(), llamadas = [];
  const llama = async (cuerpo, { endpoint }) => {
    llamadas.push({ ...cuerpo, endpoint });
    const previo = falla(cuerpo, llamadas);
    if (previo?.antes) return previo.antes;
    let respuesta;
    if (cuerpo.action === 'upload') respuesta = { ok: true, index: cuerpo.index };
    else if (cuerpo.action === 'status') {
      const f = filas.get(cuerpo.request_id);
      respuesta = f ? { ok: true, request_id: cuerpo.request_id, status: f.status, reason: f.reason } : { ok: false, status: 404, error: 'No existe' };
    } else {
      const f = filas.get(cuerpo.request_id);
      if (f && (f.sha256 !== cuerpo.sha256 || f.caption !== cuerpo.caption)) respuesta = { ok: false, status: 409, code: 'wa_web_conflict', error: 'ya usada' };
      else {
        if (!f) filas.set(cuerpo.request_id, { ...cuerpo, status: 'queued' });
        respuesta = { ok: true, request_id: cuerpo.request_id, status: filas.get(cuerpo.request_id).status };
      }
    }
    return previo?.despues || respuesta;
  };
  const envio = (adjunto, extra = {}) => enviaAdjuntoWeb({ adjunto, conversacion: 'chat-1', pie: 'Pie', llama,
    endpoint: 'S', endpointSubida: 'U', crypto: webcrypto, uuid: randomUUID, espera: async () => {}, ...extra });
  return { filas, llamadas, envio };
}
const foto = (bytes = 3000) => ({ tipo: 'image', mime: 'image/jpeg', nombre: 'foto.jpg', datos: Buffer.alloc(bytes, 65).toString('base64') });

test('sube por trozos de 1 MiB y pide un solo envío con la forma exacta', async () => {
  const s = servidor(), adjunto = foto(2 * TROZO_WEB + 10);
  const r = await s.envio(adjunto);
  assert.equal(r.estado, 'aceptado');
  const subidas = s.llamadas.filter(c => c.action === 'upload');
  assert.deepEqual(subidas.map(c => [c.index, c.total, c.endpoint]), [[0, 3, 'U'], [1, 3, 'U'], [2, 3, 'U']]);
  assert.equal(Buffer.from(subidas[2].base64, 'base64').length, 10);
  const pedido = s.llamadas.filter(c => c.action === 'send_media');
  assert.equal(pedido.length, 1);
  assert.deepEqual(Object.keys(pedido[0]).sort(), ['action', 'caption', 'conversation_id', 'endpoint', 'filename', 'kind', 'mime', 'request_id', 'sha256', 'size', 'total', 'upload_id']);
});

test('desde un archivo (documento grande) y desde la grabadora (nota de voz)', async () => {
  const s = servidor();
  const doc = { tipo: 'document', mime: 'application/pdf', nombre: 'c.pdf', grande: true, archivo: new Blob([Buffer.alloc(5000, 1)]) };
  assert.equal((await s.envio(doc)).estado, 'aceptado');
  assert.equal(s.llamadas.at(-1).size, 5000);
  const voz = { tipo: 'audio', mime: 'audio/ogg', nombre: 'nota-de-voz.ogg', datos: 'T2dnUw==' };
  assert.equal(tipoDeEnvio(voz), 'voice');
  await s.envio(voz, { pie: '' });
  assert.equal(s.llamadas.at(-1).kind, 'voice');
  assert.equal(tipoDeEnvio({ tipo: 'audio', mime: 'audio/mpeg' }), 'audio');
});

test('si se pierde la respuesta del envío, volver a pulsar no crea otro', async () => {
  let cortes = 0;
  const s = servidor({ falla: c => c.action === 'send_media' && cortes++ === 0 ? { despues: { ok: false, red: true, error: 'sin red' } }
    : c.action === 'status' && cortes === 1 ? (cortes++, { antes: { ok: false, red: true, error: 'sin red' } }) : null });
  const adjunto = foto();
  assert.equal((await s.envio(adjunto)).estado, 'sin_confirmar');
  const otra = await s.envio(adjunto);
  assert.equal(otra.estado, 'aceptado');
  assert.equal(s.filas.size, 1);
  assert.equal(s.llamadas.filter(c => c.action === 'send_media').length, 1, 'la segunda vez basta con consultar el estado');
});

test('si no llegó a guardarse, el reintento usa el MISMO identificador', async () => {
  let primero = true;
  const s = servidor({ falla: c => c.action === 'send_media' && primero ? (primero = false, { antes: { ok: false, status: 504, error: 'tiempo' } }) : null });
  const adjunto = foto();
  assert.equal((await s.envio(adjunto)).estado, 'sin_confirmar');
  assert.equal((await s.envio(adjunto)).estado, 'aceptado');
  const ids = s.llamadas.filter(c => c.action === 'send_media').map(c => c.request_id);
  assert.equal(ids.length, 2); assert.equal(ids[0], ids[1]); assert.equal(s.filas.size, 1);
});

test('revisión no se reenvía; lo que consta que no salió permite un intento nuevo a mano', async () => {
  const s = servidor();
  const adjunto = foto(); await s.envio(adjunto);
  const id = adjunto.solicitud.id;
  s.filas.get(id).status = 'review';
  assert.equal((await s.envio(adjunto)).estado, 'revision');
  assert.equal(s.llamadas.filter(c => c.action === 'send_media').length, 1);
  Object.assign(s.filas.get(id), { status: 'canceled', reason: 'media_download' });
  const r = await s.envio(adjunto);
  assert.equal(r.estado, 'no_salio');
  assert.match(r.error, /bajar el archivo/);
  assert.equal(s.llamadas.filter(c => c.action === 'send_media').length, 1);
  assert.equal((await s.envio(adjunto)).estado, 'aceptado');
  assert.notEqual(adjunto.solicitud.id, id);
});

test('cambiar el pie después de un envío guardado no crea un segundo mensaje', async () => {
  let ciego = 0;
  const s = servidor({ falla: c => c.action === 'send_media' && ciego === 0 ? (ciego = 1, { despues: { ok: false, status: 502 } })
    : c.action === 'status' && ciego === 1 ? (ciego = 2, { antes: { ok: false, status: 502 } }) : null });
  const adjunto = foto(); await s.envio(adjunto);
  const r = await s.envio(adjunto, { pie: 'otro texto' });
  assert.equal(r.estado, 'aceptado');
  assert.equal(s.filas.size, 1);
});

test('un rechazo se dice tal cual; la subida se reintenta pero un rechazo no', async () => {
  const s = servidor({ falla: c => c.action === 'upload' ? { antes: { ok: false, status: 409, error: 'todavía no admite archivos' } } : null });
  const r = await s.envio(foto());
  assert.deepEqual([r.estado, r.error], ['rechazado', 'todavía no admite archivos']);
  assert.equal(s.llamadas.length, 1);
  let n = 0;
  const inestable = servidor({ falla: c => c.action === 'upload' && n++ < 2 ? { antes: { ok: false, red: true, error: 'sin red' } } : null });
  assert.equal((await inestable.envio(foto())).estado, 'aceptado');
  const grande = await servidor().envio(foto(8 * 1048576 + 1));
  assert.equal(grande.estado, 'rechazado');
  assert.match(grande.error, /8 MB/);
});

test('el resumen dice el estado real de cada archivo', () => {
  assert.equal(resumenDeEnvios(['submitted', 'submitted']), '2 archivos enviados a WhatsApp.');
  assert.match(resumenDeEnvios(['submitted', 'queued', 'sending']), /1 archivo enviado.*2 en curso/);
  assert.match(resumenDeEnvios(['review']), /sin confirmación.*antes de repetir/i);
  assert.match(resumenDeEnvios([{ status: 'canceled', reason: 'not_connected' }]), /no salió.*no estaba conectado/);
  assert.match(resumenDeEnvios(['expired']), /no salió.*venció/);
});
