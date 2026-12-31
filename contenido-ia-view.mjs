// «Crear con IA»: el dueño pide una imagen, un diseño o un texto y lo hacen ChatGPT o Gemini en la PC ERICK con su suscripción. El servidor
// (crmContenidoIa) manda los pedidos con sus frases ya escritas. Desde aquí una pieza llega, como mucho, al Planificador como propuesta.
export const TIPOS = Object.freeze([['imagen', 'Imagen'], ['diseno', 'Diseño con texto'], ['texto', 'Textos']]);
export const FORMATOS = Object.freeze([['historia', 'Historia', '9:16'], ['publicacion', 'Publicación', '4:5'], ['cuadrado', 'Cuadrado', '1:1'], ['horizontal', 'Horizontal', '16:9']]);
export const CATEGORIAS = Object.freeze([['', 'Todo el estudio'], ['xv', 'Quince años'], ['cumpleanos', 'Cumpleaños'], ['graduacion', 'Graduación'], ['embarazadas', 'Embarazadas'], ['infantil', 'Infantil'], ['navidad', 'Navidad']]);
const MOTORES = Object.freeze([['auto', 'Automático'], ['chatgpt', 'ChatGPT'], ['gemini', 'Gemini']]);
const CANALES = Object.freeze([['whatsapp_estado', 'Estado de WhatsApp'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['tiktok', 'TikTok'], ['paquete_grupos', 'Grupos y Marketplace']]);
const EJEMPLOS = Object.freeze({
  imagen:'Una taza blanca sobre un mantel de lino, luz de ventana por la izquierda y mucho espacio vacío arriba.',
  diseno:'Fondo de papel crema con una sola rama de pino en una esquina. El texto grande arriba.',
  texto:'Recordar a quien se tomó fotos este año que todavía puede pedirlas en un cuadro.',
});
const CHIP = Object.freeze({ espera:['medio', 'En cola'], curso:['', 'Haciéndose'], listo:['ok', 'Lista'], fallo:['mal', 'No salió'], cancelado:['', 'Cancelada'], descartado:['', 'Descartada'], usado:['ok', 'En el Planificador'] });
const ZONA = 'America/Santo_Domingo', enRD = (v, o) => new Date(v).toLocaleString('es-DO', { timeZone:ZONA, ...o }), diaRD = v => new Date(v).toLocaleDateString('en-CA', { timeZone:ZONA });
const VIVA_MS = 15_000, REPOSO_MS = 90_000;

export const nuevo = () => ({ tipo:'imagen', formato:'historia', motor:'auto', idea:'', textos:['', '', ''], categoria:'' });
// Lo escrito, en la forma exacta que admite el servidor; o qué falta, en palabras.
export function pedidoDe(f) {
  const idea = f.idea.trim(), textos = f.tipo === 'diseno' ? f.textos.map(t => t.trim()).filter(Boolean) : [];
  if (idea.length < 8) return { falta:'Cuente un poco más qué quiere ver.', campo:'idea' };
  if (f.tipo === 'diseno' && !textos.length) return { falta:'Escriba el texto que va en el diseño.', campo:'texto' };
  return { pedido:{ tipo:f.tipo, formato:f.tipo === 'texto' ? null : f.formato, motor:f.motor, idea, textos, categoria:f.categoria || null } };
}
const opcion = (grupo, id, elegido, dentro) => '<button type="button" data-ci-' + grupo + '="' + id + '" aria-pressed="' + (id === elegido) + '">' + dentro + '</button>';
export function pintaPide(f, d, esc, ocupado) {
  const cerrado = !d.encendido;
  return '<div class="ci-tipos" role="group" aria-label="Qué quiere crear">' + TIPOS.map(([id, n]) => opcion('tipo', id, f.tipo, n)).join('') + '</div>'
    + '<label class="ci-campo"><span>' + (f.tipo === 'texto' ? '¿De qué trata?' : '¿Qué se ve?') + '</span><textarea rows="4" maxlength="900" data-ci-idea placeholder="' + esc(EJEMPLOS[f.tipo]) + '">' + esc(f.idea) + '</textarea></label>'
    + (f.tipo === 'texto' ? '' : '<p class="ci-pista">Sin personas: se notan falsas. Pida el fondo o el objeto y ponga encima su foto real en el editor.</p>')
    + (f.tipo === 'diseno' ? '<fieldset class="ci-campo"><legend>Texto del diseño</legend>' + f.textos.map((t, i) => '<input type="text" maxlength="60" data-ci-texto="' + i + '" aria-label="Texto ' + (i + 1) + '" placeholder="' + ['Titular', 'Segunda línea, si hace falta', 'Tercera línea, si hace falta'][i] + '" value="' + esc(t) + '">').join('') + '</fieldset>' : '')
    + (f.tipo === 'texto' ? '' : '<div class="ci-formatos" role="group" aria-label="Formato">' + FORMATOS.map(([id, n, r]) => opcion('formato', id, f.formato, '<i class="ci-f-' + id + '"></i><span>' + n + '</span><small>' + r + '</small>')).join('') + '</div>')
    + '<div class="ci-dos"><label class="ci-campo"><span>Para</span><select data-ci-categoria>' + CATEGORIAS.map(([id, n]) => '<option value="' + id + '"' + (id === f.categoria ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label>'
    + '<label class="ci-campo"><span>Quién lo hace</span><select data-ci-motor>' + MOTORES.map(([id, n]) => '<option value="' + id + '"' + (id === f.motor ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label></div>'
    + '<p class="ci-error" role="alert" data-ci-error></p><button type="button" class="btn-solido ci-crear" data-ci-pide' + (ocupado || cerrado ? ' disabled' : '') + '>' + (ocupado ? 'Pidiendo…' : 'Crear') + '</button>';
}
export function pintaMarcha(d, esc, ahora) {
  const mal = d.motores.filter(m => m.encendido && m.descansa_hasta);
  return '<p class="ci-cuenta">Quedan <b>' + Number(d.quedan_hoy) + '</b> de ' + Number(d.al_dia) + ' imágenes hoy.</p>'
    + mal.map(m => '<p class="ci-ojo" role="status">' + esc(m.dice) + ' Se prueba otra vez ' + esc((diaRD(m.descansa_hasta) === diaRD(ahora) ? 'a las ' : 'el ') + enRD(m.descansa_hasta, diaRD(m.descansa_hasta) === diaRD(ahora) ? { hour:'numeric', minute:'2-digit' } : { weekday:'long', hour:'numeric', minute:'2-digit' })).replace(/\.$/, '') + '.</p>').join('')
    + (d.corredor.estado === 'bien' ? '' : '<p class="ci-ojo" role="status">' + esc(d.corredor.dice) + '</p>');
}
const interruptor = (clave, nombre, nota, on, puede) => '<div class="cf-fila"><div class="cf-que"><b>' + nombre + '</b><span>' + nota + '</span></div><div class="cf-control"><input type="checkbox" role="switch" class="cf-sw" data-ci-sw="' + clave + '" aria-label="' + nombre + '"' + (on ? ' checked' : '') + (puede ? '' : ' disabled') + '></div></div>';
export function pintaAjustes(d) {
  const m = id => d.motores.find(x => x.id === id)?.encendido, p = d.puede_cambiar;
  return '<details class="ci-ajustes"><summary>Ajustes</summary>' + interruptor('encendido', 'Crear con IA', 'Apagado, no sale nada hacia ChatGPT ni Gemini.', d.encendido, p)
    + interruptor('automatico', 'Pedir solo lo que falta', 'Si una publicación propuesta se queda sin foto, le hace su imagen. Hasta 3 al día.', d.automatico, p)
    + interruptor('chatgpt', 'ChatGPT', 'Con Codex y su sesión de ChatGPT.', m('chatgpt'), p) + interruptor('gemini', 'Gemini', 'Con Antigravity y su cuenta de Google.', m('gemini'), p)
    + '<div class="cf-fila"><div class="cf-que"><b>Imágenes al día</b><span>Cada intento gasta de su plan, salga o no.</span></div><div class="cf-control"><input type="number" min="1" max="40" step="1" data-ci-aldia aria-label="Imágenes al día" value="' + Number(d.al_dia) + '"' + (p ? '' : ' disabled') + '></div></div>'
    + (p ? '' : '<p class="cf-nota">Solo el dueño cambia estos ajustes.</p>') + '</details>';
}
export function pintaAviso(d) {
  if (d.aceptado) return d.encendido ? '' : '<section class="ci-aviso"><p><b>Está apagado.</b> Puede encenderlo en Ajustes.</p></section>';
  return '<section class="ci-aviso"><h2>Antes de encenderlo</h2><ul><li>Lo que usted escriba aquí sale hacia OpenAI (ChatGPT) o Google (Gemini). No ponga nombres ni datos de clientes.</li>'
    + '<li>Nunca se mandan fotos, chats ni audios de clientes.</li><li>Gasta del límite de sus suscripciones. Si en ChatGPT tiene créditos comprados, al llegar al límite podrían usarse.</li>'
    + '<li>Otra IA revisa cada imagen antes de enseñársela, y nada se publica solo.</li></ul>'
    + (d.puede_cambiar ? '<button type="button" class="btn-solido" data-ci-acepta>Entendido, encender</button>' : '<p>Lo enciende el dueño.</p>') + '</section>';
}
const boton = (accion, id, dice, clase = 'btn-linea') => '<button type="button" class="' + clase + '" data-ci-' + accion + '="' + id + '">' + dice + '</button>';
export function pintaPieza(x, { mini, puedePlan, ocupado }, esc) {
  const [tono, chip] = CHIP[x.estado] || ['', x.estado], id = esc(x.id), visual = x.tipo !== 'texto', viva = x.estado === 'espera' || x.estado === 'curso', hecha = x.estado === 'listo' || x.estado === 'usado';
  const caja = !visual ? '' : x.imagen && mini ? '<button type="button" class="ci-foto" data-ci-ver="' + id + '" aria-label="Ver en grande"><img alt="" loading="lazy" src="data:image/jpeg;base64,' + esc(mini) + '"></button>'
    : viva ? '<div class="ci-foto ci-hueco ci-r-' + esc(x.formato) + (x.estado === 'curso' ? ' va' : '') + '"></div>' : '';
  const opciones = x.opciones.length && x.estado !== 'descartado' ? '<ol class="ci-opciones">' + x.opciones.map((o, i) => '<li><b>' + esc(o.titular) + '</b><p>' + esc(o.texto) + '</p>' + boton('copia', id + ':' + i, 'Copiar') + '</li>').join('') + '</ol>' : '';
  const acciones = x.estado === 'espera' ? boton('cancela', id, 'Cancelar') : viva || x.estado === 'cancelado' ? '' : (hecha && x.imagen && puedePlan ? boton('plan', id, 'Al Planificador', 'btn-solido') : '')
    + (hecha && x.imagen ? boton('baja', id, 'Descargar') : '') + boton('otra', id, x.estado === 'listo' ? 'Otra con cambios' : 'Pedir otra vez') + (['listo', 'fallo'].includes(x.estado) ? boton('no', id, 'No me gusta') : '');
  return '<li class="ci-pieza ci-' + esc(x.estado) + '"' + (ocupado ? ' aria-busy="true"' : '') + '>' + caja + '<div class="ci-dice"><p class="ci-linea"><i class="chip ' + tono + '">' + esc(chip) + '</i><span>' + esc([x.motor, x.quien === 'Usted' ? '' : x.quien].filter(Boolean).join(' · ')) + '</span><time>' + esc(enRD(x.fin || x.creado, { day:'numeric', month:'short', hour:'numeric', minute:'2-digit' })) + '</time></p>'
    + '<p class="ci-idea">' + esc(x.para?.titular ? 'Para «' + x.para.titular + '». ' + x.idea : x.idea) + '</p>' + (x.estado === 'listo' && visual && /Pasó/.test(x.dice) ? '' : '<p class="ci-estado">' + esc(x.dice) + '</p>')
    + (x.motivos.length ? '<ul class="ci-motivos">' + x.motivos.map(m => '<li>' + esc(m) + '</li>').join('') + '</ul>' : '') + (x.motivo ? '<p class="ci-estado">Usted dijo: «' + esc(x.motivo) + '»</p>' : '') + opciones
    + (acciones ? '<div class="ci-acc">' + acciones + '</div>' : '') + '</div></li>';
}

export function createContenidoIa({ esc, llama, avisa, hueco, cuadro, copia, descarga, irAlPlanificador, visible = () => !globalThis.document?.hidden, programa = (f, ms) => setTimeout(f, ms), cancela = i => clearTimeout(i), ahora = () => Date.now() }) {
  let raiz = null, datos = null, error = '', ocupado = false, pedido = 0, reloj = null, forma = nuevo();
  const minis = new Map(), pintado = {}, $ = s => raiz.querySelector(s);
  const manda = (operation, extra) => llama({ action:'crmContenidoIa', operation, ...extra }).catch(() => null);
  const porque = r => !r || r.red || r.tiempo ? 'Sin respuesta del servidor.' : r.error || 'Sin respuesta del servidor.';
  const aLaVista = () => !!raiz?.isConnected && visible() && !raiz.closest('[hidden]');
  // Solo se toca lo que cambió: un refresco no borra lo que se escribe ni cierra los ajustes.
  function trozo(nombre, html) { if (pintado[nombre] !== html) { pintado[nombre] = html; $('[data-ci="' + nombre + '"]').innerHTML = html; } }
  function pintaForma() { trozo('pide', pintaPide(forma, datos, esc, ocupado)); if ($('[data-ci-error]')) $('[data-ci-error]').textContent = error; }
  function pinta() {
    if (!datos) return trozo('piezas', error ? '<div class="ci-vacio" role="alert"><p>' + esc(error) + '</p><button type="button" class="btn-linea" data-ci-recarga>Reintentar</button></div>' : '<p class="ci-vacio">Cargando…</p>');
    raiz.classList.toggle('ci-lista', true);
    trozo('aviso', pintaAviso(datos)); pintaForma(); trozo('marcha', pintaMarcha(datos, esc, ahora()));
    const abierto = $('.ci-ajustes')?.open; trozo('ajustes', pintaAjustes(datos)); if (abierto) $('.ci-ajustes').open = true;
    trozo('piezas', datos.pedidos.length ? '<ul class="ci-piezas">' + datos.pedidos.map(x => pintaPieza(x, { mini:minis.get(x.id), puedePlan:datos.puede_planificar, ocupado }, esc)).join('') + '</ul>'
      : '<div class="ci-vacio"><b>Todavía no hay nada</b><p>Lo que pida saldrá aquí, ya revisado.</p></div>');
  }
  function espera() {
    if (reloj !== null) cancela(reloj); reloj = null;
    if (!aLaVista() || !datos) return;
    reloj = programa(() => { reloj = null; if (aLaVista()) void carga(); }, datos.pedidos.some(x => x.estado === 'curso' || x.estado === 'espera') ? VIVA_MS : REPOSO_MS);
  }
  async function traeMinis() {
    const ids = datos.pedidos.filter(x => x.mini && x.imagen && !minis.has(x.id)).map(x => x.id);
    if (!ids.length) return;
    const r = await manda('minis', { ids });
    if (r?.ok) { for (const [id, m] of Object.entries(r.minis)) minis.set(id, m); pinta(); }
  }
  function recibe(r) { datos = r; error = ''; pinta(); void traeMinis(); }
  async function carga() {
    const mio = ++pedido, r = await manda('lee');
    if (mio !== pedido) return;
    if (r?.ok && r.motores && r.pedidos) recibe(r); else if (!datos) { error = String(r?.code || '').startsWith('local_server_') ? porque(r) : [400, 404, 503].includes(r?.status) ? 'El servidor todavía no tiene instalada esta pantalla.' : r?.status === 403 ? 'Solo un administrador puede usar «Crear con IA».' : 'No se pudo leer. ' + porque(r); pinta(); }
    espera();
  }
  async function cambia(operation, extra) {
    if (ocupado) return null;
    const mio = ++pedido; ocupado = true; pinta();
    const r = await manda(operation, extra); ocupado = false;
    if (mio === pedido && r?.ok) recibe(r); else pinta();
    espera(); return r;
  }
  const pieza = id => datos?.pedidos.find(x => x.id === id);
  async function pide() {
    const { pedido:p, falta, campo } = pedidoDe(forma);
    if (falta) { error = falta; pintaForma(); return $(campo === 'texto' ? '[data-ci-texto="0"]' : '[data-ci-idea]')?.focus(); }
    const r = await cambia('pide', { pedido:p });
    if (r?.ok) { forma = { ...forma, idea:'', textos:['', '', ''] }; pintaForma(); avisa('Pedido', 'ERICK lo empieza en unos minutos.'); } else if (r !== null || !ocupado) { error = porque(r); pintaForma(); }
  }
  async function hazlo(operation, extra, bien) { const r = await cambia(operation, extra); if (r?.ok) { if (bien) avisa(...bien); return true; } avisa('No se pudo', porque(r)); return false; }
  async function trae(id) { const r = await manda('imagen', { id }); if (r?.ok) return r; avisa('No se pudo abrir', porque(r)); return null; }
  async function ver(id) {
    const x = pieza(id), r = await trae(id); if (!r || !x) return;
    if (await cuadro('Ver en grande', '<div class="ci-grande"><img alt="" src="data:image/jpeg;base64,' + esc(r.datos) + '"></div>' + (x.nota ? '<p class="cf-nota">La revisión dice: ' + esc(x.nota) + '</p>' : ''), 'Descargar', () => ({ ok:true }))) descarga(r, 'dcarela-' + id.slice(0, 8) + '.jpg');
  }
  async function alPlan(id) {
    const x = pieza(id); if (!x) return;
    const manana = diaRD(ahora() + 86_400_000), p = x.para || {}, van = p.canal ? [p.canal] : x.formato === 'historia' ? ['whatsapp_estado'] : ['instagram'];
    const v = await cuadro('Llevar al Planificador', '<p class="cf-nota">Entra como propuesta: usted la aprueba allí.</p><fieldset class="ci-campo ci-canales"><legend>Dónde</legend>' + CANALES.map(([c, n]) => '<label><input type="checkbox" data-canal value="' + c + '"' + (van.includes(c) ? ' checked' : '') + '> ' + n + '</label>').join('') + '</fieldset>'
      + '<div class="ci-dos"><label class="ci-campo"><span>Día</span><input type="date" data-fecha min="' + diaRD(ahora()) + '" value="' + esc(p.fecha >= diaRD(ahora()) ? p.fecha : manana) + '"></label><label class="ci-campo"><span>Hora</span><input type="time" data-hora value="' + esc(p.hora || '10:00') + '"></label></div>'
      + '<label class="ci-campo"><span>Texto de la publicación</span><textarea rows="5" maxlength="2200" data-texto>' + esc(p.texto || '') + '</textarea></label>', 'Llevar', m => {
      const canales = [...m.querySelectorAll('[data-canal]:checked')].map(c => c.value), fecha = m.querySelector('[data-fecha]').value, hora = m.querySelector('[data-hora]').value, texto = m.querySelector('[data-texto]').value.trim();
      return canales.length && fecha && hora && texto ? { canales, fecha, hora, texto } : null;
    });
    if (v && await hazlo('planifica', { id, canales:v.canales, fecha:v.fecha, hora:v.hora, texto:v.texto })) avisa('En el Planificador', 'Quedó como propuesta para que la apruebe.');
  }
  async function pregunta(titulo, nota, si, obliga) {
    return cuadro(titulo, '<label class="ci-campo"><span>' + nota + '</span><textarea rows="3" maxlength="300" data-dice></textarea></label>', si, m => { const dice = m.querySelector('[data-dice]').value.trim(); return obliga && !dice ? null : { dice }; });
  }
  async function accion(d) {
    if (d.ciVer) return ver(d.ciVer);
    if (d.ciPlan) return alPlan(d.ciPlan);
    if (d.ciBaja) { const r = await trae(d.ciBaja); return r && descarga(r, 'dcarela-' + d.ciBaja.slice(0, 8) + '.jpg'); }
    if (d.ciCancela) return hazlo('cancela', { id:d.ciCancela });
    if (d.ciOtra) { const v = await pregunta('Pedir otra', '¿Qué le cambia? Si lo deja vacío, la hace de nuevo.', 'Pedir', false); return v && hazlo('repite', { id:d.ciOtra, cambio:v.dice }, ['Pedida', 'Sale en unos minutos.']); }
    if (d.ciNo) { const v = await pregunta('No me gusta', '¿Por qué? Se tendrá en cuenta en las próximas.', 'Descartar', false); return v && hazlo('descarta', { id:d.ciNo, motivo:v.dice }); }
    if (d.ciCopia) { const [id, i] = d.ciCopia.split(':'), o = pieza(id)?.opciones[i]; if (o) { try { await copia(o.titular + '\n\n' + o.texto); avisa('Copiado', ''); } catch { avisa('No se pudo copiar', 'Selecciónelo y cópielo a mano.'); } } }
  }
  function arma() {
    raiz = hueco('contenidoia', '<div class="hoja ci"><header class="ci-cab"><div><h1>Crear con IA</h1><p class="bajada">Imágenes, diseños y textos a la medida del estudio, hechos con sus suscripciones de ChatGPT y Gemini.</p></div>'
      + '<button type="button" class="btn-linea" data-ci-irplan>Abrir el Planificador</button></header><div data-ci="aviso"></div><div class="ci-mesa"><section class="ci-pide" aria-label="Pedir una pieza"><div data-ci="pide"></div><div data-ci="marcha"></div><div data-ci="ajustes"></div></section><section aria-label="Piezas" aria-live="polite" data-ci="piezas"></section></div></div>');
    raiz = raiz.querySelector?.('.ci') || raiz;
    raiz.addEventListener('input', ev => { const t = ev.target, d = t.dataset; if ('ciIdea' in d) forma.idea = t.value; else if (d.ciTexto) forma.textos[d.ciTexto] = t.value; else return; pintado.pide = null; });
    raiz.addEventListener('change', ev => {
      const t = ev.target, d = t.dataset;
      if ('ciCategoria' in d) { forma.categoria = t.value; pintado.pide = null; }
      else if ('ciMotor' in d) { forma.motor = t.value; pintado.pide = null; }
      else if (d.ciSw || 'ciAldia' in d) { const ajustes = d.ciSw ? { [d.ciSw]:t.checked } : { al_dia:Math.min(40, Math.max(1, Math.round(Number(t.value)) || 1)) }; pintado.ajustes = null; if (d.ciSw === 'encendido' && t.checked && !datos.aceptado) { pinta(); return avisa('Falta un paso', 'Lea el aviso de arriba y pulse «Entendido, encender».'); } void hazlo('ajusta', { ajustes }); }
    });
    raiz.addEventListener('click', ev => {
      const b = ev.target.closest('button'); if (!b) return;
      const d = b.dataset;
      if (d.ciTipo) { forma.tipo = d.ciTipo; error = ''; return pintaForma(); }
      if (d.ciFormato) { forma.formato = d.ciFormato; return pintaForma(); }
      if ('ciPide' in d) return void pide();
      if ('ciAcepta' in d) return void hazlo('ajusta', { ajustes:{ encendido:true, acepto:true } }, ['Encendido', 'Ya puede pedir la primera.']);
      if ('ciRecarga' in d) { error = ''; pinta(); return void carga(); }
      if ('ciIrplan' in d) return irAlPlanificador();
      void accion(d);
    });
  }
  return function montaContenidoIa() { if (!raiz) arma(); pinta(); void carga(); };
}
