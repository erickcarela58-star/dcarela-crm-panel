// «Por aprobar»: fotos enviadas a clientes que esperan una decisión antes de salir en la web. Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { esPasoConfirmado, desconocePasos } from '../sesion-pasos-view.mjs';

const lee = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const html = lee('index.html');
const corta = (desde, hasta) => { const i = html.indexOf(desde), j = html.indexOf(hasta, i); assert.ok(i > 0 && j > i, desde); return html.slice(i, j); };
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
const mini = 'data:image/jpeg;base64,AAAA', id = n => 'pf-' + String(n).repeat(24);

// Un cuadro con lo que marcó la persona: solo existen las preguntas que se pintaron.
function cuadro(cuerpo, marcado = {}){
  const caja = n => ({ checked: !!marcado[n], fila: { hidden: false }, hidden: false, closest(){ return this.fila; } }), k = {};
  for (const n of ['permite', 'tutor', 'publica', 'preguntas']) if (cuerpo.includes('data-' + n)) k[n] = caja(n);
  return { k, querySelector: s => s.startsWith('[data-') ? k[s.slice(6, -1)] || null : cuerpo.includes('name="pmMenor"') && marcado.menor ? { value: marcado.menor } : null };
}
const permisos = corta('function preguntasPermiso(', '// El permiso confirmado al publicar');

function monta(respuestas, marcas = []){
  const pedidos = [], avisos = [], galeria = [], cuadros = [];
  const cuadroAqui = async (t, cuerpo, si, lee) => { cuadros.push(cuerpo); const m = marcas.shift(); return m ? lee(cuadro(cuerpo, m)) : null; };
  const caja = { hidden: true, innerHTML: '', onclick: null };
  const $ = k => k === 'pfPorAprobar' ? caja : null;
  const llama = async b => { pedidos.push(b); return respuestas.shift() ?? { ok: true, por_aprobar: [], total: 0 }; };
  const f = new Function('$', 'llama', 'esc', 'avisa', 'miniaturaMensaje', 'CONT', 'CONT_CATEGORIAS', 'pfPintaGaleria', 'cuadroAqui', permisos + corta('async function pfCambia(', 'async function pfPintaGaleria(){') + 'return pfPintaPorAprobar;')(
    $, llama, esc, (...a) => avisos.push(a), m => /^data:image\/jpeg/.test(m.media_thumb_b64 || '') ? m.media_thumb_b64 : '', {}, [['infantil', 'Infantil'], ['xv', 'Quinceañeras']], () => galeria.push(1), cuadroAqui);
  const toca = (accion, categoria) => {
    const b = { dataset: { pfAuto: accion }, disabled: false }, figura = { dataset: { id: id(1) }, querySelector: () => ({ value: categoria }), querySelectorAll: () => [b] };
    b.closest = s => s === '[data-pf-auto]' ? b : figura;
    return caja.onclick({ target: b }).then(() => b);
  };
  return { pinta: f, cuadros, caja, pedidos, avisos, galeria, toca };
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

test('si falta el permiso pregunta solo lo que falta, sin nada contestado, y lo envía con la foto', async () => {
  const uno = { ok: true, total: 1, por_aprobar: [{ id: id(1), categoria: 'xv', miniatura: mini }] }, falta = (...f) => ({ ok: false, status: 409, code: 'falta_permiso', detail: f, error: 'Falta confirmar el permiso del cliente.' });
  const v = monta([uno, falta('permiso', 'menor'), { ok: true }], [{ permite: true, menor: 'no' }]); await v.pinta(); await v.toca('publicada', 'cumpleanos');
  assert.deepEqual(v.pedidos[2], { action: 'portfolio', operation: 'visibility', id: id(1), estado: 'publicada', categoria: 'cumpleanos', permiso: true, menor: false });
  assert.match(v.cuadros[0], /El cliente dio permiso/); assert.match(v.cuadros[0], /¿Sale un menor de edad\?/); assert.doesNotMatch(v.cuadros[0], /checked/);
  const x = monta([uno, falta('permiso', 'tutor'), { ok: true }], [{ permite: true, tutor: true }]); await x.pinta(); await x.toca('publicada', 'xv');
  assert.equal(x.pedidos[2].tutor, true); assert.equal('menor' in x.pedidos[2], false); assert.doesNotMatch(x.cuadros[0], /pmMenor/);
  // Cerrar el cuadro no publica ni muestra un error.
  const c = monta([uno, falta('permiso', 'menor')]); await c.pinta(); assert.equal((await c.toca('publicada', 'xv')).disabled, false); assert.equal(c.pedidos.length, 2); assert.equal(c.avisos.length, 0);
  // «Mostrar» y «Usar en redes» en la galería van por el mismo camino.
  assert.match(html, /await pfCambia\(b\.dataset\.pfVer, \{ estado:b\.dataset\.estado \}\)/); assert.match(html, /'solo_web' : 'para_redes'/);
});

test('cada respuesta del permiso cuenta solo si se dio', () => {
  const { leePermiso, preguntasPermiso } = new Function(permisos + 'return { leePermiso, preguntasPermiso };')();
  const lee = (falta, marcado) => leePermiso(cuadro(preguntasPermiso(falta), marcado), falta);
  assert.equal(lee(['menor'], {}), null, 'sin contestar no se guarda');
  assert.deepEqual(lee(['menor'], { menor: 'no' }), { menor: false }); assert.equal(lee(['menor'], { menor: 'si' }), null);
  assert.deepEqual(lee(['menor'], { menor: 'si', tutor: true }), { menor: true, tutor: true });
  assert.equal(lee(['permiso', 'menor'], { menor: 'no' }), null);
  const m = cuadro(preguntasPermiso(['menor']), { menor: 'no', tutor: true }); leePermiso(m, ['menor']); assert.equal(m.k.tutor.fila.hidden, true); assert.equal(m.k.tutor.checked, false);
});

test('«Estado y redes» no cambia un «no» de la ficha y pregunta lo que falte del menor', () => {
  const { permisoDeSesion, leePermisoDeFoto, preguntasPermiso } = new Function(permisos + corta('function leePermisoDeFoto(', 'async function publicaFotosDelChat(') + 'return { permisoDeSesion, leePermisoDeFoto, preguntasPermiso };')();
  const lee = (entrega, marcado) => { const f = permisoDeSesion(entrega); return leePermisoDeFoto(cuadro('data-publica' + (f.falta.length ? 'data-preguntas' + preguntasPermiso(f.falta) : ''), marcado), f); };
  const p = (publicar, menor = null, tutor = null) => ({ permiso: { publicar, menor, tutor } }), si = { publica: true };
  assert.equal(lee(p(true, false), {}), null, 'hay que marcar el permiso de estas fotos');
  assert.deepEqual(lee(p(true, false), si), { anota: false }); assert.deepEqual(lee(p(true, true, true), si), { anota: false });
  for (const e of [undefined, p(null), p(true), p(true, false, false)]) {
    assert.equal(lee(e, si), null, 'falta decir si sale un menor');
    assert.deepEqual(lee(e, { ...si, menor: 'no' }), { menor: false, anota: true });
  }
  assert.equal(lee(p(true, true, false), si), null); assert.deepEqual(lee(p(true, true, false), { ...si, tutor: true }), { menor: true, tutor: true, anota: true });
  // Un «no» de esta sesión o de otra: vale para estas fotos y nunca se guarda como «sí».
  for (const e of [p(false, false, false), { ...p(null), anteriores: [p(false)] }, { ...p(true, false), anteriores: [p(false)] }]) {
    assert.equal(permisoDeSesion(e).no, true); assert.equal(lee(e, { ...si, menor: 'no' }).anota, false);
  }
});

test('lo confirmado en «Estado y redes» queda en la ficha solo con lo contestado', async () => {
  const arma = respuesta => {
    const pedidos = [], avisos = [], puestos = [];
    const f = new Function('llama', 'avisa', 'ponSesion', 'repintaSesion', 'esPasoConfirmado', 'desconocePasos', corta('async function anotaPermiso(', '\nfunction pidePermiso(c){') + 'return anotaPermiso;')(
      async b => { pedidos.push(b); return respuesta; }, (...a) => avisos.push(a), (c, r) => puestos.push(r), () => {}, esPasoConfirmado, desconocePasos);
    return { f, pedidos, avisos, puestos };
  };
  const bien = arma({ ok: true, entrega: { permiso: { publicar: true } } });
  await bien.f({ id: 'c1' }, { menor: true, tutor: true, anota: true }); await bien.f({ id: 'c1' }, { menor: false, anota: true });
  assert.deepEqual(bien.pedidos.map(b => b.valor), [{ publicar: true, menor: true, tutor: true }, { publicar: true, menor: false }]);
  assert.equal(bien.pedidos[0].paso, 'permiso'); assert.equal(bien.puestos.length, 2); assert.equal(bien.avisos.length, 0);
  const sin = arma({ ok: false, status: 409, error: 'Marque primero la sesión como realizada.' });
  await sin.f({ id: 'c1' }, { menor: false });
  assert.match(sin.avisos[0].join(' '), /no quedó en la ficha.*Marque primero/i);
  assert.match(html, /if \(r\.anota\) void anotaPermiso\(chat, r\)/);
});

test('las dos páginas siguen iguales', () => assert.equal(lee('v2.html'), html));
