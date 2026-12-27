// La cadena de la sesión: qué se pregunta en el chat y en qué grupo de «Hoy» cae cada ficha.
// Aquí solo se calcula con lo que ya está cargado; lo que se guarda lo decide el servidor (acción sesionPaso) y ningún paso envía nada.
const DIA = 86400000;
const PASOS = ['elegidas', 'editadas', 'digitales', 'produccion', 'entregado', 'resena', 'permiso', 'fin'];
const ESTADOS = ['digitales_pendientes', 'en_produccion', 'listo', 'entregado'];
const PLAZO_DIGITALES_DIAS = 3;
const SEGUIR_HASTA_DIAS = 45;   // una sesión hecha hace más tiempo ya no se persigue
const ms = v => {
  const s = String(v || '');
  // Sin zona es hora de aquí, como instanteRD en la página.
  return Date.parse(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(s) ? s + '-04:00' : s);
};

// La entrega con los nombres nuevos y los que ya tenía (digitales_entregadas_at, produccion_completada_at, requiere_produccion).
export function leeEntrega(e) {
  if (!e || !(PASOS.includes(e.paso_siguiente) || ESTADOS.includes(e.estado))) return null;
  const vista = { ...e, digitales_at: e.digitales_at || e.digitales_entregadas_at || null, produccion_at: e.produccion_at || e.produccion_completada_at || null,
    lleva_impresos: e.lleva_impresos ?? e.requiere_produccion ?? false };
  return { ...vista, paso: PASOS.includes(e.paso_siguiente) ? e.paso_siguiente
    : e.estado === 'en_produccion' ? 'produccion' : e.estado === 'listo' ? 'entregado' : e.estado === 'entregado' ? 'fin'
    : !e.elegidas_at ? 'elegidas' : !e.editadas_at ? 'editadas' : 'digitales' };
}

export function sesionSinMarcar(c, ahora = Date.now()) {
  return ms(c?.scheduled_at) < ahora && !['asistio', 'no_asistio', 'cancelada'].includes(String(c.session_status || ''));
}

// Lo único que toca preguntar en este chat, o null.
export function pasoDelChat(c, { ahora = Date.now() } = {}) {
  if (!c) return null;
  if (sesionSinMarcar(c, ahora)) return 'realizada';
  const e = leeEntrega(c.entrega);
  if (e) return e.paso === 'fin' ? null : e.paso;
  return c.session_status === 'asistio' && ahora - ms(c.attended_at || c.scheduled_at) <= SEGUIR_HASTA_DIAS * DIA ? 'abrir' : null;
}

// `aplaza` no guarda nada: solo quita la pregunta hasta que se vuelva a abrir el chat.
const PREGUNTAS = {
  realizada: ['¿Se hizo la sesión?', { texto: 'Sesión realizada', paso: 'realizada' }, { texto: 'No vino', paso: 'no_vino' }],
  abrir: ['¿Seguimos la entrega de esta sesión?', { texto: 'Seguir esta sesión', paso: 'abrir' }, { texto: 'Ahora no', aplaza: true }],
  elegidas: ['¿Ya eligió sus fotos?', { texto: 'Sí, ya eligió', paso: 'elegidas' }, { texto: 'Saltar', paso: 'elegidas', valor: 'saltar' }],
  editadas: ['¿Ya están editadas?', { texto: 'Sí, están listas', paso: 'editadas' }, { texto: 'Saltar', paso: 'editadas', valor: 'saltar' }],
  digitales: ['¿Ya se le enviaron en alta calidad?', { texto: 'Sí, enviadas', paso: 'digitales' }, { texto: 'Todavía no', aplaza: true }],
  produccion: ['¿Ya están listos los impresos o cuadros?', { texto: 'Sí, están listos', paso: 'produccion' }, { texto: 'Todavía no', aplaza: true }],
  entregado: ['¿Ya se le entregó todo?', { texto: 'Sí, entregado', paso: 'entregado' }, { texto: 'Todavía no', aplaza: true }],
  resena: ['¿Y la reseña?', { texto: 'Ya se pidió', paso: 'resena', valor: 'pedida' }, { texto: 'Ya la dejó', paso: 'resena', valor: 'dejo' }],
  permiso: ['¿Permite publicar sus fotos?', { texto: 'Sí, lo permite', paso: 'permiso', valor: 'si' }, { texto: 'No', paso: 'permiso', valor: 'no' }],
};
export function preguntaDe(paso) {
  const p = PREGUNTAS[paso];
  return p ? { texto: p[0], botones: [p[1], p[2]] } : null;
}

const HECHO = { realizada: 'Sesión realizada', no_vino: 'No vino', abrir: 'Seguimiento abierto', elegidas: 'Fotos elegidas', editadas: 'Fotos editadas', digitales: 'Fotos enviadas',
  produccion: 'Impresos listos', entregado: 'Trabajo entregado', resena: 'Reseña', permiso: 'Permiso para publicar' };
export const nombrePaso = paso => HECHO[paso] || 'Último paso';

const ANTES_DE_ENVIAR = ['elegidas', 'editadas', 'digitales'];
export function entregaVencida(c, ahora = Date.now()) {
  const e = leeEntrega(c?.entrega);
  if (!e || !ANTES_DE_ENVIAR.includes(e.paso)) return false;
  const vence = ms(e.vence_digitales_at), desde = ms(e.realizada_at || e.creada_at);
  return (Number.isFinite(vence) ? vence : desde + PLAZO_DIGITALES_DIAS * DIA) < ahora;
}

const GRUPOS = [['sin_marcar', 'Sin marcar', ['realizada']], ['seguir', 'Hechas sin seguimiento', ['abrir']], ['elegir', 'Por elegir', ['elegidas']], ['editar', 'Por editar', ['editadas']],
  ['enviar', 'Por enviar', ['digitales']], ['entregar', 'Por entregar o cobrar', ['produccion', 'entregado']], ['cierre', 'Reseña o permiso', ['resena', 'permiso']]];
export const esDePlaza = c => [c?.caja_sucursal, c?.entrega?.sucursal].some(s => ['plaza', 'plaza-artesanal'].includes(String(s || '')));

// `conPasos` false: el servidor aún no guarda los pasos, así que solo se pide lo que hoy sí se puede marcar.
export function sesionesPorCerrar(convs, { ahora = Date.now(), conPasos = true, sucursal = '' } = {}) {
  const items = (convs || []).map(c => ({ id: c.id || c._id, c, paso: pasoDelChat(c, { ahora }), plaza: esDePlaza(c) }))
    .filter(x => x.paso && (conPasos || x.paso === 'realizada') && (!sucursal || x.plaza === (sucursal === 'plaza')))
    .map(x => ({ ...x, cuando: (x.paso !== 'realizada' && (x.c.entrega?.cita_at || x.c.entrega?.realizada_at || x.c.attended_at)) || x.c.scheduled_at || '', vencida: entregaVencida(x.c, ahora) }));
  const grupos = GRUPOS.map(([id, nombre, pasos]) => ({ id, nombre,
    items: items.filter(x => pasos.includes(x.paso)).sort((a, b) => (b.vencida - a.vencida) || (ms(b.cuando) || 0) - (ms(a.cuando) || 0)) })).filter(g => g.items.length);
  return { total: items.length, plaza: items.filter(x => x.plaza).length, grupos };
}

// «No conozco esa acción»: la entrada aún cerrada (503 con su código), el servidor de antes (501 «accion no migrada»), la ruta que no existe o la acción sin admitir.
// Un servidor apagado, ocupado o que rechaza un paso concreto NO es eso.
export function desconocePasos(r) {
  if (!r || r.ok) return false;
  return ['migration_in_progress', 'action_not_migrated'].includes(r.code) || (r.status === 404 && ['not_found', 'function_not_found'].includes(r.error))
    || (r.status === 400 && /acci[oó]n.*no (admitida|v[aá]lida)|unknown.?action/i.test(String(r.error || '')));
}

// Nada se da por guardado si la respuesta no trae el resultado.
export function esPasoConfirmado(paso, r) {
  if (!r?.ok) return false;
  if (paso === 'no_vino') return r.session_status === 'no_asistio';
  if (paso === 'deshacer') return r.entrega !== undefined || r.session_status !== undefined;
  return !!r.entrega && typeof r.entrega === 'object';
}

export function textoSaldo(s) {
  if (s?.estado === 'debe') return 'En la Caja debe' + (Number.isFinite(s.centavos) ? ' RD$' + (s.centavos / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');
  if (s?.por_confirmar) return 'Saldo por confirmar en la Caja';
  return s?.estado === 'saldado' ? 'En la Caja está saldado' : 'No aparece en la Caja';
}
