// «Equipo de marketing». Datos inventados y sin red. Necesita linkedom en NODE_PATH.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createEquipo, fuenteHtml, pintaInforme } from '../equipo-view.mjs';
import { GRUPOS_MENU } from '../panel-vistas.mjs';
const { parseHTML } = createRequire(import.meta.url)('linkedom');
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c])), MALO = '<img src=x onerror=alert(1)>', espera = () => new Promise(r => setImmediate(r));
const agente = (clave, x = {}) => ({ clave, nombre:'Agente ' + clave, que_hace:'Mira ' + clave, deja:'d', internet:false, clientes:false, activo:true, hasta_usd:.45, estado:'nunca', dice:'Le toca.', en_espera:null, informe:null, ...x });
const DATOS = (x = {}) => ({ ok:true, encendido:true, puede_cambiar:true, estrenado:true, topes:{ dia:1.5 }, limites:{ dia:[.5, 10] }, gastado:{ hoy:.4 }, total:{ tope:50, gastado:14.1, reservado:3.8, equipo:3.21, fotos:1.2 }, zona:'La Romana', competidores:['Foto Inventada'], aviso_datos:'a', corredor:{ estado:'bien', dice:'conectado' }, falta:'', agentes:[agente('metricas'), agente('competencia', { internet:true })], ...x });
const INFORME = { ok:true, id:'i1', agente:'competencia', nombre:'Competencia', fin:'2026-12-26T14:00:00Z', internet:true, costo:.52, titular:'Dos publican precios', falta:'', hallazgos:[{ que:MALO, prueba:'en su portada', fuente:'https://www.ejemplo.com/a', seguro:'visto' }, { que:'b', prueba:'', fuente:'', seguro:'deducido' }],
  propuestas:[{ titulo:'Poner precios', motivo:'m', estado:'por_aprobar' }, { titular:'Quince', texto:'t', motivo:'m', estado:'no_paso', por_que:'dice un precio' }] };
async function monta(responde, si = true) {
  const { document, window } = parseHTML('<html><body><div id="lienzo"></div></body></html>'), llamadas = [], avisos = [], preguntas = [], relojes = [];
  window.Element.prototype.scrollIntoView = () => {};
  let aprobar = 0;
  const abre = createEquipo({ esc, avisa:t => avisos.push(t), confirma:async t => { preguntas.push(t); return si; }, irAAprobar:() => aprobar++, programa:(fn, ms) => relojes.push({ fn, ms }), cancela:() => {},
    llama:async c => { llamadas.push(c); return responde(c); }, hueco:(id, html) => { let d = document.getElementById('vista-' + id); if (!d) { d = document.createElement('div'); d.id = 'vista-' + id; d.innerHTML = html; document.getElementById('lienzo').appendChild(d); } return d; } });
  abre(); await espera(); await espera();
  const $ = s => document.querySelector(s), dispara = async (s, tipo, antes) => { const n = $(s); antes?.(n); n.dispatchEvent(new window.Event(tipo, { bubbles:true, cancelable:true })); await espera(); await espera(); };
  return { $, abre, llamadas, avisos, preguntas, relojes, dispara, texto:() => document.body.textContent, aprobar:() => aprobar };
}
test('la primera vez enseña lo que cuesta y se enciende con un botón', async () => {
  const p = await monta(c => c.operation === 'lee' ? DATOS({ encendido:false, estrenado:false }) : DATOS());
  assert.match(p.texto(), /entre US\$6 y US\$11 al mes/); assert.match(p.texto(), /tope de US\$50 al mes de toda la IA/); assert.equal(p.$('[data-eq-todo]'), null);
  await p.dispara('[data-eq-enciende]', 'click');
  assert.deepEqual(p.llamadas[1], { action:'crmEquipo', operation:'ajusta', cambios:{ encendido:true } });
  assert.match(p.texto(), /el equipo lleva US\$3\.21, y toda la IA del CRM US\$14\.10 de US\$50\.00/); assert.equal(p.$('.eq-arranque'), null);
});
test('un administrador lo ve y no puede cambiar nada', async () => {
  const p = await monta(() => DATOS({ puede_cambiar:false }));
  assert.ok(p.$('[data-eq-todo]').disabled && p.$('[data-eq-agente]').disabled); assert.equal(p.$('[data-eq-pide]'), null); assert.equal(p.$('[data-eq-ajustes]'), null);
});
test('los chats salen de la PC solo si dice que sí', async () => {
  const pide = c => c.operation === 'lee' ? DATOS() : c.cambios.acepto_datos ? DATOS() : { ok:false, status:409, code:'acepta_datos', error:'Saldrán 8 chats.' };
  let p = await monta(pide); await p.dispara('[data-eq-agente]', 'change'); assert.match(p.preguntas[0], /Saldrán 8 chats/); assert.equal(p.llamadas.at(-1).cambios.acepto_datos, true);
  p = await monta(pide, false); await p.dispara('[data-eq-agente]', 'change'); assert.equal(p.llamadas.length, 2); assert.equal(p.$('[data-eq-error]').textContent, '');
});
test('el informe se lee, dice qué es deducido, y lleva a aprobar', async () => {
  const p = await monta(c => c.operation === 'informe' ? INFORME : DATOS({ falta:'Falta poner la llave de la API de Claude en ERICK.', agentes:[agente('competencia', { estado:'hecho', informe:{ id:'i1', fin:INFORME.fin, titular:INFORME.titular, dejo:1 } })] }));
  assert.match(p.texto(), /Falta poner la llave/); assert.match(p.texto(), /Dejó 1 por aprobar/);
  await p.dispara('[data-eq-ver]', 'click'); assert.equal(p.$('.eq-informe img'), null); assert.match(p.texto(), /Es una conclusión de la IA/); assert.match(p.texto(), /No se dejó: dice un precio/); assert.equal(p.$('.eq-hallazgos a').textContent, 'ejemplo.com');
  await p.dispara('[data-eq-aprueba]', 'click'); assert.equal(p.aprobar(), 1);
  p.abre(); await espera(); assert.ok(p.$('.eq-informe'), 'al volver sigue abierto');
});
test('pedir trabajo, cancelar, guardar ajustes y un error del servidor', async () => {
  let estado = 'nunca'; const p = await monta(c => { if (c.operation === 'pide') estado = 'espera'; if (c.operation === 'cancela') return { ok:false, status:409, error:'Ese trabajo ya empezó.' }; return DATOS({ agentes:[agente('metricas', { estado, en_espera:estado === 'espera' ? 'v1' : null })] }); });
  await p.dispara('[data-eq-pide]', 'click'); assert.deepEqual(p.llamadas[1], { action:'crmEquipo', operation:'pide', agente:'metricas' }); assert.equal(p.relojes.at(-1).ms, 60000);
  await p.dispara('[data-eq-cancela]', 'click'); assert.equal(p.$('[data-eq-error]').textContent, 'Ese trabajo ya empezó.');
  await p.dispara('[data-eq-ajustes]', 'submit', f => { f.querySelector('[data-eq-rivales]').value = ' Foto X \n\nhttps://a.com '; });
  assert.deepEqual(p.llamadas.at(-1).cambios, { tope_dia:1.5, zona:'La Romana', competidores:['Foto X', 'https://a.com'] });
});
test('un servidor viejo lo dice', async () => { const p = await monta(() => ({ ok:false, status:400 })); assert.match(p.texto(), /todavía no tiene instalada/); });
test('una fuente rara no es un enlace, y todo se escapa', () => {
  for (const v of ['javascript:alert(1)', 'http://a.com', 'x', MALO]) assert.equal(fuenteHtml(v, true, esc), ''); assert.ok(!pintaInforme({ ...INFORME, titular:MALO, nombre:MALO, falta:MALO }, esc).includes('<img'));
});
test('está en el menú y montado igual en las dos páginas', () => {
  assert.ok(GRUPOS_MENU.flatMap(g => g[1]).find(e => e[0] === 'Agentes')[1].some(v => v[0] === 'equipoia'));
  const [a, b] = ['index.html', 'v2.html'].map(f => readFileSync(new URL('../' + f, import.meta.url), 'utf8')); assert.equal(a, b);
  for (const t of ["id:'equipoia'", "return montaEquipo()", 'equipo.css', 'equipoia: [']) assert.ok(a.includes(t), t);
});

test('una respuesta sin datos no deja la pantalla cargando ni rompe: se dice y se puede reintentar', async () => {
  const p = await monta(() => ({ ok:true }));
  assert.match(p.texto(), /Sin respuesta|No se pudo/);
});
