// Canales: una fila por línea o red con lo que hace cada una. Los controles de la línea vinculada van dentro de su fila.

const BOT = { active: 'Atiende', prueba: 'Solo su chat, en prueba', off: 'Apagado' };
const VINCULANDO = ['requested', 'generating', 'code_ready', 'connecting', 'rebuild_requested', 'rebuild_clearing'];

// Lo que se sabe de la línea vinculada, sin dar por conectado lo que no respondió.
export function estadoDeLinea(p) {
  const estado = String(p?.state || p?.status || '').toLowerCase();
  if (VINCULANDO.includes(estado)) return { tono: 'espera', texto: 'Vinculando' };
  const vinculada = p?.connected === true || estado === 'connected' || estado === 'ready';
  if (!vinculada) return { tono: 'mal', texto: 'Sin vincular' };
  if (p.host_online === false) return { tono: 'mal', texto: 'La PC no responde' };
  return p.paused === true ? { tono: 'espera', texto: 'Envíos en pausa' } : { tono: 'ok', texto: 'Conectado' };
}
// Con varias conversaciones se lee mejor el último mensaje que el total.
export function ultimoMensaje(fechas, ahora = Date.now()) {
  const t = Math.max(0, ...fechas.map(f => Date.parse(f || '') || 0));
  if (!t) return 'Sin mensajes todavía';
  const min = Math.floor((ahora - t) / 60000), dias = Math.floor(min / 1440);
  return 'Último ' + (min < 1 ? 'ahora mismo' : min < 60 ? 'hace ' + min + ' min' : min < 1440 ? 'hace ' + Math.floor(min / 60) + ' h' : dias === 1 ? 'ayer' : 'hace ' + dias + ' días');
}

// La PC ERICK lee la bandeja de Facebook cada pocos minutos. Más de media hora sin leer es que algo se detuvo.
export function estadoMarketplace(leido, ahora = Date.now()) {
  const t = Date.parse(leido || '');
  if (!t) return { tono: '', texto: 'Sin comprobar' };
  return ahora - t < 1800000 ? { tono: 'ok', texto: 'Conectado' } : { tono: 'mal', texto: 'La PC no está leyendo Facebook' };
}

// Sin respuesta no se afirma que esté sin vincular: se dice que no se pudo comprobar.
const conexionLinea = (p, sabido) => sabido ? estadoDeLinea(p) : { tono: '', texto: 'No se pudo comprobar' };
export function filasDeCanales({ sabido = true, oficial, web, p, redes, bot, conteo, ultimo, numeros, accesos, redesActivas, marketplace }) {
  const chatsDe = n => n + (n === 1 ? ' chat' : ' chats');
  const publica = k => { const r = redes?.[k]; return !r ? { tono: '', texto: 'Sin comprobar' } : r.lista ? { tono: 'ok', texto: 'Historias y publicaciones' } : { tono: 'mal', texto: r.motivo || 'Sin conectar' }; };
  const red = (id, clave, nombre, bandeja) => {
    const r = redes?.[clave];
    return { id, logo: id, nombre, detalle: conteo[id] ? ultimo[id] : '',
      conexion: !r ? { tono: '', texto: 'Sin comprobar' } : r.lista ? { tono: 'ok', texto: 'Conectado' } : { tono: 'mal', texto: r.motivo || 'Sin conectar' },
      mensajes: redesActivas ? { texto: chatsDe(conteo[id]), bandeja: id } : { texto: 'Se contestan en Meta', enlace: accesos[bandeja], guardados: conteo[id], clave: id }, publica: publica(clave), bot: 'No' };
  };
  return [
    { id: 'whatsapp_cloud', logo: 'whatsapp_cloud', nombre: 'WhatsApp oficial', detalle: numeros.oficial + ' · ' + ultimo.whatsapp_cloud,
      conexion: oficial.lista ? { tono: 'ok', texto: 'Conectado' } : { tono: 'mal', texto: oficial.motivo || 'Sin conectar' },
      mensajes: { texto: chatsDe(conteo.whatsapp_cloud), bandeja: 'whatsapp_cloud' },
      publica: { tono: '', texto: 'No publica' }, bot: BOT[bot?.oficial] || 'Sin comprobar', acciones: 'oficial' },
    { id: 'whatsapp_qr', logo: 'whatsapp_qr', nombre: 'WhatsApp Web', detalle: numeros.web + ' · ' + ultimo.whatsapp_qr, conexion: conexionLinea(p, sabido),
      mensajes: { texto: chatsDe(conteo.whatsapp_qr), bandeja: 'whatsapp_qr' },
      publica: { tono: web ? 'ok' : '', texto: 'Estados' }, bot: BOT[bot?.web] || 'Sin comprobar', acciones: 'web' },
    red('instagram', 'instagram', 'Instagram', 'ig'),
    red('facebook', 'facebook', 'Facebook', 'fb'),
    { id: 'marketplace', logo: 'marketplace', nombre: 'Marketplace', detalle: ultimo.marketplace, conexion: estadoMarketplace(marketplace),
      mensajes: { texto: chatsDe(conteo.marketplace), bandeja: 'marketplace' }, abre: accesos.mp, publica: { tono: '', texto: 'Con los agentes' }, bot: 'No' },
    { id: 'tiktok', logo: 'tiktok', nombre: 'TikTok', detalle: '', conexion: redes?.tiktok?.lista ? { tono: 'ok', texto: 'Conectado' } : { tono: 'mal', texto: redes ? redes.tiktok?.motivo || 'Sin conectar' : 'Sin comprobar' },
      mensajes: { texto: 'En la app de TikTok' }, publica: { tono: '', texto: 'Con el programa de Windows' }, bot: 'No' },
  ];
}

// Conectar redes: una fila por cuenta con un solo botón. Se entra en la página de la propia red, dentro de la app de Windows; el CRM no ve claves.
const EN_APP = Object.freeze({ dentro: ['ok', 'Sesión abierta', 'Abrir'], cargando: ['', 'Mirando…', 'Abrir'], sin_confirmar: ['espera', 'Confirme su cuenta', 'Confirmar'], fuera: ['mal', 'Falta iniciar sesión en la app', 'Iniciar sesión'],
  caducada: ['mal', 'La sesión se cerró', 'Iniciar sesión'], otra_cuenta: ['mal', 'Hay otra cuenta abierta', 'Abrir'], verificacion: ['mal', 'La red pide verificar', 'Abrir'] });
const POR_ENTRAR = Object.freeze([['whatsapp', 'whatsapp_qr', 'WhatsApp Web', 'Con su sesión se chatea desde la app. Se escanea el código QR con el teléfono.'], ['facebook', 'facebook', 'Facebook', 'Con su sesión, el CRM publica en Marketplace y se abre su página.'],
  ['instagram', 'instagram', 'Instagram', 'Con su sesión se abren su perfil y sus mensajes.'], ['tiktok', 'tiktok', 'TikTok', 'Con su sesión, el CRM publica sus videos. Se escanea el código QR con el teléfono.']]);
export function filasDeConectar({ p, sabido = true, numero, publica = {}, enApp = false, redes = null, recibido = {} }) {
  // Lo que ya entró al CRM por esa red. Si nunca entró nada, no se dice nada.
  const llega = id => recibido[id]?.n ? recibido[id].n + (recibido[id].n === 1 ? ' chat' : ' chats') + ' en el CRM. ' + recibido[id].ultimo : '';
  const linea = conexionLinea(p, sabido), suelta = linea.texto === 'Sin vincular';
  return [
    { id: 'linea', logo: 'whatsapp_qr', nombre: 'WhatsApp ' + numero, nota: 'Trae los chats de ese número al CRM.', llega: llega('whatsapp_qr'), estados: [linea], boton: suelta ? 'Vincular' : 'Administrar', solido: suelta },
    ...POR_ENTRAR.map(([id, logo, nombre, nota]) => {
      const c = redes?.find(x => x.red === id), [tono, texto, boton] = EN_APP[c?.situacion] || ['', '', 'Abrir'];
      return { id, logo, nombre: nombre + (c?.usuario ? ' · ' + c.usuario : ''), nota, llega: id === 'whatsapp' ? '' : llega(id), boton: enApp ? boton : '', solido: boton !== 'Abrir',
        estados: [...(publica[id]?.lista ? [{ tono: 'ok', texto: 'El CRM ya publica aquí' }] : []), ...(enApp && texto ? [{ tono, texto }] : [])] };
    }),
  ];
}
export function pintaConectar(filas, { esc, logos, enApp }) {
  return '<ul class="cn-redes">' + filas.map(f => '<li><span class="cn-logo">' + (logos[f.logo] || '') + '</span><div><b>' + esc(f.nombre) + '</b><small>' + esc(f.nota) + '</small>' + (f.llega ? '<small class="cn-llega">' + esc(f.llega) + '</small>' : '')
    + f.estados.map(e => '<span class="cn-estado ' + e.tono + '">' + esc(e.texto) + '</span>').join('') + '</div>'
    + (f.boton ? '<button type="button" class="' + (f.solido ? 'btn-solido' : 'btn-linea') + '" ' + (f.id === 'linea' ? 'data-vincula-linea' : 'data-entra-red="' + f.id + '"') + ' aria-label="' + esc(f.boton + ' ' + f.nombre) + '">' + f.boton + '</button>' : '') + '</li>').join('') + '</ul>'
    + (enApp ? '' : '<p class="cn-aviso">Para iniciar sesión en WhatsApp Web, Facebook, Instagram o TikTok, abra el programa <b>D\' Carela CRM</b> en la computadora principal del estudio y vuelva a esta pantalla: ahí salen los botones.</p>');
}

export const controlesLinea = ({ esc, numero, pausa = '' }) => {
  const fila = (titulo, nota, boton) => '<div class="cn-ajuste"><div><b>' + titulo + '</b>' + nota + '</div><div>' + boton + '</div></div>';
  return '<div class="cn-controles">'
    + fila('Vincular un número', '<small>Con código de país y solo dígitos. En el teléfono: Dispositivos vinculados, Vincular con número de teléfono.</small>',
      '<input id="bridgePairPhone" class="entrada-linea" inputmode="numeric" value="' + esc(numero) + '" aria-label="Número a vincular"><button class="btn-linea" id="bridgePairBtn">Generar código</button>')
    + '<div class="bridge-code-panel" id="bridgeCodePanel"><div class="codigo" id="bridgePairCode">--</div><p class="bridge-meta" id="bridgeCodeFor"></p>'
    +   '<p class="bridge-meta" id="bridgeCodeMeta">Preparando el código…</p><button class="btn-linea danger" id="bridgeCancelPair">Cancelar</button></div>'
    + fila('Envíos', '<small>' + esc(pausa || 'En pausa, los mensajes siguen entrando pero no sale ninguno.') + '</small>',
      '<button class="btn-linea" id="bridgeActivateBtn" hidden>Activar envíos</button><button class="btn-linea" id="bridgePauseBtn">Pausar envíos</button>')
    + fila('Historial', '<small id="bridgeHistoryState"></small><small id="bridgeEntradaState"></small>', '<button class="btn-linea" id="bridgeHistoryBtn">Sincronizar historial</button>')
    + fila('Reparar el vínculo', '<small id="bridgeRebuildState"></small>', '<button class="btn-linea" id="bridgeRebuildBtn">Reconstruir</button>')
    + fila('Cerrar sesión', '<small>Deja de recibir mensajes de este número hasta volver a vincularlo. Los chats se conservan.</small>', '<button class="btn-linea danger" id="bridgeLogoutBtn">Cerrar sesión</button>')
    + '<p class="bridge-meta mal" id="bridgeError"></p></div>';
};

export function pintaTabla(filas, { esc, logos, webAbierto, controles }) {
  const punto = x => '<span class="cn-estado ' + x.tono + '">' + esc(x.texto) + '</span>';
  return '<section class="cn-detalle" id="cnLineaWeb" aria-label="WhatsApp Web"' + (webAbierto ? '' : ' hidden') + '>' + controles + '</section><details class="cn-todo"><summary>Ver el detalle de cada canal</summary>'
    + '<div class="cn-ancho"><table class="cn"><thead><tr><th>Canal</th><th>Conexión</th><th>Mensajes</th><th>Publica</th><th>Bot</th><th><span class="crm-solo-lector">Acciones</span></th></tr></thead><tbody>'
    + filas.map(f => '<tr data-canal="' + f.id + '"><th scope="row"><span class="cn-logo">' + (logos[f.logo] || '') + '</span><span><b>' + esc(f.nombre) + '</b>' + (f.detalle ? '<small>' + esc(f.detalle) + '</small>' : '') + '</span></th>'
      + '<td>' + punto(f.conexion) + '</td>'
      + '<td>' + (f.mensajes.bandeja ? '<button type="button" class="cn-enlace" data-ver-bandeja="' + f.mensajes.bandeja + '">' + esc(f.mensajes.texto) + '</button>'
        : f.mensajes.enlace ? '<a class="cn-enlace" href="' + esc(f.mensajes.enlace) + '" target="_blank" rel="noopener noreferrer">' + esc(f.mensajes.texto) + '</a>' : esc(f.mensajes.texto))
        + (f.mensajes.guardados ? '<small><button type="button" class="cn-enlace" data-ver-bandeja="' + f.mensajes.clave + '">Ver ' + f.mensajes.guardados + ' guardados</button></small>' : '') + '</td>'
      + '<td>' + (f.publica.tono === 'mal' ? '<span class="cn-no">' + esc(f.publica.texto) + '</span>' : esc(f.publica.texto)) + '</td>'
      + '<td>' + (f.acciones ? '<button type="button" class="cn-enlace" data-ir-bot>' + esc(f.bot) + '</button>' : '<span class="cn-no">' + esc(f.bot) + '</span>') + '</td>'
      + '<td class="cn-acc">' + (f.acciones === 'oficial' ? '<button class="btn-linea" data-probar-api>Comprobar</button>'
        : f.acciones === 'web' ? '<button class="btn-linea" data-linea-web aria-expanded="' + webAbierto + '" aria-controls="cnLineaWeb">Administrar</button>'
        : f.abre ? '<a class="btn-linea" href="' + esc(f.abre) + '" target="_blank" rel="noopener noreferrer">Abrir en Facebook</a>' : '') + '</td></tr>').join('')
    + '</tbody></table></div></details>';
}

const SIN_APP = Object.freeze({ dentro: () => false, puede: () => false, redes: () => null, abre: () => false });
export function creaCanales(d) {
  const { $, esc, llama, avisa, chats, canalDe, telefono, logos, accesos, linea, ve, filtra, redesActivas, app = SIN_APP } = d;
  let abierto = false, turno = 0, ultimo = null, ultimoHtml = '';
  const conectar = () => pintaConectar(filasDeConectar({ ...ultimo, enApp: app.puede(), redes: app.redes() }), { esc, logos, enApp: app.dentro() });
  async function pinta({ comprobar = false } = {}) {
    const cont = $('canalesLista'); if (!cont) return;
    const mio = ++turno;
    if (!cont.firstElementChild) cont.innerHTML = '<p class="bajada">Comprobando los canales…</p>';
    const [oficial, puente, web, audiencia, bot, marketplace] = await Promise.all([llama({ action: 'transportStatus' }), llama({ action: 'bridgeStatus' }),
      llama({ action: 'waWebStatus', sucursal_de_trabajo: 'dcarela', ...(comprobar ? { probe: true } : {}) }), llama({ action: 'statusAudience', dias: 180 }), llama({ action: 'crmBot', operation: 'status' }), d.leidoMarketplace()]);
    if (mio !== turno || !$('canalesLista')) return;
    let p = puente.ok ? puente.bridge || puente : {};
    if (!puente.ok && web.ok) p = { status: web.state === 'connected' ? 'connected' : 'disconnected', connected_phone: web.line, last_linked_phone: web.line, host_online: web.verified === true, host_last_seen_at: web.observedAt || null, paused: web.paused === true };
    else if (web.ok && web.verified && !p.host_online) p = { ...p, host_online: true, host_last_seen_at: web.observedAt || p.host_last_seen_at };
    const t = oficial.ok ? oficial.transport || oficial : {}, todos = chats(), de = k => todos.filter(c => canalDe(c) === k);
    const claves = ['whatsapp_cloud', 'whatsapp_qr', 'instagram', 'facebook', 'marketplace'];
    const numeroWeb = String(p.connected_phone || web.line || p.last_linked_phone || d.numeroWeb).replace(/\D/g, '');
    const conteo = Object.fromEntries(claves.map(k => [k, de(k).length])), reciente = Object.fromEntries(claves.map(k => [k, ultimoMensaje(de(k).map(c => c.last_customer_reply_at))]));
    const filas = filasDeCanales({ p, sabido: puente.ok || web.ok, web: web.ok, redes: audiencia.ok ? audiencia.data?.redes : null, accesos, redesActivas: redesActivas(), marketplace,
      oficial: { lista: t.ready === true || t.state === 'ready' || web.official?.verified === true, motivo: !oficial.ok ? 'Sin respuesta' : t.state === 'missing_credentials' ? 'Faltan credenciales' : t.last_error_code ? 'Meta dio el error ' + t.last_error_code : '' },
      bot: bot.ok ? { oficial: bot.nube?.modo || bot.lineas?.oficial?.modo, web: bot.lineas?.web?.modo } : null,
      conteo, ultimo: reciente,
      numeros: { oficial: telefono(d.numeroOficial), web: telefono(numeroWeb) } });
    ultimo = { p, sabido: puente.ok || web.ok, numero: telefono(numeroWeb), publica: audiencia.ok ? audiencia.data?.redes || {} : {}, recibido: Object.fromEntries(claves.map(k => [k, { n: conteo[k], ultimo: reciente[k] }])) };
    const detalle = !!cont.querySelector?.('.cn-todo[open]');
    cont.innerHTML = '<div id="cnConectar">' + (ultimoHtml = conectar()) + '</div>' + pintaTabla(filas, { esc, logos, webAbierto: abierto, controles: controlesLinea({ esc, numero: numeroWeb, pausa: p.paused === true ? d.motivoPausa(p) : '' }) });
    if (detalle) cont.querySelector('.cn-todo').open = true;
    cont.onclick = pulsa;
    linea.pon(p, puente.ok || web.ok);
  }
  async function pulsa(ev) {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.verBandeja) { filtra('can:' + b.dataset.verBandeja); return ve('conversations'); }
    if ('irBot' in b.dataset) return ve('bot');
    if (b.dataset.entraRed) { app.abre(b.dataset.entraRed); return; }
    if ('vinculaLinea' in b.dataset || 'lineaWeb' in b.dataset) {
      // El panel de la línea queda encima de la tabla: al abrirlo se lleva a la persona hasta él.
      abierto = 'vinculaLinea' in b.dataset || !abierto;
      const panel = $('cnLineaWeb'); panel.hidden = !abierto; $('canalesLista').querySelector('[data-linea-web]')?.setAttribute('aria-expanded', String(abierto));
      if (abierto) { panel.scrollIntoView({ block: 'nearest' }); const pide = $('bridgePairBtn'); (pide && !pide.disabled ? pide : $('bridgePairPhone'))?.focus({ preventScroll: true }); }
      return;
    }
    if (!('probarApi' in b.dataset)) return;
    b.disabled = true; b.textContent = 'Comprobando…';
    const r = await llama({ action: 'conexiones', operation: 'probar', id: 'wa_oficial' });
    avisa(r.ok && r.estado === 'ok' ? 'WhatsApp oficial responde' : 'WhatsApp oficial no se pudo comprobar', r.detalle || r.error || '');
    void pinta({ comprobar: true });
  }
  /** Cambió la app o la línea: se repinta solo la lista de arriba, sin tocar un código que se esté vinculando y sin perder el foco. */
  function refrescaRedes(p) {
    const c = $('cnConectar'); if (!c || !ultimo) return;
    if (p && (p.status || p.state)) {
      ultimo = { ...ultimo, p, sabido: true };
      // La tabla de abajo dice lo mismo que la lista de arriba.
      const e = estadoDeLinea(p), punto = $('canalesLista')?.querySelector('[data-canal="whatsapp_qr"] .cn-estado');
      if (punto) { punto.className = 'cn-estado ' + e.tono; punto.textContent = e.texto; }
    }
    const html = conectar(); if (html === ultimoHtml) return;
    const activo = globalThis.document?.activeElement, foco = activo && c.contains(activo) ? [...c.querySelectorAll('button')].indexOf(activo) : -1;
    c.innerHTML = ultimoHtml = html; if (foco >= 0) c.querySelectorAll('button')[foco]?.focus();
  }
  return { pinta, refrescaRedes };
}
