import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const trozo = re => {
  const hallado = html.match(re);
  assert.ok(hallado, 'no se encontró en el panel: ' + re);
  return hallado[0];
};
const AsyncFunction = (async () => {}).constructor;

// «Guardar como» de verdad, con el navegador simulado.
function descarga(showSaveFilePicker) {
  const clics = [];
  const fuente = trozo(/async function descargaComoArchivo\(blob, nombre\)\{[\s\S]*?\n}\n/);
  const fn = new Function('window', 'URL', 'document', 'setTimeout', fuente + 'return descargaComoArchivo;')(
    showSaveFilePicker ? { showSaveFilePicker } : {},
    { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
    { createElement: () => ({ click: () => clics.push(1), remove() {} }), body: { appendChild() {} } },
    () => 0);
  return { fn, clics };
}
const falla = nombre => async () => { throw Object.assign(new Error(nombre), { name: nombre }); };

test('cancelar «Guardar como» devuelve false y no baja nada', async () => {
  const { fn, clics } = descarga(falla('AbortError'));
  assert.equal(await fn(new Blob(['a']), 'a.jpg'), false);
  assert.equal(clics.length, 0);
});

test('guardar, o bajar a Descargas, devuelve true', async () => {
  const conVentana = descarga(async () => ({ createWritable: async () => ({ write: async () => {}, close: async () => {} }) }));
  assert.equal(await conVentana.fn(new Blob(['a']), 'a.jpg'), true);
  const sinVentana = descarga(null);
  assert.equal(await sinVentana.fn(new Blob(['a']), 'a.jpg'), true);
  const ventanaBloqueada = descarga(falla('SecurityError'));
  assert.equal(await ventanaBloqueada.fn(new Blob(['a']), 'a.jpg'), true);
  assert.equal(sinVentana.clics.length + ventanaBloqueada.clics.length, 2);
});

// La descarga de la selección de mensajes, con la red y la ventana simuladas.
async function bajaSeleccion({ guarda, cuantos = 3, sonFotos = false }) {
  const cuerpo = trozo(/if\(descargandoSeleccion\|\|!a\.conArchivo\.length\)return;[\s\S]*?\n    return;\n/);
  const avisos = [], estado = { salio: false, sueltas: [] };
  let n = 0;
  const a ={ conArchivo: Array.from({ length: cuantos }, (_, i) => ({ id: 'm' + i })) };
  const stubs = {
    a, descargandoSeleccion: false, DESCARGA_TOPE_ARCHIVOS: 100, DESCARGAS_A_LA_VEZ: 5, sel: 'chat',
    avisa: (...t) => avisos.push(t.join(' | ')),
    pintaBarraSeleccion() {},
    porTandas: (lista, n, tarea) => Promise.all(lista.map(tarea)),
    esBajoDemanda: () => false, adjuntoDe: () => ({ url: 'u' }), urlDeMedio: async () => 'u', pideMedioCompleto: async () => 'u',
    fetch: async () => ({ ok: true, blob: async () => new Blob(['abc'], { type: 'image/jpeg' }) }),
    mimeBase: t => t, mimeDeBytes: () => '', nombreDeDescarga: () => 'foto.jpg', fechaDeMensaje: () => new Date(0),
    descargaConNombre: async () => guarda, descargaComoArchivo: async () => guarda, zipArchivosChat: () => new Blob(['z']),
    saleSeleccion: () => { estado.salio = true; },
    fotoDeMensaje: async blob => sonFotos ? { blob, nombre: 'Ana 0' + (++n) + '.jpg' } : null,
    bajaSuelta: (blob, nombre) => estado.sueltas.push(nombre), setTimeout: ok => ok(),
  };
  await new AsyncFunction(...Object.keys(stubs), cuerpo)(...Object.values(stubs));
  return { avisos, ...estado };
}

for (const cuantos of [1, 3]) {
  test('cancelar la descarga de ' + cuantos + ' archivo(s) no dice «descargados» ni borra la selección', async () => {
    const r = await bajaSeleccion({ guarda: false, cuantos });
    assert.equal(r.salio, false);
    assert.doesNotMatch(r.avisos.join(), /descargados/);
    assert.match(r.avisos.join(), /Descarga cancelada/);
  });
}

test('si se guarda, avisa «3 de 3» y sale de la selección', async () => {
  const r = await bajaSeleccion({ guarda: true });
  assert.equal(r.salio, true);
  assert.match(r.avisos.join(), /3 de 3 archivos descargados/);
});

test('varias fotos bajan sueltas y en el orden del chat, sin ZIP ni ventana', async () => {
  const r = await bajaSeleccion({ guarda: false, sonFotos: true });
  assert.deepEqual(r.sueltas, ['Ana 01.jpg', 'Ana 02.jpg', 'Ana 03.jpg']);
  assert.equal(r.salio, true);
});

// La descarga en lote del banco de flyers.
async function bajaBanco(respuestas) {
  const fuente = trozo(/(async )?function bancoDescarga\(r, id\)\{[\s\S]*?\n}\n/);
  const lote = trozo(/if \(d\.bbajar\) \{\n[\s\S]*?\n  }\n/);
  const avisos = [], marcadas = new Set(respuestas.map((_, i) => 'f' + i));
  let turno = 0;
  const stubs = {
    d: { bbajar: '1' }, c: {}, BANCO: { marcadas, loteFormato: 'original' },
    llama: async () => ({ ok: true, jpeg_b64: 'YQ==', nombre: 'f.jpg' }),
    descargaComoArchivo: async () => respuestas[turno++],
    avisa: (...t) => avisos.push(t.join(' | ')), repintaBanco() {}, setTimeout: ok => ok(),
  };
  await new AsyncFunction(...Object.keys(stubs), fuente + lote)(...Object.values(stubs));
  return { avisos: avisos.join(), marcadas: [...marcadas] };
}

test('en el lote de flyers lo cancelado no cuenta y sigue marcado', async () => {
  const parcial = await bajaBanco([true, false, true]);
  assert.match(parcial.avisos, /2 de 3 flyers bajados/);
  assert.deepEqual(parcial.marcadas, ['f1']);
  const nada = await bajaBanco([false, false]);
  assert.doesNotMatch(nada.avisos, /Descarga lista/);
  assert.deepEqual(nada.marcadas, ['f0', 'f1']);
  const todo = await bajaBanco([true, true]);
  assert.match(todo.avisos, /2 de 2 flyers bajados/);
  assert.deepEqual(todo.marcadas, []);
});

test('ningún llamador avisa sin esperar a «Guardar como»', () => {
  const sinEsperar = [...html.matchAll(/(await |return |function )?descargaComoArchivo\(/g)].filter(m => !m[1]);
  assert.equal(sinEsperar.length, 0);
  assert.match(html, /if \(await descargaComoArchivo\([^\n]*Dcarela-Hermes-vinculo\.json'\)\)/);
  assert.match(html, /if \(await descargaComoArchivo\([^\n]*dcarela-contenido-seleccionado\.zip'\)\) avisa\('ZIP listo'/);
});

test('el tablero en vista no compacta no enseña «[reaction]»', () => {
  const rotuloLegible = new Function(trozo(/const ROTULOS = \{[\s\S]*?\nfunction rotuloLegible\(v\)\{[\s\S]*?\n}\n/) + 'return rotuloLegible;')();
  const fuente = trozo(/const tarjeta = c => compacta\n[\s\S]*?<\/i><\/div>';\n/);
  const tarjeta = new Function('compacta', 'esc', 'nombreDe', 'hora', 'rotuloLegible', fuente + 'return tarjeta;')(
    false, s => String(s), () => 'Cliente', () => '10:00', rotuloLegible);
  const salida = tarjeta({ _id: 'x', last_message_preview: '[reaction]' });
  assert.match(salida, /<span>Reacción<\/span>/);
  assert.doesNotMatch(salida, /\[reaction\]/);
});
