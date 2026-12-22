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

test('sin reloj propio: avisa sin preguntar y se quita con la primera respuesta buena', async () => {
  const app = nodo();
  let preguntas = 0, vueltas = 0;
  const aviso = createAvisoSinConexion({ app, prueba: async () => { preguntas++; return { ok: true }; }, vuelve: () => { vueltas++; }, cada: 1, documento: { createElement: nodo } });
  aviso.muestra({ sondea: false });
  await new Promise(ok => setTimeout(ok, 20));
  assert.equal(preguntas, 0);
  assert.equal(aviso.pasivo(), true);
  aviso.oculta();
  assert.equal(aviso.activo(), false); assert.equal(aviso.pasivo(), false); assert.equal(vueltas, 0);
  aviso.muestra(); assert.equal(aviso.pasivo(), false); aviso.oculta();
});

test('las lecturas de siempre dicen si el servidor está encendido, apagado o es la copia', async () => {
  const antes = { fetch: globalThis.fetch, localStorage: globalThis.localStorage, dispatchEvent: globalThis.dispatchEvent }, vistos = [];
  globalThis.localStorage = { ...almacen() };
  globalThis.dispatchEvent = ev => { vistos.push(ev.type); return true; };
  try {
    const { rawApi } = await import('../nube-sdk/core.mjs?prueba=apagado');
    const con = (cuerpo, status, headers) => { globalThis.fetch = async () => Response.json(cuerpo, { status, headers }); };
    con({ ok: true }, 200); await rawApi('/x', {});
    con({ ok: true }, 200, { 'X-Dcarela-Source': 'crm-copy' }); await rawApi('/x', {});
    con({ error: 'local_server_unavailable' }, 503); await rawApi('/x', {}).catch(() => {});
    con({ error: 'local_server_busy' }, 503); await rawApi('/x', {}).catch(() => {});
    con({ error: 'migration_in_progress' }, 503); await rawApi('/x', {}).catch(() => {});
    assert.deepEqual(vistos, ['dcarela-servidor-vivo', 'dcarela-copia-crm', 'dcarela-servidor-apagado'], 'ocupado no es apagado');
  } finally { Object.assign(globalThis, antes); }
});
