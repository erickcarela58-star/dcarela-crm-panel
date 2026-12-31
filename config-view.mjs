// Configuración: filas, y solo ajustes que el servidor guarda y aplica. Los valores del negocio van por
// «crmAjustes»; el modo del bot por «crmBot»; los límites de WhatsApp Web por «bridgeLimits».
import { createClaveClaude } from './clave-claude-view.mjs?v=588';
import { createIaConectada } from './ia-conectada-view.mjs?v=584';
import { createEstudios } from './estudios-view.mjs?v=584';

const SECCIONES = Object.freeze([
  ['clave', 'Clave de la API de Claude'], ['atencion', 'Bot y horario'], ['automatico', 'Lo que hacen solos'], ['ia', 'IA conectada'], ['avisos', 'Avisos y sonidos'], ['chats', 'Chats y envíos'],
  ['equipo', 'Equipo'], ['ignorados', 'Contactos ignorados'], ['negocio', 'Negocio'],
]);
// Lo que se ve en la columna: siete apartados; uno puede juntar varias secciones.
export const APARTADOS = Object.freeze([
  ['clave', 'Clave de Claude', ['clave']], ['atencion', 'Bot y horario', ['atencion']], ['agentes', 'Agentes', ['automatico', 'ia']], ['avisos', 'Avisos y sonidos', ['avisos']],
  ['chats', 'Chats', ['chats', 'ignorados']], ['equipo', 'Equipo', ['equipo']], ['negocio', 'Negocio', ['negocio']],
]);
const DIAS = Object.freeze([['lv', 'Lunes a viernes'], ['sab', 'Sábados y feriados'], ['dom', 'Domingos']]);
const LINEAS = Object.freeze({ oficial:'WhatsApp oficial', web:'WhatsApp Web' });
const MODOS = Object.freeze([['off', 'Apagado'], ['prueba', 'Prueba'], ['active', 'Encendido']]);
const RELEVOS = Object.freeze([['off', 'Apagado'], ['sombra', 'En sombra'], ['active', 'Encendido']]);
const QUE_HACE_RELEVO = Object.freeze({
  off: 'Apagado no cambia cómo trabaja el bot.', sombra: 'Anota lo que haría y no envía nada.',
  active: 'El bot saluda, el agente con Claude sigue el hilo y lo delicado pasa a una persona.',
});
const CASI_NADA_USD = 0.01;
const LIMITES = Object.freeze([
  ['send_min_sec', 'Espera mínima entre envíos', 'segundos'], ['send_max_sec', 'Espera máxima entre envíos', 'segundos'],
  ['long_pause_every', 'Pausa larga cada', 'envíos'], ['long_pause_sec', 'Duración de la pausa larga', 'segundos'],
  ['daily_cap', 'Tope de envíos por día', 'mensajes'], ['resume_hour', 'Hora a la que se reanuda', '0 a 23'],
  ['quality_cutoff', 'Fallos seguidos que pausan la línea', 'de 1 a 20'], ['avatar_daily_cap', 'Fotos de perfil consultadas por día', '0 las apaga'],
]);

export function horaTexto(minutos) {
  const h = Math.floor(minutos / 60) % 24;
  return (h % 12 || 12) + ':' + String(minutos % 60).padStart(2, '0') + (h < 12 ? ' a. m.' : ' p. m.');
}
export function sinAcentos(texto) { return String(texto || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
// El horario nuevo tras tocar un control. null = cerrado; entre semana no se puede cerrar.
export function horarioCon(horario, dia, cambio) {
  if (cambio.abierto === false) return { ...horario, [dia]: null };
  const [abre, cierra] = horario[dia] || [480, 1020];
  return { ...horario, [dia]: [cambio.abre ?? abre, cambio.cierra ?? cierra] };
}

const creaFila = esc => (nombre, nota, control, extra = '') => '<div class="cf-fila' + extra + '"><div class="cf-que"><b>' + esc(nombre) + '</b>'
  + (nota ? '<span>' + esc(nota) + '</span>' : '') + '</div><div class="cf-control">' + control + '</div></div>';

/* Atención por turnos: el bot gratuito, el agente y la persona. Es aparte del modo de cada línea y sin dato se da por apagada. */
export function relevoDe(bot, linea) {
  const puesto = bot?.lineas?.[linea]?.relevo;
  return { puesto: Object.hasOwn(QUE_HACE_RELEVO, puesto) ? puesto : 'off', disponible: Object.hasOwn(QUE_HACE_RELEVO, puesto) };
}
// Un «bot apagar» por WhatsApp apaga la línea oficial sin cambiar el modo guardado.
const apagadaPorWhatsApp = (bot, linea) => linea === 'oficial' && bot.nube?.apagadoPorDueno === true;
function notaRelevo(bot, linea) {
  const { puesto, disponible } = relevoDe(bot, linea), modo = bot.lineas[linea].modo;
  if (!disponible) return 'El servidor todavía no la tiene instalada.';
  if (puesto === 'off') return QUE_HACE_RELEVO.off + (linea === 'oficial' && bot.nube?.relevo && bot.nube.relevo !== 'off' ? ' Cloudflare todavía no lo ha apagado.' : '');
  return QUE_HACE_RELEVO[puesto] + (apagadaPorWhatsApp(bot, linea) ? ' Ahora no hace nada: esta línea se apagó desde WhatsApp.' : modo === 'off' ? ' Ahora no hace nada: el bot de esta línea está apagado.' : modo === 'prueba' ? ' El bot está en prueba: solo atiende su chat.' : '')
    + (linea === 'oficial' && bot.nube?.relevo !== puesto ? ' Cloudflare todavía no ha aplicado el cambio.' : '');
}
export function preguntaRelevo(bot, linea) {
  return 'El bot y el agente con Claude contestarán a clientes reales por ' + LINEAS[linea] + '.'
    + (apagadaPorWhatsApp(bot, linea) ? ' Ahora esa línea se apagó desde WhatsApp: no harán nada hasta que la encienda en «Bot y permisos», «Bot de WhatsApp».'
      : bot.lineas[linea].modo === 'off' ? ' Ahora esa línea está apagada: no harán nada hasta que la encienda.' : '') + '\n\n¿Encender la atención por turnos?';
}
export function pintaRelevo(bot, esc) {
  return Object.entries(LINEAS).map(([linea, nombre]) => {
    const { puesto, disponible } = relevoDe(bot, linea);
    return creaFila(esc)('Atención por turnos en ' + nombre, notaRelevo(bot, linea), '<div class="segmento" role="group" aria-label="Atención por turnos en ' + nombre + '">'
      + RELEVOS.map(([valor, t]) => '<button type="button" data-relevo="' + valor + '" data-relevo-linea="' + linea + '" aria-pressed="' + (puesto === valor) + '"' + (puesto === valor ? ' class="on"' : '')
        + (bot.puedeCambiar && disponible ? '' : ' disabled') + '>' + t + '</button>').join('') + '</div>', ' cf-turnos');
  }).join('');
}
const dolares = n => 'US$' + (Number(n) || 0).toFixed(2);
function hoyDeLaBolsa(b, sinTotal) {
  const libre = Number(b.libre) || 0;
  if (libre < CASI_NADA_USD && sinTotal) return 'Se agotó el total del mes. Claude vuelve el día 1.';
  if (libre < CASI_NADA_USD) return b.vuelve === 'mes' ? 'Sin saldo para Claude hasta el día 1.' : 'Se acabó lo de hoy. Claude vuelve mañana.';
  const presta = libre > (Number(b.cupoHoy) || 0) - (Number(b.gastadoHoy) || 0) + CASI_NADA_USD;
  return 'Hoy gastó ' + dolares(b.gastadoHoy) + ' y puede gastar ' + dolares(libre) + ' más' + (presta ? ', contando lo que le prestan las demás.' : '.');
}
// El reparto lo fija el servidor: aquí solo se mira. `gasto`: null sin permiso o sin pedir, {error} si no se pudo leer.
export function pintaPresupuesto(gasto, esc) {
  if (!gasto) return '';
  const titulo = '<h3>Presupuesto de Claude por parte</h3>';
  if (!gasto.bolsas) return titulo + '<p class="cf-nota" role="status">' + esc(gasto.error || 'Sin respuesta del servidor.') + ' <button type="button" class="btn-linea" data-cf-gasto-otra>Reintentar</button></p>';
  const sinTotal = Number(gasto.topeUsd) > 0 && gasto.usdMes >= gasto.topeUsd - CASI_NADA_USD;
  const fila = creaFila(esc), mes = (usado, tope) => '<i>' + dolares(usado) + ' de ' + dolares(tope) + ' al mes</i>';
  return titulo + '<p class="cf-nota">Cada parte se reparte por día. Al acabarse, sigue la inteligencia gratuita o lo ve una persona.</p>'
    + Object.values(gasto.bolsas).map(b => fila(b.nombre, hoyDeLaBolsa(b, sinTotal), mes(b.gastadoMes, b.topeMes))).join('')
    + fila('Total', 'Todo lo que usa Claude, con un margen para lo que se pase.', mes(gasto.usdMes, gasto.topeUsd));
}

export function createConfigView(d) {
  const { esc, llama, avisa, confirma } = d;
  let raiz = null, seccion = 'clave', busca = '', datos = null, turno = 0;
  try { seccion = localStorage.getItem('crm_cfg_cat') || seccion; } catch (e) {}
  // Uno solo para toda la vida del panel: así no quedan relojes de pintados anteriores.
  const estudios = createEstudios({ esc, llama, avisa, confirma, copia:d.copia, visible:d.visible });

  const fila = creaFila(esc);
  const bloque = (id, titulo, cuerpo) => '<section class="cf-sec" data-sec="' + id + '"><h2>' + esc(titulo) + '</h2>' + cuerpo + '</section>';
  // Lo que casi nunca se toca va plegado; al buscar se abre solo.
  const mas = (id, titulo, cuerpo) => '<details class="cf-mas" data-cf-mas="' + id + '"><summary>' + esc(titulo) + '</summary>' + cuerpo + '</details>';
  const no = () => datos.ajustes?.puedeCambiar ? '' : ' disabled';
  const numero = (clave, rango, unidad) => '<input type="number" inputmode="numeric" data-aj="' + clave + '" min="' + rango[0] + '" max="' + rango[1]
    + '" value="' + esc(datos.ajustes.valores[clave]) + '" aria-label="' + esc(unidad) + '"' + no() + '><i>' + esc(unidad) + '</i>';
  const texto = (clave, largo) => '<input type="text" class="cf-largo" data-aj="' + clave + '" maxlength="' + largo + '" value="' + esc(datos.ajustes.valores[clave]) + '"' + no() + '>';
  const interruptor = (clave) => '<input type="checkbox" role="switch" class="cf-sw" data-aj="' + clave + '"' + (datos.ajustes.valores[clave] ? ' checked' : '') + no() + '>';
  const horas = (dia, campo, elegido) => '<select data-dia="' + dia + '" data-campo="' + campo + '" aria-label="' + (campo === 'abre' ? 'Abre' : 'Cierra') + '"' + no() + '>'
    + Array.from({ length: 48 }, (_, i) => (i + 1) * 30).concat([elegido]).filter((m, i, a) => a.indexOf(m) === i).sort((a, b) => a - b)
      .map(m => '<option value="' + m + '"' + (m === elegido ? ' selected' : '') + '>' + horaTexto(m) + '</option>').join('') + '</select>';
  const sinDatos = (que) => '<p class="cf-aviso" role="alert">No se pudo leer ' + esc(que) + '. <button type="button" class="btn-linea" data-cf-reintenta>Reintentar</button></p>';

  function atencion() {
    const bot = datos.bot, a = datos.ajustes;
    const modos = !bot ? sinDatos('el estado del bot') : Object.entries(LINEAS).map(([clave, nombre]) => fila('Bot en ' + nombre,
      clave === 'oficial' ? 'Atiende aunque las PC estén apagadas.' : 'Necesita las PC SERVICIOS y ERICK encendidas.',
      '<div class="segmento" role="group" aria-label="Bot en ' + nombre + '">' + MODOS.map(([modo, t]) => '<button type="button" data-linea="' + clave + '" data-modo="' + modo + '"'
        + ' aria-pressed="' + (bot.lineas[clave].modo === modo) + '"' + (bot.lineas[clave].modo === modo ? ' class="on"' : '') + (bot.puedeCambiar ? '' : ' disabled') + '>' + t + '</button>').join('') + '</div>')).join(''), turnos = bot ? pintaRelevo(bot, esc) : '';
    const presupuesto = '<div data-cf-gasto>' + pintaPresupuesto(datos.gasto, esc) + '</div>';
    if (!a) return modos + sinDatos('el horario y las reglas') + mas('atencion', 'Turnos y gasto de Claude', turnos + presupuesto);
    const h = a.valores.horario, l = a.limites;
    return modos
      + DIAS.map(([dia, nombre]) => fila(nombre, '', (dia === 'lv' ? '' : '<label class="cf-abierto"><input type="checkbox" data-dia="' + dia + '" data-campo="abierto"' + (h[dia] ? ' checked' : '') + no() + '> Abierto</label>')
        + (h[dia] ? horas(dia, 'abre', h[dia][0]) + '<i>a</i>' + horas(dia, 'cierra', h[dia][1]) : '<i>Cerrado</i>'))).join('')
      + fila('Dirección que da el bot', '', texto('direccion', 160))
      + fila('Enlace del mapa', 'De Google Maps.', texto('mapa', 200))
      + mas('atencion', 'Turnos, tiempos y gasto de Claude', turnos
      + fila('Espera antes de contestar en horario', 'Si una persona responde antes, el bot no escribe.', numero('espera_s', l.espera_s, 'segundos'))
      + fila('Espera fuera de horario', '', numero('espera_cerrado_s', l.espera_cerrado_s, 'segundos'))
      + fila('Vuelve a atender un chat', 'Después del último mensaje del equipo.', numero('retoma_min', l.retoma_min, 'minutos'))
      + fila('Respuestas por chat al día', '', numero('max_dia', l.max_dia, 'como máximo'))
      + fila('Tope de Claude en el oficial', 'Al llegar, solo da respuestas fijas.', numero('tope_oficial', l.tope, 'US$ al mes'))
      + fila('Tope de Claude en WhatsApp Web', '', numero('tope_web', l.tope, 'US$ al mes'))
      + presupuesto);
  }
  function automatico() {
    const a = datos.ajustes;
    if (!a) return sinDatos('las automatizaciones');
    // Un servidor anterior no trae este ajuste: no se enseña.
    return (typeof a.valores?.reintento_auto === 'boolean' ? fila('Enviar otra vez lo que no salió', 'Si WhatsApp Web se cae, el mensaje sale solo al volver, el mismo día. A quien nunca le ha escrito no se le insiste: sale una vez cuando escriba.', interruptor('reintento_auto')) : '')
      + fila('Bot y permisos', 'El bot de WhatsApp, qué hace solo, qué pide permiso y sus instrucciones.', '<button type="button" class="btn-linea" data-cf-ir="bot">Abrir</button>')
      + fila('Tope de Claude del empleado', '', numero('tope_empleado', a.limites.tope, 'US$ al mes'))
      + fila('Chats de Marketplace en la bandeja', 'La PC los lee cada 3 minutos; al leerlos quedan como vistos en Facebook.', interruptor('marketplace_chats'))
      + fila('Avisar a Meta de las ventas de anuncios', 'Envía el identificador del clic, el evento y el monto. Sin nombres ni mensajes.', interruptor('conversiones_meta'));
  }
  function chats() {
    const elegidas = d.etiquetasElegidas();
    const etiquetas = d.etiquetasContadas().map(([e, n]) => '<label class="cf-etq"><input type="checkbox" data-etq="' + esc(e) + '"' + (elegidas.includes(e) ? ' checked' : '') + no() + '> ' + esc(e) + ' <small>' + n + '</small></label>').join('');
    return fila('Respuestas rápidas', 'Se crean y borran dentro del chat, en el botón «+».', '<button type="button" class="btn-linea" data-cf-ir="conversations">Ir al chat</button>')
      + fila('Etiquetas en la barra de Conversaciones', 'Sin ninguna marcada salen las etapas del embudo.', '<div class="cf-etqs">' + (etiquetas || '<i>Todavía no hay etiquetas.</i>') + '</div>', ' cf-alta')
      + (datos.limites ? mas('limites', 'Protección de la línea de WhatsApp Web', '<p class="cf-nota">Si WhatsApp ve envíos en ráfaga puede bloquear el número. El servidor mantiene cada valor dentro de un rango seguro.</p>'
        + LIMITES.map(([clave, nombre, unidad]) => fila(nombre, '', '<input type="number" data-lim="' + clave + '" value="' + esc(datos.limites[clave] ?? '') + '" aria-label="' + esc(nombre) + '"><i>' + esc(unidad) + '</i>')).join('')) : '');
  }
  function equipo() {
    return '<div id="cfgUsuarios"></div>'
      + '<div id="cfgUsuarioAlta" hidden><h3>Crear una cuenta</h3><div class="cf-alta-usuario">'
      + '<label>Correo<input id="uEmail" type="email"></label><label>Nombre<input id="uNombre"></label>'
      + '<label>Rol<select id="uRol"><option value="agent">Agente: atiende chats</option><option value="supervisor">Supervisor: además difunde</option><option value="admin">Administrador: todo</option></select></label>'
      + '<label>Contraseña inicial<input id="uClave" type="password" minlength="10" autocomplete="new-password"></label>'
      + '<button type="button" class="btn-solido" id="uAdd">Crear cuenta</button></div></div>'
      + '<details class="cf-mas"><summary>Últimos movimientos</summary><div id="cfgAuditoria"></div></details>';
  }
  // La Agenda. Un servidor anterior no trae estos ajustes: no se enseñan.
  function agenda() {
    const a = datos.ajustes;
    if (!a?.limites.agenda_min) return '';
    return fila('Duración de una sesión', 'Cuánto ocupa en la Agenda cuando no se le puso otra al agendarla.', numero('agenda_min', a.limites.agenda_min, 'minutos'))
      + fila('Central y Plaza comparten estudio', 'Encendido: una sesión en una sucursal también ocupa esa hora en la otra. Apagado: cada una lleva sus horas.', interruptor('agenda_juntas'));
  }
  function negocio() {
    const n = d.negocio();
    return fila('Marca', '', '<i>' + esc(n.marca) + '</i>') + fila('WhatsApp oficial', '', '<i>' + esc(n.numero) + '</i>') + agenda()
      + fila('Catálogo público', 'De aquí salen los combos y precios que se envían.', '<a class="btn-linea" href="' + esc(n.catalogo) + '" target="_blank" rel="noopener">Abrir</a>')
      + fila('Fotos de la web', 'Subir u ocultar fotos del portafolio.', '<button type="button" class="btn-linea" data-cf-ir="fototeca">Abrir fototeca</button>')
      + fila('Conectar redes y conexiones', '', '<button type="button" class="btn-linea" data-cf-ir="canales">Abrir</button>')
      + fila('Registro de errores', 'Qué falló, desde cuándo y qué hacer.', '<button type="button" class="btn-linea" data-cf-ir="diagnostics">Abrir</button>')
      + fila('Su cuenta', n.rol ? 'Rol: ' + n.rol : '', '<i>' + esc(n.correo || '—') + '</i>');
  }

  function filtra() {
    const q = sinAcentos(busca).trim();
    raiz.querySelectorAll('.cf-sec').forEach(s => {
      let hay = false;
      s.querySelectorAll('.cf-fila').forEach(f => { const ver = !q || sinAcentos(f.textContent).includes(q); f.hidden = !ver; hay = hay || ver; });
      s.querySelectorAll(':scope > h3, :scope > .cf-nota, [data-cf-gasto] > h3, [data-cf-gasto] > .cf-nota').forEach(x => { x.hidden = !!q; });
      s.querySelectorAll('[data-cf-mas]').forEach(m => {
        m.hidden = !!q && ![...m.querySelectorAll('.cf-fila')].some(f => !f.hidden);
        if (q && !m.open) { m.open = true; m.dataset.buscando = ''; } else if (!q && 'buscando' in m.dataset) { m.open = false; delete m.dataset.buscando; }
        m.querySelectorAll(':scope > .cf-nota').forEach(x => { x.hidden = !!q; });
      });
      s.hidden = q ? !(hay || sinAcentos(s.querySelector('h2').textContent).includes(q)) : !APARTADOS.find(x => x[0] === seccion)[2].includes(s.dataset.sec);
    });
    raiz.querySelectorAll('[data-cf-sec]').forEach(b => { const on = !q && b.dataset.cfSec === seccion; b.classList.toggle('on', on); b.setAttribute('aria-current', on ? 'page' : 'false'); });
    raiz.querySelector('[data-cf-nada]').hidden = [...raiz.querySelectorAll('.cf-sec')].some(s => !s.hidden);
    estudios.revisa();
  }
  function pinta() {
    const cuerpo = raiz.querySelector('[data-cf-cuerpo]');
    const partes = { clave:() => '<div data-cf-clave></div>', atencion, automatico, ia:() => '<div data-cf-ia></div><div data-cf-estudios></div>', avisos:() => '<div id="avisosLocal"></div>', chats, equipo, ignorados:d.ignoradosHtml, negocio };
    // Una clave a medio poner no se borra porque terminaron de llegar los ajustes.
    const clave = raiz.querySelector('[data-cf-clave]'), campo = clave?.querySelector('#clClave'), escribe = !!campo && campo === campo.ownerDocument.activeElement;
    cuerpo.innerHTML = SECCIONES.map(([id, titulo]) => bloque(id, titulo, partes[id]())).join('') + '<p class="cf-aviso" data-cf-nada hidden>Ningún ajuste coincide.</p>';
    if (campo?.value || escribe) { raiz.querySelector('[data-cf-clave]').replaceWith(clave); if (escribe) campo.focus({ preventScroll:true }); }
    else createClaveClaude({ esc, llama, avisa, confirma }).monta(raiz.querySelector('[data-cf-clave]'));
    createIaConectada({ esc, llama, avisa, confirma }).monta(raiz.querySelector('[data-cf-ia]'));
    estudios.monta(raiz.querySelector('[data-cf-estudios]'));
    d.pintaAvisos();
    d.cableaIgnorados();
    d.pintaUsuarios(!!datos.ajustes?.puedeCambiar);
    filtra();
  }
  // Guardar un ajuste no repinta equipo ni ignorados: solo las secciones que dependen del valor.
  function repinta(...ids) {
    const partes = { atencion, automatico, chats };
    for (const id of ids) {
      const s = raiz.querySelector('.cf-sec[data-sec="' + id + '"]');
      const abiertos = [...s.querySelectorAll('[data-cf-mas][open]:not([data-buscando])')].map(m => m.dataset.cfMas);
      s.innerHTML = '<h2>' + esc(SECCIONES.find(x => x[0] === id)[1]) + '</h2>' + partes[id]();
      s.querySelectorAll('[data-cf-mas]').forEach(m => { m.open = abiertos.includes(m.dataset.cfMas); });
    }
    filtra();
  }
  async function carga() {
    const mio = ++turno;
    const [ajustes, bot, limites] = await Promise.all([
      llama({ action:'crmAjustes', operation:'lee' }), llama({ action:'crmBot', operation:'status' }), llama({ action:'bridgeLimits', operation:'get' }),
    ]);
    if (mio !== turno) return;
    datos = { ajustes:ajustes?.ok && ajustes.valores && ajustes.limites ? ajustes : null, bot:bot?.ok && bot.lineas ? bot : null, limites:limites?.ok ? limites.limites : null, gasto:null };
    if (datos.ajustes) d.aplica(ajustes.valores);
    pinta();
    if (datos.bot?.puedeCambiar) await cargaGasto(mio);
  }
  // Aparte y sin estorbar: solo cambia su trozo, para no tocar lo que se esté escribiendo en otro ajuste.
  async function cargaGasto(mio = turno) {
    const r = await llama({ action:'crmEmpleado', operation:'gasto' }).catch(() => null);
    if (mio !== turno) return;
    datos.gasto = r?.ok && r.bolsas ? r : r?.status === 403 ? null : { error:'No se pudo leer el presupuesto. ' + (r?.ok ? 'El servidor todavía no lo reparte por parte.' : r?.error || 'Sin respuesta del servidor.') };
    raiz.querySelector('[data-cf-gasto]').innerHTML = pintaPresupuesto(datos.gasto, esc);
    filtra();
  }
  async function guarda(cambios, secciones) {
    const r = await llama({ action:'crmAjustes', operation:'guarda', cambios });
    if (r?.ok) { datos.ajustes = r; d.aplica(r.valores); }
    repinta(...secciones);
    avisa(r?.ok ? 'Guardado' : 'No se pudo guardar', r?.ok ? '' : r?.error || 'Sin respuesta del servidor.');
  }
  async function cambia(ev) {
    const el = ev.target, v = datos.ajustes?.valores;
    if (el.dataset.dia) {
      const campo = el.dataset.campo;
      return guarda({ horario:horarioCon(v.horario, el.dataset.dia, { [campo]: campo === 'abierto' ? el.checked : Number(el.value) }) }, ['atencion']);
    }
    if (el.dataset.aj) {
      const valor = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) : el.value.trim();
      return guarda({ [el.dataset.aj]:valor }, ['atencion', 'automatico']);
    }
    if (el.dataset.etq) return guarda({ etiquetas_filtro:[...raiz.querySelectorAll('[data-etq]:checked')].map(x => x.dataset.etq) }, ['chats']);
    if (el.dataset.lim) {
      const r = await llama({ action:'bridgeLimits', operation:'save', limites:Object.fromEntries([...raiz.querySelectorAll('[data-lim]')].map(x => [x.dataset.lim, Number(x.value)])) });
      if (r?.ok) datos.limites = r.limites;
      repinta('chats');
      avisa(r?.ok ? 'Límites guardados' : 'No se pudieron guardar', r?.ok ? '' : r?.error || 'Sin respuesta del servidor.');
    }
  }
  async function modo(boton) {
    const linea = boton.dataset.linea, nuevo = boton.dataset.modo;
    if (datos.bot.lineas[linea].modo === nuevo) return;
    if (nuevo === 'active' && !await confirma('El bot contestará a clientes reales por ' + LINEAS[linea] + '.\n\n¿Encenderlo?', { si:'Encender' })) return;
    const r = await llama({ action:'crmBot', operation:'set', linea, modo:nuevo });
    const estado = await llama({ action:'crmBot', operation:'status' });
    if (estado?.ok) datos.bot = estado;
    repinta('atencion');
    avisa(r?.ok ? 'Cambio guardado' : 'No se pudo cambiar', r?.ok ? '' : r?.error || 'Sin respuesta del servidor.');
  }

  // El relevo es aparte del modo: esto nunca enciende ni apaga la línea.
  async function relevo(boton) {
    const linea = boton.dataset.relevoLinea, nuevo = boton.dataset.relevo;
    if (relevoDe(datos.bot, linea).puesto === nuevo) return;
    if (nuevo === 'active' && !await confirma(preguntaRelevo(datos.bot, linea), { si:'Encender' })) return;
    raiz.querySelectorAll('[data-relevo]').forEach(b => { b.disabled = true; });
    const r = await llama({ action:'crmBot', operation:'relevo', linea, relevo:nuevo }).catch(() => null);
    // Sin confirmación no se sabe si quedó guardado: se vuelve a preguntar.
    const estado = r?.ok ? r : await llama({ action:'crmBot', operation:'status' }).catch(() => null);
    if (estado?.ok) datos.bot = estado;
    repinta('atencion');
    raiz.querySelector('[data-relevo-linea="' + linea + '"][aria-pressed="true"]')?.focus({ preventScroll:true });
    avisa(r?.ok ? 'Cambio guardado' : 'No se pudo cambiar', r?.ok ? 'Atención por turnos en ' + LINEAS[linea] + ': ' + RELEVOS.find(x => x[0] === relevoDe(datos.bot, linea).puesto)[1].toLowerCase() + '.' : r?.error || 'Sin respuesta del servidor.');
  }

  function montaConfig() {
    if (!raiz) {
      raiz = d.hueco('config', '<div class="hoja cf-hoja"><h1>Configuración</h1>'
        + '<div class="cf-marco"><div class="cf-lado"><input type="search" data-cf-busca placeholder="Buscar un ajuste" autocomplete="off" aria-label="Buscar un ajuste"><nav class="cf-nav" aria-label="Apartados">' + APARTADOS.map(([id, t]) => '<button type="button" data-cf-sec="' + id + '">' + t + '</button>').join('') + '</nav></div>'
        + '<div data-cf-cuerpo><p class="cf-aviso"><span class="cargando"></span> Cargando…</p></div></div></div>');
      raiz.addEventListener('click', ev => {
        const b = ev.target.closest('button'); if (!b) return;
        if (b.dataset.cfSec) {
          seccion = b.dataset.cfSec; busca = ''; raiz.querySelector('[data-cf-busca]').value = '';
          try { localStorage.setItem('crm_cfg_cat', seccion); } catch (e) {}
          if (datos) filtra();
          return;
        }
        if (b.dataset.cfIr) return d.ir(b.dataset.cfIr);
        if (b.dataset.modo) return void modo(b);
        if (b.dataset.relevo) return void relevo(b);
        if ('cfGastoOtra' in b.dataset) return void cargaGasto();
        if ('cfReintenta' in b.dataset) void carga();
      });
      raiz.addEventListener('change', ev => { if (datos) void cambia(ev); });
      raiz.querySelector('[data-cf-busca]').addEventListener('input', ev => { busca = ev.target.value; if (datos) filtra(); });
    }
    if (!APARTADOS.some(x => x[0] === seccion)) seccion = 'clave';
    void carga();
  }
  // Para llegar directo a un apartado desde otra pantalla.
  montaConfig.abre = id => { seccion = id; busca = ''; if (raiz) raiz.querySelector('[data-cf-busca]').value = ''; if (datos) filtra(); };
  return montaConfig;
}
