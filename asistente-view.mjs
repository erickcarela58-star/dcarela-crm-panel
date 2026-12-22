// El asistente del dueño (v561): conversación, el trabajo del equipo a la vista y propuestas para aprobar sin salir de donde se está.
// Nada llega a un cliente desde aquí sin pasar por las mismas confirmaciones de «Empleado digital».
import { confirmaPropuesta, pintaDeshacer, pintaTarjeta, quePasa, traeFlyer } from './empleado-view.mjs?v=561';
import { enMs, pintaProceso, textoReloj } from './asistente-proceso.mjs?v=558';

const LARGO = 600, TURNOS = 6, CADA_ABIERTO_MS = 3000, CADA_CERRADO_MS = 12000, SEGUNDO_MS = 1000, AIRE = 12, NOTA = '\n\nRegistro del sistema:';
const ATAJOS = Object.freeze([
  { texto:'¿Qué es lo más importante hoy?' },
  { texto:'¿Qué clientes esperan respuesta?', equipo:true },
  { texto:'Prepare las publicaciones de esta semana', equipo:true },
  { texto:'Revise los anuncios y dígame qué cambiar', equipo:true },
  { texto:'¿Cuánto se vendió hoy?', equipo:true },
  { texto:'¿Qué sesiones y entregas están pendientes?', equipo:true },
  { texto:'Prepare los seguimientos de quienes cotizaron y no reservaron' },
  { texto:'Ordene los chats que ya terminaron', equipo:true },
]);
// La nota del servidor solo hace falta cuando el texto promete algo que no quedó guardado.
const MAX_ATENDIDOS = 40;   // los que el servidor acepta de una vez
const promete = t => /dej[éoó]|prepar|propuest|propuse|aprob/i.test(t);
const limpia = t => String(t || '').replace(/\*\*/g, '').trim();
const turnoVivo = datos => datos?.trabajando ? datos.turnos[0] : null;
// Lo que se abre mientras trabaja se pliega al terminar: son dos llaves distintas.
const llaveDe = (id, vivo) => id + (vivo ? ':vivo' : '');

// Las personas que nombra la respuesta, para abrir su chat de una vez.
function pintaChats(chats, esc) {
  const lista = (Array.isArray(chats) ? chats : []).filter(c => c?.id && c.nombre);
  return lista.length ? '<div class="asi-atajos" role="group" aria-label="Abrir chat">' + lista.map(c => '<button type="button" data-emp-chat="' + esc(c.id) + '" aria-label="Abrir el chat de ' + esc(c.nombre) + '">' + esc(c.nombre) + '</button>').join('') + '</div>' : '';
}
function pintaRespuesta(turno, esc) {
  const [informe, nota] = String(turno.informe || '').split(NOTA);
  return '<p class="asi-el">' + esc(limpia(informe) || 'No dejó respuesta.') + '</p>'
    + (/no guardó ninguna/.test(nota || '') && promete(informe) ? '<p class="asi-nota">En esta respuesta no quedó guardada ninguna acción.</p>' : '')
    + pintaChats(turno.chats, esc);
}
// Lo que el dueño ya atendió por teléfono o en el local: un toque, sin más preguntas. El servidor dice a quiénes y si todavía falta marcarlos.
function pintaOfrece(turno, esc) {
  const o = turno.ofrece, n = o?.operacion === 'atendidos' && Array.isArray(o.ids) ? o.ids.length : 0;
  return n ? '<div class="asi-accion"><button type="button" class="btn-linea" data-asi-atendidos="' + esc(o.turno) + '">' + esc(o.texto || 'Ya los atendí') + '</button><p class="asi-nota">'
    + (n === 1 ? 'Sale de los que esperan y vuelve solo si escribe otra vez.' : 'Salen de los que esperan y vuelven solos si escriben otra vez.') + '</p></div>' : '';
}
// Lo último que se marcó va debajo de la lista a la que se refiere: la más reciente que nombra a esas personas y se vio antes de marcarlas.
function marcadosPorTurno(datos) {
  const por = new Map();
  for (const p of datos.propuestas.filter(x => x.tipo === 'atendidos' && x.estado === 'hecha' && x.resultado)) {
    const at = enMs(p.datos?.marcado_at || p.decidida_at), ids = (p.datos?.chats || []).map(c => c.id), previos = datos.turnos.slice(0, TURNOS).filter(t => enMs(t.inicio) <= at);
    const turno = previos.find(t => ids.every(id => (t.chats || []).some(c => c.id === id))) || previos[0];
    if (turno && !(por.get(turno.id)?.at >= at)) por.set(turno.id, { at, p });
  }
  return por;
}
const pintaMarcados = (p, esc) => '<div class="asi-accion"><p class="asi-nota">' + esc(p.resultado) + '</p>' + pintaDeshacer(p, esc) + '</div>';
/* La charla en partes con nombre: al actualizar solo se cambia la que trae algo nuevo, y lo que se está leyendo o corrigiendo no se toca. */
export function bloquesDeCharla(datos, esc, abiertos = new Map()) {
  if (!datos) return [{ clave:'espera', html:'<p class="asi-nota" role="status"><span class="cargando"></span> Abriendo…</p>' }];
  const vivo = turnoVivo(datos), porAprobar = datos.propuestas.filter(p => p.estado === 'propuesta'), marcados = marcadosPorTurno(datos);
  const charla = datos.turnos.slice(0, TURNOS).reverse().flatMap(t => {
    const corre = t === vivo, marcado = marcados.get(t.id)?.p, ofrece = corre ? '' : pintaOfrece(t, esc), proceso = pintaProceso(t, datos, { vivo:corre, abierto:abiertos.get(llaveDe(t.id, corre)) ?? corre }, esc);
    return [
      { clave:'pide:' + t.id, html:t.encargo ? '<p class="asi-yo">' + esc(t.encargo) + '</p>' : '<p class="asi-nota">Revisión del día</p>' },
      ...(proceso ? [{ clave:'proceso:' + t.id, html:proceso }] : []),
      ...(corre ? [] : [{ clave:'dice:' + t.id, html:pintaRespuesta(t, esc) }]),
      ...(marcado ? [{ clave:'marcados:' + t.id, html:pintaMarcados(marcado, esc) }] : []),
      ...(ofrece ? [{ clave:'ofrece:' + t.id, html:ofrece }] : []),
    ];
  });
  const atajos = datos.trabajando ? [] : ATAJOS.filter(a => !a.equipo || datos.conEquipo);
  return [
    ...(charla.length ? charla : [{ clave:'saludo', html:'<p class="asi-el">Dígame qué necesita. Reviso los chats, las sesiones y la agenda, y le dejo cada acción lista para aprobar aquí mismo.</p>' }]),
    ...(porAprobar.length ? [{ clave:'titulo', html:'<h2 class="asi-titulo">Por aprobar · ' + porAprobar.length + '</h2>' }, ...porAprobar.map(p => ({ clave:'propuesta:' + p.id, html:pintaTarjeta(p, esc) }))] : []),
    ...(atajos.length ? [{ clave:'atajos', html:'<div class="asi-atajos">' + atajos.map(a => '<button type="button" data-asi-atajo>' + esc(a.texto) + '</button>').join('') + '</div>' }] : []),
  ];
}
export const pintaCharla = (datos, esc, abiertos) => bloquesDeCharla(datos, esc, abiertos).map(b => b.html).join('');
// Por qué no puede trabajar ahora, o cadena vacía.
export function impide(datos) {
  if (!datos) return '';
  if (!datos.conClaude) return 'Falta la clave de Claude: todavía no puede trabajar.';
  // Al llegar al tope sigue con la IA gratuita si el servidor la tiene; el aviso lo dice.
  return datos.usdMes >= datos.topeUsd && !datos.sigueGratis ? 'Llegó al tope de créditos del mes.' : '';
}

// Cambia solo los bloques distintos. Un mensaje a medio corregir conserva su texto y su cursor aunque su tarjeta cambie.
function cambiaBloque(nodo, html) {
  const foco = nodo.contains(document.activeElement) ? document.activeElement : null, caja = nodo.querySelector('[data-emp-texto]');
  const previo = caja && { valor:caja.value !== caja.defaultValue ? caja.value : null, tenia:foco === caja, de:caja.selectionStart, a:caja.selectionEnd };
  const boton = foco?.dataset.asiAbre !== undefined ? '[data-asi-abre]' : foco?.dataset.empDecide ? '[data-emp-decide="' + foco.dataset.empDecide + '"]' : '';
  nodo.innerHTML = html;
  const nueva = nodo.querySelector('[data-emp-texto]');
  if (previo && nueva) {
    if (previo.valor !== null) nueva.value = previo.valor;
    if (previo.tenia) { nueva.focus({ preventScroll:true }); nueva.setSelectionRange(previo.de, previo.a); }
  }
  if (boton) nodo.querySelector(boton)?.focus({ preventScroll:true });
}
function poneBloques(cuerpo, bloques, pintados) {
  const claves = new Set(bloques.map(b => b.clave)), nodos = new Map([...cuerpo.children].map(n => [n.dataset.asiBloque, n]));
  for (const [clave, nodo] of nodos) if (!claves.has(clave)) { nodo.remove(); nodos.delete(clave); pintados.delete(clave); }
  bloques.forEach(({ clave, html }, i) => {
    const nodo = nodos.get(clave) || Object.assign(document.createElement('div'), { className:'asi-bloque' });
    nodo.dataset.asiBloque = clave;
    if (cuerpo.children[i] !== nodo) cuerpo.insertBefore(nodo, cuerpo.children[i] || null);
    if (pintados.get(clave) !== html) { cambiaBloque(nodo, html); pintados.set(clave, html); }
  });
}

// El bloque que no debe moverse al actualizar. El del trabajo crece por dentro: con su inicio fuera de la vista empujaría lo que se está leyendo, así que queda de último.
function anclaDe(c) {
  const desde = c.scrollTop, hasta = desde + c.clientHeight, vistos = [...c.children].filter(n => n.offsetTop + n.offsetHeight > desde && n.offsetTop < hasta);
  return vistos.find(n => n.contains(document.activeElement) && !n.dataset.asiBloque.startsWith('proceso:')) || vistos.find(n => n.offsetTop >= desde) || vistos[0];
}

export function createAsistente({ esc, llama, avisa, confirma, abreChat, alCambiar }) {
  let raiz = null, datos = null, abierto = false, ocupado = false, falla = '', reloj = 0, segundero = 0, desfase = 0;
  const pintados = new Map(), abiertos = new Map();
  const cuerpo = () => raiz.querySelector('.asi-cuerpo'), forma = () => raiz.querySelector('form'), bloqueDe = clave => cuerpo().querySelector('[data-asi-bloque="' + CSS.escape(clave) + '"]');
  const anuncia = texto => { raiz.querySelector('[data-asi-anuncia]').textContent = texto; };
  function programa() {
    clearTimeout(reloj);
    if (datos?.trabajando) reloj = setTimeout(() => void consulta(), abierto ? CADA_ABIERTO_MS : CADA_CERRADO_MS);
  }
  // Un segundero propio: solo cambia el texto de los tiempos, y se apaga al cerrar o al terminar.
  function ponHora() {
    const ahora = Date.now() + desfase;
    cuerpo().querySelectorAll('[data-asi-desde]').forEach(t => { t.textContent = textoReloj(Number(t.dataset.asiDesde), ahora); });
  }
  function llevaHora() {
    const hace = abierto && !!datos?.trabajando;
    if (hace && !segundero) segundero = setInterval(ponHora, SEGUNDO_MS);
    if (!hace && segundero) { clearInterval(segundero); segundero = 0; }
  }
  function pinta() {
    if (!raiz) return;
    llevaHora();
    if (!abierto) return;
    const aviso = impide(datos) || datos?.aviso || '', pie = raiz.querySelector('.asi-aviso'), c = cuerpo();
    pie.textContent = aviso; pie.hidden = !aviso;
    forma().querySelector('button').disabled = ocupado || !datos || datos.trabajando || !!impide(datos);
    const ancla = anclaDe(c), estaba = ancla ? ancla.offsetTop - c.scrollTop : 0;
    poneBloques(c, falla && !datos ? [{ clave:'falla', html:falla }] : bloquesDeCharla(datos, esc, abiertos), pintados);
    if (ancla?.isConnected) c.scrollTop = ancla.offsetTop - estaba;
    c.querySelectorAll('[data-emp-decide],[data-asi-atendidos],[data-emp-deshace]').forEach(b => { b.disabled = ocupado; });
    ponHora();
  }
  // La última pregunta arriba y su respuesta debajo; las tarjetas siguen después.
  function alUltimo() { const ultimo = datos?.turnos[0] && bloqueDe('pide:' + datos.turnos[0].id); if (ultimo) cuerpo().scrollTop = ultimo.offsetTop - AIRE; }
  function siguiendo(turno) {
    const c = cuerpo(), n = bloqueDe('proceso:' + turno.id);
    return !!n && n.offsetTop + n.offsetHeight > c.scrollTop && n.offsetTop < c.scrollTop + c.clientHeight && !document.activeElement?.closest?.('[data-asi-bloque^="propuesta:"]');
  }
  async function pide(cuerpoPedido) {
    if (ocupado) return null;
    ocupado = true; pinta();
    const r = await llama({ action:'crmEmpleado', ...cuerpoPedido }).catch(() => null);
    ocupado = false;
    // Recién mandado, el inicio del turno es «ahora» en el reloj del servidor: con eso se cuenta igual aunque esta PC vaya adelantada.
    const inicio = r?.ok && cuerpoPedido.operation === 'trabaja' ? enMs(turnoVivo(r)?.inicio) : NaN;
    if (Number.isFinite(inicio)) desfase = inicio - Date.now();
    if (r?.ok) { alCambiar(r); return r; }
    avisa('No se pudo completar', r?.error || 'Sin respuesta del servidor.');
    pinta();
    return null;
  }
  async function consulta() {
    if (ocupado) return programa();
    const r = await llama({ action:'crmEmpleado', operation:'status' }).catch(() => null);
    if (ocupado) return;
    if (r?.ok) { falla = ''; return alCambiar(r); }
    if (!datos) { falla = '<p class="asi-el" role="alert">No se pudo abrir el asistente. ' + esc(r?.error || 'Sin respuesta del servidor.') + '</p><div class="asi-atajos"><button type="button" data-asi-reintenta>Reintentar</button></div>'; return pinta(); }
    programa();
  }
  async function envia(texto) {
    const encargo = texto.trim(), caja = forma().encargo;
    if (!encargo || ocupado || !datos || datos.trabajando || impide(datos)) return;
    if (await pide({ operation:'trabaja', encargo })) { if (caja.value.trim() === encargo) caja.value = ''; alUltimo(); }
  }
  async function decide(boton) {
    const tarjeta = boton.closest('[data-emp-id]'), p = datos.propuestas.find(x => x.id === tarjeta.dataset.empId), aprobar = boton.dataset.empDecide === 'si';
    if (!p) return;
    const texto = tarjeta.querySelector('[data-emp-texto]')?.value.trim();
    if (aprobar && !await confirmaPropuesta(p, texto, datos, { avisa, confirma })) return;
    if (await pide({ operation:'decide', id:p.id, aprobar, ...(aprobar && p.tipo === 'mensaje' ? { texto } : {}) })) avisa('Listo', aprobar ? quePasa(p) + ': hecho.' : 'Propuesta descartada.');
  }
  // Marcar o deshacer de un toque. Si no se pudo, se vuelve a preguntar: el botón puede haber quedado viejo.
  async function marca(pedido, clave, dentro) {
    const r = await pide(pedido);
    if (!r) return consulta();
    avisa('Listo', bloqueDe('marcados:' + clave)?.querySelector('.asi-nota')?.textContent || 'Hecho.');
    if (abierto) cuerpo().querySelector(dentro)?.focus({ preventScroll:true });
  }
  function atendidos(boton) {
    const o = datos.turnos.find(t => t.ofrece?.turno === boton.dataset.asiAtendidos)?.ofrece;
    if (o) return marca({ operation:'atendidos', turno:o.turno, ids:o.ids.slice(0, MAX_ATENDIDOS) }, o.turno, '[data-asi-bloque="' + CSS.escape('marcados:' + o.turno) + '"] [data-emp-deshace]');
  }
  function deshace(boton) {
    const turno = boton.closest('[data-asi-bloque]').dataset.asiBloque.slice('marcados:'.length);
    return marca({ operation:'deshace', id:boton.dataset.empDeshace }, turno, '[data-asi-bloque="' + CSS.escape('ofrece:' + turno) + '"] [data-asi-atendidos]');
  }
  // Se abre en el sitio, sin repintar: el botón tiene que seguir en la página cuando el clic llegue al documento.
  function despliega(boton) {
    const si = boton.getAttribute('aria-expanded') !== 'true', id = boton.dataset.asiAbre, c = cuerpo(), nodo = boton.closest('.asi-bloque'), pegada = nodo.offsetTop < c.scrollTop;
    abiertos.set(llaveDe(id, String(turnoVivo(datos)?.id) === id), si);
    boton.setAttribute('aria-expanded', String(si)); boton.nextElementSibling.hidden = !si;
    // Al plegar desde la línea pegada arriba, la vista vuelve a ella.
    if (pegada && !si) c.scrollTop = nodo.offsetTop - AIRE;
  }
  return {
    monta(nodo) {
      raiz = nodo;
      raiz.innerHTML = '<p class="crm-solo-lector" role="status" data-asi-anuncia></p><div class="asi-cuerpo"></div><p class="asi-aviso" hidden></p><form class="asi-pide"><textarea name="encargo" rows="2" maxlength="' + LARGO + '" aria-label="Escríbale al asistente" placeholder="Pregunte o pida algo…"></textarea><button class="btn-solido">Enviar</button></form>';
      raiz.addEventListener('submit', ev => { ev.preventDefault(); void envia(ev.target.encargo.value); });
      raiz.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && ev.target.name === 'encargo') { ev.preventDefault(); void envia(ev.target.value); } });
      raiz.addEventListener('click', ev => {
        const b = ev.target.closest('button');
        if (!b) return;
        if ('asiAbre' in b.dataset) return despliega(b);
        if ('asiAtajo' in b.dataset) return void envia(b.textContent);
        if ('asiReintenta' in b.dataset) return void consulta();
        if (b.dataset.empChat) return abreChat(b.dataset.empChat);
        if ('empFlyer' in b.dataset) return void traeFlyer(b, { llama, avisa });
        if (b.dataset.asiAtendidos) return void atendidos(b);
        if (b.dataset.empDeshace) return void deshace(b);
        if (b.dataset.empDecide) void decide(b);
      });
    },
    // Todo lo que contesta el servidor entra por aquí, venga del asistente o de la pantalla «Empleado digital».
    recibe(r) {
      const antes = turnoVivo(datos), ahora = turnoVivo(r), acabo = !!antes && antes.id !== ahora?.id, sigue = acabo && abierto && siguiendo(antes);
      datos = r; pinta();
      if (sigue) alUltimo();
      if (abierto && ahora && ahora.id !== antes?.id) anuncia('El asistente está trabajando.');
      if (abierto && acabo) anuncia('El asistente terminó. ' + limpia(String(r?.turnos.find(t => t.id === antes.id)?.informe || '').split(NOTA)[0]));
      programa();
    },
    abre(si, propuesta) {
      const entra = si && !abierto;
      abierto = si; pinta();
      if (entra) { alUltimo(); void consulta(); }
      if (si && propuesta) raiz.querySelector('[data-emp-id="' + CSS.escape(propuesta) + '"]')?.scrollIntoView({ block:'start' });
      programa();
    },
  };
}
