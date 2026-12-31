// «Estudios de marketing», en Configuración > IA conectada: el dueño pide que se estudie la página pública de un negocio y lee el informe.
// El servidor (crmEstudios) manda los estados y sus frases. El informe lo escribe una IA sobre páginas ajenas: no es de fiar y se pinta solo como texto.
const CADA_MS = 60000;
const ESTADOS = Object.freeze({ espera:['medio', 'En espera'], curso:['', 'Haciéndose'], hecho:['ok', 'Hecho'], fallo:['mal', 'No salió'], cancelado:['', 'Cancelado'] });
const enRD = v => new Date(v).toLocaleString('es-DO', { timeZone:'America/Santo_Domingo', day:'numeric', month:'short', hour:'numeric', minute:'2-digit' });

// Markdown a HTML. Cada trozo se escapa ANTES de convertir nada; un enlace o una imagen quedan como texto con su dirección.
const LISTA = /^([-*+]|\d{1,3}[.)])\s+(.*)$/;
const TITULO = /^(#{1,6})\s+(.*)$/;
const SEPARADOR = /^[-\s:|]+$/;
const esTabla = (lineas, i) => lineas[i].includes('|') && !!lineas[i + 1]?.includes('-') && lineas[i + 1].includes('|') && SEPARADOR.test(lineas[i + 1]);
const esBloque = (lineas, i) => !lineas[i] || lineas[i].startsWith('```') || TITULO.test(lineas[i]) || LISTA.test(lineas[i]) || esTabla(lineas, i);
const celdas = l => l.replace(/^\||\|$/g, '').split('|').map(c => c.trim());

function tabla(lineas, i, enLinea) {
  const fila = (l, et) => '<tr>' + celdas(l).map(c => '<' + et + '>' + enLinea(c) + '</' + et + '>').join('') + '</tr>';
  let j = i + 2, cuerpo = '';
  while (j < lineas.length && lineas[j].includes('|')) cuerpo += fila(lineas[j++], 'td');
  return ['<div class="es-tabla" tabindex="0" role="region" aria-label="Tabla del informe"><table><thead>' + fila(lineas[i], 'th') + '</thead><tbody>' + cuerpo + '</tbody></table></div>', j];
}
function lista(lineas, i, enLinea) {
  const numerada = l => /^\d/.test(l), tipo = numerada(lineas[i]);
  let j = i, items = '';
  while (j < lineas.length && LISTA.test(lineas[j]) && numerada(lineas[j]) === tipo) items += '<li>' + enLinea(lineas[j++].match(LISTA)[2]) + '</li>';
  // Una lista cortada por un párrafo sigue en su número.
  const desde = tipo ? parseInt(lineas[i], 10) : 1;
  return [tipo ? '<ol' + (desde === 1 ? '' : ' start="' + desde + '"') + '>' + items + '</ol>' : '<ul>' + items + '</ul>', j];
}
export function informeHtml(texto, esc) {
  const enLinea = t => esc(t).replace(/!?\[([^\[\]]*)\]\(([^()\s]*(?:\([^()\s]*\)[^()\s]*)?)\)/g, (_, dice, va) => (dice ? dice + ' ' : '') + '(' + va + ')')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  const lineas = String(texto ?? '').split('\n').map(l => l.trim());
  let html = '', i = 0;
  while (i < lineas.length) {
    const l = lineas[i], titulo = l.match(TITULO);
    let trozo = '';
    if (!l || l.startsWith('```')) i++;
    else if (titulo) { const n = Math.min(titulo[1].length + 3, 6); trozo = '<h' + n + '>' + enLinea(titulo[2]) + '</h' + n + '>'; i++; }
    else if (esTabla(lineas, i)) [trozo, i] = tabla(lineas, i, enLinea);
    else if (LISTA.test(l)) [trozo, i] = lista(lineas, i, enLinea);
    else { const junto = [l]; while (++i < lineas.length && !esBloque(lineas, i)) junto.push(lineas[i]); trozo = '<p>' + enLinea(junto.join(' ')) + '</p>'; }
    html += trozo;
  }
  return html;
}

function pintaInterruptor(d) {
  return '<div class="cf-fila"><div class="cf-que"><b>Permitir estudios</b><span>' + (d.encendido ? 'Encendido: se estudian las páginas que usted pida.' : 'Apagado: no se estudia ninguna página.') + '</span></div>'
    + '<div class="cf-control"><input type="checkbox" role="switch" class="cf-sw" data-es-sw aria-label="Estudios de marketing"' + (d.encendido ? ' checked' : '') + (d.puede_cambiar ? '' : ' disabled') + '></div></div>'
    + (d.puede_cambiar ? '' : '<p class="cf-nota">Solo el dueño puede encender, pedir o cancelar estudios.</p>');
}
function pintaEstado(d, esc) {
  return '<p class="cf-nota">Hoy quedan ' + Number(d.quedan_hoy) + ' de ' + Number(d.al_dia) + '. Empieza en unos 15 minutos si ERICK está encendida.</p>'
    + '<p class="ia-corredor' + (d.corredor.estado === 'bien' ? '' : ' medio') + '" role="status">' + esc(d.corredor.dice) + '</p>';
}
function pintaEstudio(e, d, esc) {
  const [tono, nombre] = ESTADOS[e.estado] || ['', e.estado];
  const boton = e.estado === 'hecho' ? '<button type="button" class="btn-linea" data-es-ver="' + esc(e.id) + '">Ver informe</button>'
    : e.estado === 'espera' && d.puede_cambiar ? '<button type="button" class="btn-linea" data-es-cancela="' + esc(e.id) + '">Cancelar</button>' : '';
  return '<li><div class="es-que"><b>' + esc(e.dominio) + '</b><span>' + esc(e.url) + '</span><span>' + esc(e.dice) + '</span><time>' + esc(enRD(e.fin || e.pedido)) + '</time></div>'
    + '<i class="chip ' + tono + '">' + esc(nombre) + '</i>' + boton + '</li>';
}
const pintaLista = (d, esc) => d.estudios.length ? '<ul class="es-lista">' + d.estudios.map(e => pintaEstudio(e, d, esc)).join('') + '</ul>' : '<p class="cf-nota">Todavía no hay estudios.</p>';
function pintaInforme(r, esc, conCopia) {
  if (!r) return '';
  return '<article class="es-informe"><header><h3>Informe de ' + esc(r.dominio) + '</h3><div>'
    + (conCopia ? '<button type="button" class="btn-linea" data-es-copia>Copiar texto</button>' : '') + '<button type="button" class="btn-linea" data-es-cierra>Cerrar</button></div></header>'
    + '<p class="es-ojo">Escrito por una IA a partir de páginas públicas: compruebe los datos antes de usarlos.</p><div class="es-md">' + informeHtml(r.texto, esc) + '</div></article>';
}
// El formulario no depende de los datos: se pinta una vez, para que un refresco no toque lo que se esté escribiendo.
export function pintaEstudios(d, esc, { informe = null, conCopia = false } = {}) {
  const apagado = !d.encendido || d.quedan_hoy < 1;
  return '<h3>Estudios de marketing</h3><p class="cf-nota">Lee la página pública de un negocio y le cuenta cómo se anuncia. Lo hace Claude en la PC ERICK con su suscripción. No use direcciones de clientes ni páginas privadas.</p>'
    + '<p class="cf-nota">Las partes de redes y anuncios pueden salir cortas porque no se usa ningún servicio de pago.</p>'
    + '<p class="cf-nota">Ponga la página web propia del negocio; no sirve su Instagram ni su Facebook.</p>'
    + '<div data-es="interruptor">' + pintaInterruptor(d) + '</div>'
    + '<form class="es-pide" data-es-form' + (d.puede_cambiar ? '' : ' hidden') + ' novalidate><label>Dirección del negocio<input type="url" inputmode="url" data-es-url maxlength="300" placeholder="https://" autocomplete="off" spellcheck="false"></label>'
    + '<button type="submit" class="btn-solido" data-es-pide' + (apagado ? ' disabled' : '') + '>Pedir estudio</button></form>'
    + '<p class="es-error" data-es-error role="alert"></p>'
    + '<div data-es="estado">' + pintaEstado(d, esc) + '</div><div data-es="lista">' + pintaLista(d, esc) + '</div><div data-es="informe">' + pintaInforme(informe, esc, conCopia) + '</div>';
}

export function createEstudios({ esc, llama, avisa, confirma, copia, visible = () => !globalThis.document?.hidden, documento = globalThis.document,
  programa = (fn, ms) => setTimeout(fn, ms), cancela = id => clearTimeout(id), ahora = () => Date.now() }) {
  let nodo = null, datos = null, informe = null, escrito = '', error = '';
  let reloj = null, leido = 0, pedido = 0, pedidoInforme = 0, leyendo = false, ocupado = false, pintado = {};
  const manda = (operation, extra) => llama({ action:'crmEstudios', operation, ...extra }).catch(() => null);
  // Sin red o a destiempo, lo que trae «error» es el texto crudo del navegador.
  const sinRespuesta = r => !r || !!r.red || !!r.tiempo;
  const fallo = r => !sinRespuesta(r) && r.error || 'Sin respuesta del servidor.';
  const $ = s => nodo.querySelector(s);

  function para() { if (reloj !== null) cancela(reloj); reloj = null; }
  const aLaVista = () => !!nodo?.isConnected && visible() && !nodo.closest('[hidden]');
  const pendiente = () => !!datos?.estudios.some(e => e.estado === 'espera' || e.estado === 'curso');
  // Un solo reloj, y solo mientras se ve y hay algo en marcha.
  function revisa() {
    if (!aLaVista() || !pendiente()) return para();
    if (reloj === null && !leyendo && !ocupado) reloj = programa(() => { reloj = null; if (aLaVista() && pendiente()) void refresca(); }, Math.max(0, CADA_MS - (ahora() - leido)));
  }
  function trozo(nombre, html) {
    if (pintado[nombre] === html) return;
    pintado[nombre] = html; $('[data-es="' + nombre + '"]').innerHTML = html;
  }
  function pinta() {
    if (!$('[data-es-form]')) {
      nodo.innerHTML = pintaEstudios(datos, esc, { informe, conCopia:!!copia });
      $('[data-es-url]').value = escrito;
      pintado = { interruptor:pintaInterruptor(datos), estado:pintaEstado(datos, esc), lista:pintaLista(datos, esc), informe:pintaInforme(informe, esc, !!copia) };
    }
    trozo('interruptor', pintaInterruptor(datos));
    trozo('estado', pintaEstado(datos, esc));
    trozo('lista', pintaLista(datos, esc));
    trozo('informe', pintaInforme(informe, esc, !!copia));
    $('[data-es-form]').hidden = !datos.puede_cambiar;
    // Solo si cambia: un «alert» reescrito se vuelve a leer en voz alta.
    if ($('[data-es-error]').textContent !== error) $('[data-es-error]').textContent = error;
    const sw = $('[data-es-sw]');
    sw.checked = !!datos.encendido; sw.disabled = ocupado || !datos.puede_cambiar;
    $('[data-es-pide]').disabled = ocupado || !datos.encendido || datos.quedan_hoy < 1;
    nodo.querySelectorAll('[data-es-cancela]').forEach(b => { b.disabled = ocupado; });
  }
  function sinLectura(r) {
    // «local_server_…» es el servidor del negocio que no contesta, no una parte sin instalar.
    const dice = String(r?.code || '').startsWith('local_server_') ? fallo(r) : [400, 404, 503].includes(r?.status) ? 'El servidor todavía no tiene instalada esta parte.' : r?.status === 403 ? 'Solo el dueño y los administradores pueden ver los estudios.' : 'No se pudo leer. ' + fallo(r);
    nodo.innerHTML = '<h3>Estudios de marketing</h3><p class="cf-aviso" role="alert">' + esc(dice) + ' <button type="button" class="btn-linea" data-es-otra>Reintentar</button></p>';
  }
  async function refresca() {
    const mio = ++pedido;
    leyendo = true;
    const r = await manda('lee');
    if (mio !== pedido) return;
    leyendo = false; leido = ahora();
    if (r?.ok && r.estudios) { datos = r; pinta(); } else if (!datos) sinLectura(r);
    revisa();
  }
  async function cambia(operation, extra) {
    if (ocupado || !datos?.puede_cambiar) return null;
    const donde = nodo, mio = ++pedido;
    ocupado = true; leyendo = false; error = ''; para(); pinta();
    const r = await manda(operation, extra);
    if (donde !== nodo || mio !== pedido) return null;
    ocupado = false;
    if (r?.ok) { datos = r; leido = ahora(); } else error = fallo(r);
    pinta();
    // Con un 409 aquí se veía algo viejo; sin respuesta, puede que el servidor sí lo haya aceptado.
    if (r?.status === 409 || sinRespuesta(r) || r.outcomeUnknown || r.incompleta) void refresca(); else revisa();
    return r;
  }
  async function pide() {
    const url = $('[data-es-url]').value.trim();
    if (!url) { error = 'Escriba la dirección del negocio.'; return pinta(); }
    const r = await cambia('pide', { url });
    if (r?.ok && $('[data-es-url]').value.trim() === url) { escrito = ''; $('[data-es-url]').value = ''; }
  }
  async function ve(id) {
    const mio = ++pedidoInforme, r = await manda('informe', { id });
    if (mio !== pedidoInforme) return;
    informe = r?.ok ? r : null; error = r?.ok ? '' : fallo(r);
    pinta();
    // El informe sale debajo de la lista: se lleva allí a quien lo pidió.
    const titulo = $('.es-informe h3');
    titulo?.setAttribute('tabindex', '-1'); titulo?.focus?.();
  }
  async function pulsa(b) {
    if ('esOtra' in b.dataset) return refresca();
    if (b.dataset.esVer) return ve(b.dataset.esVer);
    if ('esCierra' in b.dataset) { pedidoInforme++; informe = null; return pinta(); }
    if ('esCopia' in b.dataset) {
      try { await copia(informe.texto); avisa('Texto copiado'); } catch { avisa('No se pudo copiar', 'Selecciónelo y cópielo a mano.'); }
      return;
    }
    if (b.dataset.esCancela && await confirma('¿Cancelar este estudio?', { si:'Cancelar el estudio', no:'Dejarlo' })) await cambia('cancela', { id:b.dataset.esCancela });
  }
  documento?.addEventListener('visibilitychange', () => { if (nodo) revisa(); });
  return { revisa: () => { if (nodo) revisa(); }, monta(donde) {
    para(); pedido++; pedidoInforme++;
    nodo = donde; datos = null; error = ''; ocupado = false; leyendo = false; pintado = {};
    nodo.innerHTML = '<p class="cf-aviso"><span class="cargando"></span> Cargando…</p>';
    nodo.addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) void pulsa(b); });
    // Configuración tiene su propio «change»: lo de aquí no le llega.
    nodo.addEventListener('change', ev => { ev.stopPropagation(); if ('esSw' in ev.target.dataset) void cambia('enciende', { encendido:ev.target.checked }); });
    nodo.addEventListener('input', ev => { if ('esUrl' in ev.target.dataset) escrito = ev.target.value; });
    nodo.addEventListener('submit', ev => { ev.preventDefault(); void pide(); });
    void refresca();
  } };
}
