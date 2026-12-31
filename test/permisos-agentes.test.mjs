import test from 'node:test';
import assert from 'node:assert/strict';
import { modosDe, modoDe, tiposPara, pintaPermisos, avisoDeOmitir } from '../permisos-agentes.mjs';
import { AGENTES } from '../agentes-view.mjs';

const de = clave => AGENTES.find(a => a.clave === clave), nada = { mensaje:false, campana:false, estado:false, marketplace:false, publicacion:false, segmento:false, tarea:false };
const cerrado = { solo:nada, libre:false, pideSiempre:true, puedeLibre:true, porAgente:true }, abierto = (...t) => ({ ...cerrado, libre:true, pideSiempre:false, solo:{ ...nada, ...Object.fromEntries(t.map(x => [x, true])) } });
test('cada modo dice todos los tipos del agente y ninguno de otro, y deja justo ese modo', () => {
  for (const a of AGENTES) for (const modo of Object.keys(modosDe(a))) {
    const tipos = tiposPara(a, modo);
    assert.deepEqual(Object.keys(tipos), [...a.tipos]);
    assert.equal(modoDe(a, abierto(...Object.keys(tipos).filter(t => tipos[t]))), modo);
  }
  assert.deepEqual(tiposPara(de('publicaciones'), 'aceptar'), { publicacion:false, estado:false, marketplace:false });
});
test('con el permiso general apagado nada cuenta como concedido', () => assert.equal(modoDe(de('atencion'), { ...cerrado, solo:{ ...nada, mensaje:true } }), 'aceptar'));
test('«Auto» nunca suelta algo que llegue a la calle', () => {
  for (const a of AGENTES) for (const t of modosDe(a).auto || []) assert.ok(!['mensaje', 'campana', 'estado', 'marketplace'].includes(t));
});
test('se pinta lo que hay; con la IA gratuita solo queda «Aceptar», y sin dato no se enseña', () => {
  const esc = String;
  assert.equal(pintaPermisos(de('atencion'), null, esc), '');
  assert.equal(pintaPermisos(de('campanas'), { ...cerrado, porAgente:undefined }, esc), '', 'servidor anterior');
  assert.match(pintaPermisos(de('campanas'), abierto('segmento'), esc), /campanas:auto" aria-pressed="true"/);
  assert.match(pintaPermisos(de('campanas'), abierto('campana'), esc), /elegidos a mano/);
  assert.match(pintaPermisos(de('campanas'), { ...cerrado, puedeLibre:false }, esc), /campanas:omitir" aria-pressed="false" disabled/);
  assert.match(avisoDeOmitir(de('atencion'), { ...cerrado, soloDia:{ mensaje:12 } }), /hasta 12 al día/);
});
