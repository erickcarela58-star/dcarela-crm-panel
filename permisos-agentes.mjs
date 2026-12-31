// El interruptor de permisos de cada agente, como en Claude: aceptar cada cosa, auto (solo lo que no sale del CRM) u omitir. No inventa permisos: usa los del empleado digital
// (`solo`, por tipo de trabajo), con sus topes diarios. Lo que el servidor obliga a preguntar siempre, se sigue preguntando y aquí se dice.
const NO_SALEN = ['publicacion', 'segmento', 'tarea'];          // se quedan dentro del CRM
const NOMBRE = { aceptar:'Aceptar', auto:'Auto', omitir:'Omitir' };
const DICE = {
  atencion:{ aceptar:'Cada mensaje de seguimiento espera su sí.', omitir:'Escribe los seguimientos sin preguntar.' },
  publicaciones:{ aceptar:'Todo espera su sí.', auto:'Guarda ideas sin preguntar. Publicar espera su sí.', omitir:'También sube Estados y Marketplace. Instagram y Facebook siempre esperan su sí.' },
  campanas:{ aceptar:'Todo espera su sí.', auto:'Etiqueta clientes sin preguntar. Las campañas esperan su sí.', omitir:'Etiqueta clientes y manda campañas sin preguntar.' },
  mercado:{ aceptar:'Cada tarea espera su sí.', auto:'Crea tareas sin preguntar. Pausar un anuncio siempre espera su sí.' },
};
const igual = (a, b) => a.length === b.length && a.every(x => b.includes(x));

/** Qué suelta cada modo de este agente. Un modo que no cambia nada respecto al anterior no se ofrece. */
export function modosDe(agente) {
  const internos = agente.tipos.filter(t => NO_SALEN.includes(t)), modos = { aceptar:[] };
  if (internos.length) modos.auto = internos;
  if (!igual(internos, agente.tipos)) modos.omitir = [...agente.tipos];
  return modos;
}
const concedidos = e => e.pideSiempre ? [] : Object.keys(e.solo || {}).filter(t => e.solo[t] === true);
/** El modo puesto de verdad, o '' si se eligieron permisos sueltos que no son ninguno de los tres. */
export function modoDe(agente, empleado) {
  const suyos = concedidos(empleado).filter(t => agente.tipos.includes(t));
  return Object.entries(modosDe(agente)).find(([, tipos]) => igual(tipos, suyos))?.[0] || '';
}
/** Lo que se le pide al servidor: todos los tipos de este agente, dichos uno a uno. Los aplica de una vez y no toca los de otros agentes. */
export const tiposPara = (agente, modo) => Object.fromEntries(agente.tipos.map(t => [t, modosDe(agente)[modo].includes(t)]));
/** Antes de soltar algo que llega a la calle se dice qué es y cuál es su tope. */
export function avisoDeOmitir(agente, empleado) {
  const tope = t => empleado.soloDia?.[t], partes = { mensaje:n => 'mensajes a clientes' + (n ? ', hasta ' + n + ' al día' : ''), campana:n => 'campañas' + (n ? ', ' + n + ' al día' : ''), estado:n => 'Estados de WhatsApp' + (n ? ', ' + n + ' al día' : ''), marketplace:n => 'Marketplace' + (n ? ', ' + n + ' al día' : '') };
  return agente.nombre + ' hará esto sin preguntarle:\n\n' + agente.tipos.filter(t => partes[t]).map(t => '• ' + partes[t](tope(t))).join('\n') + '\n\nPuede volver a «Aceptar» cuando quiera.';
}
export function pintaPermisos(agente, empleado, esc, ocupado = '') {
  if (!empleado?.solo || !empleado.porAgente) return '';   // un servidor anterior no sabe cambiarlos de una vez
  const modo = modoDe(agente, empleado), cerrado = empleado.pideSiempre && empleado.puedeLibre === false;
  return '<div class="ag-permiso"><span id="agp-' + agente.clave + '">Permisos</span><div class="segmento" role="group" aria-labelledby="agp-' + agente.clave + '">'
    + Object.keys(modosDe(agente)).map(m => '<button type="button" data-ag-permiso="' + agente.clave + ':' + m + '" aria-pressed="' + (m === modo) + '"' + (m === modo ? ' class="on"' : '') + (ocupado || (cerrado && m !== 'aceptar') ? ' disabled' : '') + '>' + NOMBRE[m] + '</button>').join('') + '</div>'
    + '<p>' + esc(cerrado ? 'Con la IA gratuita todo le pide permiso.' : DICE[agente.clave][modo] || 'Permisos elegidos a mano en «Bot y permisos».') + '</p></div>';
}
