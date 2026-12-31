// «Seguimientos y recordatorios»: las citas con lo que pasó con su aviso, a quién toca escribirle y con qué texto, y a quién le falta una
// respuesta. Quién, cuándo y por qué lo decide el servidor (crmAvisos). Desde aquí un mensaje se deja por aprobar; no hay forma de enviarlo.
const ZONA = 'America/Santo_Domingo', LARGO = 1000;
const enRD = (v, o) => new Date(v).toLocaleString('es-DO', { timeZone:ZONA, ...o });
const diaDe = v => /^\d{4}-\d\d-\d\d$/.test(v) ? v : new Date(v).toLocaleDateString('en-CA', { timeZone:ZONA });
const nombreDia = (dia, ahora) => {
  const falta = Math.round((Date.parse(dia) - Date.parse(diaDe(ahora))) / 86_400_000), largo = new Date(dia + 'T12:00:00-04:00');
  return falta === 0 ? 'Hoy' : falta === 1 ? 'Mañana' : enRD(largo, { weekday:'long', day:'numeric', month:'long' });
};
const hora = v => enRD(v, { hour:'numeric', minute:'2-digit' });
export const momento = (v, ahora) => !Number.isFinite(Date.parse(v || '')) ? '' : (d => (d === 'Hoy' || d === 'Mañana' ? d.toLowerCase() : enRD(v, { day:'numeric', month:'short' })) + ', ' + hora(v))(nombreDia(diaDe(v), ahora));

// Lo que pasó o pasará con el recordatorio de una cita: [color, chip, explicación].
export function diceAviso(a, ahora) {
  const cuando = a.at ? momento(a.at, ahora) : '';
  switch (a.estado) {
    case 'llego': return ['ok', 'Le llegó', cuando];
    case 'enviado': return ['', 'Enviado', cuando ? cuando + '. WhatsApp no ha confirmado que llegó.' : 'WhatsApp no ha confirmado que llegó.'];
    case 'no_llego': return ['mal', 'No le llegó', 'Llámele o escríbale usted.'];
    case 'por_revisar': return ['medio', 'Por revisar', 'No se sabe si salió: mire el chat antes de escribirle.'];
    case 'en_cola': return ['', 'En cola', 'Sale en cuanto WhatsApp lo permita.'];
    case 'toca': return a.nunca_escribio ? ['medio', 'Puede no llegar', 'No consta que le haya escrito por WhatsApp Web. Se intenta una vez; si no llega, la cita dirá «Falta avisarle».'] : ['', 'Sale solo', cuando];
    default: return ['medio', 'No saldrá', a.dice || 'El servidor no dijo por qué.'];
  }
}
// Las que piden una persona van contadas arriba: son las que se quedan sin aviso.
export const pideAtencion = a => ['no_llego', 'por_revisar'].includes(a.estado) || !!a.nunca_escribio || a.estado === 'no_toca' && ['sin_numero', 'canal_oficial', 'sin_hora'].includes(a.motivo);

const abre = (id, esc) => '<button type="button" class="btn-linea" data-avi-chat="' + esc(id) + '">Abrir chat</button>';
export function pintaCitas(r, esc, ahora) {
  if (!r.citas.length) return '<p class="avi-vacio">No hay citas en los próximos ' + Number(r.dias) + ' días.</p>';
  const dias = new Map();
  for (const c of r.citas) { const d = diaDe(c.cuando); dias.set(d, [...(dias.get(d) || []), c]); }
  return (r.activos ? '' : '<p class="avi-nota" role="status">Los recordatorios automáticos están apagados: por ahora avise usted.</p>')
    + [...dias].map(([dia, citas]) => '<section class="avi-dia"><h3>' + esc(nombreDia(dia, ahora)) + '</h3><ul>' + citas.map(c => {
      const [tono, chip, nota] = diceAviso(c.aviso, ahora);
      return '<li class="avi-cita"><time>' + (c.sin_hora ? 'Sin hora' : esc(hora(c.cuando))) + '</time><div><b>' + esc(c.nombre || 'Sin nombre') + '</b><span>'
        + esc([c.combo, c.sucursal, c.confirmada ? '' : 'sin confirmar'].filter(Boolean).join(' · ')) + '</span></div>'
        + '<div class="avi-dice"><i class="chip ' + tono + '">' + esc(chip) + '</i><span>' + esc(nota) + '</span></div>' + abre(c.conversation_id, esc) + '</li>';
    }).join('') + '</ul></section>').join('')
    + (r.sin_mostrar ? '<p class="avi-vacio">Y ' + Number(r.sin_mostrar) + ' más, en la Agenda.</p>' : '');
}
const ESPERA = Object.freeze({ espera:'Ya espera su aprobación', decidida:'Ya lo decidió', descartada:'Lo descartó hace poco' });
export function pintaSeguimiento(x, { puede, texto, ocupado, ahora }, esc) {
  const id = esc(x.conversation_id), hecho = x.preparado && ESPERA[x.preparado.estado];
  const cab = '<div class="avi-quien"><b>' + esc(x.nombre || 'Sin nombre') + '</b><span>' + esc(x.dice || x.por_que || '') + '</span>'
    + (x.grupo === 'despues' && x.cuando ? '<span>Toca ' + esc(momento(x.cuando, ahora)) + '</span>' : Number(x.intento) > 1 ? '<span>Intento ' + Number(x.intento) + '</span>' : '') + '</div>';
  if (hecho) return '<li class="avi-seg">' + cab + '<div class="avi-acc"><i class="chip">' + hecho + '</i>' + (x.preparado.estado === 'espera' ? '<button type="button" class="btn-linea" data-avi-ir="agentes">Decidirlo</button>' : '') + abre(x.conversation_id, esc) + '</div></li>';
  const escribe = puede && x.grupo !== 'persona';
  return '<li class="avi-seg">' + cab
    + (escribe ? '<textarea rows="3" maxlength="' + LARGO + '" data-avi-texto="' + id + '" aria-label="Mensaje para ' + esc(x.nombre || 'este contacto') + '" placeholder="Escriba el mensaje">' + esc(texto ?? x.borrador ?? '') + '</textarea>' : x.borrador ? '<p class="avi-borrador">' + esc(x.borrador) + '</p>' : '')
    + '<div class="avi-acc">' + (escribe ? '<button type="button" class="btn-solido" data-avi-propone="' + id + '"' + (ocupado ? ' disabled' : '') + '>' + (ocupado ? 'Dejándolo…' : 'Dejar por aprobar') + '</button>' : '') + abre(x.conversation_id, esc) + '</div></li>';
}
const GRUPOS = Object.freeze([['toca', 'Toca escribirles', 'Preguntaron y no volvieron a escribir. Revise el texto y déjelo por aprobar.'],
  ['persona', 'Necesitan a una persona', 'El sistema no les escribe solo.'], ['despues', 'Más adelante', '']]);
export function pintaSeguimientos(s, estado, esc) {
  if (!s.leidos) return '<p class="avi-nota" role="status">Los seguimientos no están encendidos en el servidor.</p>';
  const grupos = GRUPOS.map(([g, titulo, nota]) => {
    const van = s.lista.filter(x => x.grupo === g);
    return van.length ? '<section class="avi-grupo"><h3>' + titulo + ' <em>' + van.length + '</em></h3>' + (nota ? '<p>' + nota + '</p>' : '') + '<ul>'
      + van.map(x => pintaSeguimiento(x, { ...estado, texto:estado.textos.get(x.conversation_id), ocupado:estado.ocupado === x.conversation_id }, esc)).join('') + '</ul></section>' : '';
  }).join('');
  return (grupos || '<p class="avi-vacio">Ahora no toca seguir a nadie.</p>') + (s.total > s.lista.length ? '<p class="avi-vacio">Se enseñan ' + s.lista.length + ' de ' + Number(s.total) + '.</p>' : '');
}
export function pintaSinRespuesta(f, esc, ahora) {
  if (!f?.total) return '<p class="avi-vacio">Nadie espera respuesta.</p>';
  return '<ul>' + f.lista.map(x => '<li class="avi-seg"><div class="avi-quien"><b>' + esc(x.nombre || 'Sin nombre') + '</b><span>' + esc(x.dijo ? '«' + x.dijo + '»' : 'Sin vista previa') + '</span>'
    + (x.escribio ? '<span>Escribió ' + esc(momento(x.escribio, ahora)) + '</span>' : '') + '</div><div class="avi-acc">' + (x.preparado?.estado === 'espera' ? '<i class="chip">Hay una respuesta por aprobar</i>' : '') + abre(x.conversation_id, esc) + '</div></li>').join('') + '</ul>'
    + (f.total > f.lista.length ? '<p class="avi-vacio">Se enseñan ' + f.lista.length + ' de ' + Number(f.total) + '.</p>' : '');
}
/** Trabajos listos sin recoger, con su texto. Con un servidor anterior no viene `entregas` y el apartado no sale. */
export function pintaPorRecoger(e, estado, esc) {
  if (!e?.total) return '<p class="avi-vacio">No hay trabajos listos esperando desde hace más de un día.</p>';
  return '<section class="avi-grupo"><h3>Trabajos por recoger <em>' + Number(e.total) + '</em></h3><p>Están listos y nadie ha pasado por ellos. Revise el texto y déjelo por aprobar.</p><ul>'
    + e.lista.map(x => pintaSeguimiento(x, { ...estado, texto:estado.textos.get(x.conversation_id), ocupado:estado.ocupado === x.conversation_id }, esc)).join('') + '</ul></section>'
    + (e.total > e.lista.length ? '<p class="avi-vacio">Se enseñan ' + e.lista.length + ' de ' + Number(e.total) + '.</p>' : '');
}
export const cuentas = d => ({ citas:d.recordatorios.citas.filter(c => pideAtencion(c.aviso)).length, seguir:d.seguimientos.leidos ? d.seguimientos.lista.filter(x => x.grupo !== 'despues' && !x.preparado).length : 0, responder:d.seguimientos.falta_contestarle?.total || 0, recoger:(d.entregas?.lista || []).filter(x => !x.preparado).length });

const PARTES = Object.freeze([['citas', 'Recordatorios de citas'], ['seguir', 'Seguimientos'], ['responder', 'Falta contestarles']]);
export function createAvisosView({ esc, llama, avisa, hueco, abreChat, ir, permisos }) {
  let raiz = null, parte = 'citas', datos = null, fallo = '', ocupado = '', pedido = 0;
  const textos = new Map();
  function pinta() {
    const n = datos ? cuentas(datos) : null, ahora = Date.parse(datos?.ahora || '') || Date.now();
    // «Permisos de fotos» solo sale si el servidor los conoce; lo pinta su módulo y no depende de lo demás.
    const partes = [...PARTES, ...(datos?.entregas ? [['recoger', 'Por recoger']] : []), ...(permisos?.hay() ? [['permisos', 'Permisos de fotos']] : [])];
    if (parte === 'permisos' && !permisos.hay()) parte = 'citas';
    raiz.querySelector('.avi-partes').innerHTML = partes.map(([k, t]) => [k, t, k === 'permisos' ? permisos.cuenta() : n?.[k]]).map(([k, t, van]) => '<button type="button" data-avi-parte="' + k + '" aria-pressed="' + (k === parte) + '"' + (k === parte ? ' class="on"' : '') + '>' + t + (van ? ' <b>' + van + '</b>' : '') + '</button>').join('');
    const cuerpo = raiz.querySelector('.avi-cuerpo'), alto = document.activeElement?.dataset?.aviTexto;
    if (parte === 'permisos') { if (!cuerpo.querySelector('#pfLista')) { cuerpo.innerHTML = '<div id="pfLista"></div>'; permisos.pinta(); } return; }
    if (!datos) { cuerpo.innerHTML = fallo ? '<div class="avi-vacio" role="alert"><p>' + esc(fallo) + '</p><button type="button" class="btn-linea" data-avi-recarga>Reintentar</button></div>' : '<p class="avi-vacio"><span class="cargando"></span> Consultando…</p>'; return; }
    cuerpo.innerHTML = parte === 'citas' ? pintaCitas(datos.recordatorios, esc, ahora) : parte === 'seguir' ? pintaSeguimientos(datos.seguimientos, { puede:datos.puede_proponer, textos, ocupado, ahora }, esc) : parte === 'recoger' ? pintaPorRecoger(datos.entregas, { puede:datos.puede_proponer, textos, ocupado, ahora }, esc) : pintaSinRespuesta(datos.seguimientos.falta_contestarle, esc, ahora);
    if (alto) cuerpo.querySelector('[data-avi-texto="' + CSS.escape(alto) + '"]')?.focus({ preventScroll:true });
  }
  async function carga() {
    const mio = ++pedido, r = await llama({ action:'crmAvisos', operation:'vista' }).catch(() => null);
    if (mio !== pedido) return;
    if (r?.ok && r.recordatorios && r.seguimientos) { datos = r; fallo = ''; }
    else if (!datos) fallo = [400, 404, 503].includes(r?.status) ? 'El servidor todavía no tiene instalada esta pantalla.' : 'No se pudo leer. ' + (r?.error || 'Sin respuesta del servidor.');
    pinta();
  }
  async function propone(id) {
    const donde = parte === 'recoger' ? 'entregas' : 'seguimientos', x = datos[donde].lista.find(y => y.conversation_id === id), texto = (textos.get(id) ?? x?.borrador ?? '').trim();
    if (ocupado || !x) return;
    if (!texto) { avisa('Falta el mensaje', 'Escriba qué le diría.'); return raiz.querySelector('[data-avi-texto="' + CSS.escape(id) + '"]')?.focus(); }
    ocupado = id; pinta();
    const r = await llama({ action:'crmAvisos', operation:'propone', conversation_id:id, texto }).catch(() => null);
    ocupado = '';
    if (r?.ok) { textos.delete(id); datos = { ...datos, [donde]:{ ...datos[donde], lista:datos[donde].lista.map(y => y === x ? { ...y, preparado:{ turno:r.turno, estado:'espera' } } : y) } }; avisa('Quedó por aprobar', 'No se ha enviado. Decídalo en Agentes.'); }
    else avisa('No se dejó por aprobar', r?.error || 'Sin respuesta del servidor.');
    pinta();
    if (r?.code === 'seguimiento_cambio') void carga();
  }
  function montaAvisos() {
    if (!raiz) {
      raiz = hueco('avisos', '<div class="hoja avi"><header class="avi-cab"><div><h1>Seguimientos y recordatorios</h1><p class="bajada">Qué avisos salen solos, a quién toca escribirle y a quién le falta respuesta.</p></div>'
        + '<button type="button" class="btn-linea" data-avi-recarga>Actualizar</button></header><div class="avi-partes" role="group" aria-label="Apartados"></div><div class="avi-cuerpo"></div></div>');
      raiz.addEventListener('input', ev => { const id = ev.target.dataset.aviTexto; if (id) textos.set(id, ev.target.value); });
      raiz.addEventListener('click', ev => {
        const b = ev.target.closest('button'); if (!b) return;
        const d = b.dataset;
        if (d.aviParte) { parte = d.aviParte; return pinta(); }
        if (d.aviChat) return void abreChat(d.aviChat);
        if (d.aviPropone) return void propone(d.aviPropone);
        if (d.aviIr) return ir(d.aviIr);
        if ('aviRecarga' in d) { fallo = ''; if (!datos) pinta(); void carga(); void permisos?.carga(true); }
      });
    }
    pinta(); void carga(); void permisos?.carga();
  }
  montaAvisos.refresca = () => { if (raiz) pinta(); };
  return montaAvisos;
}
