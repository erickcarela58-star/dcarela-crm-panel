// «Hoy»: solo lo que necesita a una persona. Primero las tareas del estudio (limpieza, compras, impresión: lo que ningún agente puede hacer) y, al lado,
// los clientes que esperan por alguien. Las citas del día se leen en la Agenda. Aquí no se le escribe a nadie.
const CATEGORIA = Object.freeze({ estudio:'Estudio', impresion:'Impresión', caja:'Caja', limpieza:'Limpieza', compras:'Compras', clientes:'Clientes' });
const TOPE = 8, PERSONAS = 5, CADA_MS = 120_000;
export const diaRD = (ms = Date.now()) => new Date(ms - 4 * 3600000).toISOString().slice(0, 10);   // La Romana: UTC-4 todo el año

/** Lo de hoy, lo vencido y lo que no tiene fecha. Lo de mañana en adelante espera su día. */
export const tareasDeHoy = (tareas, hoy) => (tareas || []).filter(t => t.estado !== 'completada' && t.estado !== 'cancelada' && !(t.fecha_limite > hoy))
  .sort((a, b) => (b.prioridad === 'alta') - (a.prioridad === 'alta') || String(a.fecha_limite || '9').localeCompare(String(b.fecha_limite || '9')) || String(a.hora_limite || '9').localeCompare(String(b.hora_limite || '9')));

export function pintaTareas(estado, esc, hoy) {
  if (estado.error) return '<p class="dia-nota" role="alert">No se pudieron leer las tareas. <button type="button" class="dia-enlace" data-dia-recarga>Reintentar</button></p>';
  if (!estado.tareas) return '<p class="dia-nota"><span class="cargando"></span> Leyendo las tareas…</p>';
  const mias = tareasDeHoy(estado.tareas, hoy), luego = estado.tareas.length - mias.length, quien = id => estado.personas.find(p => p.id === id)?.nombre;
  return (mias.length ? '<ul class="dia-tareas">' + mias.slice(0, TOPE).map(t => {
    const vencida = t.fecha_limite && t.fecha_limite < hoy;
    const nota = [quien(t.empleado_id), CATEGORIA[t.categoria], t.notas].filter(Boolean).join(', ');
    return '<li><button type="button" class="dia-hecha" data-dia-hecha="' + esc(t.id) + '" aria-label="Marcar hecha: ' + esc(t.titulo) + '"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.500 8.500l3 3 6-7"/></svg></button><div><b>' + esc(t.titulo) + '</b>'
      + (nota ? '<small>' + esc(nota) + '</small>' : '') + '</div>' + (vencida ? '<i class="chip mal">Atrasada</i>' : t.prioridad === 'alta' ? '<i class="chip medio">Primero</i>' : '') + '</li>';
  }).join('') + '</ul>' : '<p class="dia-vacio">No hay tareas para hoy.</p>')
    + (mias.length > TOPE || luego ? '<button type="button" class="dia-enlace" data-dia-ir="reminders">' + (mias.length > TOPE ? 'Ver ' + (mias.length - TOPE) + ' más' : 'Ver las próximas (' + luego + ')') + '</button>' : '<button type="button" class="dia-enlace" data-dia-ir="reminders">Asignar y repetir tareas</button>');
}
export function pintaEsperan({ personas, sinResponder, sesiones, porCerrar = 0, facturas = 0 }, esc) {
  const linea = (n, uno, varios, attr) => n ? '<li><button type="button" ' + attr + '><span><b>' + n + '</b> ' + (n === 1 ? uno : varios) + '</span></button></li>' : '';
  return '<div class="ag-num"><b>' + personas.length + '</b><h2>' + (personas.length === 1 ? 'cliente pide una persona' : 'clientes piden una persona') + '</h2></div>'
    + (personas.length ? '<ul>' + personas.slice(0, PERSONAS).map(p => '<li><button type="button" data-dia-chat="' + esc(p.id) + '"><span><b>' + esc(p.nombre) + '</b>' + (p.motivo ? '<small>' + esc(p.motivo) + '</small>' : '') + '</span></button></li>').join('') + '</ul>' : '')
    + '<ul class="dia-pie">' + linea(sinResponder, 'chat sin contestar', 'chats sin contestar', 'data-dia-sinresp') + linea(sesiones, 'sesión por hacer hoy', 'sesiones por hacer hoy', 'data-dia-ir="agenda"')
    + linea(porCerrar, 'sesión sin cerrar', 'sesiones sin cerrar', 'data-dia-detalle="hoyCerrar"') + linea(facturas, 'factura por enviar', 'facturas por enviar', 'data-dia-ir="facturas"') + '</ul>';
}

export function createMiDia({ esc, llama, avisa, ve, abreChat, verSinResponder, verDetalle, clientes, piden, visible, alCambiar = () => {} }) {
  let nodo = null, turno = 0;
  const estado = { tareas:null, personas:[], error:false }, $ = s => nodo.querySelector(s);
  const pon = (sel, html) => { const n = $(sel); if (n.dataset.html !== html) { n.innerHTML = html; n.dataset.html = html; } };
  function pinta() {
    if (!nodo) return;
    pon('[data-dia-lista]', pintaTareas(estado, esc, diaRD()));
    pon('[data-dia-esperan]', pintaEsperan(clientes(), esc));
  }
  async function carga() {
    const mio = ++turno, r = await llama({ action:'tareasLista', estados:['pendiente'] });
    if (mio !== turno) return;
    // Un fallo al renovar no borra lo que ya se estaba leyendo.
    if (r?.ok) { estado.tareas = r.tareas || []; estado.personas = r.personas || []; estado.error = false; } else estado.error = !estado.tareas;
    pinta(); alCambiar();
  }
  async function hecha(b) {
    const id = b.dataset.diaHecha; b.disabled = true; b.closest('li').classList.add('va');
    const r = await llama({ action:'tareaEstado', id, estado:'completada' });
    if (!r?.ok) { b.disabled = false; b.closest('li')?.classList.remove('va'); return avisa('No se pudo marcar', r?.error || 'Sin respuesta del servidor.'); }
    estado.tareas = estado.tareas.filter(t => t.id !== id); pinta(); alCambiar();
    void carga();   // deja sin efecto una lista pedida antes de marcarla, que la devolvería a la pantalla
  }
  async function anade(ev) {
    ev.preventDefault();
    const campo = $('[name=tarea]'), titulo = campo.value.trim(), b = $('[data-dia-anade] button');
    if (!titulo) return campo.focus();
    b.disabled = true;
    const r = await llama({ action:'tareaCrear', titulo, persona_id:null, fecha:diaRD(), hora:null, prioridad:'normal', aviso_antes_min:0, repite:'none', categoria:'estudio', notas:'' });
    b.disabled = false;
    if (!r?.ok) return avisa('No se pudo añadir', r?.error || 'Sin respuesta del servidor.');
    if (campo.value.trim() === titulo) campo.value = '';
    campo.focus(); await carga();
  }
  return {
    html:'<div class="ag-alto"><section class="dia-mias" aria-label="Tareas del estudio"><h1>Hoy</h1><p>Lo que solo puede hacer una persona.</p><div data-dia-lista></div>'
      + '<form class="ag-caja" data-dia-anade><input name="tarea" maxlength="200" autocomplete="off" aria-label="Tarea nueva" placeholder="Añadir una tarea, por ejemplo: comprar papel"><button class="btn-solido">Añadir</button></form></section>'
      + '<section class="ag-espera" data-dia-esperan aria-label="Clientes que esperan"></section></div>',
    monta(raiz) {
      nodo = raiz; pinta();
      nodo.addEventListener('click', ev => {
        const b = ev.target.closest('button'); if (!b) return;
        const d = b.dataset;
        if (d.diaHecha) return void hecha(b);
        if (d.diaChat) return abreChat(d.diaChat);
        if (d.diaIr) return ve(d.diaIr);
        if ('diaSinresp' in d) return verSinResponder();
        if (d.diaDetalle) return verDetalle(d.diaDetalle);
        if ('diaRecarga' in d) { estado.error = false; pinta(); return void carga(); }
      });
      $('[data-dia-anade]').addEventListener('submit', ev => void anade(ev));
      const r = setInterval(() => { if (visible()) void carga(); }, CADA_MS); r.unref?.();
    },
    carga, pinta,
    /** Para el número del menú: tareas que tocan (si ya se leyeron) y clientes que piden una persona. */
    cuenta:() => tareasDeHoy(estado.tareas, diaRD()).length + piden(),
  };
}
