// Sesiones que salen solas y plantillas de Meta: lo que se lee en pantalla. Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pintaSesiones, diaYHora, creaSesiones } from '../sesiones-redes-view.mjs';
import { pintaBiblioteca, formulario, burbuja, conEjemplos, cuantasVariables, nombreInterno } from '../plantillas-view.mjs';
import { pintaEmpleado } from '../empleado-view.mjs';
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
const ses = x => ({ id:'sr-' + 'a'.repeat(24), cliente:'Ana <b>', categoria:'xv', estado:'programada', total:12, miniaturas:Array(3).fill('data:image/jpeg;base64,QQ=='), fecha:'2027-01-03', hora:'10:00', cumple:'01-03', motivo:'Es su cumpleaños', ...x });

test('el plan dice qué sale, cuándo y por qué, y escapa lo que escribió otra persona', () => {
  const h = pintaSesiones({ ok:true, modo:'sombra', sesiones:[ses()], hechas:[ses({ estado:'fuera', motivo:'El cliente no quiere que se publiquen' })] }, esc);
  for (const t of ['Ana &lt;b&gt;', 'Quinceañera · 12 fotos', 'domingo 3 de enero, 10:00 a. m.', '+9', 'En prueba', 'data-sr="fecha"', 'data-sr="cumple"', 'data-sr="quita"', 'Es su cumpleaños', 'Anteriores · 1']) assert.ok(h.includes(t), t);
  assert.equal(h.split('src="data:image/jpeg;base64,QQ=="').length, 7); assert.doesNotMatch(pintaSesiones({ ok:true, sesiones:[ses({ miniaturas:['javascript:1'] })] }, esc), /<img/);
  assert.equal(diaYHora('mal', '10:00'), ''); assert.equal(pintaSesiones(null, esc), '');
});
test('quitar pide confirmación y manda solo el identificador', async () => {
  const pedidos = []; let si = false;
  const s = creaSesiones({ esc, avisa(){}, cuadro: async () => ({ fecha:'2027-01-05', hora:'18:00', otro:null }), confirma: async () => si, repinta(){}, llama: async p => { pedidos.push(p); return { ok:true, modo:'vivo', sesiones:[ses()], hechas:[] }; } });
  await s.carga(true);
  const b = sr => ({ dataset:{ sr }, disabled:false, closest: () => ({ dataset:{ srId: ses().id } }) });
  await s.clic(b('quita')); assert.equal(pedidos.length, 1); si = true; await s.clic(b('quita'));
  assert.deepEqual(pedidos.at(-1), { action:'sesionesRedes', operation:'quita', id:ses().id });
  await s.clic(b('fecha')); assert.deepEqual(pedidos.at(-1), { action:'sesionesRedes', operation:'fecha', id:ses().id, fecha:'2027-01-05', hora:'18:00' });
});
test('la biblioteca enseña cada plantilla como la verá el cliente y solo deja pedir las que faltan', () => {
  const p = { nombre:'saludo_v1', ocasion:'Saludos', titulo:'Saludo', categoria:'MARKETING', cuerpo:'¡Hola, {{1}}! Bienvenida.', pie:'La Romana', ejemplos:['María'], botones:[{ texto:'Me interesa' }, { texto:'No quiero promociones' }, { texto:'Ver combos', url:'https://dcarelacompufoto.com/combos.html' }], estado:null };
  const h = pintaBiblioteca([p, { ...p, nombre:'otra_v1', titulo:'Otra', estado:'APPROVED' }], esc);
  assert.match(h, /¡Hola, María!/); assert.match(h, /data-tpl-pide="saludo_v1"/); assert.doesNotMatch(h, /data-tpl-pide="otra_v1"/); assert.match(h, /Aprobada/);
  assert.match(formulario(p, esc), /value="Me interesa"/); assert.match(burbuja(p, esc), /↗ Ver combos/);
  assert.equal(cuantasVariables('{{1}} y {{2}} y {{1}}'), 2); assert.equal(conEjemplos('{{1}} {{2}}', ['a']), 'a {{2}}');
  assert.match(nombreInterno('Campaña de Reyes'), /^[a-z0-9_]{3,60}$/);
});
test('la plantilla que propone el agente se ve entera y se aprueba con su botón', () => {
  const h = pintaEmpleado({ turnos:[], conClaude:true, usdMes:0, topeUsd:10, solo:{}, soloDia:{}, campanaDia:0, indicaciones:'', propuestas:[{ id:'p1', tipo:'plantilla', estado:'propuesta', titulo:'Plantilla: Reyes', motivo:'Se acerca', datos:{ cuerpo:'¡Hola, {{1}}! Reyes.', ejemplos:['Ana'], botones:[{ texto:'Me interesa' }] } }] }, esc);
  assert.match(h, /¡Hola, Ana! Reyes\./); assert.match(h, /Enviar a Meta/);
});
