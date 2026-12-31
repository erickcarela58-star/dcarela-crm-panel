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
  assert.ok(html.indexOf('>Ventas<') > 0 && html.indexOf('>Ventas<') < html.indexOf('>Sesiones<'));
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
  assert.match(html, /asistente-view\.mjs\?v=579/);
});
test('los trabajos completos de marketing se ofrecen solo con el equipo', () => {
  assert.match(pintaCharla(datos(), esc), /Prepare las publicaciones de esta semana/);
  assert.doesNotMatch(pintaCharla(datos({ conEquipo:false }), esc), /Prepare las publicaciones|Revise los anuncios/);
});
const REDES = { categoria:'Navidad', texto:'Texto <b>ficticio</b>', redes:['instagram_historia', 'facebook_muro'], fotos:[{ id:'f1', titulo:'Familia "ficticia"', url:'https://example.test/a.jpg?x=1&y=2' }, { id:'f2', titulo:'Rara', url:'javascript:alert(1)' }] };
test('la propuesta de redes enseña las fotos, el texto y dónde saldrá', () => {
  const html = pintaTarjeta(propuesta('redes', REDES), esc);
  assert.match(html, /<img [^>]*src="https:\/\/example\.test\/a\.jpg\?x=1&amp;y=2"/); assert.match(html, /alt="Familia &quot;ficticia&quot;"/);
  assert.doesNotMatch(html, /javascript:|<b>ficticio/); assert.match(html, /Rara/);
  assert.match(html, /Historia de Instagram/); assert.match(html, /Muro de Facebook/); assert.doesNotMatch(html, /Muro de Instagram/); assert.match(html, /Navidad/);
  assert.match(html, /data-emp-decide="si">Publicar</);
  assert.doesNotMatch(pintaTarjeta(propuesta('redes', { texto:'x' }), esc), /undefined|NaN/);
});
test('publicar en redes se confirma con las redes de verdad, cuántas fotos y el texto', async () => {
  const vistos = [], ayuda = { avisa: t => vistos.push(t), confirma: async t => { vistos.push(t); return true; } };
  assert.equal(await confirmaPropuesta(propuesta('redes', REDES), undefined, datos(), ayuda), true);
  assert.match(vistos[0], /^Se publica en Instagram y Facebook/); assert.match(vistos[0], /2 fotos/); assert.match(vistos[0], /Texto <b>ficticio/);
  await confirmaPropuesta(propuesta('redes', { ...REDES, redes:['facebook_muro'] }), undefined, datos(), ayuda); assert.match(vistos[1], /^Se publica en Facebook[^y]*\n/);
  assert.equal(await confirmaPropuesta(propuesta('redes', { ...REDES, redes:[] }), undefined, datos(), ayuda), false);
});
test('redes siempre pide permiso: el servidor viejo no la ofrece como «Decide solo»', () => {
  const html = pintaEmpleado(datos({ soloDia:{ mensaje:5 } }), esc);
  assert.match(html, /Instagram y Facebook/); assert.doesNotMatch(html, /data-emp-solo="redes"/);
});
// 29/12: el botón pasó a la cabecera para no tapar nada; por lo mismo ya no hace falta dejar margen al final de cada pantalla.
test('el botón del asistente va en la cabecera: nada reserva una franja que corte la ficha, y su fondo es opaco', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /con-buzon #ficha\s*\{/); assert.doesNotMatch(html, /body\.con-buzon [^{]*\{padding/); assert.doesNotMatch(html, /\.atn-boton\{[^}]*position:fixed/);
  assert.match(html, /\.atn-boton:hover,\.atn-boton\[aria-expanded="true"\]\{background:linear-gradient\(var\(--boton-hover\),var\(--boton-hover\)\) var\(--panel\)\}/);
  assert.equal(html, readFileSync(new URL('../v2.html', import.meta.url), 'utf8'));
});
test('desde la respuesta se abre el chat de cada persona nombrada, con el nombre escapado', () => {
  const html = pintaCharla(datos({ turnos:[{ ...turno('1', '¿Quién espera?', 'Dos personas.'), chats:[{ id:'c1', nombre:'Ana <i>' }, { id:'c2', nombre:'Cliente que termina en 1234' }, { id:'', nombre:'x' }] }] }), esc);
  assert.match(html, /data-emp-chat="c1"[^>]*>Ana &lt;i&gt;</); assert.match(html, /data-emp-chat="c2"/); assert.equal(html.match(/data-emp-chat/g).length, 2);
  assert.doesNotMatch(pintaCharla(datos({ turnos:[turno('1', 'Hola', 'Buenas.')] }), esc), /data-emp-chat/);
});
test('al llegar al tope sigue si el servidor tiene la IA gratuita', () => {
  assert.equal(impide(datos({ usdMes:50, topeUsd:50, sigueGratis:true })), ''); assert.match(impide(datos({ usdMes:50, topeUsd:50 })), /tope/);
});
