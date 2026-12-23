// Con qué se rellenan las variables de una plantilla de WhatsApp. El 23/12/2026 le llegó a una clienta
// «el 2026-12-24T18:00:00.000Z a las 2 PM»: la fecha de la ficha viene como la guarda el sistema y así se enviaba.
const ZONA = 'America/Santo_Domingo';
const SOLO_DIA = /^\d{4}-\d{2}-\d{2}$/;
const FECHA_DE_SISTEMA = /\b\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}|\b)/;

/** La cita de la ficha como se le dice a una persona. Sin hora conocida, la hora queda vacía: no se inventa. */
export function citaEnPalabras(c){
  const cancelada = c?.session_status === 'cancelada' || c?.reservation_status === 'cancelado';
  const guardada = String((!cancelada && c?.scheduled_at) || c?.tentative_date || '');
  const soloDia = SOLO_DIA.test(guardada);
  const cuando = new Date(soloDia ? guardada + 'T12:00:00-04:00' : guardada);
  if (!guardada || Number.isNaN(cuando.getTime())) return { fecha:'', hora:'' };
  return {
    fecha: cuando.toLocaleDateString('es-DO', { timeZone:ZONA, weekday:'long', day:'numeric', month:'long' }).replace(',', ''),
    hora: soloDia ? String(c?.tentative_time || '') : cuando.toLocaleTimeString('es-DO', { timeZone:ZONA, hour:'numeric', minute:'2-digit', hour12:true }),
  };
}

/** Variables para un envío a varias personas. `faltan` dice cuáles no se saben: con una sola, a esa persona no se le envía. */
export function variablesMasivas(plantilla, c, nombre){
  const cita = citaEnPalabras(c), pila = String(nombre || '').trim().split(/\s+/)[0] || 'cliente';
  const mapa = { nombre:pila, cliente:pila, combo:c?.selected_combo_name, categoria:c?.interested_category,
    interes:c?.interested_category || c?.selected_combo_name, fecha:cita.fecha, hora:cita.hora };
  const claves = Array.isArray(plantilla?.parameter_keys) ? plantilla.parameter_keys : [];
  const variables = claves.map(k => String(mapa[String(k).toLowerCase()] || '').trim());
  return { variables, faltan: claves.filter((_, i) => !variables[i]) };
}

/** ¿Alguna variable lleva una fecha como la guarda el sistema? */
export const llevaFechaDeSistema = variables => variables.some(v => FECHA_DE_SISTEMA.test(String(v)));
