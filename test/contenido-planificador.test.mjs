import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {creaMiniaturas} from '../contenido-minis.mjs';

const pages = ['index.html', 'v2.html'];
const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const trozo = (source, desde, hasta) => {
  const a = source.indexOf(desde), b = source.indexOf(hasta, a);
  assert.ok(a >= 0 && b > a, desde);
  return source.slice(a, b);
};
const espera = () => new Promise(resolve => setImmediate(resolve));

test('las miniaturas se piden por día al verse, una sola vez, y se conservan al recargar', async () => {
  const pedidos = [], vistos = [];
  let imagenes = [], avisa;
  class Interseccion { constructor(f){avisa=f;} observe(x){if(!vistos.includes(x))vistos.push(x);} unobserve(){} disconnect(){} }
  class Mutacion { observe(){} }
  const minis = creaMiniaturas({Interseccion, Mutacion, pideDia: async dia => { pedidos.push(dia);
    return {ok:true, items:[{id:'a',miniatura:'data:image/jpeg;base64,AA'},{id:'b',miniatura:'data:image/jpeg;base64,BB'}]}; }});
  const servidor = [{id:'a',fecha:'2026-11-14',miniatura:null,miniatura_pendiente:true},{id:'b',fecha:'2026-11-14',miniatura:null,miniatura_pendiente:true},{id:'c',fecha:'2026-11-15',miniatura:null}];
  const items = minis.prepara(servidor, 'uno');
  assert.ok(items[0].miniatura && items[1].miniatura, 'el panel dibuja un hueco con la misma medida');
  assert.equal(items[2].miniatura, null);
  const img = x => ({src:x.miniatura, getAttribute(){return this.src;}});
  imagenes = [img(items[0]), img(items[1])];
  minis.vigila({querySelectorAll: () => imagenes.filter(i => i.src.includes('#mini:'))});
  assert.equal(vistos.length, 2);
  avisa(imagenes.map(target => ({target, isIntersecting:true})));
  await espera(); await espera();
  assert.deepEqual(imagenes.map(i => i.src), ['data:image/jpeg;base64,AA','data:image/jpeg;base64,BB']);
  assert.equal(items[0].miniatura, 'data:image/jpeg;base64,AA');
  assert.deepEqual(new Set(pedidos).size, 1);
  assert.equal(minis.prepara(servidor, 'uno')[1].miniatura, 'data:image/jpeg;base64,BB');
  assert.match(minis.prepara(servidor, 'otra sesión')[1].miniatura, /#mini:/);
});

test('un día que falla no rompe el panel ni se repite solo', async () => {
  let avisa, veces = 0;
  class Interseccion { constructor(f){avisa=f;} observe(){} unobserve(){} disconnect(){} }
  const minis = creaMiniaturas({Interseccion, Mutacion: class { observe(){} }, pideDia: async () => { veces++; throw new Error('sin red'); }});
  const [x] = minis.prepara([{id:'a',fecha:'2026-11-14',miniatura_pendiente:true}], 'uno');
  const target = {getAttribute: () => x.miniatura};
  minis.vigila({querySelectorAll: () => [target]});
  avisa([{target, isIntersecting:true}]);
  await espera(); await espera();
  assert.equal(veces, 1);
});

test('cambiar de mes avisa enseguida que carga y pide la lista sin miniaturas', () => {
  for (const page of pages) {
    const source = read(page);
    const manejador = source.split('\n').find(l => l.includes('if (d.p239mes !== undefined)'));
    assert.match(manejador, /CONT\.items = \[\]; return cargaContenido\(\)/, page);
    const carga = trozo(source, 'async function cargaContenido(){', '\nfunction cambiaTabContenido');
    assert.match(carga, /hasta: periodo\.hasta, sin_miniaturas: true/);
    assert.match(carga, /MINIS_CONTENIDO\.prepara\(/);
  }
});

test('aprobar no promete una publicación automática que hoy no existe', () => {
  for (const page of pages) {
    const source = read(page);
    const aviso = runInNewContext(trozo(source, 'const A_MANO_V524', '\nfunction avisoPublicacionInmediataV308') + '\navisoAprobacionV307');
    for (const canal of ['instagram', 'facebook', 'whatsapp_estado', 'tiktok', 'paquete_grupos', undefined]) {
      assert.match(aviso(canal), /no se publica sola/i, String(canal));
    }
    for (const promesa of ['salen solas', "'Sale sola", "'Sale solo", 'salen a su hora', 'sale a su hora por su red', 'Quedó programada para procesarse']) {
      assert.equal(source.includes(promesa), false, page + ': ' + promesa);
    }
  }
});
