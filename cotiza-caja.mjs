// Cotizaciones hechas en la Caja: se eligen desde «Cotizar» y quedan escritas en el mensaje para revisarlas y enviarlas.
const pesos = c => 'RD$' + (c / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
const cola = t => String(t || '').replace(/\D/g, '').slice(-10);
const dia = iso => Number.isFinite(Date.parse(iso)) ? new Intl.DateTimeFormat('es-DO',
  { timeZone: 'America/Santo_Domingo', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso)) : '';

// El precio de una cotización no queda congelado (dueño, 21/12/2026).
export const PRECIO_VIGENTE = 'El precio que vale es el vigente el día de la compra.';
// Una cotización del CRM lista para pegar en la Caja: lo que se cotizó, sin prometer ese precio.
export function textoParaLaCaja(q) {
  const plata = n => 'RD$' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const lineas = q.partidas?.length ? q.partidas.map(p => '• ' + p.cantidad + ' × ' + p.descripcion + ' — ' + plata(p.precio_unitario) + ' c/u — ' + plata(p.total)) : (q.lineas || []).map(l => '• ' + l);
  return ['Cotización ' + (q.folio || 'sin número'), 'Cliente: ' + [q.cliente || 'Sin nombre', q.telefono].filter(Boolean).join(' · '), ...lineas, 'Total cotizado: ' + plata(q.total), 'Precio vigente al cobrar.'].join('\n');
}

export function textoDeCotizacionCaja(q) {
  const importe = l => Math.round(l.cantidad * l.precio_centavos);
  // Con descuento los renglones no suman el total: se nombran sin importe para no dar cifras que se contradigan.
  const cuadra = Math.abs(q.lineas.reduce((s, l) => s + importe(l), 0) - q.total_centavos) <= 100;
  return ["Cotización de D' Carela Compufoto · N.º " + q.folio,
    ...q.lineas.map(l => '• ' + (l.cantidad === 1 ? '' : l.cantidad + ' × ') + l.nombre + (cuadra ? ' — ' + pesos(importe(l)) : '')),
    '', 'Total: ' + pesos(q.total_centavos), PRECIO_VIGENTE].join('\n');
}

// Las de la persona del chat van primero.
export function ordenaParaElChat(cotizaciones, telefono) {
  const mio = cola(telefono);
  const suya = q => mio.length === 10 && cola(q.telefono) === mio;
  return [...cotizaciones].map(q => ({ ...q, suya: suya(q) })).sort((a, b) => b.suya - a.suya || b.folio - a.folio);
}

export function createCotizacionesDeCaja({ esc, llama, abreModal, cierraModal, escribe }) {
  return async function abre(telefono) {
    abreModal('<div class="mtapa"><b>Cotizaciones de la Caja</b><button class="cerrarm" data-cerrar>×</button></div>'
      + '<div class="mcuerpo" id="cjLista" aria-live="polite"><p class="cfgnota">Leyendo la Caja…</p></div>');
    const caja = document.getElementById('cjLista');
    const r = await llama({ action: 'cajaCotizaciones' });
    if (!caja.isConnected) return;
    if (!r?.ok) { caja.innerHTML = '<p class="aviso">' + esc(r?.error || 'No se pudo leer la Caja.') + '</p>'; return; }
    const filas = ordenaParaElChat(r.cotizaciones || [], telefono);
    if (!filas.length) { caja.innerHTML = '<p class="cfgnota">La Caja no tiene cotizaciones guardadas.</p>'; return; }
    caja.innerHTML = '<p class="cfgnota">' + PRECIO_VIGENTE + '</p>' + filas.map((q, i) => '<button type="button" class="cj-fila" data-cj="' + i + '"><span><b>N.º ' + q.folio + ' · '
      + esc(q.cliente || 'Sin cliente') + '</b><small>' + esc([dia(q.fecha), q.estado === 'convertida' ? 'ya facturada' : 'abierta',
        q.suya ? 'de este chat' : ''].filter(Boolean).join(' · ')) + '</small></span><strong>' + pesos(q.total_centavos) + '</strong></button>').join('')
      + (r.al ? '<p class="cfgnota">Copia de las ' + new Intl.DateTimeFormat('es-DO', { timeZone: 'America/Santo_Domingo', hour: 'numeric', minute: '2-digit' }).format(new Date(r.al)) + '. Una cotización nueva tarda hasta 10 minutos en salir aquí.</p>' : '');
    caja.onclick = ev => {
      const b = ev.target.closest('[data-cj]');
      if (!b) return;
      cierraModal();
      escribe(textoDeCotizacionCaja(filas[Number(b.dataset.cj)]));
    };
  };
}

// ---- Una cotización aprobada del panel pasa a la Caja (crmCotizacion). El panel y esa función guardan en sitios distintos y sus números no son
// los mismos: el pedido lleva el id de la fila del panel (así repetirlo no crea otra) y se reconoce por el chat y los renglones.
const centavos = n => Math.round(Number(n) * 100), junto = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const VIVAS = ['borrador', 'enviada', 'aprobada'], MANDADA = 'mandada; la Caja no ha confirmado que la recibió',
  EN_CAJA = Object.freeze({ borrador:MANDADA, enviada:MANDADA, aprobada:MANDADA, convertida:'ya facturada' });   // «en la Caja» solo se diría con su acuse (dueño, 21/12/2026)
const horaRD = iso => new Intl.DateTimeFormat('es-DO', { timeZone:'America/Santo_Domingo', day:'numeric', month:'short', hour:'numeric', minute:'2-digit' }).format(new Date(iso));
/** Con el acuse del estado actual (`acuseCaja`) se dice que la Caja la recibió, y cuándo. */
export function estadoEnCaja(c) {
  const recibida = c?.acuseCaja?.recibidaEn;
  return EN_CAJA[c?.estado] === MANDADA && Number.isFinite(Date.parse(recibida)) ? 'la Caja la recibió · ' + horaRD(recibida) : EN_CAJA[c?.estado] || '';
}
export const sigueViva = c => VIVAS.includes(c?.estado);
// Renglones en centavos. Si hay descuentos o no suman el total va un solo renglón con el total: nunca se inventa un desglose.
export function lineasParaCaja(q) {
  const total = centavos(q.total), ps = Array.isArray(q.partidas) ? q.partidas : [];
  const lineas = ps.map(p => ({ nombre:junto(p.descripcion).slice(0, 160), cantidad:String(p.cantidad ?? 1), precioUnitarioCentavos:centavos(p.precio_unitario), ...(/^[A-Za-z0-9._:-]{1,200}$/.test(p.producto_id || '') ? { productoId:p.producto_id } : {}) }));
  const bien = lineas.length && lineas.length <= 80 && lineas.every(l => l.nombre && /^\d{1,7}(\.\d{1,3})?$/.test(l.cantidad) && Number(l.cantidad) > 0 && Number.isSafeInteger(l.precioUnitarioCentavos) && l.precioUnitarioCentavos >= 0)
    && lineas.reduce((s, l) => s + Math.round(Number(l.cantidad) * l.precioUnitarioCentavos), 0) === total;
  return bien ? { lineas, desglose:true } : { lineas:[{ nombre:junto('Cotización ' + (q.folio || '') + ' ' + (q.titulo || q.categoria || '')).slice(0, 160), cantidad:'1', precioUnitarioCentavos:total }], desglose:false };
}
export function motivoSinCaja(q) {
  if (q.estado !== 'aprobada') return 'primero márquela como aprobada por el cliente';
  if (!q.conversation_id) return 'no está unida a un chat';
  if (!(centavos(q.total) > 0)) return 'no tiene un total';
  if (!/^[A-Za-z0-9._:-]{1,80}$/.test(q.id || '')) return 'su número no es válido';
  if (/por confirmar/i.test([q.texto, ...(q.lineas || []), ...(q.partidas || []).map(p => p.descripcion)].join(' '))) return 'tiene piezas por confirmar';
  return '';
}
const firma = lineas => JSON.stringify((lineas || []).map(l => [junto(l.nombre), Number(l.cantidad), l.precioCentavos ?? l.precioUnitarioCentavos]));
/** Las del servidor que corresponden a esa fila del panel; primero la que sigue viva o ya se facturó. */
export function lasDeLaFila(q, enCaja) {
  if (!q?.conversation_id) return [];
  const f = firma(lineasParaCaja(q).lineas);
  return (enCaja || []).filter(c => c.origen !== 'caja' && c.conversacionId === q.conversation_id && firma(c.lineas) === f).sort((a, b) => !!estadoEnCaja(b) - !!estadoEnCaja(a));
}
/** Otra fila aprobada del panel, del mismo chat y con los mismos renglones: la Caja no las distingue, así que anular una no puede cancelar la de la otra. */
export const tieneGemela = (q, filas, quitadas = []) => { const f = firma(lineasParaCaja(q).lineas);
  return (filas || []).some(x => x.id !== q.id && !quitadas.includes(x.id) && ['aprobada', 'en_caja', 'facturada'].includes(x.estado) && x.conversation_id === q.conversation_id && firma(lineasParaCaja(x).lineas) === f); };
/** El pedido de crear. `anteriores`: las que ya se cerraron (cancelada, vencida…); volver a mandarla entonces sí es un pedido nuevo. */
export function pedidoParaCaja(q, anteriores = 0) {
  return { action:'crmCotizacion', operation:'crear', requestId:'panel-cot:' + q.id + ':' + (anteriores + 1), conversacionId:q.conversation_id, lineas:lineasParaCaja(q).lineas, estado:'aprobada', aprobadaPor:'cliente',
    ...(junto(q.cliente) ? { clienteNombre:junto(q.cliente).slice(0, 120) } : {}), ...(q.aprobada ? { aprobadaEn:q.aprobada } : {}), notas:'Cotización ' + (q.folio || q.id) + ' del CRM' };
}
export function falloCaja(r) {
  if (!r || r.red || r.tiempo || r.incompleta || r.outcomeUnknown) return 'No se recibió respuesta. Tóquelo otra vez: la misma cotización no se crea dos veces.';
  if (r.code === 'cotizacion_repetida') return 'Esta cotización ya se había mandado con otros datos. Búsquela en la Caja antes de repetirla.';
  return String(r.error || '') || 'No se pudo mandar.';
}
