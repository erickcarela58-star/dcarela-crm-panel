import test from 'node:test';
import assert from 'node:assert/strict';
import {pintaEmpleado} from '../empleado-view.mjs';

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

test('sin clave, sin créditos o trabajando no deja dar otro encargo', () => {
  const cerrado = extra => /name="encargo"[^>]* disabled/.test(pintaEmpleado(datos(extra), esc));
  assert.equal(cerrado(), false);
  for (const extra of [{conClaude:false},{usdMes:12},{trabajando:true}]) assert.equal(cerrado(extra), true);
  assert.match(pintaEmpleado(datos({conClaude:false,turnos:[]}), esc), /Falta la clave/);
});
