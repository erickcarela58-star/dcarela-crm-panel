// Adjuntos MANUALES por la línea WhatsApp Web. Solo se llama cuando la persona pulsa Enviar.
// Regla: un archivo de la cola = un identificador = como mucho un envío. Si algo queda en duda se
// consulta el estado con ese mismo identificador; nunca se manda otro por su cuenta.
export const TROZO_WEB = 1048576;
export const TOPES_WEB_MB = Object.freeze({ image: 8, video: 16, audio: 16, voice: 16, document: 100 });

const MOTIVOS = {
  media_download: 'el equipo que envía no pudo bajar el archivo',
  media_integrity: 'el archivo llegó dañado al equipo que envía',
  media_unsupported: 'el equipo que envía no admite ese archivo',
  not_connected: 'WhatsApp Web no estaba conectado',
  media_disabled: 'el envío de archivos se apagó',
};
const EN_CURSO = ['queued', 'sending'];

export function motivoDeNoSalida(status, reason) {
  if (status === 'expired') return 'venció esperando en la cola';
  return MOTIVOS[reason] || 'se canceló porque cambió la conversación';
}

// La grabación del panel (OGG/Opus) sale como nota de voz, igual que hacía el puente anterior.
export function tipoDeEnvio(adjunto) {
  return adjunto.tipo === 'audio' && /ogg|opus/i.test(adjunto.mime || '') ? 'voice' : adjunto.tipo;
}

async function bytesDe(adjunto) {
  if (adjunto.datos) return Uint8Array.from(atob(adjunto.datos), c => c.charCodeAt(0));
  return new Uint8Array(await adjunto.archivo.arrayBuffer());
}
function aBase64(bytes) {
  let texto = '';
  for (let i = 0; i < bytes.length; i += 32768) texto += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(texto);
}
const esRechazo = r => Number(r.status) >= 400 && Number(r.status) < 500;

// Devuelve { estado, status?, error?, id? } con estado:
//   aceptado       el servidor lo tiene (en cola, saliendo o ya aceptado por WhatsApp)
//   revision       no hay confirmación: se mira el chat antes de repetir
//   no_salio       consta que no salió; volver a pulsar crea un intento nuevo
//   rechazado      no se guardó
//   sin_confirmar  no se sabe si se guardó; volver a pulsar usa el mismo identificador
export async function enviaAdjuntoWeb({ adjunto, conversacion, pie = '', responde = '', llama, endpoint, endpointSubida,
  crypto = globalThis.crypto, uuid = () => globalThis.crypto.randomUUID(),
  espera = ms => new Promise(r => setTimeout(r, ms)), progreso = () => {} }) {
  if (adjunto.solicitud?.conversacion !== conversacion) adjunto.solicitud = { id: uuid(), conversacion, pedida: false };
  const solicitud = adjunto.solicitud, id = solicitud.id;
  const segunEstado = r => {
    if (r.status === 'review') return { estado: 'revision', status: r.status, id };
    if (r.status === 'expired' || r.status === 'canceled') {
      adjunto.solicitud = null;
      return { estado: 'no_salio', status: r.status, id, error: motivoDeNoSalida(r.status, r.reason) };
    }
    return { estado: 'aceptado', status: r.status, id };
  };
  const consulta = () => llama({ action: 'status', request_id: id }, { endpoint });
  const sinConfirmar = r => ({ estado: 'sin_confirmar', id, error: r?.error || 'No hubo respuesta del servidor.' });

  // Ya se había pedido: primero se pregunta qué pasó.
  if (solicitud.pedida) {
    const previo = await consulta();
    if (previo.ok) return segunEstado(previo);
    if (previo.status !== 404) return sinConfirmar(previo);
  }

  const tipo = tipoDeEnvio(adjunto);
  if (!TOPES_WEB_MB[tipo]) return { estado: 'rechazado', error: 'Ese tipo de archivo todavía no sale por WhatsApp Web.' };
  let bytes;
  try { bytes = await bytesDe(adjunto); }
  catch { return { estado: 'rechazado', error: 'No se pudo leer el archivo. Vuelve a adjuntarlo.' }; }
  if (!bytes.length) return { estado: 'rechazado', error: 'El archivo está vacío o no terminó de prepararse.' };
  if (bytes.length > TOPES_WEB_MB[tipo] * 1048576) {
    return { estado: 'rechazado', error: 'Por WhatsApp Web este tipo de archivo admite hasta ' + TOPES_WEB_MB[tipo] + ' MB.' };
  }
  const huella = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(b => b.toString(16).padStart(2, '0')).join('');

  const subida = uuid(), total = Math.ceil(bytes.length / TROZO_WEB);
  for (let index = 0; index < total; index++) {
    progreso(Math.round(index / total * 100));
    const trozo = { action: 'upload', upload_id: subida, index, total, base64: aBase64(bytes.subarray(index * TROZO_WEB, (index + 1) * TROZO_WEB)) };
    // Repetir un trozo solo lo reescribe: no envía nada.
    let r;
    for (let intento = 1; intento <= 3; intento++) {
      r = await llama(trozo, { endpoint: endpointSubida });
      if (r.ok || esRechazo(r) || r.code === 'migration_in_progress' || r.code === 'wa_media_disabled') break;
      if (intento < 3) await espera(800 * intento);
    }
    if (!r.ok) return { estado: 'rechazado', error: r.error || 'No se pudo subir el archivo.', code: r.code };
  }

  solicitud.pedida = true;
  const r = await llama({ action: 'send_media', request_id: id, conversation_id: conversacion, upload_id: subida, total, kind: tipo,
    mime: adjunto.mime || 'application/octet-stream', filename: String(adjunto.nombre || 'archivo').slice(-255), size: bytes.length, sha256: huella,
    caption: tipo === 'voice' || tipo === 'audio' ? '' : pie,
    ...(adjunto.thumb && adjunto.thumb.length <= 16384 ? { thumb: adjunto.thumb } : {}),
    ...(responde ? { reply_to: responde } : {}),
    ...(adjunto.gif && tipo === 'video' ? { gif: true } : {}) }, { endpoint });
  if (r.ok) return segunEstado(r);
  // El identificador ya está en el servidor con otros datos: lo primero que se guardó es lo que vale.
  if (r.code === 'wa_web_conflict') {
    const guardado = await consulta();
    return guardado.ok ? segunEstado(guardado) : sinConfirmar(r);
  }
  if (esRechazo(r) || r.code === 'migration_in_progress' || r.code === 'wa_media_disabled') {
    return { estado: 'rechazado', error: r.error, code: r.code };
  }
  const guardado = await consulta();
  return guardado.ok ? segunEstado(guardado) : sinConfirmar(r);
}

// Frase con el estado real de varios archivos. Cada elemento es el estado o { status, reason }.
export function resumenDeEnvios(estados) {
  const filas = estados.map(e => typeof e === 'string' ? { status: e } : e);
  const cuenta = (...s) => filas.filter(f => s.includes(f.status)).length;
  const enviados = cuenta('submitted'), curso = cuenta(...EN_CURSO), dudosos = cuenta('review');
  const fallidos = filas.filter(f => f.status === 'expired' || f.status === 'canceled');
  const partes = [];
  if (enviados) partes.push(enviados + (enviados === 1 ? ' archivo enviado' : ' archivos enviados') + ' a WhatsApp.');
  if (curso) partes.push(curso + ' en curso. No lo repitas.');
  if (dudosos) partes.push(dudosos + ' sin confirmación: revisa el chat en WhatsApp antes de repetirlo.');
  if (fallidos.length) partes.push(fallidos.length + ' no salió: ' + motivoDeNoSalida(fallidos[0].status, fallidos[0].reason) + '.');
  return partes.join(' ');
}
