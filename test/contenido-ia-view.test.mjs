import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { nuevo, pedidoDe, pintaAjustes, pintaAviso, pintaMarcha, pintaPide, pintaPieza } from '../contenido-ia-view.mjs';

const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]), MALO = '<img src=x onerror=1>', ID = '11111111-1111-4111-8111-111111111111';
const datos = (x = {}) => ({ encendido:true, automatico:false, aceptado:true, puede_cambiar:true, al_dia:12, quedan_hoy:5, puede_planificar:true, corredor:{ estado:'bien', dice:'' }, motores:[{ id:'chatgpt', encendido:true, descansa_hasta:null, dice:'' }, { id:'gemini', encendido:false, descansa_hasta:null, dice:'' }], pedidos:[], ...x });
const pieza = (x = {}) => ({ id:ID, tipo:'imagen', formato:'historia', idea:'Una taza', textos:[], quien:'Usted', motor:'ChatGPT', estado:'listo', dice:'Lista. Pasó la revisión.', motivos:[], motivo:'', opciones:[], para:null, mini:true, imagen:true, creado:'2026-12-25T18:00:00Z', fin:null, ...x });
const ve = (x, o = {}) => pintaPieza(pieza(x), { mini:'AAAA', puedePlan:true, ocupado:false, ...o }, esc);

test('lo escrito sale en la forma exacta que admite el servidor, o dice qué falta', () => {
  const f = { ...nuevo(), idea:'  Una taza blanca  ' };
  assert.deepEqual(pedidoDe(f), { pedido:{ tipo:'imagen', formato:'historia', motor:'auto', idea:'Una taza blanca', textos:[], categoria:null } });
  assert.deepEqual(pedidoDe({ ...f, tipo:'texto', textos:['x', '', ''] }).pedido.textos, []);assert.equal(pedidoDe({ ...f, tipo:'texto' }).pedido.formato, null);
  assert.equal(pedidoDe({ ...f, tipo:'diseno' }).campo, 'texto');assert.deepEqual(pedidoDe({ ...f, tipo:'diseno', textos:['Hola ', ' ', 'Adiós'] }).pedido.textos, ['Hola', 'Adiós']);
  assert.equal(pedidoDe({ ...f, idea:' x ' }).campo, 'idea');
});
test('cada estado enseña solo lo que se puede hacer con la pieza', () => {
  const lista = ve({});for (const x of ['ci-ver', 'ci-plan', 'ci-baja', 'ci-otra', 'ci-no']) assert.ok(lista.includes('data-' + x), x);
  assert.ok(!ve({}, { puedePlan:false }).includes('data-ci-plan'));
  const espera = ve({ estado:'espera', imagen:false, dice:'En cola' });assert.ok(espera.includes('data-ci-cancela') && !espera.includes('data-ci-otra'));
  assert.ok(!/data-ci-/.test(ve({ estado:'curso', imagen:false })));assert.ok(!/data-ci-/.test(ve({ estado:'cancelado', imagen:false })));
  const fallo = ve({ estado:'fallo', imagen:false, dice:'No pasó la revisión.', motivos:['Se nota hecha con IA'] });assert.match(fallo, /Se nota hecha con IA/);assert.ok(fallo.includes('data-ci-otra') && !fallo.includes('data-ci-plan') && !fallo.includes('data-ci-ver'));
  assert.match(ve({ dice:'Lista, pero nadie pudo revisarla: mírela con cuidado.' }), /nadie pudo revisarla/);
});
test('nada de lo que escribió una IA o una persona entra como HTML', () => {
  const todo = ve({ idea:MALO, motor:MALO, quien:MALO, dice:MALO, estado:'fallo', motivos:[MALO], motivo:MALO, para:{ titular:MALO }, opciones:[{ titular:MALO, texto:MALO }] }, { mini:MALO })
    + pintaPide({ ...nuevo(), tipo:'diseno', idea:MALO, textos:[MALO, '', ''] }, datos(), esc, false) + pintaMarcha(datos({ corredor:{ estado:'nunca', dice:MALO }, motores:[{ id:'chatgpt', encendido:true, descansa_hasta:'2026-12-25T20:00:00Z', dice:MALO }] }), esc, Date.parse('2026-12-25T18:00:00Z'));
  assert.ok(!todo.includes('<img src=x'));assert.ok(todo.includes('&lt;img src=x'));
});
test('apagado no deja pedir, el aviso va antes de encender y los ajustes son del dueño', () => {
  assert.match(pintaPide(nuevo(), datos({ encendido:false }), esc, false), /data-ci-pide disabled/);
  assert.match(pintaAviso(datos({ aceptado:false })), /data-ci-acepta/);assert.ok(!pintaAviso(datos({ aceptado:false, puede_cambiar:false })).includes('data-ci-acepta'));assert.equal(pintaAviso(datos()), '');
  assert.equal((pintaAjustes(datos({ puede_cambiar:false })).match(/ disabled/g) || []).length, 5);assert.ok(!pintaAjustes(datos()).includes(' disabled'));
  assert.match(pintaMarcha(datos({ motores:[{ id:'chatgpt', encendido:true, descansa_hasta:'2026-12-25T22:00:00Z', dice:'ChatGPT llegó al límite.' }] }), esc, Date.parse('2026-12-25T18:00:00Z')).replace(/\s/g, ' '), /a las 6:00 p\. m\.<\/p>/);
});
test('está en el menú, en las dos páginas y sin salidas que publiquen', () => {
  const lee = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), html = lee('index.html');
  assert.equal(html, lee('v2.html'));for (const x of ["contenido-ia-view.mjs?v=584", 'contenido-ia.css?v=584', "if (id === 'contenidoia') return montaContenidoIa();", "id:'contenidoia'"]) assert.ok(html.includes(x), x);
  assert.ok(lee('panel-vistas.mjs').includes("['contenidoia', 'Crear con IA']"));
  assert.deepEqual([...new Set([...lee('contenido-ia-view.mjs').matchAll(/(?:manda|cambia|hazlo)\('(\w+)'/g)].map(m => m[1]))].sort(), ['ajusta', 'cancela', 'descarta', 'imagen', 'lee', 'minis', 'pide', 'planifica', 'repite']);
});
