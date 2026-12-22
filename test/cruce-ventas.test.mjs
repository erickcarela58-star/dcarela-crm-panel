import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cambiosDe, falloContacto, juntaConflicto, mismoDato, nuevoPedido } from '../cliente-contacto.mjs';
import { falloCaja, lasDeLaFila, lineasParaCaja, motivoSinCaja, pedidoParaCaja, tieneGemela } from '../cotiza-caja.mjs';
import { falloPromo } from '../promociones.mjs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const PEDIDO = /^[A-Za-z0-9._:-]{8,100}$/;   // el del servidor
const q = (x = {}) => ({ id:'q1', folio:'CRM-0010', conversation_id:'conv-1', estado:'aprobada', cliente:'Ramón Ejemplo', total:4500, aprobada:'2026-12-21T14:38:00.000Z', lineas:[],
  partidas:[{ descripcion:'RETRATO  11X14', cantidad:2, precio_unitario:1650, total:3300, producto_id:'prod-1' }, { descripcion:'FOTO DIGITAL', cantidad:4, precio_unitario:300, total:1200 }], ...x });

test('la cotización va en centavos con el id de su fila; repetirla es el mismo pedido', () => {
  const p = pedidoParaCaja(q()); assert.deepEqual(p, pedidoParaCaja(q())); assert.equal(p.requestId, 'panel-cot:q1:1'); assert.match(p.requestId, PEDIDO);
  assert.deepEqual(p.lineas, [{ nombre:'RETRATO 11X14', cantidad:'2', precioUnitarioCentavos:165000, productoId:'prod-1' }, { nombre:'FOTO DIGITAL', cantidad:'4', precioUnitarioCentavos:30000 }]);
  assert.equal(pedidoParaCaja(q(), 1).requestId, 'panel-cot:q1:2');
});
test('con descuentos o sin cuadrar va un solo renglón con el total', () => {
  for (const x of [q({ total:4000, partidas:[...q().partidas, { descripcion:'DESCUENTO', cantidad:1, precio_unitario:-500, total:-500 }] }), q({ total:4501 }), q({ partidas:[] })]) {
    const r = lineasParaCaja(x); assert.equal(r.desglose, false); assert.equal(r.lineas.length, 1); assert.equal(r.lineas[0].precioUnitarioCentavos, x.total * 100);
  }
});
test('se reconoce la del servidor por chat y renglones, no por su número', () => {
  const s = (x = {}) => ({ cotizacionId:'otro-id', origen:'crm_chat', estado:'aprobada', conversacionId:'conv-1', lineas:[{ nombre:'RETRATO 11X14', cantidad:'2', precioCentavos:165000 }, { nombre:'FOTO DIGITAL', cantidad:'4', precioCentavos:30000 }], ...x });
  assert.equal(lasDeLaFila(q(), [s()]).length, 1);
  for (const x of [{ conversacionId:'conv-2' }, { origen:'caja' }, { lineas:[] }]) assert.equal(lasDeLaFila(q(), [s(x)]).length, 0);
  assert.equal(lasDeLaFila(q(), [s({ estado:'cancelada' }), s({ estado:'convertida' })])[0].estado, 'convertida');
});
test('qué no se puede pasar a la Caja', () => {
  assert.equal(motivoSinCaja(q()), '');
  for (const x of [{ estado:'enviada' }, { conversation_id:null }, { total:0 }, { id:'a/b' }, { lineas:['Cuadro: por confirmar'] }]) assert.ok(motivoSinCaja(q(x)));
});
test('corregir cliente: solo lo cambiado, nunca vacío', () => {
  const f = { nombre:'Marisol Prueba', telefono:'809-555-0101' };
  assert.deepEqual(cambiosDe(f, { nombre:' Marisol  Prueba ', telefono:'(809) 555-0177' }), { cambios:{ telefono:'(809) 555-0177' } });
  assert.deepEqual(cambiosDe(f, { nombre:'Marisol Prueba', telefono:'+1 809 555 0101' }), { cambios:{} });
  assert.match(cambiosDe(f, { nombre:'', telefono:'809-555-0101' }).error, /vacío/);
  assert.ok(mismoDato('telefono', '18095550101', '809-555-0101')); assert.match(nuevoPedido('cc'), PEDIDO);
});
test('en un conflicto, lo que no se tocó no pisa lo que cambió la otra persona', () => {
  assert.deepEqual(juntaConflicto({ nombre:'A', telefono:'809-555-0101' }, { nombre:'A nuevo', telefono:'809-555-0101' }, { nombre:'A', telefono:'809-555-0177' }), { nombre:'A nuevo', telefono:'809-555-0177' });
});
test('sin respuesta se invita a repetir; apagado se dice claro', () => {
  for (const f of [falloContacto, falloPromo, falloCaja]) assert.match(f({ ok:false, red:true }), /No se recibió respuesta.*dos veces/);
  for (const f of [falloContacto, falloPromo]) assert.match(f({ ok:false, status:503, error:'x' }), /todavía no está activado/);
});
test('la pantalla mira la Caja antes de crear y el cobro sigue cerrado en este servidor', () => {
  const i = html.indexOf('async function mandaALaCaja'), f = html.slice(i, html.indexOf('async function retiraDeLaCaja'));
  assert.ok(f.indexOf('cotzEnCaja({') < f.indexOf('confirmaAqui(') && f.indexOf('confirmaAqui(') < f.indexOf('pedidoParaCaja('));
  assert.match(readFileSync(new URL('../crm-rediseno.css', import.meta.url), 'utf8'), /\.wa-web-recuperado #ccCobrar/);
});
test('dos cotizaciones iguales del mismo chat: anular una no cancela la otra en la Caja', () => {
  const otra = q({ id:'q2', folio:'CRM-0011' });
  assert.equal(tieneGemela(q(), [q(), otra]), true); assert.equal(tieneGemela(q(), [q(), otra], ['q1', 'q2']), false);
  for (const x of [{ estado:'enviada' }, { estado:'anulada' }, { conversation_id:'conv-2' }, { total:4501 }]) assert.equal(tieneGemela(q(), [{ ...otra, ...x }]), false);
  const retira = html.slice(html.indexOf('async function retiraDeLaCaja'), html.indexOf('function cotzCuando'));
  assert.ok(retira.indexOf('tieneGemela(') < retira.indexOf("operation:'cancelar'"));
  assert.doesNotMatch(retira, /avisa\(/);   // lo dice el aviso de «Borradas»; uno propio quedaría tapado al instante
});
test('cancelar el seguimiento desde la ficha manda el id del chat, no la conversación entera', () => {
  assert.match(html, /cancelaSeguimiento\(String\(c\.id \|\| c\._id\)\)/); assert.doesNotMatch(html, /cancelaSeguimiento\(sel\)/);
});
