// Ventana para publicar un Estado y, si se marca, llevar las mismas fotos a Instagram y Facebook.
// «Foto o video» abre el explorador de archivos directamente: la ventana solo aparece cuando ya hay algo elegido.

export const MAX_PIEZAS = 50, MAX_MURO = 10;
export const REDES = [
  { id: 'instagram_historia', red: 'instagram', nombre: 'Instagram', como: 'Historia' },
  { id: 'instagram_muro', red: 'instagram', nombre: 'Instagram', como: 'Publicación' },
  { id: 'facebook_historia', red: 'facebook', nombre: 'Facebook', como: 'Historia' },
  { id: 'facebook_muro', red: 'facebook', nombre: 'Facebook', como: 'Publicación' },
  { id: 'tiktok', red: 'tiktok', nombre: 'TikTok', como: '' },
];
const COMO = { pendiente: 'en cola', retenida: 'esperando el permiso del cliente', procesando: 'preparando', enviando: 'publicando', publicada: 'publicada', fallo: 'no salió', revisar: 'sin confirmar' };
// Lo que se lee debajo de un Estado ya publicado.
/* ---- Fotos del chat que se pueden publicar ---- */
// Solo las que enviamos nosotros. La línea 5644 no distingue al bot, así que también se miran el nombre y el texto: un combo, un flyer o un recibo no es una foto de sesión.
// Aquí nadie marca casillas: solo frena que el propio cliente haya dicho que no.
const NO_ES_SESION = /combo|flyer|cat[aá]logo|cotizaci|factura|recibo|comprobante|te comparto|RD\s*\$/i;
export function esFotoPublicable(m, tipo) {
  if (!m?.id || tipo !== 'image' || m.direction !== 'out' || m.sender === 'bot') return false;
  if (m._enviando || m.pendiente_red || ['failed', 'enviando'].includes(m.delivery_status)) return false;
  if (m.metadata?.deleted || m.metadata?.deleted_at || m.metadata?.vista_unica) return false;
  return !NO_ES_SESION.test([m.media_filename, m.body].filter(Boolean).join(' '));
}
// La misma medida que pide la Fototeca para un original.
export const enAltaCalidad = (ancho, alto) => Math.max(ancho, alto) >= 1600 && Math.min(ancho, alto) >= 1000;
// Un «no» de cualquier sesión del cliente manda, aunque en otra conste un «sí» o la nueva aún no lo haya preguntado.
export const avisoDePermiso = entrega => [entrega, ...(entrega?.anteriores || [])].some(e => e?.permiso?.publicar === false)
  ? 'En su ficha está anotado que el cliente no permitió publicar sus fotos.' : '';
// La misma persona puede tener un chat en cada número: vale el «no» de cualquiera de sus fichas.
const telefono = c => String(c?.wa_phone || '').replace(/\D/g, '').slice(-10);
export function avisoDePersona(chat, fichas = []) {
  const tel = telefono(chat), caja = chat?.pos_client_id;
  return [chat, ...fichas.filter(c => tel && telefono(c) === tel || caja && c.pos_client_id === caja)].map(c => avisoDePermiso(c?.entrega)).find(Boolean) || '';
}

export const textoDeRedes = redes => (redes || []).map(r => {
  const x = REDES.find(y => y.id === r.red);
  return x ? x.nombre + ' (' + x.como.toLowerCase() + '): ' + (COMO[r.estado] || r.estado) + (r.error && ['fallo', 'revisar', 'retenida'].includes(r.estado) ? '. ' + r.error : '') : '';
}).filter(Boolean);

// Por qué una casilla no se puede marcar. Vacío = se puede.
export function motivoDeRed(x, { redes, piezas }) {
  const c = redes?.[x.red];
  if (!c) return redes ? 'No disponible' : 'Comprobando…';
  if (!c.lista) return c.motivo || 'Sin conectar';
  if (x.como === 'Publicación' && piezas.length > 1) {
    if (piezas.length > MAX_MURO) return 'Hasta ' + MAX_MURO + ' fotos por publicación';
    if (piezas.some(p => p.video)) return 'Con varias piezas, solo fotos';
  }
  return '';
}

/* ---- Programar ---- */
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const ANTES_MS = 10 * 60000, DESPUES_MS = 30 * 86400000;   // lo que admite el servidor
// República Dominicana: UTC-4 todo el año.
const local = ms => new Date(ms - 4 * 3600000).toISOString();
const doce = h => { const [a, m] = h.split(':').map(Number); return (a % 12 || 12) + ':' + String(m).padStart(2, '0') + (a < 12 ? ' a. m.' : ' p. m.'); };
export function cuandoRD(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const t = local(ms), d = new Date(t);
  return DIAS[d.getUTCDay()] + ' ' + d.getUTCDate() + ' de ' + MESES[d.getUTCMonth()] + ' a las ' + doce(t.slice(11, 16));
}
const HORAS = Array.from({ length: 96 }, (_, i) => String(Math.floor(i / 4)).padStart(2, '0') + ':' + String(i % 4 * 15).padStart(2, '0'));

const CLAVE = 'dcarela-estado-redes';
const ICO = {
  instagram: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.2"/><path d="M17.3 6.7h.01"/>',
  facebook: '<path d="M14 8h3V4h-3c-2.8 0-4.5 1.8-4.5 4.5V11H7v4h2.5v6h4v-6h3l.7-4h-3.7V9c0-.6.2-1 .5-1z"/>',
  tiktok: '<path d="M14 4v11.2a3.7 3.7 0 1 1-3.7-3.7M14 4c.3 2.7 2 4.3 4.7 4.5"/>',
  whatsapp: '<path d="M4 20l1.2-4A8 8 0 1 1 8.4 19z"/><path d="M9.3 8.6c-.5 2.8 3 6.3 6 6l.6-1.6-2-1-1 .9c-1-.5-1.6-1.2-2-2l.8-1-.9-1.9z"/>',
  letra: '<path d="M5 19l6-14h2l6 14M7.6 14h8.8"/>', mas: '<path d="M12 5v14M5 12h14"/>',
};
const svg = n => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICO[n] + '</svg>';

export function creaPublicador({ esc, avisa, abreModal, cierraModal, llama, problemaVideo, encola, permiso, paleta, fuentes,
  programable = async () => false, confirma = async () => false, ahora = () => Date.now() }) {
  let S = null, entrada = null, pendiente = null;
  const raiz = () => S && document.querySelector('.ep[data-ep="' + S.id + '"]');
  const guardadas = () => { try { return JSON.parse(localStorage.getItem(CLAVE)) || []; } catch { return []; } };
  const puestas = () => REDES.filter(x => S.marcadas.has(x.id) && !motivoDeRed(x, S)).map(x => x.id);

  function pintaCuando() {
    const c = raiz()?.querySelector('.ep-cuando'); if (!c) return;
    const programar = S.modo === 'programar';
    if (!S.puede) {
      c.innerHTML = !programar ? '' : '<p class="ep-nota" role="status">' + (S.puede === null ? 'Comprobando si se puede programar…'
        : 'El servidor no permite programar ahora. Para publicar al momento, cierre y abra «Publicar».') + '</p>';
      return;
    }
    const opcion = (v, t) => '<label><input type="radio" name="ep-cuando" data-ep-cuando="' + v + '"' + (S.modo === v ? ' checked' : '') + '> ' + t + '</label>';
    c.innerHTML = '<fieldset><legend>¿Cuándo sale?</legend>' + opcion('ahora', 'Ahora') + opcion('programar', 'Programar') + '</fieldset>'
      + (programar ? '<div class="ep-fecha"><label>Día<input type="date" data-ep-dia value="' + esc(S.dia) + '" min="' + local(ahora()).slice(0, 10) + '" max="' + local(ahora() + DESPUES_MS).slice(0, 10) + '"></label>'
        + '<label>Hora<select data-ep-hora>' + HORAS.map(h => '<option value="' + h + '"' + (h === S.hora ? ' selected' : '') + '>' + doce(h) + '</option>').join('') + '</select></label></div>'
        + '<p class="ep-nota">Hora de República Dominicana.' + (S.piezas.length > 1 ? ' Las ' + S.piezas.length + ' se programan a la misma hora. Cada una sale como un Estado aparte.' : '') + '</p>' : '');
  }

  const limpia = () => { for (const p of S?.piezas || []) URL.revokeObjectURL(p.url); S = null; };

  function pintaMedio() {
    const r = raiz(); if (!r || S.tipo !== 'foto') return;
    S.sel = Math.min(Math.max(0, S.sel), S.piezas.length - 1);
    const p = S.piezas[S.sel];
    r.querySelector('.ep-marco').innerHTML = p.video ? '<video src="' + p.url + '" muted loop autoplay playsinline></video>' : '<img src="' + p.url + '" alt="">';
    r.querySelector('.ep-minis').innerHTML = S.piezas.map((x, i) => '<div class="ep-mini' + (i === S.sel ? ' on' : '') + '"><button type="button" data-ep-ver="' + i + '" aria-label="Ver la ' + (i + 1) + '">'
      + (x.video ? '<video src="' + x.url + '" muted preload="metadata"></video>' : '<img src="' + x.url + '" alt="">') + '</button>'
      + '<button type="button" class="ep-quita" data-ep-quita="' + i + '" aria-label="Quitar la ' + (i + 1) + '">×</button></div>').join('')
      + (S.piezas.length < MAX_PIEZAS ? '<button type="button" class="ep-mas" data-ep-elige aria-label="Añadir fotos o videos">' + svg('mas') + '</button>' : '');
  }
  function pintaRedes() {
    const r = raiz(); if (!r) return;
    const n = S.conteo?.conteo?.todos?.total, fila = (ico, nombre, como, marca, motivo, attr) => '<label class="ep-red' + (motivo ? ' no' : '') + '">' + svg(ico)
      + '<span><b>' + esc(nombre) + (como ? ' · ' + esc(como) : '') + '</b>' + (motivo ? '<small>' + esc(motivo) + '</small>' : '') + '</span>'
      + '<input type="checkbox" ' + attr + (marca ? ' checked' : '') + (motivo ? ' disabled' : '') + '></label>';
    r.querySelector('.ep-redes').innerHTML = '<label class="ep-red">' + svg('whatsapp') + '<span><b>WhatsApp · Estado</b><small>'
      + (S.error ? esc(S.error) : n == null ? 'Contando contactos…' : n.toLocaleString('en-US') + (n === 1 ? ' contacto' : ' contactos') + (S.conteo.listo ? '' : S.modo === 'programar' ? ' · WhatsApp debe estar conectado a esa hora' : ' · sale al reconectar WhatsApp')) + '</small></span><input type="checkbox" checked disabled></label>'
      + (S.tipo === 'foto' ? REDES.filter(x => x.red !== 'tiktok' || S.redes?.tiktok?.lista).map(x => { const m = motivoDeRed(x, S); return fila(x.red, x.nombre, x.como, !m && S.marcadas.has(x.id), m, 'data-ep-red="' + x.id + '"'); }).join('') : '');
    const total = 1 + (S.tipo === 'foto' ? puestas().length : 0), b = r.parentElement.querySelector('[data-ep-publica]');
    const programar = S.modo === 'programar';
    b.disabled = S.ocupado || !n || Boolean(S.error) || (programar && !S.puede);
    b.textContent = S.ocupado ? 'Preparando…' : programar ? 'Programar' : total > 1 ? 'Publicar en ' + total + ' sitios' : 'Publicar';
  }
  function pintaTexto() {
    const t = raiz()?.querySelector('.ep-lienzo'); if (!t) return;
    t.style.background = paleta[S.color]; t.firstElementChild.style.fontFamily = fuentes[S.fuente];
    raiz().querySelectorAll('[data-ep-color]').forEach((b, i) => b.setAttribute('aria-pressed', String(i === S.color)));
  }

  async function suma(archivos) {
    const s = S;
    for (const f of archivos) {
      if (s.piezas.length >= MAX_PIEZAS) { avisa('Máximo ' + MAX_PIEZAS + ' por tanda', 'Publique estas y siga con las demás.'); break; }
      const video = !/^image\//.test(f.type), problema = video ? await problemaVideo(f) : '';
      if (S !== s) return;
      if (problema) { avisa('«' + f.name + '» no se puede publicar', problema); continue; }
      s.piezas.push({ blob: f, url: URL.createObjectURL(f), video });
    }
  }

  function abre(tipo, datos = {}) {
    const m = abreModal('<div class="mtapa"><b>' + (tipo === 'texto' ? 'Estado de texto' : 'Publicar') + '</b><button class="cerrarm" data-cerrar aria-label="Cerrar">×</button></div>'
      + '<div class="mcuerpo ep" data-ep="' + S.id + '">'
      + (tipo === 'texto'
        ? '<div class="ep-izq"><div class="ep-lienzo"><textarea maxlength="700" placeholder="Escribe un estado" aria-label="Texto del estado"></textarea></div></div>'
        : '<div class="ep-izq"><div class="ep-marco"></div></div>')
      + '<div class="ep-der">'
      + (tipo === 'texto'
        ? '<div class="ep-colores">' + paleta.map((c, i) => '<button type="button" data-ep-color="' + i + '" style="background:' + c + '" aria-label="Color ' + (i + 1) + '"></button>').join('')
          + '<button type="button" class="btn-linea" data-ep-fuente>' + svg('letra') + 'Cambiar letra</button></div>'
        : '<div class="ep-minis"></div><textarea class="ep-pie" rows="3" maxlength="700" placeholder="Escribe un texto (opcional)" aria-label="Texto que acompaña"></textarea>'
          + '<p class="ep-nota">En las historias de Instagram y Facebook el texto no se ve.</p>')
      + '<div class="ep-cuando"></div><div class="ep-redes"></div></div></div>'
      + '<div class="mpatas"><button class="btn-linea" data-cerrar>Cancelar</button><button class="btn-solido" data-ep-publica>Publicar</button></div>');
    const caja = (m?.querySelector ? m : document.getElementById('modal')).querySelector('.caja'); caja.classList.add('ep-caja');
    // Sobre el contenido y no sobre la caja: la caja se reutiliza en otras ventanas y acumularía escuchas.
    for (const zona of caja.querySelectorAll('.ep, .mpatas')) { zona.addEventListener('click', alPulsar); zona.addEventListener('change', alMarcar); }
    if (tipo === 'texto') {
      const t = caja.querySelector('textarea'); t.value = datos.texto || '';
      pintaTexto(); t.focus();
    } else pintaMedio();
    pintaCuando(); pintaRedes();
    void cuenta(S);
    const s = S;
    void Promise.resolve(programable()).catch(() => false).then(si => { if (S !== s) return; s.puede = si === true; pintaCuando(); pintaRedes(); });
  }
  function alPulsar(ev) {
    const b = ev.target.closest('button'); if (!b || !S || S.ocupado) return;
    if (b.dataset.epVer) { S.sel = Number(b.dataset.epVer); return pintaMedio(); }
    if (b.dataset.epQuita) {
      const [p] = S.piezas.splice(Number(b.dataset.epQuita), 1); URL.revokeObjectURL(p.url);
      if (!S.piezas.length) return cierraModal();
      pintaMedio(); pintaCuando(); return pintaRedes();
    }
    if ('epElige' in b.dataset) return elige();
    if (b.dataset.epColor) { S.color = Number(b.dataset.epColor); return pintaTexto(); }
    if ('epFuente' in b.dataset) { S.fuente = (S.fuente + 1) % fuentes.length; return pintaTexto(); }
    if ('epPublica' in b.dataset) void publica();
  }
  function alMarcar(ev) {
    const d = ev.target.dataset || {};
    if (!S) return;
    // Al repintar se pierde el control que tenía el foco: se le devuelve.
    if (d.epCuando) { S.modo = d.epCuando; pintaCuando(); raiz()?.querySelector('[data-ep-cuando="' + S.modo + '"]')?.focus(); return pintaRedes(); }
    if ('epDia' in d) { S.dia = ev.target.value; return; }
    if ('epHora' in d) { S.hora = ev.target.value; return; }
    const id = d.epRed; if (!id) return;
    if (ev.target.checked) S.marcadas.add(id); else S.marcadas.delete(id);
    try { localStorage.setItem(CLAVE, JSON.stringify([...S.marcadas])); } catch { /* sin memoria entre visitas */ }
    pintaRedes();
  }
  async function cuenta(s) {
    const r = await llama({ action: 'statusAudience', dias: 180 });
    if (S !== s) return;
    if (r.ok) { s.conteo = r.data || {}; s.redes = s.conteo.redes || {}; s.error = s.conteo.linea ? '' : 'Vincule WhatsApp en Conectar redes'; }
    else s.error = r.error || 'No se pudo contar';
    pintaRedes();
  }
  const nuevo = (tipo, cuando) => {
    limpia();
    // Hoy: el cuarto de hora que viene, con media hora de margen. Otro día: a las 9 de la mañana.
    const hoy = local(ahora()).slice(0, 10), pronto = local(Math.ceil((ahora() + 30 * 60000) / 900000) * 900000);
    // Casi a medianoche «lo que viene» ya es mañana: el día de hoy no vale.
    const dia = cuando?.dia > hoy ? cuando.dia : pronto.slice(0, 10), hora = cuando?.dia > hoy ? '09:00' : pronto.slice(11, 16);
    S = { id: crypto.randomUUID(), tipo, piezas: [], sel: 0, color: 0, fuente: 0, conteo: null, redes: null, error: '', ocupado: false, marcadas: new Set(guardadas()),
      puede: null, modo: cuando?.programar ? 'programar' : 'ahora', dia, hora };
    return S;
  };

  // El campo de archivos vive siempre en la página: creado al vuelo, Edge perdía la primera selección.
  function elige() {
    if (!entrada) {
      entrada = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*,video/mp4', multiple: true, hidden: true, id: 'stcArchivo' });
      entrada.onchange = async () => {
        const elegidos = [...entrada.files]; entrada.value = '';
        if (!elegidos.length) return;
        const yaAbierta = Boolean(raiz()) && document.getElementById('modal')?.classList.contains('on') && S.tipo === 'foto';
        if (!yaAbierta) nuevo('foto', pendiente);
        await suma(elegidos);
        if (!S?.piezas.length) return;
        if (yaAbierta) { pintaMedio(); pintaCuando(); pintaRedes(); } else abre('foto');
      };
      document.body.append(entrada);
    }
    entrada.click();
  }

  async function publica() {
    const s = S, r = raiz(); if (!s || s.ocupado || !r) return;
    const texto = r.querySelector('textarea').value.trim();
    if (s.tipo === 'texto' && !texto) return avisa('Falta el texto', 'Escriba algo para publicar.');
    let publicarAt = '';
    if (s.modo === 'programar') {
      if (!s.puede) return;
      const ms = Date.parse(s.dia + 'T' + s.hora + ':00-04:00'), falta = ms - ahora();
      if (!(falta >= ANTES_MS && falta <= DESPUES_MS)) return avisa('Elija otro día u otra hora', 'Se puede programar entre 10 minutos y 30 días desde ahora.');
      publicarAt = new Date(ms).toISOString();
    }
    s.ocupado = true; pintaRedes();
    try {
      // Las fotos de un chat se vuelven a comprobar al publicar: el permiso pudo cambiar con la ventana abierta.
      const chats = [...new Set((s.tipo === 'foto' ? s.piezas : []).map(p => p.origen?.permiso_conversacion).filter(Boolean))];
      for (const chat of chats) {
        if (await permiso(chat)) continue;
        s.ocupado = false; if (S === s) pintaRedes();
        return;
      }
      // Cancelar y abrir otro cuadro no es seguir en esta ventana.
      const sigueAqui = () => S === s && r.isConnected && document.getElementById('modal')?.classList.contains('on');
      if (chats.length && !sigueAqui()) { s.ocupado = false; return; }
      if (publicarAt) {
        const otras = REDES.filter(x => puestas().includes(x.id)).map(x => x.nombre);
        const si = await confirma('¿Programar ' + (s.piezas.length > 1 ? 'estas ' + s.piezas.length + ' publicaciones' : 'esta publicación') + ' para el ' + cuandoRD(publicarAt)
          + '? Sale a todos los contactos (' + s.conteo.conteo.todos.total.toLocaleString('en-US') + ')' + (otras.length ? ' y en ' + otras.join(', ') : '') + '.');
        if (!si || !sigueAqui()) { s.ocupado = false; if (S === s) pintaRedes(); return; }
      }
      const redes = s.tipo === 'foto' ? puestas() : [], piezas = s.tipo === 'foto' ? s.piezas : [null], grupo = crypto.randomUUID();
      await encola(piezas.map((p, i) => ({ id: crypto.randomUUID(), created_at: new Date(Date.now() + i).toISOString(), kind: p ? p.video ? 'video' : 'image' : 'text',
        blob: p?.blob || null, ...p?.origen, text: texto,
        // Dentro de «audience» viaja al servidor aunque lo mande una pestaña con el código anterior.
        audience: { audience: 'todos', ...(publicarAt && { publicar_at: publicarAt }) }, ...(publicarAt && { publicar_at: publicarAt }), ...(redes.length ? { redes, grupo: { id: grupo, n: piezas.length, i } } : {}),
        audience_label: 'Todos los contactos', number: s.conteo.linea, total: s.conteo.conteo.todos.total, color: paleta[s.color], font: s.fuente })));
      if (S === s) { cierraModal(); limpia(); }
    } catch (e) {
      avisa('No se pudo guardar la publicación', String(e?.message || e));
      s.ocupado = false; if (S === s) pintaRedes();
    }
  }

  return {
    /** `origen`: de qué chat y de qué mensajes salieron, en el mismo orden que las fotos. Viaja hasta el servidor. */
    foto(blobs, origen, cuando) {
      pendiente = cuando || null;
      if (!blobs?.length) return elige();
      nuevo('foto', cuando); S.piezas = blobs.slice(0, MAX_PIEZAS).map((b, i) => ({ blob: b, url: URL.createObjectURL(b), video: /^video\//.test(b.type),
        ...(origen && { origen: { permiso_conversacion: origen.conversacion, permiso_mensaje: origen.mensajes[i] } }) }));
      abre('foto');
    },
    texto(texto = '', cuando) { nuevo('texto', cuando); abre('texto', { texto }); },
  };
}
