// Sesiones de trabajo: a la izquierda, todo lo que está en marcha (asistente, Estados, carruseles, redes y Planificador);
// a la derecha, lo que se abre: la conversación, el carrusel o la publicación, para seguirlo, detenerlo o decidirlo ahí mismo, uno tras otro. Aprobar pasa por las mismas confirmaciones de «Trabajo».
import { confirmaPropuesta, loVisto, pintaDeshacer, pintaRevision, pintaTarjeta, resultadoDe, traeFlyer } from './empleado-view.mjs?v=579';
import { pintaProceso, textoReloj } from './asistente-proceso.mjs?v=558';
import { creaSesiones, dudoso, pintaCarrusel } from './sesiones-redes-view.mjs?v=578';

const LARGO = 600, CADA_VIVO_MS = 3000, CADA_MS = 30_000, SEGUNDO_MS = 1000, NOTA = '\n\nRegistro del sistema:';
const ESTADOS = Object.freeze({ espera:['medio', 'Esperan por usted'], curso:['', 'En curso'], fallo:['mal', 'Con fallo'], programada:['', 'Programadas'], hecha:['ok', 'Terminadas'], pasada:['', 'Ya pasaron'] });
const DECIDIDA = Object.freeze({ descartada:'Descartada', vencida:'Se venció sin aprobar', aprobando:'Haciéndose…' });
const IR = Object.freeze({ estados:'Abrir Estados', contenido:'Abrir el Planificador' });
const NUEVA = 'Escriba qué necesita. Ej.: prepare las publicaciones de esta semana', SEGUIR = 'Siga esta conversación…';
const svg = d => '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
const ICONO = Object.freeze({ asistente:svg('<path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l.9-4.4A8 8 0 1 1 20 12z"/>'), estados:svg('<circle cx="12" cy="12" r="8.5" stroke-dasharray="14.5 3.3"/><circle cx="12" cy="12" r="3.5"/>'), carruseles:svg('<rect x="7" y="4" width="10" height="16" rx="2"/><path d="M3.5 7v10M20.5 7v10"/>'),
  redes:svg('<circle cx="6" cy="12" r="2.5"/><circle cx="17.5" cy="6" r="2.5"/><circle cx="17.5" cy="18" r="2.5"/><path d="m8.3 10.8 7-3.6M8.3 13.2l7 3.6"/>'), planificador:svg('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M8.5 3v4M15.5 3v4"/>'), claude:svg('<path d="m5 8 4 4-4 4M12 16h7"/>') });
const FOTOS_POR_VEZ = 12, ENLACE = /^https:\/\/claude\.ai\/code\/session_[A-Za-z0-9]+$/;
// Lo que se abre lo dice el prefijo del id: el apartado no basta, porque una propuesta puede estar en cualquiera.
const es = (id, tipo) => String(id).startsWith(tipo + ':');
// Ninguna llamada deja la pantalla esperando para siempre. Lo que escribe espera más: aprobar puede tener que dibujar un flyer.
const LECTURA_MS = 20_000, ESCRITURA_MS = 120_000, LECTURAS = new Set(['sesiones', 'sesion', 'sesion_ficha', 'sesiones_fotos', 'carrusel', 'carrusel_corte']);
const CAMBIO = 'Cambió lo que había en pantalla. Revise y vuelva a pulsar.';
function resultadoPublica(r) {
  if (!r?.ok) return dudoso(r) ? ['Sin confirmar: mire la cuenta antes de repetir', 'No hubo una respuesta clara del servidor.'] : ['No se publicó', r.error || 'El servidor no dijo por qué.'];
  if (r.en_cola || r.en_curso || r.sin_confirmar) return ['En camino, falta confirmar', 'Mire la cuenta antes de repetir.'];
  return r.ya ? ['Ya se había enviado', 'Mire la cuenta antes de repetir.'] : ['Publicado', 'Ya salió.'];
}
const dolares = n => 'US$' + Number(n || 0).toFixed(2);
const enRD = (v, o) => new Date(v).toLocaleString('es-DO', { timeZone:'America/Santo_Domingo', ...o });
const diaRD = v => enRD(v, { year:'numeric', month:'2-digit', day:'2-digit' });
// Una fila del Planificador solo anuncia cuándo sale con la marca de que sale sola (`sola`).
const sinSalida = s => es(s.id, 'planificador') && !s.sola;
const dice = s => sinSalida(s) && s.dice === 'Aprobada' ? 'Aprobada, falta publicarla' : s.dice;
// Hoy basta la hora; otro día, la fecha.
export const cuando = (v, ahora = Date.now()) => !Number.isFinite(Date.parse(v || '')) ? '' : diaRD(v) === diaRD(ahora) ? enRD(v, { hour:'numeric', minute:'2-digit' }) : enRD(v, { day:'numeric', month:'short', hour:'numeric', minute:'2-digit' });

// Lo que ya pasó solo sale con su filtro: «Todas» es el trabajo vigente.
// Un agente puede llevar varios apartados: entonces se pide una lista.
const deFuente = (pedida, clave) => !pedida || (Array.isArray(pedida) ? pedida.includes(clave) : pedida === clave);
const entra = (suyo, pedido) => pedido ? suyo === pedido : suyo !== 'pasada';
export const filtra = (datos, { estado = '', fuente = '' }) => datos.sesiones.filter(s => entra(s.estado, estado) && deFuente(fuente, s.fuente));
// Se cuenta con lo que dice el servidor, no con las filas que caben en la lista.
const cuenta = (datos, estado, fuente) => datos.fuentes.filter(f => f.leida && deFuente(fuente, f.clave)).reduce((n, f) => n + Object.entries(f.cuentas).reduce((s, [k, v]) => s + (entra(k, estado) ? v : 0), 0), 0);

export function pintaFiltros(datos, filtro, esc, cortos = false) {
  // Un servidor anterior no aparta lo que ya pasó: entonces no hay filtro que enseñar.
  const aparta = datos.fuentes.some(f => f.cuentas?.pasada !== undefined);
  return [['', 'Todas'], ...Object.entries(ESTADOS).filter(([k]) => k !== 'pasada' || aparta).map(([k, [, nombre]]) => [k, nombre])].filter(([k]) => !cortos || filtro.estado === k || cuenta(datos, k, filtro.fuente) > 0).map(([k, nombre]) => '<button type="button" data-trb-estado="' + k + '" aria-pressed="' + (filtro.estado === k) + '"' + (filtro.estado === k ? ' class="on"' : '') + '>' + esc(nombre) + ' <b>' + cuenta(datos, k, filtro.fuente) + '</b></button>').join('');
}
export function pintaFilas(datos, filtro, elegida, esc, ahora, fotos = new Map()) {
  const nombre = new Map(datos.fuentes.map(f => [f.clave, f.nombre])), filas = filtra(datos, filtro), faltan = cuenta(datos, filtro.estado, filtro.fuente) - filas.length;
  if (!filas.length) return '<p class="bot-vacio">' + (datos.fuentes.some(f => !f.leida && deFuente(filtro.fuente, f.clave)) ? 'No hay nada que enseñar de lo que se pudo leer.' : 'No hay sesiones aquí.') + '</p>';
  return '<ul>' + filas.map(s => '<li><button type="button" data-trb-abre="' + esc(s.id) + '"' + (s.id === elegida ? ' aria-current="true"' : '') + '><i class="trb-foto ' + esc(s.estado) + '">' + (fotos.get(s.id) ? '<img src="' + esc(fotos.get(s.id)) + '" alt="">' : ICONO[s.fuente] || '') + '</i><b>' + esc(s.titulo) + '</b><time>' + (!s.cuando || s.estado === 'pasada' ? '' : s.estado === 'programada' && !sinSalida(s) ? 'sale ' : 'para ') + esc(cuando(s.cuando || s.at, ahora)) + '</time>'
    + '<span class="trb-dice ' + esc(s.estado) + '">' + esc(dice(s)) + '</span><span class="trb-de">' + esc(nombre.get(s.fuente) || s.fuente) + (s.usd ? ' · ' + dolares(s.usd) : '') + '</span></button></li>').join('') + '</ul>'
    + (faltan > 0 ? '<p class="emp-dato">Hay ' + faltan + ' más que no caben en esta lista.</p>' : '');
}
// Cada uno del equipo con lo último que hizo o lo que hace ahora. Lo que no se pudo leer se dice.
export function pintaEquipo(datos, filtro, esc) {
  return '<ul>' + datos.fuentes.map(f => {
    const suyas = datos.sesiones.filter(s => s.fuente === f.clave && s.estado !== 'pasada'), viva = f.clave === 'asistente' ? datos.trabajando && suyas.find(s => s.turno === datos.trabajando) : null, s = viva || suyas.reduce((a, x) => !a || Date.parse(x.at || 0) > Date.parse(a.at || 0) ? x : a, null), espera = f.leida ? f.cuentas.espera : 0;
    const ahora = !f.leida ? 'Sin dato: no se pudo leer' : viva ? datos.haciendo?.texto || 'Trabajando' : s ? dice(s) + ': ' + s.titulo : 'Nada en los últimos ' + datos.dias + ' días';
    return '<li><button type="button" data-trb-fuente="' + esc(f.clave) + '" aria-pressed="' + (filtro.fuente === f.clave) + '"><i class="trb-foto' + (viva ? ' curso' : '') + '">' + (ICONO[f.clave] || '') + '</i><b>' + esc(f.nombre) + (espera ? ' <em aria-label="' + espera + ' por decidir">' + espera + '</em>' : '') + '</b><span class="' + (f.leida ? 'trb-ahora' : 'trb-ahora trb-sindato') + '">' + esc(ahora) + '</span>' + (f.modo ? '<small>' + esc(f.modo) + '</small>' : '') + '</button></li>';
  }).join('') + '</ul>';
}
export function pintaTitular(datos, esc) {
  const n = cuenta(datos, 'espera', ''), fallos = cuenta(datos, 'fallo', ''), curso = cuenta(datos, 'curso', ''), ciego = datos.fuentes.some(f => !f.leida);
  return '<h2>' + (n ? n === 1 ? 'Una cosa espera por usted' : n + ' cosas esperan por usted' : ciego ? 'Nada espera por usted, de lo que se pudo leer' : 'Nada espera por usted') + '</h2><p>' + [curso ? curso + ' en curso' : '', fallos ? fallos + ' con fallo' : '', 'Claude este mes: ' + dolares(datos.usdMes) + ' de ' + dolares(datos.topeUsd)].filter(Boolean).join(' · ') + (datos.aviso ? '<span>' + esc(datos.aviso) + '</span>' : '') + '</p>';
}
function pintaDecidida(p, esc) {
  const a = p.datos?.avance;
  return '<div class="trb-hecha"><b>' + esc(p.titulo) + '</b><span>' + esc(DECIDIDA[p.estado] || (a ? a.enviados + ' de ' + a.total + ' enviados' : p.resultado) || 'Hecha') + '</span>'
    + (a?.faltan ? '<button type="button" class="btn-linea" data-emp-detiene="' + esc(p.id) + '">Detener campaña</button>' : '') + pintaDeshacer(p, esc) + '</div>';
}
/* La conversación: encargo, trabajo a la vista, respuesta y, debajo de cada una, lo que dejó propuesto. */
export function pintaCharla(d, esc, abiertos = new Map()) {
  return (d.anteriores > 0 ? '<p class="asi-nota">Se enseñan las últimas ' + d.turnos.length + ' respuestas.</p>' : '') + d.turnos.map((t, i) => {
    const suyas = d.propuestas.filter(p => p.turno === t.id), llave = t.id + (t.vivo ? ':vivo' : ''), ultimo = i === d.turnos.length - 1;
    return '<p class="' + (t.encargo ? 'asi-yo' : 'asi-nota') + '">' + esc(t.encargo || 'Revisión del día') + '</p>'
      + pintaProceso(t, t, { vivo:t.vivo, abierto:abiertos.get(llave) ?? t.vivo }, esc)
      + (t.vivo ? '' : '<p class="asi-el">' + esc(String(t.informe || '').split(NOTA)[0].replace(/\*\*/g, '').trim() || 'Se interrumpió antes de contestar.') + '</p>'
        + '<p class="asi-nota">' + esc([cuando(t.fin || t.inicio), dolares(t.usd)].filter(Boolean).join(' · ')) + (ultimo && !d.trabajando && t.estado !== 'listo' ? ' · <button type="button" class="emp-enlace" data-trb-reintenta>Intentar otra vez</button>' : '') + '</p>')
      + suyas.map(p => p.estado === 'propuesta' ? pintaTarjeta(p, esc) : pintaDecidida(p, esc)).join('');
  }).join('');
}
// Cambiar ahí mismo el texto y la salida de una publicación, o el texto y las fotos de un carrusel.
export function pintaEdicion(s, v, esc) {
  const c = v.carrusel, texto = c ? c.leyenda : v.texto;
  return '<form class="trb-ficha trb-edita" data-trb-edita-form data-trb-de="' + esc(s.id) + '"><label>Texto<textarea name="texto" rows="6" maxlength="2000" required>' + esc(texto) + '</textarea></label>'
    + (c ? c.fotos?.length > c.minimo ? '<fieldset><legend>Fotos del carrusel</legend><p class="emp-dato">Toque la que quiera quitar. Deben quedar ' + Number(c.minimo) + ' o más.</p><div class="trb-quita">' + c.fotos.map((f, i) => '<label><input type="checkbox" name="va" value="' + (i + 1) + '"' + (c.quitadas.includes(i + 1) ? '' : ' checked') + '>' + (f ? '<img src="' + esc(f) + '" alt="Foto ' + (i + 1) + '">' : '<b>Foto ' + (i + 1) + '</b>') + '<span>Fuera</span></label>').join('') + '</div></fieldset>' : ''
      : '<div class="trb-dia"><label>Día<input type="date" name="fecha" required value="' + esc(v.fecha) + '"></label><label>Hora<input type="time" name="hora" required value="' + esc(v.hora) + '"></label></div>')
    + '<div class="trb-acc"><button class="btn-solido">Guardar cambios</button><button type="button" class="btn-linea" data-trb-edita="no">Cancelar</button></div></form>';
}
export function pintaFicha(s, fuente, esc, v = null, conEditor = true) {
  const pieza = es(s.id, 'planificador') && v?.ok, carrusel = es(s.id, 'carruseles'), propuesta = es(s.id, 'propuesta');
  const fecha = s.cuando ? '<p>' + (s.estado === 'programada' && !sinSalida(s) ? 'Sale' : s.estado === 'pasada' ? 'Era para' : 'Está para') + ' el ' + esc(enRD(s.cuando, { weekday:'long', day:'numeric', month:'long', hour:'numeric', minute:'2-digit' })) + '</p>' : '';
  const car = carrusel && v?.ok ? v.carrusel?.estado : '', cambia = v?.edicion?.haciendo ? false : pieza ? v.decide && !!v.fecha : !!car && v.carrusel.editable;
  const media = carrusel ? v?.ok ? pintaCarrusel(v, esc) : '' : (pieza || propuesta && v?.ok) && v.imagen ? '<img class="trb-grande" src="' + esc(v.imagen) + '" alt="Imagen de la publicación">' : es(s.id, 'estados') && v?.fotos?.length ? '<div class="trb-tira">' + v.fotos.map(f => '<img src="' + esc(f) + '" alt="">').join('') + '</div>' : '';
  const abriendo = v?.cargando || !v && (s.foto || propuesta) ? '<p class="bot-vacio"><span class="cargando"></span> Abriendo…</p>' : v?.ok === false ? '<p role="alert">No se pudo abrir. ' + esc(v.error || 'Sin respuesta del servidor.') + ' <button type="button" class="emp-enlace" data-trb-reabre>Reintentar</button></p>' : '';
  const tarjeta = propuesta && v?.ok && v.decide ? pintaTarjeta(v.propuesta, esc, !!v.imagen) : '';
  const grande = (pieza || propuesta && v?.ok) && !!v.imagen;
  // Un Estado aprobado no sale solo. De las demás redes solo se asegura lo de este momento.
  const nota = pieza && v.aprobable && !v.edicion?.haciendo ? '<p class="emp-dato">' + (v.canal === 'Estado de WhatsApp' ? 'Aprobar no publica.' : 'Aprobar no publica ahora.') + '</p>' : '';
  const ir = IR[s.ir] ? '<button type="button" class="btn-linea" data-trb-ir="' + s.ir + '">' + IR[s.ir] + '</button>' : '';
  return '<div class="trb-ficha' + (grande ? ' trb-pieza' : '') + '" data-trb-de="' + esc(v?.id || s.id) + '">' + (pieza || grande ? media : '') + '<div><p><i class="chip ' + (ESTADOS[s.estado]?.[0] || '') + '">' + esc(dice(s)) + '</i></p>' + (s.detalle && !(carrusel && v?.ok) ? '<p>' + esc(s.detalle) + '</p>' : '')
    + (pieza && v.texto ? '<p class="trb-texto">' + esc(v.texto) + '</p>' : '') + (pieza && v.decide ? pintaRevision(v.revision, esc) : '') + fecha + (pieza || grande ? '' : media) + abriendo + tarjeta + nota
    + (pieza && v.decide && !v.aprobable ? '<p class="emp-dato">Se revisa y se aprueba en el Planificador.</p>' : '') + (fuente?.modo && s.fuente !== 'claude' ? '<p class="emp-dato">' + esc(fuente.nombre + ': ' + fuente.modo) + '.</p>' : '')
    + (v?.edicion?.haciendo ? '<p role="status"><span class="cargando"></span> Guardando el diseño nuevo…</p>' : v?.edicion?.error ? '<p role="alert">El último diseño no se guardó: ' + esc(v.edicion.error) + '</p>' : '')
    + (cambia || pieza ? '<div class="trb-herr">' + (cambia ? '<button type="button" class="btn-linea" data-trb-edita="si">' + (car ? 'Editar texto y fotos' : 'Editar texto y hora') + '</button>' : '') + (pieza && v.editor && conEditor && !v.edicion?.haciendo ? '<button type="button" class="btn-linea" data-trb-disena>Abrir en el editor de flyers</button>' : '') + (pieza ? ir : '') + '</div>' : '')
    + '<div class="trb-acc">' + (car === 'permiso' ? '<button type="button" class="btn-solido" data-sr="carrusel_aprueba">Aprobar</button>' : '') + (['permiso', 'listo'].includes(car) ? '<button type="button" class="btn-linea" data-sr="carrusel_rechaza">No usarlo</button>' : '') + (pieza && v.aprobable && !v.edicion?.haciendo ? '<button type="button" class="btn-solido" data-trb-pieza="si">Aprobar</button><button type="button" class="btn-linea" data-trb-pieza="no">Rechazar</button>' : '')
    + (pieza && v.publicable && !v.edicion?.haciendo ? '<button type="button" class="btn-solido" data-trb-publica="' + esc(s.id.slice(13)) + '">Publicar ahora</button>' : '')
    + (pieza ? '' : ir) + (s.chat ? '<button type="button" class="btn-linea" data-emp-chat="' + esc(s.chat) + '">Abrir chat</button>' : '')
    + (ENLACE.test(s.enlace || '') ? '<a class="btn-linea" href="' + esc(s.enlace) + '" target="_blank" rel="noopener">Abrir la sesión</a>' : '') + '</div></div></div>';
}
const BIENVENIDA = '<div class="trb-ficha"><h2>Sesión nueva</h2><p>Diga qué necesita y verá aquí cada paso. Lo que prepare para clientes o redes espera su aprobación, salvo lo que usted le dejó decidir solo.</p></div>';

export function createSesiones({ esc, llama, avisa, confirma, abreChat, irA, visible, sinServidor, alCambiar = () => {}, abreEditor = null, alDatos = () => {}, alFallar = () => {}, sencillo = false }) {
  let raiz = null, datos = null, hilo = null, vista = null, carrusel = null, trayendo = false, elegida = '', filtro = { estado:'', fuente:'' }, pedido = 0, turnoHilo = 0, vuelos = 0, errorHilo = null, preguntando = false, ocupado = false, editando = false, guardando = '', reloj = 0, segundero = 0;
  const fotos = new Map(), abiertos = new Map(), pintado = new Map(), borradores = new Map(), $ = sel => raiz.querySelector(sel);
  const vistaDe = f => es(f.id, 'carruseles') && carrusel?.ficha() ? { ...carrusel.ficha(), id:vista?.id } : vista;
  // La vista que está pintada bajo el botón. Si no es la de la fila abierta, no se actúa.
  function mira(b) {
    const id = b.closest('[data-trb-de]')?.dataset.trbDe;
    return id && id === elegida && vista?.id === id ? vista : null;
  }
  async function conTope(cuerpo) {
    let t;
    const ms = LECTURAS.has(cuerpo.operation) ? LECTURA_MS : ESCRITURA_MS;
    try { return await Promise.race([llama(cuerpo), new Promise(r => { t = setTimeout(r, ms, { ok:false, tiempo:true, error:'El servidor tardó demasiado en contestar.' }); })]); }
    catch { return null; } finally { clearTimeout(t); }
  }
  const caja = () => $('[name=encargo]'), fila = () => datos?.sesiones.find(s => s.id === elegida), esCharla = () => !elegida || elegida.startsWith('asistente:');
  // Solo se cambia la parte que trae algo nuevo, sin perder lo que se está corrigiendo ni el lugar de la lectura.
  function pon(sel, html) {
    if (pintado.get(sel) === html) return;
    const n = $(sel), foco = n.contains(document.activeElement) ? document.activeElement : null, abajo = n.scrollHeight - n.scrollTop - n.clientHeight < 60, alto = n.scrollTop;
    const textos = new Map([...n.querySelectorAll('[data-emp-id]')].map(t => [t.dataset.empId, t.querySelector('[data-emp-texto]')]).filter(([, t]) => t && (t.value !== t.defaultValue || t === foco)).map(([id, t]) => [id, { valor:t.value, foco:t === foco, de:t.selectionStart, a:t.selectionEnd }]));
    const dato = foco && Object.entries(foco.dataset)[0], tarjeta = foco?.closest('[data-emp-id]')?.dataset.empId;
    n.innerHTML = html; pintado.set(sel, html);
    n.querySelectorAll('[data-emp-id]').forEach(t => { const v = textos.get(t.dataset.empId), c = t.querySelector('[data-emp-texto]'); if (v && c) { c.value = v.valor; if (v.foco) { c.focus({ preventScroll:true }); c.setSelectionRange(v.de, v.a); } } });
    if (dato && !n.contains(document.activeElement)) [...(tarjeta ? n.querySelector('[data-emp-id="' + CSS.escape(tarjeta) + '"]') || n : n).querySelectorAll('button')].find(b => b.dataset[dato[0]] === dato[1])?.focus({ preventScroll:true });
    n.scrollTop = abajo && sel === '.trb-charla' && elegida.startsWith('asistente:') ? n.scrollHeight : alto;
  }
  function pinta() {
    if (!datos) return;
    const f = fila(), charla = esCharla(), vivo = !!datos.trabajando, suyo = vivo && hilo?.turnos.some(t => t.id === datos.trabajando);
    pon('.trb-filtros', pintaFiltros(datos, filtro, esc, sencillo)); pon('.trb-filas', pintaFilas(datos, filtro, elegida, esc, undefined, new Map([...fotos].map(([k, x]) => [k, x.foto])))); pon('.trb-equipo', pintaEquipo(datos, filtro, esc));
    pon('.trb-titular', pintaTitular(datos, esc));
    const esperan = filtra(datos, { estado:'espera', fuente:filtro.fuente }), va = esperan.findIndex(s => s.id === elegida);
    $('[data-trb-revisa]').hidden = !esperan.length || va >= 0;
    pon('.trb-turno', va >= 0 && esperan.length > 1 ? '<span>' + (va + 1) + ' de ' + esperan.length + ' por decidir</span><button type="button" class="btn-linea" data-trb-abre="' + esc(esperan[(va + 1) % esperan.length].id) + '">Siguiente</button>' : '');
    pon('.trb-titulo', esc(elegida ? f?.titulo || hilo?.turnos[0]?.encargo || 'Sesión' : 'Sesión nueva'));
    const abriendo = '<p class="bot-vacio"><span class="cargando"></span> Abriendo…</p>';
    pon('.trb-charla', !elegida ? BIENVENIDA : !charla ? f ? editando ? pintaEdicion(f, vistaDe(f), esc) : pintaFicha(f, datos.fuentes.find(x => x.clave === f.fuente), esc, vistaDe(f), !!abreEditor) : vuelos ? abriendo : '<p class="bot-vacio">Esto ya no está en la lista.</p>'
      : hilo ? pintaCharla(hilo, esc, abiertos) : errorHilo ? '<p class="bot-vacio" role="alert">No se pudo abrir. ' + esc(errorHilo) + ' <button type="button" class="emp-enlace" data-trb-reabre>Reintentar</button></p>' : abriendo);
    // A lo que dejó una IA conectada por MCP o el equipo de marketing no se le habla desde aquí: solo se lee y se decide.
    $('.trb-caja').hidden = !charla || /^asistente:(mcp|equipo)-/.test(elegida);
    caja().placeholder = elegida ? SEGUIR : NUEVA;
    $('[data-trb-manda]').hidden = !!suyo; $('[data-trb-para]').hidden = !suyo;
    $('[data-trb-manda]').disabled = ocupado || vivo; $('[data-trb-para]').disabled = ocupado || datos.deteniendo;
    $('[data-trb-para]').textContent = datos.deteniendo ? 'Deteniéndose…' : 'Detener';
    pon('.trb-ocupada', vivo && !suyo ? 'Está con otra sesión. <button type="button" class="emp-enlace" data-trb-viva>Verla</button>' : '');
    $('.trb').classList.toggle('trb-dentro', !!elegida || $('.trb').dataset.nueva === 'si');
    hora(); alDatos(datos);
  }
  function hora() {
    const pone = () => raiz.querySelectorAll('[data-asi-desde]').forEach(t => { t.textContent = textoReloj(Number(t.dataset.asiDesde), Date.now()); });
    pone();
    const corre = !!raiz.querySelector('[data-asi-desde]');
    if (corre && !segundero) segundero = setInterval(() => { if (visible()) pone(); }, SEGUNDO_MS);
    if (!corre && segundero) { clearInterval(segundero); segundero = 0; }
  }
  const pide = cuerpo => conTope({ action:'crmEmpleado', ...cuerpo });
  function programa() { clearTimeout(reloj); reloj = setTimeout(() => { if (visible()) void carga(); else programa(); }, datos?.trabajando || guardando ? CADA_VIVO_MS : CADA_MS); }
  function falla(r) {
    pintado.delete('.trb-filas');
    $('.trb-filas').innerHTML = '<div class="bot-vacio" role="alert"><p>No se pudieron leer las sesiones. ' + esc(r?.error || 'Sin respuesta del servidor.') + '</p><button type="button" class="btn-linea" data-trb-recarga>Reintentar</button></div>';
  }
  // La conversación abierta se pide aparte: no espera por la lista ni por lo que se esté guardando.
  async function traeHilo() {
    const id = elegida, mio = ++turnoHilo;
    if (!es(id, 'asistente')) return;
    const d = await pide({ operation:'sesion', id:id.slice(10) });
    if (mio !== turnoHilo || elegida !== id) return;
    if (d?.ok) { hilo = d; errorHilo = null; } else if (!hilo) errorHilo = d?.error || 'Sin respuesta del servidor.';
    pinta();
  }
  async function carga(conHilo = true) {
    if (ocupado) return programa();
    const mio = ++pedido, charla = conHilo === false ? null : traeHilo();
    vuelos++;
    const r = await pide({ operation:'sesiones' });
    vuelos--;
    // Otra consulta la reemplazó. Si no queda ninguna en camino, el reloj no puede morir aquí.
    if (mio !== pedido) { if (!vuelos) programa(); return; }
    if (r?.ok && r.sesiones) {
      const primera = !datos; datos = r;
      // En «Agentes» se empieza por lo que hay que decidir; el resto está a un filtro.
      if (primera && sencillo && cuenta(r, 'espera', '')) filtro = { ...filtro, estado:'espera' };
      // Al entrar se abre lo que está en marcha; si no, en pantalla ancha, lo primero que espera.
      const abrir = primera && (r.sesiones.find(s => r.trabajando && s.turno === r.trabajando) || matchMedia('(min-width:901px)').matches && r.sesiones.find(s => s.estado === 'espera'));
      if (abrir) return void abreFila(abrir.id, false);
    }
    else if (!datos) { if ([400, 403, 404].includes(r?.status)) return sinServidor(r); falla(r); alFallar(r); return programa(); }
    if (guardando) await sigueGuardado();
    void traeFotos(); void traeVista();
    pinta(); await charla; programa();
  }
  // Las fotos de la lista llegan después, por tandas, y se guardan mientras la sesión no cambie.
  const marcaFoto = s => s.at + '|' + (s.foto_de || '') + '|' + (s.cambio || '');
  async function traeFotos() {
    if (trayendo) return;
    trayendo = true;
    const pedidas = new Set();
    try {
      for (;;) {
        // Solo las de las filas a la vista, y cada una se pide una vez por vuelta.
        const faltan = filtra(datos, filtro).filter(s => s.foto && !pedidas.has(s.id) && fotos.get(s.id)?.at !== marcaFoto(s)).slice(0, FOTOS_POR_VEZ);
        if (!faltan.length || !visible()) return;
        faltan.forEach(s => pedidas.add(s.id));
        const r = await pide({ operation:'sesiones_fotos', ids:[...new Set(faltan.map(s => s.foto_de || s.id))] });
        if (!r?.ok) return;
        // La que no llegó se pide otra vez en la próxima carga.
        faltan.forEach(s => { const foto = r.fotos?.[s.foto_de || s.id]; if (foto) fotos.set(s.id, { at:marcaFoto(s), foto }); else fotos.delete(s.id); }); pinta();
      }
    } finally { trayendo = false; }
  }
  // El diseño nuevo puede terminar después de volver del editor: entonces se abre en lugar del anterior.
  async function sigueGuardado() {
    const id = guardando, r = await pide({ operation:'sesion_ficha', id }), e = r?.edicion;
    if (guardando !== id || !r?.ok || e?.haciendo) return;
    guardando = '';
    if (e?.nueva) return alGuardar(id, e);
    if (elegida === id) vista = null;
    avisa('No se guardó el diseño', e?.error || 'La publicación quedó como estaba.');
  }
  function alGuardar(id, r) {
    if (r.sigue) { guardando = id; avisa('Guardando', 'El diseño nuevo aparecerá aquí en un momento.'); if (elegida === id) { vista = null; pintado.delete('.trb-charla'); } return void carga(); }
    avisa('Diseño guardado', r.aviso || 'Quedó en propuesta: falta aprobarlo.');
    if (elegida === id || !elegida) abreFila(r.nueva, false); else void carga();
  }
  async function guardaEdicion(form) {
    const id = elegida, f = fila(), v = f && vistaDe(f), texto = form.elements.texto.value.trim();
    if (ocupado) return espere();
    if (form.dataset.trbDe !== id || vista?.id !== id || !v?.ok) return;
    const pasos = [];
    const esCarrusel = es(id, 'carruseles');
    if (esCarrusel) {
      const c = v.carrusel, casillas = [...form.querySelectorAll('[name=va]')], quita = casillas.filter(x => !x.checked).map(x => Number(x.value));
      if (casillas.length && casillas.length - quita.length < c.minimo) return avisa('Faltan fotos', 'Deben quedar ' + c.minimo + ' o más.');
      if (texto !== c.leyenda) pasos.push({ leyenda:texto });
      if (casillas.length && quita.join() !== c.quitadas.join()) pasos.push({ quita });
    } else {
      const fecha = form.elements.fecha.value, hora = form.elements.hora.value, cambia = { ...(texto !== v.texto ? { texto } : {}), ...(fecha !== v.fecha ? { fecha } : {}), ...(hora !== v.hora ? { hora } : {}) };
      if (Object.keys(cambia).length) pasos.push(cambia);
    }
    if (!pasos.length) { editando = false; return pinta(); }
    ocupado = true; pedido++; const b = form.querySelector('.btn-solido'); form.querySelectorAll('button').forEach(x => { x.disabled = true; }); b.textContent = pasos.some(p => p.quita) ? 'Rehaciendo…' : 'Guardando…';
    let r = null;
    for (const p of pasos) {
      r = await conTope(esCarrusel ? { action:'sesionesRedes', operation:'carrusel_edita', id:id.slice(11), ...p } : { action:'contenidoEdita', id:id.slice(13), ...p });
      if (!r?.ok) break;
      if (r.carrusel && elegida === id) carrusel?.pon(r);
    }
    ocupado = false;
    if (!r?.ok) { form.querySelectorAll('button').forEach(x => { x.disabled = false; }); b.textContent = 'Guardar cambios'; return avisa('No se guardó', r?.error || 'Sin respuesta del servidor.'); }
    if (elegida === id) { editando = false; if (!esCarrusel) vista = null; }
    pintado.delete('.trb-charla'); avisa('Guardado', 'Falta aprobarlo.'); await carga();
  }
  // Lo que se va a decidir. Se vuelve a pedir si cambió, para que nunca se apruebe algo distinto de lo que se ve.
  async function traeVista() {
    const f = fila(), marca = f && [f.id, f.at, f.estado, f.foto_de, f.cambio, f.detalle].join('|');
    if (!f || !(f.foto || es(f.id, 'propuesta')) || editando || vista?.marca === marca) return;
    // Al reintentar se sigue viendo el error hasta que llegue la respuesta.
    const v = vista = vista?.ok === false && vista.id === f.id ? { ...vista, marca } : { id:f.id, marca, cargando:true };
    if (es(f.id, 'carruseles')) {
      // Si ya se abrió otra cosa, lo que quedó de este carrusel no puede escribir.
      const suya = cuerpo => cuerpo.operation === 'carrusel' || carrusel === c && elegida === v.id ? conTope(cuerpo) : Promise.resolve({ ok:false, error:CAMBIO });
      const c = carrusel = creaSesiones({ llama:suya, avisa, confirma, esc, cuadro:async () => null, repinta: () => { if (carrusel === c) { pintado.delete('.trb-charla'); pinta(); } } }), nodo = document.createElement('button');
      nodo.dataset.sr = 'carrusel'; await c.carrusel(nodo, { id:f.id.slice(11) }, 'carrusel');
      if (vista !== v) return;
      vista = c.ficha() ? { id:v.id, marca } : { id:v.id, ok:false, error:'', marca:'' };
      pintado.delete('.trb-charla'); return pinta();
    }
    const r = await pide({ operation:'sesion_ficha', id:f.id });
    // Una respuesta que llega tarde no pinta otra fila.
    if (vista !== v) return;
    vista = r?.ok ? { ...r, id:v.id, titulo:r.titulo || f.titulo, marca } : { id:v.id, ok:false, error:r?.error, marca:'' }; pinta();
  }
  // Decidido lo de ahora, pasa solo a lo siguiente que espera.
  // Lo aprobado que se sube a mano (`a_mano`) no tiene más que hacer aquí.
  async function sigueCon(id) {
    await carga();
    if (elegida !== id || fila()?.estado === 'espera' && !fila().a_mano) return;
    const otra = filtra(datos, { estado:'espera', fuente:filtro.fuente }).find(s => !s.a_mano);
    if (otra) abreFila(otra.id, false);
  }
  const espere = () => avisa('Espere un momento', 'Todavía se está guardando lo anterior.');
  const apaga = () => raiz.querySelectorAll('.trb-acc button').forEach(x => { x.disabled = true; });
  async function decidePieza(b) {
    const v = mira(b), si = b.dataset.trbPieza === 'si';
    if (ocupado) return espere();
    if (!v?.ok) return;
    const id = v.id, pieza = id.slice(13);
    ocupado = true; pedido++; apaga();
    const r = await conTope({ action:si ? 'contenidoAprueba' : 'contenidoRechaza', ids:[pieza] });
    ocupado = false; pintado.delete('.trb-charla');
    if (r?.ok && r.hechas?.includes(pieza)) avisa(si ? 'Aprobada' : 'Rechazada', si ? 'Quedó aprobada. Todavía no se publicó.' : 'Quedó fuera de las publicaciones programadas.');
    else avisa('Sin confirmar', r?.error || r?.omitidas?.find(x => x.id === pieza)?.motivo || 'Revise el estado antes de volver a intentarlo.');
    vista = null; await sigueCon(id);
  }
  // Publicar ahora un Estado ya aprobado. Se confirma con lo que está en pantalla y nunca se repite solo.
  async function publica(b) {
    const v = mira(b);
    if (ocupado) return espere();
    if (preguntando || !v?.publicable || v.id.slice(13) !== b.dataset.trbPublica) return;
    const id = v.id, pieza = id.slice(13), dice = 'Se publica ahora en ' + v.canal + ', a la vista de todos.\n\n' + v.titulo + (v.texto ? '\n\n' + v.texto : '');
    preguntando = true;
    try {
      if (!await confirma(dice, { si:'Publicar' })) return;
      if (vista !== v || elegida !== id || ocupado) return avisa('No se publicó', CAMBIO);
      ocupado = true; pedido++; apaga(); b.textContent = 'Publicando…';
      const r = await conTope({ action:'contenidoPublica', id:pieza });
      ocupado = false; pintado.delete('.trb-charla');
      avisa(...resultadoPublica(r));
      vista = null;
    } finally { preguntando = false; }
    await sigueCon(id);
  }
  async function decideCarrusel(b) {
    const c = carrusel;
    if (!c || !mira(b)) return;
    const id = elegida, antes = c.ficha()?.carrusel?.estado;
    await c.carrusel(b, { id:id.slice(11), titulo:fila()?.titulo }, b.dataset.sr);
    if (carrusel === c && c.ficha()?.carrusel?.estado !== antes) await sigueCon(id);
  }
  // Lo que se está corrigiendo no se cierra por pulsar algo fuera de la bandeja.
  const conEdicion = () => { if (editando) avisa('Hay una corrección abierta', 'Guárdela o cancélela primero.'); return editando; };
  function abreFila(id, enfoca = true) {
    borradores.set(elegida, caja().value);
    // Lo anterior desaparece al instante y lo nuevo se pide ya, sin esperar por la lista.
    elegida = id; hilo = null; errorHilo = null; vista = null; editando = false; carrusel = null; $('.trb').dataset.nueva = id ? '' : 'si'; caja().value = borradores.get(id) || '';
    const charla = traeHilo(), ficha = traeVista();
    pinta(); $('.trb-charla').scrollTop = 0; if (enfoca && !id) caja().focus();
    void charla.then(() => { const c = $('.trb-charla'); if (elegida === id && es(id, 'asistente')) c.scrollTop = c.scrollHeight; });
    void ficha; void carga(false);
  }
  async function haz(cuerpo, hecho) {
    if (ocupado) { espere(); return null; }
    ocupado = true; pedido++; raiz.querySelectorAll('.trb-hilo button').forEach(b => { b.disabled = true; });
    const r = await pide(cuerpo);
    ocupado = false; $('.trb-vuelve').disabled = false;
    pintado.delete('.trb-charla'); pintado.delete('.trb-ocupada'); pintado.delete('.trb-turno');
    if (r?.ok) { if (Array.isArray(r.sesiones)) datos = r; else alCambiar(r); if (hecho) avisa(...(typeof hecho === 'function' ? hecho(r) : ['Listo', hecho])); }
    // Aprobar puede enviar o publicar: sin respuesta clara no se sabe si salió, y no se dice que falló.
    else if (cuerpo.operation === 'decide' && cuerpo.aprobar && dudoso(r)) avisa('Sin confirmar: mire la cuenta o el chat antes de repetir', 'No hubo una respuesta clara del servidor.');
    else avisa('No se pudo completar', r?.error || 'Sin respuesta del servidor.');
    pinta();
    return r;
  }
  async function manda(encargo) {
    const sigue = elegida ? hilo?.turnos.at(-1)?.id : '';
    if (elegida && !sigue) return;
    const r = await haz({ operation:'trabaja', encargo, vista:'sesiones', ...(sigue ? { sigue } : {}) });
    if (r?.ok) { const suya = r.sesiones?.find(s => s.turno === r.trabajando); caja().value = ''; borradores.delete(elegida); if (suya && suya.id !== elegida) { elegida = suya.id; hilo = null; $('.trb').dataset.nueva = ''; } }
    await carga(); const c = $('.trb-charla'); c.scrollTop = c.scrollHeight; return r;
  }
  async function decide(b) {
    const antes = elegida, t = b.closest('[data-emp-id]'), suelta = es(antes, 'propuesta'), v = suelta ? mira(b) : null;
    // Una propuesta abierta sola trae sus datos en la vista; las de una conversación, en el hilo.
    const origen = suelta ? v?.ok && { propuestas:[v.propuesta], campanaDia:v.campanaDia } : hilo, p = origen?.propuestas.find(x => x.id === t.dataset.empId);
    const aprobar = b.dataset.empDecide === 'si', texto = t.querySelector('[data-emp-texto]')?.value.trim();
    if (!p || preguntando) return;
    preguntando = true;
    try {
      if (aprobar && !await confirmaPropuesta(p, texto, origen, { avisa, confirma })) return;
      if (elegida !== antes || (suelta ? vista !== v : !hilo?.propuestas.some(x => x.id === p.id))) return avisa('No se hizo', CAMBIO);
      await haz({ operation:'decide', id:p.id, aprobar, ...(aprobar ? loVisto(p, texto, t.dataset) : {}) }, aprobar ? x => ['Aprobado', resultadoDe(x, p.id)] : 'Propuesta descartada.');
    } finally { preguntando = false; }
    await sigueCon(antes);
  }
  function pulsa(b) {
    const d = b.dataset;
    if (d.trbEstado !== undefined) { filtro = { ...filtro, estado:d.trbEstado }; pinta(); return void traeFotos(); }
    if (d.trbFuente) { filtro = { ...filtro, fuente:filtro.fuente === d.trbFuente ? '' : d.trbFuente }; pinta(); return void traeFotos(); }
    if ('trbReabre' in d) { errorHilo = null; vista = null; void traeHilo(); void traeVista(); return pinta(); }
    if (d.trbAbre) return abreFila(d.trbAbre);
    if ('trbNueva' in d) return abreFila('');
    if ('trbVuelve' in d) { borradores.set(elegida, caja().value); elegida = ''; hilo = null; $('.trb').dataset.nueva = ''; caja().value = borradores.get('') || ''; return pinta(); }
    if ('trbViva' in d) return abreFila(datos.sesiones.find(s => s.turno === datos.trabajando)?.id || '');
    if ('trbPara' in d) return void haz({ operation:'para', id:datos.trabajando }).then(carga);
    if ('trbReintenta' in d) return void manda(hilo.turnos.at(-1).encargo);
    if ('trbRecarga' in d) return void carga();
    if (d.trbIr) return irA(d.trbIr);
    if ('trbRevisa' in d) return abreFila(datos.sesiones.find(s => s.estado === 'espera').id);
    if (d.trbPieza) return void decidePieza(b);
    if (d.trbPublica) return void publica(b);
    if (d.trbEdita) { editando = d.trbEdita === 'si'; pinta(); $('.trb-charla').scrollTop = 0; return; }
    if ('trbDisena' in d) { const v = mira(b); return v?.editor && abreEditor?.({ ...v.editor, canal_nombre:v.canal, asistente:v.asistente === true }, r => alGuardar(v.id, r)); }
    if (d.sr) return void decideCarrusel(b);
    if (d.asiAbre) { const t = hilo.turnos.find(x => x.id === d.asiAbre); abiertos.set(t.id + (t.vivo ? ':vivo' : ''), b.getAttribute('aria-expanded') !== 'true'); return pinta(); }
    if (d.empChat) return abreChat(d.empChat);
    if ('empFlyer' in d) return void traeFlyer(b, { llama, avisa });
    if (d.empDecide) return void decide(b);
    if (d.empDetiene) return void haz({ operation:'detiene', id:d.empDetiene }, 'Campaña detenida.').then(carga);
    if (d.empDeshace) return void haz({ operation:'deshace', id:d.empDeshace }, 'Esos chats volvieron a como estaban.').then(carga);
  }
  return {
    carga,
    /** Pedido nuevo desde fuera de la bandeja: abre su propia sesión. */
    async pide(texto) { if (!datos || datos.trabajando || conEdicion()) return null; if (ocupado) { espere(); return null; } abreFila('', false); return manda(texto); },
    filtra(cual) { if (!datos || conEdicion()) return; filtro = { ...filtro, ...cual }; const primera = filtra(datos, filtro)[0]; if (primera && matchMedia('(min-width:901px)').matches) return abreFila(primera.id, false); pinta(); void traeFotos(); },
    monta(nodo) {
      raiz = nodo;
      raiz.innerHTML = '<div class="trb"><div class="trb-cab"><div class="trb-titular"></div><button type="button" class="btn-solido" data-trb-revisa hidden>Revisar ahora</button><button type="button" class="btn-linea" data-trb-nueva>Sesión nueva</button></div><div class="trb-equipo" role="group" aria-label="Quién trabaja"></div><div class="trb-filtros" role="group" aria-label="Estado"></div>'
        + '<div class="trb-partes"><div class="trb-lista"><div class="trb-filas"><p class="bot-vacio"><span class="cargando"></span> Consultando…</p></div></div>'
        + '<section class="trb-hilo" aria-label="Sesión abierta"><header><button type="button" class="btn-linea trb-vuelve" data-trb-vuelve>Volver</button><h2 class="trb-titulo"></h2><div class="trb-turno"></div></header><div class="trb-charla"></div>'
        + '<form class="trb-caja"><p class="trb-ocupada"></p><textarea name="encargo" rows="2" maxlength="' + LARGO + '" aria-label="Qué necesita"></textarea><button class="btn-solido" data-trb-manda>Enviar</button><button type="button" class="btn-linea" data-trb-para hidden>Detener</button></form></section></div></div>';
      raiz.addEventListener('click', ev => { const b = ev.target.closest('button'); if (b && datos || b && 'trbRecarga' in b.dataset) pulsa(b); });
      raiz.addEventListener('submit', ev => { ev.preventDefault(); if ('trbEditaForm' in ev.target.dataset) return void guardaEdicion(ev.target); const t = caja().value.trim(); if (!t) return caja().focus(); if (datos && !datos.trabajando) void manda(t); });
      // Enter manda; con mayúsculas, o en el teléfono, hace otra línea.
      caja().addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && matchMedia('(pointer:fine)').matches) { ev.preventDefault(); $('.trb-caja').requestSubmit(); } });
    },
  };
}
