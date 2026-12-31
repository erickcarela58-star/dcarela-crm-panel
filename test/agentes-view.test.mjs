import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { AGENTES, porDecidir, comoTrabaja, loUltimo, pintaAgente, createAgentes } from '../agentes-view.mjs';
import { HERRAMIENTAS, GRUPOS_MENU, hermanas } from '../panel-vistas.mjs';
import { filasDeConectar } from '../canales-view.mjs';

const { parseHTML } = createRequire(import.meta.url)('linkedom');
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
const vuelta = () => new Promise(r => setImmediate(r));
const fuente = (clave, espera, leida = true) => ({ clave, nombre:clave, leida, cuentas:{ espera } });

test('delegar no quita funciones: cada herramienta sigue en el menú, bajo «Agentes», una sola vez', () => {
  const ids = Object.values(HERRAMIENTAS).flat().map(([id]) => id);
  assert.deepEqual([...ids].sort(), ['anuncios', 'avisos', 'bot', 'campanas', 'combos', 'contenido', 'contenidoia', 'cotizaciones', 'equipoia', 'estados', 'facturas', 'fototeca', 'funnel', 'galeria', 'plantillas', 'prospecting', 'publicaciones']);
  assert.deepEqual(GRUPOS_MENU.flatMap(g => g[1]).find(e => e[0] === 'Agentes')[1].map(v => v[0]), ['agentes', ...ids]);
  assert.deepEqual(AGENTES.map(a => a.clave), Object.keys(HERRAMIENTAS));
  assert.deepEqual(hermanas('plantillas'), ['funnel', 'combos', 'cotizaciones', 'facturas', 'campanas', 'plantillas']); assert.deepEqual(hermanas('hoy'), []);
});
test('lo que espera suma cada sitio y dice cuando algo no se pudo leer', () => {
  const d = porDecidir({ sesiones:{ fuentes:[fuente('asistente', 3), fuente('estados', 2, false)] }, publicaciones:{ piezas:[{ estado:'por_aprobar' }, { estado:'publicada' }] } });
  assert.equal(d.total, 4); assert.equal(d.ciego, true); assert.deepEqual(d.partes.map(p => p.vista || 'aquí'), ['aquí', 'publicaciones']);
  assert.equal(porDecidir({ sesiones:null, publicaciones:null }).total, 0);
});
test('cómo trabaja sale del servidor; sin dato no se afirma nada', () => {
  const [atencion, publicaciones] = AGENTES;
  assert.equal(comoTrabaja(publicaciones, {}), null);
  assert.equal(comoTrabaja(publicaciones, { empleado:{ solo:{ estado:true } } })[0], 'ok');
  assert.equal(comoTrabaja(publicaciones, { empleado:{ pideSiempre:true, solo:{ estado:true } } })[1], 'Espera su sí');
  assert.equal(comoTrabaja(atencion, { bot:{ lineas:{ web:{ modo:'prueba' } } } })[1], 'Prueba: su chat');
  assert.equal(comoTrabaja(atencion, { bot:{ conClaude:true, lineas:{ web:{ modo:'active' } } } })[1], 'Contesta solo');
  assert.equal(comoTrabaja(atencion, { bot:{ conClaude:true, nube:{ apagadoPorDueno:true }, lineas:{ oficial:{ modo:'active' } } } })[1], 'Revise el bot');
});
test('la tarjeta escapa lo que escribió otro y solo ofrece lo que esa persona puede abrir', () => {
  const estado = { equipo:{ agentes:[{ clave:'contenido', informe:{ titular:'<img src=x>', fin:'2026-12-29T10:00:00Z' } }] }, puedePedir:false };
  assert.equal(loUltimo(AGENTES[1], estado).texto, '<img src=x>');
  const html = pintaAgente(AGENTES[1], estado, esc, id => id === 'contenido');
  assert.doesNotMatch(html, /<img src=x>/); assert.match(html, /data-ag-ir="contenido"/); assert.doesNotMatch(html, /data-ag-ir="galeria"/);
});

async function monta(t, responde) {
  t.mock.timers.enable({ apis:['setTimeout', 'setInterval'] });
  const { document, window } = parseHTML('<html><body><div id="x"></div></body></html>'), raiz = document.getElementById('x');
  globalThis.document = document; globalThis.matchMedia = () => ({ matches:false });
  window.Element.prototype.scrollIntoView = () => {};
  t.after(() => { delete globalThis.document; delete globalThis.matchMedia; });
  const pedidos = [], idas = [], llama = async c => { pedidos.push(c); return responde(c); };
  createAgentes({ hueco:(id, html) => { raiz.innerHTML = html; return raiz; }, esc, llama, avisa() {}, confirma:async () => true, abreChat() {}, irA:v => idas.push(v), visible:() => false, alCambiar() {} })();
  for (let i = 0; i < 8; i++) await vuelta();
  const $ = s => raiz.querySelector(s), pulsa = async s => { assert.ok($(s), s); $(s).dispatchEvent(new window.Event('click', { bubbles:true })); await vuelta(); };
  return { $, pulsa, pedidos, idas, manda:async () => { $('[data-ag-pedir]').dispatchEvent(new window.Event('submit', { bubbles:true, cancelable:true })); for (let i = 0; i < 8; i++) await vuelta(); } };
}
const lista = { ok:true, dias:7, usdMes:3, topeUsd:50, fuentes:[fuente('asistente', 0)], sesiones:[] };

test('pedir manda el encargo una vez y limpia la caja; una idea solo la rellena', async t => {
  const m = await monta(t, c => c.operation === 'sesiones' || c.operation === 'trabaja' ? lista : { ok:false });
  await m.pulsa('[data-ag-idea]'); assert.ok(m.$('[name=pedido]').value); assert.equal(m.pedidos.some(p => p.operation === 'trabaja'), false);
  m.$('[name=pedido]').value = 'Una oferta'; await m.manda();
  const hechos = m.pedidos.filter(p => p.operation === 'trabaja');
  assert.equal(hechos.length, 1); assert.equal(hechos[0].encargo, 'Una oferta'); assert.equal(m.$('[name=pedido]').value, '');
  await m.pulsa('[data-ag-ir="plantillas"]'); assert.deepEqual(m.idas, ['plantillas']);
});
test('si el pedido falla, lo escrito no se pierde', async t => {
  const m = await monta(t, c => c.operation === 'sesiones' ? lista : { ok:false, error:'no' });
  m.$('[name=pedido]').value = 'Una oferta'; await m.manda();
  assert.equal(m.$('[name=pedido]').value, 'Una oferta');
});
test('lo escrito mientras se mandaba el pedido no se borra', async t => {
  let caja; const m = await monta(t, c => { if (c.operation === 'trabaja') caja.value = 'El próximo'; return c.operation === 'sesiones' || c.operation === 'trabaja' ? lista : { ok:false }; });
  caja = m.$('[name=pedido]'); caja.value = 'Una oferta'; await m.manda();
  assert.equal(caja.value, 'El próximo');
});
test('ver solo lo de un agente se dice y se quita', async t => {
  const m = await monta(t, c => c.operation === 'sesiones' ? { ...lista, fuentes:[fuente('asistente', 1), fuente('estados', 1)], sesiones:[{ id:'estados:a', fuente:'estados', titulo:'Uno', estado:'espera' }, { id:'propuesta:b', fuente:'asistente', titulo:'Dos', estado:'espera' }] } : { ok:false });
  await m.pulsa('[data-ag-ver="publicaciones"]');
  assert.equal(m.$('[data-ag-solo]').hidden, false); assert.doesNotMatch(m.$('.trb-filas').innerHTML, /Dos/);
  await m.pulsa('[data-ag-suelta]');
  assert.equal(m.$('[data-ag-solo]').hidden, true); assert.match(m.$('.trb-filas').innerHTML, /Dos/);
});
test('si la primera lectura falla se avisa arriba, no se queda consultando', async t => {
  const m = await monta(t, () => ({ ok:false, status:503 }));
  assert.match(m.$('[data-ag-espera]').textContent, /No se pudo leer/);
});
test('sin permiso quedan las herramientas y no se puede pedir', async t => {
  const m = await monta(t, () => ({ ok:false, status:403 }));
  assert.equal(m.$('[data-ag-pedir]').hidden, true); assert.match(m.$('[data-ag-aviso]').textContent, /administrador/);
  assert.ok(m.$('[data-ag-ir="contenido"]'));
});
test('Conectar redes dice qué entró por cada red, y calla si no entró nada', () => {
  const f = filasDeConectar({ p:{ connected:true }, numero:'x', recibido:{ whatsapp_qr:{ n:2, ultimo:'Último ayer' }, facebook:{ n:0, ultimo:'' } } });
  assert.equal(f[0].llega, '2 chats en el CRM. Último ayer'); assert.equal(f.find(x => x.id === 'facebook').llega, '');
});
test('la pantalla está conectada igual en las dos páginas', () => {
  const [a, b] = ['index.html', 'v2.html'].map(f => readFileSync(new URL('../' + f, import.meta.url), 'utf8')); assert.equal(a, b);
  for (const x of ["id:'agentes'", 'return montaAgentes()', 'css/mesa.css', 'agentes: [']) assert.ok(a.includes(x), x);
});
