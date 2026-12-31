// TikTok y Marketplace: se prepara la publicación, el administrador la aprueba y la app de Windows la sube con la cuenta que él abrió. Aquí no se publica.
const RED = Object.freeze({ tiktok:'TikTok', marketplace:'Marketplace' }), RD = 'America/Santo_Domingo';
const cuando = v => { const d = new Date(v); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('es-DO', { timeZone:RD, weekday:'short', day:'numeric', month:'short', hour:'numeric', minute:'2-digit' }); };
export const diaHora = v => { const d = new Date(v); if (Number.isNaN(d.getTime())) return ['', '']; const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone:RD, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23' }).formatToParts(d).map(x => [x.type, x.value])); return [p.year + '-' + p.month + '-' + p.day, p.hour + ':' + p.minute]; };
const pesos = n => 'RD$' + Number(n || 0).toLocaleString('en-US');
const enlaceBueno = v => /^https:\/\/(www\.)?(tiktok|facebook)\.com\//.test(v || '') ? v : '';
const imagen = v => /^(https:|blob:|data:image\/)/.test(v || '') ? v : '';

/** [color, qué pasa, qué hacer] de una cuenta. */
export function diceCuenta(c) {
  const a = c.app;
  if (c.parada) return ['mal', 'Detenida', c.motivo || 'Reanúdela cuando esté resuelto.'];
  if (!a || !a.abierta) return ['medio', 'App cerrada', 'Abra el CRM en su app de Windows. Lo aprobado espera.'];
  if (a.sesion !== 'ok') return ['medio', 'Falta entrar', 'Entre a su cuenta en «Redes», en la app.'];
  if (a.usuario && a.usuario !== c.usuario) return ['medio', c.usuario ? 'Otra cuenta' : 'Sin confirmar', 'En la app está abierta «' + a.usuario + '».'];
  return ['ok', 'Lista', 'Hasta ' + c.tope + ' al día.'];
}
// Las redes del estudio en esta PC. Se entra una vez en la página de la propia red y la sesión se queda en la app, como WhatsApp Web.
const VINCULABLES = Object.freeze([['instagram', 'Instagram'], ['facebook', 'Facebook'], ['tiktok', 'TikTok']]);
const VINCULO = Object.freeze({
  dentro:['ok', 'Vinculada', 'La sesión está abierta en esta PC.', 'Abrir'], cargando:['', 'Mirando…', '', 'Abrir'], sin_confirmar:['medio', 'Confirme', 'En «Redes», diga si es su cuenta.', 'Confirmar'],
  fuera:['medio', 'Sin vincular', 'Entre con su usuario; queda guardada en esta PC.', 'Vincular'], caducada:['mal', 'Se cerró', 'Vuelva a entrar en su cuenta.', 'Vincular'],
  otra_cuenta:['mal', 'Otra cuenta', 'Entre con la cuenta que confirmó.', 'Abrir'], verificacion:['mal', 'Pide verificar', 'Complétela usted en la página de la red.', 'Abrir'],
});
/** [color, qué pasa, qué hacer, botón] de una red. */
export function diceVinculo(red, c) {
  if (!c || c.situacion === 'sin_abrir') return c?.usuario ? ['', 'Sin abrir', 'Ábrala para saber si la sesión sigue.', 'Abrir'] : ['medio', 'Sin vincular', red === 'tiktok' ? 'Escanee el código QR con su teléfono.' : 'Entre con su usuario; queda guardada en esta PC.', 'Vincular'];
  const d = VINCULO[c.situacion]; return red === 'tiktok' && c.situacion === 'fuera' ? [d[0], d[1], 'Escanee el código QR con su teléfono.', d[3]] : d;
}
export function pintaVinculos(redes, enApp, esc) {
  const cab = t => '<section class="pub-vinculos"><h2>Redes vinculadas</h2>' + t + '</section>';
  if (!enApp) return cab('<p class="pub-vacio">Se vinculan en la app de Windows del estudio. La sesión se queda en esa PC.</p>');
  if (!redes) return cab('<p class="pub-vacio">Toque «Abrir Redes» y entre en cada cuenta.</p>');
  return cab('<ul class="pub-cuentas">' + VINCULABLES.map(([red, nombre]) => {
    const c = redes.find(x => x.red === red), [color, dice, nota, boton] = diceVinculo(red, c);
    return '<li class="pub-cuenta"><div><b>' + nombre + '</b><span>' + (c?.usuario ? esc(c.usuario) : 'Sin cuenta') + '</span></div><i class="chip ' + color + '">' + dice + '</i><p>' + nota + '</p><div class="pub-acc"><button type="button" class="'
      + (boton === 'Abrir' ? 'btn-linea' : 'btn-solido') + '" data-pub-vincula="' + red + '" aria-label="' + boton + ' ' + nombre + '">' + boton + '</button></div></li>';
  }).join('') + '</ul>');
}
export function pintaCuenta(c, esc, ocupado) {
  const [color, dice, nota] = diceCuenta(c), confirmar = !c.parada && c.app?.abierta && c.app.sesion === 'ok' && c.app.usuario && c.app.usuario !== c.usuario, no = ocupado ? ' disabled' : '';
  return '<li class="pub-cuenta"><div><b>' + esc(c.nombre) + '</b><span>' + (c.usuario ? esc(c.usuario) : 'Sin cuenta confirmada') + '</span></div><i class="chip ' + color + '">' + dice + '</i><p>' + esc(nota) + '</p><div class="pub-acc">'
    + (confirmar ? '<button type="button" class="btn-solido" data-pub-fija="' + esc(c.red) + '"' + no + '>Es mi cuenta</button>' : '')
    + (c.parada ? '<button type="button" class="btn-solido" data-pub-reanuda="' + esc(c.red) + '"' + no + '>Reanudar</button>' : '<button type="button" class="btn-linea" data-pub-para="' + esc(c.red) + '"' + no + '>Detener</button>') + '</div></li>';
}
const DICE = Object.freeze({ por_aprobar:['medio', 'Por aprobar'], aprobada:['', 'Aprobada'], saliendo:['', 'Saliendo'], sin_confirmar:['mal', 'Compruébela'], publicada:['ok', 'Publicada'], no_salio:['mal', 'No salió'] });
export function pintaPieza(p, esc, ocupado) {
  const solo = !!p.salida?.comprobando, [color, dice] = solo ? ['medio', 'Comprobando'] : DICE[p.estado] || ['', p.estado], id = esc(p.id), s = p.salida, no = ocupado ? ' disabled' : '', enlace = enlaceBueno(s?.enlace);
  const fotos = (p.imagenes || []).map(imagen).filter(Boolean), b = (que, t, solido) => '<button type="button" class="' + (solido ? 'btn-solido' : 'btn-linea') + '" data-pub-' + que + '="' + id + '"' + no + '>' + t + '</button>';
  const botones = p.estado === 'por_aprobar' ? b('aprueba', 'Aprobar', true) + b('edita', 'Cambiar') + b('rechaza', 'Descartar')
    : p.estado === 'aprobada' ? b('edita', 'Cambiar') + b('rechaza', 'Cancelar')
    : solo ? '' : p.estado === 'sin_confirmar' ? b('confirma', 'Sí salió', true) + b('repite', 'No salió, repetir') : p.estado === 'no_salio' ? b('repite', 'Repetir', true) : '';
  return '<li class="pub-pieza"><div class="pub-fotos' + (fotos.length > 1 ? ' varias' : '') + '">' + (fotos.map((u, i) => '<img src="' + esc(u) + '" alt="' + (fotos.length > 1 ? 'Foto ' + (i + 1) + ' de ' + fotos.length : 'Lo que se publica') + '" loading="lazy">').join('') || '<span>Sin vista previa</span>') + '</div>'
    + '<div class="pub-dice"><p class="pub-linea"><b>' + esc(RED[p.red] || p.red) + '</b><i class="chip ' + color + '">' + esc(dice) + '</i><span>' + esc(p.estado === 'publicada' ? p.categoria : cuando(p.programada)) + '</span></p>'
    + (p.datos ? '<p class="pub-articulo"><b>' + esc(p.datos.titulo) + '</b> ' + esc(pesos(p.datos.precio)) + ' · ' + esc(p.datos.condicion) + (p.datos.categoria ? ' · ' + esc(p.datos.categoria) : '') + '</p>' : '')
    + '<p class="pub-texto">' + (esc(p.texto) || '<em>Sin texto</em>') + '</p>'
    + [p.nota, p.falta, solo ? 'La app está mirando en la cuenta si salió. Usted no tiene que hacer nada.' : s?.motivo].filter(Boolean).map(t => '<p class="pub-nota">' + esc(t) + '</p>').join('')
    + '<div class="pub-acc">' + botones + (enlace ? '<a class="btn-linea" href="' + esc(enlace) + '" target="_blank" rel="noopener noreferrer">Ver en ' + esc(RED[p.red] || 'la red') + '</a>' : '') + '</div></div></li>';
}
const GRUPOS = Object.freeze([['Compruebe si salieron', ['sin_confirmar']], ['Por aprobar', ['por_aprobar']], ['No salieron', ['no_salio']], ['Van a salir', ['saliendo', 'aprobada']], ['Publicadas', ['publicada']]]);
export function pintaPiezas(piezas, esc, ocupado) {
  return GRUPOS.map(([t, estados]) => {
    const van = piezas.filter(p => estados.includes(p.salida?.comprobando ? 'saliendo' : p.estado));
    if (estados[0] !== 'publicada') van.sort((a, b) => String(a.programada).localeCompare(String(b.programada)));
    return van.length ? '<section><h2>' + t + ' <em>' + van.length + '</em></h2><ul>' + van.map(p => pintaPieza(p, esc, ocupado)).join('') + '</ul></section>' : '';
  }).join('') || '<p class="pub-vacio">Todavía no hay publicaciones. Toque «Nueva» y elija un flyer aprobado.</p>';
}
const CATEGORIAS = Object.freeze([['', 'Todo'], ['navidad', 'Navidad'], ['xv', 'XV'], ['infantil', 'Infantil'], ['cumpleanos', 'Cumpleaños'], ['graduacion', 'Graduación'], ['embarazadas', 'Embarazadas'], ['boda', 'Boda'], ['productos', 'Productos'], ['familia', 'Familia'], ['casual', 'Casual']]);
const campo = (t, h) => '<label><span>' + t + '</span>' + h + '</label>';
export function pintaCampos({ red, texto = '', datos = null, fecha = '', hora = '' }, condiciones, esc) {
  const d = datos || {};
  return (red === 'marketplace' ? campo('Título', '<input name="titulo" maxlength="100" required value="' + esc(d.titulo || '') + '">') + '<div class="pub-dos">' + campo('Precio en RD$', '<input name="precio" inputmode="numeric" required value="' + esc(d.precio || '') + '">')
    + campo('Estado', '<select name="condicion">' + condiciones.map(c => '<option' + (c === d.condicion ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select>') + '</div>' + campo('Categoría de Facebook', '<input name="categoria" maxlength="40" placeholder="Varios" value="' + esc(d.categoria || '') + '">') : '')
    + campo(red === 'marketplace' ? 'Descripción' : 'Texto', '<textarea name="texto" rows="4" maxlength="2200"' + (red === 'marketplace' ? ' required' : '') + '>' + esc(texto) + '</textarea>')
    + '<div class="pub-dos">' + campo('Día', '<input type="date" name="fecha" value="' + esc(fecha) + '">') + campo('Hora', '<input type="time" name="hora" min="09:00" max="20:00" value="' + esc(hora) + '">') + '</div>'
    + (red === 'marketplace' ? '<label class="pub-marca"><input type="checkbox" name="fisico"' + (datos ? ' checked' : '') + '><span>Es un artículo físico, no una sesión ni un servicio</span></label>' : '');
}
/** Los campos del formulario como los pide el servidor, o { falta }. */
export function leeCampos(red, v) {
  if (!v.fecha !== !v.hora) return { falta:'Ponga el día y la hora, o deje los dos vacíos.' };
  const r = { texto:v.texto || '', ...(v.fecha ? { fecha:v.fecha, hora:v.hora } : {}) };
  if (red !== 'marketplace') return r;
  const limpio = String(v.precio || '').replace(/RD\$|[\s$]/gi, ''), precio = /^(\d{1,3}(,\d{3})+|\d+)$/.test(limpio) ? Number(limpio.replace(/,/g, '')) : 0;
  if (!v.titulo?.trim()) return { falta:'Escriba el título.' };
  if (!precio) return { falta:'Escriba el precio en pesos, sin centavos.' };
  if (!r.texto.trim()) return { falta:'Escriba la descripción.' };
  if (!v.fisico) return { falta:'Marketplace es solo para artículos físicos. Márquelo si lo es.' };
  const categoria = v.categoria?.trim();
  return { ...r, datos:{ titulo:v.titulo.trim(), precio, condicion:v.condicion, producto_fisico:true, ...(categoria ? { categoria } : {}) } };
}
export function pintaMaterial(lista, elegido, esc) {
  return lista.length ? '<ul class="pub-material">' + lista.map((m, i) => '<li><button type="button" data-pub-elige="' + i + '" aria-pressed="' + (m === elegido) + '"' + (m.ya ? ' disabled' : '') + '>' + (imagen(m.imagen) ? '<img src="' + esc(m.imagen) + '" alt="" loading="lazy">' : '<span></span>')
    + '<b>' + esc(m.nombre) + '</b><small>' + esc(m.ya ? 'Ya está en la lista' : m.categoria_nombre + (m.laminas ? ' · ' + m.laminas + ' láminas' : '')) + '</small></button></li>').join('') + '</ul>' : '<p class="pub-vacio">No hay nada aprobado para esto.</p>';
}

export function createPublicacionesView({ esc, llama, avisa, hueco, cuadro, confirma, enApp = () => false, abreApp = () => {}, redesApp = () => null, visible = () => true, uuid = () => crypto.randomUUID() }) {
  let raiz = null, datos = null, fallo = '', ocupado = false, pedido = 0, nueva = null, reloj = 0;
  const $ = s => raiz.querySelector(s), pieza = id => datos?.piezas.find(p => p.id === id);
  function pinta() {
    $('.pub-app').hidden = !enApp(); $('.pub-nueva').hidden = !nueva; $('.pub-lista').hidden = !!nueva; $('[data-pub-nueva]').hidden = !!nueva || !datos;
    if (!datos) { $('.pub-lista').innerHTML = fallo ? '<div class="pub-vacio" role="alert"><p>' + esc(fallo) + '</p><button type="button" class="btn-linea" data-pub-recarga>Reintentar</button></div>' : '<p class="pub-vacio"><span class="cargando"></span> Consultando…</p>'; return; }
    if (!nueva) $('.pub-lista').innerHTML = pintaVinculos(redesApp(), enApp(), esc) + '<h2>Publicar solo</h2><ul class="pub-cuentas">' + datos.cuentas.map(c => pintaCuenta(c, esc, ocupado)).join('') + '</ul>' + pintaPiezas(datos.piezas, esc, ocupado);
  }
  async function carga() {
    clearTimeout(reloj);
    const mio = ++pedido, r = await llama({ action:'crmPublicaciones', operation:'vista' }).catch(() => null);
    if (mio !== pedido) return;
    if (r?.ok && r.cuentas && r.piezas) { datos = r; fallo = ''; }
    else if (!datos) fallo = r?.status === 403 ? 'Solo el administrador publica en redes.' : [400, 404, 503].includes(r?.status) ? 'El servidor todavía no tiene encendida esta pantalla.' : 'No se pudo leer. ' + (r?.error || 'Sin respuesta del servidor.');
    // No se redibuja con el dedo encima: un botón no puede cambiar de sitio mientras se pulsa.
    if (visible() && !raiz.querySelector('.pub-lista button:active')) pinta();
    if (datos && visible()) reloj = setTimeout(() => { if (visible() && !nueva && !ocupado) void carga(); }, 30_000);
  }
  async function haz(cuerpo, bien) {
    if (ocupado) return null;
    ocupado = true; pinta();
    const r = await llama({ action:'crmPublicaciones', ...cuerpo }).catch(() => null);
    ocupado = false;
    if (r?.ok) { if (bien) avisa(...bien(r)); } else avisa('No se hizo', r?.error || 'Sin respuesta del servidor.');
    await carga(); pinta();
    return r;
  }
  async function aprueba(p) {
    const marca = (n, t) => '<label class="pub-marca"><input type="checkbox" name="' + n + '"><span>' + t + '</span></label>', { tutor, cumple } = p.pide;
    const v = await cuadro('Publicar en ' + (RED[p.red] || p.red), '<div class="pub-cuadro"><p>' + esc(cuando(p.programada)) + '. Sale tal como la ve en la lista.</p>'
      + (tutor ? marca('tutor', 'Tengo el permiso del padre, madre o tutor') : p.red === 'tiktok' && p.categoria !== 'Productos' ? marca('menor', 'Sale un menor de edad, y tengo el permiso de su tutor') : '') + (cumple ? marca('cumple', 'Ese día es su cumpleaños') : '') + '</div>', 'Aprobar',
      m => { const si = n => !!m.querySelector('[name="' + n + '"]')?.checked; return tutor && !si('tutor') || cumple && !si('cumple') ? null : { ...(tutor ? { tutor:true } : {}), ...(si('menor') ? { menor:true, tutor:true } : {}), ...(cumple ? { cumple:true } : {}) }; });
    if (v) await haz({ operation:'aprueba', id:p.id, visto:p.huella, ...v }, () => ['Aprobada', 'La app la publica a su hora.']);
  }
  const valores = m => ({ ...Object.fromEntries([...m.querySelectorAll('[name]')].filter(e => e.type !== 'checkbox').map(e => [e.name, e.value])), fisico:!!m.querySelector('[name="fisico"]')?.checked });
  async function edita(p) {
    const [fecha, hora] = diaHora(p.programada);
    const v = await cuadro('Cambiar la publicación', '<div class="pub-cuadro">' + pintaCampos({ red:p.red, texto:p.texto, datos:p.datos, fecha, hora }, datos.condiciones, esc) + '</div>', 'Guardar', m => { const r = leeCampos(p.red, valores(m)); return r.falta ? null : r; });
    if (!v) return;
    // Solo viaja lo que cambió: mover la hora no debe quitarle la aprobación al texto.
    const n = { ...(v.texto !== p.texto ? { texto:v.texto } : {}), ...(v.fecha && (v.fecha !== fecha || v.hora !== hora) ? { fecha:v.fecha, hora:v.hora } : {}), ...(v.datos && ['titulo', 'precio', 'condicion', 'categoria'].some(k => (v.datos[k] || '') !== (p.datos?.[k] || '')) ? { datos:v.datos } : {}) };
    if (Object.keys(n).length) await haz({ operation:'edita', id:p.id, ...n }, () => ['Guardado', n.texto !== undefined || n.datos ? 'Revísela y apruébela.' : 'Cambió la hora.']);
  }
  async function confirmaSalida(p) {
    const v = await cuadro('Sí salió', '<div class="pub-cuadro"><p>Pegue el enlace de la publicación.</p>' + campo('Enlace', '<input name="enlace" type="url" inputmode="url" placeholder="https://">') + '</div>', 'Guardar', m => { const u = m.querySelector('[name="enlace"]').value.trim(); return enlaceBueno(u) ? { enlace:u } : null; });
    if (v) await haz({ operation:'confirma', id:p.salida.id, enlace:v.enlace }, () => ['Quedó como publicada', '']);
  }
  async function repite(p) {
    const mirar = p.salida.mirar;
    if (await confirma(mirar ? 'Abra la cuenta de ' + RED[p.red] + ' y mire que NO esté publicada. Si ya está, saldría dos veces.' : '¿Publicarla otra vez?', { si:mirar ? 'Ya miré: no está' : 'Repetir' })) await haz({ operation:'repite', id:p.salida.id, mire:mirar }, () => ['Se repetirá', 'La app la publica en el próximo turno.']);
  }
  // ---------- nueva ----------
  function pintaNueva() {
    const n = nueva, b = (k, v, t, on) => '<button type="button" data-pub-' + k + '="' + v + '" aria-pressed="' + on + '"' + (on ? ' class="on"' : '') + '>' + t + '</button>';
    $('.pub-nueva').innerHTML = '<div class="pub-partes" role="group" aria-label="Dónde">' + Object.entries(RED).map(([k, t]) => b('red', k, t, k === n.red)).join('') + '</div>'
      + '<div class="pub-partes chicas" role="group" aria-label="Categoría">' + CATEGORIAS.map(([k, t]) => b('categoria', k, t, k === n.categoria)).join('') + '</div>'
      + (n.fallo ? '<p class="pub-vacio" role="alert">' + esc(n.fallo) + '</p>' : n.material ? pintaMaterial(n.material, n.elegido, esc) : '<p class="pub-vacio"><span class="cargando"></span> Buscando…</p>')
      + (n.elegido ? '<form class="pub-cuadro">' + pintaCampos({ red:n.red, texto:n.elegido.texto }, datos.condiciones, esc) + '<div class="pub-acc"><button type="submit" class="btn-solido">Dejar por aprobar</button><button type="button" class="btn-linea" data-pub-cierra>Cancelar</button></div></form>' : '<div class="pub-acc"><button type="button" class="btn-linea" data-pub-cierra>Cancelar</button></div>');
  }
  async function buscaMaterial() {
    const n = nueva; Object.assign(n, { material:null, elegido:null, fallo:'' }); const vez = n.vez = (n.vez || 0) + 1; pintaNueva();
    const r = await llama({ action:'crmPublicaciones', operation:'material', red:n.red, ...(n.categoria ? { categoria:n.categoria } : {}) }).catch(() => null);
    if (nueva !== n || vez !== n.vez) return;
    if (r?.ok) n.material = r.material; else n.fallo = 'No se pudo leer. ' + (r?.error || 'Sin respuesta del servidor.');
    pintaNueva();
  }
  async function crea(form) {
    const n = nueva, v = leeCampos(n.red, valores(form));
    if (v.falta) return avisa('Falta algo', v.falta);
    if (n.guardando) return;
    n.guardando = true; const boton = form.querySelector('[type="submit"]'); boton.disabled = true;
    // El mismo número si se repite el toque: el servidor no la crea dos veces.
    const r = await llama({ action:'crmPublicaciones', operation:'crea', id:n.id, red:n.red, tipo:n.elegido.tipo, origen:n.elegido.origen, ...v }).catch(() => null);
    n.guardando = false; boton.disabled = false;
    if (!r?.ok) return avisa('No se guardó', r?.error || 'Sin respuesta del servidor.');
    if (nueva === n) nueva = null;
    avisa('Quedó por aprobar', 'No sale hasta que usted la apruebe.'); await carga(); pinta();
  }
  function pulsa(ev) {
    const b = ev.target.closest('button'); if (!b) return;
    const d = b.dataset, cuenta = c => datos.cuentas.find(x => x.red === c);
    if ('pubRecarga' in d) { fallo = ''; if (!datos) pinta(); return void carga(); }
    if ('pubAbre' in d) return abreApp();
    if (d.pubVincula) return abreApp(d.pubVincula);
    if ('pubNueva' in d) { nueva = { id:uuid(), red:'tiktok', categoria:'' }; pinta(); return void buscaMaterial(); }
    if ('pubCierra' in d) { nueva = null; pinta(); return void carga(); }
    if (d.pubRed) { nueva.red = d.pubRed; nueva.id = uuid(); return void buscaMaterial(); }
    if ('pubCategoria' in d) { nueva.categoria = d.pubCategoria; nueva.id = uuid(); return void buscaMaterial(); }
    if (d.pubElige) { nueva.elegido = nueva.material[Number(d.pubElige)]; nueva.id = uuid(); pintaNueva(); return raiz.querySelector('.pub-nueva form')?.scrollIntoView({ block:'nearest' }); }
    if (d.pubFija) { const c = cuenta(d.pubFija), usuario = c?.app?.usuario; return void (async () => { if (usuario && await confirma('¿Publicar siempre con «' + usuario + '» en ' + c.nombre + '?', { si:'Es mi cuenta' })) await haz({ operation:'fija', cuenta:c.red, usuario }, () => ['Cuenta confirmada', usuario]); })(); }
    if (d.pubPara) return void haz({ operation:'para', cuenta:d.pubPara }, () => ['Detenida', 'No sale nada más por esa cuenta.']);
    if (d.pubReanuda) return void haz({ operation:'reanuda', cuenta:d.pubReanuda }, () => ['Reanudada', '']);
    const p = pieza(d.pubAprueba || d.pubEdita || d.pubRechaza || d.pubConfirma || d.pubRepite);
    if (!p) return;
    if (d.pubAprueba) return void aprueba(p);
    if (d.pubEdita) return void edita(p);
    if (d.pubConfirma) return void confirmaSalida(p);
    if (d.pubRepite) return void repite(p);
    void (async () => { if (await confirma('¿Descartar esta publicación?', { si:'Descartar' })) await haz({ operation:'rechaza', id:p.id }, () => ['Descartada', 'No saldrá.']); })();
  }
  function montaPublicaciones() {
    if (!raiz) {
      raiz = hueco('publicaciones', '<div class="hoja pub"><header class="pub-cab"><div><h1>TikTok y Marketplace</h1><p class="bajada">Usted aprueba y su app de Windows lo sube.</p></div><div class="pub-acc"><button type="button" class="btn-linea pub-app" data-pub-abre hidden>Abrir Redes</button><button type="button" class="btn-solido" data-pub-nueva hidden>Nueva</button></div></header><div class="pub-nueva" hidden></div><div class="pub-lista"></div></div>');
      raiz.addEventListener('click', pulsa);
      raiz.addEventListener('submit', ev => { ev.preventDefault(); if (nueva?.elegido) void crea(ev.target); });
    }
    pinta(); void carga();
  }
  // La app avisa cuando una red cambia: se repinta si la pantalla está delante y nadie la está usando.
  montaPublicaciones.refresca = () => { if (raiz && datos && visible() && !nueva && !ocupado && !raiz.querySelector('.pub-lista button:active')) pinta(); };
  return montaPublicaciones;
}
