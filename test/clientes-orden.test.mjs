// Clientes: orden de la pantalla, plegado de cobros, y que lo agregado al chat se vea en pantalla estrecha. Sin red ni datos reales.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const funcion = nombre => { const i = html.indexOf(nombre); assert.ok(i >= 0, nombre); return html.slice(i, html.indexOf('\n}\n', i) + 3); };

test('la ficha se cierra al agregar solo cuando tapa el chat', () => {
  for (const [ancho, cierra] of [[390, true], [1080, true], [1081, false], [1440, false]]) {
    const ficha = { style: { display: 'block' }, quitada: false, classList: { remove() { ficha.quitada = true; } } };
    const c = vm.createContext({ window: { innerWidth: ancho }, $: () => ficha });
    vm.runInContext(funcion('function dejaVerLoAgregado(){') + 'dejaVerLoAgregado()', c);
    assert.equal(ficha.style.display === 'none' && ficha.quitada, cierra, String(ancho));
  }
});

test('combos, vestidos y PDF dejan ver lo agregado', () => {
  for (const n of ['function agregaCombosAlChat(', 'async function adjuntaVestidos(', 'async function adjuntaPdfCombos(']) assert.match(funcion(n), /dejaVerLoAgregado\(\)/, n);
});

test('Clientes: primero la deuda, el buscador y la lista; cobros y ventas sin cliente al final', () => {
  const f = funcion('function montaClientesCaja(){');
  const orden = ['ccKpis', 'ccBusca', 'ccOrden', 'ccCobrar', 'ccChips', 'ccLista', 'ccAuto', 'ccSueltas'].map(id => f.indexOf('id="' + id + '"'));
  assert.ok(orden.every(n => n >= 0)); assert.deepEqual(orden, [...orden].sort((a, b) => a - b));
});

test('el plegado de cobros conserva solo su propio estado', async () => {
  for (const [exterior, interior] of [[false, true], [true, false]]) {
    const caja = { innerHTML: '', querySelector: s => (s === '.cc-cobros[open]' ? exterior : interior) ? {} : null };
    const c = vm.createContext({ $: () => caja, llama: async () => ({ ok: true, activo: false, filas: [], reglas: { max: 3, dias_entre: 7, dias_ventana: 120 } }), esc: String, pesos: String, CRM_WEB_RECUPERADO: false, ROL_ACTUAL: 'admin', CC_AUTO_MOTIVOS: {} });
    vm.runInContext(funcion('async function ccAutoVista('), c); await c.ccAutoVista(false);
    assert.equal(/cc-cobros" open/.test(caja.innerHTML), exterior); assert.match(caja.innerHTML, /data-ccauto-activo="1"/);
  }
});
