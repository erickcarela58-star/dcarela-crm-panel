// Empleado digital. «Trabajo» son sus propuestas (empleado-view); «Atención» es el bot: una tarjeta por
// línea, quién espera a una persona y qué contestó.
import { createEmpleado } from './empleado-view.mjs?v=579';
import { createSesiones } from './sesiones-trabajo-view.mjs?v=588';
const LINEAS = Object.freeze({
  oficial: { titulo:'WhatsApp oficial', vive:'Vive en Cloudflare: atiende aunque las PC estén apagadas.' },
  web: { titulo:'WhatsApp Web', vive:'Necesita la PC SERVICIOS y la PC ERICK encendidas.' },
});
const MODOS = Object.freeze([['off','Apagado'],['prueba','Prueba'],['active','Encendido']]);
const CHIP = Object.freeze({ off:['mal','apagado'], prueba:['medio','solo su chat'], active:['ok','encendido'] });
const ENVIO = Object.freeze({
  sent:['ok','enviado'], submitted:['ok','enviado'], queued:['medio','en cola'], sending:['medio','saliendo'], nota:['medio','sin respuesta automática'],
  review:['medio','sin confirmar'], rejected:['mal','rechazado'], expired:['mal','no salió'], canceled:['mal','cancelado'],
});
// Lo que la atención por turnos habría hecho en sombra.
const HARIA = Object.freeze({ responder:'contestaría', persona:'pasaría a una persona', callar:'no contestaría' });
const QUIEN = Object.freeze({ bot:' el bot', agente:' el agente' });
const NUBE_AL_DIA_MS = 15 * 60_000;

const telefono = n => String(n || '').replace(/^1?(\d{3})(\d{3})(\d{4})$/, '$1-$2-$3');
const cuando = v => v ? new Date(v).toLocaleString('es-DO', { day:'numeric', month:'short', hour:'numeric', minute:'2-digit' }) : '';
const chip = ([clase, texto]) => '<i class="chip ' + clase + '">' + texto + '</i>';

function medidor(nombre, usado, tope, formato) {
  const parte = tope > 0 ? Math.min(100, Math.round(usado / tope * 100)) : 0;
  return '<div class="bot-medidor"><span>' + nombre + '</span><b>' + formato(usado) + ' de ' + formato(tope) + '</b>'
    + '<div role="img" aria-label="' + parte + ' % usado"><i class="' + (parte >= 90 ? 'alto' : '') + '" style="width:' + parte + '%"></i></div></div>';
}

// Por qué una línea no está contestando como dice su interruptor. Vacío si todo está en orden.
export function avisoDeLinea(clave, linea, datos, ahora = Date.now()) {
  if (linea.modo === 'off') return '';
  const sinClaude = 'Sin Claude: solo da respuestas fijas y pasa lo demás a una persona.';
  if (clave === 'web') return datos.conClaude ? '' : sinClaude;
  const nube = datos.nube;
  if (!nube) return 'Cloudflare todavía no ha confirmado el cambio.';
  if (nube.apagadoPorDueno) return 'Se apagó desde WhatsApp. Pulse el modo que quiera para reactivarlo.';
  if (nube.modo !== linea.modo) return 'Cloudflare todavía no ha aplicado el cambio.';
  if (!nube.combos) return 'Todavía no tiene precios: pasará esas consultas a una persona.';
  if (!nube.conClaude) return sinClaude;
  if (ahora - nube.visto > NUBE_AL_DIA_MS) return 'Último dato de Cloudflare: ' + cuando(nube.visto) + '.';
  return '';
}

export function pintaBot(datos, esperan, esc, ahora = Date.now()) {
  const dolares = n => 'US$' + Number(n || 0).toFixed(2), entero = n => String(Number(n || 0));
  const tarjeta = ([clave, info]) => {
    const linea = datos.lineas[clave], nube = clave === 'oficial' ? datos.nube : null;
    const aviso = avisoDeLinea(clave, linea, datos, ahora);
    return '<section class="bot-linea"><header><div><h2>' + info.titulo + '</h2><span>' + esc(telefono(linea.numero)) + '</span></div>' + chip(CHIP[linea.modo]) + '</header>'
      + '<div class="segmento" role="group" aria-label="Bot en ' + info.titulo + '">'
      + MODOS.map(([modo, nombre]) => '<button type="button" data-bot-linea="' + clave + '" data-bot-modo="' + modo + '" aria-pressed="' + (modo === linea.modo) + '"'
        + (modo === linea.modo ? ' class="on"' : '') + (datos.puedeCambiar ? '' : ' disabled') + '>' + nombre + '</button>').join('') + '</div>'
      + '<p>' + info.vive + '</p>' + (aviso ? '<p class="bot-aviso">' + esc(aviso) + '</p>' : '')
      + medidor('Claude este mes', nube?.usdMes ?? linea.usd, nube?.topeUsd ?? linea.topeUsd, dolares)
      + (nube ? medidor('Mensajes gratis de WhatsApp', nube.mensajesMes, nube.topeMensajes, entero) : '') + '</section>';
  };
  const filaEspera = c => '<li><button type="button" data-bot-chat="' + esc(c.id) + '"><b>' + esc(c.nombre) + '</b><span>' + esc(c.motivo) + '</span><time>' + esc(cuando(c.desde)) + '</time></button></li>';
  const filaHecha = a => '<li><button type="button"' + (a.conversation_id ? ' data-bot-chat="' + esc(a.conversation_id) + '"' : ' disabled') + '><b>' + esc(a.nombre || 'Contacto') + '</b>'
    + '<span>' + esc(a.texto || a.motivo) + '</span>' + chip(a.persona && a.estado === 'nota' ? ['medio', 'pasó a una persona'] : ENVIO[a.estado] || ['medio', esc(a.estado)])
    + '<time>' + esc(cuando(a.at)) + '</time></button></li>';
  const enSombra = Array.isArray(datos.sombra) ? datos.sombra : [], anota = Object.values(datos.lineas).some(l => l.relevo === 'sombra');
  const haria = s => Object.hasOwn(HARIA, s.accion) ? HARIA[s.accion] + (s.accion === 'responder' && QUIEN[s.quien] || '') : s.accion || 'sin decidir';
  const filaSombra = s => '<li><button type="button"' + (s.conversation_id ? ' data-bot-chat="' + esc(s.conversation_id) + '"' : ' disabled') + '><b>' + esc(s.nombre || 'Contacto') + '</b>'
    + '<span>' + esc([LINEAS[s.linea]?.titulo, s.motivo].filter(Boolean).join(' · ')) + '</span>' + (s.resumen ? '<span class="bot-diria">Resumen: ' + esc(s.resumen) + '</span>' : '') + (s.texto ? '<span class="bot-diria">Diría: ' + esc(s.texto) + '</span>' : '')
    + chip(['medio', esc(haria(s))]) + '<time>' + esc(cuando(s.at)) + '</time></button></li>';
  const lista = (titulo, filas, vacio) => '<section class="bot-lista"><h2>' + titulo + '</h2>' + (filas ? '<ul>' + filas + '</ul>' : '<p class="bot-vacio">' + vacio + '</p>') + '</section>';
  return '<p class="bot-regla">' + (datos.enHorario ? 'En horario de atención: si nadie contesta en 1 minuto, responde el bot.' : 'Fuera de horario: el bot responde a los pocos segundos.')
    + ' Pagos, reclamos, descuentos y citas pasan siempre a una persona.</p>'
    + '<div class="bot-lineas">' + Object.entries(LINEAS).map(tarjeta).join('') + '</div>'
    + '<div class="bot-listas">' + lista('Esperan a una persona' + (esperan.length ? ' · ' + esperan.length : ''), esperan.map(filaEspera).join(''), 'Nadie está esperando.')
    + lista('Qué hizo el bot', datos.actividad.map(filaHecha).join(''), 'Todavía no ha contestado ningún chat.')
    + (enSombra.length || anota ? lista('En sombra: lo que habría hecho, no se envió nada', enSombra.map(filaSombra).join(''), 'Todavía no ha anotado nada.') : '') + '</div>';
}

// Seguimiento automático: a quién se le va a escribir, por qué, y su propio interruptor.
export function pintaSeguimiento(seg, esc) {
  if (!seg?.ok) return '';
  // Encender exige que el servidor lo autorice y tenga abierto el envío real; apagar sigue como siempre.
  const cerrado = seg.puedeEncender !== true || seg.configurado === false;
  // Solo se dice «cerrado» cuando el servidor lo confirma: un servidor sin el cerrojo puede estar enviando todavía.
  const porQue = !cerrado ? '' : seg.configurado === false && !seg.activo ? 'En sombra: el envío real está cerrado.'
    : seg.puedeEncender === false ? 'Solo el dueño puede encenderlo.'
    : 'Este servidor aún no tiene el cerrojo de la sombra: encender queda bloqueado desde aquí.' + (seg.activo ? ' Figura encendido; se puede apagar.' : '');
  const boton = (operacion, nombre, on) => '<button type="button" data-seg="' + operacion + '" aria-pressed="' + on + '"' + (on ? ' class="on"' : '')
    + (seg.puedeCambiar && !(operacion === 'encender' && cerrado) ? '' : ' disabled') + '>' + nombre + '</button>';
  const fila = p => '<li><button type="button" data-bot-chat="' + esc(p.conversation_id) + '"><b>' + esc(p.nombre || 'Contacto') + '</b><span>' + esc(p.por_que) + '</span><time>'
    + esc(p.estado === 'manual' ? 'le toca a una persona' : cuando(p.cuando)) + '</time></button>'
    + '<button type="button" class="btn-linea" data-seg-cancela="' + esc(p.conversation_id) + '">Cancelar</button></li>';
  return '<section class="bot-lista"><h2>Seguimiento automático' + (seg.pendientes.length ? ' · ' + seg.pendientes.length : '') + '</h2>'
    + '<div class="segmento" role="group" aria-label="Seguimiento automático">' + boton('apagar', 'Apagado', !seg.activo) + boton('encender', 'Encendido', seg.activo) + '</div>'
    + '<p class="bot-vacio">' + (porQue || 'Obedece el modo de cada línea: en prueba solo escribe a su chat.') + '</p>'
    + (seg.pendientes.length ? '<ul>' + seg.pendientes.map(fila).join('') + '</ul>' : '<p class="bot-vacio">No hay ninguno programado.</p>') + '</section>';
}

export function createBotView({ hueco, esc, llama, avisa, confirma, esperan, abreChat, visible, alCambiar, irA, abreEditor, sesionesAparte = false }) {
  let raiz = null, datos = null, seg = null, turno = 0, parte = sesionesAparte ? 'atencion' : 'sesiones', conTrabajo = true, conSesiones = !sesionesAparte;
  const empleado = createEmpleado({ alCambiar, esc, llama, avisa, confirma, abreChat, visible: () => visible() && parte === 'trabajo', sinPermiso: () => { conTrabajo = false; muestra('atencion'); } });
  // Con un servidor que todavía no las tiene, la pestaña no sale y todo sigue como antes.
  const sesiones = createSesiones({ alCambiar, abreEditor, esc, llama, avisa, confirma, abreChat, irA, visible: () => visible() && parte === 'sesiones', sinServidor: () => { conSesiones = false; if (parte === 'sesiones') muestra('trabajo'); } });
  function muestra(cual) {
    parte = !conTrabajo ? 'atencion' : cual === 'sesiones' && !conSesiones ? 'trabajo' : cual;
    raiz.querySelector('[data-emp-partes]').hidden = !conTrabajo;
    raiz.querySelectorAll('[data-emp-parte]').forEach(b => { const on = b.dataset.empParte === parte; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    raiz.querySelector('[data-emp-parte="sesiones"]').hidden = !conSesiones;
    raiz.querySelector('[data-ses-cuerpo]').hidden = parte !== 'sesiones';
    raiz.querySelector('[data-emp-cuerpo]').hidden = parte !== 'trabajo';
    raiz.querySelector('[data-bot-cuerpo]').hidden = parte !== 'atencion';
    void (parte === 'sesiones' ? sesiones : parte === 'trabajo' ? empleado : { carga }).carga();
  }
  const pinta = () => { raiz.querySelector('[data-bot-cuerpo]').innerHTML = pintaBot(datos, esperan(), esc) + pintaSeguimiento(seg, esc); };
  async function carga() {
    const mio = ++turno, r = await llama({ action:'crmBot', operation:'status' });
    if (mio !== turno) return;
    if (r?.ok) { datos = r; pinta(); void cargaSeguimiento(mio); return; }
    if (datos) { pinta(); avisa('No se actualizó el bot', r?.error || 'Se muestra el último estado conocido.'); return; }
    raiz.querySelector('[data-bot-cuerpo]').innerHTML = '<div class="bot-vacio" role="alert"><p>No se pudo consultar el bot. ' + esc(r?.error || 'Sin respuesta del servidor.')
      + '</p><button type="button" class="btn-linea" data-bot-reintenta>Reintentar</button></div>';
  }
  // Con un servidor que todavía no lo tiene, la sección simplemente no sale.
  async function cargaSeguimiento(mio) {
    const r = await llama({ action:'crmSeguimiento', operation:'estado' });
    if (mio !== turno || !r?.ok) return;
    seg = r; pinta();
  }
  async function mandaSeguimiento(cuerpo, hecho) {
    const r = await llama({ action:'crmSeguimiento', ...cuerpo });
    if (r?.ok) { seg = r; pinta(); }
    avisa(r?.ok ? hecho : 'No se pudo cambiar', r?.ok ? 'Seguimiento automático.' : r?.error || 'Sin respuesta del servidor.');
  }
  async function cambia(linea, modo) {
    const reactiva = linea === 'oficial' && datos.nube?.apagadoPorDueno;
    if (modo === datos.lineas[linea].modo && !reactiva) return;
    if (modo === 'active' && !await confirma('El bot contestará a clientes reales por ' + LINEAS[linea].titulo + ' ' + telefono(datos.lineas[linea].numero) + '.\n\n¿Encenderlo?', { si:'Encender' })) return;
    raiz.querySelectorAll('[data-bot-modo]').forEach(b => { b.disabled = true; });
    const r = await llama({ action:'crmBot', operation:'set', linea, modo });
    await carga();
    avisa(r?.ok ? 'Cambio guardado' : 'No se pudo cambiar', r?.ok ? LINEAS[linea].titulo + ': ' + CHIP[modo][1] + '.' : r?.error || 'Sin respuesta del servidor.');
  }
  return function montaBot() {
    if (!raiz) {
      raiz = hueco('bot', '<div class="hoja bot-hoja"><h1>Bot y permisos</h1><div class="segmento emp-partes" data-emp-partes role="group" aria-label="Parte">'
        + '<button type="button" data-emp-parte="sesiones">Sesiones de trabajo</button><button type="button" data-emp-parte="trabajo">Propuestas y permisos</button><button type="button" data-emp-parte="atencion">Bot de WhatsApp</button></div>'
        + '<div data-ses-cuerpo></div><div data-emp-cuerpo hidden><p class="bajada"><span class="cargando"></span> Consultando…</p></div><div data-bot-cuerpo hidden><p class="bajada"><span class="cargando"></span> Consultando…</p></div></div>');
      sesiones.monta(raiz.querySelector('[data-ses-cuerpo]'));
      empleado.monta(raiz.querySelector('[data-emp-cuerpo]'));
      raiz.addEventListener('click', ev => {
        const boton = ev.target.closest('button');
        if (!boton) return;
        if (boton.dataset.empParte) return muestra(boton.dataset.empParte);
        if (boton.dataset.botChat) return abreChat(boton.dataset.botChat);
        if (boton.dataset.botModo) return void cambia(boton.dataset.botLinea, boton.dataset.botModo);
        if (boton.dataset.seg) return void mandaSeguimiento({ operation:boton.dataset.seg }, 'Cambio guardado');
        if (boton.dataset.segCancela) return void mandaSeguimiento({ operation:'cancelar', conversation_id:boton.dataset.segCancela }, 'Seguimiento cancelado');
        if ('botReintenta' in boton.dataset) void carga();
      });
      setInterval(() => { if (visible() && datos && parte === 'atencion') void carga(); }, 60_000);
    }
    muestra(parte);
  };
}
