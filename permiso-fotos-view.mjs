// «Permiso de fotos»: la marca del chat, el detalle, pedir el permiso, el freno al publicar y los pendientes (acción permisoFotos).
// El servidor decide el estado; aquí se enseña y se frena. Con un servidor anterior no se enseña nada y todo sigue como antes.

const ZONA = 'America/Santo_Domingo';
const VIGENCIA = 60000;   // la lista leída sirve un minuto
const ANTERIOR_MS = 60000;   // a un servidor anterior se le vuelve a preguntar pasado un minuto
const MINIMO = 20, MAXIMO = 900;   // letras de la pregunta
const BOTONES = ['Sí, publíquenlas', 'Prefiero que no'];
// Una fecha sin hora es de aquí: leída como UTC saldría el día anterior.
const fecha = v => new Date(/^\d{4}-\d\d-\d\d$/.test(String(v || '')) ? v + 'T12:00:00-04:00' : v || NaN);
const cuando = (v, o = { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) => {
  const d = fecha(v);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('es-DO', { timeZone: ZONA, ...o });
};
// «Esperar» ya cumplido: el servidor manda publicar: true y no hay nada que frenar.
const permitido = r => r?.estado === 'si' ? r.publicar !== false : r?.estado === 'esperar' && r.publicar === true;

/** La marca de un estado; vacía si se puede publicar. */
export function textoMarca(r, ahora = Date.now()) {
  if (permitido(r)) return '';
  if (r.estado === 'no' || r.estado === 'si') return 'No publicar sus fotos';
  if (r.estado !== 'esperar') return 'Pregunte antes de publicar';
  return fecha(r.desde).getTime() > ahora ? 'No publicar hasta el ' + cuando(r.desde, { day: 'numeric', month: 'long' }) : 'No publicar todavía';
}

// La primera que coincida manda: lo de menores va delante.
const CLASES = [[/\bxv\b|quince|\b15 a[nñ]os/i, 'de quince años', true], [/infant|beb[eé]|\bni[nñ][oa]s?\b|bautiz|a[nñ]ito/i, 'infantil', true],
  [/pareja/i, 'de pareja'], [/boda/i, 'de boda'], [/gradua/i, 'de graduación'], [/embaraz|matern/i, 'de embarazo'], [/cumplea/i, 'de cumpleaños']];
export function claseDeSesion(...fuentes) {
  const t = fuentes.filter(Boolean).join(' · ');
  const [, de = '', menor = false] = CLASES.find(([patron]) => patron.test(t)) || [];
  return { de: de ? ' ' + de : '', menor };
}

const NO_ES_NOMBRE = ['cliente', 'mostrador', 'contado', 'varios', 'general', 'publico', 'anonimo', 'sin', 'sr', 'sra', 'srta', 'don', 'doña', 'dr', 'dra', 'lic', 'ing', 'mami', 'papi', 'mama', 'mamá', 'papa', 'papá'];
/** El primer nombre, solo si parece un nombre: ni apodos con números o emojis, ni «Cliente». */
export function primerNombre(nombre) {
  const p = String(nombre || '').trim().split(/\s+/)[0];
  if (!/^\p{L}[\p{L}'’-]+$/u.test(p) || NO_ES_NOMBRE.includes(p.toLowerCase())) return '';
  return p === p.toLowerCase() || p === p.toUpperCase() ? p[0].toUpperCase() + p.slice(1).toLowerCase() : p;
}

export function textoPedido(nombre, clase, menor) {
  const inicio = '¡Hola' + (nombre ? ', ' + nombre : '') + '! Le saludamos de D\' Carela. Nos encantó cómo quedaron las fotos de ';
  return inicio + (menor
    ? (clase.de ? 'la' : 'su') + ' sesión' + clase.de + '. Como aparece un menor, necesitamos el permiso de su madre, padre o tutor. ¿Nos autoriza a publicar algunas en nuestro Estado y redes?'
    : 'su sesión' + clase.de + '. ¿Nos permite publicar algunas en nuestro Estado y redes?')
    + ' Si prefiere que no, no hay ningún problema: solo díganos.';
}

// Lo que dijo el cliente viene en `dicho`. `texto` es una explicación del sistema y nunca se cita.
const porVoz = r => r.origen === 'voz' || !!r.dicho_voz;
const rotuloDicho = r => porVoz(r) ? 'Dijo en una nota de voz' : r.dicho ? 'Lo que escribió' : '';
const enAviso = r => porVoz(r) ? ' Dijo en una nota de voz' + (r.dicho ? ': «' + r.dicho + '»' : '.') : r.dicho ? ' Escribió: «' + r.dicho + '»' : '';
const yaPreguntado = r => r.estado === 'duda' && r.origen === 'pregunta';
const sePuedePedir = r => (r.estado === 'si' || r.estado === 'duda') && !yaPreguntado(r);
const boton = (que, texto, clase = 'btn-linea', extra = '') => '<button type="button" class="' + clase + ' pf-boton" data-pf="' + que + '"' + extra + '>' + texto + '</button>';

export function creaPermisoFotos({ llama, esc, avisa, confirma, abreModal, cierraModal, urlDeMedio, datosPedido, activo, jefe,
  uuid = () => globalThis.crypto.randomUUID(), tope = 30000, repinta = () => {}, cambioLista = () => {}, doc = globalThis.document, ahora = Date.now }) {
  const chats = new Map();
  const lista = { datos: null, volantes: null, fallo: false, sinVolantes: false, leido: 0, version: 0 };
  // `conocido`: el servidor ya contestó bien alguna vez. `anteriorHasta`: hasta cuándo se le tiene por anterior.
  let conocido = false, anteriorHasta = 0, sesion = 0;
  const viejo = () => ahora() < anteriorHasta;
  const $ = id => doc.getElementById(id);
  const estado = id => chats.get(id) || chats.set(id, { r: null, fallo: null, version: 0, pide: null, ultimo: undefined, firma: '', pedido: null, ocupado: false }).get(id);
  const abierto = () => $('permisoMarca')?.getAttribute('data-chat');
  // Solo cuenta lo que contesta hoy la entrada a una acción que no conoce. Cualquier otro fallo es «no se pudo comprobar».
  const esAnterior = r => !conocido && !r.ok && r.status === 503 && r.code === 'migration_in_progress';
  // `limite`: para lo que escribe o envía. Al vencer no se sabe si quedó hecho.
  const manda = async (cuerpo, limite) => {
    let reloj;
    try {
      const pide = llama({ action: 'permisoFotos', ...cuerpo });
      if (!limite) return await pide;
      return await Promise.race([pide, new Promise(res => { reloj = setTimeout(() => res({ ok: false, tiempo: true, error: 'El servidor no contestó a tiempo.' }), limite); })]);
    } catch (e) { return { ok: false, red: true, error: String(e?.message || e) }; }
    finally { clearTimeout(reloj); }
  };

  const htmlMarca = s => {
    if (!s || viejo()) return '';
    const t = s.r ? textoMarca(s.r, ahora()) : '';
    return (t ? '<button type="button" class="pf-marca pf-' + esc(s.r.estado) + '" aria-haspopup="dialog">' + esc(t) + '</button>' : '')
      + (s.fallo ? '<span class="pf-sin">No se pudo comprobar el permiso</span><button type="button" class="pf-releer" data-pf="releer">Reintentar</button>' : '');
  };
  function pintaMarca(id) {
    if (abierto() !== id) return;
    const s = chats.get(id), h = $('permisoMarca'), html = htmlMarca(s), ya = h.querySelector('.pf-marca');
    // Se cambia por dentro para que el foco no se pierda.
    if (ya && html && !s.fallo && h.children.length === 1) {
      const nuevo = doc.createElement('div');
      nuevo.innerHTML = html;
      ya.className = nuevo.firstChild.className;
      ya.textContent = nuevo.firstChild.textContent;
    } else if (h.innerHTML !== html) {
      const tenia = h.contains?.(doc.activeElement);
      h.innerHTML = html;
      if (tenia) h.querySelector('button')?.focus?.({ preventScroll: true });
    }
    const menu = $('masPermiso');
    if (menu) menu.hidden = viejo() || !(conocido || s?.fallo);
  }

  function htmlDetalle(id, s) {
    const r = s.r;
    if (!r) return s.fallo ? '<p class="aviso" role="alert">No se pudo leer el permiso. Revise la conexión.</p>' + boton('reintentar', 'Reintentar') : '<p class="aviso">Consultando…</p>';
    const marca = textoMarca(r, ahora()), dicho = r.preguntado_at || r.mensaje_at || r.desde;
    let h = s.fallo ? '<p class="aviso" role="alert">No se pudo comprobar el permiso ahora.</p>' + boton('reintentar', 'Reintentar') : '';
    h += '<p class="pf-estado pf-' + esc(r.estado) + '">' + (marca ? esc(marca) : 'No hay nada anotado en contra.') + '</p>';
    if (yaPreguntado(r)) h += '<p>Ya se le preguntó' + (cuando(dicho) ? ' el ' + esc(cuando(dicho, { day: 'numeric', month: 'short' })) : '') + '. Falta su respuesta.</p>';
    else if (rotuloDicho(r)) h += '<p class="pf-rotulo">' + rotuloDicho(r) + (r.mensaje_at ? ' · ' + esc(cuando(r.mensaje_at)) : '') + '</p>' + (r.dicho ? '<blockquote>' + esc(r.dicho) + '</blockquote>' : '');
    const botones = (r.estado !== 'no' ? boton('no', 'Marcar: no publicar', 'btn-linea', s.ocupado ? ' disabled' : '') : '')
      + (r.puede_levantar && !permitido(r) ? boton('si', 'Sí se pueden publicar', 'btn-linea', s.ocupado ? ' disabled' : '') : '');
    if (botones) h += '<div class="pf-botones">' + botones + '</div>';
    return h + (sePuedePedir(r) && datosPedido(id)?.canal ? '<div class="pf-pedir">' + boton('pedir', 'Pedir permiso', 'btn-solido') + '</div>' : '');
  }
  const cuadro = id => {
    const m = $('modal'), c = m?.classList.contains('on') && m.querySelector('.pf-det:not(.pf-hoja)');
    return c && c.getAttribute('data-pf-chat') === id ? c : null;
  };
  function pintaDetalle(id) {
    const c = cuadro(id);
    if (!c) return;
    const tenia = c.contains?.(doc.activeElement) ? doc.activeElement.getAttribute('data-pf') : null;
    c.innerHTML = htmlDetalle(id, estado(id));
    if (tenia !== null) (c.querySelector('[data-pf="' + tenia + '"]') || $('modal').querySelector('.caja'))?.focus?.({ preventScroll: true });
  }

  function aplica(id, s, r) {
    if (esAnterior(r)) {
      anteriorHasta = ahora() + ANTERIOR_MS;
      s.r = s.fallo = null;
    } else if (r.ok) { conocido = true; anteriorHasta = 0; s.r = r; s.fallo = null; }
    else s.fallo = r;
    pintaMarca(id);
    pintaDetalle(id);
    const firma = s.r && textoMarca(s.r, ahora()) ? textoMarca(s.r, ahora()) + '\n' + s.r.mensaje_id : '';
    if (firma !== s.firma) { s.firma = firma; repinta(id); }
  }
  // Una lectura a la vez por chat: quien pregunte mientras tanto espera la misma.
  function lee(id) {
    const s = estado(id);
    if (s.pide) return s.pide;
    const version = ++s.version, mia = sesion;
    return s.pide = (async () => {
      const r = await manda({ operation: 'lee', conversation_id: id });
      if (mia !== sesion) return { ok: false };
      // Ya la pisó otra lectura o una marca: vale lo más nuevo.
      if (s.version !== version) return s.pide || (s.ocupado || !s.r ? lee(id) : s.r);
      s.pide = null;
      aplica(id, s, r);
      return r;
    })();
  }
  const invalida = s => { s.version++; s.pide = null; };

  async function puedePublicar(id) {
    if (!activo() || viejo()) return true;
    const r = await lee(id);
    if (esAnterior(r)) return true;
    if (!r.ok) { avisa('No se publicó', 'No se pudo comprobar el permiso de fotos. Revise la conexión e inténtelo otra vez.'); return false; }
    if (permitido(r)) return true;
    avisa('No se puede publicar', textoMarca(r, ahora()) + '.' + (yaPreguntado(r) ? '' : enAviso(r)));
    return false;
  }

  async function marca(id, valor) {
    const s = estado(id), mia = sesion, leido = s.r?.visto;
    if (s.ocupado) return;
    // Se confirma levantar un freno, y también ponerlo si quien lo toca no puede quitarlo después.
    const pregunta = valor === 'si' ? ['¿Confirma que sus fotos sí se pueden publicar?', 'Sí, se pueden']
      : !jefe() && ['Solo el dueño o un administrador puede quitar esta marca. ¿Marcar que no se publiquen sus fotos?', 'Sí, marcar'];
    if (pregunta) {
      if (!await confirma(pregunta[0], { si: pregunta[1], no: 'No' })) return;
      if (mia !== sesion || abierto() !== id) return avisa('No se anotó', 'Cambió la conversación antes de confirmarlo.');
    }
    // El «sí» vale para lo que esta persona tenía delante al pulsar: si entró algo más, el servidor no lo anota.
    const visto = valor === 'si' ? leido : undefined;
    s.ocupado = true; invalida(s); pintaDetalle(id);
    const r = await manda({ operation: 'marca', conversation_id: id, valor, ...(visto ? { visto } : {}) }, tope);
    if (mia !== sesion) return;
    s.ocupado = false; invalida(s);
    if (r.ok) { aplica(id, s, r); lista.leido = 0; avisa('Anotado', textoMarca(r, ahora()) || 'Se pueden publicar sus fotos.'); return; }
    const duda = r.red || r.tiempo || r.incompleta || r.outcomeUnknown || r.status >= 500;
    if (r.status === 403) avisa('No se guardó', 'Solo el dueño o un administrador puede marcar que sí.');
    else if (r.code === 'permiso_cambio') avisa('No se guardó', 'Llegó algo nuevo de esta persona. Léalo y vuelva a marcarlo.');
    else if (duda) avisa('Sin confirmar', 'No llegó la respuesta. Revise la marca antes de repetirlo.');
    else avisa('No se guardó', r.error || 'El servidor no lo aceptó.');
    pintaDetalle(id);
    if (duda || r.code === 'permiso_cambio') await lee(id);
  }

  // ---- La hoja «Pedir permiso». Nada sale sin tocar «Enviar». ----
  const laHoja = id => {
    const m = $('modal'), c = m?.classList.contains('on') && m.querySelector('.pf-hoja');
    return c && c.getAttribute('data-pf-chat') === id ? c : null;
  };
  const datosDe = d => ({ clase: claseDeSesion(d.combo, d.categoria, d.servicio), nombre: primerNombre(d.nombre), fija: d.canal === 'oficial' && !!d.fueraDeVentana });
  const cabe = t => t.trim().length >= MINIMO && t.trim().length <= MAXIMO;
  const htmlBotones = () => BOTONES.map(b => '<div class="pf-respuesta">' + b + '</div>').join('');
  const htmlVista = (canal, texto) => canal === 'oficial'
    ? '<div class="pf-globo">' + esc(texto) + '</div>' + htmlBotones()
    : '<div class="pf-globo">' + esc(texto + '\n\n' + BOTONES.map((b, i) => 'Responda ' + (i + 1) + ': ' + b).join('\n')) + '</div><p class="pf-rotulo">Por este WhatsApp no salen botones: el cliente responde con el número.</p>';
  // Se cambia solo lo que depende de lo escrito: rehacer la hoja quitaría el foco.
  function pintaHoja(id) {
    const c = laHoja(id), p = chats.get(id)?.pedido, d = c && p && datosPedido(id);
    if (!d) return;
    const { fija } = p, largo = p.texto.trim().length;
    if (!fija) {
      c.querySelector('[data-pf-cuenta]').textContent = largo + ' letras (de ' + MINIMO + ' a ' + MAXIMO + ')';
      c.querySelector('.pf-vista').innerHTML = htmlVista(d.canal, p.texto);
    }
    // Sin confirmar: se repite lo mismo, porque lleva el mismo identificador.
    if (p.incierto) {
      c.querySelector('[data-pf-texto]')?.setAttribute('readonly', '');
      c.querySelector('[data-pf-menor]').setAttribute('disabled', '');
    }
    c.querySelector('[data-pf-error]').textContent = p.error;
    const b = c.querySelector('[data-pf="enviar"]');
    b.textContent = p.enviando ? 'Enviando…' : 'Enviar';
    if (p.enviando || !fija && !cabe(p.texto)) b.setAttribute('disabled', ''); else b.removeAttribute('disabled');
  }
  // `seguir` repinta el mismo pedido (cambió la forma de envío) sin perder lo escrito.
  function hoja(id, seguir = false) {
    const s = estado(id), d = datosPedido(id);
    if (!d?.canal || !s.r || !sePuedePedir(s.r)) return;
    const { clase, nombre, fija } = datosDe(d);
    // Un intento sin confirmar se conserva: repetirlo lleva el mismo identificador y el servidor no lo manda dos veces.
    if (!seguir && !s.pedido?.incierto && !s.pedido?.enviando) s.pedido = { id: uuid(), menor: clase.menor, texto: textoPedido(nombre, clase, clase.menor), enviando: false, incierto: false, error: '' };
    const p = s.pedido;
    p.fija = fija;   // lo que la persona ve; si al enviar ya no es así, no sale
    abreModal('<div class="mtapa"><b>Pedir permiso</b><button type="button" class="cerrarm" data-cerrar aria-label="Cerrar">×</button></div>'
      + '<div class="mcuerpo pf-det pf-hoja" data-pf-chat="' + esc(id) + '">'
      + '<label class="pf-menor"><input type="checkbox" data-pf-menor' + (p.menor ? ' checked' : '') + '> Aparece un menor</label>'
      + (fija ? '<p>Pasaron más de 24 horas desde que escribió. Saldrá la plantilla aprobada, con su texto fijo: aquí no se puede cambiar.</p><p class="pf-rotulo">Debajo lleva estos dos botones:</p>' + htmlBotones() + '<p class="pf-rotulo">Si aparece un menor, que responda su madre, padre o tutor.</p>'
        : '<label class="pf-rotulo">Mensaje<textarea rows="8" maxlength="' + MAXIMO + '" data-pf-texto>' + esc(p.texto) + '</textarea></label><p class="pf-rotulo" data-pf-cuenta></p>'
          + '<p class="pf-rotulo">Así lo verá el cliente:</p><div class="pf-vista"></div>')
      + '<p class="aviso" role="alert" data-pf-error></p><div class="pf-botones"><button type="button" class="btn-linea pf-boton" data-cerrar>Cancelar</button>' + boton('enviar', 'Enviar', 'btn-solido') + '</div></div>');
    const c = laHoja(id);
    c.querySelector('.pf-botones [data-cerrar]').onclick = cierraModal;
    c.onclick = ev => { if (ev.target.closest?.('[data-pf="enviar"]')) void envia(id); };
    c.oninput = ev => { if (ev.target.hasAttribute?.('data-pf-texto')) { s.pedido.texto = ev.target.value; pintaHoja(id); } };
    c.onchange = ev => { if (ev.target.hasAttribute?.('data-pf-menor')) void cambiaMenor(id, !!ev.target.checked); };
    pintaHoja(id);
  }
  async function cambiaMenor(id, menor) {
    const s = estado(id), p = s.pedido, d = datosPedido(id);
    if (!p || !d || p.incierto) return;
    const { clase, nombre } = datosDe(d), { fija } = p, nuevo = textoPedido(nombre, clase, menor);
    const sinTocar = fija || p.texto === textoPedido(nombre, clase, p.menor);
    p.menor = menor;
    if (!sinTocar && !await confirma('Usted cambió el mensaje. ¿Poner el otro texto en su lugar?', { si: 'Cambiarlo', no: 'Dejar el mío' })) return;
    if (s.pedido !== p) return;
    p.texto = nuevo;
    const caja = !fija && laHoja(id)?.querySelector('[data-pf-texto]');
    if (caja) caja.value = nuevo;
    pintaHoja(id);
  }
  async function envia(id) {
    const s = estado(id), p = s.pedido, mia = sesion, d = datosPedido(id);
    if (!p || p.enviando) return;
    if (!d || abierto() !== id) return avisa('No se envió', 'Cambió la conversación.');
    const falla = texto => { p.error = texto; if (laHoja(id)) pintaHoja(id); else avisa('Pedir permiso', texto); };
    if (p.incierto && s.r && yaPreguntado(s.r)) return falla('La pregunta ya consta. Mire el chat antes de repetir.');
    if (!s.r || !sePuedePedir(s.r)) return falla('No se envió: el permiso de este cliente cambió. Revise la marca.');
    const { fija } = datosDe(d);
    if (fija !== p.fija) {
      p.fija = fija; p.error = 'Cambió la forma de envío. Revise antes de enviar.';
      return hoja(id, true);
    }
    if (!fija && !cabe(p.texto)) return;
    p.enviando = true; p.error = ''; pintaHoja(id);
    const r = await manda({ operation: 'pregunta', conversation_id: id, texto: p.texto.trim(), menor: p.menor, request_id: p.id }, tope);
    if (mia !== sesion) return;
    p.enviando = false;
    if (!r.ok) {
      const dudoso = !!(r.red || r.tiempo || r.incompleta || r.abortado || r.outcomeUnknown || r.status >= 500);
      p.incierto = p.incierto || dudoso;   // una vez en duda, sigue así hasta un ok
      const motivo = r.error || 'El servidor no lo aceptó.';
      falla(dudoso ? 'No se sabe si salió. Mire el chat antes de repetir.' : p.incierto ? motivo + ' Mire el chat antes de repetir.' : 'No se envió. ' + motivo);
      if (dudoso) void lee(id);
      return;
    }
    s.pedido = null; lista.leido = 0; invalida(s);
    if (laHoja(id)) cierraModal();
    avisa('Pregunta enviada', r.modo === 'plantilla' ? 'Salió con la plantilla aprobada.' : r.modo === 'botones' ? 'Salió con botones de respuesta.' : 'Salió como texto.');
    const estadoNuevo = r.estado || 'duda';
    aplica(id, s, { ...s.r, estado: estadoNuevo, origen: r.origen || 'pregunta', publicar: estadoNuevo === 'si' && s.r.publicar, texto: '', dicho: null, mensaje_id: null, mensaje_at: new Date(ahora()).toISOString() });
    await lee(id);
  }

  function detalle(id) {
    if (!activo() || viejo()) return;
    const s = estado(id);
    abreModal('<div class="mtapa"><b>Permiso de fotos</b><button type="button" class="cerrarm" data-cerrar aria-label="Cerrar">×</button></div>'
      + '<div class="mcuerpo pf-det" data-pf-chat="' + esc(id) + '"></div>');
    const c = cuadro(id);
    c.onclick = ev => {
      const que = ev.target.closest?.('[data-pf]')?.getAttribute('data-pf');
      if (que === 'no' || que === 'si') void marca(id, que);
      else if (que === 'pedir') hoja(id);
      else if (que === 'reintentar') { s.fallo = null; void lee(id); pintaDetalle(id); }
    };
    pintaDetalle(id);
    // Se lee otra vez al abrirlo: pudo preguntarse o marcarse desde que se abrió el chat.
    void lee(id);
  }

  // ---- Pendientes y volantes frenados ----
  const hayLista = () => activo() && !viejo() && !!(lista.datos || lista.fallo && conocido);
  // Un «esperar» ya cumplido no es un pendiente.
  const cumplido = x => x.estado === 'esperar' && !!x.desde && String(x.desde) <= new Date(ahora()).toLocaleDateString('en-CA', { timeZone: ZONA });
  const filasDeLista = () => (lista.datos?.pendientes || []).filter(x => yaPreguntado(x) || !(x.publicar === true || cumplido(x)));
  function htmlFila(x) {
    const preguntado = yaPreguntado(x), dia = cuando(x.preguntado_at || x.mensaje_at || x.desde, { day: 'numeric', month: 'short' });
    const lineas = preguntado ? [dia && 'Se le preguntó el ' + dia]
      : [porVoz(x) ? 'Dijo en una nota de voz' + (x.dicho ? ': «' + x.dicho + '»' : '') : x.dicho && '«' + x.dicho + '»', cuando(x.mensaje_at || x.desde)];
    return '<li class="pf-item"><div><b>' + esc(x.nombre || 'Sin nombre') + '</b>'
      + '<span class="pf-estado pf-' + esc(x.estado) + '">' + esc(preguntado ? 'Falta su respuesta' : textoMarca({ publicar: false, ...x }, ahora())) + '</span>'
      + lineas.filter(Boolean).map(l => '<span>' + esc(l) + '</span>').join('') + '</div>'
      + '<button type="button" class="btn-linea pf-boton" data-avi-chat="' + esc(x.conversation_id) + '">Abrir chat</button></li>';
  }
  function htmlLista() {
    if (!hayLista()) return '';
    const fallo = lista.fallo ? '<p class="aviso" role="alert">No se pudo leer. Pulse Actualizar.</p>' : '';
    if (!lista.datos) return fallo;
    const filas = filasDeLista();
    let h = fallo + (filas.length ? '<ul>' + filas.map(htmlFila).join('') + '</ul>' : '<p class="pf-rotulo">No hay permisos pendientes.</p>');
    if (jefe() && lista.sinVolantes) h += '<p class="aviso" role="alert">No se pudieron leer las imágenes frenadas. Pulse Actualizar.</p>';
    const vol = jefe() ? lista.volantes || [] : [];
    const cuantos = v => Array.isArray(v) ? v.length : Number(v) || 0;
    if (vol.length) h += '<h3>Imágenes frenadas</h3><p class="pf-rotulo">Alguien que la recibió pidió no publicar. Si es un volante del estudio, márquelo.</p><ul>'
      + vol.map(v => '<li class="pf-item"><img data-pf-medio="' + esc(v.media_id) + '" alt="Imagen frenada"><div><span>Enviada: ' + cuantos(v.enviados) + '</span><span>Pidieron no publicar: ' + cuantos(v.objetan) + '</span></div>'
        + boton('volante', 'Es un volante del estudio', 'btn-linea', ' data-sha="' + esc(v.sha256) + '"') + '</li>').join('') + '</ul>';
    return h;
  }
  function pintaLista() {
    const h = $('pfLista');
    if (!h) return;
    h.innerHTML = htmlLista();
    h.onclick = ev => { const b = ev.target.closest?.('[data-pf="volante"]'); if (b) void volante(b.getAttribute('data-sha')); };
    for (const img of h.querySelectorAll('img[data-pf-medio]')) {
      const falla = () => img.setAttribute('alt', 'No se pudo cargar la imagen');
      Promise.resolve(urlDeMedio(img.getAttribute('data-pf-medio'))).then(url => url ? img.setAttribute('src', url) : falla(), falla);
    }
  }
  async function cargaLista(forzar) {
    if (!activo() || viejo()) return;
    if (!forzar && lista.datos && ahora() - lista.leido < VIGENCIA) return pintaLista();
    const version = ++lista.version;
    const r = await manda({ operation: 'lista' });
    if (version !== lista.version) return;
    if (esAnterior(r)) { anteriorHasta = ahora() + ANTERIOR_MS; lista.datos = null; }
    else if (r.ok) {
      conocido = true; anteriorHasta = 0;
      const v = jefe() ? await manda({ operation: 'volantes' }) : null;
      if (version !== lista.version) return;
      Object.assign(lista, { datos: r, volantes: v?.ok ? v.pendientes : null, sinVolantes: !!v && !v.ok, fallo: false, leido: ahora() });
    } else lista.fallo = true;
    pintaLista();
    cambioLista();
  }
  async function volante(sha256) {
    const mia = sesion;
    if (!await confirma('¿Confirma que esta imagen es un volante del estudio y no la foto de un cliente? Dejará de estar frenada.', { si: 'Sí, es un volante', no: 'No' })) return;
    if (mia !== sesion) return;
    const r = await manda({ operation: 'volante', sha256, valor: true });
    if (mia !== sesion) return;
    if (!r.ok) return avisa('No se guardó', r.status === 403 ? 'Solo el dueño o un administrador puede hacerlo.' : r.error || 'Vuelva a intentarlo.');
    lista.volantes = (lista.volantes || []).filter(v => v.sha256 !== sha256);
    pintaLista();
    // El estado del chat abierto pudo cambiar con esto.
    const id = abierto(), s = id && chats.get(id);
    if (s) { invalida(s); void lee(id); }
    await cargaLista(true);
  }

  return {
    puedePublicar, detalle, cargaLista, pintaLista, hayLista,
    cuentaLista: () => hayLista() && lista.datos ? filasDeLista().length + (jefe() ? (lista.volantes || []).length : 0) : 0,
    /** El sitio de la marca, bajo la cabecera del chat. */
    hueco(c) {
      const id = String(c.id || c._id || '');
      return '<div id="permisoMarca" class="pf-fila" data-chat="' + esc(id) + '" aria-live="polite">' + (activo() ? htmlMarca(chats.get(id)) : '') + '</div>';
    },
    /** Al abrir un chat: conecta la marca y lee una vez. */
    cablea(c) {
      const id = String(c.id || c._id || ''), h = $('permisoMarca');
      if (!activo() || !id || !h) return;
      h.onclick = ev => {
        const b = ev.target.closest?.('button');
        if (b?.getAttribute('data-pf') === 'releer') void lee(id);
        else if (b) detalle(id);
      };
      const s = estado(id);
      s.ultimo = undefined;
      pintaMarca(id);
      if (!viejo()) void lee(id);
    },
    /** Con cada repintado del hilo: vuelve a leer solo si llegó un mensaje suyo o la transcripción de una nota de voz. */
    mira(id, mensajes) {
      const s = chats.get(id);
      if (!s || !activo() || viejo()) return;
      // Sin nada leído (el servidor era anterior): se pregunta ahora.
      if (!s.r && !s.fallo && !s.pide) void lee(id);
      const suyos = mensajes.filter(m => !m.conversation_id || m.conversation_id === id);
      if (!suyos.length) return;
      // Solo las diez últimas: cargar mensajes anteriores no cuenta como novedad.
      const entradas = suyos.filter(x => x.direction === 'in').slice(-10), idDe = x => String(x.id || x._id || x.wamid);
      const k = entradas.length ? idDe(entradas.at(-1)) + '|' + entradas.filter(x => x.audio_transcript || x.transcription).map(idDe).join() : null;
      const antes = s.ultimo;
      s.ultimo = k;
      if (antes === undefined || antes === k || k === null) return;
      invalida(s);
      void lee(id);
    },
    marcaMensaje(id, m) {
      const r = chats.get(id)?.r, t = !viejo() && r?.mensaje_id && [m.id, m._id, m.wamid].includes(r.mensaje_id) ? textoMarca(r, ahora()) : '';
      return t ? '<div class="pf-msg">' + esc(t) + '</div>' : '';
    },
    olvida() {
      sesion++; chats.clear(); conocido = false; anteriorHasta = 0;
      Object.assign(lista, { datos: null, volantes: null, fallo: false, sinVolantes: false, leido: 0 }); lista.version++;
      const h = $('permisoMarca'); if (h) h.innerHTML = '';
      pintaLista();
    },
  };
}
