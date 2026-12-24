// Trabajo del empleado digital: informe del turno, encargos, autonomía y tarjetas que un administrador aprueba.
import { burbuja } from './plantillas-view.mjs?v=562';
import { dudoso } from './sesiones-redes-view.mjs?v=578';
const TIPOS = Object.freeze({
  mensaje: { grupo:'Mensajes a clientes', aprobar:'Enviar', solo:'Le escribirá a clientes de uno en uno, en horario laboral.' },
  campana: { grupo:'Campañas', aprobar:'Iniciar campaña', solo:'Enviará un mismo mensaje a un grupo, de uno en uno y en horario laboral.' },
  estado: { grupo:'Estados de WhatsApp', aprobar:'Publicar Estado', solo:'Publicará flyers que usted ya aprobó, para todos los clientes.' },
  marketplace: { grupo:'Marketplace', aprobar:'Publicar en Marketplace', solo:'Publicará productos de la Caja con flyers que usted ya aprobó.' },
  pausa: { grupo:'Anuncios', aprobar:'Pausar anuncio', siempre:'Revisa las cifras cada turno. Pausar un anuncio le pide permiso siempre; presupuestos y campañas nuevas los maneja usted.' },
  publicacion: { grupo:'Ideas para el Planificador', aprobar:'Aprobar y hacer el flyer', solo:'Guardará ideas en el Planificador, sin publicarlas.' },
  redes: { grupo:'Publicaciones en redes', aprobar:'Publicar', siempre:'Prepara publicaciones para Instagram y Facebook con fotos suyas. Le pide permiso siempre.' },
  pieza: { grupo:'Piezas del Planificador', aprobar:'', siempre:'Aprueba, rechaza, cambia o publica lo que ya está en el Planificador. Le pide permiso siempre.' },
  colaboracion: { grupo:'Colaboraciones', aprobar:'Crear flyer', siempre:'Prepara flyers en colaboración con sus otras cuentas de Instagram. Le pide permiso siempre.' },
  plantilla: { grupo:'Plantillas de WhatsApp', aprobar:'Enviar a Meta', siempre:'Prepara plantillas nuevas para el WhatsApp oficial. Le pide permiso antes de mandarlas a Meta.' },
  segmento: { grupo:'Segmentos', aprobar:'Poner etiqueta', solo:'Pondrá etiquetas a grupos de clientes.' },
  cierre: { grupo:'Ordenar chats', aprobar:'Cerrar chat', siempre:'Cierra o pone en espera los chats que ya no necesitan respuesta. Le pide permiso siempre.' },
  atendidos: { grupo:'Chats que ya atendió', aprobar:'Marcar atendidos', siempre:'Marca como atendidos los chats que usted diga que ya atendió. Vuelven solos si el cliente escribe.' },
  tarea: { grupo:'Tareas del equipo', aprobar:'Crear tarea', solo:'Creará tareas para el equipo.' },
});
const EN_PRESENTE = Object.freeze({ Le:'Le', Enviará:'Envía', Publicará:'Publica', Guardará:'Guarda', Pondrá:'Pone', Creará:'Crea' });
const A_LA_CALLE = new Set(['mensaje', 'campana', 'estado', 'marketplace']);
const cuantos = n => Number(n) + (Number(n) === 1 ? ' cliente' : ' clientes');
const CANAL = Object.freeze({ instagram:'Instagram', facebook:'Facebook', whatsapp_estado:'Estado de WhatsApp', tiktok:'TikTok' });
// Lo que se hará con una pieza que ya está en el Planificador.
const ACCION_PIEZA = new Map([['aprobar', 'Aprobar'], ['rechazar', 'Rechazar pieza'], ['cambiar', 'Guardar cambio'], ['publicar', 'Publicar']]);
const FORMATO = Object.freeze({ imagen:'Imagen', carrusel:'Carrusel', video:'Video' });
const PARTE = Object.freeze({ texto:'el texto', fecha:'la fecha', hora:'la hora' });
const seguidos = lista => lista.length < 2 ? lista.join('') : lista.slice(0, -1).join(', ') + ' y ' + lista.at(-1);
const cuandoSale = d => [d.fecha, d.hora].filter(Boolean).join(' ');
// Dónde sale una publicación de tipo «redes».
const RED = Object.freeze({ instagram_historia:'Historia de Instagram', instagram_muro:'Muro de Instagram', facebook_historia:'Historia de Facebook', facebook_muro:'Muro de Facebook' });
const redesDe = d => Array.isArray(d.redes) ? d.redes.map(String) : [];
const fotosDe = d => Array.isArray(d.fotos) ? d.fotos.filter(f => f && typeof f === 'object') : [];
const dondeSale = d => redesDe(d).map(r => RED[r] || r).join(' · ');
const cuantasFotos = n => n + (n === 1 ? ' foto' : ' fotos');
const enQueRedes = d => [['instagram', 'Instagram'], ['facebook', 'Facebook']].filter(([r]) => redesDe(d).some(x => x.startsWith(r))).map(([, nombre]) => nombre).join(' y ');
const LINEA = Object.freeze({ web:'WhatsApp Web', oficial:'WhatsApp oficial' });
const LARGO_ENCARGO = 600, LARGO_INDICACIONES = 1500;
const cuando = v => v ? new Date(v).toLocaleString('es-DO', { day:'numeric', month:'short', hour:'numeric', minute:'2-digit' }) : '';
// Una fecha sin hora que valga la pena decir: el día en que un chat en espera vuelve a la vista.
const dia = v => Number.isFinite(Date.parse(v || '')) ? new Date(v).toLocaleDateString('es-DO', { timeZone:'America/Santo_Domingo', weekday:'long', day:'numeric', month:'long' }) : '';
const dinero = (n, moneda) => String(moneda || '').replace(/[^A-Z]/g, '') + ' ' + Number(n || 0).toFixed(2);
const dolares = n => 'US$' + Number(n || 0).toFixed(2);

function pintaRedes(d, esc) {
  const fotos = fotosDe(d).map(f => {
    const url = String(f.url || ''), titulo = esc(f.titulo || 'Foto sin título');
    if (!/^(https:\/\/|data:image\/)/i.test(url)) return '<li class="emp-sinfoto">' + titulo + '</li>';
    const img = '<img src="' + esc(url) + '" alt="' + titulo + '" title="' + titulo + '" loading="lazy" decoding="async">';
    return '<li>' + (/^https:/i.test(url) ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + img + '</a>' : img) + '</li>';
  }).join('');
  return (fotos ? '<ul class="emp-fotos">' + fotos + '</ul>' : '') + (d.texto ? '<p class="emp-texto">' + esc(d.texto) + '</p>' : '')
    + '<p class="emp-dato">Saldrá en: ' + esc(dondeSale(d) || 'ninguna red elegida') + '</p><p class="emp-dato">' + (d.categoria ? esc(d.categoria) + ' · ' : '') + cuantasFotos(fotosDe(d).length) + '</p>';
}
function pintaPieza(d, esc) {
  const cambia = d.accion === 'cambiar' ? Object.keys(PARTE).filter(k => d.cambios?.[k]).map(k => PARTE[k]) : [];
  return (d.texto ? '<p class="emp-texto">' + esc(d.texto) + '</p>' : '') + (cambia.length ? '<p class="emp-dato">Cambia: ' + seguidos(cambia) + '</p>' : '')
    + '<p class="emp-dato">' + esc([CANAL[d.canal] || d.canal, FORMATO[d.formato] || d.formato, cuandoSale(d)].filter(Boolean).join(' · ')) + '</p>'
    + '<p class="emp-dato"><button type="button" class="emp-enlace" data-emp-flyer>Ver imagen</button></p>';
}
// A quiénes se marcará: cada nombre abre su chat, por si hay que mirarlo antes.
function pintaAtendidos(d, esc) {
  const chats = (Array.isArray(d.chats) ? d.chats : []).filter(c => c?.id);
  return '<p class="emp-dato">' + chats.map(c => '<button type="button" class="emp-enlace" data-emp-chat="' + esc(c.id) + '">' + esc(c.nombre || 'Sin nombre') + '</button>').join(' · ') + '</p>'
    + '<p class="emp-dato">Salen de los que esperan respuesta y vuelven solos si escriben otra vez.</p>';
}
// El flyer de una publicación ya está dibujado: aprobar es aprobarlo a él.
const conFlyer = d => d.flyer_estado === 'listo' && !!d.flyer_pieza;
// Lo que dijo la revisión de la IA sobre la imagen. Es un aviso: aprobar sigue siendo de una persona.
const VUELTAS = Object.freeze({ 1:'Se rehizo una vez', 2:'Se rehizo dos veces' });
export function pintaRevision(r, esc) {
  if (!r) return '';
  const [clase, titulo] = r.estado === 'revisado' ? ['ok', 'Revisado por la IA'] : r.estado === 'no_pasa' ? ['mal', 'La IA encontró algo'] : ['', 'Corregido, falta revisarlo'];
  const lista = [...(r.motivos || []), ...(r.avisos || [])];
  return '<div class="emp-revision"><p><i class="chip ' + clase + '">' + titulo + '</i>' + (r.vuelta && VUELTAS[r.vuelta] ? ' <span class="emp-dato">' + VUELTAS[r.vuelta] + (r.antes ? ': ' + esc(r.antes) : '') + '</span>' : '') + '</p>'
    + (lista.length ? '<ul>' + lista.map(m => '<li>' + esc(m) + '</li>').join('') + '</ul>' : r.resumen ? '<p class="emp-dato">' + esc(r.resumen) + '</p>' : '') + '</div>';
}
function detalle(p, esc, vista = false) {
  const d = p.datos;
  if (p.tipo === 'mensaje') return (d.dijo ? '<p class="emp-dijo">Último mensaje: «' + esc(d.dijo) + '»</p>' : '')
    + '<textarea data-emp-texto rows="4" maxlength="2000" aria-label="Mensaje para revisar">' + esc(d.texto) + '</textarea>'
    + '<p class="emp-dato">Sale por ' + LINEA[d.linea] + ' · <button type="button" class="emp-enlace" data-emp-chat="' + esc(d.conversacion) + '">Abrir chat</button></p>';
  if (p.tipo === 'publicacion') return '<p class="emp-texto">' + esc(d.texto) + '</p><p class="emp-dato">' + esc(CANAL[d.canal] || d.canal) + ' · ' + esc(d.fecha) + ' ' + esc(d.hora) + '</p>'
    + (conFlyer(d) ? pintaRevision(d.flyer_revision, esc) + (vista ? '' : '<p class="emp-dato"><button type="button" class="emp-enlace" data-emp-flyer>Ver flyer</button></p>')
      : d.flyer_estado === 'haciendo' ? '<p class="emp-dato" role="status">El flyer se está haciendo.</p>' : '<p class="emp-dato">Foto o video: ' + esc(d.idea_visual) + '</p>');
  if (p.tipo === 'campana') return '<p class="emp-texto">' + esc(d.ejemplo) + '</p><p class="emp-dato">Cada quien la recibe con su nombre · ' + cuantos(d.personas) + '</p>';
  if (p.tipo === 'estado') return '<p class="emp-texto">' + esc(d.texto) + '</p><p class="emp-dato">Para todos los clientes · <button type="button" class="emp-enlace" data-emp-flyer>Ver flyer</button></p>';
  if (p.tipo === 'marketplace') return '<p class="emp-texto">' + esc(d.descripcion) + '</p><p class="emp-dato">' + esc(d.nombre) + ' · RD$' + Number(d.precio).toLocaleString('es-DO') + ' · <button type="button" class="emp-enlace" data-emp-flyer>Ver flyer</button></p>';
  if (p.tipo === 'pausa') return '<p class="emp-dato">' + esc(d.campana) + ' · 7 días: ' + dinero(d.gasto, d.moneda) + ' y ' + Number(d.conversaciones) + (Number(d.conversaciones) === 1 ? ' conversación' : ' conversaciones') + '</p>';
  if (p.tipo === 'redes') return pintaRedes(d, esc);
  if (p.tipo === 'pieza') return pintaPieza(d, esc);
  if (p.tipo === 'colaboracion') return '<p class="emp-dato">Con ' + esc(seguidos((d.cuentas || []).map(c => '@' + String(c).replace(/^@/, '')))) + '</p><p class="emp-dato">Queda en el Planificador para que usted lo apruebe. No se publica.</p>';
  if (p.tipo === 'plantilla') return burbuja(d, esc) + '<p class="emp-dato">Meta la revisa. No le llega a ningún cliente.</p>';
  if (p.tipo === 'segmento') return '<p class="emp-dato">' + cuantos(d.personas) + ' con la etiqueta «' + esc(d.etiqueta) + '»</p>';
  if (p.tipo === 'atendidos') return pintaAtendidos(d, esc);
  if (p.tipo === 'cierre') return '<p class="emp-texto">' + esc(d.nota) + '</p><p class="emp-dato">' + (d.como === 'espera' && dia(d.regreso_at) ? 'Vuelve el ' + esc(dia(d.regreso_at)) + ', o antes si el cliente escribe · ' : 'Vuelve solo si el cliente escribe · ') + '<button type="button" class="emp-enlace" data-emp-chat="' + esc(d.conversacion) + '">Abrir chat</button></p>';
  if (!TIPOS[p.tipo]) return '';
  return (d.detalle ? '<p class="emp-texto">' + esc(d.detalle) + '</p>' : '') + '<p class="emp-dato">Para el ' + esc(d.fecha) + '</p>';
}

// Lo que se manda con el sí: el texto corregido de un mensaje, o qué flyer se estaba viendo. Si cambió, el servidor no lo aprueba.
// Sale de la tarjeta pintada, no de los datos: pueden haberse renovado sin repintarla.
export const loVisto = (p, texto, { flyer, visto } = {}) => p.tipo === 'mensaje' ? { texto } : p.tipo === 'publicacion' && flyer ? { flyer, ...(visto ? { visto } : {}) } : {};
// Lo que hace el botón de aprobar. Un tipo que esta versión no conoce se enseña, pero no se puede aprobar a ciegas.
// Lo que contestó el servidor al aprobar: puede no estar hecho todavía.
export const resultadoDe = (r, id) => r?.propuestas?.find(x => x.id === id)?.resultado || 'Mire abajo cómo va.';
export const avisoSin = (r, cuerpo) => cuerpo.operation === 'decide' && cuerpo.aprobar && dudoso(r) ? ['Sin confirmación', 'No llegó la respuesta. Mire cómo quedó antes de repetir.'] : ['No se pudo completar', r?.error || 'Sin respuesta del servidor.'];
export const quePasa = p => p.tipo === 'pieza' ? ACCION_PIEZA.get(p.datos.accion) || '' : p.tipo === 'cierre' && p.datos.como === 'espera' ? 'Poner en espera' : p.tipo === 'publicacion' && conFlyer(p.datos) ? 'Aprobar flyer' : TIPOS[p.tipo]?.aprobar || '';
// «Aprobar» una publicación solo hace el flyer: se dice junto al botón.
const notaAprobar = p => p.tipo === 'publicacion' && conFlyer(p.datos) ? '<p class="emp-dato">' + (p.datos.canal === 'whatsapp_estado' ? 'Aprobar no publica y no sale solo: a su hora, pulse «Publicar ahora».' : 'Aprobar no publica ahora.') + '</p>' : p.tipo === 'publicacion' ? '<p class="emp-dato">Aprobar no publica. Después verá el flyer en ' + (p.datos.canal === 'whatsapp_estado' ? 'Estados' : 'el Planificador') + ' para aprobarlo y publicarlo.</p>' : '';
// `vista`: la imagen ya está a la vista al lado, así que no hace falta el botón para verla.
export function pintaTarjeta(p, esc, vista = false) {
  return '<article class="emp-tarjeta" data-emp-id="' + esc(p.id) + '"' + (p.tipo === 'publicacion' && conFlyer(p.datos) ? ' data-flyer="' + esc(p.datos.flyer_pieza) + '" data-visto="' + esc(p.datos.flyer_visto || '') + '"' : '') + '><h3>' + esc(p.titulo) + '</h3>' + (p.motivo ? '<p class="emp-motivo">' + esc(p.motivo) + '</p>' : '') + detalle(p, esc, vista)
    + '<footer><button type="button" class="btn-linea" data-emp-decide="no">Descartar</button>' + (quePasa(p) ? '<button type="button" class="btn-solido" data-emp-decide="si">' + quePasa(p) + '</button>' : '<span class="emp-dato">Actualice la página para aprobarla</span>') + '</footer>' + notaAprobar(p) + '</article>';
}
// Lo que sale hacia clientes o cambia un anuncio se confirma una vez más, con el texto exacto.
export async function confirmaPropuesta(p, texto, datos, { avisa, confirma }) {
  if (p.tipo === 'mensaje') {
    if (!texto) { avisa('Falta el mensaje', 'Escriba el texto antes de enviarlo.'); return false; }
    return confirma('Se enviará por ' + LINEA[p.datos.linea] + ':\n\n' + texto, { si:'Enviar' });
  }
  if (p.tipo === 'campana') return confirma('Se enviará a ' + cuantos(p.datos.personas) + ', hasta ' + datos.campanaDia + ' al día:\n\n' + p.datos.ejemplo, { si:'Iniciar' });
  if (p.tipo === 'estado') return confirma('El Estado saldrá para todos los clientes:\n\n' + p.datos.texto, { si:'Publicar' });
  if (p.tipo === 'marketplace') return confirma('Se publicará en Marketplace:\n\n' + p.datos.titulo + ' · RD$' + Number(p.datos.precio).toLocaleString('es-DO'), { si:'Publicar' });
  if (p.tipo === 'redes') {
    const d = p.datos, redes = enQueRedes(d);
    if (!redes) { avisa('Falta dónde publicar', 'Esta propuesta no trae ninguna red. Descártela y pídala de nuevo.'); return false; }
    return confirma('Se publica en ' + redes + ', a la vista de todos.\n\n' + dondeSale(d) + ' · ' + cuantasFotos(fotosDe(d).length) + (d.texto ? '\n\n' + d.texto : ''), { si:'Publicar' });
  }
  if (p.tipo === 'pieza' && p.datos.accion === 'publicar') {
    const d = p.datos;
    const cuando = cuandoSale(d);
    return confirma('Se publica ahora en ' + (CANAL[d.canal] || d.canal) + ', a la vista de todos.\n\n«' + (d.titular?.l1 || d.titular || p.titulo) + '»' + (cuando ? ' · ' + cuando : '') + '\n\n' + (FORMATO[d.formato] || d.formato) + (d.texto ? '\n\n' + d.texto : ''), { si:'Publicar' });
  }
  if (p.tipo === 'pausa') return confirma('Se pausará en Meta:\n\n' + p.titulo, { si:'Pausar' });
  return true;
}
export async function traeFlyer(boton, { llama, avisa }) {
  boton.disabled = true;
  const r = await llama({ action:'crmEmpleado', operation:'flyer', id: boton.closest('[data-emp-id]').dataset.empId });
  if (!r?.ok) { boton.disabled = false; return avisa('No se pudo ver el flyer', r?.error || 'Sin respuesta del servidor.'); }
  const img = document.createElement('img');
  Object.assign(img, { className:'emp-flyer', alt:'Imagen de la propuesta', src: r.imagen });
  boton.closest('p').before(img); boton.remove();
}
// «Ya los atendí» se puede deshacer mientras nadie haya cambiado esos chats; el servidor lo dice.
export const pintaDeshacer = (p, esc) => p.tipo === 'atendidos' && p.estado === 'hecha' && p.datos?.se_puede_deshacer === true
  ? '<button type="button" class="btn-linea" data-emp-deshace="' + esc(p.id) + '" aria-label="Deshacer: ' + esc(p.titulo) + '">Deshacer</button>' : '';
const avanceDe = a => a.enviados + ' de ' + a.total + ' enviados' + (a.omitidos ? ' · ' + a.omitidos + ' sin enviar' : '') + (a.faltan ? ' · faltan ' + a.faltan : '');
function pintaHecha(p, esc) {
  const a = p.datos.avance;
  return '<li class="emp-hecha"><b>' + esc(p.titulo) + '</b><span>' + (p.solo ? '<i class="chip medio">decidió solo</i> ' : '') + esc(a ? avanceDe(a) : p.resultado || 'Haciéndose…') + '</span><time>' + esc(cuando(p.decidida_at)) + '</time>'
    + (a?.faltan ? '<button type="button" class="btn-linea" data-emp-detiene="' + esc(p.id) + '">Detener</button>' : '') + pintaDeshacer(p, esc) + '</li>';
}
// El interruptor sale cuando el servidor lo ofrece (`puedeLibre`): uno anterior, o solo con la IA gratuita, sigue pidiendo permiso siempre.
export function pintaLibre(datos) {
  if (!datos.puedeLibre) return '';
  return '<label class="emp-libre"><span><b>Trabajar sin pedir permiso</b><small>' + (datos.libre ? 'Encendido. Abajo elige qué decide solo.' : 'Apagado: todo espera su aprobación.') + '</small></span>'
    + '<input type="checkbox" role="switch" class="emp-sw" data-emp-libre' + (datos.libre ? ' checked' : '') + '></label>';
}
function pintaAutonomia(datos, esc) {
  return '<section class="bot-linea emp-grupo emp-autonomia"><header><div><h2>Qué puede decidir solo</h2></div></header>' + pintaLibre(datos) + '<ul>'
    // Las plantillas se nombran cuando el servidor ya propuso alguna: uno anterior no las prepara.
    + Object.entries(TIPOS).filter(([tipo]) => tipo !== 'plantilla' || (datos.propuestas || []).some(p => p.tipo === tipo)).map(([tipo, info]) => info.siempre || datos.pideSiempre ? '<li><div><b>' + info.grupo + '</b><span>' + (info.siempre || info.solo.replace(/^\S+/, v => EN_PRESENTE[v] || v)) + '</span></div><i class="chip medio">siempre pide permiso</i></li>' : '<li><div><b>' + info.grupo + '</b><span>' + info.solo + ' Máximo ' + (tipo === 'campana' ? datos.campanaDia + ' mensajes' : Number(datos.soloDia[tipo])) + ' al día.</span></div>'
      + '<div class="segmento" role="group" aria-label="' + info.grupo + '">' + [[false, 'Pide permiso'], [true, 'Decide solo']].map(([solo, nombre]) => '<button type="button" data-emp-solo="' + tipo + '" data-emp-valor="' + solo + '" aria-pressed="' + (datos.solo[tipo] === solo) + '"' + (datos.solo[tipo] === solo ? ' class="on"' : '') + '>' + nombre + '</button>').join('') + '</div></li>').join('')
    + '</ul><form data-emp-indicaciones><label for="emp-indicaciones"><b>Indicaciones fijas</b></label><textarea id="emp-indicaciones" name="indicaciones" rows="3" maxlength="' + LARGO_INDICACIONES + '" placeholder="Ej.: publique todos los días un producto en Marketplace y un Estado; escriba primero a quienes piden XV años">' + esc(datos.indicaciones) + '</textarea>'
    + '<div class="emp-pie"><span class="emp-dato">Las lee en cada turno.</span><button class="btn-linea">Guardar indicaciones</button></div></form></section>';
}

// Por qué no puede trabajar ahora, o cadena vacía. Solo se avisa: hay encargos que el servidor resuelve sin modelo ni saldo («ya los atendí»), y él dice si no puede.
export function impide(datos) {
  if (!datos) return '';
  if (!datos.conClaude) return 'Falta la clave de Claude: todavía no puede trabajar.';
  // Al llegar al tope sigue con la IA gratuita si el servidor la tiene; el aviso lo dice.
  return datos.usdMes >= datos.topeUsd && !datos.sigueGratis ? 'Llegó al tope de créditos del mes.' : '';
}
export function pintaEmpleado(datos, esc) {
  const turno = datos.turnos[0], abiertas = datos.propuestas.filter(p => p.estado === 'propuesta'), hechas = datos.propuestas.filter(p => p.estado !== 'propuesta');
  const parado = datos.trabajando, aviso = impide(datos) || datos.aviso || '';
  const informe = datos.trabajando ? '<p role="status"><span class="cargando"></span> Está revisando el CRM. Puede tardar varios minutos.</p>'
    : turno ? '<p class="emp-informe">' + esc(turno.informe) + '</p><p class="emp-dato">' + (turno.estado === 'fallido' ? 'Turno incompleto · ' : '') + esc(cuando(turno.fin || turno.inicio)) + ' · ' + dolares(turno.usd) + '</p>'
    : '<p class="bot-vacio">Todavía no ha trabajado ningún turno.</p>';
  const grupos = Object.entries(TIPOS).map(([tipo, info]) => {
    const lista = abiertas.filter(p => p.tipo === tipo);
    return lista.length ? '<section class="emp-grupo"><h2>' + info.grupo + ' · ' + lista.length + '</h2><div class="emp-tarjetas">' + lista.map(p => pintaTarjeta(p, esc)).join('') + '</div></section>' : '';
  }).join('') + abiertas.filter(p => !TIPOS[p.tipo]).map(p => '<section class="emp-grupo">' + pintaTarjeta(p, esc) + '</section>').join('');
  return '<div class="bot-lineas"><section class="bot-linea"><header><div><h2>Último turno</h2></div></header>' + informe + '</section>'
    + '<section class="bot-linea"><header><div><h2>Darle un encargo</h2></div></header><form data-emp-encargo><textarea name="encargo" rows="3" maxlength="' + LARGO_ENCARGO + '" aria-label="Encargo" placeholder="Ej.: busque a quienes preguntaron por XV años y no reservaron"' + (parado ? ' disabled' : '') + '></textarea>'
    + '<div class="emp-pie"><label class="emp-diario"><input type="checkbox" data-emp-activo' + (datos.activo ? ' checked' : '') + '> Turno diario, de lunes a sábado a las 8:30</label><button class="btn-solido"' + (parado ? ' disabled' : '') + '>Ponerlo a trabajar</button></div></form>'
    + (aviso ? '<p class="bot-aviso">' + esc(aviso) + '</p>' : '') + '<p>Claude este mes: <b>' + dolares(datos.usdMes) + '</b> de ' + dolares(datos.topeUsd) + '</p></section></div>'
    + (grupos || '<section class="bot-lista emp-grupo"><h2>Por aprobar</h2><p class="bot-vacio">No hay propuestas pendientes.</p></section>')
    + (hechas.length ? '<section class="bot-lista emp-grupo"><h2>Hechas</h2><ul>' + hechas.map(p => pintaHecha(p, esc)).join('') + '</ul></section>' : '')
    + pintaAutonomia(datos, esc);
}

export function createEmpleado({ esc, llama, avisa, confirma, abreChat, visible, sinPermiso, alCambiar = () => {} }) {
  let raiz = null, datos = null, turno = 0, ocupado = false;
  // Lo que se está escribiendo no se pierde cuando la pantalla se actualiza sola.
  function pinta() {
    const textos = new Map([...raiz.querySelectorAll('[data-emp-id]')].map(t => [t.dataset.empId, t.querySelector('[data-emp-texto]')]).filter(([, t]) => t && t.value !== t.defaultValue).map(([id, t]) => [id, t.value]));
    const encargo = raiz.querySelector('[name=encargo]')?.value || '', previas = raiz.querySelector('[name=indicaciones]'), indicaciones = previas && previas.value !== previas.defaultValue ? previas.value : null;
    raiz.innerHTML = pintaEmpleado(datos, esc);
    raiz.querySelectorAll('[data-emp-id]').forEach(t => { if (textos.has(t.dataset.empId)) t.querySelector('[data-emp-texto]').value = textos.get(t.dataset.empId); });
    raiz.querySelector('[name=encargo]').value = encargo;
    if (indicaciones !== null) raiz.querySelector('[name=indicaciones]').value = indicaciones;
  }
  async function pide(cuerpo, hecho) {
    if (ocupado) return;
    ocupado = true; turno++;
    raiz.querySelectorAll('button,input').forEach(b => { b.disabled = true; });
    const r = await llama({ action:'crmEmpleado', ...cuerpo });
    ocupado = false;
    if (r?.ok) { datos = r; alCambiar(r); if (cuerpo.operation === 'trabaja') raiz.querySelector('[name=encargo]').value = ''; if (cuerpo.operation === 'indicaciones') raiz.querySelector('[name=indicaciones]').value = raiz.querySelector('[name=indicaciones]').defaultValue; pinta(); avisa(...(typeof hecho === 'function' ? ['Aprobado', hecho(r)] : ['Listo', hecho])); return; }
    await carga(); avisa(...avisoSin(r, cuerpo));
  }
  async function carga() {
    if (ocupado) return;
    const mio = ++turno, r = await llama({ action:'crmEmpleado', operation:'status' });
    if (mio !== turno) return;
    if (r?.ok) { datos = r; alCambiar(r); if (!raiz.contains(document.activeElement) || document.activeElement.tagName !== 'TEXTAREA') pinta(); return; }
    if (r?.status === 403) return sinPermiso();
    if (datos) return pinta();
    raiz.innerHTML = '<div class="bot-vacio" role="alert"><p>No se pudo consultar al empleado digital. ' + esc(r?.error || 'Sin respuesta del servidor.') + '</p><button type="button" class="btn-linea" data-emp-reintenta>Reintentar</button></div>';
  }
  async function decide(boton) {
    const tarjeta = boton.closest('[data-emp-id]'), id = tarjeta.dataset.empId, p = datos.propuestas.find(x => x.id === id), aprobar = boton.dataset.empDecide === 'si';
    if (!aprobar) return pide({ operation:'decide', id, aprobar }, 'Propuesta descartada.');
    const texto = tarjeta.querySelector('[data-emp-texto]')?.value.trim();
    if (!await confirmaPropuesta(p, texto, datos, { avisa, confirma })) return;
    return pide({ operation:'decide', id, aprobar, ...loVisto(p, texto, tarjeta.dataset) }, r => resultadoDe(r, id));
  }
  async function autonomia(tipo, solo) {
    if (datos.solo[tipo] === solo) return;
    const info = TIPOS[tipo];
    if (solo && A_LA_CALLE.has(tipo) && !await confirma(info.grupo + ': ' + info.solo + '\n\nNo le pedirá permiso antes. ¿Dejar que decida solo?', { si:'Decide solo' })) return;
    return pide({ operation:'solo', tipo, solo }, info.grupo + (solo ? ': decide solo.' : ': pide permiso.'));
  }
  // Encender deja solo lo que no sale del CRM; lo que llega a clientes se pasa a «Decide solo» uno por uno.
  async function libre(si) {
    const entrada = seguidos((datos.libreDeEntrada || []).map(t => TIPOS[t]?.grupo.toLowerCase()).filter(Boolean));
    if (si && !await confirma('Hará sin preguntarle: ' + entrada + '.\n\nMensajes, campañas, Estados y Marketplace siguen pidiendo permiso hasta que usted los cambie abajo.', { si:'Encender' })) return pinta();
    return pide({ operation:'solo', tipo:'todo', solo:si }, si ? 'Ya no pide permiso para: ' + entrada + '.' : 'Lo nuevo vuelve a pedirle permiso. Una campaña que ya empezó sigue hasta que toque «Detener».');
  }
  return {
    carga,
    monta(nodo) {
      raiz = nodo;
      raiz.addEventListener('click', ev => {
        const b = ev.target.closest('button');
        if (!b) return;
        if (b.dataset.empChat) return abreChat(b.dataset.empChat);
        if ('empFlyer' in b.dataset) return void traeFlyer(b, { llama, avisa });
        if (b.dataset.empSolo) return void autonomia(b.dataset.empSolo, b.dataset.empValor === 'true');
        if (b.dataset.empDetiene) return void pide({ operation:'detiene', id: b.dataset.empDetiene }, 'Campaña detenida.');
        if (b.dataset.empDeshace) return void pide({ operation:'deshace', id: b.dataset.empDeshace }, 'Esos chats volvieron a como estaban.');
        if (b.dataset.empDecide) return void decide(b);
        if ('empReintenta' in b.dataset) void carga();
      });
      raiz.addEventListener('change', ev => {
        if ('empLibre' in ev.target.dataset) return void libre(ev.target.checked);
        if ('empActivo' in ev.target.dataset) void pide({ operation:'activo', activo: ev.target.checked }, ev.target.checked ? 'Trabajará cada mañana.' : 'Ya no hará turnos solo.');
      });
      raiz.addEventListener('submit', ev => { ev.preventDefault(); if ('empIndicaciones' in ev.target.dataset) return void pide({ operation:'indicaciones', texto: ev.target.indicaciones.value.trim() }, 'Indicaciones guardadas.'); void pide({ operation:'trabaja', encargo: ev.target.encargo.value.trim() }, 'Ya está trabajando.'); });
      setInterval(() => { if (visible() && datos) void carga(); }, 30_000);
    },
  };
}
