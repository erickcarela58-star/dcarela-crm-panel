import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cuentas, diceAviso, momento, pideAtencion, pintaCitas, pintaPorRecoger, pintaSeguimiento, pintaSeguimientos, pintaSinRespuesta } from '../avisos-view.mjs';
import { cadaTexto, pintaIa, tareaCon } from '../ia-conectada-view.mjs';

const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
const AHORA = Date.parse('2026-12-24T14:00:00Z'), MALO = '<img src=x onerror=1>';
const cita = (aviso, x = {}) => ({ conversation_id:'c1', nombre:'Ana', cuando:'2026-12-24T19:00:00.000Z', sin_hora:false, confirmada:true, sucursal:'Central', combo:'Chispa', aviso, ...x });
const seg = (x = {}) => ({ conversation_id:'s1', nombre:'Rosa', grupo:'toca', por_que:'Preguntó y no volvió', borrador:'Hola, Rosa.', intento:1, ...x });
const estado = (x = {}) => ({ puede:true, textos:new Map(), ocupado:'', ahora:AHORA, ...x });

test('cada estado del recordatorio se dice con palabras y las fechas van en hora dominicana', () => {
  assert.equal(momento('2026-12-24T19:00:00.000Z', AHORA).replace(/\s/g, ' '), 'hoy, 3:00 p. m.');
  assert.match(momento('2026-12-25T02:00:00.000Z', AHORA), /^hoy, 10:00/, 'de noche sigue siendo hoy');
  assert.equal(diceAviso({ estado:'llego', at:null }, AHORA)[1], 'Le llegó');
  assert.match(diceAviso({ estado:'enviado' }, AHORA)[2], /no ha confirmado/);
  assert.equal(diceAviso({ estado:'toca', at:'2026-12-24T19:00:00Z', nunca_escribio:true }, AHORA)[1], 'Puede no llegar');
  assert.deepEqual(diceAviso({ estado:'no_toca', dice:'Es una fecha tentativa.' }, AHORA).slice(1), ['No saldrá', 'Es una fecha tentativa.']);
});
test('cuenta como pendiente solo lo que necesita a una persona', () => {
  assert.ok(pideAtencion({ estado:'no_llego' }) && pideAtencion({ estado:'toca', nunca_escribio:true }) && pideAtencion({ estado:'no_toca', motivo:'sin_numero' }));
  assert.ok(!pideAtencion({ estado:'llego' }) && !pideAtencion({ estado:'no_toca', motivo:'pidio_no' }));
  assert.deepEqual(cuentas({ recordatorios:{ citas:[cita({ estado:'no_llego' }), cita({ estado:'llego' })] }, seguimientos:{ leidos:true, lista:[seg(), seg({ grupo:'despues' }), seg({ preparado:{ estado:'espera' } })], falta_contestarle:{ total:4 } } }), { citas:1, seguir:1, responder:4, recoger:0 });
  assert.deepEqual(cuentas({ recordatorios:{ citas:[] }, seguimientos:{ leidos:false } }), { citas:0, seguir:0, responder:0, recoger:0 });
});
test('las citas se agrupan por día y nada de lo que escribió otro entra como código', () => {
  const h = pintaCitas({ activos:false, dias:21, sin_mostrar:2, citas:[cita({ estado:'llego' }, { nombre:MALO }), cita({ estado:'no_toca', dice:MALO }, { cuando:'2026-12-25', sin_hora:true, confirmada:false })] }, esc, AHORA);
  assert.ok(!h.includes('<img'));assert.match(h, /<h3>Hoy<\/h3>[\s\S]*<h3>Mañana<\/h3>/);assert.match(h, /Sin hora[\s\S]*sin confirmar/);assert.match(h, /están apagados/);assert.match(h, /Y 2 más/);
  assert.match(pintaCitas({ activos:true, dias:21, citas:[] }, esc, AHORA), /No hay citas/);
});
test('un seguimiento se deja por aprobar; no hay ningún botón de enviar', () => {
  const h = pintaSeguimiento(seg({ borrador:MALO }), estado(), esc);
  assert.match(h, /Dejar por aprobar/);assert.ok(!/enviar/i.test(h) && !h.includes('<img'));
  assert.ok(!pintaSeguimiento(seg(), estado({ puede:false }), esc).includes('data-avi-propone'), 'quien atiende solo lo lee');
  assert.ok(!pintaSeguimiento(seg({ grupo:'persona', dice:'Reclama' }), estado(), esc).includes('data-avi-propone'));
  const ya = pintaSeguimiento(seg({ preparado:{ estado:'espera' } }), estado(), esc);assert.match(ya, /Ya espera su aprobación/);assert.ok(!ya.includes('<textarea'));
  assert.match(pintaSeguimiento(seg(), estado({ texto:'Lo que corregí' }), esc), />Lo que corregí</);
  assert.match(pintaSeguimientos({ leidos:false }, estado(), esc), /no están encendidos/);
  assert.match(pintaSinRespuesta({ total:1, lista:[{ conversation_id:'x', nombre:'', dijo:MALO, escribio:null }] }, esc, AHORA), /Sin nombre[\s\S]*«&lt;img/);
});

const IA = (x = {}) => ({ puede_cambiar:true, encendido:true, horas:[7, 21], mensajes_dia:12, tope:[1, 8], corredor:{ estado:'sin_instalar', dice:'Sin instalar.' },
  tareas:[{ clave:'respuestas', nombre:'Respuestas', que_hace:'Lee.', deja:'Por aprobar.', cada:[60, 120], recomendado:{ agente:'local', modelo:'q', por_que:'Es gratis.' }, agente:'local', modelo:'q', cada_min:60, tope:4, fuera:false, ultima:null, ...x.tarea }],
  agentes:[{ clave:'local', nombre:'IA local', donde:'en ERICK', fuera:false }, { clave:'claude', nombre:'Claude', donde:'con su suscripción', fuera:true }, { clave:'apagado', nombre:'Apagado', donde:'' }],
  modelos:[{ agente:'local', id:'q', nombre:'Qwen', costo:'Gratis', sirve:'x' }, { agente:'claude', id:'h', nombre:'Haiku', costo:'Muy bajo', sirve:'El económico.' }], solo_a_mano:[{ clave:'freebuff', nombre:'Freebuff', costo:'Gratis', por_que:'Úselo a mano.' }], resumen:null, ...x.todo });
test('la IA conectada marca el recomendado, avisa si los chats salen de la PC y deja Freebuff solo a mano', () => {
  let h = pintaIa(IA(), esc);
  assert.match(h, /value="local\|q" selected>Qwen · recomendado/);assert.match(h, /No sale de su PC/);assert.match(h, /Gratis\. Es gratis\./);
  assert.ok(!/<option[^>]*>[^<]*Freebuff/.test(h));assert.match(h, /Úselo a mano/);assert.match(h, /Todavía no ha trabajado/);
  h = pintaIa(IA({ tarea:{ agente:'claude', modelo:'h', fuera:true, ultima:{ inicio:'2026-12-24T14:00:00Z', estado:'fallo', dice:MALO } } }), esc);
  assert.match(h, /Los chats salen de su PC/);assert.match(h, /ia-ultima mal/);assert.ok(!h.includes('<img'));
  h = pintaIa(IA({ tarea:{ agente:'apagado', modelo:'', retirado:'viejo' }, todo:{ puede_cambiar:false } }), esc);
  assert.match(h, /ya no está en la lista/);assert.ok(!h.includes('data-ia-cada'));assert.match(h, /Solo el dueño/);assert.equal((h.match(/ disabled/g) || []).length, 2);
});
test('al guardar va solo esa tarea con sus cuatro datos', () => {
  assert.deepEqual(tareaCon(IA().tareas[0], { cada_min:120 }), { respuestas:{ agente:'local', modelo:'q', cada_min:120, tope:4 } });
  assert.deepEqual([30, 60, 240, 1440].map(cadaTexto), ['Cada 30 minutos', 'Cada hora', 'Cada 4 horas', 'Una vez al día']);
});
test('las dos pantallas están conectadas y las versiones cargadas coinciden', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8'), config = fs.readFileSync(new URL('../config-view.mjs', import.meta.url), 'utf8');
  assert.match(html, /avisos-view\.mjs\?v=588/);assert.match(html, /avisos-view\.css\?v=584/);assert.match(html, /if \(id === 'avisos'\) return montaAvisos\(\);/);assert.match(config, /ia-conectada-view\.mjs\?v=584/);
});

test('«Permisos de fotos» es un apartado que solo sale si el servidor lo conoce, y se pinta aunque lo demás falle', async () => {
  const { createRequire } = await import('node:module');
  const { createAvisosView } = await import('../avisos-view.mjs');
  const { document } = createRequire(import.meta.url)('linkedom').parseHTML('<html><body></body></html>');
  const antes = globalThis.document; globalThis.document = document;
  try {
    let hay = false, cargas = 0, pintadas = 0;
    const monta = createAvisosView({ esc: String, llama: async () => ({ ok: false, status: 503 }), avisa() {}, abreChat() {}, ir() {},
      hueco: (id, html) => { const d = document.createElement('div'); d.innerHTML = html; document.body.appendChild(d); return d; },
      permisos: { hay: () => hay, cuenta: () => 2, carga: async () => { cargas++; }, pinta: () => { pintadas++; } } });
    monta();
    assert.equal(document.querySelector('[data-avi-parte="permisos"]'), null);
    hay = true; monta.refresca();
    const b = document.querySelector('[data-avi-parte="permisos"]');
    assert.match(b.textContent, /Permisos de fotos 2/);
    b.dispatchEvent(new document.defaultView.Event('click', { bubbles: true }));
    monta.refresca(); monta.refresca();
    assert.ok(document.getElementById('pfLista'));
    assert.equal(pintadas, 1, 'repintar el panel no rehace la lista');
    assert.equal(cargas, 1, 'repintar no vuelve a leer');
    await new Promise(r => setTimeout(r));
  } finally { globalThis.document = antes; }
});

test('los trabajos por recoger llevan su texto para dejarlo por aprobar, y lo que ya espera no se ofrece otra vez', () => {
  const x = (o = {}) => seg({ grupo:'recoger', dias:9, por_que:'Su trabajo está listo desde hace 9 días.', borrador:'Hola, Rosa. Su trabajo ya está listo.', ...o });
  const h = pintaPorRecoger({ total:2, lista:[x({ nombre:MALO }), x({ conversation_id:'s2', preparado:{ estado:'espera' } })] }, estado(), esc);
  assert.ok(!h.includes('<img'));assert.equal(h.match(/data-avi-propone/g).length, 1);assert.match(h, /Ya espera su aprobación/);assert.match(h, /desde hace 9 días/);
  assert.match(pintaPorRecoger({ total:0, lista:[] }, estado(), esc), /No hay trabajos listos/);
  assert.equal(cuentas({ recordatorios:{ citas:[] }, seguimientos:{ leidos:false }, entregas:{ total:2, lista:[x(), x({ preparado:{ estado:'espera' } })] } }).recoger, 1);
});

test('una respuesta sin datos o un 403 del servidor viejo se dicen, con Reintentar', async () => {
  const { createRequire } = await import('node:module');
  const { createAvisosView } = await import('../avisos-view.mjs');
  for (const respuesta of [{ ok:true }, { ok:false, status:403, error:'No disponible.' }]) {
    const { document } = createRequire(import.meta.url)('linkedom').parseHTML('<html><body></body></html>');
    const antes = globalThis.document; globalThis.document = document;
    try {
      createAvisosView({ esc:String, llama:async () => respuesta, avisa() {}, abreChat() {}, ir() {},
        hueco:(id, html) => { const d = document.createElement('div'); d.innerHTML = html; document.body.appendChild(d); return d; } })();
      await new Promise(r => setTimeout(r));
      assert.match(document.querySelector('.avi-cuerpo').textContent, /No se pudo leer/);
      assert.ok(document.querySelector('.avi-cuerpo [data-avi-recarga]'));
    } finally { globalThis.document = antes; }
  }
});
