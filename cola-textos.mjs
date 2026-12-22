// Rótulos, fechas y clasificación de fallos de la cola de seguimiento. Sin estado y sin red.
export const BANDEJAS = Object.freeze({
  por_contestar: ['Por contestar', 'Escribieron y nadie les ha contestado.'],
  le_debemos: ['Les debemos', 'Pasaron a una persona o quedamos en responder.'],
  cerrar_a_mano: ['Cerrar a mano', 'Pago, hora hablada, llamada perdida o reclamo.'],
  promesas: ['Promesas y fechas', 'Fechas que dio el cliente o puso el equipo.'],
  enfriando: ['Se enfrían', 'Recibieron combos o precios y no han contestado.'],
  recuperar: ['Cerrados por silencio', 'Se cerraron solos; no dijeron que no.'],
});
export const APARTADOS = Object.freeze({
  por_confirmar: 'Fechas por confirmar',
  con_cita: 'Con cita', al_dia: 'Al día', acuses: 'Solo un «ok»', atendido: 'Atendidos', cerrado: 'Cerrados', fuera: 'No son clientes',
  omitidos_sin_respuesta: 'Omitidos sin respuesta', descartado_sistema_anterior: 'De los cerrados, por el sistema anterior',
});
// Un servidor anterior no manda estas cifras: entonces el grupo no sale.
export const SI_LLEGA = Object.freeze(['por_confirmar']);
export const NOTA_APARTADO = Object.freeze({ por_confirmar: 'Apartadas de hoy en adelante y sin confirmar. También están en «Con cita».' });
// El descarte del sistema anterior va dentro de «Cerrados»: aparte solo se cuenta.
export const SIN_LISTA = Object.freeze(['descartado_sistema_anterior']);
export const CHIPS = Object.freeze({
  no_iniciar_contacto: 'no iniciar contacto', pidio_persona: 'pidió una persona', aviso_suave: 'aviso suave', pago: 'habló de pago',
  reclamo: 'reclamo', nota_de_voz: 'nota de voz', por_confirmar: 'por confirmar',
});
// Motivos por los que la sombra no sigue a alguien; los que no estén aquí salen tal cual los nombra el servidor.
export const MOTIVOS = Object.freeze({
  ya_reservo: 'ya reservó', espera_persona: 'espera a una persona', aplazado_por_equipo: 'aplazado por el equipo', atendido_por_equipo: 'atendido por el equipo',
  avisos_pausados: 'avisos pausados', sin_promociones: 'no quiere promociones', fuera_de_24h: 'pasaron las 24 h de WhatsApp',
});
export const LINEAS = Object.freeze({ oficial: 'oficial', puente: 'WhatsApp Web', instagram: 'Instagram', messenger: 'Messenger', marketplace: 'Marketplace' });

const DIA = 86400000;
const RD = 4 * 3600000;   // República Dominicana: UTC-4 todo el año
export const diaRD = ms => new Date(ms - RD).toISOString().slice(0, 10);
export const inicioDeHoyRD = ahora => Date.parse(diaRD(ahora) + 'T04:00:00Z');

export const legible = v => String(v ?? '').replace(/_/g, ' ');
export const rotulo = (mapa, v) => Object.hasOwn(mapa, v) ? mapa[v] : legible(v);
export const numero = v => typeof v === 'number' && Number.isFinite(v) ? v : null;

export function hace(iso, ahora) {
  const t = Date.parse(String(iso ?? ''));
  if (!Number.isFinite(t)) return '';
  const min = Math.round(Math.abs(ahora - t) / 60000);
  const cuanto = min < 60 ? min + ' min' : min < 2880 ? Math.round(min / 60) + ' h' : Math.round(min / 1440) + ' d';
  return (t > ahora ? 'en ' : 'hace ') + cuanto;
}
export function cuando(iso) {
  const d = new Date(String(iso ?? ''));
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('es-DO', { timeZone: 'America/Santo_Domingo', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}
export const fechaDentroDe = (dias, ahora) => diaRD(ahora + dias * DIA);
// Posponer es a partir de mañana, a las 9 de la mañana de RD.
export function seguimientoEl(dia, ahora) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia || '') || dia <= diaRD(ahora)) return '';
  const t = Date.parse(dia + 'T13:00:00.000Z');
  return Number.isNaN(t) ? '' : new Date(t).toISOString();
}

// Por qué no se pudo leer la cola, dicho en español. Nunca se enseña el código ni el texto en inglés.
export function clasificaFallo(r) {
  if (!r || r.red || r.tiempo || r.abortado) return { tipo: 'sin_conexion', texto: 'No se pudo conectar con el servidor.' };
  if (String(r.code || '').startsWith('local_server_')) return { tipo: 'sin_conexion', texto: String(r.error || 'El servidor del negocio no está disponible.') };
  if (r.status === 403) return { tipo: 'sin_permiso', texto: 'Su cuenta no tiene permiso para ver la cola del servidor.' };
  if (r.status === 401) return { tipo: 'error', texto: 'La sesión venció. Vuelva a entrar.' };
  if (r.ok || r.code === 'migration_in_progress' || [400, 404, 501, 503].includes(r.status)) {
    return { tipo: 'no_instalada', texto: 'El servidor todavía no tiene la cola de seguimiento instalada.' };
  }
  return { tipo: 'error', texto: 'El servidor no pudo calcular la cola.' };
}
