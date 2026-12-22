// El asistente del icono flotante. Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { impide, pintaCharla } from '../asistente-view.mjs';
import { confirmaPropuesta, pintaEmpleado, pintaTarjeta, quePasa } from '../empleado-view.mjs';

const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
const turno = (id, encargo, informe, estado = 'listo') => ({ id, encargo, informe, estado, usd:0, pasos:1, inicio:'2026-12-22T14:00:00Z', fin:'2026-12-22T14:01:00Z' });
const datos = extra => ({ ok:true, activo:false, conClaude:true, conEquipo:true, trabajando:false, usdMes:1, topeUsd:12, turnos:[], propuestas:[], actividad:[], aviso:'', indicaciones:'', campanaDia:40, solo:{}, soloDia:{}, ...extra });
const propuesta = (tipo, d, extra) => ({ id:'p1', tipo, titulo:'Título ficticio', motivo:'Porque sí', estado:'propuesta', datos:d, ...extra });

test('la conversación va de la más vieja a la más nueva, escapa el texto y separa la nota del sistema', () => {
  const html = pintaCharla(datos({ turnos:[turno('2', '¿Y <b>hoy</b>?', '**Dos** sesiones; le dejé un mensaje.\n\nRegistro del sistema: este turno no guardó ninguna propuesta.'), turno('1', 'Hola', 'Buenas.')] }), esc);
  assert.ok(html.indexOf('Hola') < html.indexOf('¿Y &lt;b&gt;hoy'));
  assert.match(html, /<p class="asi-el">Dos sesiones; le dejé un mensaje\.<\/p><p class="asi-nota">En esta respuesta no quedó guardada/);
  assert.doesNotMatch(html, /<b>hoy/);
});
test('mientras trabaja enseña qué subagentes van y no ofrece atajos', () => {
  const html = pintaCharla(datos({ trabajando:true, turnos:[turno('1', 'Revise todo', '', 'trabajando')], actividad:[{ agente:'Ventas', estado:'trabajando' }, { agente:'Sesiones', estado:'listo' }] }), esc);
  assert.match(html, /<li class="trabajando">Ventas<\/li><li class="listo">Sesiones<\/li>/);
  assert.doesNotMatch(html, /data-asi-atajo/);
});
test('las propuestas se aprueban ahí mismo; las decididas no salen', () => {
  const html = pintaCharla(datos({ propuestas:[propuesta('tarea', { titulo:'x', fecha:'2026-12-23', detalle:'' }), propuesta('tarea', {}, { id:'p2', estado:'hecha' })] }), esc);
  assert.match(html, /Por aprobar · 1/); assert.match(html, /data-emp-decide="si">Crear tarea/); assert.doesNotMatch(html, /p2/);
});
test('sin el equipo de Claude no ofrece lo que ese servidor todavía no sabe hacer', () => {
  assert.doesNotMatch(pintaCharla(datos({ conEquipo:undefined }), esc), /Cuánto se vendió/);
  assert.match(pintaCharla(datos(), esc), /Cuánto se vendió/);
});
test('dice por qué no puede trabajar', () => {
  assert.match(impide(datos({ conClaude:false })), /clave/); assert.match(impide(datos({ usdMes:12 })), /tope/); assert.equal(impide(datos()), '');
});
test('cerrar o poner en espera dice cada cosa por su nombre, y un tipo desconocido no se puede aprobar', () => {
  assert.equal(quePasa(propuesta('cierre', { como:'espera' })), 'Poner en espera'); assert.equal(quePasa(propuesta('cierre', { como:'cerrar' })), 'Cerrar chat');
  const raro = pintaTarjeta(propuesta('nuevo', {}), esc);
  assert.doesNotMatch(raro, /data-emp-decide="si"/); assert.match(raro, /data-emp-decide="no"/);
  assert.match(pintaEmpleado(datos({ propuestas:[propuesta('nuevo', {})] }), esc), /Título ficticio/);
});
test('lo que sale a clientes se confirma con el texto exacto; un mensaje vacío no sale', async () => {
  const vistos = [], ayuda = { avisa: () => vistos.push('aviso'), confirma: async t => { vistos.push(t); return false; } };
  assert.equal(await confirmaPropuesta(propuesta('mensaje', { linea:'web' }), 'Hola, ficticia', datos(), ayuda), false);
  assert.match(vistos[0], /WhatsApp Web:\n\nHola, ficticia/);
  assert.equal(await confirmaPropuesta(propuesta('mensaje', { linea:'web' }), '', datos(), ayuda), false); assert.equal(vistos[1], 'aviso');
  assert.equal(await confirmaPropuesta(propuesta('tarea', {}), undefined, datos(), ayuda), true);
});
test('cuando todo pide permiso, la pantalla no ofrece «Decide solo»', () => {
  assert.doesNotMatch(pintaEmpleado(datos({ pideSiempre:true }), esc), /data-emp-solo/);
  assert.match(pintaEmpleado(datos(), esc), /data-emp-solo="mensaje"/);
});
test('el icono queda siempre a mano para el administrador de Central', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /boton\.hidden = !n && !conAsistente/);
  assert.match(html, /asistente-view\.mjs\?v=556/);
});
