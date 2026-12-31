// «Equipo de marketing», en Promocionar: ocho agentes que trabajan solos en la PC ERICK con la llave de la API del dueño. El servidor
// (crmEquipo) manda los estados con sus frases ya escritas. Desde aquí se encienden, se leen sus informes y se les pide trabajo; lo que proponen
// se aprueba en Sesiones de trabajo. Los informes los escribe una IA, también sobre páginas ajenas: se pintan solo como texto.
const ZONA = 'America/Santo_Domingo', enRD = v => new Date(v).toLocaleString('es-DO', { timeZone:ZONA, day:'numeric', month:'short', hour:'numeric', minute:'2-digit' });
const dolares = n => 'US$' + Number(n || 0).toFixed(2);
const VIVA_MS = 60_000;
const TIPO = { tarea:p => p.titulo, publicacion:p => p.titular, mensaje:p => p.texto };
const queEs = p => p.titulo !== undefined ? 'tarea' : p.titular !== undefined ? 'publicacion' : 'mensaje';
const PROPUESTA = Object.freeze({ por_aprobar:['ok', 'Por aprobar'], no_paso:['', 'No pasó'], sin_dejar:['', 'Sin dejar'] });

// Solo una dirección https se convierte en enlace, y se ve de qué sitio es.
export function fuenteHtml(v, internet, esc) {
  if (!v) return '';
  if (!internet) return '<small>' + esc(v) + '</small>';
  let u; try { u = new URL(v); } catch { return ''; }
  return u.protocol === 'https:' ? '<a href="' + esc(u.href) + '" target="_blank" rel="noopener noreferrer nofollow">' + esc(u.hostname.replace(/^www\./, '')) + '</a>' : '';
}
export function pintaArranque(d, esc) {
  if (d.estrenado || d.encendido) return '';
  return '<section class="eq-arranque"><h2>Antes de encenderlo</h2><ul><li>Usa la llave de la API de Claude y se paga aparte de su suscripción. Con todos trabajando se calcula entre US$6 y US$11 al mes.</li>'
    + '<li>Entra en el tope de ' + dolares(d.total.tope).replace('.00', '') + ' al mes de toda la IA del CRM. Se paran solos antes de tocar lo de atender clientes.</li><li>Nada se envía, se publica ni cambia de precio: todo espera su aprobación.</li></ul>'
    + (d.puede_cambiar ? '<button type="button" class="btn-solido" data-eq-enciende>Encender el equipo</button>' : '<p>Lo enciende el dueño.</p>') + '</section>';
}
const campos = d => '<label>Lo más que puede gastar en un día, en US$<input type="number" step="0.01" min="' + Number(d.limites.dia[0]) + '" max="' + Number(d.limites.dia[1]) + '" data-eq-dia value="' + Number(d.topes.dia) + '"></label>';
export function pintaEstado(d, esc) {
  if (!d.estrenado && !d.encendido) return '';
  return '<div class="cf-fila"><div class="cf-que"><b>' + (d.encendido ? 'Encendido' : 'Apagado') + '</b><span>Hoy ' + dolares(d.gastado.hoy) + ' de ' + dolares(d.topes.dia) + '. Este mes el equipo lleva ' + dolares(d.total.equipo) + ', y toda la IA del CRM ' + dolares(d.total.gastado) + ' de ' + dolares(d.total.tope) + '.</span></div>'
    + '<div class="cf-control"><input type="checkbox" role="switch" class="cf-sw" data-eq-todo aria-label="Equipo de marketing"' + (d.encendido ? ' checked' : '') + (d.puede_cambiar ? '' : ' disabled') + '></div></div>';
}
export function pintaAvisos(d, esc) {
  return (d.falta ? '<p class="eq-ojo" role="status">' + esc(d.falta) + ' Hasta entonces no trabaja nadie.</p>' : '') + (d.encendido && d.corredor.estado !== 'bien' ? '<p class="eq-ojo" role="status">' + esc(d.corredor.dice) + '</p>' : '');
}
export function pintaAgente(a, d, esc, abierto) {
  const id = esc(a.clave), marcha = a.estado === 'curso' || a.estado === 'espera';
  return '<li' + (a.activo ? '' : ' class="eq-quieto"') + '><div class="eq-que"><h3>' + esc(a.nombre) + '</h3><p>' + esc(a.que_hace) + '</p>'
    + (a.informe ? '<button type="button" class="eq-ultimo" data-eq-ver="' + esc(a.informe.id) + '" aria-expanded="' + (abierto === a.informe.id) + '"><b>' + esc(a.informe.titular) + '</b><span>' + esc(enRD(a.informe.fin)) + (a.informe.dejo ? '. Dejó ' + Number(a.informe.dejo) + ' por aprobar' : '') + '</span></button>' : '')
    + '<p class="eq-dice' + (a.estado === 'fallo' ? ' mal' : '') + '">' + esc(a.dice) + '</p></div>'
    + '<div class="eq-mandos"><input type="checkbox" role="switch" class="cf-sw" data-eq-agente="' + id + '" aria-label="' + esc(a.nombre) + '"' + (a.activo ? ' checked' : '') + (d.puede_cambiar ? '' : ' disabled') + '>'
    + (!d.puede_cambiar || !d.encendido || !a.activo || a.estado === 'curso' ? '' : marcha ? '<button type="button" class="btn-linea" data-eq-cancela="' + esc(a.en_espera) + '">Cancelar</button>' : '<button type="button" class="btn-linea" data-eq-pide="' + id + '">Trabajar ahora</button>') + '</div></li>';
}
export function pintaInforme(r, esc) {
  if (!r) return '';
  const propuestas = r.propuestas.map(p => {
    const [tono, dice] = PROPUESTA[p.estado] || PROPUESTA.sin_dejar, tipo = queEs(p);
    return '<li><i class="chip ' + tono + '">' + dice + '</i><div><b>' + esc(TIPO[tipo](p)) + '</b>' + (p.motivo ? '<span>' + esc(p.motivo) + '</span>' : '') + (p.por_que ? '<span>No se dejó: ' + esc(p.por_que) + '</span>' : '') + '</div></li>';
  }).join('');
  return '<article class="eq-informe"><header><div><h2 tabindex="-1">' + esc(r.titular) + '</h2><p>' + esc(r.nombre) + ', ' + esc(enRD(r.fin)) + (r.costo === null ? '' : '. Costó ' + dolares(r.costo)) + '</p></div><button type="button" class="btn-linea" data-eq-cierra>Cerrar</button></header>'
    + '<ul class="eq-hallazgos">' + r.hallazgos.map(h => '<li><b>' + esc(h.que) + '</b>' + (h.prueba ? '<span>' + esc(h.prueba) + '</span>' : '') + '<small>' + (h.seguro === 'visto' ? 'Visto en ' + (fuenteHtml(h.fuente, r.internet, esc) || 'los datos') : 'Es una conclusión de la IA: compruébela') + '</small></li>').join('') + '</ul>'
    + (r.falta ? '<p class="eq-falta"><b>No se pudo saber:</b> ' + esc(r.falta) + '</p>' : '')
    + (propuestas ? '<h3>Lo que propone</h3><ul class="eq-propone">' + propuestas + '</ul>' + (r.propuestas.some(p => p.estado === 'por_aprobar') ? '<button type="button" class="btn-solido" data-eq-aprueba>Ir a aprobar</button>' : '') : '') + '</article>';
}
export function pintaAjustes(d, esc) {
  if (!d.puede_cambiar) return '';
  return '<summary>Ajustes</summary><form data-eq-ajustes class="eq-topes">' + campos(d)
    + '<label class="eq-ancho">Zona donde busca clientes<input type="text" maxlength="80" data-eq-zona value="' + esc(d.zona) + '"></label>'
    + '<label class="eq-ancho">Competidores que quiere vigilar<textarea rows="4" data-eq-rivales placeholder="Uno por línea: el nombre o su página web">' + esc(d.competidores.join('\n')) + '</textarea></label>'
    + '<button type="submit" class="btn-solido">Guardar</button></form>';
}

export function createEquipo({ esc, llama, avisa, hueco, confirma, irAAprobar, visible = () => true, programa = (fn, ms) => setTimeout(fn, ms), cancela = id => clearTimeout(id) }) {
  let raiz = null, datos = null, informe = null, ocupado = false, reloj = null, turno = 0, error = '';
  const $ = s => raiz.querySelector(s), manda = (operation, x) => llama({ action:'crmEquipo', operation, ...x }).catch(() => null);
  const fallo = r => r && !r.red && !r.tiempo && r.error || 'Sin respuesta del servidor. Pruebe otra vez.';
  const enMarcha = () => !!datos?.agentes.some(a => a.estado === 'curso' || a.estado === 'espera');
  function revisa() { if (reloj !== null) cancela(reloj); reloj = null; if (raiz?.isConnected && enMarcha()) reloj = programa(() => { reloj = null; if (raiz?.isConnected && visible()) void lee(); else revisa(); }, VIVA_MS); }
  function trozo(parte, html) { const n = $('[data-eq="' + parte + '"]'); if (n.dataset.html !== html) { n.innerHTML = html; n.dataset.html = html; } }
  function pinta() {
    trozo('arranque', pintaArranque(datos, esc)); trozo('estado', pintaEstado(datos, esc)); trozo('avisos', pintaAvisos(datos, esc));
    trozo('agentes', '<ul class="eq-lista">' + datos.agentes.map(a => pintaAgente(a, datos, esc, informe?.id)).join('') + '</ul>');
    trozo('informe', pintaInforme(informe, esc));
    // Abiertos se está escribiendo en ellos: no se tocan.
    if (!$('[data-eq="ajustes"]').open) trozo('ajustes', pintaAjustes(datos, esc));
    if ($('[data-eq-error]').textContent !== error) $('[data-eq-error]').textContent = error;
    // Un interruptor que el servidor no aceptó vuelve a su sitio.
    raiz.querySelectorAll('[data-eq-agente]').forEach(x => { x.checked = !!datos.agentes.find(a => a.clave === x.dataset.eqAgente)?.activo; });
    const todo = $('[data-eq-todo]'); if (todo) todo.checked = datos.encendido;
    raiz.querySelectorAll('button:not([data-eq-cierra],[data-eq-ver],[data-eq-aprueba]),input[role=switch]').forEach(x => { x.disabled = ocupado || !datos.puede_cambiar; });
  }
  async function lee() {
    const mio = ++turno, r = await manda('lee');
    if (mio !== turno || !raiz) return;
    if (r?.ok && r.agentes) { datos = r; pinta(); }
    else if (!datos) trozo('arranque', '<p class="cf-aviso" role="alert">' + esc([400, 404, 503].includes(r?.status) && !String(r?.code || '').startsWith('local_server_') ? 'El servidor todavía no tiene instalada esta parte.' : r?.status === 403 ? 'Solo un administrador puede verla.' : fallo(r)) + ' <button type="button" class="btn-linea" data-eq-otra>Reintentar</button></p>');
    revisa();
  }
  async function cambia(operation, x, listo) {
    if (ocupado || !datos?.puede_cambiar) return false;
    ocupado = true; error = ''; turno++; pinta();
    let r = await manda(operation, x), no = false;
    // Que unos chats salgan de la PC lo pregunta el servidor con sus palabras.
    if (r?.code === 'acepta_datos') { if (await confirma(r.error + '\n\n¿Encenderlo?', { si:'Sí, encenderlo', no:'Dejarlo apagado' })) r = await manda(operation, { cambios:{ ...x.cambios, acepto_datos:true } }); else no = true; }
    ocupado = false;
    if (r?.ok) { datos = r; if (listo) avisa(listo); } else if (!no) error = fallo(r);
    if (raiz) pinta();
    revisa();
    return !!r?.ok;
  }
  async function ve(id) {
    if (informe?.id === id) { informe = null; return pinta(); }
    const r = await manda('informe', { id });
    if (!raiz) return;
    informe = r?.ok ? r : null; error = r?.ok ? '' : fallo(r); pinta();
    const t = $('.eq-informe h2'); t?.focus?.({ preventScroll:true }); t?.scrollIntoView?.({ block:'start', behavior:'smooth' });
  }
  function pulsa(b) {
    const x = b.dataset;
    if ('eqOtra' in x) return lee();
    if (x.eqVer) return ve(x.eqVer);
    if ('eqCierra' in x) { informe = null; return pinta(); }
    if ('eqAprueba' in x) return irAAprobar();
    if ('eqEnciende' in x) return cambia('ajusta', { cambios:{ encendido:true } }, 'Encendido');
    if (x.eqPide) return cambia('pide', { agente:x.eqPide }, 'Empieza en la próxima pasada de ERICK');
    if (x.eqCancela) return cambia('cancela', { id:x.eqCancela });
  }
  return () => {
    // Al volver a la pantalla se lee otra vez, sin perder lo abierto.
    if (raiz?.isConnected) return void lee();
    raiz = hueco('equipoia', '<div class="hoja eq"><header><h1>Equipo de marketing</h1><p class="bajada">Estudian su negocio, buscan clientes y miran a la competencia. Todo se lo dejan listo para aprobar.</p></header>'
      + '<div data-eq="arranque"><p class="cf-aviso"><span class="cargando"></span> Cargando…</p></div><div data-eq="estado"></div><div data-eq="avisos"></div><p class="eq-error" data-eq-error role="alert"></p><div data-eq="informe"></div><div data-eq="agentes"></div><details class="eq-ajustes" data-eq="ajustes"></details></div>');
    if (!raiz) return;
    raiz.addEventListener('click', ev => { const b = ev.target.closest('button'); if (b && b.type !== 'submit') void pulsa(b); });
    raiz.addEventListener('change', ev => {
      const x = ev.target.dataset;
      if ('eqTodo' in x) void cambia('ajusta', { cambios:{ encendido:ev.target.checked } });
      else if (x.eqAgente) void cambia('ajusta', { cambios:{ agentes:{ [x.eqAgente]:ev.target.checked } } });
    });
    raiz.addEventListener('submit', async ev => {
      ev.preventDefault(); const f = ev.target;
      const cambios = { tope_dia:Number(f.querySelector('[data-eq-dia]').value), zona:f.querySelector('[data-eq-zona]').value.trim(), competidores:f.querySelector('[data-eq-rivales]').value.split('\n').map(l => l.trim()).filter(Boolean) };
      if (await cambia('ajusta', { cambios }, 'Guardado')) { $('[data-eq="ajustes"]').open = false; pinta(); }
    });
    void lee();
  };
}
