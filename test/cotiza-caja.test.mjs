import test from 'node:test';
import assert from 'node:assert/strict';
import { ordenaParaElChat, textoDeCotizacionCaja } from '../cotiza-caja.mjs';

const q = { folio: 7, total_centavos: 660000, telefono: '809-555-0101', lineas: [{ nombre: 'XV BASICO', cantidad: 2, precio_centavos: 330000 }] };

test('el mensaje lleva renglones y total en pesos', () => {
  assert.equal(textoDeCotizacionCaja(q), "Cotización de D' Carela Compufoto · N.º 7\n• 2 × XV BASICO — RD$6,600\n\nTotal: RD$6,600\nEl precio que vale es el vigente el día de la compra.");
});

test('con descuento no muestra importes que no suman el total', () => {
  assert.match(textoDeCotizacionCaja({ ...q, total_centavos: 600000 }), /• 2 × XV BASICO\n\nTotal: RD\$6,000\n/);
});

test('las del teléfono del chat salen primero', () => {
  const filas = ordenaParaElChat([{ folio: 9, telefono: '' }, q], '18095550101');
  assert.deepEqual(filas.map(f => [f.folio, f.suya]), [[7, true], [9, false]]);
  assert.equal(ordenaParaElChat([{ folio: 9, telefono: '' }], '')[0].suya, false);
});

test('sin el acuse de la Caja no se afirma que la cotización ya está allá', async () => {
  const { estadoEnCaja } = await import('../cotiza-caja.mjs');
  for (const estado of ['borrador', 'enviada', 'aprobada']) { assert.match(estadoEnCaja({ estado }), /no ha confirmado/); assert.doesNotMatch(estadoEnCaja({ estado }), /en la Caja/); }
  for (const acuseCaja of [null, {}, { recibidaEn:'no es fecha' }]) assert.match(estadoEnCaja({ estado:'aprobada', acuseCaja }), /no ha confirmado/);
  const acuseCaja = { recibidaEn:'2026-12-26T06:48:00.000Z' };
  assert.match(estadoEnCaja({ estado:'aprobada', acuseCaja }), /^la Caja la recibió · 26 dic.*2:48/); assert.equal(estadoEnCaja({ estado:'cancelada', acuseCaja }), '');
  assert.equal(estadoEnCaja({ estado:'convertida', acuseCaja }), 'ya facturada');
  assert.equal(estadoEnCaja({ estado:'convertida' }), 'ya facturada');assert.equal(estadoEnCaja({ estado:'cancelada' }), '');
  for (const f of ['index.html', 'v2.html']) assert.doesNotMatch(await (await import('node:fs/promises')).readFile(new URL('../' + f, import.meta.url), 'utf8'), /Ya está en la Caja/);
});
