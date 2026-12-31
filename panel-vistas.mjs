// Piezas de pantalla sin estado: el menú por grupos, las citas dentro de cada día y el uso con teclado.
// Cada entrada del menú reúne las pantallas del mismo trabajo: se despliegan en el menú y se cambian también con las pestañas de arriba.
// [nombre de la entrada, [[pantalla, nombre de la pestaña], …]]
/** Una fila enseña lo principal y un botón más; el resto queda en «Más». Lo que no es botón (una nota) sigue a la vista. */
export function filaDeAcciones(piezas, aLaVista = 2) {
  const todas = piezas.filter(Boolean), esBoton = p => p.startsWith('<button'), botones = todas.filter(esBoton), notas = todas.filter(p => !esBoton(p));
  const orden = [...botones.filter(b => b.includes('btn-solido')), ...botones.filter(b => !b.includes('btn-solido'))];
  if (orden.length <= aLaVista + 1) return orden.join('') + notas.join('');
  return orden.slice(0, aLaVista).join('') + '<details class="mas-acc"><summary class="btn-linea">Más</summary><div>' + orden.slice(aLaVista).join('') + '</div></details>' + notas.join('');
}
/** Un solo «Más» abierto a la vez; se cierra al tocar fuera, al elegir y con Escape. */
export function cierraMas(doc = document) {
  const cierra = menos => doc.querySelectorAll('.mas-acc[open]').forEach(d => { if (d !== menos) d.open = false; });
  doc.addEventListener('click', ev => cierra(ev.target.closest('.mas-acc>div') ? null : ev.target.closest('.mas-acc')));
  // Se abre hacia donde quepa. «toggle» no burbujea: se escucha en captura.
  doc.addEventListener('toggle', ev => {
    const d = ev.target; if (!d.matches?.('.mas-acc') || !d.open) return;
    d.classList.remove('izq', 'arriba');
    const { left } = d.lastElementChild.getBoundingClientRect(); d.classList.toggle('izq', left < (d.closest('.hoja')?.getBoundingClientRect().left || 0) + 8);   // el menú lateral tapa lo que se salga de la hoja
    const { bottom, height } = d.lastElementChild.getBoundingClientRect(); d.classList.toggle('arriba', bottom > doc.documentElement.clientHeight - 70 && d.getBoundingClientRect().top > height + 70);
  }, true);
  doc.addEventListener('keydown', ev => { const d = ev.key === 'Escape' && doc.querySelector('.mas-acc[open]'); if (d) { d.open = false; d.querySelector('summary').focus(); } });
}

// Lo que cada agente sabe hacer, también a mano. No sale en el menú: se abre desde su tarjeta en «Agentes», desde las pestañas y con Ctrl K.
export const HERRAMIENTAS = Object.freeze({
  atencion: [['bot', 'Bot y permisos'], ['avisos', 'Seguimientos']],
  publicaciones: [['contenido', 'Planificador'], ['contenidoia', 'Crear con IA'], ['publicaciones', 'TikTok y Marketplace'], ['estados', 'Estados'], ['fototeca', 'Inyector de fotos'], ['galeria', 'Galería de flyers']],
  campanas: [['funnel', 'Funnel'], ['combos', 'Combos'], ['cotizaciones', 'Todas las cotizaciones'], ['facturas', 'Facturas por enviar'], ['campanas', 'Campañas'], ['plantillas', 'Plantillas']],
  mercado: [['equipoia', 'Equipo de marketing'], ['prospecting', 'Prospección'], ['anuncios', 'Anuncios']],
});
/** Las herramientas del mismo agente, para las pestañas de arriba. */
export const hermanas = id => Object.values(HERRAMIENTAS).find(l => l.some(([x]) => x === id))?.map(([x]) => x) || [];

export const GRUPOS_MENU = [
  ['Atender', [
    ['Hoy', [['hoy', 'Hoy'], ['reminders', 'Tareas']]],
    ['Conversaciones', [['conversations']]],
    ['Agenda', [['agenda']]],
    ['Agentes', [['agentes'], ...Object.values(HERRAMIENTAS).flat()]],
    ['Clientes', [['poscustomers', 'Clientes de caja'], ['satisfaccion', 'Satisfacción']]],
    ['Conectar redes', [['canales']]],
  ]],
  ['Números', [
    ['Dashboard', [['dashboard']]],
  ]],
  ['Ajustes', [
    ['Configuración', [['config', 'Ajustes'], ['diagnostics', 'Registro de errores']]],
  ]],
];

// Una vista que no esté en ningún grupo sale en Ajustes: nunca desaparece del menú.
export function agrupaMenu(vistas) {
  const agrupadas = new Set(GRUPOS_MENU.flatMap(([, entradas]) => entradas.flatMap(([, pantallas]) => pantallas.map(([id]) => id))));
  return GRUPOS_MENU.map(([nombre, entradas], i) => ({
    nombre,
    entradas: [...entradas.map(([entrada, pantallas]) => ({
      nombre: entrada,
      vistas: pantallas.map(([id, pestana]) => { const v = vistas.find(x => x.id === id); return v && { ...v, pestana: pestana || v.nombre }; }).filter(Boolean),
    })).filter(e => e.vistas.length),
    ...(i === GRUPOS_MENU.length - 1 ? vistas.filter(v => !agrupadas.has(v.id)).map(v => ({ nombre: v.nombre, vistas: [{ ...v, pestana: v.nombre }] })) : [])],
  })).filter(g => g.entradas.length);
}
export const entradaDe = (grupos, id) => grupos.flatMap(g => g.entradas).find(e => e.vistas.some(v => v.id === id)) || null;

// Los colores de la Agenda los fijó el dueño: verde, sesión hecha; amarillo, confirmada; gris, falta confirmar.
export function estadoCita(x, { pasada = () => false } = {}) {
  if (x.tipo === 'google') return { clase: 'gcal', texto: 'Google' };
  if (x.tipo === 'recordatorio') return { clase: 'tarea', texto: 'Seguimiento' };
  const s = String(x.c?.session_status || '').toLowerCase();
  if (['asistio', 'realizada', 'hecha', 'completada'].includes(s)) return { clase: 'hecha', texto: 'Realizada' };
  if (s === 'cancelada') return { clase: 'fuera', texto: 'Cancelada' };
  if (s === 'no_asistio') return { clase: 'fuera', texto: 'No asistió' };
  if (!x.firme || s === 'por_confirmar') return { clase: 'espera', texto: 'Por confirmar' };
  // El amarillo es para lo que todavía no llega; si ya pasó y nadie lo marcó, queda en gris.
  return pasada(x.iso) ? { clase: 'espera', texto: 'Ya pasó, sin marcar', sinMarcar: true } : { clase: 'firme', texto: 'Confirmada', sinMarcar: false };
}
export const LEYENDA_AGENDA = [['hecha', 'Realizada'], ['firme', 'Confirmada'], ['espera', 'Por confirmar']];

const PUNTOS_POR_DIA = 12;
export function puntosDelDia(citas, { esc, hora, nombre, pasada }) {
  const dibujo = citas.slice(0, PUNTOS_POR_DIA).map(x => {
    const cuando = x.tipo === 'google' && x.todoElDia ? 'todo el día' : hora(x.iso) || 'sin hora', e = estadoCita(x, { pasada });
    return '<i class="' + e.clase + '" title="' + esc(cuando + ' · ' + (x.tipo === 'google' ? x.g?.titulo || 'Google' : nombre(x.c)) + ' · ' + e.texto) + '"></i>';
  }).join('');
  return '<span class="agpuntos">' + dibujo + (citas.length > PUNTOS_POR_DIA ? '<em>+' + (citas.length - PUNTOS_POR_DIA) + '</em>' : '') + '</span>';
}

// Flechas para moverse entre chats, Enter o espacio para abrir. Los botones de dentro conservan su propia tecla.
export function teclaEnChats(ev, abre) {
  const fila = ev.target;
  if (!fila?.matches?.('[data-conv]')) return false;
  if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); abre(fila.dataset.conv); return true; }
  const paso = ev.key === 'ArrowDown' ? 'nextElementSibling' : ev.key === 'ArrowUp' ? 'previousElementSibling' : '';
  if (!paso || !fila[paso]) return false;
  ev.preventDefault(); fila[paso].focus(); return true;
}

// El tabulador da la vuelta dentro del cuadro abierto en vez de irse a la pantalla de atrás.
export function encierraFoco(ev, caja) {
  if (ev.key !== 'Tab' || !caja) return;
  const items = [...caja.querySelectorAll('a[href],button,input,select,textarea,summary,[tabindex="0"]')]
    .filter(x => !x.disabled && x.offsetParent !== null);
  if (!items.length) return;
  const activo = caja.ownerDocument.activeElement, ultimo = items[items.length - 1];
  if (!caja.contains(activo)) { ev.preventDefault(); items[0].focus(); }
  else if (ev.shiftKey && (activo === items[0] || activo === caja)) { ev.preventDefault(); ultimo.focus(); }
  else if (!ev.shiftKey && activo === ultimo) { ev.preventDefault(); items[0].focus(); }
}
