// El pago de cada cita y el conteo de sesiones. Datos inventados.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chipPago, sumaSinReserva, notaSinReserva } from '../agenda-pagos.mjs';
const esc = v => String(v ?? '').replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));

test('la cita dice si está pagada, a medias o pendiente, y no inventa lo que falta', () => {
  assert.match(chipPago({ estado: 'pagada', total: 250000, abonado: 250000, debe: 0, folio: 7 }, esc), /chip agpago ok.*Cobrado RD\$2,500 de RD\$2,500 · Venta 7.*>Pagada</);
  assert.match(chipPago({ estado: 'parcial', total: 250000, abonado: 100000, debe: 150000 }, esc), /Falta RD\$1,500.*>Pago parcial</);
  assert.match(chipPago({ estado: 'pendiente', total: 250000, abonado: 0, debe: 250000 }, esc), />Pago pendiente</);
  assert.match(chipPago({ estado: 'sin_pago' }, esc), />Sin pago en Caja</);
  assert.match(chipPago({ estado: 'revisar' }, esc), />Revisar pago</);
  for (const nada of [undefined, null, {}, { estado: 'constructor' }]) assert.equal(chipPago(nada, esc), '');
});
test('las hechas suman las pagadas sin reserva una vez y avisan de las dudosas', () => {
  const meses = [{ clave: '2026-11', agendadas: 3, hechas: 2 }, { clave: '2026-12', agendadas: 1, hechas: 1 }];
  const con = sumaSinReserva(meses, { meses: { '2026-12': { sin_reserva: 4, sin_cliente: 1, revisar: 2 } } });
  assert.deepEqual(con.map(m => m.hechas), [2, 5]);
  assert.equal(meses[1].hechas, 1);
  assert.match(notaSinReserva(con), /Incluye 4 pagadas en la Caja sin reserva\. 3 más sin sumar/);
  assert.deepEqual(sumaSinReserva(meses, null).map(m => m.hechas), [2, 1]);
  assert.equal(notaSinReserva(sumaSinReserva(meses, null)), '');
});
test('las dos pantallas lo usan', () => {
  for (const f of ['v2.html', 'index.html']) {
    const t = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.match(t, /chipPago\(PAGOS_AG\?\.citas\?\.\[c\._id\], esc\)/);
    assert.match(t, /agCategoria \? null : PAGOS_AG/);
  }
});
test('los avisos no atribuyen la duda solo a las citas', () => {
  assert.match(chipPago({ estado: 'revisar' }, esc), /No se sabe qué cobro corresponde o cuánto falta/);
  assert.match(notaSinReserva([{ dudosas: 2 }]), /2 más sin sumar: hay que mirarlas en la Caja\./);
});
