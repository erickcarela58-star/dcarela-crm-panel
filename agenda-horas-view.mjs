// Las horas de la Agenda al agendar y al mover: las ocupadas salen apagadas con quién las tiene y las libres se eligen con un toque.
// Quien decide es el servidor («agendaHoras» y el 409 «hora_ocupada» al guardar); aquí solo se enseña lo que dice.
const MIN = 60000, RD = 4 * 3600000;   // La Romana: UTC-4 todo el año
const PLAZA = 'plaza-artesanal', CENTRAL = 'dcarela';
export const SUCURSALES = Object.freeze([[CENTRAL, 'Central'], [PLAZA, 'Plaza Artesanal']]);
const DURACIONES = Object.freeze([30, 45, 60, 90, 120, 150, 180, 240, 300, 360]);

const enRD = ms => new Date(ms - RD).toISOString();
export const diaDe = v => String(v || '').slice(0, 10);
export const valorLocal = iso => enRD(Date.parse(iso)).slice(0, 16);            // lo que entiende un campo datetime-local
const instante = local => Date.parse(String(local || '').slice(0, 16) + ':00-04:00');
export function horaCorta(iso) {
  const [h, m] = enRD(Date.parse(iso)).slice(11, 16).split(':').map(Number);
  return (h % 12 || 12) + ':' + String(m).padStart(2, '0') + (h < 12 ? ' a. m.' : ' p. m.');
}
export function duracionTexto(min) {
  const h = Math.floor(min / 60), m = min % 60;
  return [h ? h + (h === 1 ? ' hora' : ' horas') : '', m ? m + ' min' : ''].filter(Boolean).join(' y ');
}

/** Qué pasa con la hora escrita, también si no es una de las de la rejilla. */
export function estadoDeHora(local, datos) {
  const ms = instante(local);
  if (!datos || !Number.isFinite(ms) || diaDe(local) !== datos.dia) return { estado: '' };
  const fin = ms + datos.duracion * MIN, cruza = x => !x.sin_hora && Date.parse(x.desde) < fin && ms < Date.parse(x.hasta);
  const encima = datos.citas.filter(cruza), firmes = encima.filter(x => x.firme);
  if (firmes.length) return { estado: 'ocupada', citas: firmes };
  return { estado: 'libre', citas: encima };
}
const deQuien = citas => citas.map(x => x.nombre + ' (de ' + horaCorta(x.desde) + ' a ' + horaCorta(x.hasta) + ')').join(' y ');

/** Cada ficha con quien choca. Las confirmadas entre sí pesan más que una por confirmar. */
export function choquesPorFicha(choques) {
  const mapa = new Map();
  for (const { firme, citas } of choques || []) citas.forEach((x, i) => {
    const otra = citas[1 - i], previo = mapa.get(x.conversation_id) || { firme: false, con: [] };
    mapa.set(x.conversation_id, { firme: previo.firme || firme, con: [...previo.con, { id: otra.conversation_id, nombre: otra.nombre, desde: otra.desde }] });
  });
  return mapa;
}
export function chipChoque(choque, esc) {
  if (!choque) return '';
  const con = choque.con.map(x => x.nombre + ' (' + horaCorta(x.desde) + ')').join(', ');
  return '<i class="chip agh-choca ' + (choque.firme ? 'mal' : 'medio') + '" title="' + esc((choque.firme ? 'Las dos están confirmadas a la misma hora' : 'Una de las dos falta por confirmar') + ': ' + con + '. Mueva una.') + '">Choca con ' + esc(choque.con[0].nombre)
    + (choque.con.length > 1 ? ' y ' + (choque.con.length - 1) + ' más' : '') + '</i>';
}
export function avisoChoques(choques, esc) {
  const firmes = (choques || []).filter(p => p.firme).length, total = (choques || []).length;
  if (!total) return '';
  const cuantas = n => n === 1 ? '1 pareja de citas cae' : n + ' parejas de citas caen';
  return '<div class="aghchoques" role="status"><b>' + cuantas(total) + ' a la misma hora</b><span>' + (firmes === total ? '' : firmes ? firmes + ' con las dos confirmadas. ' : 'Falta confirmar una de las dos. ')
    + 'No se cambió nada: toque una para verla.</span><div>' + choques.slice(0, 6).map(({ citas: [a, b] }) =>
      '<button type="button" class="tplchip" data-agchoque="' + esc(a.conversation_id) + '" data-dia="' + esc(a.desde) + '">' + esc(new Date(a.desde).toLocaleDateString('es-DO', { timeZone: 'America/Santo_Domingo', day: 'numeric', month: 'short' })
        + ', ' + horaCorta(a.desde) + ': ' + a.nombre + ' y ' + b.nombre) + '</button>').join('') + (total > 6 ? '<em>y ' + (total - 6) + ' más</em>' : '') + '</div></div>';
}

/** Lo que se dibuja bajo la fecha. Puro: `datos` es la respuesta del servidor y `local` lo que hay en el campo de fecha. */
export function pintaHoras({ datos, local, rechazo, esc }) {
  if (rechazo) return pintaRechazo(rechazo, esc);
  if (!datos) return '';
  const elegida = estadoDeHora(local, datos), puesta = instante(local), visibles = datos.horas.filter(h => h.estado !== 'pasada');
  const boton = h => {
    const on = Date.parse(h.at) === puesta, ocupada = h.estado === 'ocupada', quien = ocupada ? h.quien : h.tentativas ? 'Por confirmar: ' + h.tentativas.join(', ') : '';
    return '<button type="button" class="agh-hora ' + (ocupada ? 'ocupada' : h.tentativas ? 'tentativa' : 'libre') + (on ? ' on' : '') + '" data-hora="' + esc(h.at) + '" aria-pressed="' + on + '"'
      + (ocupada ? ' disabled' : '') + ' title="' + esc(horaCorta(h.at) + (ocupada ? ', ocupada: ' : quien ? ', ' : ', libre') + quien) + '"><b>' + horaCorta(h.at) + '</b>' + (quien ? '<small>' + esc(quien) + '</small>' : '') + '</button>';
  };
  const sinHora = datos.citas.filter(x => x.sin_hora).map(x => x.nombre);
  const nota = elegida.estado === 'ocupada' ? '<p class="agh-nota mal" role="status">Esa hora está ocupada: ' + esc(deQuien(elegida.citas)) + '. Elija otra.</p>'
    : elegida.citas?.length ? '<p class="agh-nota medio" role="status">Se puede agendar, pero está por confirmar: ' + esc(deQuien(elegida.citas)) + '.</p>'
    : elegida.estado === 'libre' ? '<p class="agh-nota bien" role="status">Hora libre: ' + esc(horaCorta(new Date(puesta).toISOString())) + ', ' + duracionTexto(datos.duracion) + '.</p>' : '';
  return nota + (datos.cerrado ? '<p class="agh-nota">Ese día el estudio está cerrado. Puede escribir la hora arriba.</p>'
    : visibles.length ? '<div class="agh-rejilla" role="group" aria-label="Horas del día">' + visibles.map(boton).join('') + '</div>' : '<p class="agh-nota">Ya no quedan horas ese día. Elija otra fecha.</p>')
    + (sinHora.length ? '<p class="agh-nota">Ese día, todavía sin hora: ' + esc(sinHora.join(', ')) + '.</p>' : '');
}
function pintaRechazo({ ocupada = [], libres = [], puede_forzar: puede }, esc) {
  const dia = libres[0] && new Date(libres[0]).toLocaleDateString('es-DO', { timeZone: 'America/Santo_Domingo', weekday: 'long', day: 'numeric', month: 'long' });
  const otro = libres[0] && ocupada[0] && diaDe(valorLocal(libres[0])) !== diaDe(valorLocal(ocupada[0].desde));
  return '<div class="agh-rechazo" role="alert"><p><b>Esa hora ya está ocupada:</b> ' + esc(deQuien(ocupada)) + '.</p>'
    + (libres.length ? '<p>' + (otro ? 'Libres el ' + esc(dia) : 'Libres más cercanas') + '</p><div class="agh-rejilla">' + libres.map(at => '<button type="button" class="agh-hora libre" data-hora="' + esc(at) + '"><b>' + horaCorta(at) + '</b></button>').join('') + '</div>'
      : '<p>No hay horas libres en los próximos días.</p>')
    + '<div class="agh-pie"><button type="button" class="btn-linea" data-agh-dia>Ver todo el día</button>' + (puede ? '<button type="button" class="btn-linea agh-forzar" data-agh-forzar>Poner encima de todos modos</button>' : '') + '</div></div>';
}

/**
 * El selector vivo. `campo` es el datetime-local del cuadro; `donde`, el hueco bajo él. `ficha()` dice a quién se le agenda.
 * Con un servidor que todavía no sabe de horas se queda en el aviso de antes, con las citas que el panel ya tiene (`locales`).
 */
export function creaSelectorHoras({ campo, donde, ficha, llama, confirma, locales = () => [], nombre = () => '', esc, alElegir = () => {} }) {
  let datos = null, rechazo = null, sabe = null, turno = 0, clave = '', guardar = null;
  // Lo que la ficha tiene guardado lo dice el servidor: la bandeja no trae estos dos datos.
  let propia = null;
  donde.innerHTML = '<div class="par agh-opciones" hidden><div class="campo"><label>Sucursal</label><select data-agh="sucursal" aria-label="Sucursal">'
    + SUCURSALES.map(([v, t]) => '<option value="' + v + '">' + t + '</option>').join('') + '</select></div><div class="campo"><label>Duración</label><select data-agh="duracion" aria-label="Duración"></select></div></div><div data-agh="horas"></div>';
  const q = que => donde.querySelector('[data-agh="' + que + '"]'), suc = q('sucursal'), dur = q('duracion');
  const pintaDuracion = (elegida, fabrica = 60) => {
    dur.innerHTML = '<option value="">La de siempre (' + duracionTexto(fabrica) + ')</option>' + [...new Set([...DURACIONES, ...(elegida ? [elegida] : [])])].sort((a, b) => a - b)
      .map(m => '<option value="' + m + '"' + (m === elegida ? ' selected' : '') + '>' + duracionTexto(m) + '</option>').join('');
  };
  pintaDuracion(null);

  function avisoLocal() {
    const t = instante(campo.value), yo = ficha(), id = x => x?._id || x?.id;
    const otras = !Number.isFinite(t) ? [] : locales().filter(x => id(x) !== id(yo) && x.scheduled_at && x.scheduled_at.length > 10 && x.session_status !== 'cancelada' && Math.abs(Date.parse(x.scheduled_at) - t) < 60 * MIN);
    return otras.length ? '<p class="agh-nota mal" role="status">Ojo: a esa hora ya está ' + esc(otras.slice(0, 3).map(x => nombre(x) + ' (' + horaCorta(x.scheduled_at) + ')').join(', ')) + '.</p>' : '';
  }
  function pinta() {
    donde.querySelector('.agh-opciones').hidden = sabe !== true;
    q('horas').innerHTML = sabe !== true && !rechazo ? avisoLocal() : pintaHoras({ datos, local: campo.value, rechazo, esc });
  }
  async function refresca({ siempre = false } = {}) {
    rechazo = null;
    const dia = diaDe(campo.value), id = ficha()?._id || ficha()?.id, puesto = propia ? { sucursal: suc.value, duracion: Number(dur.value) || datos?.duracion_fabrica || 60 } : {}, nueva = [dia, id, puesto.sucursal, puesto.duracion].join('|');
    if (sabe === false || !/^\d{4}-\d{2}-\d{2}$/.test(dia) || nueva === clave && !siempre) return pinta();
    clave = nueva;
    const mio = ++turno;
    const r = await llama({ action: 'agendaHoras', operation: 'dia', dia, ...puesto, ...(id ? { conversation_id: id } : {}) });
    if (mio !== turno || !donde.isConnected) return;
    if (r.ok && Array.isArray(r.horas)) {
      if (!propia) { propia = r.propia; suc.value = propia.sucursal; pintaDuracion(propia.duracion, r.duracion_fabrica); }
      sabe = true; datos = r;
      clave = [dia, id, r.sucursal, r.duracion].join('|');
    } else { datos = null; clave = ''; if (sabe === null && !r.red && !r.tiempo) sabe = false; }   // un servidor anterior; sin conexión, se vuelve a pedir
    pinta();
  }
  const pon = at => { campo.value = valorLocal(at); rechazo = null; alElegir(); void refresca(); };
  campo.addEventListener('change', () => { void refresca(); });
  suc.onchange = dur.onchange = () => { void refresca(); };
  q('horas').onclick = async ev => {
    const b = ev.target.closest('[data-hora],[data-agh-dia],[data-agh-forzar]');
    if (!b || b.disabled) return;
    if (b.dataset.hora) return pon(b.dataset.hora);
    if ('aghDia' in b.dataset) return void refresca({ siempre: true });
    const { ocupada } = rechazo, repite = guardar;
    if (!await confirma('Va a dejar dos sesiones a la misma hora.\n\nYa está: ' + deQuien(ocupada) + '.\n\nLa que estaba no se mueve ni se le avisa. ¿Poner esta encima?', { si: 'Sí, poner las dos', no: 'Volver' })) return;
    await repite?.(ocupada.map(x => x.conversation_id));
  };
  void refresca();
  return {
    refresca, cambiaFicha: () => { propia = null; return refresca({ siempre: true }); },
    // Solo lo que cambió, y solo si el servidor lo entiende: uno anterior rechazaría la cita entera.
    campos() {
      if (!propia) return {};
      const min = Number(dur.value) || null;
      return { ...(suc.value !== propia.sucursal ? { reserva_sucursal: suc.value } : {}), ...(min !== propia.duracion ? { reserva_duracion_min: min } : {}) };
    },
    /** El servidor dijo que no: enseña quién la tiene, las libres y, al dueño, cómo ponerla encima. Verdadero si era eso. */
    rechazada(r, alForzar) {
      if (r?.code !== 'hora_ocupada' || !r.detail) return false;
      rechazo = r.detail; guardar = alForzar; clave = ''; if (sabe !== true) sabe = null;
      q('horas').innerHTML = pintaHoras({ rechazo, esc }); q('horas').scrollIntoView?.({ block: 'nearest' });
      return true;
    },
  };
}
