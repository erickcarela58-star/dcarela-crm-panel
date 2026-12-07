import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createAvisoSinConexion, esCorteDelServidor, guardaIdentidad, identidadGuardada, olvidaIdentidad } from '../sin-conexion.mjs';

const almacen = () => {
  const datos = new Map();
  return { setItem: (k, v) => datos.set(k, v), getItem: k => datos.get(k) ?? null, removeItem: k => datos.delete(k) };
};
const nodo = () => {
  const n = { hijos: [], clases: new Set(), setAttribute() {}, addEventListener() {}, append: (...h) => n.hijos.push(...h) };
  n.classList = { add: c => n.clases.add(c), remove: c => n.clases.delete(c) };
  n.remove = () => { n.quitado = true; };
  return n;
};

test('la identidad guardada solo vale para la misma cuenta y sucursal', () => {
  const a = almacen();
  guardaIdentidad(a, 'u1', 'dcarela', { rol_efectivo: 'admin' });
  assert.equal(identidadGuardada(a, 'u1', 'dcarela').rol_efectivo, 'admin');
  assert.equal(identidadGuardada(a, 'u2', 'dcarela'), null);
  assert.equal(identidadGuardada(a, 'u1', 'otra'), null);
  olvidaIdentidad(a);
  assert.equal(identidadGuardada(a, 'u1', 'dcarela'), null);
});

test('un rechazo de permisos no se toma por un corte', () => {
  assert.equal(esCorteDelServidor({ ok: false, status: 503 }), true);
  assert.equal(esCorteDelServidor({ ok: false, red: true }), true);
  assert.equal(esCorteDelServidor({ ok: false, status: 403 }), false);
  assert.equal(esCorteDelServidor({ ok: false, status: 401 }), false);
  assert.equal(esCorteDelServidor({ ok: true }), false);
});

test('vuelve solo cuando el servidor contesta', async () => {
  const app = nodo();
  let respuesta = { ok: false, status: 503 }, vueltas = 0;
  const aviso = createAvisoSinConexion({ app, prueba: async () => respuesta, vuelve: () => { vueltas++; },
    cada: 3600000, documento: { createElement: nodo } });
  aviso.muestra();
  assert.ok(app.clases.has('sin-servidor'));
  await aviso.reintenta();
  assert.equal(vueltas, 0);
  respuesta = { ok: true };
  await aviso.reintenta();
  assert.equal(vueltas, 1);
  assert.ok(!app.clases.has('sin-servidor'));
});

test('el arranque abre el panel habitual cuando ya se conoce la cuenta', () => {
  const panel = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(panel, /identidadGuardada\(localStorage, u\.uid, NEGOCIO\)/);
  assert.match(panel, /guardaIdentidad\(localStorage, u\.uid, NEGOCIO, identidad\)/);
});
