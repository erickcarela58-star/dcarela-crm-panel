// El proceso del asistente a la vista: línea con reloj, lista del plan y pasos por subagente. Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { duracion, pintaProceso, textoReloj } from '../asistente-proceso.mjs';
import { bloquesDeCharla, pintaCharla } from '../asistente-view.mjs';

const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
const INICIO = Date.parse('2026-12-22T14:00:00Z');
const paso = (id, quien, texto, extra) => ({ id, quien, agente:quien, texto, detalle:'', estado:'listo', inicio:INICIO + id * 1000, fin:INICIO + id * 1000 + 4000, ...extra });
const turno = extra => ({ id:'t1', encargo:'Prepare algo', informe:'Listo.', estado:'listo', usd:0, pasos:9, inicio:'2026-12-22T14:00:00Z', fin:'2026-12-22T14:00:42Z', plan:[], actividad:[], ...extra });
const datos = extra => ({ ok:true, conClaude:true, conEquipo:true, trabajando:false, usdMes:1, topeUsd:12, turnos:[], propuestas:[], actividad:[], plan:[], aviso:'', ...extra });
const vivo = extra => datos({ trabajando:true, turnos:[turno({ estado:'trabajando', informe:'', fin:null })], ...extra });
const limpio = html => assert.doesNotMatch(html, /NaN|undefined|null|\[object/);

test('la duración se lee como en una conversación y nunca sale negativa', () => {
  assert.equal(duracion(400), 'menos de 1 s'); assert.equal(duracion(42_000), '42 s'); assert.equal(duracion(327_000), '5 min 27 s');
  assert.equal(duracion(3_780_000), '1 h 3 min'); assert.equal(duracion(NaN), ''); assert.equal(duracion(-5000), 'menos de 1 s');
  assert.equal(textoReloj(INICIO + 9000, INICIO), '0 s'); assert.equal(textoReloj(INICIO, INICIO + 61_000), '1 min 1 s');
});
test('en curso: dice qué hace ahora, está abierto y el tiempo no va dentro del texto que se compara', () => {
  const d = vivo({ plan:[{ texto:'Elegir fotos', estado:'listo' }, { texto:'Escribir', estado:'trabajando' }, { texto:'Dejar por aprobar', estado:'pendiente' }],
    actividad:[paso(1, 'Marketing', 'Buscando fotos', { detalle:'3 fotos' }), paso(2, 'Ventas', 'Leyendo un chat', { estado:'fallido' }), paso(3, 'Marketing', 'Escribiendo el texto', { estado:'trabajando', fin:null })] });
  const html = pintaProceso(d.turnos[0], d, { vivo:true, abierto:true }, esc);
  assert.match(html, /^<button type="button" class="asi-linea" data-asi-abre="t1" aria-expanded="true" aria-controls="([^"]+)">[\s\S]*Escribiendo el texto[\s\S]*<div [^>]*id="\1"/);
  assert.match(html, new RegExp('data-asi-desde="' + INICIO + '"')); assert.doesNotMatch(html, /42 s|\d+ s<\/time>.*data-asi-desde="\d+">\d/);
  assert.match(html, /1 de 3/);
  for (const dice of ['hecho', 'en curso', 'pendiente', 'no se pudo']) assert.match(html, new RegExp(dice));
  assert.match(html, /3 fotos/); assert.match(html, /4 s/); limpio(html);
});
test('los pasos van por subagente, en el orden en que aparecieron, aunque trabajen a la vez', () => {
  const d = vivo({ actividad:[paso(1, 'Ventas', 'Uno'), paso(2, 'Marketing', 'Dos'), paso(3, 'Ventas', 'Tres')] }), html = pintaProceso(d.turnos[0], d, { vivo:true, abierto:true }, esc);
  const orden = ['Ventas', 'Uno', 'Tres', 'Marketing', 'Dos'].map(t => html.indexOf('>' + t + '<'));
  assert.ok(orden.every((n, i) => n > (orden[i - 1] ?? -1)), String(orden));
});
test('al terminar queda plegado encima de la respuesta y se puede abrir', () => {
  const d = datos({ turnos:[turno({ actividad:[paso(1, 'Ventas', 'Uno'), paso(2, 'Ventas', 'Dos')], plan:[{ texto:'Revisar', estado:'listo' }] })] }), html = pintaCharla(d, esc);
  assert.match(html, /Trabajó 42 s · 2 pasos/); assert.match(html, /aria-expanded="false"/); assert.match(html, /<div [^>]*hidden/);
  assert.ok(html.indexOf('Trabajó 42 s') < html.indexOf('class="asi-el"')); assert.ok(html.indexOf('Prepare algo') < html.indexOf('Trabajó 42 s'));
  assert.match(pintaProceso(d.turnos[0], d, { vivo:false, abierto:true }, esc), /aria-expanded="true"/); assert.doesNotMatch(html, /data-asi-desde/);
});
test('un turno viejo o de un servidor anterior dice lo que sabe y no ofrece abrir algo vacío', () => {
  for (const t of [turno(), turno({ plan:undefined, actividad:undefined })]) {
    const html = pintaCharla(datos({ turnos:[t] }), esc);
    assert.match(html, /Trabajó 42 s · 9 pasos/); assert.doesNotMatch(html, /aria-expanded/); limpio(html);
  }
  const nada = pintaCharla(datos({ turnos:[turno({ inicio:null, fin:null, pasos:0 })] }), esc); assert.doesNotMatch(nada, /Trabajó/); limpio(nada);
});
test('con el servidor viejo enseña el nombre del subagente y su estado, sin datos inventados', () => {
  const d = datos({ trabajando:true, plan:undefined, actividad:[{ agente:'Ventas', estado:'trabajando' }, { agente:'Sesiones', estado:'listo' }], turnos:[turno({ estado:'trabajando', informe:'', fin:null, plan:undefined, actividad:undefined })] });
  const html = pintaCharla(d, esc); assert.match(html, />Ventas</); assert.match(html, />Sesiones</); assert.match(html, /en curso/); limpio(html);
});
test('un turno que se cortó no deja relojes corriendo ni tareas «en curso»', () => {
  const t = turno({ estado:'fallido', actividad:[paso(1, 'Ventas', 'Uno', { estado:'trabajando', fin:null })], plan:[{ texto:'Revisar', estado:'trabajando' }, { texto:'Escribir', estado:'pendiente' }] });
  const html = pintaProceso(t, datos({ turnos:[t] }), { vivo:false, abierto:true }, esc);
  assert.match(html, /Se detuvo tras 42 s · 1 paso/); assert.match(html, /sin terminar/); assert.match(html, /sin hacer/); assert.doesNotMatch(html, /data-asi-desde|en curso/); limpio(html);
});
test('escapa lo que llega, ignora estados raros y respeta los topes', () => {
  const d = vivo({ actividad:Array.from({ length:150 }, (_, i) => paso(i, 'V"<i>', '<b>x</b>', { estado:'" onclick="', detalle:'<img>' })), plan:Array.from({ length:20 }, () => ({ texto:'<u>', estado:'zzz' })) });
  const html = pintaProceso(d.turnos[0], d, { vivo:true, abierto:true }, esc);
  assert.doesNotMatch(html, /<b>x|<img|<u>|<i>|onclick="/); assert.equal(html.match(/asi-paso /g).length, 120); assert.equal(html.match(/asi-tarea /g).length, 12);
});
test('cada parte de la charla es un bloque aparte: que avance un paso no toca las tarjetas ni la pregunta', () => {
  const p = { id:'p1', tipo:'mensaje', titulo:'Mensaje', estado:'propuesta', datos:{ texto:'Hola', linea:'web', conversacion:'c1' } };
  const mapa = d => new Map(bloquesDeCharla(d, esc).map(b => [b.clave, b.html]));
  const antes = mapa(vivo({ propuestas:[p], actividad:[paso(1, 'Ventas', 'Uno', { estado:'trabajando', fin:null })] })), luego = mapa(vivo({ propuestas:[p], actividad:[paso(1, 'Ventas', 'Uno'), paso(2, 'Ventas', 'Dos')] }));
  const cambian = [...luego].filter(([k, h]) => antes.get(k) !== h).map(([k]) => k);
  assert.deepEqual(cambian, ['proceso:t1']); assert.equal(antes.size, luego.size);
});
