// Lo cobrado en la Caja, a la vista en la Agenda. Quien empareja y calcula es el servidor (agenda-pagos.cjs); aquí solo se dice.
const dinero = c => 'RD$' + (Number(c || 0) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
const TEXTOS = {
  pagada: ['ok', 'Pagada'], parcial: ['medio', 'Pago parcial'], pendiente: ['mal', 'Pago pendiente'],
  sin_pago: ['', 'Sin pago en Caja'], revisar: ['medio', 'Revisar pago'], sin_dato: ['', 'Pago sin detalle'],
};
const AYUDA = {
  sin_pago: 'No aparece un cobro de sesión con el teléfono de este cliente. Puede estar cobrado en la Caja sin su nombre.',
  revisar: 'No se sabe qué cobro corresponde o cuánto falta: mírelo en la Caja.',
  sin_dato: 'La venta está en la Caja, pero no dice cómo se pagó.',
};
export function chipPago(pago, esc) {
  const texto = pago && Object.hasOwn(TEXTOS, pago.estado) && TEXTOS[pago.estado];
  if (!texto) return '';
  const ayuda = AYUDA[pago.estado] || 'Cobrado ' + dinero(pago.abonado) + ' de ' + dinero(pago.total)
    + (pago.debe ? '. Falta ' + dinero(pago.debe) : '') + (pago.folio ? ' · Venta ' + pago.folio : '');
  // Lo que falta va a la vista: en el teléfono no hay globo de ayuda.
  return '<i class="chip agpago ' + texto[0] + '" title="' + esc(ayuda) + '">' + texto[1] + '</i>'
    + (pago.debe > 0 ? ' <small>Falta ' + dinero(pago.debe) + '</small>' : '');
}
/** Suma a «Hechas» las sesiones pagadas en la Caja que no tenían reserva. No cambia los meses recibidos. */
export function sumaSinReserva(meses, pagos) {
  return meses.map(m => {
    const p = pagos?.meses?.[m.clave], sinReserva = Number(p?.sin_reserva) || 0;
    return { ...m, hechas: m.hechas + sinReserva, sinReserva, dudosas: (Number(p?.sin_cliente) || 0) + (Number(p?.revisar) || 0) };
  });
}
export function notaSinReserva(meses) {
  const suma = k => meses.reduce((n, m) => n + (m[k] || 0), 0), sin = suma('sinReserva'), dudosas = suma('dudosas');
  if (!sin && !dudosas) return '';
  return '<p class="cfgnota agpagonota">' + (sin ? 'Incluye ' + sin + (sin === 1 ? ' pagada' : ' pagadas') + ' en la Caja sin reserva.' : '')
    + (dudosas ? (sin ? ' ' : '') + dudosas + ' más sin sumar: hay que mirarlas en la Caja.' : '') + '</p>';
}
/** El conteo unido del servidor (Agenda y Caja). Hasta `desde` la Caja no se leyó: quedan las cifras de la agenda. */
export function conConteo(meses, pagos) {
  return meses.map(m => {
    if (m.clave <= pagos.desde) return { ...m, sinAgendar: null, sinConfirmar: null };
    const c = pagos.conteo[m.clave] || {};
    return { ...m, agendadas: Number(c.agendadas) || 0, hechas: Number(c.hechas) || 0,
      sinAgendar: Number(c.hechas_sin_agendar) || 0, sinConfirmar: Number(c.sin_confirmar) || 0 };
  });
}
const MOTIVOS = {
  sin_cliente: 'La venta no tiene el teléfono del cliente: no se sabe si ya está en la agenda.',
  revisar: 'No está claro a qué cita corresponde o cuánto falta: mírelo en la Caja.',
  con_deuda: 'Se vendió la sesión, falta por pagar y no tiene cita.',
  citas_sin_marcar: 'La cita ya pasó y nadie marcó si se hizo.',
};
export function listaSinConfirmar(lista, esc, nombre) {
  if (!lista.length) return '<p class="cfgnota">No queda nada por confirmar en este mes.</p>';
  return lista.map(x => '<div class="agcita"><span class="agh">' + esc(new Date(x.fecha + 'T12:00:00').toLocaleDateString('es-DO', { day: 'numeric', month: 'short' })) + '</span>'
    + '<span class="agn"><b>' + esc(x.tipo === 'cita' ? nombre(x.conversacion) || 'Cita'
      : (x.folio == null ? 'Venta sin número' : 'Venta ' + x.folio) + ' · ' + (x.sucursal === 'plaza-artesanal' ? 'Plaza' : 'Central')) + '</b>'
    + '<small>' + esc(MOTIVOS[x.motivo] || 'Falta confirmarla.') + '</small></span>'
    + (x.tipo === 'cita' ? '<button type="button" class="btn-linea" data-agsin-chat="' + esc(x.conversacion) + '">Abrir chat</button>' : '') + '</div>').join('');
}
