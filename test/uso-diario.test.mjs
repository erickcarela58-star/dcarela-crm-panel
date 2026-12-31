import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { enviaCobros, motivoSinCobro, preguntaCobro, resultadoCobro, resumenCobros } from '../cobro-honesto.mjs';
import { textoParaLaCaja } from '../cotiza-caja.mjs';
import { GRUPOS_MENU } from '../panel-vistas.mjs';

const lee = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const html = lee('index.html'), entre = (a, b) => { const i = html.indexOf(a); assert.ok(i > 0, a); return html.slice(i, html.indexOf(b, i)); };

test('index.html y v2.html son el mismo archivo', () => assert.ok(html === lee('v2.html')));

test('el cobro usa la vía durable, sin acciones cerradas ni promesas de entrega', () => {
  const cobro = entre('async function ccAbreCobro', 'const personalizaCobro');
  for (const no of [/bridgeQueue/, /Ya les llegó/, /ccPlantilla/, /operation: 'create'/, /botones: \[/]) assert.doesNotMatch(cobro, no);
  assert.match(cobro, /enviaTextoWebDurable\(/); assert.match(cobro, /await confirmaAqui\(/); assert.match(cobro, /texto sin botones/);
  assert.doesNotMatch(html, /Ya les llegó/);
});

test('cada resultado del cobro dice lo que pasó', () => {
  const t = r => resultadoCobro(r).tipo;
  assert.deepEqual([{ ok:true, status:'submitted' }, { ok:true, status:'queued' }, { ok:true, status:'review' }, { ok:true, status:'expired' }, { ok:true }, null, { ok:false, red:true }, { ok:false, outcomeUnknown:true }, { ok:false, error:'x' }].map(t),
    ['enviado', 'cola', 'duda', 'fallo', 'duda', 'duda', 'duda', 'duda', 'fallo']);
  assert.match(resultadoCobro({ ok:false, error:'línea desconectada' }).texto, /línea desconectada/);
  assert.equal(resumenCobros([{ tipo:'enviado' }, { tipo:'fallo' }, { tipo:'fallo' }])[0], 'Cobro: 1 enviado a WhatsApp · 2 no salieron');
});

test('a quién no se le cobra por aquí', () => {
  assert.equal(motivoSinCobro({}, 'whatsapp_qr'), ''); assert.match(motivoSinCobro(null), /sin chat/);
  assert.match(motivoSinCobro({ do_not_contact:true }, 'whatsapp_qr'), /no recibir/); assert.match(motivoSinCobro({ all_messages_opt_out_at:'2026-12-01' }, 'whatsapp_qr'), /no recibir/);
  assert.match(motivoSinCobro({}, 'whatsapp_cloud'), /número oficial/);
});

test('los cobros van de a uno, con pausa, y un fallo no corta ni se repite', async () => {
  const pedidos = []; let pausas = 0;
  const h = await enviaCobros({ ids:['a', 'b', 'b', 'c'], espera: async () => { pausas++; }, envia: async id => { pedidos.push(id); if (id === 'a') throw new Error('x'); return { ok:true, status:'submitted' }; } });
  assert.deepEqual(pedidos, ['a', 'b', 'c']); assert.equal(pausas, 2); assert.deepEqual([...h.values()].map(x => x.tipo), ['duda', 'enviado', 'enviado']);
});

test('el menú del chat incluye buscar, agendar, cotizar y etapa con las funciones de siempre', () => {
  const menu = entre("'<div class=\"menu\"><button data-mas=\"sesion\"", "+ '<div class=\"chat-flujo\"");
  for (const x of ['buscar', 'agendar', 'cotizar', 'etapa']) { assert.ok(menu.includes('data-mas="' + x + '"'), x); assert.ok(html.includes("b.dataset.mas === '" + x + "'"), x); }
  const css = lee('crm-chat.css'); assert.match(css, /\.mas \.menu button\{min-height:44px\}/); assert.match(css, /max-width:430px[^]*#masEtapa\{display:block\}/);
});

test('satisfacción no promete una encuesta que el servidor no admite', () => {
  assert.match(html, /Enviar encuestas desde el chat todavía no está abierto en este servidor/);
  assert.match(html, /CRM_WEB_RECUPERADO \? '' : '<button data-mas="encuesta">/);
});

test('la cotización se copia para la Caja sin prometer el precio', () => {
  const t = textoParaLaCaja({ folio:'C-12', cliente:'Marisol Prueba', telefono:'809-555-0101', total:3300, partidas:[{ descripcion:'Retrato 11x14', cantidad:2, precio_unitario:1650, total:3300 }] });
  assert.equal(t, 'Cotización C-12\nCliente: Marisol Prueba · 809-555-0101\n• 2 × Retrato 11x14 — RD$1,650.00 c/u — RD$3,300.00\nTotal cotizado: RD$3,300.00\nPrecio vigente al cobrar.');
  assert.match(textoParaLaCaja({ lineas:['XV básico'], total:0 }), /• XV básico/);
  assert.doesNotMatch(html, /todavía no está abierto: hazla en la Caja/);
});

test('Facturas por enviar está en el menú, junto a las cotizaciones', () => {
  assert.ok(GRUPOS_MENU.flatMap(([, e]) => e).find(([n]) => n === 'Agentes')[1].some(([id]) => id === 'facturas'));
  assert.match(html, /if \(id === 'facturas'\) return montaFacturas\(\)/);
});

test('el cobro elige el chat de WhatsApp Web, respeta la baja en cualquiera de los dos y no se lanza dos veces', () => {
  const crea = CONVS => new Function('CONVS', 'soloDigitos', 'canalDe', entre('function convPorTelefono', 'const ccDebe') + 'return chatParaCobro;')(CONVS, v => String(v || '').replace(/\D/g, ''), c => c.source);
  const web = { id:'w', wa_phone:'18095550101', source:'whatsapp_qr', last_message_at:'2026-12-01' }, oficial = { id:'o', wa_phone:'18095550101', source:'whatsapp', last_message_at:'2026-12-20' };
  assert.equal(crea([oficial, web])('809-555-0101').id, 'w');
  assert.equal(crea([oficial])('8095550101').id, 'o'); assert.equal(crea([web])('8095550199'), null);
  assert.equal(motivoSinCobro(crea([{ ...oficial, all_messages_opt_out_at:'2026-12-02' }, web])('8095550101'), 'whatsapp'), 'pidió no recibir mensajes');
  const cobro = entre('async function ccAbreCobro', 'const personalizaCobro');
  assert.match(cobro, /CC\.cobrando\) return avisa/); assert.match(cobro, /finally\(\(\) => \{ CC\.cobrando = false/);
  assert.match(cobro, /e = \$\('ccResumen'\); if \(e\)/);
});

test('el cobro se confirma con la cantidad de clientes y el total', () => {
  const pesos = c => 'RD$' + (c / 100).toLocaleString('en-US'), fila = (name, balance_centavos) => ({ name, balance_centavos });
  const p = preguntaCobro([fila('Marisol Prueba', 150000), fila('Yokasta Ficticia', 325050)], pesos);
  assert.match(p.texto, /a 2 clientes\.\nTotal por cobrar: RD\$4,750\.5/); assert.match(p.texto, /Marisol Prueba — RD\$1,500/); assert.equal(p.si, 'Sí, enviar a 2 clientes');
  assert.match(preguntaCobro(Array.from({ length:9 }, () => fila('X', 100)), pesos).texto, /y 3 más/); assert.equal(preguntaCobro([fila('X', 1)], pesos).si, 'Sí, enviar a 1 cliente');
  const cobro = entre('async function ccAbreCobro', 'const personalizaCobro');
  assert.ok(cobro.indexOf('preguntaCobro(') < cobro.indexOf('enviaCobros(')); assert.match(cobro, /if \(!await confirmaAqui\(p\.texto/);
});
