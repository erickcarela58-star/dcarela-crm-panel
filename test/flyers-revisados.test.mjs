// El flyer hecho y su revisión, a la vista antes de aprobar; y la tarea que los revisa, en «IA conectada». Datos inventados.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loVisto, pintaRevision, pintaTarjeta, quePasa } from '../empleado-view.mjs';
import { pintaFicha } from '../sesiones-trabajo-view.mjs';
import { pintaIa } from '../ia-conectada-view.mjs';
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
const ID = '00000000-0000-4000-8000-000000000001', MALO = '<img src=x onerror=alert(1)>';
const propuesta = (datos = {}) => ({ id:ID, tipo:'publicacion', titulo:'Estado de quince', datos:{ canal:'whatsapp_estado', fecha:'2026-12-26', hora:'18:00', texto:'Escríbanos.', idea_visual:'Quinceañera en estudio', ...datos } });
const hecho = revision => propuesta({ flyer_estado:'listo', flyer_pieza:'ce-1', flyer_revision:revision });
const fila = { id:'propuesta:' + ID, fuente:'estados', titulo:'x', estado:'espera', dice:'Espera su aprobación', at:'2026-12-24T12:00:00Z', foto:true, foto_de:'planificador:ce-1' };

test('sin flyer se sigue ofreciendo hacerlo; con flyer, el botón aprueba ese flyer y dice que no publica', () => {
  assert.equal(quePasa(propuesta()), 'Aprobar y hacer el flyer'); assert.match(pintaTarjeta(propuesta(), esc), /Foto o video: Quinceañera/);
  const h = pintaTarjeta(hecho(null), esc);
  assert.equal(quePasa(hecho(null)), 'Aprobar flyer'); assert.match(h, /data-emp-flyer/); assert.match(h, /Aprobar no publica y no sale solo: a su hora, pulse «Publicar ahora»/); assert.doesNotMatch(h, /Foto o video/);
  assert.match(pintaTarjeta(propuesta({ flyer_estado:'haciendo' }), esc), /se está haciendo/);
});
test('al aprobar se dice qué flyer se estaba viendo', () => {
  const p = hecho(null), id = p.datos.flyer_pieza; assert.ok(id);
  // Vale lo que la tarjeta tiene pintado, aunque los datos se hayan renovado por detrás.
  const visto = 'a'.repeat(24), h = pintaTarjeta({ ...p, datos:{ ...p.datos, flyer_visto:visto } }, esc); assert.ok(h.includes('data-flyer="' + id + '" data-visto="' + visto + '"'));
  assert.deepEqual(loVisto({ ...p, datos:{ ...p.datos, flyer_pieza:'ce-nueva' } }, '', { flyer:id, visto }), { flyer:id, visto });
  assert.deepEqual(loVisto(p, '', { flyer:id, visto:'' }), { flyer:id }); assert.doesNotMatch(pintaTarjeta(propuesta(), esc), /data-flyer/);
  assert.deepEqual(loVisto(propuesta(), '', {}), {}); assert.deepEqual(loVisto({ tipo:'mensaje', datos:{} }, 'Hola'), { texto:'Hola' });
});
test('la revisión dice qué encontró, sin dejar pasar código, y nunca quita la decisión', () => {
  assert.match(pintaRevision({ estado:'revisado', motivos:[], avisos:[], resumen:'Quedó bien.' }, esc), /Revisado por la IA.*Quedó bien/);
  const h = pintaTarjeta(hecho({ estado:'no_pasa', motivos:['Hay algo encima de una cara', MALO], avisos:['La foto trae una marca de agua'], vuelta:2 }), esc);
  assert.match(h, /La IA encontró algo/); assert.match(h, /Se rehizo dos veces/); assert.equal(h.match(/<li>/g).length, 3); assert.ok(!h.includes('<img src=x')); assert.match(h, /data-emp-decide="si"/);
  assert.match(pintaRevision({ estado:'pendiente', vuelta:1, antes:'se cambió la foto' }, esc), /Corregido, falta revisarlo.*se cambió la foto/); assert.equal(pintaRevision(null, esc), '');
});
test('en Sesiones de trabajo el flyer sale grande, una vez, junto a su propuesta', () => {
  const h = pintaFicha(fila, null, esc, { ok:true, id:fila.id, decide:true, imagen:'data:image/jpeg;base64,x', propuesta:hecho({ estado:'revisado', motivos:[], avisos:[] }) });
  assert.equal(h.match(/class="trb-grande"/g).length, 1); assert.match(h, /trb-pieza/); assert.doesNotMatch(h, /data-emp-flyer/); assert.match(h, /Aprobar flyer/);
  const pieza = pintaFicha({ ...fila, id:'planificador:ce-2' }, null, esc, { ok:true, id:'planificador:ce-2', decide:true, aprobable:true, imagen:'data:x', texto:'t', canal:'Instagram', fecha:'2026-12-26', hora:'10:00', revision:{ estado:'no_pasa', motivos:['Texto cortado'], avisos:[] } });
  assert.match(pieza, /Texto cortado/); assert.match(pieza, /data-trb-pieza="si"/);
  assert.match(pintaFicha({ ...fila, ir:'contenido' }, null, esc, { ok:true, id:fila.id, decide:true, imagen:'data:x', propuesta:hecho(null) }), /Abrir el Planificador/);
  assert.match(pintaFicha(fila, null, esc, { ok:true, id:fila.id, decide:true, imagen:null, propuesta:hecho(null) }), /data-emp-flyer/, 'si la imagen no llegó, queda el botón');
});
test('revisar flyers solo ofrece modelos que ven y avisa de que salen las fotos', () => {
  const modelo = (agente, id, ve) => ({ agente, id, nombre:'M-' + id, costo:'Bajo', sirve:'x', ...(ve ? { ve } : {}) });
  const t = { clave:'flyers', nombre:'Revisar flyers', que_hace:'Mira.', deja:'Queda.', cada:[60, 120], solo_ve:true, recomendado:{ agente:'claude', modelo:'haiku', por_que:'y' }, agente:'claude', modelo:'haiku', cada_min:60, tope:4, fuera:true };
  const h = pintaIa({ ok:true, puede_cambiar:true, encendido:true, horas:[7, 21], mensajes_dia:12, flyers_dia:24, tope:[1, 8], corredor:{ estado:'bien', dice:'Bien' }, tareas:[t], agentes:[{ clave:'local', nombre:'IA local', donde:'x' }, { clave:'claude', nombre:'Claude', donde:'y' }], modelos:[modelo('local', 'qwen'), modelo('claude', 'haiku', true)], solo_a_mano:[], resumen:null }, esc);
  assert.match(h, /M-haiku · recomendado/); assert.doesNotMatch(h, /M-qwen|IA local/); assert.match(h, /Las fotos salen de su PC/); assert.match(h, /Flyers por vez/); assert.match(h, /12 mensajes y 24 flyers al día/);
});
