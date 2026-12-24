import test from 'node:test';
import assert from 'node:assert/strict';
import { filtraCombos, gruposDeCombos, textoDeVarios, creaFlyers } from '../combos-chat.mjs';

const c = (id, grupo, nombre, precio, items = []) => ({ id, grupo, catLabel: grupo === 'xv' ? 'XV años' : 'Cumpleaños', nombre, precio, ref: id, items });
const filas = [c('a', 'xv', 'Reina', 'RD$12,500', ['Álbum']), c('b', 'cumpleanos', 'Pequeña Estrella', 'RD$3,500')];

test('busca por varias palabras, sin tildes y por precio sin signos', () => {
  const ids = o => filtraCombos(filas, o).map(x => x.id);
  assert.deepEqual(ids({}), ['a', 'b']);
  assert.deepEqual(ids({ busca: 'pequena cumple' }), ['b']);
  assert.deepEqual(ids({ busca: '12500' }), ['a']);
  assert.deepEqual(ids({ busca: 'album' }), ['a']);
  assert.deepEqual(ids({ cat: 'xv', busca: 'estrella' }), []);
  assert.deepEqual(gruposDeCombos(filas, [{ cat: 'xv', label: 'XV' }, { cat: 'bodas', label: 'Bodas' }]).map(g => [g.cat, g.n]), [['xv', 1], ['cumpleanos', 1], ['bodas', 0]]);
});

test('el texto de varios combos los nombra una sola vez con su precio', () => {
  const t = textoDeVarios(filas);
  assert.match(t, /• Reina — RD\$12,500\n• Pequeña Estrella — RD\$3,500/);
  assert.doesNotMatch(t, /https?:/);
  assert.match(t, /^Le comparto/); assert.doesNotMatch(t, /\b(?:te|tu|dime)\b/i);
});

test('los flyers se piden de pocos en pocos, una vez cada uno, y un fallo se puede reintentar', async () => {
  let activos = 0, maximo = 0; const pedidos = []; let falla = true;
  const f = creaFlyers(async x => {
    pedidos.push(x.id); maximo = Math.max(maximo, ++activos);
    await new Promise(r => setTimeout(r, 2)); activos--;
    if (x.id === 'mal' && falla) throw new Error('corte');
    return x.id;
  }, { aLaVez: 2 });
  const muchos = [1, 2, 3, 4].map(n => c('f' + n, 'xv', 'x', '1'));
  const ya = muchos.map(x => f(x));
  f(muchos[3], { urgente: true });
  assert.deepEqual(await Promise.all(ya), ['f1', 'f2', 'f3', 'f4']);
  assert.equal(maximo, 2);
  assert.deepEqual(pedidos, ['f1', 'f2', 'f4', 'f3']);
  await f({ ...muchos[0], precio: '2' });
  assert.equal(pedidos.length, 5, 'otro precio pide otra imagen');
  const mal = c('mal', 'xv', 'x', '1');
  await assert.rejects(f(mal)); falla = false;
  assert.equal(await f(mal), 'mal');
});
