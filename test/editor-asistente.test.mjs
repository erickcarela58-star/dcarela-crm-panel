import test from 'node:test';
import assert from 'node:assert/strict';
import { creaAsistente, camposDe, disenoDe, paraOtraPlantilla, pintaAsistente, IDEAS } from '../editor-asistente.mjs';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]), malo = '<img src=x>';
function monta(guion, { control = [{ estado:'apta', motivos:[] }] } = {}) {
  const pedidos = [], sesion = { pieza:{ id:'ce-1', estilo_id:'p1', foto_id:'f1', texto:'T', titular:{ l1:'A' }, documento_editor:null } }; let f = null, puesta = 'p1', abiertas = 0, n = 0;
  const caja = { className:'', innerHTML:'', setAttribute() {}, addEventListener() {}, closest:() => null }; globalThis.document = { createElement:() => caja };
  const hace = (idReal, v) => { const elements = Object.fromEntries(Object.entries({ texto_muestra_l1:'A', texto_muestra_l2:'', tipografia:'editorial', escala_titulo:'1', foto_id:'f1', pieza_l1:'A', pieza_l2:'', pieza_texto:'T', ...v }).map(([k, x]) => [k, { value:x }]));
    return { elements, __api238:{ idReal, valores:() => Object.fromEntries(Object.entries(elements).map(([k, x]) => [/^(foto_id|pieza_)/.test(k) ? '_' + k : k, x.value])), guardaHistorial() {}, sincroniza() {}, ponFotoPrincipal() {}, ultimaVista:() => '', programaVista() { const a = this; setTimeout(() => { if (f?.__api238 === a) a.alVista({ control_diseno:control[Math.min(n++, control.length - 1)] }, {}, { pendiente:false }); }, 1); } } }; };
  const abre = (id, pieza) => { assert.equal(pieza, 'ce-1'); abiertas++; f = hace(id, { ...sesion.pieza.documento_editor?.personalizacion, foto_id:sesion.pieza.foto_id, pieza_l1:sesion.pieza.titular.l1, pieza_texto:sesion.pieza.texto }); a.monta(f, () => {}); f.__api238.programaVista(0); };
  const a = creaAsistente({ sesion, esc, espera:300, encogeVista:async () => 'QUJD', actual:() => f, abre, ponCampo:(el, v) => { el.value = String(v); }, llama:async c => { pedidos.push(structuredClone(c)); const r = guion.shift(); return typeof r === 'function' ? r() : r; } });
  f = hace(puesta, {}); a.monta(f, () => {});
  return { a, pedidos, caja, sesion, cierra:() => { f = null; }, v:() => f.__api238.valores(), id:() => f.__api238.idReal, abiertas:() => abiertas };
}
const di = (dice, cambios = {}) => ({ ok:true, dice, cambios });

test('cambia, mira cómo quedó y termina; deshacer lo devuelve', async () => {
  const x = monta([di('Letra más grande.', { escala_titulo:1.2, texto_muestra_l1:'B' }), di('Bien.')]), antes = x.v(); await x.a.pide('Letra más grande');
  assert.equal(x.pedidos.length, 2); assert.deepEqual([x.pedidos[0].operation, x.pedidos[0].id, x.pedidos[0].pedido.ronda, x.pedidos[1].pedido.ronda], ['editor_pide', 'planificador:ce-1', 0, 1]);
  assert.equal(x.pedidos[1].pedido.diseno.escala_titulo, '1.2'); assert.equal(x.pedidos[1].pedido.revision.estado, 'apta'); assert.deepEqual([x.v()._pieza_l1, x.v().texto_muestra_l1], ['B', 'B']);
  assert.equal(x.a.estado.dice, 'Letra más grande.'); assert.equal(x.a.estado.reparos, ''); await x.a.deshace(); assert.deepEqual(x.v(), antes); assert.equal(x.a.estado.previos.length, 0);
});
test('si el motor pone reparos corrige, y si no lo logra lo dice', async () => {
  const mal = { estado:'bloqueada', motivos:['Texto sobre la persona'] }, x = monta([di('a', { escala_titulo:1.6 }), di('b', { escala_titulo:1.4 }), di('c', { escala_titulo:1.3 })], { control:[mal] }); await x.a.pide('Más grande');
  assert.equal(x.pedidos.length, 3, 'nunca más de tres'); assert.deepEqual(x.pedidos[1].pedido.revision, mal); assert.match(x.caja.innerHTML, /reparos: Texto sobre la persona/);
});
test('otra plantilla conserva foto y textos, y deshacer vuelve a la anterior', async () => {
  const x = monta([di('Otra.', { plantilla:'p2', foto_id:'f2', tipografia:'inter' }), di('Bien.')]); await x.a.pide('Otra plantilla');
  assert.equal(x.id(), 'p2'); assert.deepEqual([x.v()._foto_id, x.v()._pieza_texto, x.v().tipografia], ['f2', 'T', 'inter']); await x.a.deshace(); assert.equal(x.id(), 'p1'); assert.deepEqual([x.v()._foto_id, x.v().tipografia], ['f1', 'editorial']);
});
test('sin respuesta, detenido o cerrado: no deja nada a medias ni sigue pidiendo', async () => {
  let x = monta([{ ok:false, error:'Tope' }]); const antes = x.v(); await x.a.pide('x'); assert.deepEqual(x.v(), antes); assert.equal(x.a.estado.mal, true); assert.equal(x.a.estado.antes, null); assert.equal(x.a.estado.haciendo, '');
  x = monta([di('Listo.', { escala_titulo:1.1 }), { ok:false, error:'caído' }]); await x.a.pide('x'); assert.equal(x.a.estado.dice, 'Listo.'); assert.ok(x.a.estado.antes);
  x = monta([() => { x.cierra(); return di('a', { escala_titulo:1.1 }); }]); await x.a.pide('x'); assert.equal(x.pedidos.length, 1);
  x = monta([di('a')]); await x.a.pide('  '); assert.equal(x.pedidos.length, 0);
});
test('solo viajan los controles conocidos y nada se pinta sin escapar', () => {
  assert.deepEqual(camposDe({ texto_muestra_l1:'B', foto_id:'f', publicacion:'P', plantilla:'x', raro:1 }), { texto_muestra_l1:'B', pieza_l1:'B', foto_id:'f', pieza_texto:'P' });
  assert.deepEqual(disenoDe('p', { tipografia:'inter', textos_libres_json:'x', _pieza_id:'a', _pieza_texto:'P' }), { plantilla:'p', tipografia:'inter', publicacion:'P' });
  assert.equal(paraOtraPlantilla({ foto_id:'f' }, 'p2', { acento:'#fff', cta_texto:'Hola', preservar_foto:true }).documento_editor.personalizacion.acento, undefined);
  assert.doesNotMatch(pintaAsistente({ dice:malo, reparos:malo, antes:{} }, esc) + pintaAsistente({ haciendo:malo }, esc), /<img/); assert.equal(pintaAsistente({}, esc).match(/data-eia-idea/g).length, IDEAS.length);
});
