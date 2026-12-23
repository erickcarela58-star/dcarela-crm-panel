// Los textos que una persona manda por WhatsApp Web: cada uno se sigue por separado, así uno que tarda no impide escribir el siguiente.
// El identificador nace con el mensaje y el servidor lo guarda una sola vez: preguntar por él nunca lo manda dos veces, y nada dudoso se repite solo.
// Lo que consta que no salió lo intenta otra vez el servidor, con ese mismo identificador (reintentos-chat.mjs).
import { MOTIVOS_SERVIDOR, RETIRADOS, botonesReintento, textoReintento } from './reintentos-chat.mjs?v=567';

/** El servidor deja vencer un texto a los cinco minutos; aquí solo se dice hasta cuándo puede salir. */
export const VENCE_TEXTO_MS = 5 * 60000;
const RECIEN_PEDIDO_MS = 15000, OLVIDA_ENVIADO_MS = 10 * 60000, ESPERA_TURNO_MS = 10000, POR_RONDA = 6;
const EN_CURSO = new Set(['cola', 'saliendo', 'comprobando']);

const MOTIVOS = {
  expired: 'WhatsApp Web no respondió a tiempo.',
  canceled: 'Cambió la conversación antes de que saliera.',
  sin_registro: 'El servidor no lo recibió.',
  sin_servidor: 'El servidor no está disponible.',
};

/** Qué sigue según lo que contestó el servidor. */
export function trasRespuesta(envio, r){
  const reintento = r.status === 'queued' && r.reintento || null;
  if (r.status === 'submitted') return { ...envio, estado:'enviado', wamid:r.wamid || '', motivo:'', reintento };
  if (r.status === 'review') return { ...envio, estado:'dudoso', reintento };
  if (['expired', 'canceled'].includes(r.status)) return RETIRADOS.has(r.reason) ? { ...envio, estado:'retirado', reintento }
    : { ...envio, estado:'no_salio', motivo:MOTIVOS_SERVIDOR[r.reason] || MOTIVOS[r.status], mismoId:false, enServidor:true, reintento };
  return { ...envio, estado:r.status === 'sending' ? 'saliendo' : 'cola', sinLinea:r.linea === false, sinRed:false, motivo:'', reintento };
}

export function creaEnvios({ almacen, clave, llama, sinServidor = () => false, enLinea = () => true, nuevoId = () => crypto.randomUUID(),
  ahora = Date.now, pausa = setTimeout, cambia = () => {}, termina = () => {} }){
  let envios = lee(), reloj = 0, prisa = true;
  const turnos = new Map(), pidiendo = new Set();

  function lee(){
    try {
      const v = JSON.parse(almacen.getItem(clave) || '[]');
      // Al recargar no se sabe en qué quedó cada uno: se pregunta, no se manda.
      return (Array.isArray(v) ? v : []).filter(e => e?.id && e.conv && typeof e.text === 'string')
        .map(e => ['dudoso', 'no_salio'].includes(e.estado) || e.sinRed ? e : { ...e, estado:'comprobando' });
    } catch { return []; }
  }
  function guarda(){
    const quedan = envios.filter(e => e.estado !== 'enviado');
    try { if (quedan.length) almacen.setItem(clave, JSON.stringify(quedan)); else almacen.removeItem(clave); } catch { /* sin almacenamiento siguen en memoria */ }
  }
  const busca = id => envios.find(e => e.id === id);
  function pon(id, nuevo){
    const antes = busca(id); if (!antes) return;
    if (nuevo.estado === 'retirado') return void quita(id);
    envios = envios.map(e => e.id === id ? nuevo : e);
    guarda();
    if (JSON.stringify(antes) === JSON.stringify(nuevo)) return;
    cambia(nuevo.conv);
    if (antes.estado !== nuevo.estado && ['no_salio', 'dudoso', 'enviado'].includes(nuevo.estado)) termina(nuevo);
  }
  function quita(id){ const e = busca(id); envios = envios.filter(x => x.id !== id); guarda(); if (e) cambia(e.conv); return e; }

  async function pide(id){
    const e = busca(id); if (!e) return;
    if (!enLinea()) return pon(id, { ...e, estado:'cola', sinRed:true });
    // Desde aquí ya se pidió de verdad: volver la red no lo pide otra vez.
    // Los cinco minutos del servidor cuentan desde que lo recibe: la hora que se enseña, también.
    pon(id, { ...e, estado:'pidiendo', sinRed:false, ...(e.sinRed ? { at:new Date(ahora()).toISOString() } : {}) }); pidiendo.add(id);
    let r;
    try { r = await llama({ action:'send', request_id:id, conversation_id:e.conv, text:e.text, ...(e.cita?.id ? { reply_to:e.cita.id } : {}) }); }
    catch (error) { r = { ok:false, red:true, error:error?.message }; }
    finally { pidiendo.delete(id); }
    const ya = busca(id); if (!ya) return;
    if (r.ok) pon(id, trasRespuesta(ya, r));
    else if (sinServidor(r)) pon(id, { ...ya, estado:'no_salio', motivo:MOTIVOS.sin_servidor, rechazado:true, mismoId:true });
    else if (Number(r.status) >= 400 && Number(r.status) < 500) pon(id, { ...ya, estado:'no_salio', motivo:r.error || 'No se pudo guardar el mensaje.', rechazado:true, mismoId:false });
    else pon(id, { ...ya, estado:'comprobando' });
    sigue();
  }
  /** En un mismo chat se piden en orden, sin que uno atascado frene al siguiente más de unos segundos. */
  function enTurno(conv, tarea, tope = ESPERA_TURNO_MS){
    const previo = turnos.get(conv) || Promise.resolve();
    const hecho = previo.then(tarea).catch(() => {});
    turnos.set(conv, Promise.race([hecho, new Promise(s => pausa(s, tope))]));
    return hecho;
  }
  const edad = e => ahora() - Date.parse(e.at);
  const vigila = () => envios.filter(e => !pidiendo.has(e.id) && !e.sinRed && (EN_CURSO.has(e.estado) || e.estado === 'dudoso' && edad(e) < OLVIDA_ENVIADO_MS));
  function sigue(){
    if (reloj) return;
    const lista = vigila(); if (!lista.length) return;
    // Lo que quedó de antes de recargar se pregunta enseguida, tenga la edad que tenga.
    const joven = prisa ? 0 : Math.min(...lista.map(edad)); prisa = false;
    reloj = pausa(async () => { reloj = 0; try { await ronda(); } finally { sigue(); } }, joven < 10000 ? 1250 : joven < 120000 ? 3000 : 10000);
  }
  async function ronda(){ for (const e of vigila().slice(0, POR_RONDA)) await comprueba(e.id); }
  async function comprueba(id){
    let r;
    try { r = await llama({ action:'status', request_id:id }); } catch { return null; }
    const e = busca(id); if (!e) return null;
    if (r.ok) { const n = trasRespuesta(e, r); pon(id, n); return n; }
    // Recién pedido, la petición todavía puede estar en camino.
    if (Number(r.status) === 404 && e.estado !== 'dudoso' && edad(e) > RECIEN_PEDIDO_MS) pon(id, { ...e, estado:'no_salio', motivo:MOTIVOS.sin_registro, mismoId:true });
    // Sin permiso para preguntar no habrá respuesta: no se deja «comprobando» para siempre.
    if ([401, 403].includes(Number(r.status)) && EN_CURSO.has(e.estado) && edad(e) > 2 * 60000) pon(id, { ...e, estado:'dudoso' });
    return busca(id);
  }

  return {
    envia({ conv, text, cita = null }){
      const e = { id:nuevoId(), conv:String(conv), text, cita, at:new Date(ahora()).toISOString(), estado:'pidiendo' };
      envios = [...envios.filter(x => x.estado !== 'enviado' || edad(x) < OLVIDA_ENVIADO_MS), e]; guarda(); cambia(e.conv);
      return enTurno(e.conv, () => pide(e.id));
    },
    /** Una pulsación de la persona. Si el servidor nunca lo recibió se usa el mismo identificador: aunque llegara tarde, sale uno solo. */
    repite(id){
      const e = busca(id); if (e?.estado !== 'no_salio') return;
      const otro = { ...e, id:e.mismoId ? e.id : nuevoId(), at:new Date(ahora()).toISOString(), estado:'pidiendo', motivo:'', rechazado:false, enServidor:false, reintento:null };
      envios = envios.map(x => x.id === id ? otro : x); guarda(); cambia(e.conv);
      return enTurno(e.conv, () => pide(otro.id));
    },
    /** Lo que se escribió sin internet no llegó a pedirse: al volver la red sale, si no han pasado sus cinco minutos. */
    vuelveLaRed(){
      for (const e of envios.filter(x => x.sinRed && x.estado === 'cola')) {
        if (edad(e) < VENCE_TEXTO_MS) void enTurno(e.conv, () => pide(e.id));
        else pon(e.id, { ...e, sinRed:false, estado:'no_salio', motivo:'No hubo internet a tiempo.', mismoId:true });
      }
      sigue();
    },
    adopta({ id, conv, text }){
      if (!id || busca(id)) return;
      envios = [...envios, { id, conv:String(conv), text:text || '', cita:null, at:new Date(0).toISOString(), estado:'comprobando' }]; prisa = true; guarda();
    },
    detras: (conv, promesa) => void enTurno(conv, () => promesa, 15 * 60000),
    comprueba, quita, sigue,
    de: conv => envios.filter(e => e.conv === String(conv)),
    uno: busca,
  };
}

const boton = (accion, id, texto) => '<button type="button" data-envio="' + accion + '" data-envio-id="' + id + '">' + texto + '</button>';
/** Lo que se lee dentro del globo mientras el mensaje no ha salido. */
export function pieEnvio(e, esc, { hora = ms => new Date(ms).toLocaleTimeString('es-DO', { hour:'numeric', minute:'2-digit' }), ahora = Date.now() } = {}){
  // La hora ya termina en punto («4:35 p. m.»): no se le pone otro.
  const limite = ms => esc(hora(Date.parse(e.at) + ms).replace(/\.$/, '')) + '.';
  const id = esc(e.id), de = e.de ? esc(e.de) + ' ' : '', caja = (html, clase = '') => '<div class="enespera' + clase + '">' + html + '</div>';
  if (e.estado === 'no_salio') return caja('<span>' + de + 'No salió. ' + esc(e.motivo || '') + '</span>' + boton('repite', id, 'Enviar otra vez') + boton('quita', id, 'Quitar'), ' fallo');
  if (e.estado === 'dudoso') return caja('<span>' + de + 'No se sabe si salió. Mire el chat en su teléfono antes de repetirlo.</span>' + boton('comprueba', id, 'Ya lo miré'), ' fallo');
  if (e.reintento) return caja('<span>' + de + esc(textoReintento(e.reintento, { hora, ahora })) + '</span>' + botonesReintento(e.reintento, id));
  if (e.sinRed) return caja('<span><b>En cola.</b> No hay internet: sale solo si vuelve antes de las ' + limite(VENCE_TEXTO_MS) + '</span>');
  if (e.estado === 'cola' && e.sinLinea) return caja('<span><b>En cola.</b> WhatsApp Web no responde: sale solo si vuelve antes de las ' + limite(e.vence || VENCE_TEXTO_MS) + '</span>');
  if (e.estado === 'comprobando') return caja('<span>Comprobando si el servidor lo recibió…</span>');
  if (['cola', 'pidiendo'].includes(e.estado) && ahora - Date.parse(e.at) > 8000) return caja('<span>' + de + '<b>En cola.</b> Sale en cuanto le toque.</span>');
  return de ? caja('<span>' + de + '</span>') : '';
}
/** El globo de un envío, con la misma forma que un mensaje del hilo. */
export const globoDeEnvio = e => ({ _enviando:true, envio:e, id:'envio:' + e.id, request_id:e.id, conversation_id:e.conv, direction:'out', sender:'agent', msg_type:'text',
  // De un archivo que espera solo se tiene la miniatura: se enseña esa o su nombre, sin pedir nada.
  ...(e.media?.tipo === 'image' && e.media.thumb ? { msg_type:'image', media_url:e.media.thumb, media_mime:'image/jpeg' } : {}),
  body:e.media && !(e.media.tipo === 'image' && e.media.thumb) ? [e.media.nombre + (e.media.filename ? ': ' + e.media.filename : ''), e.text].filter(Boolean).join('\n') : e.text, created_at:e.at.startsWith('1970') ? new Date().toISOString() : e.at, wamid:e.wamid || undefined,
  delivery_status:{ enviado:'sent', dudoso:'review', no_salio:'failed' }[e.estado] || 'enviando',
  ...(e.cita?.wamid ? { metadata:{ responde_a:{ wamid:e.cita.wamid, texto:e.cita.texto, mio:e.cita.mio, tipo:e.cita.tipo } } } : {}) });
export const citaParaEnvio = c => c?.id ? { id:c.id, wamid:c.wamid || '', texto:String(c.body || c.media_filename || '').slice(0, 300), mio:c.direction === 'out', tipo:c.msg_type || 'text' } : null;
