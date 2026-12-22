import test from 'node:test';
import assert from 'node:assert/strict';
import {confirmaPropuesta, pintaEmpleado, pintaTarjeta, quePasa} from '../empleado-view.mjs';

const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
const malo = '</textarea><img src=x onerror=alert(1)>';
const p = (tipo, datos, extra) => ({id:'i-'+tipo,tipo,titulo:malo,motivo:malo,datos,estado:'propuesta',resultado:'',decidida_at:null,...extra});
const datos = extra => ({activo:false,conClaude:true,trabajando:false,usdMes:1,topeUsd:12,indicaciones:malo,campanaDia:25,solo:{mensaje:true,campana:false,estado:false,marketplace:false,publicacion:false,segmento:false,tarea:false},soloDia:{mensaje:12,campana:1,estado:1,marketplace:1,publicacion:6,segmento:3,tarea:10},turnos:[{estado:'listo',informe:malo,usd:.3,inicio:'2026-12-07T13:00:00Z'}],propuestas:[],...extra});

test('cada propuesta se puede aprobar o descartar y nada de un cliente se interpreta como HTML', () => {
  const html = pintaEmpleado(datos({propuestas:[
    p('mensaje',{conversacion:malo,linea:'web',texto:malo,dijo:malo}), p('segmento',{etiqueta:malo,personas:1}),
    p('publicacion',{canal:'instagram',fecha:'2026-12-10',hora:'18:00',texto:malo,idea_visual:malo}), p('tarea',{fecha:'2026-12-08',detalle:malo}),
    p('campana',{ejemplo:malo,personas:30}), p('estado',{texto:malo}), p('marketplace',{descripcion:malo,nombre:malo,precio:450,titulo:malo}),
    p('campana',{ejemplo:malo,personas:30,avance:{total:30,enviados:4,omitidos:1,faltan:25}},{id:'y',estado:'hecha',solo:true}),
    p('tarea',{fecha:'2026-12-08'},{id:'x',estado:'hecha',resultado:malo}),
  ]}), esc);
  assert.doesNotMatch(html, /<img/);
  assert.equal(html.match(/data-emp-decide="si"/g).length, 7);
  assert.equal(html.match(/data-emp-decide="no"/g).length, 7);
  assert.match(html, /1 cliente con/);
  assert.match(html, /decidió solo.*4 de 30 enviados · 1 sin enviar · faltan 25/);
  assert.match(html, /data-emp-solo="mensaje" data-emp-valor="true" aria-pressed="true"/);
  assert.match(html, /data-emp-solo="campana" data-emp-valor="false" aria-pressed="true"/);
});

test('solo trabajando no deja dar otro encargo: sin clave o sin créditos lo decide el servidor', () => {
  const cerrado = extra => /name="encargo"[^>]* disabled/.test(pintaEmpleado(datos(extra), esc));
  for (const extra of [{},{conClaude:false},{usdMes:12}]) assert.equal(cerrado(extra), false);
  assert.equal(cerrado({trabajando:true}), true);
  assert.match(pintaEmpleado(datos({conClaude:false,turnos:[]}), esc), /Falta la clave/);
});

const pieza = (accion, extra) => p('pieza', {pieza:'c1',accion,canal:'instagram',categoria:'xv',formato:'carrusel',titular:malo,texto:malo,fecha:'2026-12-26',hora:'18:00',cambios:{},...extra});
test('la pieza del Planificador dice qué hará su botón, enseña el flyer y todo lo que va a salir', () => {
  for (const [accion, boton] of [['aprobar','Aprobar'],['rechazar','Rechazar pieza'],['cambiar','Guardar cambio'],['publicar','Publicar']]) assert.equal(quePasa(pieza(accion)), boton);
  assert.equal(quePasa(pieza('constructor')), '');
  const html = pintaTarjeta(pieza('publicar'), esc);
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /Instagram · Carrusel · 2026-12-26 18:00/);
  assert.match(html, /data-emp-flyer/);
  assert.match(pintaTarjeta(pieza('cambiar', {cambios:{texto:'x',hora:'19:00'}}), esc), /Cambia: el texto y la hora/);
  assert.equal(quePasa(p('colaboracion', {categoria:'xv',cuentas:['una']})), 'Crear flyer');
  assert.match(pintaTarjeta(p('colaboracion', {categoria:'xv',cuentas:['una','otra']}), esc), /Con @una y @otra/);
});
test('solo publicar una pieza se confirma otra vez, con la red y el texto exacto', async () => {
  const dicho = [], hace = {avisa(){},confirma:async (t, o) => { dicho.push([t, o.si]); return false; }};
  assert.equal(await confirmaPropuesta(pieza('publicar', {texto:'Feliz XV'}), undefined, {}, hace), false);
  assert.match(dicho[0][0], /Instagram.*\n\nCarrusel\n\nFeliz XV/s);
  assert.equal(dicho[0][1], 'Publicar');
  for (const a of ['aprobar','rechazar','cambiar']) assert.equal(await confirmaPropuesta(pieza(a), undefined, {}, hace), true);
  assert.equal(dicho.length, 1);
});
