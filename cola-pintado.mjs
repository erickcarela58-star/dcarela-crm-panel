// Pintado puro de la cola de seguimiento: recibe datos y devuelve HTML. Todo texto del cliente pasa por `esc`.
// Aquí no hay ni puede haber controles que manden algo a un cliente.
import { BANDEJAS, APARTADOS, SIN_LISTA, SI_LLEGA, NOTA_APARTADO, CHIPS, LINEAS, rotulo, legible, numero, hace, cuando, inicioDeHoyRD, fechaDentroDe } from './cola-textos.mjs?v=561';

const CONTABLES = ['por_contestar', 'le_debemos', 'cerrar_a_mano'];
const PARA_HOY = Object.keys(BANDEJAS);
const boton = (datos, texto, extra = '') => '<button type="button" class="btn-linea fe-mover" ' + datos + extra + '>' + texto + '</button>';

export const cuentaEnContador = (bandeja, item, ahora) => CONTABLES.includes(bandeja)
  || bandeja === 'promesas' && Date.parse(item.desde_at) < inicioDeHoyRD(ahora) + 86400000;

// Lo marcado hace un momento sale de las cifras mientras el servidor no lo haya reclasificado.
export function sinOcultas(resumen, ocultas = []) {
  const menos = v => numero(v) == null ? v : Math.max(0, v - 1);
  return ocultas.reduce((r, o) => {
    const b = r.bandejas?.[o.bandeja];
    const bandejas = b ? { ...r.bandejas, [o.bandeja]: { ...b, total: menos(b.total), [o.grupo]: menos(b[o.grupo]) } } : r.bandejas;
    const apartados = !b && r.apartados && o.bandeja in r.apartados ? { ...r.apartados, [o.bandeja]: menos(r.apartados[o.bandeja]) } : r.apartados;
    return { ...r, bandejas, apartados, contador: o.cuenta ? menos(r.contador) : r.contador };
  }, resumen);
}

function detalle(bandeja, b) {
  const n = k => numero(b?.[k]) ?? 0;
  const varias = (k, una, muchas) => n(k) + ' ' + (n(k) === 1 ? una : muchas);
  return bandeja === 'promesas' ? varias('vencidas', 'vencida', 'vencidas') + ' · ' + n('hoy') + ' de hoy · ' + varias('futuras', 'futura', 'futuras')
    : n('hoy') + ' de hoy · ' + n('semana') + ' de la semana · ' + n('antes') + ' de antes';
}
function pintaFichas(resumen, activa, esc) {
  const parcial = resumen.relleno?.completo === false;
  return '<div class="fe-etapas cola-etapas">' + PARA_HOY.map(clave => {
    const b = resumen.bandejas?.[clave], total = numero(b?.total);
    return '<button type="button" class="fe-etapa' + (clave === activa ? ' on' : '') + '" data-cola-bandeja="' + clave + '" aria-pressed="' + (clave === activa) + '">'
      + '<span class="fe-n">' + (total == null ? '—' : total + (parcial ? '+' : '')) + '</span><span class="fe-t">' + esc(BANDEJAS[clave][0]) + '</span>'
      + '<small>' + (total == null ? 'sin dato' : detalle(clave, b)) + '</small></button>';
  }).join('') + '</div>';
}

const CLASES = Object.freeze({
  responder: ['Responder', 'Nadie espera respuesta.'], cobrar: ['Cobrar', 'Nadie habló de pagar.'],
  entregar: ['Entregar', 'No hay entregas pendientes.'], aprobar: ['Aprobar', 'Nada espera su aprobación.'],
});
const VISTAS = ['trabajos', 'publicaciones'];
const pesos = centavos => 'RD$' + (centavos / 100).toLocaleString('en-US', { minimumFractionDigits: centavos % 100 ? 2 : 0, maximumFractionDigits: 2 });
const horaRD = at => new Date(at).toLocaleTimeString('es-DO', { timeZone: 'America/Santo_Domingo', hour: 'numeric', minute: '2-digit' });
function pintaAsunto(x, esc, cuandoFue) {
  const datos = x.conversation_id ? 'data-cola-abre="' + esc(x.conversation_id) + '"' : VISTAS.includes(x.vista) ? 'data-cola-vista="' + x.vista + '"' : 'disabled';
  return '<li><button type="button" ' + datos + '><b>' + esc(x.nombre || 'Cliente') + '</b><span>' + esc(x.dice || '') + '</span>'
    + (cuandoFue ? '<time>' + esc(cuandoFue) + '</time>' : '') + '</button></li>';
}
// Lo de hoy en el orden en que toca hacerlo. Lo que no se pudo leer se dice: nunca sale como cero.
function pintaParte(parte, esc, ahora) {
  const asuntos = items => (Array.isArray(items) ? items : []).map(x => pintaAsunto(x, esc, x.at ? hace(x.at, ahora) : '')).join('');
  const clases = parte.clases.filter(c => c.clase in CLASES).map(c => {
    const [nombre, nada] = CLASES[c.clase], total = numero(c.total), filas = asuntos(c.items), vencidas = numero(c.vencidas) || 0;
    const nota = c.saldos ? pesos(c.saldos.centavos) + ' por cobrar en la Caja · ' + c.saldos.clientes + (c.saldos.clientes === 1 ? ' cliente' : ' clientes')
      : vencidas ? vencidas + (vencidas === 1 ? ' vencida' : ' vencidas') : '';
    return '<section class="parte-clase" data-parte="' + c.clase + '"><h3>' + nombre + '<b>' + (total == null ? '—' : total + (c.al_menos ? '+' : '')) + '</b></h3>'
      + (nota ? '<p class="parte-nota' + (vencidas ? ' alerta' : '') + '">' + esc(nota) + '</p>' : '')
      + (filas ? '<ul class="cola-urgentes">' + filas + '</ul>' : '<p class="parte-nada">' + (total == null || c.al_menos ? 'No se pudo leer completo.' : nada) + '</p>') + '</section>';
  }).join('');
  const citas = Array.isArray(parte.hoy) ? parte.hoy : null, fallos = parte.fallos, sin = Array.isArray(parte.sin_dato) ? parte.sin_dato : [];
  return '<section class="fe-lista cola-bloque" id="colaDueno"><div class="fe-cab"><h2>Parte del día</h2><span>Solo lo ve usted</span></div><div class="parte-clases">' + clases + '</div>'
    + (citas ? '<section class="parte-extra"><h3>Citas de hoy<b>' + citas.length + '</b></h3>' + (citas.length ? '<ul class="cola-urgentes">'
      + citas.map(c => pintaAsunto({ ...c, dice: [c.confirmada ? 'Confirmada' : 'Sin confirmar', c.sucursal].filter(Boolean).join(' · ') }, esc, c.at ? horaRD(c.at) : 'Sin hora')).join('')
      + '</ul>' : '<p class="parte-nada">No queda ninguna cita hoy.</p>') + '</section>' : '')
    + (fallos?.total ? '<section class="parte-extra alerta"><h3>Falló<b>' + Number(fallos.total) + '</b></h3><ul class="cola-urgentes">' + asuntos(fallos.items) + '</ul></section>' : '')
    + (sin.length ? '<p class="cola-texto" role="status">No se pudo leer: ' + esc(sin.join(', ')) + '.</p>' : '') + '</section>';
}
function pintaDueno(dueno, esc, ahora) {
  if (!dueno) return '';
  if (Array.isArray(dueno.parte?.clases)) return pintaParte(dueno.parte, esc, ahora);
  const urgentes = (Array.isArray(dueno.urgentes) ? dueno.urgentes : []).slice(0, 3).map(u =>
    '<li><button type="button" data-cola-abre="' + esc(u.conversation_id) + '"><b>' + esc(u.nombre_pila || 'Contacto') + '</b>'
    + '<span>' + esc(rotulo(Object.fromEntries(Object.entries(BANDEJAS).map(([k, v]) => [k, v[0]])), u.bandeja)) + ' · ' + esc(legible(u.motivo)) + '</span>'
    + '<time>' + esc(hace(u.desde_at, ahora)) + '</time></button></li>').join('');
  return '<section class="fe-lista cola-bloque" id="colaDueno"><div class="fe-cab"><h2>Resumen</h2><span>Solo lo ve usted</span></div>'
    + (dueno.texto ? '<p class="cola-texto">' + esc(dueno.texto) + '</p>' : '') + (urgentes ? '<ul class="cola-urgentes">' + urgentes + '</ul>' : '') + '</section>';
}

const DE_CONTAR = ['entradas_en_revision', 'capturas_en_cuarentena', 'capturas_atascadas', 'envios_sin_confirmar'];
const VIGILANCIA = Object.freeze({
  sin_contestar: 'Sin contestar', entradas_en_revision: 'Mensajes que entraron y no se procesaron', capturas_en_cuarentena: 'Capturas apartadas',
  capturas_atascadas: 'Capturas atascadas', envios_sin_confirmar: 'Chats con un envío sin confirmar', linea_puente: 'WhatsApp Web (puente)',
  linea_oficial: 'WhatsApp oficial', modelo_local: 'IA local',
});
const ESTADOS = Object.freeze({
  ok: 'bien', falla: 'falla', connected: 'conectada', conectado: 'conectada', disconnected: 'desconectada', desconectado: 'desconectada',
  unlinked: 'sin vincular', apagado_por_config: 'apagada por configuración', offline: 'sin conexión',
  sin_modelo: 'falta el modelo', sin_respuesta: 'no responde',
});
function leeEstado(clave, v, ahora) {
  const estado = String(typeof v === 'string' ? v : v.estado ?? v.status ?? '');
  const visto = v.host_last_seen_at ?? v.ultimo_at ?? v.ultimo_entrante_at ?? v.visto_at;
  const texto = [rotulo(ESTADOS, estado), visto ? (clave === 'linea_puente' ? 'latido ' : 'último ') + hace(visto, ahora) : ''].filter(Boolean).join(' · ');
  const caido = estado === 'falla' || clave === 'linea_puente' && estado !== 'unlinked'
    && (/^(disconnected|desconectado)$/.test(estado) || ahora - Date.parse(visto) > 20 * 60000);
  return { texto: texto || 'sin dato', alerta: typeof v.alerta === 'boolean' ? v.alerta : caido };
}
function leeVigilancia(clave, v, ahora) {
  if (v == null) return { texto: 'sin dato', alerta: false };
  if (clave === 'sin_contestar') {
    const n = k => numero(v[k]) ?? 'sin dato';
    return { texto: n('mas_1h') + ' con más de 1 h · ' + n('mas_24h') + ' con más de 24 h' + (v.mas_antiguo_at ? ' · el más antiguo ' + hace(v.mas_antiguo_at, ahora) : ''), alerta: false };
  }
  if (typeof v === 'number') return { texto: String(v), alerta: DE_CONTAR.includes(clave) && v > 0 };
  if (typeof v === 'boolean') return { texto: v ? 'bien' : 'falla', alerta: !v };
  // El servidor manda cada contador como { n, alerta }.
  if (typeof v === 'object' && DE_CONTAR.includes(clave)) {
    const leido = leeVigilancia(clave, numero(v.n ?? v.valor ?? v.total), ahora);
    return typeof v.alerta === 'boolean' && leido.texto !== 'sin dato' ? { ...leido, alerta: v.alerta } : leido;
  }
  return leeEstado(clave, v, ahora);
}
export function pintaVigilancia(vigilancia, esc, ahora = Date.now()) {
  return '<section class="fe-lista cola-bloque"><div class="fe-cab"><h2>Vigilancia</h2><span>Que no se quede nada sin entrar</span></div><ul>'
    + Object.entries(VIGILANCIA).map(([clave, nombre]) => {
      const { texto, alerta } = leeVigilancia(clave, vigilancia?.[clave], ahora);
      return '<li class="cola-vig' + (alerta ? ' alerta' : '') + '" data-vig="' + clave + '"><span>' + nombre + '</span><b>' + esc(texto) + '</b></li>';
    }).join('') + '</ul></section>';
}

function pintaPosponer(id, fecha, esc, ahora) {
  const rapido = [[1, 'Mañana'], [3, 'En 3 días'], [7, 'En 1 semana']];
  return '<div class="cola-pospone" role="group" aria-label="Posponer">' + rapido.map(([dias, nombre]) => boton('data-cola-dias="' + dias + '"', nombre)).join('')
    + '<input type="date" data-cola-fecha aria-label="Otra fecha" min="' + fechaDentroDe(1, ahora) + '" value="' + esc(fecha) + '">'
    + boton('data-cola-guarda-fecha', 'Guardar fecha') + boton('data-cola-cierra', 'Cancelar') + '</div>';
}
function pintaFila(x, bandeja, estado, esc, ahora) {
  const id = esc(x.conversation_id), nombre = String(x.nombre || 'Sin nombre'), pendiente = bandeja in BANDEJAS;
  const apartada = bandeja === 'promesas' && Date.parse(x.desde_at) > ahora;
  const chips = (Array.isArray(x.chips) ? x.chips : []).map(c => '<b class="hoy-chip' + (c === 'reclamo' || c === 'pidio_persona' ? ' persona' : '') + '">' + esc(rotulo(CHIPS, c)) + '</b>').join('');
  const marcas = [rotulo(LINEAS, x.linea), /plaza/i.test(x.sucursal || '') ? 'Plaza' : '', legible(x.etapa)].filter(Boolean).join(' · ');
  return '<li class="cola-fila" data-cola-fila="' + id + '"><button type="button" class="cola-quien" data-cola-abre="' + id + '">'
    + '<span class="fe-txt"><b>' + esc(nombre) + chips + '</b><small class="cola-motivo">' + esc(x.motivo_texto || legible(x.motivo)) + '</small>'
    + '<small>' + esc(x.texto || 'Sin mensajes') + '</small><small class="cola-meta">' + esc([marcas, hace(x.desde_at, ahora)].filter(Boolean).join(' · ')) + '</small></span></button>'
    + '<div class="cola-acc">' + boton('data-cola-abre="' + id + '"', 'Abrir chat')
    + (pendiente && !apartada ? boton('data-cola-atiende="' + id + '"', 'Atendido') : '')
    + (pendiente ? boton('data-cola-pospone="' + id + '"', 'Posponer', ' aria-expanded="' + (estado.pospone === x.conversation_id) + '"') : '') + '</div>'
    + (estado.pospone === x.conversation_id ? pintaPosponer(id, estado.fecha || '', esc, ahora) : '') + '</li>';
}

const GRUPOS = [['hoy', 'Hoy'], ['semana', 'Esta semana'], ['antes', 'Antes']];
// Hoy y la semana van a la vista; lo de antes, plegado pero contado. Promesas y apartados van seguidos.
function pintaFilas(items, bandeja, estado, esc, ahora) {
  const filas = lista => lista.map(x => pintaFila(x, bandeja, estado, esc, ahora)).join('');
  if (!(bandeja in BANDEJAS) || bandeja === 'promesas') return '<ul>' + filas(items) + '</ul>';
  const abierto = !!estado.antesAbierto?.[bandeja];
  return GRUPOS.map(([grupo, nombre]) => {
    const suyas = items.filter(x => (x.grupo || 'hoy') === grupo);
    const total = numero(estado.resumen?.bandejas?.[bandeja]?.[grupo]) ?? suyas.length;
    if (!total && !suyas.length) return '';
    if (grupo !== 'antes') return '<h3 class="cola-grupo">' + nombre + ' · ' + total + '</h3><ul>' + filas(suyas) + '</ul>';
    return '<button type="button" class="cola-grupo cola-antes" data-cola-antes aria-expanded="' + abierto + '">Antes · ' + total + (abierto ? '' : ' (ver)') + '</button>'
      + (abierto ? '<ul>' + filas(suyas) + '</ul>' : '');
  }).join('');
}
// «Ver más» solo si queda algo que se vaya a ver: con lo de antes plegado, las páginas de antes no se piden.
function quedanPorVer(lista, bandeja, estado) {
  if (!lista.siguiente) return false;
  const b = estado.resumen?.bandejas?.[bandeja];
  if (!b || bandeja === 'promesas' || estado.antesAbierto?.[bandeja]) return true;
  return lista.items.filter(x => x.grupo !== 'antes').length < (numero(b.hoy) ?? 0) + (numero(b.semana) ?? 0);
}
function pintaLista(estado, esc, ahora) {
  const bandeja = estado.bandeja || 'por_contestar';
  const [titulo, nota] = BANDEJAS[bandeja] || [APARTADOS[bandeja] || legible(bandeja), NOTA_APARTADO[bandeja] || 'No cuentan como pendientes.'];
  const lista = estado.lista;
  const cabeza = '<section class="fe-lista cola-bloque" id="colaLista"><div class="fe-cab"><h2>' + esc(titulo) + '</h2><span>' + esc(nota) + '</span></div>';
  if (!lista) return cabeza + '<p class="cola-texto">Consultando…</p></section>';
  const ocultas = new Set((estado.ocultas || []).map(o => o.id));
  const items = lista.items.filter(x => !ocultas.has(x.conversation_id));
  const vacia = !items.length && !lista.siguiente && !lista.cargando && !lista.error;
  return cabeza + (vacia ? '<p class="cola-texto">No hay chats en esta lista.</p>' : pintaFilas(items, bandeja, estado, esc, ahora))
    + (lista.cargando ? '<p class="cola-texto">Consultando…</p>' : '')
    + (lista.error ? '<p class="cola-texto" role="alert">' + esc(lista.error) + ' ' + boton('data-cola-reintenta-lista', 'Reintentar') + '</p>' : '')
    + (!lista.cargando && quedanPorVer(lista, bandeja, estado) ? '<button type="button" class="kmas kmas-btn" data-cola-mas>Ver más</button>' : '') + '</section>';
}

function pintaApartados(apartados, activa) {
  return '<section class="fe-lista cola-bloque"><div class="fe-cab"><h2>Apartados</h2><span>No cuentan como pendientes</span></div><div class="cola-apartados">'
    + Object.entries(APARTADOS).filter(([clave]) => !SI_LLEGA.includes(clave) || numero(apartados?.[clave]) != null).map(([clave, nombre]) => {
      const n = numero(apartados?.[clave]), texto = nombre + ' <b>' + (n ?? 'sin dato') + '</b>';
      return SIN_LISTA.includes(clave) ? '<span class="cola-apartado">' + texto + '</span>'
        : boton('data-cola-bandeja="' + clave + '"', texto, ' aria-pressed="' + (clave === activa) + '"');
    }).join('') + '</div></section>';
}

export function pintaResumen(estado, esc, ahora = Date.now()) {
  const resumen = sinOcultas(estado.resumen, estado.ocultas);
  const visto = { ...estado, resumen }, activa = estado.bandeja || 'por_contestar', relleno = resumen.relleno;
  return (relleno?.completo === false ? '<p class="cola-aviso" role="status">El servidor todavía está revisando los chats (' + (numero(relleno.hechas) ?? 0) + ' de '
      + (numero(relleno.total) ?? 0) + '). Estas cifras aún no son el total.</p>' : '')
    + pintaDueno(resumen.dueno, esc, ahora) + pintaFichas(resumen, activa, esc) + pintaLista(visto, esc, ahora)
    + pintaApartados(resumen.apartados, activa) + pintaVigilancia(resumen.vigilancia, esc, ahora);
}
