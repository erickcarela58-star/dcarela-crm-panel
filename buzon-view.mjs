// El buzón flotante (v555): solo pendientes de verdad y sugerencias del asistente. Un chat sin contestar o sin leer NO va aquí:
// para eso están la lista y «Hoy». Cada chat sale una sola vez, con todos sus motivos. Solo mira lo que el panel ya tiene cargado.
const DIA = 86400000;
const SESION_DIAS = 30, SEGUIMIENTO_DIAS = 30;
const ORDEN = ['asistente', 'fecha', 'seguimiento', 'sesion', 'entrega'];
const SIN_VENTA = ['cerrado', 'perdido', 'desinteresado'];
const ms = v => Date.parse(String(v || ''));

export const chatCerrado = c => SIN_VENTA.includes(String(c?.lifecycle_stage || '')) || c?.status === 'closed' || !!c?.merged_into;
export const ventaHecha = c => c?.lifecycle_stage === 'cliente' || c?.session_status === 'asistio';

// Lo mismo que mira la cola del servidor (cola-reglas.cjs): con cualquiera de estos la fecha ya quedó en firme.
const CONFIRMADA = ['confirmada', 'programada', 'atendida', 'completada', 'realizada'], PAGADA = ['confirmada', 'confirmado', 'abonado', 'pagado'];
const RD = 4 * 3600000;   // República Dominicana: UTC-4 todo el año
const diaRD = v => /^\d{4}-\d\d-\d\d$/.test(String(v || '')) ? String(v) : ms(v) ? new Date(ms(v) - RD).toISOString().slice(0, 10) : '';
/* Una fecha apartada de hoy en adelante que nadie ha confirmado ni anulado, en milisegundos, o 0. «Atendido» no la quita: el cliente puede llegar ese día.
   Si solo se sabe el día, vale su mediodía. */
export function fechaApartada(c, ahora = Date.now()) {
  if (!c || c.merged_into || ['cancelada', 'asistio', 'no_asistio'].includes(c.session_status) || c.reservation_status === 'cancelado') return 0;
  const firme = PAGADA.includes(c.reservation_status), cita = ms(c.scheduled_at);
  if (cita > ahora) return c.session_status === 'por_confirmar' && !firme ? cita : 0;
  const dia = diaRD(c.tentative_date);
  if (!dia || dia < diaRD(new Date(ahora).toISOString()) || firme || CONFIRMADA.includes(c.session_status)) return 0;
  return dia === c.tentative_date ? Date.parse(dia + 'T12:00:00-04:00') : ms(c.tentative_date);
}
function textoFecha(c, cita) {
  const conHora = cita === ms(c.scheduled_at) || !/^\d{4}-\d\d-\d\d$/.test(String(c.tentative_date));
  return 'Por confirmar: ' + new Date(cita).toLocaleString('es-DO', { timeZone: 'America/Santo_Domingo', weekday: 'long', day: 'numeric', month: 'long', ...(conHora ? { hour: 'numeric', minute: '2-digit' } : {}) });
}

// Un seguimiento toca si llegó su hora, nadie lo atendió después y el chat sigue abierto. Con la venta hecha, solo si se puso después de ella.
function tocaSeguimiento(c, ahora) {
  const sigue = ms(c.follow_up_at);
  if (!(sigue <= ahora) || ahora - sigue > SEGUIMIENTO_DIAS * DIA || c.follow_up_sent_at || chatCerrado(c)) return false;
  if (ms(c.atendido_at) >= sigue) return false;
  return !ventaHecha(c) || sigue > ms(c.attended_at);
}

/* Cómo quedó un chat que ya no espera respuesta nuestra: «Cerrado» con la venta hecha, «En espera» si quedó en un punto pendiente.
   Si el cliente está esperando que le contesten no dice nada: ese chat sigue vivo. */
export function comoQuedo(c, { ahora = Date.now(), espera = false } = {}) {
  if (!c || espera || chatCerrado(c)) return null;
  const entrega = String(c.entrega?.estado || ''), cita = ms(c.scheduled_at), sigue = ms(c.follow_up_at);
  if (entrega && entrega !== 'entregado') return { tipo: 'espera', texto: 'En espera: entrega' };
  if (cita > ahora && !['cancelada', 'asistio', 'no_asistio'].includes(String(c.session_status || ''))) return { tipo: 'espera', texto: 'En espera: tiene cita' };
  if (sigue > ahora) return { tipo: 'espera', texto: 'En espera: seguimiento puesto' };
  return ventaHecha(c) ? { tipo: 'cerrado', texto: 'Cerrado: venta hecha' } : null;
}

export function pendientesDelBuzon(convs, { ahora = Date.now(), sugerencias = [], ignorada, porConfirmar, vencida }) {
  const filas = [];
  for (const c of convs || []) {
    if (ignorada(c)) continue;
    const id = c.id || c._id, sigue = ms(c.follow_up_at), cita = ms(c.scheduled_at), apartada = fechaApartada(c, ahora), razones = [];
    if (apartada) razones.push({ tipo: 'fecha', texto: textoFecha(c, apartada) });
    if (tocaSeguimiento(c, ahora)) razones.push({ tipo: 'seguimiento', texto: ahora - sigue < DIA ? 'Toca seguimiento' : 'Seguimiento vencido' });
    if (porConfirmar(c) && !chatCerrado(c) && ahora - cita <= SESION_DIAS * DIA) razones.push({ tipo: 'sesion', texto: '¿Se realizó la sesión?' });
    if (vencida(c)) razones.push({ tipo: 'entrega', texto: 'Entrega vencida' });
    if (!razones.length) continue;
    filas.push({ id, clave: 'c:' + id, c, razones, apartada, detalle: String((razones[0].tipo === 'seguimiento' && c.next_step_suggested) || c.last_message_preview || '').slice(0, 220),
      cuando: razones[0].tipo === 'seguimiento' ? sigue : razones[0].tipo !== 'fecha' && cita || ms(c.last_message_at) });
  }
  const delAsistente = sugerencias.filter(p => p.estado === 'propuesta').map(p => ({ id: p.id, clave: 's:' + p.id, c: null, sugerencia: p, nombre: p.titulo,
    detalle: String(p.motivo || '').slice(0, 220), cuando: ms(p.created_at), razones: [{ tipo: 'asistente', texto: 'Sugerencia del asistente' }] }));
  const peso = x => ORDEN.indexOf(x.razones[0].tipo);
  return [...delAsistente, ...filas].sort((a, b) => peso(a) - peso(b) || (a.apartada && b.apartada ? a.apartada - b.apartada : 0) || (b.cuando || 0) - (a.cuando || 0));
}
