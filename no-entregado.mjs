// Mensajes nuestros que no llegaron o que WhatsApp no ha confirmado. Solo un rechazo (failed) prueba que NO llegó: sin acuse, a quien
// nunca había escrito, puede haber llegado (se ve en WhatsApp Web). Eso se dice «Sin confirmar», nunca «No entregado». Que el cliente escriba DESPUÉS no hace llegar lo viejo, así que cada mensaje se juzga en su momento.
// La misma regla está en el servidor (entrega-mensajes.cjs), que es quien decide y evita que salga dos veces. Aquí nada se envía solo.
export const ESPERA_ACUSE_MS = 10 * 60 * 1000;
const DIA_MS = 24 * 3600000, SOLO_SI_ESCRIBE = '463';
const FALLIDOS = new Set(['failed', 'rejected']);
const SE_REENVIA = new Set(['text', 'image', 'video', 'audio', 'voice', 'file', 'document']);
const enMs = v => Date.parse(String(v || ''));
const fechaDe = m => enMs(m?.created_at);
const claveDe = m => String(m?._id || m?.id || '');

/** WhatsApp lo rechazó: esto sí es «no entregado». Lo demás que da noEntregado() es una duda. */
export const esRechazo = m => FALLIDOS.has(m?.delivery_status);
const esNuestro = m => m?.direction === 'out' && m.msg_type !== 'reaction' && !m.metadata?.deleted && !m.metadata?.deleted_at;
/** Salió del CRM por WhatsApp Web, no tiene acuse y, hasta donde se ve, la persona no había escrito antes. Falta que pasen los diez minutos. */
function sinAcuse(m, hilo, { instante = fechaDe, ultimaDelCliente = '', incompleto = false } = {}){
  if (incompleto || !esNuestro(m) || String(m.delivery_status || 'sent') !== 'sent' || !m.metadata?.crm_web_request_id) return false;
  const salio = instante(m);
  return !(enMs(ultimaDelCliente) < salio) && !hilo.some(x => x.direction === 'in' && instante(x) < salio);
}

/**
 * `ctx`: { ahora, instante, ultimaDelCliente, incompleto, oficial, red }. `ultimaDelCliente` es la fecha guardada en la ficha;
 * `incompleto`, que el hilo tiene más mensajes que los cargados: no se sabe si la persona ya había escrito y no se afirma nada.
 */
export function noEntregado(m, hilo, ctx = {}){
  if (esNuestro(m) && FALLIDOS.has(m.delivery_status)) return true;
  const { ahora = Date.now(), instante = fechaDe } = ctx;
  return sinAcuse(m, hilo, ctx) && ahora - instante(m) >= ESPERA_ACUSE_MS;
}
/** Cuándo hay que volver a mirar el hilo: el paso de los diez minutos no avisa a nadie. */
export function venceAcuse(hilo, ctx = {}){
  const { ahora = Date.now(), instante = fechaDe } = ctx;
  return Math.min(Infinity, ...hilo.filter(m => ahora - instante(m) < ESPERA_ACUSE_MS && sinAcuse(m, hilo, ctx)).map(m => instante(m) + ESPERA_ACUSE_MS));
}
const mismoContenido = (a, b) => String(a.msg_type || 'text') === String(b.msg_type || 'text') && String(a.body || '') === String(b.body || '')
  && Number(a.media_size || 0) === Number(b.media_size || 0);

/** Qué se puede hacer con él: 'llego' | 'repetido' | 'no_escribe' | 'ventana' | 'red' | 'otro_tipo' | 'reenviar'. */
export function queHacer(m, hilo, ctx = {}){
  if (!noEntregado(m, hilo, ctx)) return 'llego';
  const { ahora = Date.now(), instante = fechaDe, ultimaDelCliente = '', oficial = false, red = false } = ctx, salio = instante(m);
  const despues = hilo.filter(x => x !== m && x.direction === 'out' && instante(x) > salio);
  if (despues.some(x => x.metadata?.reenvio_de === claveDe(m)
      || mismoContenido(x, m) && !FALLIDOS.has(x.delivery_status) && !noEntregado(x, hilo, ctx))) return 'repetido';
  if (red) return 'red';
  if (oficial) {
    const ultima = Math.max(0, ...hilo.filter(x => x.direction === 'in').map(instante), enMs(ultimaDelCliente) || 0);
    if (ahora - ultima > DIA_MS) return 'ventana';
  } else {
    const porOtraCausa = FALLIDOS.has(m.delivery_status) && m.delivery_error && m.delivery_error !== SOLO_SI_ESCRIBE;
    if (!porOtraCausa && !ultimaDelCliente && !hilo.some(x => x.direction === 'in')) return 'no_escribe';
  }
  return SE_REENVIA.has(String(m.msg_type || 'text')) ? 'reenviar' : 'otro_tipo';
}
/** Los que ya se pueden enviar otra vez. Como en la bandeja: del último mes y posteriores a lo último que sí le llegó. */
export function porReenviar(hilo, ctx = {}){
  const { ahora = Date.now(), instante = fechaDe } = ctx;
  const llego = Math.max(0, ...hilo.filter(m => m.direction === 'out' && ['delivered', 'read'].includes(m.delivery_status)).map(instante));
  // Una duda no se empuja a repetir: si le llegó, recibiría el mensaje dos veces.
  return hilo.filter(m => esRechazo(m) && instante(m) > llego && ahora - instante(m) < 30 * DIA_MS && queHacer(m, hilo, ctx) === 'reenviar');
}

export function motivoNoEntregado(m, { oficial = false, red = false } = {}){
  if (oficial || red) return (red ? 'Meta' : 'WhatsApp') + ' no entregó este mensaje' + (m.delivery_error ? ' (código ' + m.delivery_error + ')' : '') + '.';
  if (!esRechazo(m)) return 'Enviado. WhatsApp todavía no ha confirmado que le llegó; puede que sí.';
  return !m.delivery_error || m.delivery_error === SOLO_SI_ESCRIBE
    ? 'WhatsApp no lo entregó: cuando salió, esta persona todavía no le había escrito a este número.'
    : 'WhatsApp no aceptó este mensaje (código ' + m.delivery_error + ').';
}

const TEXTO = {
  no_escribe: 'No le llegó: esta persona no le ha escrito a este número.',
  ventana: 'No le llegó, y ya pasaron 24 horas desde que escribió.',
  red: 'No le llegó. Escríbale de nuevo o hágalo desde la bandeja de Meta.',
  otro_tipo: 'No le llegó. Este tipo de mensaje hay que hacerlo de nuevo.',
  reenviar: 'No le llegó. Ahora sí puede enviarlo otra vez.',
};
const DUDA = 'Enviado, pero WhatsApp no ha confirmado que le llegó.';
const boton = (dato, id, texto, extra = '') => '<button type="button" ' + dato + '="' + id + '"' + extra + '>' + texto + '</button>';
/** El pie que explica, dentro del globo, por qué no llegó y qué se puede hacer. `marcha`: 'enviando' | 'dudoso' si ya se pulsó. */
export function pieNoEntregado(m, hilo, ctx, esc, marcha = ''){
  const que = queHacer(m, hilo, ctx), id = esc(claveDe(m));
  if (que === 'llego') return '';
  const duda = !esRechazo(m);
  if (que === 'repetido') return '<div class="sinllegar resuelto">' + (duda ? 'Sin confirmar' : 'No llegó') + '; se envió otra vez más abajo.</div>';
  if (marcha === 'dudoso') return '<div class="sinllegar">Se pidió otra vez y WhatsApp no lo confirmó. Mire el teléfono antes de repetirlo.</div>';
  const accion = que === 'reenviar'
    ? boton('data-otra-vez', id, marcha === 'enviando' ? 'Enviando…' : 'Enviar otra vez', marcha === 'enviando' ? ' disabled' : '')
    : ['otro_tipo', 'red'].includes(que) ? '' : boton('data-hacer-llegar', id, 'Cómo hacérselo llegar');
  const texto = !duda ? TEXTO[que] : DUDA + (que === 'reenviar' ? ' Mire el teléfono antes de repetirlo.' : '');
  return '<div class="sinllegar' + (duda ? ' duda' : '') + '"><span>' + texto + '</span>' + accion + '</div>';
}

/** Lo que el servidor cuenta de cada chat en `sin_entregar`: horas separadas por comas; «!» si WhatsApp lo rechazó. Los demás son `duda`,
 *  la hora del último sin confirmar, y se callan cuando la persona contesta. */
export function sinEntregarDe(c, ahora = Date.now()){
  const todas = String(c?.sin_entregar || '').split(',').filter(Boolean)
    .map(v => ({ at: enMs(v.replace('!', '')), firme: v.endsWith('!') })).filter(v => v.firme || ahora - v.at >= ESPERA_ACUSE_MS);
  const escribio = enMs(c?.last_customer_reply_at) || 0, horas = todas.filter(v => v.firme);
  return { duda: Math.max(0, ...todas.filter(v => !v.firme && v.at > escribio).map(v => v.at)), n: horas.length, escribio: horas.length > 0 && horas.some(v => escribio > v.at), ultima: Math.max(0, ...horas.map(v => v.at)) };
}
/** ¿Lo último del chat es justamente lo que no llegó? Entonces el ✓ sobra. */
export function ultimoSinEntregar(c, ahora = Date.now()){
  if (c?.ultimo_dir !== 'out') return false;
  const { ultima, duda } = sinEntregarDe(c, ahora);
  return FALLIDOS.has(c.ultimo_entrega) || Math.max(ultima, duda) >= enMs(c.last_message_at) - 60000;
}
export function marcaSinEntregar(c, ahora = Date.now()){
  const { n, escribio, ultima, duda } = sinEntregarDe(c, ahora), esLoUltimo = ultimoSinEntregar(c, ahora);
  if (!n && !esLoUltimo) return '';
  // Lo último puede ser solo una duda aunque antes hubiera un rechazo: se dice lo de lo último.
  if (esLoUltimo && !FALLIDOS.has(c.ultimo_entrega) && duda > ultima) return '<span class="marca-duda" title="Enviado. WhatsApp todavía no ha confirmado que le llegó; puede que sí.">✓ Sin confirmar ·</span> ';
  const cuantos = n <= 1 ? 'Un mensaje suyo no le llegó' : n + ' mensajes suyos no le llegaron';
  // Si lo último es otro mensaje, el rótulo va delante de ese: tiene que quedar claro que lo que falta es algo anterior.
  return '<span class="marca-fallo" title="' + cuantos + (escribio ? '. Ya le escribió: puede enviarlo otra vez.' : '.') + '">⚠ '
    + (esLoUltimo ? 'No entregado' + (n > 1 ? ' (' + n + ')' : '') : n + ' sin entregar ·') + '</span> ';
}
export const textoSinEntregar = n => n === 1 ? 'Hay un mensaje suyo que no le llegó' : 'Hay ' + n + ' mensajes suyos que no le llegaron';

// «Falta avisarle»: lo calcula el servidor (entrega-mensajes.cjs); aquí solo se cuentan los diez minutos. Con un servidor anterior no llega nada.
const PORQUE_FALTA = { sin_enviar:'No se le ha enviado el aviso.', sin_acuse:'WhatsApp no ha confirmado que le llegó.', fallo:'El aviso no le llegó.' };
/** Por qué falta avisarle de esta cita, o '' si no falta. */
export function faltaAvisar(c, ahora = Date.now()){
  if (!(enMs(c?.scheduled_at) > ahora) || c.aviso_falta === 'sin_acuse' && ahora - enMs(c.aviso_falta_at) < ESPERA_ACUSE_MS) return '';
  return PORQUE_FALTA[c.aviso_falta] || '';
}
const diaRD = ms => new Date(ms - 4 * 3600000).toISOString().slice(0, 10);
/** El bloque de arriba de la Agenda: las citas futuras sin avisar; las de hoy primero y destacadas. */
export function listaFaltaHtml(filas, nombre, esc, ahora = Date.now()){
  const faltan = [...new Map(filas.filter(({ c }) => faltaAvisar(c, ahora)).map(({ c }) => [String(c._id || c.id), c]))]
    .sort((a, b) => enMs(a[1].scheduled_at) - enMs(b[1].scheduled_at));
  if (!faltan.length) return '';
  return '<div class="agfalta"><b>Falta avisarle (' + faltan.length + ')</b>' + faltan.map(([id, c]) => {
    const at = enMs(c.scheduled_at), hoy = diaRD(at) === diaRD(ahora);
    const cuando = new Date(at).toLocaleString('es-DO', { timeZone:'America/Santo_Domingo', hour:'numeric', minute:'2-digit', ...(hoy ? {} : { weekday:'short', day:'numeric', month:'short' }) });
    return '<button type="button" class="agfalta-fila' + (hoy ? ' hoy' : '') + '" data-aviso-falta="' + esc(id) + '"><span><b>' + esc(nombre(c)) + '</b> · '
      + (hoy ? 'hoy a las ' : '') + esc(cuando) + '</span><small>' + faltaAvisar(c, ahora) + '</small></button>';
  }).join('') + '</div>';
}

const cuandoAvisaron = (at, ahora) => new Date(enMs(at)).toLocaleString('es-DO', { timeZone:'America/Santo_Domingo', hour:'numeric', minute:'2-digit', ...(diaRD(enMs(at)) === diaRD(ahora) ? {} : { day:'numeric', month:'short' }) });
/** Qué pasó con el recordatorio de la cita. Solo dice «entregado» con el acuse de WhatsApp. null = todavía no hay nada que decir. */
export function avisoDeCita(c, ahora = Date.now()){
  if (faltaAvisar(c, ahora)) return { clase:'falta', texto:'Falta avisarle' };
  const avisada = c?.reserva_avisada;
  if (avisada && enMs(avisada.cita) === enMs(c.scheduled_at)) return { clase:'avisado', texto:'Avisado por ' + (avisada.nombre || 'el equipo') + ' · ' + cuandoAvisaron(avisada.at, ahora) };
  if (c?.aviso_falta === 'avisado') return null;
  if (c?.aviso_estado) {
    if (c.aviso_estado === 'entregado') return { clase:'llego', texto:'Recordatorio entregado' };
    const donde = { chat:c.aviso_chat || '', mensaje:c.aviso_msg || '' };
    if (c.aviso_estado === 'fallo') return { clase:'fallo', texto:'El recordatorio no le llegó', ...donde };
    if (c.aviso_estado === 'sin_acuse' && ahora - enMs(c.aviso_at) >= ESPERA_ACUSE_MS) return { clase:'duda', texto:'Recordatorio sin confirmar', ...donde };
    return { clase:'espera', texto:'Recordatorio sin confirmar' };
  }
  return sinEntregarDe(c, ahora).n ? { clase:'fallo', texto:'Tiene mensajes sin entregar', chat:String(c._id || c.id || ''), mensaje:'' } : null;
}
export function avisoDeCitaHtml(c, esc, ahora = Date.now()){
  const a = avisoDeCita(c, ahora);
  if (!a) return '';
  if (a.clase === 'falta') return '<button type="button" class="chip mal aviso-falta" data-aviso-falta="' + esc(String(c._id || c.id || '')) + '" title="Ver cómo avisarle">' + a.texto + '</button>';
  if (!['fallo', 'duda'].includes(a.clase)) return '<i class="chip aviso-' + a.clase + '">' + esc(a.texto) + '</i>';
  return '<button type="button" class="chip ' + (a.clase === 'fallo' ? 'mal aviso-fallo' : 'aviso-espera aviso-fallo') + '" data-aviso-chat="' + esc(a.chat || String(c._id || c.id || '')) + '" data-aviso-msg="' + esc(a.mensaje) + '" title="Abrir el chat y ver qué puede hacer">' + a.texto + '</button>';
}

/** Las salidas mientras la persona no haya escrito. Elegir una no envía nada. `puede`: también se ofrece enviarlo otra vez. */
export function salidasHtml({ nombre, telefono, texto, puede, oficial, numeroOficial, intro, chat, avisada, envia, urgente }, esc){
  const fila = (atributos, titulo, nota, etiqueta = 'button', clase = '') => '<' + etiqueta + ' class="agcanal salida' + clase + '" ' + atributos + '><span><b>' + titulo + '</b><small>' + nota + '</small></span></' + etiqueta + '>';
  const tel = String(telefono || '').replace(/\D/g, '');
  // Con «enviar de todos modos», llamar va antes de abrir WhatsApp.
  const abrir = () => fila('data-salida="telefono" href="https://wa.me/' + tel + '" target="_blank" rel="noopener noreferrer"', 'Abrirlo en WhatsApp', 'Se copia el mensaje: péguelo y envíelo desde el teléfono.', 'a');
  const llamar = () => fila('data-salida="llamar" href="tel:+' + tel + '"', 'Llamarle', (urgente ? 'Recomendado: la cita es en menos de 3 horas. ' : '') + 'Abre el marcador de su equipo con el número.', 'a', urgente ? ' destacada' : '');
  return '<div class="mtapa"><b>Hacerle llegar el mensaje a ' + esc(nombre) + '</b><button class="cerrarm" data-cerrar>×</button></div><div class="mcuerpo">'
    + (intro ? '<p class="aviso">' + esc(intro) + '</p>' : '')
    + (texto ? '<blockquote class="sinllegar-texto">' + esc(texto) + '</blockquote>' : '')
    + '<div class="agcanales salidas">'
    + (envia ? fila('type="button" data-salida="enviar"', 'Enviar por WhatsApp de todos modos', 'Sale por WhatsApp Web. Puede que no le llegue.') : '')
    + (puede ? fila('type="button" data-salida="otra-vez"', 'Enviar otra vez', 'Ya le escribió a este número: ahora sí le puede llegar.') : '')
    + (tel ? fila('type="button" data-salida="oficial"', 'Una plantilla por el número oficial', oficial ? 'Las plantillas aprobadas sí le llegan aunque hayan pasado 24 horas.' : 'Desde el ' + esc(numeroOficial) + '. Las plantillas aprobadas sí le llegan a quien no ha escrito.')
      + (envia ? llamar() + abrir() : abrir() + llamar())
      : '<p class="aviso">Esta ficha no tiene un número de teléfono.</p>')
    + (chat ? fila('type="button" data-salida="chat"', 'Ver el mensaje en el chat', 'Abre la conversación donde salió.') : '')
    + (avisada ? fila('type="button" data-salida="avisada"', 'Ya le avisé', 'Si le llamó o le escribió desde el teléfono. Queda anotado y se quita «Falta avisarle».') : '')
    + '</div><p class="cfgnota">' + (puede ? 'Solo «Enviar otra vez» manda el mensaje; las demás no envían nada todavía.' : envia ? 'Solo «Enviar por WhatsApp de todos modos» manda el mensaje; las demás no envían nada todavía.' : 'Elegir una opción no envía nada todavía.') + '</p></div>';
}
