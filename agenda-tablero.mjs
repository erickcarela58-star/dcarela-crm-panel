// La Agenda que se arrastra: tira del día, bandeja «Por agendar», mes, semana y día por horas.
// Aquí solo se dibuja y se sigue el dedo o el ratón. Quien decide si una hora está libre es el servidor al guardar (409 «hora_ocupada»);
// lo que se ve en rojo al arrastrar es un aviso con las citas que el panel ya tiene.
import { estadoCita, LEYENDA_AGENDA } from './panel-vistas.mjs?v=588';

const MIN = 60000, RD = 4 * 3600000;   // La Romana: UTC-4 todo el año
export const PASO = 30;                // las citas caen en punto o en y media
export const ALTO_HORA = 58;
const HORARIO = Object.freeze({ lv: [480, 1140], sab: [480, 1080], dom: [480, 1020] });
const DIAS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
const soloDia = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '').trim());
const HECHAS = ['asistio', 'realizada', 'hecha', 'completada'];

// ---------- fechas ----------
/** 'YYYY-MM-DD' y minutos del día en La Romana. `min` es null si la fecha no trae hora. */
export function partes(iso) {
  if (soloDia(iso)) return { dia: String(iso).trim(), min: null };
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const t = new Date(ms - RD).toISOString();
  return { dia: t.slice(0, 10), min: Number(t.slice(11, 13)) * 60 + Number(t.slice(14, 16)) };
}
export const isoDe = (dia, min) => new Date(Date.parse(dia + 'T00:00:00-04:00') + min * MIN).toISOString();
export const localDe = (dia, min) => dia + 'T' + String(Math.floor(min / 60)).padStart(2, '0') + ':' + String(min % 60).padStart(2, '0');
export function sumaDias(dia, n) {
  const d = new Date(dia + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const diaSemana = dia => (new Date(dia + 'T12:00:00Z').getUTCDay() + 6) % 7;      // lunes = 0
export const lunesDe = dia => sumaDias(dia, -diaSemana(dia));
/** Los siete días que se enseñan empiezan hoy: con semanas de lunes a domingo, un sábado casi no quedaba a dónde arrastrar. */
export const inicioDe = (dia, hoy) => sumaDias(hoy, Math.floor((Date.parse(dia + 'T12:00:00Z') - Date.parse(hoy + 'T12:00:00Z')) / 604800000) * 7);
const enFecha = (dia, o) => new Date(dia + 'T12:00:00Z').toLocaleDateString('es-DO', { timeZone: 'UTC', ...o });
export const horaTexto = min => (Math.floor(min / 60) % 12 || 12) + ':' + String(min % 60).padStart(2, '0') + (min < 720 ? ' a. m.' : ' p. m.');
const horaBreve = min => (Math.floor(min / 60) % 12 || 12) + (min % 60 ? ':' + String(min % 60).padStart(2, '0') : '') + (min < 720 ? ' a. m.' : ' p. m.');
const mayuscula = t => t.charAt(0).toUpperCase() + t.slice(1);
export const diaTexto = dia => mayuscula(enFecha(dia, { weekday: 'long', day: 'numeric', month: 'long' }));
export const cuandoTexto = (dia, min) => diaTexto(dia) + (min == null ? ', sin hora' : ', ' + horaTexto(min));
export const enFrase = (dia, min) => { const t = cuandoTexto(dia, min); return t.charAt(0).toLowerCase() + t.slice(1); };
export function tituloDe(vista, dia, hoy = dia) {
  if (vista === 'cal') return mayuscula(enFecha(dia, { month: 'long' })) + ' ' + dia.slice(0, 4);
  if (vista === 'sem') {
    const a = inicioDe(dia, hoy), b = sumaDias(a, 6), mes = d => enFecha(d, { month: 'long' });
    return Number(a.slice(8)) + (a.slice(0, 7) === b.slice(0, 7) ? '' : ' de ' + mes(a)) + ' al ' + Number(b.slice(8)) + ' de ' + mes(b);
  }
  return diaTexto(dia);
}

// ---------- qué se puede mover y qué se guarda ----------
export const claveDe = f => f.tipo + ':' + (f.auto ? 'auto:' : '') + (f.c?._id || f.c?.id || [f.g?.uid || f.g?.id || f.g?.titulo, f.iso].join('@'));
/** '' si se puede arrastrar; si no, por qué no. */
export function porQueNo(f) {
  if (f.tipo === 'google') return 'Es de su Google Calendar: se cambia allá.';
  if (f.auto) return 'Este seguimiento lo programa el sistema.';
  if (f.tipo === 'recordatorio') return '';
  if (HECHAS.includes(String(f.c?.session_status || '').toLowerCase())) return 'Esta sesión ya se hizo.';
  if (f.c?.session_status === 'cancelada' || f.c?.reservation_status === 'cancelado') return 'Esta reservación está cancelada.';
  return '';
}
/** Mover cambia la fecha y nada más: ni la confirma, ni toca el combo, ni los cobros. */
export function camposAlMover(c, iso) {
  if (!c.scheduled_at) return { tentative_date: iso };
  // Quien no vino y se agenda otra vez vuelve a tener cita; las demás conservan su estado.
  return { scheduled_at: iso, ...(c.session_status === 'no_asistio' ? { session_status: 'confirmada', reservation_status: 'confirmado' } : {}) };
}
/** La hora que se está viendo: el servidor la compara, para no pisar lo que otra persona haya cambiado mientras tanto. */
export const citaVista = c => ({ scheduled_at: c.scheduled_at || null, tentative_date: c.tentative_date || null });
/** Lo que había, con su texto exacto, para «Deshacer». */
export function camposDeAntes(c, campos) {
  return Object.fromEntries(Object.keys(campos).map(k => [k, c[k] ?? (k.endsWith('_status') ? '' : null)]));
}
export function textoCambio({ nombre, dia, min, firme = true, combo = '' }) {
  const n = String(nombre || '').trim().split(/\s+/)[0] || '', cuando = enFecha(dia, { weekday: 'long', day: 'numeric', month: 'long' }) + ' a las ' + horaTexto(min);
  return 'Hola' + (/\p{L}/u.test(n) ? ' ' + n : '') + ', ' + (firme ? 'su sesión quedó para el ' : 'anotamos su sesión para el ') + (cuando + (combo ? ' (' + combo + ')' : '') + '. ').replace('..', '.')
    + (firme ? 'Si necesita cambiarla, escríbanos por aquí.' : 'Le confirmamos en breve.');
}

// ---------- la rejilla ----------
/** Reparte en carriles las citas que se cruzan, para que ninguna tape a otra. */
export function carriles(bloques) {
  const orden = [...bloques].sort((a, b) => a.min - b.min || b.dura - a.dura), salida = [];
  let grupo = [], fin = -1;
  const cierra = () => { const n = Math.max(1, ...grupo.map(x => x.carril + 1)); grupo.forEach(x => salida.push({ ...x, de: n })); grupo = []; };
  for (const b of orden) {
    if (b.min >= fin) { cierra(); fin = -1; }
    const usados = new Set(grupo.filter(x => x.min + x.dura > b.min).map(x => x.carril));
    let carril = 0; while (usados.has(carril)) carril++;
    grupo.push({ ...b, carril }); fin = Math.max(fin, b.min + b.dura);
  }
  cierra();
  return salida;
}
const tramoDe = (horario, dia) => { const d = diaSemana(dia); return d === 6 ? horario.dom : d === 5 ? horario.sab : horario.lv; };
/** De qué hora a qué hora se dibuja: el horario del estudio y, si hay citas fuera, también su hora. */
export function franja(dias, bloques, horario = HORARIO) {
  const abiertos = dias.map(d => tramoDe(horario, d)).filter(Boolean);
  const desde = Math.min(...abiertos.map(t => t[0]), ...bloques.map(b => b.min), 540), hasta = Math.max(...abiertos.map(t => t[1]), ...bloques.map(b => b.min + b.dura), 1020);
  return [Math.max(0, Math.floor(desde / 60)), Math.min(24, Math.ceil(hasta / 60))];
}
/** El minuto donde cae una cita soltada a `y` píxeles del principio de la columna. */
export function minutoEn(y, [de, a], dura) {
  const min = de * 60 + Math.round(y / ALTO_HORA * 60 / PASO) * PASO;
  return Math.max(de * 60, Math.min(a * 60 - Math.min(dura, 60), min));
}
/** Con quién chocaría. Solo pesan las confirmadas de la misma sucursal, igual que en el servidor. */
export function choca(datos, { dia, min, dura, clave, plaza }) {
  return datos.filas.find(f => f.tipo === 'sesion' && claveDe(f) !== clave && estadoCita(f).clase === 'firme' && f.p.dia === dia && f.p.min != null
    && f.p.min < min + dura && min < f.p.min + datos.dura(f) && (datos.juntas || datos.plaza(f) === plaza)) || null;
}

/** Personas que ya van a reservar y no tienen fecha. Las de hace más de dos meses no estorban. */
export function porAgendar(convs, ahora = Date.now()) {
  return convs.filter(c => ['pendiente_reserva', 'reservado'].includes(c.lifecycle_stage) && !c.scheduled_at && !c.tentative_date && !c.merged_into && !c.ignored_at
      && c.session_status !== 'cancelada' && c.reservation_status !== 'cancelado' && ahora - Date.parse(c.last_message_at || c.first_seen_at || 0) < 60 * 86400000)
    .sort((a, b) => String(b.last_message_at || '').localeCompare(String(a.last_message_at || '')));
}
/** Lo que el dueño quiere saber sin buscar. `pagos` es lo que el servidor leyó de la Caja. */
export function resumen(filas, { hoy, ahoraMin, pagos }) {
  const ses = filas.filter(f => f.tipo === 'sesion' && estadoCita(f).clase !== 'fuera'), futuras = ses.filter(f => f.p.dia >= hoy);
  const pasada = f => f.p.dia < hoy || f.p.dia === hoy && f.p.min != null && f.p.min < ahoraMin;
  const deHoy = ses.filter(f => f.p.dia === hoy), cobrar = ses.filter(f => pagos?.citas?.[f.c._id]?.debe > 0);
  return {
    hoy: deHoy, proxima: deHoy.find(f => !pasada(f) && f.p.min != null) || null,
    confirmar: futuras.filter(f => !pasada(f) && estadoCita(f).clase === 'espera'),
    marcar: ses.filter(f => pasada(f) && !['hecha', 'fuera'].includes(estadoCita(f).clase)),
    cobrar, debe: cobrar.reduce((n, f) => n + pagos.citas[f.c._id].debe, 0),
  };
}

// ---------- dibujo ----------
const dinero = c => 'RD$' + (Number(c || 0) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
const PAGO = { pagada: ['ok', 'Pagada'], parcial: ['medio', 'Falta'], pendiente: ['mal', 'Falta'], revisar: ['medio', 'Revisar pago'] };
function pagoBreve(p, esc) {
  const t = p && PAGO[p.estado];
  return t ? '<i class="at-pago ' + t[0] + '">' + esc(t[1] === 'Falta' ? 'Falta ' + dinero(p.debe) : t[1]) + '</i>' : '';
}
const icono = { flecha: d => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + (d < 0 ? 'M14.500 6 8.500 12l6 6' : 'M9.500 6l6 6-6 6') + '"/></svg>' };
const nombreFila = (f, d) => f.tipo === 'google' ? f.g?.titulo || 'Google' : d.nombre(f);

function atributos(f, d) {
  const { esc } = d, no = porQueNo(f), e = estadoCita(f, { pasada: () => d.pasada(f) });
  const cuando = f.p.min == null ? 'sin hora' : horaTexto(f.p.min);
  return ' data-cita="' + esc(claveDe(f)) + '"' + (no ? '' : ' data-mueve') + ' role="button" tabindex="0" aria-label="' + esc(nombreFila(f, d) + ', ' + diaTexto(f.p.dia) + ', ' + cuando + ', ' + e.texto) + '"'
    + ' title="' + esc(nombreFila(f, d) + ' · ' + cuando + ' · ' + e.texto + (no ? '. ' + no : '. Arrástrela para cambiarla de día u hora')) + '"';
}
const claseDe = (f, d) => estadoCita(f, { pasada: () => d.pasada(f) }).clase + (d.choque(f) ? ' choca' : '');

function bloqueHtml(b, d, [de]) {
  const { esc } = d, f = b.f, alto = Math.max(26, b.dura / 60 * ALTO_HORA - 3), corta = alto < 44, pago = f.tipo === 'sesion' ? pagoBreve(d.pago(f), esc) : '';
  const que = f.tipo === 'google' ? f.g?.lugar || '' : f.tipo === 'recordatorio' ? 'Seguimiento' : f.c.interested_category || '';
  return '<div class="at-cita ' + claseDe(f, d) + (corta ? ' corta' : '') + '"' + atributos(f, d) + ' style="top:' + ((b.min - de * 60) / 60 * ALTO_HORA + 1) + 'px;height:' + alto + 'px;left:calc(' + (b.carril / b.de * 100) + '% + 2px);width:calc(' + (100 / b.de) + '% - 5px)">'
    + '<b>' + esc(nombreFila(f, d)) + '</b><span>' + horaTexto(b.min) + (que ? ' · ' + esc(que) : '') + '</span>' + (d.plaza(f) ? '<em>Plaza</em>' : '') + pago + '</div>';
}
function filaHtml(f, d) {
  const { esc } = d, e = estadoCita(f, { pasada: () => d.pasada(f) });
  const que = f.tipo === 'google' ? 'Google Calendar' : f.tipo === 'recordatorio' ? f.auto ? 'Seguimiento automático' : 'Seguimiento' : [f.c.interested_category, f.c.selected_combo_name].filter(Boolean).join(' · ') || 'Sin categoría';
  return '<div class="at-fila ' + claseDe(f, d) + '"' + atributos(f, d) + '><time>' + (f.p.min == null ? 'Sin hora' : horaTexto(f.p.min)) + '</time><span><b>' + esc(nombreFila(f, d)) + '</b><small>' + esc(que) + '</small></span>'
    + '<span class="at-lado">' + (f.tipo === 'sesion' ? pagoBreve(d.pago(f), esc) : '') + (e.clase === 'espera' ? '<i class="at-pago">' + (e.sinMarcar ? '¿Se hizo?' : 'Por confirmar') + '</i>' : '') + '</span></div>';
}
function chipMes(f, d) {
  const { esc } = d;
  return '<div class="at-chip ' + claseDe(f, d) + '"' + atributos(f, d) + '><b>' + (f.p.min == null ? '' : horaBreve(f.p.min).replace(/ ([ap])\. m\./, '$1')) + '</b> ' + esc(nombreFila(f, d)) + '</div>';
}

function rejillaHtml(dias, d) {
  const bloques = new Map(dias.map(x => [x, []])), sinHora = new Map(dias.map(x => [x, []]));
  for (const f of d.filas) {
    if (!bloques.has(f.p.dia)) continue;
    if (f.p.min == null) sinHora.get(f.p.dia).push(f); else bloques.get(f.p.dia).push({ f, min: f.p.min, dura: d.dura(f) });
  }
  const fr = franja(dias, [...bloques.values()].flat(), d.horario), horas = Array.from({ length: fr[1] - fr[0] + 1 }, (_, i) => fr[0] + i), alto = (fr[1] - fr[0]) * ALTO_HORA;
  const cierre = dia => {
    const t = tramoDe(d.horario || HORARIO, dia), px = m => (m - fr[0] * 60) / 60 * ALTO_HORA;
    if (!t) return '<i class="at-cerrado" style="top:0;height:' + alto + 'px"></i>';
    return (px(t[0]) > 0 ? '<i class="at-cerrado" style="top:0;height:' + px(t[0]) + 'px"></i>' : '') + (px(t[1]) < alto ? '<i class="at-cerrado" style="top:' + px(t[1]) + 'px;height:' + (alto - px(t[1])) + 'px"></i>' : '');
  };
  const todoElDia = [...sinHora.values()].some(l => l.length)
    ? '<div class="at-sinhora"><span>Sin hora</span>' + dias.map(x => '<div data-suelta-dia="' + x + '">' + sinHora.get(x).map(f => chipMes(f, d)).join('') + '</div>').join('') + '</div>' : '';
  return todoElDia + '<div class="at-rejilla" data-de="' + fr[0] + '" data-a="' + fr[1] + '" style="height:' + alto + 'px;--hora:' + ALTO_HORA + 'px"><div class="at-horas">'
    + horas.slice(0, -1).map((h, i) => '<span style="top:' + i * ALTO_HORA + 'px">' + horaBreve(h * 60) + '</span>').join('') + '</div>'
    + dias.map(x => '<div class="at-col' + (x === d.hoy ? ' hoy' : '') + '" data-col="' + x + '">' + cierre(x)
      + carriles(bloques.get(x)).map(b => bloqueHtml(b, d, fr)).join('')
      + (x === d.hoy && d.ahoraMin >= fr[0] * 60 && d.ahoraMin < fr[1] * 60 ? '<i class="at-ahora" style="top:' + (d.ahoraMin - fr[0] * 60) / 60 * ALTO_HORA + 'px"></i>' : '') + '</div>').join('') + '</div>';
}
const cuantas = (d, dia) => d.filas.filter(f => f.p.dia === dia && f.tipo === 'sesion').length;
function cabezasHtml(dias, d, elegido) {
  return '<div class="at-dias">' + dias.map(x => {
    const n = cuantas(d, x);
    return '<button type="button" class="at-dia' + (x === d.hoy ? ' hoy' : '') + (x === elegido ? ' sel' : '') + '" data-ver-dia="' + x + '" data-suelta-dia="' + x + '" aria-label="' + diaTexto(x) + ', ' + (n === 1 ? '1 sesión' : n + ' sesiones') + '"><small>' + DIAS[diaSemana(x)] + '</small><b>' + Number(x.slice(8)) + '</b><em>' + (n || '') + '</em></button>';
  }).join('') + '</div>';
}
const LEYENDA = '<p class="at-leyenda">' + LEYENDA_AGENDA.map(([k, t]) => '<span><i class="' + k + '"></i>' + t + '</span>').join('') + '<span class="at-ayuda">Arrastre una cita para cambiarla de día u hora. Toque un hueco para agendar.</span></p>';
const LEYENDA_MES = LEYENDA.replace(/<span class="at-ayuda">.*?<\/span>/, '<span class="at-ayuda">Toque un día para ver sus citas.</span>');
const PUNTOS_MES = 12;
export function semanaHtml(dia, d) {
  const dias = Array.from({ length: 7 }, (_, i) => sumaDias(inicioDe(dia, d.hoy), i));
  return '<div class="at-semana">' + cabezasHtml(dias, d, '') + rejillaHtml(dias, d) + '</div>' + LEYENDA;
}
export function diaHtml(dia, d) {
  const dias = Array.from({ length: 7 }, (_, i) => sumaDias(inicioDe(dia, d.hoy), i));
  return '<div class="at-undia">' + cabezasHtml(dias, d, dia) + rejillaHtml([dia], d) + '</div>' + LEYENDA;
}
export function mesHtml(dia, d) {
  const primero = dia.slice(0, 8) + '01', arranque = lunesDe(primero), mes = dia.slice(0, 7);
  const semanas = Math.ceil((diaSemana(primero) + new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5)), 0)).getUTCDate()) / 7);
  const celdas = Array.from({ length: semanas * 7 }, (_, i) => {
    const x = sumaDias(arranque, i), suyas = d.filas.filter(f => f.p.dia === x);
    return '<div class="at-celda' + (x.slice(0, 7) === mes ? '' : ' fuera') + (x === d.hoy ? ' hoy' : '') + (x === dia ? ' sel' : '') + '" data-suelta-dia="' + x + '">'
      + '<button type="button" class="at-num" data-elige-dia="' + x + '" aria-label="' + diaTexto(x) + ', ' + suyas.length + (suyas.length === 1 ? ' cita' : ' citas') + '"' + (x === dia ? ' aria-current="date"' : '') + '>' + Number(x.slice(8)) + '</button>'
      + (suyas.length ? '<span class="at-puntos" aria-hidden="true">' + suyas.slice(0, PUNTOS_MES).map(f => '<i class="' + claseDe(f, d) + '"></i>').join('') + '</span>' : '') + '</div>';
  }).join('');
  return '<div class="at-mes"><div class="at-mes-caja"><div class="at-semcab">' + DIAS.map(x => '<span>' + x + '</span>').join('') + '</div><div class="at-celdas">' + celdas + '</div></div></div>' + LEYENDA_MES;
}
/** Lo del día elegido, dentro de la tarjeta de arriba. De aquí se arrastra al calendario. */
export function delDiaHtml(dia, d) {
  const suyas = d.filas.filter(f => f.p.dia === dia);
  return '<section class="at-panel" aria-label="' + diaTexto(dia) + '"><h2>' + diaTexto(dia) + '</h2>'
    + (suyas.length ? suyas.map(f => filaHtml(f, d)).join('') : '<p class="cfgnota">No hay nada este día.</p>')
    + (dia >= d.hoy ? '<button type="button" class="btn-linea at-aqui" data-agendar-dia="' + dia + '">＋ Agendar este día</button>' : '') + '</section>';
}
/** La tarjeta cerrada: qué día está elegido y lo que falta, en una línea. */
export function pulsoHtml(filas, d, { dia, porAgendar = 0, choques = false }) {
  const r = resumen(filas, d), n = dia ? filas.filter(f => f.p.dia === dia).length : r.hoy.length;
  const partes = [n + (n === 1 ? ' cita' : ' citas'), r.confirmar.length && r.confirmar.length + ' por confirmar', r.marcar.length && r.marcar.length + ' sin marcar', porAgendar && porAgendar + ' por agendar', choques && 'dos a la misma hora'].filter(Boolean);
  return '<b>' + (!dia || dia === d.hoy ? 'Hoy' : diaTexto(dia)) + '</b><small>' + partes.join(', ') + '</small>';
}
export function tiraHtml(filas, d) {
  const r = resumen(filas, d), n = (k, uno, varios) => k + ' ' + (k === 1 ? uno : varios), { esc } = d;
  const ficha = (id, clase, grande, chico) => '<button type="button" class="at-dato ' + clase + '" data-tira="' + id + '"><b>' + grande + '</b><small>' + chico + '</small></button>';
  return '<div class="at-tira">'
    + ficha('hoy', '', n(r.hoy.length, 'sesión hoy', 'sesiones hoy'), r.proxima ? 'Sigue ' + esc(d.nombre(r.proxima)) + ', ' + horaTexto(r.proxima.p.min) : r.hoy.length ? 'Ya no queda ninguna' : 'Día libre')
    + (r.cobrar.length ? ficha('cobrar', 'mal', dinero(r.debe), 'por cobrar en la Caja, de ' + n(r.cobrar.length, 'cita', 'citas')) : '')
    + (r.confirmar.length ? ficha('confirmar', 'medio', n(r.confirmar.length, 'por confirmar', 'por confirmar'), 'Todavía no bloquean su hora') : '')
    + (r.marcar.length ? ficha('marcar', 'medio', n(r.marcar.length, 'sin marcar', 'sin marcar'), 'Ya pasaron: diga si se hicieron') : '')
    + (d.cajaIlegible ? '<p class="at-dato aviso"><b>Caja sin leer</b><small>Los pagos no se ven ahora mismo</small></p>' : '') + '</div>';
}
export function bandejaHtml(convs, d) {
  if (!convs.length) return '';
  const { esc } = d, caben = convs.slice(0, 8);
  return '<div class="at-bandeja"><span><b>Por agendar</b><small>Arrastre a un día</small></span><div>' + caben.map(c => '<div class="at-persona" data-persona="' + esc(c._id) + '" data-mueve role="button" tabindex="0" title="Arrástrela a un día u hora, o tóquela para agendar"><b>'
    + esc(d.nombreDe(c)) + '</b><small>' + esc(c.interested_category || 'Sin categoría') + '</small></div>').join('') + (convs.length > caben.length ? '<em>y ' + (convs.length - caben.length) + ' más en Conversaciones</em>' : '') + '</div></div>';
}
/** El bloque de la Caja en la hoja de la cita. */
export function cajaHtml(p, { esc, ilegible }) {
  if (ilegible) return '<div class="at-caja"><b>Caja</b><p>No se pudo leer ahora mismo.</p></div>';
  const nota = { sin_pago: 'No aparece ningún cobro con el teléfono de esta persona.', revisar: 'No está claro qué cobro le corresponde: mírelo en la Caja.', sin_dato: 'La venta está en la Caja, pero no dice cómo se pagó.' }[p?.estado];
  if (!p || nota) return '<div class="at-caja"><b>Caja</b><p>' + (nota || 'Sin datos de cobro para esta cita.') + '</p></div>';
  const parte = p.total > 0 ? Math.max(0, Math.min(100, Math.round(p.abonado / p.total * 100))) : 0;
  return '<div class="at-caja"><b>Caja' + (p.folio != null ? ' · Venta ' + esc(p.folio) : '') + '</b><div class="at-barra ' + (p.debe > 0 ? '' : 'llena') + '"><i style="width:' + parte + '%"></i></div>'
    + '<dl><div><dt>Total</dt><dd>' + dinero(p.total) + '</dd></div><div><dt>Pagado</dt><dd>' + dinero(p.abonado) + '</dd></div><div class="' + (p.debe > 0 ? 'mal' : 'ok') + '"><dt>Falta</dt><dd>' + dinero(p.debe) + '</dd></div></dl></div>';
}

// ---------- arrastrar ----------
/**
 * Sigue el puntero dentro de `raiz`. Con ratón empieza a los 5 píxeles; con el dedo, al mantener pulsado, para que deslizar siga desplazando la página.
 * `datos()` da lo que está pintado; `alSoltar({clave|persona, dia, min})` recibe dónde cayó (`min` null: el día, con su hora de siempre).
 */
export function creaArrastre({ raiz, datos, alSoltar, alPagina, alTerminar = () => {}, doc = document, espera = 320 }) {
  let a = null, traga = false;
  const quita = () => doc.querySelectorAll('.at-destino,.at-hueco').forEach(x => x.classList.contains('at-hueco') ? x.remove() : x.classList.remove('at-destino', 'mal'));
  function empieza() {
    clearTimeout(a.reloj); a.vivo = true;
    const r = a.el.getBoundingClientRect();
    a.dy = a.el.matches('.at-cita') ? a.y0 - r.top : 14;
    a.fantasma = doc.createElement('div'); a.fantasma.className = 'at-fantasma'; a.fantasma.innerHTML = '<b></b><span></span>';
    a.fantasma.firstChild.textContent = a.nombre; doc.body.append(a.fantasma);
    a.el.classList.add('at-origen'); doc.documentElement.classList.add('at-arrastrando');
    if (a.dedo) doc.defaultView?.navigator?.vibrate?.(12);
    sigue(); a.rueda = doc.defaultView?.setInterval(desplaza, 16);
  }
  function destino() {
    const el = doc.elementFromPoint(a.x, a.y), d = datos();
    const pag = el?.closest?.('[data-suelta-pagina]');
    if (pag) return { pagina: Number(pag.dataset.sueltaPagina), el: pag };
    const col = el?.closest?.('.at-col');
    if (col && raiz.contains(col)) {
      const rej = col.parentElement, fr = [Number(rej.dataset.de), Number(rej.dataset.a)];
      return { dia: col.dataset.col, min: minutoEn(a.y - a.dy - col.getBoundingClientRect().top, fr, a.dura), el: col, fr, d };
    }
    const cel = el?.closest?.('[data-suelta-dia]');
    return cel && raiz.contains(cel) ? { dia: cel.dataset.sueltaDia, min: null, el: cel, d } : null;
  }
  // Por qué no se puede soltar ahí, o con quién choca. El servidor vuelve a mirarlo al guardar.
  function mira(t) {
    const min = t.min ?? a.min;
    if (t.dia < t.d.hoy || t.dia === t.d.hoy && min != null && min <= t.d.ahoraMin) return { no: 'Esa hora ya pasó' };
    const otra = a.sesion && min != null && choca(t.d, { dia: t.dia, min, dura: a.dura, clave: a.clave, plaza: a.plaza });
    return otra ? { ocupa: t.d.nombre(otra) } : {};
  }
  function sigue() { rotula(); coloca(); }
  // Pegado al borde, el rótulo pasa al otro lado del puntero para que siempre se lea; con el dedo va encima, para que la mano no lo tape.
  function coloca() {
    const f = a.fantasma, w = doc.defaultView, ancho = f.offsetWidth, alto = f.offsetHeight;
    const x = a.dedo ? a.x - ancho / 2 : a.x + 14 + ancho > w.innerWidth - 8 ? a.x - ancho - 14 : a.x + 14, y = a.dedo ? a.y - alto - 30 : a.y + 14 + alto > w.innerHeight - 8 ? a.y - alto - 14 : a.y + 14;
    f.style.transform = 'translate(' + Math.max(8, Math.min(x, w.innerWidth - ancho - 8)) + 'px,' + Math.max(8, y) + 'px)';
  }
  function rotula() {
    const f = a.fantasma;
    quita();
    const t = a.t = destino();
    if (t?.pagina) {
      f.lastChild.textContent = t.pagina < 0 ? 'Ir atrás' : 'Ir adelante'; t.el.classList.add('at-destino');
      a.pasa ??= setTimeout(() => { if (a) { a.pasa = null; alPagina(t.pagina); sigue(); } }, 650);
      return;
    }
    clearTimeout(a.pasa); a.pasa = null;
    if (!t) { f.className = 'at-fantasma'; f.lastChild.textContent = 'Suéltela en un día'; return; }
    const m = t.mira = mira(t), min = t.min ?? a.min, corto = enFecha(t.dia, { weekday: 'short', day: 'numeric', month: 'short' });
    f.className = 'at-fantasma' + (m.no ? ' no' : m.ocupa ? ' mal' : ' bien');
    f.lastChild.textContent = m.no || corto + (min == null ? '' : ', ' + horaTexto(min)) + (m.ocupa ? ' · ocupada: ' + m.ocupa : '');
    if (t.min == null) { t.el.classList.add('at-destino'); if (m.no || m.ocupa) t.el.classList.add('mal'); return; }
    const h = doc.createElement('div'); h.className = 'at-hueco' + (m.no || m.ocupa ? ' mal' : '');
    h.style.top = (t.min - t.fr[0] * 60) / 60 * ALTO_HORA + 'px'; h.style.height = a.dura / 60 * ALTO_HORA + 'px'; h.textContent = horaTexto(t.min);
    t.el.append(h);
  }
  // Cerca del borde de arriba o de abajo, la página se mueve sola.
  function desplaza() {
    if (!a?.vivo) return;
    const alto = doc.defaultView.innerHeight, v = a.y < 90 ? a.y - 90 : a.y > alto - 80 ? a.y - alto + 80 : 0;
    if (!v) return;
    let c = raiz; while (c && !(c.scrollHeight > c.clientHeight + 4 && /auto|scroll/.test(doc.defaultView.getComputedStyle(c).overflowY))) c = c.parentElement;
    (c || doc.scrollingElement).scrollTop += Math.max(-14, Math.min(14, v / 5)); sigue();
  }
  function fin(suelta) {
    if (!a) return;
    const x = a; a = null; clearTimeout(x.reloj); clearTimeout(x.pasa); clearInterval(x.rueda); quita();
    if (!x.vivo) return;
    x.fantasma.remove(); x.el.classList.remove('at-origen'); doc.documentElement.classList.remove('at-arrastrando');
    traga = true; setTimeout(() => { traga = false; }, 60);
    const t = suelta && x.t?.dia ? x.t : null;
    alTerminar();
    if (t) alSoltar({ clave: x.clave, persona: x.persona, dia: t.dia, min: t.min, no: t.mira?.no || '' });
  }
  raiz.addEventListener('pointerdown', ev => {
    const el = ev.target.closest?.('[data-mueve]');
    if (!el || a || ev.button > 0 || ev.target.closest('button,a,select,input')) return;
    const d = datos(), clave = el.dataset.cita || '', f = clave && d.filas.find(x => claveDe(x) === clave);
    if (clave && !f) return;
    a = { el, id: ev.pointerId, dedo: ev.pointerType !== 'mouse', x0: ev.clientX, y0: ev.clientY, x: ev.clientX, y: ev.clientY, clave, persona: el.dataset.persona || '',
      nombre: f ? nombreFila(f, d) : el.querySelector('b')?.textContent || '', dura: f?.tipo === 'sesion' ? d.dura(f) : d.duracion, min: f ? f.p.min : null, sesion: !f || f.tipo === 'sesion', plaza: f ? d.plaza(f) : false };
    if (a.dedo) a.reloj = setTimeout(() => { if (a && !a.vivo) empieza(); }, espera);
  });
  doc.addEventListener('pointermove', ev => {
    if (!a || ev.pointerId !== a.id) return;
    a.x = ev.clientX; a.y = ev.clientY;
    if (a.vivo) { ev.preventDefault(); return sigue(); }
    const lejos = Math.hypot(a.x - a.x0, a.y - a.y0);
    if (a.dedo) { if (lejos > 9) fin(false); } else if (lejos > 5) empieza();
  });
  doc.addEventListener('pointerup', ev => { if (a && ev.pointerId === a.id) fin(true); });
  doc.addEventListener('pointercancel', ev => { if (a && ev.pointerId === a.id) fin(false); });
  // Sin esto, el navegador del teléfono desplaza la página debajo del dedo mientras se arrastra.
  doc.addEventListener('touchmove', ev => { if (a?.vivo) ev.preventDefault(); }, { passive: false });
  doc.addEventListener('contextmenu', ev => { if (a?.dedo || a?.vivo) ev.preventDefault(); });
  doc.addEventListener('keydown', ev => { if (ev.key === 'Escape' && a?.vivo) { ev.preventDefault(); ev.stopImmediatePropagation(); fin(false); } }, true);
  raiz.addEventListener('click', ev => { if (traga) { ev.preventDefault(); ev.stopImmediatePropagation(); traga = false; } }, true);
  return { activo: () => !!a?.vivo, suelta: () => fin(false) };
}

/** Un aviso con «Deshacer». Uno a la vez. */
export function avisoDeshacer({ titulo, detalle, alDeshacer, doc = document, dura = 9000 }) {
  doc.querySelector('.at-aviso')?.remove();
  const m = doc.createElement('div'); m.className = 'at-aviso'; m.setAttribute('role', 'status');
  m.innerHTML = '<span><b></b><small></small></span>' + (alDeshacer ? '<button type="button">Deshacer</button>' : '');
  m.querySelector('b').textContent = titulo; m.querySelector('small').textContent = detalle || '';
  const reloj = setTimeout(() => m.remove(), dura);
  const b = m.querySelector('button'); if (b) b.onclick = () => { clearTimeout(reloj); m.remove(); alDeshacer(); };
  doc.body.append(m);
  return m;
}
export const flecha = icono.flecha;
