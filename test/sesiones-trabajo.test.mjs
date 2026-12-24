import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pintaTitular, cuando, pintaCharla, pintaFicha, pintaFilas, pintaFiltros, pintaEquipo, pintaEdicion } from '../sesiones-trabajo-view.mjs';
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
const malo = '<img src=x onerror=alert(1)>', filtro = { estado:'', fuente:'' };
const datos = { dias:14, fuentes:[{ clave:'asistente', nombre:malo, modo:malo, leida:true, cuentas:{ espera:2, curso:0, fallo:0, programada:0, hecha:50 } }, { clave:'redes', nombre:'Agente de redes', modo:'', leida:false }],
  sesiones:[{ id:'asistente:'+malo, fuente:'asistente', titulo:malo, estado:'espera', dice:malo, detalle:malo, at:'2026-12-23T12:00:00Z', usd:.2 }] };
test('nada de un cliente o del modelo se interpreta como HTML', () => {
  const t = { id:'encargo-1', encargo:malo, informe:malo, estado:'fallido', vivo:false, usd:0, inicio:'2026-12-23T12:00:00Z', fin:'2026-12-23T12:01:00Z', plan:[], actividad:[{ quien:malo, texto:malo, detalle:malo, estado:'listo' }] };
  const p = { id:'p', turno:'encargo-1', titulo:malo, motivo:malo, tipo:'tarea', datos:{ fecha:malo, detalle:malo }, resultado:malo };
  const html = [pintaFilas(datos, filtro, '', esc), pintaEquipo(datos, filtro, esc), pintaFiltros(datos, filtro, esc), pintaFicha({ ...datos.sesiones[0], chat:malo, ir:malo, enlace:'javascript:alert(1)' }, datos.fuentes[0], esc), pintaTitular({ ...datos, aviso:malo }, esc),
    pintaFicha({ ...datos.sesiones[0], id:'planificador:'+malo, fuente:'planificador' }, datos.fuentes[0], esc, { ok:true, imagen:malo, texto:malo, decide:true, aprobable:true }),
    pintaCharla({ anteriores:0, turnos:[t], propuestas:[{ ...p, estado:'propuesta' }, { ...p, estado:'hecha' }, { ...p, estado:'descartada' }] }, esc)].join('');
  assert.doesNotMatch(html, /<img src=x/); assert.match(html, /data-trb-reintenta/); assert.equal(html.match(/data-emp-decide="si"/g).length, 1); assert.doesNotMatch(html, /data-trb-ir|javascript:/);
});
test('las cuentas son las del servidor y lo que no se pudo leer nunca sale como cero', () => {
  assert.match(pintaFiltros(datos, filtro, esc), /Todas <b>52<\/b>.*Terminadas <b>50<\/b>/); assert.match(pintaFilas(datos, filtro, '', esc), /Hay 51 más/);
  assert.match(pintaTitular(datos, esc), /2 cosas esperan por usted/); assert.match(pintaTitular({ ...datos, fuentes:[datos.fuentes[1]] }, esc), /de lo que se pudo leer/);
  assert.match(pintaEquipo(datos, filtro, esc), /Sin dato: no se pudo leer/); assert.match(pintaFilas(datos, { estado:'fallo', fuente:'' }, '', esc), /de lo que se pudo leer/);
});
test('la hora es la de La Romana y la hoja no choca con las demás', () => {
  assert.doesNotMatch(cuando('2026-12-24T03:00:00Z', Date.parse('2026-12-23T15:00:00Z')), /dic/); assert.match(cuando('2026-12-24T05:00:00Z', Date.parse('2026-12-23T15:00:00Z')), /24/);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8'); assert.match(html, /sesiones-trabajo-view\.css\?v=570/); assert.doesNotMatch(html, /\.trb-/);
});
test('sin ver la imagen no hay botón de aprobar', () => {
  const f = { id:'planificador:a', fuente:'planificador', titulo:'t', estado:'espera', dice:'d', foto:true };
  assert.doesNotMatch(pintaFicha(f, null, esc), /data-trb-pieza/); assert.doesNotMatch(pintaFicha(f, null, esc, { ok:true, imagen:null, texto:'x', decide:true, aprobable:false }), /data-trb-pieza/);
  assert.match(pintaFicha(f, null, esc, { ok:true, imagen:'data:x', texto:'x', decide:true, aprobable:true }), /data-trb-pieza="si"/);
});
test('editar solo se ofrece si el servidor lo atiende, y nunca mientras se guarda un diseño', () => {
  const f = { id:'planificador:a', fuente:'planificador', titulo:'t', estado:'espera', dice:'d', foto:true }, v = { ok:true, imagen:'data:x', texto:malo, fecha:'2026-12-26', hora:'18:00', decide:true, aprobable:true, editor:{ id:'a' } };
  assert.match(pintaFicha(f, null, esc, v), /data-trb-edita="si".*data-trb-disena/); assert.doesNotMatch(pintaFicha(f, null, esc, v, false), /data-trb-disena/);
  assert.doesNotMatch(pintaFicha(f, null, esc, { ...v, fecha:undefined, editor:null }), /data-trb-(edita|disena)/); assert.doesNotMatch(pintaFicha(f, null, esc, { ...v, edicion:{ haciendo:true } }), /data-trb-(edita|disena|pieza)/);
  assert.match(pintaFicha(f, null, esc, { ...v, edicion:{ error:malo } }), /no se guardó: &lt;img/);
  const c = { leyenda:malo, minimo:3, quitadas:[2], fotos:['data:a', malo, null, 'data:b'] }, html = pintaEdicion(f, v, esc) + pintaEdicion({ ...f, fuente:'carruseles' }, { carrusel:c }, esc);
  assert.doesNotMatch(html, /<img src=x/); assert.equal(html.match(/name="va"/g).length, 4); assert.equal(html.match(/ checked/g).length, 3); assert.doesNotMatch(pintaEdicion(f, { carrusel:{ ...c, fotos:c.fotos.slice(1) } }, esc), /name="va"/);
});
