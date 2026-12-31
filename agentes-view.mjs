// «Agentes»: arriba, lo que espera una decisión, de uno en uno (es la misma bandeja de Sesiones de trabajo, con sus confirmaciones; la lista completa
// sale con «Ver todo»); en medio, cada agente con lo que hace, cómo trabaja y sus herramientas; abajo, pedirles algo.
// Aquí se elige cuánto permiso tiene cada agente (permisos-agentes.mjs); los demás interruptores siguen en la pantalla de cada herramienta.
import { createSesiones, cuando } from './sesiones-trabajo-view.mjs?v=588';
import { avisoDeLinea } from './bot-view.mjs?v=588';
import { HERRAMIENTAS } from './panel-vistas.mjs?v=588';
import { pintaPermisos, tiposPara, modoDe, avisoDeOmitir } from './permisos-agentes.mjs?v=588';

const NO_LO_TIENE = [400, 404, 501], LARGO = 560, CADA_MS = 60_000;
const svg = d => '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
// `tipos`: trabajos del empleado digital que le tocan. `fuentes`: apartados de la bandeja. `equipo`: agentes de crmEquipo.
export const AGENTES = Object.freeze([
  { clave:'atencion', nombre:'Atención', hace:'Contesta los chats y le escribe a quien se quedó a medias.', tipos:['mensaje'], fuentes:[], equipo:['seguimiento'],
    icono:svg('<path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l.9-4.4A8 8 0 1 1 20 12z"/>') },
  { clave:'publicaciones', nombre:'Publicaciones', hace:'Diseña y programa Instagram, Facebook, Estados y TikTok.', tipos:['publicacion', 'estado', 'marketplace'], fuentes:['estados', 'carruseles', 'redes', 'planificador'], equipo:['contenido'],
    icono:svg('<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.5 4 3.5 3-2.5 4 3.5"/>') },
  { clave:'campanas', nombre:'Ventas', hace:'Mueve el funnel, los combos y las campañas para vender más.', tipos:['campana', 'segmento'], fuentes:[], equipo:['ofertas'],
    icono:svg('<path d="M20.500 3.500L10.200 13.800"/><path d="M20.500 3.500l-6.600 17-3.700-6.700L3.500 10.100z"/>') },
  { clave:'mercado', nombre:'Buscar clientes', hace:'Busca por dónde traer clientes: anuncios, alianzas, buscadores y competencia.', tipos:['tarea'], fuentes:[], equipo:['metricas', 'competencia', 'alianzas', 'buscadores', 'anuncios'],
    icono:svg('<path d="M4 19.500h16"/><path d="M7 16v-4M12 16V6M17 16v-7"/>') },
]);
const IDEAS = ['Prepare las publicaciones de esta semana', '¿A quién le falta respuesta?', '¿Cómo van los anuncios?'];
const dolares = n => 'US$' + Number(n || 0).toFixed(2);
const suma = (datos, claves, estado) => (datos?.fuentes || []).filter(f => f.leida && (!claves || claves.includes(f.clave))).reduce((n, f) => n + Number(f.cuentas?.[estado] || 0), 0);

/** Lo que espera una decisión. Lo que se aprueba en otra pantalla se cuenta aparte y lleva a su sitio. */
export function porDecidir({ sesiones, publicaciones }) {
  const subidas = (publicaciones?.piezas || []).filter(p => p.estado === 'por_aprobar').length;
  const partes = [
    { n:suma(sesiones, null, 'espera'), texto:'preparadas por los agentes', aqui:true },
    { n:subidas, texto:'de TikTok y Marketplace', vista:'publicaciones' },
  ].filter(p => p.n > 0);
  return { total:partes.reduce((n, p) => n + p.n, 0), partes, ciego:!!sesiones?.fuentes.some(f => !f.leida) };
}
/** Cómo trabaja de verdad, con lo que dice el servidor. Sin dato no se afirma nada. */
export function comoTrabaja(agente, { empleado, bot, equipo, sinEquipo }) {
  // La búsqueda continua la hace el equipo de marketing. Si este servidor no lo tiene, se dice: no está buscando nadie.
  if (agente.clave === 'mercado') return equipo ? equipo.encendido ? equipo.corredor && equipo.corredor.estado !== 'bien' ? ['mal', 'La PC no responde'] : ['ok', 'Buscando siempre'] : ['medio', 'Apagado'] : sinEquipo ? ['mal', 'Falta instalarlo'] : null;
  if (agente.clave === 'atencion' && bot?.lineas) {
    const modos = Object.values(bot.lineas).map(l => l.modo);
    // Encendido no basta: si la línea trae un aviso (se apagó desde WhatsApp, sin Claude, sin confirmar), se dice eso.
    const activas = Object.entries(bot.lineas).filter(([, l]) => l.modo === 'active');
    if (activas.length) return activas.some(([k, l]) => !avisoDeLinea(k, l, bot)) ? ['ok', 'Contesta solo'] : ['mal', 'Revise el bot'];
    if (modos.includes('prueba')) return ['medio', 'Prueba: su chat'];
  }
  if (!empleado?.solo) return null;
  return !empleado.pideSiempre && agente.tipos.some(t => empleado.solo[t] === true) ? ['ok', 'Decide una parte'] : ['medio', 'Espera su sí'];
}
export function pintaEspera(estado, sesiones, esc) {
  const d = porDecidir(estado), usado = Number(sesiones?.usdMes || 0), tope = Number(sesiones?.topeUsd || 0), parte = tope > 0 ? Math.min(100, usado / tope * 100) : 0;
  const curso = suma(sesiones, null, 'curso'), fallos = suma(sesiones, null, 'fallo');
  return '<div class="ag-num"><b>' + d.total + '</b><h2>' + (d.total === 1 ? 'espera por usted' : 'esperan por usted') + '</h2></div>'
    + '<ul>' + d.partes.map(p => '<li>' + (p.aqui ? '<span><b>' + p.n + '</b> ' + esc(p.texto) + '</span>' : '<button type="button" data-ag-ir="' + p.vista + '"><b>' + p.n + '</b> ' + esc(p.texto) + '</button>') + '</li>').join('')
    + (curso ? '<li><span><b>' + curso + '</b> en marcha</span></li>' : '') + (fallos ? '<li><button type="button" data-ag-estado="fallo"><b>' + fallos + '</b> con fallo</button></li>' : '') + '</ul>'
    + (d.ciego ? '<p class="ag-ojo">Una parte no se pudo leer.</p>' : '') + (sesiones?.aviso ? '<p class="ag-ojo">' + esc(sesiones.aviso) + '</p>' : '')
    + (tope ? '<div class="ag-gasto"><span>Claude este mes</span><b>' + dolares(usado) + ' de ' + dolares(tope) + '</b><i role="img" aria-label="' + Math.round(parte) + ' % usado"><em style="width:' + parte.toFixed(1) + '%"></em></i></div>' : '');
}
/** Lo último que dejó: su informe o la fila más reciente de sus apartados. */
export function loUltimo(agente, { sesiones, equipo }) {
  const informes = (equipo?.agentes || []).filter(a => agente.equipo.includes(a.clave) && a.informe).map(a => ({ texto:a.informe.titular, at:a.informe.fin }));
  const filas = (sesiones?.sesiones || []).filter(s => agente.fuentes.includes(s.fuente) && s.estado !== 'pasada').map(s => ({ texto:s.titulo, at:s.at || s.fecha }));
  return [...informes, ...filas].filter(x => x.texto).sort((a, b) => (Date.parse(b.at || 0) || 0) - (Date.parse(a.at || 0) || 0))[0] || null;
}
export function pintaAgente(agente, estado, esc, puedeVer) {
  // Lo de «pide permiso» ya lo dice el interruptor: el aviso de arriba queda para lo que él no dice.
  const conPermisos = !!estado.empleado?.porAgente, dice = comoTrabaja(agente, estado), modo = dice && conPermisos && /su sí|una parte/.test(dice[1]) ? null : dice, ultimo = loUltimo(agente, estado), espera = agente.fuentes.length ? suma(estado.sesiones, agente.fuentes, 'espera') : 0;
  const herramientas = HERRAMIENTAS[agente.clave].filter(([id]) => puedeVer(id));
  return '<article class="ag-uno" data-ag="' + agente.clave + '"><header><i>' + agente.icono + '</i>' + (modo ? '<span class="chip ' + modo[0] + '">' + modo[1] + '</span>' : '') + '</header>'
    + '<h3>' + esc(agente.nombre) + '</h3><p>' + esc(agente.hace) + '</p>'
    + (ultimo ? '<p class="ag-ultimo"><span>Lo último' + (ultimo.at ? ', ' + esc(cuando(ultimo.at)) : '') + '</span>' + esc(ultimo.texto) + '</p>' : '')
    + (espera ? '<button type="button" class="ag-ver" data-ag-ver="' + agente.clave + '"><b>' + espera + '</b> por decidir</button>' : '')
    + pintaPermisos(agente, estado.empleado, esc, estado.cambiando)
    + '<footer>' + (herramientas.length ? '<details class="mas-acc"><summary class="btn-linea">Herramientas</summary><div>' + herramientas.map(([id, nombre]) => '<button type="button" data-ag-ir="' + id + '">' + esc(nombre) + '</button>').join('') + '</div></details>' : '') + '</footer></article>';
}
export const pintaIdeas = esc => IDEAS.map(t => '<button type="button" data-ag-idea>' + esc(t) + '</button>').join('');

export function createAgentes({ hueco, esc, llama, sondea = llama, avisa, confirma, abreChat, irA, puedeVer = () => true, visible, alCambiar, abreEditor }) {
  let raiz = null, turno = 0, reloj = 0;
  const estado = { sesiones:null, bot:null, empleado:null, equipo:null, publicaciones:null, puedePedir:false, cambiando:'' }, $ = s => raiz.querySelector(s);
  const sesiones = createSesiones({ esc, llama, avisa, confirma, abreChat, irA, visible, alCambiar, abreEditor, sencillo:true,
    alDatos: d => { estado.sesiones = d; estado.puedePedir = true; ve(true); $('[data-ag-aviso]').textContent = ''; pinta(); },
    alFallar: () => { trozo('[data-ag-espera]', '<p role="alert">No se pudo leer lo que espera por usted. Se vuelve a intentar solo.</p>'); },
    // Quien no administra, o un servidor anterior: quedan las herramientas de cada agente.
    sinServidor: r => { estado.puedePedir = false; ve(false); $('[data-ag-aviso]').textContent = r?.status === 403 ? 'Pedirles trabajo y aprobarlo le toca a un administrador. Aquí están las herramientas que usted puede usar.' : 'Este servidor todavía no recibe pedidos desde aquí. Las herramientas siguen funcionando.'; pinta(); } });
  function ve(si) { $('.ag-alto').hidden = $('[data-ag-pedir]').hidden = !si; }
  function trozo(sel, html) {
    const n = $(sel);
    // Un «Hacerlo a mano» abierto no se cierra porque llegaron datos nuevos.
    if (n.dataset.html === html || n.querySelector('.mas-acc[open]')) return;
    const foco = n.contains(document.activeElement) ? Object.entries(document.activeElement.dataset)[0] : null;
    n.innerHTML = html; n.dataset.html = html;
    if (foco) [...n.querySelectorAll('button')].find(b => b.dataset[foco[0]] === foco[1])?.focus({ preventScroll:true });
  }
  function pinta() {
    if (!raiz) return;
    $('[data-ag-clave]').hidden = !estado.clave || !!estado.clave.hay;
    if (estado.sesiones) trozo('[data-ag-espera]', pintaEspera(estado, estado.sesiones, esc));
    trozo('[data-ag-lista]', AGENTES.map(a => pintaAgente(a, estado, esc, puedeVer)).join(''));
    const ocupado = !!estado.sesiones?.trabajando, manda = $('[data-ag-manda]');
    manda.disabled = ocupado || !estado.sesiones;
    $('[data-ag-ocupado]').textContent = ocupado ? 'Está trabajando en su pedido anterior. Puede escribir el próximo y mandarlo al terminar.' : '';
  }
  // De uno en uno; la lista y sus filtros, solo si se piden.
  function todo(si) { $('[data-ag-mesa]').classList.toggle('toda', si); const b = $('[data-ag-todo]'); b.setAttribute('aria-expanded', String(si)); b.textContent = si ? 'Ver de uno en uno' : 'Ver todo'; }
  // La bandeja mostrando solo lo de un agente: se dice, y se quita con un toque.
  function solo(agente) { $('[data-ag-solo]').hidden = !agente; $('[data-ag-solo] b').textContent = agente?.nombre || ''; }
  async function pide() {
    const caja = $('[name=pedido]'), texto = caja.value.trim();
    if (!texto) return caja.focus();
    if (!estado.sesiones || estado.sesiones.trabajando) return;
    $('[data-ag-manda]').disabled = true;
    const r = await sesiones.pide(texto);
    if (r?.ok) { if (caja.value.trim() === texto) caja.value = ''; aLaMesa(); }
    pinta();
  }
  const aLaMesa = () => $('[data-ag-mesa]').scrollIntoView({ block:'start', behavior:matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
  // Lo de cada tarjeta se lee aparte y en silencio: si algo no está en este servidor, esa línea no sale.
  async function lee() {
    const mio = ++turno, sabe = async (clave, cuerpo, vale) => {
      const r = await sondea(cuerpo).catch(() => null); if (mio !== turno) return;
      if (clave === 'empleado' && estado.cambiando) return;
      if (r?.ok && vale(r)) estado[clave] = r; else if (clave === 'equipo' && !estado.equipo) estado.sinEquipo = NO_LO_TIENE.includes(r?.status) || r?.code === 'migration_in_progress'; else return;
      pinta();
    };
    await Promise.all([
      sabe('bot', { action:'crmBot', operation:'status' }, r => r.lineas), sabe('empleado', { action:'crmEmpleado', operation:'status' }, r => r.solo),
      sabe('clave', { action:'crmClaveClaude', operation:'lee' }, r => Array.isArray(r.usos)),
      sabe('equipo', { action:'crmEquipo', operation:'lee' }, r => Array.isArray(r.agentes)), sabe('publicaciones', { action:'crmPublicaciones', operation:'vista' }, r => Array.isArray(r.piezas)),
    ]);
  }
  // El servidor lo cambia todo o nada; se enseña lo que él confirma. «Aceptar» se manda siempre: aquí podría verse un dato viejo.
  async function permiso(agente, modo) {
    if (estado.cambiando || (modo !== 'aceptar' && modoDe(agente, estado.empleado) === modo)) return;
    if (modo === 'omitir' && !await confirma(avisoDeOmitir(agente, estado.empleado), { si:'Omitir permisos' })) return;
    estado.cambiando = agente.clave; pinta();
    const r = await llama({ action:'crmEmpleado', operation:'permisos', tipos:tiposPara(agente, modo) }).catch(() => null);
    estado.cambiando = ''; turno++;   // una lectura que salió antes del cambio ya no vale
    if (r?.ok && r.solo) estado.empleado = r;
    else { avisa('No se pudo cambiar el permiso', r?.error || 'No contestó el servidor.'); await lee(); }
    pinta();
    raiz.querySelector('[data-ag-permiso="' + agente.clave + ':' + modo + '"]')?.focus({ preventScroll:true });
  }
  function pulsa(b) {
    const d = b.dataset;
    if (d.agPermiso) { const [clave, modo] = d.agPermiso.split(':'); return void permiso(AGENTES.find(a => a.clave === clave), modo); }
    if (d.agIr) return irA(d.agIr);
    if (d.agVer) { const a = AGENTES.find(x => x.clave === d.agVer); solo(a); sesiones.filtra({ estado:'espera', fuente:a.fuentes }); return aLaMesa(); }
    if ('agSuelta' in d) { solo(null); return sesiones.filtra({ fuente:'' }); }
    if ('agTodo' in d) return todo(b.getAttribute('aria-expanded') !== 'true');
    if (d.agEstado) { solo(null); todo(true); sesiones.filtra({ estado:d.agEstado, fuente:'' }); return aLaMesa(); }
    if ('agIdea' in d) { const c = $('[name=pedido]'); c.value = b.textContent; c.focus(); return c.setSelectionRange?.(c.value.length, c.value.length); }
  }
  return function montaAgentes() {
    if (!raiz) {
      raiz = hueco('agentes', '<div class="hoja ag"><p class="ag-nota" data-ag-aviso></p>'
        + '<p class="ag-falta" data-ag-clave hidden><span><b>Falta la clave de Claude.</b> Sin ella los agentes no trabajan completos.</span><button type="button" class="btn-solido" data-ag-ir="clave">Ponerla</button></p>'
        + '<div class="ag-alto"><div class="ag-decide"><div class="ag-cab"><h2>Por decidir</h2><p class="ag-para" data-ag-solo hidden>Solo <b></b><button type="button" data-ag-suelta aria-label="Ver lo de todos los agentes">×</button></p><button type="button" class="dia-enlace" data-ag-todo aria-expanded="false">Ver todo</button></div>'
        + '<section class="ag-mesa" data-ag-mesa aria-label="Revisar y decidir"></section></div><section class="ag-espera" data-ag-espera aria-label="Lo que espera por usted"><p><span class="cargando"></span> Consultando…</p></section></div>'
        + '<div class="ag-lista" data-ag-lista></div>'
        + '<form class="ag-pedir" data-ag-pedir><h2>Pedirles algo</h2><div class="ag-caja"><textarea name="pedido" rows="1" maxlength="' + LARGO + '" aria-label="Qué necesita" placeholder="Escríbalo con sus palabras. El agente lo prepara y usted decide."></textarea><button class="btn-solido" data-ag-manda disabled>Pedir</button></div>'
        + '<p class="ag-nota" data-ag-ocupado role="status"></p><div class="ag-ideas" data-ag-ideas></div></form></div>');
      sesiones.monta($('[data-ag-mesa]')); $('[data-ag-ideas]').innerHTML = pintaIdeas(esc); pinta();
      raiz.addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) pulsa(b); });
      $('[data-ag-pedir]').addEventListener('submit', ev => { ev.preventDefault(); void pide(); });
      $('[name=pedido]').addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && matchMedia('(pointer:fine)').matches) { ev.preventDefault(); $('[data-ag-pedir]').requestSubmit(); } });
      reloj = setInterval(() => { if (visible()) void lee(); }, CADA_MS); reloj.unref?.();
    }
    void sesiones.carga(); void lee();
  };
}
