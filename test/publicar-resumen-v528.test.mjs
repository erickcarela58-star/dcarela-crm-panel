import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

// v528 (dueño, 9/12/2026): publicar por red desde la Galería y el Planificador, Resumen del Planificador y atajos de Campañas.
const pages = ['index.html', 'v2.html'];
const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const trozo = (source, desde, hasta) => {
  const a = source.indexOf(desde), b = source.indexOf(hasta, a);
  assert.ok(a >= 0 && b > a, desde);
  return source.slice(a, b);
};

function publicador(fuente, respuestas = {}){
  const llamadas = [];
  const ctx = {
    ROL_ACTUAL: 'admin', esc: String, iconoRedV239: () => '', estadoHonestoV239: () => ({ t: '' }),
    llama: async b => { llamadas.push(b); return respuestas[b.action]?.(b) ?? { ok: true }; },
    confirmaAqui: async () => true, avisa: () => {}, tieneBorradorPublicacionV250: () => false,
    avisoPublicacionInmediataV308: () => ['', ''], vistaActual: 'contenido', cargaContenido: () => {}, cualPiezaV575: x => x.id,
    BANCO: { cache: new Map() }, cargaBancoFlyers: () => {}, repintaBanco: () => {}, queueMicrotask: () => {},
  };
  runInNewContext(trozo(fuente, 'const RED_V528', '// ── Planificador · Resumen') + ';globalThis.api={botonesPublicarV528,publicaRedV528,PIEZAS_V528};', ctx);
  return { api: ctx.api, llamadas };
}
const boton = id => ({ dataset: { pub528: id }, disabled: false, querySelector: () => null });

for (const page of pages) {
  test(page + ': publicar una red aprueba solo esa pieza y luego la publica', async () => {
    const { api, llamadas } = publicador(read(page), { contenidoAprueba: b => ({ ok: true, hechas: b.ids }) });
    api.botonesPublicarV528([{ id: 'p-ig', canal: 'instagram', estado: 'propuesta', tiene_imagen: true }, { id: 'p-fb', canal: 'facebook', estado: 'propuesta', tiene_imagen: true }]);
    await api.publicaRedV528(boton('p-ig'));
    assert.deepEqual(llamadas.map(c => c.action), ['contenidoAprueba', 'contenidoPublica']);
    assert.equal(JSON.stringify(llamadas[0].ids), '["p-ig"]');
    assert.notEqual(llamadas[0].todo, true);
    assert.equal(llamadas[1].id, 'p-ig');
  });

  test(page + ': si la aprobación no se confirma, no se intenta publicar', async () => {
    const { api, llamadas } = publicador(read(page), { contenidoAprueba: () => ({ ok: true, hechas: [] }) });
    api.botonesPublicarV528([{ id: 'p-ig', canal: 'instagram', estado: 'propuesta', tiene_imagen: true }]);
    await api.publicaRedV528(boton('p-ig'));
    assert.ok(!llamadas.some(c => c.action === 'contenidoPublica'));
  });

  test(page + ': un flyer frenado por la revisión que se aprobó aquí se puede rechazar', async () => {
    const { api, llamadas } = publicador(read(page), { contenidoAprueba: b => ({ ok: true, hechas: b.ids }), contenidoPublica: () => ({ ok: false, bloqueada_criterio: true, error: 'x' }) });
    api.botonesPublicarV528([{ id: 'p-wa', canal: 'whatsapp_estado', estado: 'propuesta', tiene_imagen: true }]);
    await api.publicaRedV528(boton('p-wa'));
    const rechazo = llamadas.find(c => c.action === 'contenidoRechaza');
    assert.ok(rechazo);
    assert.equal(JSON.stringify(rechazo.ids), '["p-wa"]');
  });

  test(page + ': lo publicado o rechazado no ofrece botón de publicar', () => {
    const { api } = publicador(read(page));
    const html = api.botonesPublicarV528([{ id: 'ya', canal: 'instagram', estado: 'publicada' }, { id: 'no', canal: 'facebook', estado: 'rechazada' }, { id: 'si', canal: 'whatsapp_estado', estado: 'aprobada' }]);
    assert.doesNotMatch(html, /data-pub528="ya"/);
    assert.doesNotMatch(html, /data-pub528="no"/);
    assert.match(html, /data-pub528="si"/);
  });

  test(page + ': cada atajo de Campañas usa opciones que existen en sus filtros', () => {
    const fuente = read(page);
    const ctx = { esc: String };
    runInNewContext(trozo(fuente, 'const ATAJOS_CAMPANA_V528', 'function atajosCampanaHtmlV528') + ';globalThis.A=ATAJOS_CAMPANA_V528;', ctx);
    const etapas = runInNewContext(trozo(fuente, 'const ETAPAS =', 'const ESTADOS =') + ';ETAPAS');
    const opciones = id => [...trozo(fuente, 'id="' + id + '">', '</select>').matchAll(/value="([^"]*)"/g)].map(m => m[1]);
    for (const a of ctx.A) {
      assert.ok(opciones('bcProposito').includes(a.v.bcProposito), a.id);
      assert.ok(opciones('bcModo').includes(a.v.bcModo), a.id);
      assert.ok(opciones('bcLinea').includes(a.v.bcLinea), a.id);
      assert.ok(a.v.bcEtapa === '' || etapas.includes(a.v.bcEtapa), a.id);
    }
  });

  test(page + ': el Resumen marca vacíos solo los días del mes cargado sin publicaciones', () => {
    const ctx = { periodoListaContenido: () => ({ desde: '2026-12-01', hasta: '2026-12-31' }) };
    runInNewContext(trozo(read(page), 'function semanaV528', 'const pluralV528') + ';globalThis.s=semanaV528;', ctx);
    const dias = ctx.s([{ fecha: '2026-12-29' }], '2026-12-28');
    assert.equal(dias.length, 7);
    assert.equal(dias.find(d => d.f === '2026-12-29').vacio, false);
    assert.ok(dias.find(d => d.f === '2026-12-30').vacio);
    const enero = dias.find(d => d.f === '2027-01-02');
    assert.ok(enero.fuera && !enero.vacio);
  });
}
