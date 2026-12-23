// Reaccionar con la línea lenta, en pausa o sin contestar. Código real del panel, datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const corta = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i > 0 && j > i, a); return html.slice(i, j); };
const respira = async () => { for (let i = 0; i < 15; i++) await new Promise(s => setImmediate(s)); };
function mundo(contesta, { linea = 'ok', admite = true } = {}) {
  const x = { pedidos:[], avisos:[], pausas:[], hora:0, reconecta:0 }; let n = 0;
  const f = new Function('x', 'llama', 'crypto', 'setTimeout', 'Date', 'avisa', 'reconectaMediosWeb', 'LINEA_WEB', 'ACCIONES_MENSAJE_WEB',
    "const CRM_WEB_RECUPERADO = true, sel = {}, esOficial = () => false, canalDe = () => 'whatsapp_qr', endpointWeb = v => v, pintaMensajes = () => { x.pintadas = (x.pintadas || 0) + 1; }, REACCION_OFICIAL = null, MSGS = [], document = { querySelectorAll:() => [] };"
    + corta('// Una reacción espera en el servidor', 'const trazoMsg') + corta('function seReacciona(m){', '// Lo que se acaba de pulsar') + 'const REACCIONES_PROPIAS = new Map(), PENDIENTES_WEB = { carga:async () => true, releva:async (conv, quita) => { x.relevos = [...(x.relevos || []), quita]; } };'
    + corta('function abreReaccion(m, globo){', "document.addEventListener('click', ev => { if (!ev.target.closest('.reac-tira")
    + 'return { manda:mandaReaccion, abre:abreReaccion, se:seReacciona, puestas:REACCIONES_PROPIAS };')(x,
    async c => { x.pedidos.push(c); return contesta(c, x); }, { randomUUID:() => 'r' + (++n) }, (g, ms) => { x.pausas.push({ g, ms }); return 1; }, { now:() => x.hora },
    (t, d) => x.avisos.push(t + ': ' + d), async () => { x.reconecta++; }, linea, { reactions:admite });
  x.pasa = async ms => { x.hora += ms; x.pausas.splice(0).forEach(p => p.g()); await respira(); };
  return Object.assign(x, f);
}
const M = { id:'m1', wamid:'W1' };

test('mientras espera se ve «en cola», y a los cinco minutos todavía cuenta', async () => {
  let fin = false; const x = mundo(c => ({ ok:true, status:fin && c.action !== 'react' ? 'done' : 'queued' }));
  void x.manda(M, '👍'); await respira(); assert.equal(x.puestas.get('W1').espera, false, 'los primeros segundos no se dice nada');
  for (let i = 0; i < 60; i++) await x.pasa(4000);
  assert.equal(x.puestas.get('W1').emoji, '👍'); assert.equal(x.puestas.get('W1').espera, true); assert.equal(x.avisos.length, 0);
  assert.equal(x.pedidos.filter(p => p.action === 'react').length, 1, 'se pide una sola vez');
  fin = true; await x.pasa(4500); assert.equal(x.puestas.get('W1').espera, false); await x.pasa(4000); assert.equal(x.puestas.size, 0);
});
test('un fallo al preguntar no la quita', async () => {
  let k = 0; const x = mundo(c => c.action === 'react' ? { ok:true, status:'queued' } : ++k < 5 ? { ok:false, status:503 } : { ok:true, status:'done' });
  void x.manda(M, '👍'); await respira(); for (let i = 0; i < 4; i++) await x.pasa(1500);
  assert.equal(x.puestas.size, 1); await x.pasa(1500); await x.pasa(4000); assert.equal(x.avisos.length, 0);
});
test('si cambia de emoji mientras espera, se pide después y la primera se retira sin aviso', async () => {
  const x = mundo(c => c.action === 'react' ? { ok:true, status:'queued' } : c.request_id === 'r1' ? { ok:true, status:'canceled', reason:'reemplazada' } : { ok:true, status:'done' });
  void x.manda(M, '👍'); await respira(); void x.manda(M, '😂'); void x.manda(M, '❤️'); await respira();
  assert.deepEqual(x.pedidos.filter(p => p.action === 'react').map(p => p.emoji), ['👍', '❤️'], 'la del medio ni se pide');
  assert.equal(x.puestas.get('W1').emoji, '❤️'); await x.pasa(1500); await x.pasa(1500); assert.equal(x.avisos.length, 0);
});
test('si vence se quita y se dice por qué', async () => {
  const x = mundo(c => ({ ok:true, status:c.action === 'react' ? 'queued' : 'canceled', reason:'vencida' }));
  void x.manda(M, '👍'); await respira(); await x.pasa(1500); await x.pasa(0);
  assert.equal(x.puestas.size, 0); assert.match(x.avisos[0], /no respondió a tiempo/);
});
test('el botón está siempre; en pausa se explica al pulsarlo y se vuelve a comprobar', () => {
  const globo = { appendChild(){ throw new Error('no debía abrirse'); } };
  for (const [linea, dice] of [['pausa', /en pausa/], ['sin_senal', /no responde/]]) {
    const x = mundo(() => ({}), { linea, admite:false });
    assert.equal(x.se(M), true); x.abre(M, globo); assert.match(x.avisos[0], dice); assert.equal(x.reconecta, 1); assert.equal(x.pedidos.length, 0);
  }
  assert.throws(() => mundo(() => ({}), { linea:'', admite:false }).abre(M, globo), 'sin respuesta todavía se intenta');
  assert.equal(mundo(() => ({})).se({ id:'n' }), false, 'una nota interna no tiene a qué reaccionar');
});
test('si no salió y el servidor la reintenta, deja de seguirse aquí: la enseña la lista del servidor, sin aviso de fallo', async () => {
  const x = mundo(c => ({ ok:true, status:'queued', ...(c.action === 'react' ? {} : { reintento:{ intento:2, at:'2026-12-23T22:10:00.000Z', hasta:'2026-12-24T01:00:00.000Z' } }) }));
  void x.manda(M, '👍'); await respira(); await x.pasa(1500); await x.pasa(1500);
  assert.equal(x.relevos.length, 1); assert.equal(x.puestas.get('W1').espera, true, 'se sigue viendo «en cola» hasta que la lista la traiga');
  x.relevos[0](); assert.equal(x.puestas.size, 0); assert.equal(x.avisos.length, 0); assert.equal(x.pausas.length, 0, 'ya no pregunta');
});
