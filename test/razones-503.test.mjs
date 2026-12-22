import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const pages = ['index.html', 'v2.html'];
const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');

function browserCall(page, body, pedido = {action:'bridgeStatus'}) {
  const source = read(page);
  const start = source.indexOf('async function llamaInterna(');
  const end = source.indexOf('// Las llamadas a la IA', start);
  assert.ok(start >= 0 && end > start);
  const context = {
    auth:{currentUser:{getIdToken:async()=> 'falso'}},
    API:'https://example.test/functions/crmApi', NEGOCIO:'dcarela',
    senalDeLlamada:()=>undefined,
    fetch:async()=>Response.json(body, {status:503}),
  };
  return runInNewContext(source.slice(start,end) + '\nllamaInterna', context)(pedido);
}

test('los 503 de SERVICIOS al crear historias o la estrategia salen en español, no como service_unavailable', async () => {
  const casos = [
    [{action:'contenidoEstrategia', operation:'generar'}, /generar la estrategia.*Ollama/],
    [{action:'contenidoEstrategia'}, /leer la estrategia/],
    [{action:'contenidoHistoriasCrear'}, /crear las historias.*Revise el banco/],
  ];
  for (const page of pages) {
    for (const [pedido, texto] of casos) {
      // Sin la bandera en SERVICIOS: el motivo llega solo en code.
      const cerrada = await browserCall(page, {error:'service_unavailable', code:'migration_in_progress'}, pedido);
      assert.match(cerrada.error, /todavía no está disponible/, page);
      assert.equal(cerrada.code, 'migration_in_progress');
      // IA local apagada u otra caída: SERVICIOS no manda el motivo.
      const caida = await browserCall(page, {error:'service_unavailable', code:null}, pedido);
      assert.match(caida.error, texto, page);
      assert.doesNotMatch(caida.error, /service_unavailable/);
      assert.equal(caida.code, null);
    }
  }
});

test('sin modelo, el asistente dice el motivo que da el servidor', async () => {
  const error = 'El empleado digital todavía no tiene un modelo de IA con el que trabajar.';
  for (const page of pages) assert.equal((await browserCall(page, {error}, {action:'crmEmpleado', operation:'trabaja'})).error, error);
  // SERVICIOS tapa ese motivo; lo que llega es solo el 503.
  for (const page of pages) assert.match((await browserCall(page, {error:'service_unavailable', code:null}, {action:'crmEmpleado', operation:'trabaja'})).error, /falta el modelo de IA\. No se hizo ningún cambio/);
});

test('ambas pantallas guardan el motivo conocido del 503 sin aceptar texto ajeno como código', async () => {
  for (const page of pages) {
    const known = await browserCall(page, {error:'local_server_disconnected',retryable:true});
    assert.equal(known.status,503);
    assert.equal(known.code,'local_server_disconnected');
    const unknown = await browserCall(page, {error:'8095550000 contenido privado'});
    assert.equal(unknown.code,null);
  }
});

test('el sondeo conserva el motivo conocido del 503 y descarta motivos no autorizados', async () => {
  const originalStorage = globalThis.localStorage;
  const originalFetch = globalThis.fetch;
  globalThis.localStorage = {getItem:()=>null};
  try {
    const {rawApi} = await import('../nube-sdk/core.mjs');
    globalThis.fetch = async()=>Response.json({error:'local_server_busy'}, {status:503});
    await assert.rejects(rawApi('/v1/client/poll',{},'falso'), error =>
      error.status===503 && error.code==='local_server_busy');
    globalThis.fetch = async()=>Response.json({error:'8095550000 contenido privado'}, {status:503});
    await assert.rejects(rawApi('/v1/client/poll',{},'falso'), error =>
      error.status===503 && error.code==='503');
  } finally {
    globalThis.fetch=originalFetch;
    globalThis.localStorage=originalStorage;
  }
});

test('el transporte distingue un plazo vencido de un fallo de red sin exponer datos del error', async () => {
  const originalStorage = globalThis.localStorage;
  const originalFetch = globalThis.fetch;
  globalThis.localStorage = {getItem:()=>null};
  try {
    const {rawApi} = await import('../nube-sdk/core.mjs');
    globalThis.fetch = async()=>{throw new DOMException('detalle privado','TimeoutError');};
    await assert.rejects(rawApi('/v1/client/poll',{},'falso'), error =>
      error.code==='deadline-exceeded' && !error.message.includes('detalle privado'));
    globalThis.fetch = async()=>{throw new TypeError('detalle privado');};
    await assert.rejects(rawApi('/v1/client/poll',{},'falso'), error =>
      error.code==='network-request-failed' && !error.message.includes('detalle privado'));
  } finally {
    globalThis.fetch=originalFetch;
    globalThis.localStorage=originalStorage;
  }
});

test('una lectura servida por la copia en la nube avisa al panel; la del servidor no', async () => {
  const originalStorage = globalThis.localStorage;
  const originalFetch = globalThis.fetch;
  globalThis.localStorage = {getItem:()=>null};
  let avisos = 0;
  const originalDispatch = globalThis.dispatchEvent;
  globalThis.dispatchEvent = evento => { if (evento.type === 'dcarela-copia-crm') avisos++; return true; };
  try {
    const {rawApi} = await import('../nube-sdk/core.mjs');
    globalThis.fetch = async()=>Response.json({documents:[]}, {headers:{'X-Dcarela-Source':'crm-copy'}});
    await rawApi('/v1/client/query',{},'falso');
    assert.equal(avisos,1);
    globalThis.fetch = async()=>Response.json({documents:[]});
    await rawApi('/v1/client/query',{},'falso');
    assert.equal(avisos,1);
  } finally {
    globalThis.dispatchEvent = originalDispatch;
    globalThis.fetch=originalFetch;
    globalThis.localStorage=originalStorage;
  }
});
