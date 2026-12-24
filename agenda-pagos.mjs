// Lo cobrado en la Caja, a la vista en la Agenda. Quien empareja y calcula es el servidor (agenda-pagos.cjs); aquí solo se dice.
const dinero = c => 'RD$' + (Number(c || 0) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
const TEXTOS = {
  pagada: ['ok', 'Pagada'], parcial: ['medio', 'Pago parcial'], pendiente: ['mal', 'Pago pendiente'],
  sin_pago: ['', 'Sin pago en Caja'], revisar: ['medio', 'Revisar pago'], sin_dato: ['', 'Pago sin detalle'],
};
const AYUDA = {
  sin_pago: 'No aparece un cobro de sesión con el teléfono de este cliente. Puede estar cobrado en la Caja sin su nombre.',
  revisar: 'Hay más de un cobro o más de una cita con este teléfono: mírelo en la Caja.',
  sin_dato: 'La venta está en la Caja, pero no dice cómo se pagó.',
};
export function chipPago(pago, esc) {
  const texto = pago && Object.hasOwn(TEXTOS, pago.estado) && TEXTOS[pago.estado];
  if (!texto) return '';
  const ayuda = AYUDA[pago.estado] || 'Cobrado ' + dinero(pago.abonado) + ' de ' + dinero(pago.total)
    + (pago.debe ? '. Falta ' + dinero(pago.debe) : '') + (pago.folio ? ' · Venta ' + pago.folio : '');
  return '<i class="chip agpago ' + texto[0] + '" title="' + esc(ayuda) + '">' + texto[1] + '</i>';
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
    + (dudosas ? (sin ? ' ' : '') + dudosas + ' más sin sumar: no se sabe si ya están entre las citas.' : '') + '</p>';
}
