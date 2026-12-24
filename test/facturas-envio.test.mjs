import test from 'node:test';
import assert from 'node:assert/strict';
import { createFacturaEnvio, telefonoRD, sinSoporte } from '../factura-envio.mjs';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const envio = (extra = {}) => ({ envioId:'venta-prueba-1:v1', folio:'1042', estado:'pendiente', motivo:null, cliente:'Marisol Prueba', destinatarioMascara:'+1 809 ***-0101', totalCobradoCentavos:225000, avisos:[], puedeConfirmar:true, vistaPrevia:'Hola', ...extra });
const LARGO = 'Hola, Marisol. ' + 'renglón '.repeat(60) + 'FIN DEL MENSAJE';
const raiz = () => ({ innerHTML:'', hidden:false, addEventListener(){}, querySelectorAll:() => [] });
const pausa = () => new Promise(r => setTimeout(r, 0));
function arma({ responde = {}, modo = 'encendido', si = true, cambio } = {}) {
  const pedidos = [], preguntas = [], hoy = raiz(), propia = raiz(); let reloj = 1e6;
  const llama = async b => { pedidos.push(b); await pausa(); const f = responde[b.operation]; if (f) return typeof f === 'function' ? f(b) : f;
    if (b.operation === 'lista') return { ok:true, envios:[envio()] };
    if (b.operation === 'detalle') return { ok:true, envio:{ ...envio(), telefonoCompleto:'809-555-0101', mensaje:LARGO, lineas:[1, 2], vendidaEn:'2026-12-20T15:00:00Z' } };
    return { ok:true, estado:'enviando' }; };
  const f = createFacturaEnvio({ esc, llama, avisa(){}, copia: async () => {}, modo, cambio, ahora: () => reloj, confirma: async t => { preguntas.push(t); await pausa(); return typeof si === 'function' ? si() : si; } });
  f.monta(hoy); f.monta(propia, { propia:true });
  const toca = (accion, id = 'venta-prueba-1:v1') => f.clic({ target:{ closest: () => ({ disabled:false, dataset:{ fx:accion, fxId:id } }) } });
  return { f, pedidos, preguntas, hoy, propia, toca, avanza: ms => { reloj += ms; }, de: op => pedidos.filter(p => p.operation === op) };
}

test('un error de red no se muestra como lista vacía y se puede reintentar', async () => {
  const x = arma({ responde:{ lista:{ ok:false, red:true } } }); await x.f.entra();
  assert.match(x.propia.innerHTML, /No se pudo consultar/); assert.match(x.propia.innerHTML, /Reintentar/);
  assert.doesNotMatch(x.propia.innerHTML, /ninguna esperando/); assert.equal(x.hoy.hidden, true);
});

test('si falla el refresco se conserva la lista anterior y se dice que es vieja', async () => {
  let mal = false; const x = arma({ responde:{ lista: () => mal ? { ok:false, status:500 } : { ok:true, envios:[envio()] } } });
  await x.f.entra(); mal = true; await x.toca('actualizar');
  assert.match(x.propia.innerHTML, /No se pudo consultar\. La lista de abajo es la anterior/); assert.match(x.propia.innerHTML, /Factura #1042/);
});

test('503: todavía no está activado y ningún botón de confirmar', async () => {
  for (const r of [{ ok:false, status:503, code:'migration_in_progress' }, { ok:false, status:400 }]) {
    const x = arma({ responde:{ lista:r } }); await x.f.entra();
    assert.match(x.propia.innerHTML, /todavía no está activado en el servidor/); assert.doesNotMatch(x.propia.innerHTML, /data-fx="(confirmar|reintentar|manual)"/);
    assert.equal(x.hoy.innerHTML, '');
  }
  assert.equal(sinSoporte({ ok:false, status:503, code:'local_server_unavailable' }), false);
});

test('si el servidor la apaga con la lista ya abierta, desaparece el botón de confirmar', async () => {
  let mal = false; const x = arma({ responde:{ lista: () => mal ? { ok:false, status:503, code:'migration_in_progress' } : { ok:true, envios:[envio()] } } });
  await x.f.entra(); await x.toca('ver'); assert.match(x.propia.innerHTML, /data-fx="confirmar"/); mal = true; await x.toca('actualizar');
  assert.doesNotMatch(x.propia.innerHTML, /data-fx="confirmar"/); assert.match(x.propia.innerHTML, /todavía no está activado/);
});

test('no se confirma sin haber cargado el mensaje completo, el teléfono y el documento', async () => {
  const x = arma(); await x.f.entra();
  assert.doesNotMatch(x.propia.innerHTML, /data-fx="confirmar"/); assert.match(x.propia.innerHTML, /Revisar para enviar/);
  await x.toca('confirmar'); assert.equal(x.preguntas.length + x.de('confirmar').length, 0);
  await x.toca('ver'); assert.equal(x.de('detalle').length, 1);
  for (const t of [/FIN DEL MENSAJE/, /Se enviará al<\/b> 809-555-0101/, /factura #1042 · venta del .* · 2 renglones · RD\$2,250\.00/, /data-fx="confirmar"/]) assert.match(x.propia.innerHTML, t);
});

test('si el detalle no se puede leer, tampoco se confirma', async () => {
  const x = arma({ responde:{ detalle:{ ok:false, red:true } } }); await x.f.entra(); await x.toca('ver');
  assert.match(x.propia.innerHTML, /data-fx="confirmar"[^>]* disabled>/); await x.toca('confirmar'); assert.equal(x.de('confirmar').length, 0);
});

test('doble toque: una pregunta y un solo envío, sin claves de más', async () => {
  const x = arma(); await x.f.entra(); await x.toca('ver'); await Promise.all([x.toca('confirmar'), x.toca('confirmar'), x.toca('confirmar')]);
  assert.equal(x.preguntas.length, 1); assert.deepEqual(x.de('confirmar'), [{ action:'crmFacturaEnvio', operation:'confirmar', envioId:'venta-prueba-1:v1' }]);
});

test('decir que no, o estar en sombra, no manda nada', async () => {
  const no = arma({ si:false }); await no.f.entra(); await no.toca('ver'); await no.toca('confirmar'); assert.equal(no.de('confirmar').length, 0);
  const s = arma({ modo:'sombra' }); await s.f.entra(); await s.toca('ver'); await s.toca('confirmar'); await s.toca('manual'); await s.toca('cancelar');
  assert.deepEqual([...new Set(s.pedidos.map(p => p.operation))], ['lista', 'detalle']); assert.match(s.propia.innerHTML, /En sombra/);
  const v = arma({ responde:{ lista:{ ok:true, sombra:true, envios:[envio()] } } }); await v.f.entra(); await v.toca('ver'); await v.toca('confirmar'); assert.equal(v.de('confirmar').length, 0);
});

test('el teléfono se valida: 10 dígitos dominicanos', async () => {
  for (const [v, d] of [['809-555-0177', '8095550177'], ['+1 (829) 555-0100', '8295550100'], ['849 555 0101', '8495550101']]) assert.equal(telefonoRD(v), d);
  for (const v of ['', '809', '809-555-01', '305-555-0100', '809-555-0177 ext', '80955501777', null]) assert.equal(telefonoRD(v), '');
  const x = arma({ responde:{ lista:{ ok:true, envios:[envio({ puedeConfirmar:false, destinatarioMascara:'', avisos:['sin_telefono'] })] } } }); await x.f.entra();
  assert.match(x.propia.innerHTML, /Guardar teléfono/);
  x.f.escribe({ target:{ dataset:{ fxTel:'venta-prueba-1:v1' }, value:'809' } }); await x.toca('telefono'); assert.equal(x.de('asignarTelefono').length, 0); assert.match(x.propia.innerHTML, /10 dígitos/);
  x.f.escribe({ target:{ dataset:{ fxTel:'venta-prueba-1:v1' }, value:'809-555-0177' } }); await x.toca('telefono'); assert.equal(x.de('asignarTelefono')[0].telefono, '8095550177');
});

test('lo que viene del servidor se escapa y la baja de promociones no frena la factura', async () => {
  const x = arma({ responde:{ lista:{ ok:true, envios:[envio({ cliente:'<img src=x onerror=alert(1)>', avisos:['opt_out_marketing'] })] } } }); await x.f.entra();
  assert.doesNotMatch(x.propia.innerHTML, /<img/); assert.match(x.propia.innerHTML, /&lt;img/); assert.match(x.propia.innerHTML, /No quiere promociones; la factura sí se le puede enviar/);
});

test('el menú recibe cuántas esperan y apagado ni pregunta', async () => {
  let n = -1; const x = arma({ cambio: c => { n = c; } }); await x.f.arranca(); assert.equal(n, 1); x.f.reinicia(); assert.equal(n, 0);
  const a = arma({ modo:'apagado' }); await a.f.arranca(); await a.f.entra(); assert.equal(a.pedidos.length, 0); assert.match(a.propia.innerHTML, /Está apagado/);
});

test('sin el teléfono completo no se confirma', async () => {
  const x = arma({ responde:{ detalle:{ ok:true, envio:{ ...envio(), mensaje:LARGO } } } }); await x.f.entra(); await x.toca('ver'); await x.toca('confirmar');
  assert.match(x.propia.innerHTML, /data-fx="confirmar"[^>]* disabled>/); assert.equal(x.preguntas.length + x.de('confirmar').length, 0);
});

test('si el teléfono cambia con la factura abierta, se enseña el nuevo antes de preguntar', async () => {
  let tel = '809-555-0101'; const x = arma({ responde:{ detalle: () => ({ ok:true, envio:{ ...envio(), mensaje:LARGO, telefonoCompleto:tel } }) } });
  await x.f.entra(); await x.toca('ver'); tel = '809-555-0144'; await x.toca('confirmar');
  assert.equal(x.preguntas.length + x.de('confirmar').length, 0); assert.match(x.propia.innerHTML, /cambió mientras la tenía abierta/); assert.match(x.propia.innerHTML, /809-555-0144/);
  await x.toca('confirmar'); assert.match(x.preguntas[0], /al 809-555-0144/); assert.equal(x.de('confirmar').length, 1);
});

test('la baja total pide una confirmación aparte y la manda al servidor', async () => {
  const detalle = { ok:true, envio:{ ...envio({ avisos:['baja_total'], requiereConfirmacionBajaTotal:true }), mensaje:LARGO, telefonoCompleto:'809-555-0101' } };
  const x = arma({ responde:{ detalle } }); await x.f.entra(); await x.toca('ver'); assert.match(x.propia.innerHTML, /pidió que no le escriban/); await x.toca('confirmar');
  assert.equal(x.preguntas.length, 2); assert.match(x.preguntas[0], /El propio cliente/); assert.equal(x.de('confirmar')[0].confirmaBajaTotal, true);
  const no = arma({ si:false, responde:{ detalle } }); await no.f.entra(); await no.toca('ver'); await no.toca('confirmar'); assert.equal(no.preguntas.length, 1); assert.equal(no.de('confirmar').length, 0);
});

test('Reintentar una factura dudosa pregunta si no está en el chat, y solo entonces la repite', async () => {
  const mala = envio({ estado:'fallido', motivo:'revision_manual' });
  const responde = { lista:{ ok:true, envios:[mala] }, detalle:{ ok:true, envio:{ ...mala, mensaje:LARGO, telefonoCompleto:'809-555-0101' } }, reintentar: b => b.confirmaPosibleDuplicado ? { ok:true, estado:'confirmado' } : { ok:false, code:'posible_duplicado' } };
  const x = arma({ responde }); await x.f.entra(); await x.toca('ver'); await x.toca('reintentar');
  assert.equal(x.preguntas.length, 2); assert.match(x.preguntas[1], /Mire primero su chat/); assert.deepEqual(x.de('reintentar').map(p => p.confirmaPosibleDuplicado), [undefined, true]);
  let veces = 0; const no = arma({ responde, si: () => ++veces === 1 }); await no.f.entra(); await no.toca('ver'); await no.toca('reintentar');
  assert.equal(no.preguntas.length, 2); assert.equal(no.de('reintentar').length, 1); assert.match(no.propia.innerHTML, /No se mandó otra/);
});
