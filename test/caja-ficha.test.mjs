// «Compras y entregas» de la ficha y «Ventas sin cliente». Datos inventados, sin red. Necesita linkedom en NODE_PATH.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { creaCajaFicha, creaVentasSueltas, htmlCompras, htmlSueltas } from '../caja-ficha.mjs';

const { parseHTML } = createRequire(import.meta.url)('linkedom');
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MALO = '"><img src=x onerror=alert(1)>';
const espera = async () => { for (let i = 0; i < 12; i++) await null; };

const articulo = extra => ({ venta: 'v1', clave: 'v1:0', nombre: 'Cuadro 11x14', cantidad: 2, pendientes: 2, recogidas: 0, estado: 'listo', fuente: null, combo: null, nota: null, recogidos: [], ...extra });
const factura = extra => ({ venta: 'v1', sucursal: 'dcarela', sucursal_nombre: 'Central', folio: 7, fecha: '2026-12-20T15:00:00Z', anulada: false, devuelto_centavos: 0,
  total_centavos: 250000, pago: 'parcial', pendiente_centavos: 100000, lineas: [{ clave: 'v1:0', nombre: 'Cuadro 11x14', cantidad: 2, devueltas: 0, combo: false, incluye: null, nota: null }], ...extra });
const caja = extra => ({ estado: 'ok', aviso: null, datos_hasta: { dcarela: '2026-12-25T14:00:00Z' }, saldo_centavos: 100000, saldos: [{ sucursal: 'dcarela', centavos: 100000 }],
  facturas: [factura()], articulos: [articulo()], sesiones: [], recogido_sin_articulo: [], ...extra });
const buena = (extra = {}, activo = true) => ({ ok: true, recogido_activo: activo, caja: caja(extra) });
const texto = (d, activo = true) => parseHTML('<html><body>' + htmlCompras({ r: { ok: true, recogido_activo: activo, caja: d } }, esc, 'yo') + '</body></html>').document;

// Una ficha de mentira: `llama` contesta lo que diga la cola, o se queda esperando.
function monta({ respuestas = [], confirma = async () => true, uid = () => 'yo' } = {}) {
  const { document, window } = parseHTML('<html><body><div id="ficha"></div></body></html>');
  const pedidas = [], avisos = [], preguntas = [];
  let n = 0;
  const panel = creaCajaFicha({ esc, doc: document, yo: uid, uuid: () => 'operacion-' + (++n),
    avisa: (t, d) => avisos.push([t, d]), confirma: async t => { preguntas.push(t); return confirma(t); },
    llama: cuerpo => { pedidas.push(cuerpo); const r = respuestas.shift(); return r && typeof r.then === 'function' ? r : r ? Promise.resolve(r) : new Promise(res => { cuerpo.contesta = res; }); } });
  const abre = async (id, extra = {}) => { const c = { id, wa_phone: '18095550000', ...extra };
    document.getElementById('ficha').innerHTML = panel.hueco(c); panel.cablea(c); await espera(); return c; };
  const host = () => document.getElementById('fichaCompras');
  const pulsa = async sel => { const b = host().querySelector(sel); assert.ok(b, 'no existe ' + sel); host().onclick({ target: b, preventDefault() {} }); await espera(); };
  const escribe = (sel, v) => { const i = host().querySelector(sel); i.value = v; host().oninput({ target: i }); };
  return { panel, pedidas, avisos, preguntas, abre, host, pulsa, escribe, document, window };
}

test('el saldo nunca convierte lo desconocido en cero', () => {
  assert.match(texto(caja()).body.textContent, /Debe RD\$1,000/);
  assert.match(texto(caja({ saldo_centavos: 0 })).body.textContent, /Sin deuda/);
  const d = texto(caja({ saldo_centavos: null, facturas: [factura({ total_centavos: null, pendiente_centavos: null, pago: 'sin_dato' })], articulos: [articulo({ cantidad: null, pendientes: null, estado: 'por_confirmar' })] }));
  assert.match(d.body.textContent, /Saldo por confirmar/);
  assert.match(d.body.textContent, /Total por confirmar/);
  assert.match(d.body.textContent, /Cantidad por confirmar/);
  assert.doesNotMatch(d.body.textContent, /RD\$0\b|Sin deuda|Pagada/);
});

test('plegado solo cuando no hay nada pendiente ni deuda', () => {
  const abierto = d => texto(d).querySelector('details.grupo').hasAttribute('open');
  assert.equal(abierto(caja()), true);
  const limpio = { saldo_centavos: 0, saldos: [{ sucursal: 'dcarela', centavos: 0 }], facturas: [factura({ pago: 'pagada', pendiente_centavos: 0 })], articulos: [articulo({ estado: 'recogido', pendientes: 0 })] };
  assert.equal(abierto(caja(limpio)), false);
  assert.equal(abierto(caja({ ...limpio, saldo_centavos: 5 })), true);
  assert.equal(abierto(caja({ ...limpio, articulos: [articulo()] })), true);
});

test('todo lo que escribió una persona va escapado', () => {
  const d = texto(caja({ saldos: [], articulos: [articulo({ nombre: MALO, clave: MALO, combo: MALO, nota: MALO, recogidos: [{ operacion: MALO, cantidad: 1, at: MALO, por: MALO }] })],
    recogido_sin_articulo: [{ operacion: MALO, venta: 'v1', nombre: MALO, cantidad: MALO, at: null, por: MALO }],
    facturas: [factura({ folio: MALO, sucursal_nombre: MALO, lineas: [{ nombre: MALO, cantidad: 1, devueltas: 0, combo: true, incluye: [MALO], nota: MALO }] })] }));
  assert.equal(d.querySelectorAll('img').length, 0);
  assert.equal(texto(caja({ estado: 'revisar', aviso: MALO })).querySelectorAll('img').length, 0);
  const s = parseHTML('<html><body>' + htmlSueltas({ mes: '2026-12', r: { ok: true, total: 1, ventas: [{ sucursal_nombre: MALO, folio: MALO, fecha: MALO, total_centavos: null, lineas: [{ nombre: MALO, cantidad: null }], sugerencia: { nombre: MALO, indicio: MALO } }] } }, esc) + '</body></html>').document;
  assert.equal(s.querySelectorAll('img').length, 0);
});

test('las facturas: tres a la vista, lo que falta, anuladas, devueltas y combos', async () => {
  const facturas = [factura({ folio: 1, lineas: [{ nombre: 'Combo Dulce', cantidad: 1, devueltas: 0, combo: true, incluye: ['1 cuadro 8x10'], nota: null }, { nombre: 'Combo Raro', cantidad: 1, devueltas: 0, combo: true, incluye: null, nota: 'sin lista de artículos' }] }),
    factura({ folio: 2, pago: 'anulada', anulada: true, pendiente_centavos: 0 }), factura({ folio: 3, devuelto_centavos: 50000, pago: 'pagada', pendiente_centavos: 0 }), factura({ folio: 4 })];
  const p = monta({ respuestas: [buena({ facturas })] });
  await p.abre('a');
  assert.equal(p.host().querySelectorAll('.cjf-factura').length, 3);
  const t = p.host().textContent;
  assert.match(t, /Falta RD\$1,000/); assert.match(t, /Anulada/); assert.match(t, /Devuelto RD\$500/); assert.match(t, /1 cuadro 8x10/); assert.match(t, /sin lista de artículos/);
  await p.pulsa('[data-cjf="todas"]');
  assert.equal(p.host().querySelectorAll('.cjf-factura').length, 4);
  assert.equal(p.pedidas.length, 1, 'ver todas no vuelve a pedir');
});

test('cada estado dice algo útil, con la fecha de los datos', () => {
  for (const [estado, frase] of [['revisar', /Revísel[oa] en la Caja/], ['sin_registro', /sin su nombre/], ['sin_identificar', /teléfono/], ['no_disponible', /Confírmelo en la Caja/]]) {
    const d = texto(caja({ estado, aviso: null, saldo_centavos: null, saldos: [], facturas: [], articulos: [] }));
    assert.match(d.body.textContent, frase, estado);
    assert.doesNotMatch(d.body.textContent, /Debe|Sin deuda|Saldo por confirmar/, estado);
  }
  assert.match(texto(caja()).body.textContent, /Datos de la Caja hasta.*Central.*25 dic/);
});

test('sin «Recogió» encendido solo hay lista', () => {
  const d = texto(caja({ articulos: [articulo({ recogidos: [{ operacion: 'o1', cantidad: 1, at: '2026-12-24T12:00:00Z', por: 'yo' }] })] }), false);
  assert.match(d.body.textContent, /Cuadro 11x14/);
  assert.match(d.body.textContent, /usted/);
  assert.equal(d.querySelectorAll('[data-cjf="recogio"],[data-cjf="factura"],[data-cjf="deshacer"],input').length, 0);
  const otro = texto(caja({ articulos: [articulo({ recogidos: [{ operacion: 'o1', cantidad: 1, at: '2026-12-24T12:00:00Z', por: 'uid-secreto-123' }] })] }));
  assert.match(otro.body.textContent, /otra persona del equipo/);
  assert.doesNotMatch(otro.body.textContent, /uid-secreto/);
});

test('un servidor anterior: una sola pregunta, ningún bloque y ningún aviso', async () => {
  for (const vieja of [{ ok: false, status: 501, code: 'action_not_migrated' }, { ok: false, status: 400, error: 'Acción no admitida' }, { ok: false, status: 503, code: 'migration_in_progress' }]) {
    const p = monta({ respuestas: [vieja] });
    await p.abre('a'); await p.abre('b'); await p.abre('a');
    assert.equal(p.host().textContent, '');
    assert.equal(p.pedidas.length, 1);
    assert.equal(p.avisos.length, 0);
  }
});

test('un fallo no se repite solo; «Reintentar» vuelve a pedir', async () => {
  const p = monta({ respuestas: [{ ok: false, red: true, error: 'sin red' }, buena()] });
  await p.abre('a'); await p.abre('a');
  assert.equal(p.pedidas.length, 1);
  assert.match(p.host().textContent, /No se pudo consultar la Caja/);
  await p.pulsa('[data-cjf="reintentar"]');
  assert.match(p.host().textContent, /Debe RD\$1,000/);
});

test('al cambiar de chat no se ve lo de otro, y repintar no vuelve a pedir', async () => {
  const p = monta();
  await p.abre('a');
  assert.equal(p.host().textContent, '', 'mientras no se sabe, nada');
  await p.abre('a');
  assert.equal(p.pedidas.length, 1, 'la lectura en curso se comparte');
  await p.abre('b');
  p.pedidas[0].contesta(buena({ saldo_centavos: 777700 })); await espera();
  assert.equal(p.host().textContent, '');
  p.pedidas[1].contesta(buena({ saldo_centavos: 0 })); await espera();
  assert.match(p.host().textContent, /Sin deuda/);
  await p.abre('a');
  assert.match(p.host().textContent, /Debe RD\$7,777/);
  assert.equal(p.pedidas.length, 2);
});

test('si cambia el teléfono o el cliente enlazado, se vuelve a leer sin enseñar lo anterior', async () => {
  const p = monta({ respuestas: [buena()] });
  await p.abre('a');
  await p.abre('a', { pos_client_id: 'otro' });
  assert.equal(p.pedidas.length, 2);
  assert.equal(p.host().textContent, '');
});

test('«Recogió» parcial: confirma, manda la cantidad y usa lo que responde el servidor', async () => {
  const despues = buena({ saldo_centavos: 100000, articulos: [articulo({ pendientes: 1, recogidas: 1, recogidos: [{ operacion: 'operacion-1', cantidad: 1, at: '2026-12-25T14:00:00Z', por: 'yo' }] })] });
  const p = monta({ respuestas: [buena(), despues] });
  await p.abre('a');
  p.escribe('input[data-i="0"]', '1');
  await p.pulsa('[data-cjf="recogio"]');
  assert.match(p.preguntas[0], /1 × Cuadro 11x14/);
  assert.deepEqual(p.pedidas[1], { action: 'clienteCaja', operation: 'recogio', conversation_id: 'a', operacion: 'operacion-1', articulos: [{ venta: 'v1', clave: 'v1:0', cantidad: 1 }] });
  assert.match(p.host().textContent, /usted/);
  assert.ok(p.host().querySelector('[data-cjf="deshacer"]'));
  assert.equal(p.pedidas.length, 2);
});

test('decir que no, o una cantidad imposible, no manda nada', async () => {
  const p = monta({ respuestas: [buena()], confirma: async () => false });
  await p.abre('a');
  await p.pulsa('[data-cjf="recogio"]');
  for (const v of ['0', '1.5', '', '-2']) { p.escribe('input[data-i="0"]', v); await p.pulsa('[data-cjf="recogio"]'); }
  assert.equal(p.pedidas.length, 1);
  assert.equal(p.avisos.length, 4);
});

test('«excede» pregunta y reenvía con la misma operación y confirmar', async () => {
  const p = monta({ respuestas: [buena(), { ok: false, status: 409, code: 'excede', error: 'Solo quedan 2.' }, buena()] });
  await p.abre('a');
  p.escribe('input[data-i="0"]', '3');
  await p.pulsa('[data-cjf="recogio"]');
  assert.match(p.preguntas[1], /Solo quedan 2\./);
  assert.equal(p.pedidas[2].confirmar, true);
  assert.equal(p.pedidas[2].operacion, p.pedidas[1].operacion);
});

test('sin confirmar, el reintento usa el mismo identificador; una acción nueva, otro', async () => {
  const p = monta({ respuestas: [buena(), { ok: false, tiempo: true, error: 'tardó' }, buena(), buena(), buena()] });
  await p.abre('a');
  await p.pulsa('[data-cjf="recogio"]');           // falla: no se sabe si quedó, y se relee
  assert.equal(p.pedidas[2].operation, 'ficha');
  await p.pulsa('[data-cjf="recogio"]');
  assert.equal(p.pedidas[3].operacion, p.pedidas[1].operacion);
  await p.pulsa('[data-cjf="recogio"]');
  assert.notEqual(p.pedidas[4].operacion, p.pedidas[1].operacion);
});

test('si al releer la operación ya consta, la siguiente entrega es nueva', async () => {
  const conEsa = buena({ articulos: [articulo({ pendientes: 1, recogidas: 1, recogidos: [{ operacion: 'operacion-1', cantidad: 1, at: null, por: 'yo' }] })] });
  const p = monta({ respuestas: [buena(), { ok: false, red: true }, conEsa, buena()] });
  await p.abre('a');
  p.escribe('input[data-i="0"]', '1');
  await p.pulsa('[data-cjf="recogio"]');
  p.escribe('input[data-i="0"]', '1');
  await p.pulsa('[data-cjf="recogio"]');
  assert.equal(p.pedidas[3].operacion, 'operacion-2');
});

test('«todo lo de esta factura» manda lo pendiente de cantidad conocida', async () => {
  const articulos = [articulo(), articulo({ clave: 'v1:1', nombre: 'Taza', cantidad: 3, pendientes: 1 }), articulo({ clave: 'v1:2', nombre: 'Lienzo', cantidad: null, pendientes: null }), articulo({ clave: 'v1:3', estado: 'recogido', pendientes: 0 }), articulo({ venta: 'v2', clave: 'v2:0' })];
  const p = monta({ respuestas: [buena({ articulos }), buena({ articulos })] });
  await p.abre('a');
  await p.pulsa('[data-cjf="factura"][data-venta="v1"]');
  assert.deepEqual(p.pedidas[1].articulos, [{ venta: 'v1', clave: 'v1:0', cantidad: 2 }, { venta: 'v1', clave: 'v1:1', cantidad: 1 }]);
});

test('deshacer avisa de cuántos artículos deshace y manda la operación', async () => {
  const hecho = { operacion: 'op-vieja-1', cantidad: 1, at: '2026-12-24T12:00:00Z', por: 'x' };
  const d = { articulos: [articulo({ recogidos: [hecho] }), articulo({ clave: 'v1:1', recogidos: [hecho] })] };
  const p = monta({ respuestas: [buena(d), buena()] });
  await p.abre('a');
  await p.pulsa('[data-cjf="deshacer"]');
  assert.match(p.preguntas[0], /2 artículos/);
  assert.deepEqual(p.pedidas[1], { action: 'clienteCaja', operation: 'deshacer', conversation_id: 'a', operacion: 'op-vieja-1' });
});

test('los demás rechazos se dicen en claro y se vuelve a leer', async () => {
  for (const [code, frase] of [['apagado', /apagado/], ['operacion_usada', /ya se usó/], ['sin_articulo', /ya no está/], ['revisar', /revisar/i], ['ocupado', /a la vez/]]) {
    const p = monta({ respuestas: [buena(), { ok: false, status: code === 'sin_articulo' ? 404 : 409, code, error: code === 'revisar' ? 'Hay que revisar en la Caja.' : 'x' }, buena()] });
    await p.abre('a');
    await p.pulsa('[data-cjf="recogio"]');
    assert.match(p.avisos.at(-1).join(' '), frase, code);
    assert.equal(p.pedidas.at(-1).operation, 'ficha', code);
  }
});

test('una lectura iniciada antes de marcar no pisa lo marcado, y marcar invalida los demás chats', async () => {
  let t = 0;
  const { document } = parseHTML('<html><body><div id="ficha"></div></body></html>'), pedidas = [];
  const panel = creaCajaFicha({ esc, doc: document, ahora: () => t, yo: () => 'yo', avisa() {}, confirma: async () => true, uuid: () => 'operacion-x1',
    llama: c => new Promise(r => pedidas.push(r)) });
  const abre = async id => { document.getElementById('ficha').innerHTML = panel.hueco({ id }); panel.cablea({ id }); await espera(); };
  const host = () => document.getElementById('fichaCompras');
  await abre('b'); pedidas[0](buena()); await espera();
  await abre('a'); pedidas[1](buena()); await espera();
  t = 61000; await abre('a');                                  // relectura lenta
  host().onclick({ target: host().querySelector('[data-cjf="recogio"]') }); await espera();
  pedidas[3](buena({ saldo_centavos: 0 })); await espera();
  pedidas[2](buena({ saldo_centavos: 999900 })); await espera();
  assert.match(host().textContent, /Sin deuda/);
  await abre('b');
  assert.equal(pedidas.length, 5);
});

test('lo marcado en un chat que ya se dejó hace releer el que está a la vista', async () => {
  const p = monta({ respuestas: [buena()] });
  await p.abre('a');
  await p.pulsa('[data-cjf="recogio"]');
  await p.abre('b');
  p.pedidas[1].contesta(buena()); await espera();
  assert.equal(p.pedidas.length, 4);
  assert.equal(p.pedidas[3].conversation_id, 'b');
  p.pedidas[2].contesta(buena({ saldo_centavos: 555500 })); await espera();
  assert.equal(p.host().textContent, '', 'la lectura anterior a la marca se descarta');
  p.pedidas[3].contesta(buena({ saldo_centavos: 0 })); await espera();
  assert.match(p.host().textContent, /Sin deuda/);
});

const abierto = d => d.hasAttribute('open');

test('al marcar lo último no se esconde lo anotado: queda abierto con «Deshacer»', async () => {
  const limpio = { saldo_centavos: 0, saldos: [], facturas: [factura({ pago: 'pagada', pendiente_centavos: 0 })] };
  const despues = buena({ ...limpio, articulos: [articulo({ pendientes: 0, recogidas: 2, estado: 'recogido', fuente: 'marca', recogidos: [{ operacion: 'operacion-1', cantidad: 2, at: null, por: 'yo' }] })] });
  const p = monta({ respuestas: [buena(limpio), despues] });
  await p.abre('a');
  await p.pulsa('[data-cjf="recogio"]');
  assert.equal(abierto(p.host().querySelector('details.cjf')), true);
  assert.equal(abierto(p.host().querySelector('.cjf-hechos')), true);
  assert.ok(p.host().querySelector('[data-cjf="deshacer"]'));
});

test('contestar «No» no deja los botones apagados aunque la ficha se repinte con el diálogo abierto', async () => {
  for (const [que, d] of [['recogio', {}], ['deshacer', { articulos: [articulo({ recogidos: [{ operacion: 'o1', cantidad: 1, at: null, por: 'yo' }] })] }]]) {
    let contesta;
    const p = monta({ respuestas: [buena(d)], confirma: () => new Promise(r => { contesta = r; }) });
    await p.abre('a');
    await p.pulsa('[data-cjf="' + que + '"]');
    await p.abre('a');
    contesta(false); await espera();
    assert.equal(p.host().querySelector('[data-cjf="recogio"]').hasAttribute('disabled'), false, que);
  }
});

test('una deuda conocida en una sucursal abre el bloque aunque el total esté por confirmar', () => {
  const d = texto(caja({ saldo_centavos: null, saldos: [{ sucursal: 'dcarela', centavos: null }, { sucursal: 'plaza-artesanal', centavos: 500 }], articulos: [], facturas: [] }));
  assert.equal(abierto(d.querySelector('details.cjf')), true);
});

test('si «excede» llega con otro chat delante, se avisa que no se guardó', async () => {
  const p = monta({ respuestas: [buena()] });
  await p.abre('a');
  await p.pulsa('[data-cjf="recogio"]');
  await p.abre('b');
  p.pedidas[1].contesta({ ok: false, status: 409, code: 'excede', error: 'Solo quedan 1.' }); await espera();
  assert.equal(p.avisos[0][0], 'No se guardó');
  assert.equal(p.preguntas.length, 1);
});

test('plegar y desplegar se recuerda, también a mitad de la animación de cierre', async () => {
  const p = monta({ respuestas: [buena()] });
  await p.abre('a');
  const toca = () => p.host().onclick({ target: p.host().querySelector('details.cjf>summary') });
  toca(); await p.abre('a');
  assert.equal(abierto(p.host().querySelector('details.cjf')), false);
  p.host().querySelector('details.cjf').setAttribute('open', '');
  p.host().querySelector('details.cjf')._cerrando = true;   // así la deja el panel mientras anima
  toca(); await p.abre('a');
  assert.equal(abierto(p.host().querySelector('details.cjf')), true);
});

// Lo que anota la operación `op` en el artículo, como lo devuelve el servidor.
const anotada = (op = 'operacion-1') => buena({ articulos: [articulo({ cantidad: 3, pendientes: 2, recogidas: 1, recogidos: [{ operacion: op, cantidad: 1, at: null, por: 'yo' }] })] });
const tres = () => buena({ articulos: [articulo({ cantidad: 3, pendientes: 3 })] });
const RED = { ok: false, red: true, error: 'sin red' };
const marcas = p => p.pedidas.filter(x => x.operation === 'recogio');
const ultimoAviso = p => (p.avisos.at(-1) || []).join(' ');

test('1: tras un corte que sí guardó, lo dice, vacía la cantidad y pide confirmar antes de anotar más', async () => {
  const p = monta({ respuestas: [tres(), RED, anotada(), anotada()] });
  await p.abre('a');
  p.escribe('input[data-i="0"]', '1');
  await p.pulsa('[data-cjf="recogio"]');
  assert.doesNotMatch(p.avisos.map(a => a.join(' ')).join(' '), /no se anota dos veces/);
  assert.match(p.avisos.map(a => a.join(' ')).join(' | '), /Sí quedó anotado.*1 × Cuadro 11x14/);
  assert.equal(p.host().querySelector('input[data-i="0"]').getAttribute('value'), '');
  await p.pulsa('[data-cjf="recogio"]');
  assert.equal(marcas(p).length, 1, 'con la cantidad vacía no se manda nada');
  p.escribe('input[data-i="0"]', '2');
  await p.pulsa('[data-cjf="recogio"]');
  assert.match(p.preguntas.at(-1), /Ya quedó anotado.*1 × Cuadro 11x14[\s\S]*además[\s\S]*2 × Cuadro 11x14/);
});

test('1: también si la operación aparece en una lectura posterior, con el estado reiniciado', async () => {
  const p = monta({ respuestas: [tres(), RED, RED, anotada()] });
  await p.abre('a');
  await p.pulsa('[data-cjf="recogio"]');
  await p.abre('a', { pos_client_id: 'nuevo' });
  assert.match(ultimoAviso(p), /Sí quedó anotado/);
});

test('2 y 7: el reintento dice la cantidad y la dudosa sobrevive al reinicio del estado', async () => {
  const p = monta({ respuestas: [tres(), RED, tres(), tres(), RED, tres()] });
  await p.abre('a');
  await p.pulsa('[data-cjf="recogio"]');
  await p.abre('a', { pos_client_id: 'nuevo' });
  p.escribe('input[data-i="0"]', '1');
  await p.pulsa('[data-cjf="recogio"]');
  assert.match(p.preguntas.at(-1), /sin confirmar[\s\S]*3 × Cuadro 11x14/);
  assert.equal(marcas(p)[1].operacion, marcas(p)[0].operacion);
  p.panel.olvida();
});

test('2: un rechazo seguro no deja dudosa y permite corregir la cantidad', async () => {
  for (const code of ['ocupado', 'local_server_unavailable', 'local_server_busy']) {
    const no = { ok: false, status: code === 'ocupado' ? 409 : 503, code, error: 'No se hizo ningún cambio.' };
    const p = monta({ respuestas: code === 'ocupado' ? [tres(), no, tres(), tres()] : [tres(), no, tres()] });
    await p.abre('a');
    p.escribe('input[data-i="0"]', '3');
    await p.pulsa('[data-cjf="recogio"]');
    assert.match(ultimoAviso(p), /No se guardó/, code);
    p.escribe('input[data-i="0"]', '1');
    await p.pulsa('[data-cjf="recogio"]');
    assert.doesNotMatch(p.preguntas.at(-1), /sin confirmar/, code);
    assert.equal(marcas(p)[1].articulos[0].cantidad, 1, code);
    assert.notEqual(marcas(p)[1].operacion, marcas(p)[0].operacion, code);
  }
});

test('2: un rechazo seguro en el reintento no olvida el envío anterior que quedó en duda', async () => {
  const no = { ok: false, status: 503, code: 'local_server_busy', error: 'ocupado' };
  const p = monta({ respuestas: [tres(), RED, tres(), no, tres()] });
  await p.abre('a');
  await p.pulsa('[data-cjf="recogio"]');
  await p.pulsa('[data-cjf="recogio"]');
  await p.pulsa('[data-cjf="recogio"]');
  assert.equal(marcas(p).at(-1).operacion, marcas(p)[0].operacion);
});

test('4: un repintado que llega con el puntero pulsado espera, y el clic marca el artículo que se veía', async () => {
  for (const suelta of ['pointerup', 'pointercancel', 'blur']) {
    let t = 0;
    const { document, window } = parseHTML('<html><body><div id="ficha"></div></body></html>'), pedidas = [], preguntas = [];
    const panel = creaCajaFicha({ esc, doc: document, ahora: () => t, yo: () => 'yo', avisa() {}, confirma: async x => { preguntas.push(x); return false; }, llama: () => new Promise(r => pedidas.push(r)) });
    const abre = async () => { document.getElementById('ficha').innerHTML = panel.hueco({ id: 'a' }); panel.cablea({ id: 'a' }); await espera(); };
    const host = () => document.getElementById('fichaCompras'), dos = [articulo(), articulo({ clave: 'v1:1', nombre: 'Taza' })];
    await abre(); pedidas[0](buena({ articulos: dos })); await espera();
    t = 61000; await abre();
    const boton = host().querySelector('[data-cjf="recogio"][data-i="0"]');
    boton.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
    pedidas[1](buena({ articulos: [...dos].reverse() })); await espera();
    assert.ok(host().contains(boton), suelta + ': no se rehace con el puntero pulsado');
    host().onclick({ target: boton }); await espera();
    assert.match(preguntas[0], /Cuadro 11x14/, suelta);
    (suelta === 'blur' ? window : document).dispatchEvent(new window.Event(suelta));
    await new Promise(r => setTimeout(r, 5));
    assert.equal(host().contains(boton), false, suelta + ': al soltar se pone al día');
  }
});

test('5: confirmar con el chat cambiado avisa que no se anotó; decir «No» calla', async () => {
  for (const [que, d] of [['recogio', {}], ['deshacer', { articulos: [articulo({ recogidos: [{ operacion: 'o1', cantidad: 1, at: null, por: 'yo' }] })] }]]) for (const si of [true, false]) {
    let contesta;
    const p = monta({ respuestas: [buena(d), buena()], confirma: () => new Promise(r => { contesta = r; }) });
    await p.abre('a');
    await p.pulsa('[data-cjf="' + que + '"]');
    await p.abre('b');
    contesta(si); await espera();
    assert.equal(p.pedidas.length, 2, que);
    if (si) assert.match(ultimoAviso(p), /No se anotó/, que); else assert.equal(p.avisos.length, 0, que);
  }
});

test('6: «excede» nombra al cliente y no reenvía si el chat o la sesión cambiaron', async () => {
  for (const caso of ['chat', 'sesion']) {
    let contesta;
    const p = monta({ respuestas: [buena(), { ok: false, status: 409, code: 'excede', error: 'Solo quedan 1.' }, buena()], confirma: t => /de todas formas/.test(t) ? new Promise(r => { contesta = r; }) : true });
    await p.abre('a', { display_name: 'Ana Inventada' });
    await p.pulsa('[data-cjf="recogio"]');
    assert.match(p.preguntas.at(-1), /Ana Inventada/);
    if (caso === 'chat') await p.abre('b'); else p.panel.olvida();
    contesta(true); await espera();
    assert.equal(p.pedidas.filter(x => x.confirmar).length, 0, caso);
    assert.match(ultimoAviso(p), /No se anotó/, caso);
  }
});

test('7: cerrar sesión borra las dudosas', async () => {
  const p = monta({ respuestas: [tres(), RED, tres(), tres(), tres()] });
  await p.abre('a');
  await p.pulsa('[data-cjf="recogio"]');
  p.panel.olvida();
  await p.abre('a');
  await p.pulsa('[data-cjf="recogio"]');
  assert.notEqual(marcas(p)[1].operacion, marcas(p)[0].operacion);
});

test('8: al guardar se borran solo las cantidades enviadas', async () => {
  const d = () => buena({ articulos: [articulo(), articulo({ clave: 'v1:1', nombre: 'Taza', cantidad: 4, pendientes: 4 })] });
  const p = monta({ respuestas: [d(), d()] });
  await p.abre('a');
  p.escribe('input[data-i="1"]', '1');
  await p.pulsa('[data-cjf="recogio"][data-i="0"]');
  assert.equal(p.host().querySelector('input[data-i="1"]').getAttribute('value'), '1');
});

test('9: «aquí se ven» solo cuando el bloque enseña el saldo', async () => {
  for (const [respuesta, frase] of [[buena(), /aquí se ven/], [buena({ estado: 'revisar' }), /se consultan en la Caja/], [{ ok: false, status: 501, code: 'action_not_migrated' }, /se consultan en la Caja/], [RED, /se consultan en la Caja/]]) {
    const { document } = parseHTML('<html><body><div id="ficha"></div></body></html>');
    const panel = creaCajaFicha({ esc, doc: document, yo: () => 'yo', avisa() {}, confirma: async () => true, llama: async () => respuesta });
    document.getElementById('ficha').innerHTML = panel.hueco({ id: 'a' }) + '<span id="cajaSaldoDonde">se consultan en la Caja.</span>';
    panel.cablea({ id: 'a' }); await espera();
    assert.match(document.getElementById('cajaSaldoDonde').textContent, frase);
  }
  const t = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(t, /id="cajaSaldoDonde">se consultan en la Caja\./);
});

test('10: al repintar el foco sigue en el mismo desplegable interior', async () => {
  const combo = nombre => ({ nombre, cantidad: 1, devueltas: 0, combo: true, incluye: ['1 cuadro'], nota: null });
  let t = 0, activo = null;
  const { document } = parseHTML('<html><body><div id="ficha"></div></body></html>'), pedidas = [];
  Object.defineProperty(document, 'activeElement', { get: () => activo, configurable: true });
  const panel = creaCajaFicha({ esc, doc: document, ahora: () => t, yo: () => 'yo', avisa() {}, confirma: async () => true, llama: () => new Promise(r => pedidas.push(r)) });
  const abre = async () => { document.getElementById('ficha').innerHTML = panel.hueco({ id: 'a' }); panel.cablea({ id: 'a' }); await espera(); };
  const d = () => buena({ facturas: [factura({ lineas: [combo('Combo Uno'), combo('Combo Dos')] })] });
  await abre(); pedidas[0](d()); await espera();
  t = 61000; await abre();
  const antes = document.querySelectorAll('.cjf-combo>summary')[1];
  Object.getPrototypeOf(antes).focus = function () { activo = this; };
  activo = antes;
  pedidas[1](d()); await espera();
  assert.notEqual(activo, antes);
  assert.match(activo.textContent, /Combo Dos/);
});

test('11: una sola versión del módulo de los pasos', () => {
  const version = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8').match(/sesion-pasos-view\.mjs\?v=(\d+)/)[1];
  assert.equal(version('caja-ficha.mjs'), version('index.html'));
});

test('quién lo anotó: «usted», el nombre que manda el servidor o «otra persona del equipo»', () => {
  const de = extra => texto(caja({ articulos: [articulo({ recogidos: [{ operacion: 'o', cantidad: 1, at: null, ...extra }] })] })).body.textContent;
  assert.match(de({ por: 'u9', por_nombre: 'Empleada Inventada' }), /Empleada Inventada/);
  assert.match(de({ por: 'yo', por_nombre: 'Empleada Inventada' }), /usted/);
  assert.equal(texto(caja({ articulos: [articulo({ recogidos: [{ operacion: 'o', cantidad: 1, at: null, por: 'u9', por_nombre: MALO }] })] })).querySelectorAll('img').length, 0);
});

test('3: el año se puede teclear y los resultados se repintan sin rehacer el campo', async () => {
  const { document } = parseHTML('<html><body><div id="ccSueltas"></div></body></html>'), pedidas = [];
  const v = creaVentasSueltas({ esc, doc: document, puede: () => true, ahora: () => Date.parse('2026-12-25T15:00:00Z'), llama: c => new Promise(r => pedidas.push({ c, r })) });
  const host = () => document.getElementById('ccSueltas');
  v.monta(); pedidas[0].r({ ok: true, total: 0, ventas: [] }); await espera();
  const campo = host().querySelector('input[type="month"]');
  for (const mes of ['0002-12', '0020-12', '0202-12', '2025-12']) { campo.value = mes; host().onchange({ target: campo }); await espera(); }
  assert.deepEqual(pedidas.slice(1).map(x => x.c.desde), ['2025-12-01']);
  assert.ok(host().contains(campo));
  pedidas[1].r({ ok: true, total: 0, ventas: [] }); await espera();
  assert.ok(host().contains(campo));
  assert.match(host().textContent, /No hay ventas sin cliente/);
});

test('ventas sin cliente: solo dueño y administrador, un mes entero y sin pisarse', async () => {
  const { document } = parseHTML('<html><body><div id="ccSueltas"></div></body></html>'), pedidas = [];
  let puede = false;
  const v = creaVentasSueltas({ esc, doc: document, puede: () => puede, ahora: () => Date.parse('2026-12-25T15:00:00Z'), llama: c => new Promise(r => pedidas.push({ c, r })) });
  const host = () => document.getElementById('ccSueltas');
  v.monta(); await espera();
  assert.equal(pedidas.length, 0); assert.equal(host().textContent, '');
  puede = true; v.monta(); await espera();
  assert.deepEqual(pedidas[0].c, { action: 'clienteCaja', operation: 'sueltas', desde: '2026-12-01', hasta: '2026-12-31' });
  const una = { ok: true, total: 250, ventas: [{ sucursal_nombre: 'Central', folio: 9, fecha: '2026-12-10T15:00:00Z', total_centavos: 100000, lineas: [{ nombre: 'Taza', cantidad: 1 }], sugerencia: { nombre: 'Ana Prueba', indicio: 'Otra venta 3 min antes.' } }] };
  pedidas[0].r(una); await espera();
  assert.match(host().textContent, /se asigna en la Caja/); assert.match(host().textContent, /Ana Prueba.*3 min antes/); assert.match(host().textContent, /1 de 250/);
  assert.equal(host().querySelectorAll('button').length, 0);
  const cambia = async mes => { const i = host().querySelector('input[type="month"]'); i.value = mes; host().onchange({ target: i }); await espera(); };
  await cambia('2026-11'); await cambia('2027-02');
  assert.equal(pedidas[1].c.hasta, '2026-11-30'); assert.equal(pedidas[2].c.hasta, '2027-02-28');
  pedidas[2].r({ ok: true, total: 0, ventas: [] }); await espera();
  pedidas[1].r(una); await espera();
  assert.match(host().textContent, /No hay ventas sin cliente/);
});

test('ventas sin cliente en un servidor anterior: no aparece', async () => {
  const { document } = parseHTML('<html><body><div id="ccSueltas"></div></body></html>');
  let n = 0;
  const v = creaVentasSueltas({ esc, doc: document, puede: () => true, llama: async () => { n++; return { ok: false, status: 501, code: 'action_not_migrated' }; } });
  v.monta(); await espera(); v.monta(); await espera();
  assert.equal(document.getElementById('ccSueltas').textContent, ''); assert.equal(n, 1);
});

test('las dos pantallas son idénticas y lo usan', () => {
  const lee = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  const t = lee('index.html');
  assert.equal(t, lee('v2.html'));
  assert.match(t, /from '\.\/caja-ficha\.mjs\?v=\d+'/);
  assert.match(t, /href="\.\/caja-ficha\.css\?v=\d+"/);
  assert.match(t, /\+ comprasFicha\(c\)\s*\n\s*\+ grupoCajaFicha\(c\)/);
  assert.match(t, /CAJA_FICHA\.cablea\(c\)/);
  assert.match(t, /CAJA_FICHA\.olvida\(\)/);
  assert.match(t, /VENTAS_SUELTAS\.monta\(\)/);
  assert.match(t, /c\.action === 'clienteCaja' && \['ficha', 'sueltas'\]\.includes\(c\.operation\)/);
});
