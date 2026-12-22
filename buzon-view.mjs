// El buzón flotante (v555): solo pendientes de verdad y sugerencias del asistente. Un chat sin contestar o sin leer NO va aquí:
// para eso están la lista y «Hoy». Cada chat sale una sola vez, con todos sus motivos. Solo mira lo que el panel ya tiene cargado.
const DIA = 86400000;
const SESION_DIAS = 30, SEGUIMIENTO_DIAS = 30;
const ORDEN = ['asistente', 'seguimiento', 'sesion', 'entrega'];
const SIN_VENTA = ['cerrado', 'perdido', 'desinteresado'];
const ms = v => Date.parse(String(v || ''));

export const chatCerrado = c => SIN_VENTA.includes(String(c?.lifecycle_stage || '')) || c?.status === 'closed' || !!c?.merged_into;
export const ventaHecha = c => c?.lifecycle_stage === 'cliente' || c?.session_status === 'asistio';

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
    const id = c.id || c._id, sigue = ms(c.follow_up_at), cita = ms(c.scheduled_at), razones = [];
    if (tocaSeguimiento(c, ahora)) razones.push({ tipo: 'seguimiento', texto: ahora - sigue < DIA ? 'Toca seguimiento' : 'Seguimiento vencido' });
    if (porConfirmar(c) && !chatCerrado(c) && ahora - cita <= SESION_DIAS * DIA) razones.push({ tipo: 'sesion', texto: '¿Se realizó la sesión?' });
    if (vencida(c)) razones.push({ tipo: 'entrega', texto: 'Entrega vencida' });
    if (!razones.length) continue;
    filas.push({ id, clave: 'c:' + id, c, razones, detalle: String((razones[0].tipo === 'seguimiento' && c.next_step_suggested) || c.last_message_preview || '').slice(0, 220),
      cuando: razones[0].tipo === 'seguimiento' ? sigue : cita || ms(c.last_message_at) });
  }
  const delAsistente = sugerencias.filter(p => p.estado === 'propuesta').map(p => ({ id: p.id, clave: 's:' + p.id, c: null, sugerencia: p, nombre: p.titulo,
    detalle: String(p.motivo || '').slice(0, 220), cuando: ms(p.created_at), razones: [{ tipo: 'asistente', texto: 'Sugerencia del asistente' }] }));
  const peso = x => ORDEN.indexOf(x.razones[0].tipo);
  return [...delAsistente, ...filas].sort((a, b) => peso(a) - peso(b) || (b.cuando || 0) - (a.cuando || 0));
}
