// Lo que no salió y el servidor intenta otra vez solo. Quien decide y envía es el servidor (crm-web-reintentos.cjs): aquí se enseña lo que
// tiene pendiente cada chat, lo haya escrito quien lo haya escrito y aunque se cerrara el navegador, con «Enviar ahora» y «Cancelar».
const CADA_MS = 15000;
const TIPO = { image:'image', video:'video', audio:'audio', voice:'voice', document:'file' };
const NOMBRE = { image:'Foto', video:'Video', audio:'Audio', voice:'Nota de voz', document:'Archivo' };
const horaCorta = ms => new Date(ms).toLocaleTimeString('es-DO', { hour:'numeric', minute:'2-digit' });

export const MOTIVOS_SERVIDOR = {
  agotado: 'Se intentó varias veces y no se pudo.',
  apagado: 'El reenvío automático está apagado en Configuración.',
  not_connected: 'WhatsApp Web estaba desconectado.',
  media_download: 'No se pudo leer el archivo.',
  media_integrity: 'El archivo llegó dañado.',
  media_unsupported: 'WhatsApp no admite ese archivo.',
  reemplazado: 'El equipo ya le escribió otro mensaje después.',
  no_recibe: 'Este contacto pidió no recibir mensajes o está bloqueado.',
  cita_cambiada: 'La cita de ese recordatorio pasó, cambió o se canceló.',
};
/** Ya no hay nada que enseñar: alguien lo canceló o el cliente ya recibió ese mismo mensaje. */
export const RETIRADOS = new Set(['cancelado', 'repetido', 'reemplazada', 'mensaje_borrado']);

/** «Se reintenta solo · intento 2, 6:10 p. m.», o qué lo está deteniendo. */
export function textoReintento(r, { hora = horaCorta, sola = false, dia = ms => new Date(ms).toDateString(), ahora = Date.now() } = {}){
  const solo = sola ? 'sola' : 'solo', a = v => hora(Date.parse(v)), manana = dia(Date.parse(r.at)) !== dia(ahora) ? 'mañana, ' : '';
  if (r.linea === 'desconectada') return 'Se reintenta ' + solo + ' cuando vuelva WhatsApp Web, hasta las ' + a(r.hasta);
  if (r.linea === 'pausa') return 'La línea está en pausa. Se reintenta ' + solo + ' al quitarla, hasta las ' + a(r.hasta);
  return 'Se reintenta ' + solo + ' · intento ' + r.intento + ', ' + manana + a(r.at);
}
const boton = (accion, id, texto) => '<button type="button" data-envio="' + accion + '" data-envio-id="' + id + '">' + texto + '</button>';
/** Los dos botones de lo que espera otro intento. Con la línea detenida «Enviar ahora» no serviría de nada. */
export const botonesReintento = (r, id) => (r.linea ? '' : boton('ya', id, 'Enviar ahora')) + boton('cancela', id, 'Cancelar');

const ESTADO = { queued:'cola', sending:'saliendo', review:'dudoso' };
export function envioDePendiente(m, conv){
  const estado = ESTADO[m.status] || 'no_salio';
  return { id:m.request_id, conv:String(conv), text:m.texto || '', cita:null, at:m.created_at, estado, enServidor:true, lista:true, reintento:m.reintento || null,
    motivo: estado === 'no_salio' ? MOTIVOS_SERVIDOR[m.reason] || 'WhatsApp Web no respondió a tiempo.' : '',
    de: m.recordatorio ? 'Recordatorio de cita.' : m.mio ? '' : m.autor ? 'Lo escribió ' + m.autor + '.' : 'Lo escribió otra persona del equipo.',
    ...(m.media ? { media:{ ...m.media, nombre:NOMBRE[m.media.kind] || 'Archivo', tipo:TIPO[m.media.kind] || 'file' } } : {}) };
}
/** Debajo del mensaje al que se reaccionó: qué pasa con esa reacción. '' = nada que decir. */
export function pieReaccion(o, esc, opciones){
  if (!o || !o.reintento && !['failed', 'canceled'].includes(o.status)) return '';
  const id = esc(o.request_id), cual = o.emoji ? 'La reacción ' + esc(o.emoji) : 'Quitar la reacción';
  return o.reintento
    ? '<div class="enespera"><span>' + cual + ': ' + esc(textoReintento(o.reintento, { ...opciones, sola:true })).replace(/^\S/, l => l.toLowerCase()) + '</span>' + botonesReintento(o.reintento, id) + '</div>'
    : '<div class="enespera fallo"><span>' + cual + ' no salió.</span>' + boton('ya', id, 'Enviar otra vez') + boton('cancela', id, 'Quitar') + '</div>';
}

/** `llama` pide al servidor; `abierto` dice qué chat se está viendo: solo ese se vuelve a preguntar, y solo mientras le quede algo. */
export function creaPendientes({ llama, abierto, cambia = () => {}, pausa = setTimeout, borra = clearTimeout }){
  const porChat = new Map(); let reloj = 0, noSabe = false, turno = 0;
  const vacio = { mensajes:[], reacciones:[] }, lista = conv => porChat.get(String(conv)) || vacio;
  async function carga(conv){
    conv = String(conv); if (noSabe) return;
    const mio = ++turno; let r;
    try { r = await llama({ action:'pending', conversation_id:conv }); } catch { r = { ok:false }; }
    // Un servidor o una entrada anteriores no conocen esta pregunta: no se repite.
    if (r?.status === 400) { noSabe = true; return; }
    if (r?.ok && mio === turno) {
      const nuevo = { mensajes:(r.mensajes || []).filter(m => !RETIRADOS.has(m.reason)).map(m => envioDePendiente(m, conv)), reacciones:r.reacciones || [] };
      const antes = JSON.stringify(lista(conv));
      if (nuevo.mensajes.length || nuevo.reacciones.length) porChat.set(conv, nuevo); else porChat.delete(conv);
      if (antes !== JSON.stringify(lista(conv))) cambia(conv);
    }
    if (mio === turno) programa(conv);
  }
  function programa(conv){
    borra(reloj); reloj = 0;
    const l = lista(conv), espera = l.mensajes.some(e => e.estado !== 'no_salio') || l.reacciones.some(o => ['queued', 'sending'].includes(o.status));
    if (espera && String(abierto() || '') === conv) reloj = pausa(() => { reloj = 0; if (String(abierto() || '') === conv) void carga(conv); }, CADA_MS);
  }
  return {
    carga,
    mensajes: conv => lista(conv).mensajes,
    reaccion: (conv, mensaje) => lista(conv).reacciones.find(o => o.message_id === String(mensaje)) || null,
    /** 'now' | 'cancel' sobre la misma solicitud: el servidor nunca crea otra. */
    opera: (id, operation) => llama({ action:'retry', request_id:id, operation }).catch(() => ({ ok:false, status:0 })),
  };
}
