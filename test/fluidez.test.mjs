import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { actualizaLista, olvidaLista, mismasFilas, memoriaReciente, juntaAvisos, cuandoEnLista, rotuloDia } from '../panel-fluidez.mjs';

// DOM mínimo: cada pieza es «<i>texto</i>».
class Nodo {
  constructor(doc, html = '') { Object.assign(this, { ownerDocument: doc, html, childNodes: [], parentNode: null }); }
  get firstChild() { return this.childNodes[0] || null; }
  get nextSibling() { const l = this.parentNode.childNodes; return l[l.indexOf(this) + 1] || null; }
  remove() { const l = this.parentNode.childNodes; l.splice(l.indexOf(this), 1); this.parentNode = null; if (this.ownerDocument.activeElement === this) this.ownerDocument.activeElement = null; }
  insertBefore(n, ref) { if (n.parentNode) n.remove(); this.childNodes.splice(ref ? this.childNodes.indexOf(ref) : this.childNodes.length, 0, n); n.parentNode = this; }
  contains(n) { return n === this || this.childNodes.some(h => h.contains(n)); }
  querySelectorAll() { return []; }
  focus() { this.ownerDocument.activeElement = this; }
}
const pagina = () => {
  const doc = { activeElement: null, createElement: () => ({ content: {}, set innerHTML(v) { this.content.children = (v.match(/<i>.*?<\/i>/g) || []).map(h => new Nodo(doc, h)); } }) };
  return new Nodo(doc);
};
const piezas = (...l) => l.map(x => { const [clave, texto = clave] = x.split(':'); return { clave, html: `<i>${texto}</i>` }; });
const ve = cont => cont.childNodes.map(n => n.html.slice(3, -4)).join(' ');

test('la lista solo rehace lo que cambió y conserva los demás elementos', () => {
  const cont = pagina();
  assert.equal(actualizaLista(cont, piezas('a', 'b', 'c')), 3);
  const [a, b, c] = cont.childNodes;
  assert.equal(actualizaLista(cont, piezas('a', 'b', 'c')), 0);
  assert.equal(actualizaLista(cont, piezas('c', 'a', 'b:nuevo', 'd')), 2);
  assert.equal(ve(cont), 'c a nuevo d');
  assert.equal(cont.childNodes[0], c); assert.equal(cont.childNodes[1], a); assert.notEqual(cont.childNodes[2], b);
  actualizaLista(cont, piezas('d')); assert.equal(ve(cont), 'd');
});
test('quita lo que otro código dejó dentro, admite claves repetidas y se puede olvidar', () => {
  const cont = pagina(); cont.insertBefore(new Nodo(cont.ownerDocument, '<i>Reconectando</i>'), null);
  actualizaLista(cont, piezas('x:1', 'x:2')); assert.equal(ve(cont), '1 2');
  olvidaLista(cont); assert.equal(actualizaLista(cont, piezas('x:1', 'x:2')), 2); assert.equal(ve(cont), '1 2');
  assert.throws(() => actualizaLista(cont, [{ clave: 'm', html: '<i>1</i><i>2</i>' }]), /un solo elemento/);
});
test('un globo en uso no se toca y después se pone al día', () => {
  const cont = pagina(); actualizaLista(cont, piezas('a:1')); const nodo = cont.firstChild;
  actualizaLista(cont, piezas('a:2', 'b'), { conserva: n => n === nodo }); assert.equal(cont.firstChild, nodo); assert.equal(ve(cont), '1 b');
  actualizaLista(cont, piezas('a:2', 'b')); assert.equal(ve(cont), '2 b');
});
test('el foco sigue en su fila aunque la fila se rehaga o cambie de sitio', () => {
  const cont = pagina(), doc = cont.ownerDocument; actualizaLista(cont, piezas('a', 'b')); cont.childNodes[1].focus();
  actualizaLista(cont, piezas('b:leído', 'a')); assert.equal(doc.activeElement, cont.firstChild);
});
test('dos bandejas iguales se reconocen campo a campo', () => {
  const fila = { _id: '1', unread: 0, tags: ['xv'], m: { a: 1 } };
  assert.equal(mismasFilas([fila], [structuredClone(fila)]), true);
  for (const otra of [{ ...fila, unread: 1 }, { ...fila, tags: [] }, { ...fila, nuevo: undefined }, { _id: '1' }]) assert.equal(mismasFilas([fila], [otra]), false);
  assert.equal(mismasFilas([{ a: null }], [{ a: {} }]), false); assert.equal(mismasFilas([fila], []), false);
});
test('la memoria de chats suelta el más viejo y se vacía al salir', () => {
  const m = memoriaReciente(2); m.guarda('a', 1); m.guarda('b', 2); assert.equal(m.lee('a'), 1); m.guarda('c', 3);
  assert.equal(m.tiene('b'), false); assert.equal(m.lee('a'), 1); m.vacia(); assert.equal(m.lee('a'), undefined);
});
test('varios avisos seguidos se dibujan una vez, con el último dato', () => {
  const vistos = []; let corre = null;
  const pide = juntaAvisos(v => vistos.push(v), 60, { espera: f => { corre = f; return 1; }, suelta: () => { corre = null; } });
  pide(1); pide(2); pide(3); corre(); assert.deepEqual(vistos, [3]);
  pide(4); pide.cancela(); assert.equal(corre, null);
});
test('las fechas se dicen como en WhatsApp', () => {
  const hoy = new Date(2026, 11, 7, 10), d = (dia, h = 9) => new Date(2026, 11, dia, h);
  assert.equal(rotuloDia(d(7), hoy), 'Hoy'); assert.equal(rotuloDia(d(6, 23), hoy), 'Ayer'); assert.equal(rotuloDia(d(4), hoy), 'Viernes');
  assert.match(rotuloDia(new Date(2025, 4, 2), hoy), /2025/); assert.equal(cuandoEnLista(d(6), hoy), 'ayer'); assert.equal(cuandoEnLista(d(4), hoy), 'viernes');
  assert.match(cuandoEnLista(d(7), hoy), /9:00|09:00/);
});
test('el panel usa estas piezas y olvida chats y borradores al cerrar sesión', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /MSGS_RECIENTES\.vacia\(\); BORRADORES\.olvida\(\);/);
  assert.equal(/cont\.dataset\.firma/.test(html), false);
});
