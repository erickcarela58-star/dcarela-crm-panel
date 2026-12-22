// «Por aprobar»: fotos enviadas a clientes que esperan una decisión antes de salir en la web. Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { permisoAnotado, avisoDePermiso } from '../estados-publica.mjs';
import { esPasoConfirmado, desconocePasos } from '../sesion-pasos-view.mjs';

const lee = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const html = lee('index.html');
const corta = (desde, hasta) => { const i = html.indexOf(desde), j = html.indexOf(hasta, i); assert.ok(i > 0 && j > i, desde); return html.slice(i, j); };
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
const mini = 'data:image/jpeg;base64,AAAA', id = n => 'pf-' + String(n).repeat(24);

function monta(respuestas){
  const pedidos = [], avisos = [], galeria = [];
  const caja = { hidden: true, innerHTML: '', onclick: null };
  const $ = k => k === 'pfPorAprobar' ? caja : null;
  const llama = async b => { pedidos.push(b); return respuestas.shift() ?? { ok: true, por_aprobar: [], total: 0 }; };
  const f = new Function('$', 'llama', 'esc', 'avisa', 'miniaturaMensaje', 'CONT', 'CONT_CATEGORIAS', 'pfPintaGaleria', corta('async function pfPintaPorAprobar(){', 'async function pfPintaGaleria(){') + 'return pfPintaPorAprobar;')(
    $, llama, esc, (...a) => avisos.push(a), m => /^data:image\/jpeg/.test(m.media_thumb_b64 || '') ? m.media_thumb_b64 : '', {}, [['infantil', 'Infantil'], ['xv', 'Quinceañeras']], () => galeria.push(1));
  const toca = (accion, categoria) => {
    const b = { dataset: { pfAuto: accion }, disabled: false }, figura = { dataset: { id: id(1) }, querySelector: () => ({ value: categoria }), querySelectorAll: () => [b] };
    b.closest = s => s === '[data-pf-auto]' ? b : figura;
    return caja.onclick({ target: b }).then(() => b);
  };
  return { pinta: f, caja, pedidos, avisos, galeria, toca };
}

test('muestra contador, motivo y categoría ya elegida; sin categoría obliga a escoger', async () => {
  const v = monta([{ ok: true, total: 72, por_aprobar: [{ id: id(1), categoria: 'xv', motivo: 'Falta el permiso del cliente.', miniatura: mini }, { id: id(2), categoria: null, motivo: '<b>x</b>', miniatura: 'javascript:1' }] }]);
  await v.pinta();
  assert.deepEqual(v.pedidos, [{ action: 'portfolio', operation: 'list', estado: 'por_aprobar' }]);
  assert.equal(v.caja.hidden, false);
  assert.match(v.caja.innerHTML, /Por aprobar \(72\)/); assert.match(v.caja.innerHTML, /value="xv" selected/);
  assert.match(v.caja.innerHTML, /Falta el permiso del cliente\./); assert.match(v.caja.innerHTML, /Elija la categoría/);
  assert.doesNotMatch(v.caja.innerHTML, /javascript:|<b>x/);
});

test('sin pendientes, con error o con un servidor anterior no aparece nada', async () => {
  // El servidor de antes ignora `estado` y devuelve la galería: no se confunde con lo pendiente.
  for (const r of [{ ok: true, total: 0, por_aprobar: [] }, { ok: false, error: 'x' }, { ok: true, items: [{ id: id(1) }], conteo: {} }]) {
    const v = monta([r]); await v.pinta(); assert.equal(v.caja.hidden, true); assert.equal(v.caja.innerHTML, '');
  }
});

test('un toque publica o descarta', async () => {
  const uno = { ok: true, total: 1, por_aprobar: [{ id: id(1), categoria: 'xv', miniatura: mini }] };
  const v = monta([uno, { ok: true }]); await v.pinta(); await v.toca('publicada', 'infantil');
  assert.deepEqual(v.pedidos[1], { action: 'portfolio', operation: 'visibility', id: id(1), estado: 'publicada', categoria: 'infantil' });
  assert.equal(v.galeria.length, 1); assert.equal(v.pedidos.length, 3, 'se vuelve a leer la lista');
  const d = monta([uno, { ok: true }]); await d.pinta(); await d.toca('descartada', '');
  assert.deepEqual(d.pedidos[1], { action: 'portfolio', operation: 'visibility', id: id(1), estado: 'descartada' });
  const s = monta([uno]); await s.pinta(); await s.toca('publicada', '');
  assert.equal(s.pedidos.length, 1); assert.match(s.avisos[0][0], /categoría/i);
  const e = monta([uno, { ok: false, error: 'El cliente no permitió publicar sus fotos.' }]); await e.pinta();
  assert.equal((await e.toca('publicada', 'xv')).disabled, false); assert.match(e.avisos[0][1], /no permitió/);
});

test('el permiso marcado en «Estado y redes» queda en la ficha y sirve para el portafolio', async () => {
  const arma = respuesta => {
    const pedidos = [], avisos = [], puestos = [];
    const f = new Function('llama', 'avisa', 'ponSesion', 'repintaSesion', 'esPasoConfirmado', 'desconocePasos', corta('async function anotaPermiso(', '\nfunction pidePermiso(c){') + 'return anotaPermiso;')(
      async b => { pedidos.push(b); return respuesta; }, (...a) => avisos.push(a), (c, r) => puestos.push(r), () => {}, esPasoConfirmado, desconocePasos);
    return { f, pedidos, avisos, puestos };
  };
  const bien = arma({ ok: true, entrega: { permiso: { publicar: true } } });
  await bien.f({ id: 'c1' }, { menor: true, tutor: true });
  assert.deepEqual(bien.pedidos, [{ action: 'sesionPaso', conversation_id: 'c1', paso: 'permiso', valor: { publicar: true, menor: true, tutor: true } }]);
  assert.equal(bien.puestos.length, 1); assert.equal(bien.avisos.length, 0);
  const sin = arma({ ok: false, status: 409, error: 'Marque primero la sesión como realizada.' });
  await sin.f({ id: 'c1' }, { menor: false, tutor: false });
  assert.match(sin.avisos[0].join(' '), /no quedó en la ficha.*Marque primero/i);
  assert.match(html, /void anotaPermiso\(chat, r\)/);
});

test('con un menor no se puede seguir sin su tutor, y solo se pregunta si aún no consta', () => {
  const lee = new Function(corta('function leePermisoDeFoto(', 'async function publicaFotosDelChat(') + 'return leePermisoDeFoto;')();
  const cuadro = (permite, menor, tutor, pregunta = true) => {
    const c = v => ({ checked: v, fila: { hidden: false }, closest(){ return this.fila; } }), k = { permite: c(permite), menor: c(menor), tutor: c(tutor) };
    return { k, m: { querySelector: s => { const n = s.slice(6, -1); return n === 'permite' ? k.permite : pregunta ? k[n] || null : null; } } };
  };
  assert.equal(lee(cuadro(false, false, false).m), null);
  assert.deepEqual(lee(cuadro(true, false, false).m), { anota: true, menor: false, tutor: false });
  assert.equal(lee(cuadro(true, true, false).m), null);
  assert.deepEqual(lee(cuadro(true, true, true).m), { anota: true, menor: true, tutor: true });
  assert.deepEqual(lee(cuadro(true, false, false, false).m), { anota: false });
  const o = cuadro(false, false, false); lee(o.m); assert.equal(o.k.menor.fila.hidden, true); assert.equal(o.k.tutor.fila.hidden, true);
  assert.equal(avisoDePermiso(permisoAnotado({ permiso: { publicar: true, menor: false } })), '');
});

test('las dos páginas siguen iguales', () => assert.equal(lee('v2.html'), html));
