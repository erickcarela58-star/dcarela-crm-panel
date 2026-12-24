// Al aprobar se enseña lo que contestó el servidor, no «hecho». Datos inventados y sin red.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createEmpleado } from '../empleado-view.mjs';
import { createAsistente } from '../asistente-view.mjs';

const { parseHTML } = createRequire(import.meta.url)('linkedom');
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
const propuesta = extra => ({ id:'p1', turno:'t1', tipo:'tarea', titulo:'Llamar', motivo:'', datos:{ fecha:'2026-12-26' }, estado:'propuesta', resultado:'', created_at:'2026-12-24T12:00:00Z', decidida_at:null, ...extra });
const estado = p => ({ ok:true, activo:false, conClaude:true, trabajando:false, usdMes:0, topeUsd:10, indicaciones:'', campanaDia:25, solo:{}, soloDia:{}, propuestas:[p],
  turnos:[{ id:'t1', hilo:'t1', encargo:'x', estado:'terminado', informe:'Listo', usd:0, inicio:'2026-12-24T12:00:00Z', fin:'2026-12-24T12:01:00Z' }], actividad:[], plan:[] });

async function aprueba(crea, respuesta) {
  const { document, window } = parseHTML('<div id="raiz"></div>'), avisos = [], antes = [globalThis.document, globalThis.setInterval, globalThis.setTimeout];
  const espera = () => new Promise(r => antes[2](r, 5));
  Object.assign(globalThis, { document, setInterval:() => 0 }); globalThis.HTMLElement ||= window.HTMLElement; globalThis.CSS ||= { escape:String };
  try {
    const raiz = document.querySelector('#raiz');
    const v = crea({ esc, llama:async c => c.operation === 'decide' ? respuesta : estado(propuesta()), avisa:(...x) => avisos.push(x), confirma:async () => true, abreChat() {}, visible:() => true, sinPermiso() {}, alCambiar() {} });
    v.monta(raiz); if (v.recibe) { v.recibe(estado(propuesta())); v.abre(true); } else await v.carga();
    await espera();
    const boton = raiz.querySelector('[data-emp-decide="si"]');
    assert.ok(boton, 'la propuesta se puede aprobar');
    boton.dispatchEvent(new window.Event('click', { bubbles:true })); await espera(); await espera();
  } finally { [globalThis.document, globalThis.setInterval] = antes; }
  return avisos;
}
for (const [nombre, crea] of [['empleado', createEmpleado], ['asistente', createAsistente]]) {
  test(nombre + ': al aprobar dice el resultado real', async () => {
    assert.deepEqual(await aprueba(crea, estado(propuesta({ estado:'hecha', resultado:'Guardada sin flyer.' }))), [['Aprobado', 'Guardada sin flyer.']]);
    assert.deepEqual(await aprueba(crea, { ...estado(propuesta()), propuestas:[] }), [['Aprobado', 'Mire abajo cómo va.']]);
  });
  test(nombre + ': sin respuesta clara no dice que falló', async () => {
    assert.equal((await aprueba(crea, { ok:false, red:true, error:'x' }))[0][0], 'Sin confirmación');
    assert.deepEqual(await aprueba(crea, { ok:false, status:409, error:'Ya cambió.' }), [['No se pudo completar', 'Ya cambió.']]);
  });
}
