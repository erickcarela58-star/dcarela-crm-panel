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
