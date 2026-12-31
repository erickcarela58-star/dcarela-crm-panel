// Para que el CRM se aprenda solo: un buscador de todo («¿Qué quiere hacer?»), el menú con lo de cada día a la vista
// y recorridos cortos que señalan los botones en la propia pantalla. Nada de aquí envía ni cambia datos.

const plano = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const digitos = t => String(t ?? '').replace(/\D/g, '');

// ---------- el menú ----------
export const DIARIAS = ['hoy', 'conversations', 'agenda', 'agentes', 'poscustomers', 'canales'];
/** Lo de todos los días, sin rótulos, y el resto con sus grupos. Lo que no esté en DIARIAS nunca se pierde: va en el resto. */
// Quien atiende trabaja con cuatro cosas; decidir lo de los agentes y conectar redes es de quien dirige, y le queda en «Más opciones».
export const DE_QUIEN_DIRIGE = ['agentes', 'canales'];
export function menuSencillo(grupos, dirige = true) {
  const diaria = e => e.vistas.some(v => DIARIAS.includes(v.id) && (dirige || !DE_QUIEN_DIRIGE.includes(v.id)));
  return { diarias: grupos.flatMap(g => g.entradas).filter(diaria), resto: grupos.map(g => ({ ...g, entradas: g.entradas.filter(e => !diaria(e)) })).filter(g => g.entradas.length) };
}

// En el teléfono, lo de todos los días a un toque, en una barra abajo.
export const BARRA_TEL = [['hoy', 'Hoy'], ['conversations', 'Chats'], ['agenda', 'Agenda'], ['agentes', 'Agentes'], ['poscustomers', 'Clientes']];
/** Sale del menú ya filtrado, así respeta el rol y las pantallas apagadas. */
export function barraTelefono(grupos, dirige = true) {
  const vistas = grupos.flatMap(g => g.entradas).flatMap(e => e.vistas);
  return BARRA_TEL.filter(([id]) => dirige || !DE_QUIEN_DIRIGE.includes(id)).flatMap(([id, nombre]) => { const v = vistas.find(x => x.id === id); return v ? [{ id, nombre, icono: v.icono }] : []; });
}

// ---------- el buscador ----------
// Con las palabras de quien atiende, no con el nombre de la pantalla. `vista` es la que hace falta tener para poder hacerlo.
export const ACCIONES = [
  { id: 'agentes', texto: 'Pedirle un trabajo a los agentes', nota: 'Ellos lo preparan y usted aprueba', vista: 'agentes', palabras: 'aprobar propuestas empleado digital asistente marketing automatico publicaciones ia ayuda sesiones' },
  { id: 'agendar', texto: 'Agendar una cita', nota: 'Elige cliente, día y hora', vista: 'agenda', palabras: 'reservar sesion cita nueva fecha hora calendario apartar' },
  { id: 'mover', texto: 'Mover una cita a otro día', nota: 'Le enseño cómo se arrastra', vista: 'agenda', palabras: 'cambiar reagendar posponer fecha hora sesion arrastrar reprogramar pasar' },
  { id: 'responder', texto: 'Ver a quién falta contestarle', nota: 'Chats donde el último mensaje es del cliente', vista: 'conversations', palabras: 'sin responder pendientes mensajes contestar atender' },
  { id: 'nuevo', texto: 'Escribirle a un número nuevo', nota: 'Abre un chat con ese teléfono', vista: 'conversations', palabras: 'whatsapp chat nuevo contacto telefono mensaje' },
  { id: 'hoy', texto: 'Ver lo que toca hoy', nota: 'Las tareas del estudio y quién espera por usted', vista: 'hoy', palabras: 'tarea tareas limpieza compras pendiente trabajo dia sesiones cerrar realizada no vino' },
  { id: 'factura', texto: 'Mandar una factura que pidió la Caja', nota: 'Se confirma una por una', vista: 'facturas', palabras: 'recibo comprobante enviar confirmar' },
  { id: 'debe', texto: 'Ver cuánto debe un cliente', nota: 'Compras y saldo en la Caja', vista: 'poscustomers', palabras: 'deuda saldo pago abono credito compras historial caja' },
  { id: 'cotizar', texto: 'Ver todas las cotizaciones', nota: 'Las de un cliente están en su chat, en la ficha', vista: 'cotizaciones', palabras: 'precio presupuesto cotizacion aprobar' },
  { id: 'recoger', texto: 'Ver trabajos listos por recoger', nota: 'Con el mensaje preparado, por aprobar', vista: 'avisos', palabras: 'entrega entregar listo retirar buscar pedido impresion recordar' },
  { id: 'estado', texto: 'Publicar un Estado de WhatsApp', nota: 'Foto, video o texto', vista: 'estados', palabras: 'historia estado subir foto video calendario programar' },
  { id: 'crear', texto: 'Crear una imagen o un diseño con IA', nota: 'Se pide aquí; nada se publica solo', vista: 'contenidoia', palabras: 'flyer chatgpt gemini arte diseño imagen texto' },
  { id: 'equipo', texto: 'Ver lo que recomienda el equipo de marketing', nota: 'Competencia, ofertas y prospectos', vista: 'equipoia', palabras: 'agentes ia competencia espiar prospectos ofertas ventas vender mas informe' },
  { id: 'canales', texto: 'Conectar WhatsApp, Facebook, Instagram o TikTok', nota: 'Un botón para cada cuenta', vista: 'canales', palabras: 'vincular qr linea desconectado iniciar sesion entrar redes canales numero web' },
  { id: 'horario', texto: 'Cambiar el horario o el bot', nota: 'Ajustes de cada línea', vista: 'config', palabras: 'configuracion ajustes bot horario encender apagar automatico' },
  { id: 'clave', texto: 'Poner la clave de la API de Claude', nota: 'Se pega una vez y se prueba ahí mismo', vista: 'config', palabras: 'api key llave token anthropic ia inteligencia agentes' },
  { id: 'manual', texto: 'Oír el manual del CRM', nota: 'Una voz le enseña lo de todos los días en dos minutos', vista: 'conversations', palabras: 'aprender ayuda enseñar tutorial como se usa curso empleado nuevo video voz' },
];

/** Cuánto se parece: 0 si no está. En una frase larga se perdona una palabra de cada tres. El principio de una palabra del título pesa más que una de la explicación. */
function puntos(buscadas, titulo, resto) {
  const t = plano(titulo), r = plano(resto), pal = t.split(/[^a-z0-9]+/);
  let n = 0, perdona = Math.floor(buscadas.length / 3);
  for (const p of buscadas) {
    if (pal.some(x => x.startsWith(p))) n += 6; else if (t.includes(p)) n += 3;
    else if (r.split(/[^a-z0-9]+/).some(x => x.startsWith(p))) n += 2; else if (--perdona < 0) return 0;
  }
  return n + (t.startsWith(buscadas[0]) ? 2 : 0);
}
const VACIAS = new Set(['a', 'al', 'de', 'del', 'el', 'la', 'los', 'las', 'un', 'una', 'en', 'para', 'con', 'como', 'que', 'quiero', 'mi', 'y', 'le', 'se', 'por']);

/** Lo que sale al escribir. Sin texto, lo más usado. Devuelve [{ tipo, id, texto, nota }]. */
export function buscaTodo(texto, { acciones = ACCIONES, pantallas = [], clientes = [], tope = 8 } = {}) {
  const q = plano(texto), todas = q.split(/\s+/).filter(Boolean), buscadas = todas.filter(p => !VACIAS.has(p));
  if (!q) return acciones.slice(0, 6).map(a => ({ tipo: 'accion', id: a.id, texto: a.texto, nota: a.nota }));
  const usa = buscadas.length ? buscadas : todas, tel = digitos(texto), sale = [];
  for (const a of acciones) { const n = puntos(usa, a.texto, a.palabras + ' ' + a.nota); if (n) sale.push({ n: n + 1, tipo: 'accion', id: a.id, texto: a.texto, nota: a.nota }); }
  for (const p of pantallas) { const n = puntos(usa, p.nombre, p.ayuda || ''); if (n) sale.push({ n, tipo: 'pantalla', id: p.id, texto: p.nombre, nota: p.entrada && p.entrada !== p.nombre ? 'Pantalla, en ' + p.entrada : 'Pantalla' }); }
  let gente = 0;
  for (const c of clientes) {
    if (gente >= 5) break;
    const n = tel.length >= 4 && digitos(c.telefono).includes(tel) ? 9 : puntos(usa, c.nombre, '') && puntos(usa, c.nombre, '') + 3;
    if (n) { gente++; sale.push({ n, tipo: 'cliente', id: c.id, texto: c.nombre, nota: 'Abrir su chat' }); }
  }
  sale.sort((a, b) => b.n - a.n);
  const lista = sale.slice(0, tope).map(({ n, ...x }) => x);
  if (q.length >= 2) lista.push({ tipo: 'mensajes', id: texto.trim(), texto: 'Buscar «' + texto.trim() + '» en los chats', nota: 'En nombres, teléfonos y mensajes' });
  return lista;
}

const LUPA = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/></svg>';
export const resultadosHtml = (lista, esc, elegido = 0) => lista.map((r, i) => '<button type="button" role="option" id="gc-op-' + i + '" class="gc-op" data-gc="' + i + '" aria-selected="' + (i === elegido) + '" tabindex="-1"><b>' + esc(r.texto) + '</b><small>' + esc(r.nota || '') + '</small></button>').join('')
  || '<p class="gc-nada">No encontré nada con eso. Pruebe con otra palabra.</p>';

/** El cuadro. `fuentes()` da { acciones, pantallas, clientes } en el momento; `alElegir(resultado)` hace el trabajo. */
export function creaBuscaTodo({ esc, fuentes, alElegir, doc = document }) {
  let caja = null, lista = [], i = 0, previo = null;
  const cierra = (visto = true) => { if (!caja) return; caja.remove(); caja = null; if (previo?.isConnected) previo.focus({ preventScroll: true }); };
  const pinta = () => {
    const campo = caja.querySelector('input'), sitio = caja.querySelector('.gc-lista');
    lista = buscaTodo(campo.value, fuentes()); i = 0;
    sitio.innerHTML = (campo.value.trim() ? '' : '<div class="gc-rotulo">Lo más usado</div>') + resultadosHtml(lista, esc);
    campo.setAttribute('aria-activedescendant', lista.length ? 'gc-op-0' : '');
  };
  const marca = n => {
    if (!lista.length) return;
    i = (n + lista.length) % lista.length;
    caja.querySelectorAll('.gc-op').forEach((b, x) => { b.setAttribute('aria-selected', String(x === i)); if (x === i) b.scrollIntoView({ block: 'nearest' }); });
    caja.querySelector('input').setAttribute('aria-activedescendant', 'gc-op-' + i);
  };
  const elige = n => { const r = lista[n]; if (!r) return; previo = null; cierra(); alElegir(r); };
  const abre = () => {
    if (caja) return;
    previo = doc.activeElement;
    caja = doc.createElement('div'); caja.className = 'gc-velo';
    caja.innerHTML = '<div class="gc-caja" role="dialog" aria-modal="true" aria-label="¿Qué quiere hacer?"><label class="gc-campo">' + LUPA
      + '<input type="search" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="gcLista" aria-autocomplete="list" placeholder="¿Qué quiere hacer? Ej.: mover una cita, o el nombre de un cliente">'
      + '<button type="button" class="gc-cerrar" aria-label="Cerrar">×</button></label><div class="gc-lista" id="gcLista" role="listbox" aria-label="Resultados"></div></div>';
    doc.body.appendChild(caja);
    const campo = caja.querySelector('input');
    campo.addEventListener('input', pinta);
    caja.addEventListener('keydown', ev => {
      if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); cierra(); }
      else if (ev.key === 'ArrowDown') { ev.preventDefault(); marca(i + 1); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); marca(i - 1); }
      else if (ev.key === 'Enter') { ev.preventDefault(); elige(i); }
      else if (ev.key === 'Tab') { ev.preventDefault(); marca(i + (ev.shiftKey ? -1 : 1)); }
    });
    caja.addEventListener('click', ev => {
      if (ev.target === caja || ev.target.closest('.gc-cerrar')) return cierra();
      const op = ev.target.closest('[data-gc]'); if (op) elige(Number(op.dataset.gc));
    });
    pinta(); campo.focus();
  };
  return { abre, cierra, abierto: () => !!caja };
}

// ---------- los recorridos ----------
// Cada paso señala algo que está en la pantalla; si no está, se salta. `en` acepta varios sitios: vale el primero que se vea.
export const RECORRIDOS = {
  conversations: [
    { en: '#filtros', titulo: 'Empiece por aquí', texto: '«Sin responder» enseña solo los clientes que esperan una respuesta.' },
    { en: '#chats [data-conv]', titulo: 'Un toque abre el chat', texto: 'Debajo del nombre dice en qué va: cotizando, reservado o pendiente de reserva.' },
    { en: '#btnNuevoChat', titulo: 'Escribir a un número nuevo', texto: 'El lápiz abre un chat con cualquier teléfono.' },
    { en: '#btnModo', titulo: 'Quién contesta', texto: 'Arriba dice si contesta el bot o una persona. Tóquelo para cambiarlo en este chat.' },
    { en: '#verFicha', titulo: 'Lo que puede hacer con este cliente', texto: 'Toque el nombre para abrir o cerrar su ficha: ahí se agenda, se cotiza, se mandan combos y se ven sus datos.' },
  ],
  hoy: [
    { en: '#vista-hoy [data-dia-hecha]', titulo: 'Toque el círculo al terminar', texto: 'La tarea sale de la lista. Son las cosas del estudio que ningún agente puede hacer.' },
    { en: '#vista-hoy [data-dia-anade]', titulo: 'Añada una tarea', texto: 'Escríbala y queda para hoy. Para asignarla o repetirla, use «Tareas».' },
    { en: '#vista-hoy [data-dia-esperan]', titulo: 'Clientes que piden una persona', texto: 'Un toque en el nombre abre su chat.' },
  ],
  agenda: [
    { en: '#vista-agenda [data-cita][data-mueve]', titulo: 'Arrastre la cita', texto: 'Llévela a otro día u hora y suéltela. En el teléfono, manténgala pulsada un momento. Antes de guardar le pregunta, y luego se puede deshacer.' },
    { en: '#vista-agenda .at-col, #vista-agenda .at-celda', titulo: 'Toque un hueco para agendar', texto: 'Se abre con ese día y esa hora ya puestos.' },
    { en: '#agLado', titulo: 'Lo del día y lo que falta', texto: 'Tóquelo para ver las citas del día, lo que falta por confirmar y los clientes que esperan fecha.' },
    { en: '#vista-agenda [data-agv="cal"]', titulo: 'Semana, mes, día o lista', texto: 'Se arrastra igual en la semana y en el mes. El CRM recuerda la que usted prefiera.' },
  ],
};
const seVe = n => { if (!n) return false; const r = n.getBoundingClientRect(), ancho = n.ownerDocument?.documentElement?.clientWidth || Infinity; return r.width > 0 && r.height > 0 && r.right > 0 && r.left < ancho; };  // el menú del teléfono está guardado fuera, a la izquierda
/** El primero de esos sitios que se vea ahora mismo. */
export const buscaVisible = (en, doc = document) => { for (const n of doc.querySelectorAll(en)) if (seVe(n)) return n; return null; };
/** Pone el marco sobre `n` y el cartel al lado. Sin nada que señalar, el cartel va al centro. */
export function encuadra(caja, n, doc = document) {
  const paso = caja.querySelector('.gc-paso');
  caja.querySelector('.gc-foco').hidden = !n;
  if (!n) { paso.style.top = Math.max(8, (doc.documentElement.clientHeight - paso.offsetHeight) / 2) + 'px'; paso.style.left = Math.max(12, (doc.documentElement.clientWidth - paso.offsetWidth) / 2) + 'px'; return; }
  const r = n.getBoundingClientRect(), alto = doc.documentElement.clientHeight, ancho = doc.documentElement.clientWidth, foco = caja.querySelector('.gc-foco'), t = caja.querySelector('.gc-paso');
  // Algo muy alto (una columna del día) se señala por lo que cabe en la pantalla.
  const a = Math.max(4, r.top - 6), b = Math.min(alto - 4, r.bottom + 6), x = Math.max(4, r.left - 6), y = Math.min(ancho - 4, r.right + 6);
  foco.style.cssText = 'top:' + a + 'px;left:' + x + 'px;width:' + (y - x) + 'px;height:' + Math.max(0, b - a) + 'px';
  const h = t.offsetHeight, w = t.offsetWidth, debajo = b + 12 + h <= alto - 8, encima = a - 12 - h >= 8;
  t.style.top = (debajo ? b + 12 : encima ? a - 12 - h : Math.max(8, alto - h - 12)) + 'px';
  t.style.left = Math.max(12, Math.min(x, ancho - w - 12)) + 'px';
}
const VISTOS = 'crm_recorridos';
export const leeVistos = (almacen = globalThis.localStorage) => { try { return new Set((almacen.getItem(VISTOS) || '').split(',').filter(Boolean)); } catch { return new Set(); } };
export const anotaVisto = (id, almacen = globalThis.localStorage) => { try { almacen.setItem(VISTOS, [...leeVistos(almacen).add(id)].join()); } catch { /* sin almacenamiento */ } };

export function creaRecorrido({ esc, doc = document, pasos = RECORRIDOS }) {
  let caja = null, vivos = [], i = 0, vista = '';
  const buscaPaso = p => buscaVisible(p.en, doc);
  const cierra = (visto = true) => { if (!caja) return; caja.remove(); caja = null; doc.removeEventListener('keydown', tecla, true); globalThis.removeEventListener('resize', coloca); if (visto) anotaVisto(vista); };
  const tecla = ev => {
    if (!caja) return;
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); cierra(); }
    else if (ev.key === 'ArrowRight') { ev.preventDefault(); va(i + 1); } else if (ev.key === 'ArrowLeft' && i) { ev.preventDefault(); va(i - 1); }
  };
  const coloca = () => { const n = caja && buscaPaso(vivos[i]); if (n) encuadra(caja, n, doc); };
  function va(n) {
    if (n >= vivos.length) return cierra();
    i = Math.max(0, n);
    const p = vivos[i], ultimo = i === vivos.length - 1;
    buscaPaso(p)?.scrollIntoView({ block: 'center', inline: 'nearest' });
    caja.querySelector('.gc-paso').innerHTML = '<small>' + (i + 1) + ' de ' + vivos.length + '</small><b>' + esc(p.titulo) + '</b><p>' + esc(p.texto) + '</p><div class="gc-pie">'
      + (ultimo ? '' : '<button type="button" class="btn-linea" data-gc-fin>Saltar</button>') + '<button type="button" class="btn-solido" data-gc-sig>' + (ultimo ? 'Listo' : 'Siguiente') + '</button></div>';
    coloca(); caja.querySelector('[data-gc-sig]').focus({ preventScroll: true });
  }
  /** Empieza el recorrido de una pantalla; false si ahora mismo no hay nada que señalar. */
  function empieza(id) {
    cierra(); vista = id; vivos = (pasos[id] || []).filter(buscaPaso);
    if (!vivos.length) return false;
    caja = doc.createElement('div'); caja.className = 'gc-recorrido';
    caja.innerHTML = '<div class="gc-foco"></div><div class="gc-paso" role="dialog" aria-modal="true" aria-label="Cómo se usa esta pantalla"></div>';
    caja.addEventListener('click', ev => { if (ev.target.closest('[data-gc-sig]')) va(i + 1); else if (ev.target.closest('[data-gc-fin]')) cierra(); });
    doc.body.appendChild(caja); doc.addEventListener('keydown', tecla, true); globalThis.addEventListener('resize', coloca);
    va(0); return true;
  }
  return { empieza, cierra, hay: id => !!pasos[id], abierto: () => !!caja };
}
/** La invitación de la primera vez: una línea bajo la barra, que no tapa nada y no vuelve. */
export const invitacionHtml = id => '<div class="gc-invita" role="status"><span>¿Primera vez aquí?<i class="gc-mas"> Se la enseño en unos pocos pasos.</i></span><button type="button" class="btn-linea" data-gc-ensena="' + id + '">Enséñeme</button><button type="button" class="btn-linea" data-gc-no="' + id + '">Ya la conozco</button></div>';
