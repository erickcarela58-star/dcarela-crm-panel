import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source = readFileSync(new URL('../crm-diagnostics.js', import.meta.url), 'utf8');
const launch = saved => {
  const handlers = new Map();
  let value = saved;
  const host = {
    navigator:{onLine:true},
    localStorage:{getItem:()=>value, setItem:(_key,next)=>{value=next;}},
    addEventListener:(name,fn)=>handlers.set(name,fn),
  };
  runInNewContext(source,host);
  return {api:host.DcarelaDiagnostics,handlers,saved:()=>value};
};

test('los eventos sobreviven a recargar sin guardar datos de chats ni detalles libres', () => {
  const first=launch(null);
  first.api.record('api_error',{component:'crmApi',action:'sendText',status:503,code:'session_unavailable',phone:'8095550000',body:'contenido privado',detail:'token secreto'});
  const raw=first.saved();
  assert.equal(raw.includes('8095550000'),false);
  assert.equal(raw.includes('contenido privado'),false);
  assert.equal(raw.includes('token secreto'),false);
  first.api.record('api_error',{component:'crmApi',code:'8095550000'});
  assert.equal(first.saved().includes('8095550000'),false);
  const second=launch(raw);
  assert.deepEqual({...second.api.entries()[0]}, {at:second.api.entries()[0].at,type:'api_error',component:'crmApi',lane:'',action:'sendText',code:'session_unavailable',status:503,count:1});
});

test('un fallo repetido se agrupa y un evento ajeno o caducado se descarta', () => {
  const old=new Date(Date.now()-8*24*60*60*1000).toISOString();
  const loaded=launch(JSON.stringify([{at:old,type:'api_error',code:'old'},{at:new Date().toISOString(),type:'unknown',phone:'8095550000'}]));
  assert.equal(loaded.api.entries().length,0);
  loaded.api.record('sync_error',{component:'poll',lane:'messages',status:503,code:'unavailable'});
  loaded.api.record('sync_error',{component:'poll',lane:'messages',status:503,code:'unavailable'});
  assert.equal(loaded.api.entries()[0].count,2);
  assert.equal(loaded.api.entries().length,1);
});

test('los errores de JavaScript se reducen al nombre del error', () => {
  const page=launch(null);
  page.handlers.get('error')({error:{name:'TypeError',message:'texto privado',stack:'pila privada'}});
  const log=page.saved();
  assert.match(log,/TypeError/);
  assert.equal(log.includes('texto privado'),false);
  assert.equal(log.includes('pila privada'),false);
});

test('las renovaciones sanas del canal no desplazan errores del registro', () => {
  const page=launch(null);
  page.api.record('live_ready',{component:'crmLive'});
  page.api.record('api_error',{component:'crmApi',status:503,code:'unavailable'});
  for(let i=0;i<100;i++)page.api.record('live_ready',{component:'crmLive'});
  assert.equal(page.api.entries().length,2);
  assert.equal(page.api.entries()[0].type,'api_error');
  page.api.record('live_error',{component:'crmLive',code:'unavailable'});
  page.api.record('live_ready',{component:'crmLive'});
  assert.equal(page.api.entries().filter(row=>row.type==='live_ready').length,2);
});

test('compacta conexiones normales ya guardadas sin borrar fallos', () => {
  const at=new Date().toISOString();
  const rows=['live_ready','api_error','live_ready','live_error','live_ready']
    .map(type=>({at,type,component:'crmLive'}));
  const page=launch(JSON.stringify(rows));
  assert.deepEqual(Array.from(page.api.entries(),row=>row.type),
    ['live_ready','api_error','live_error','live_ready']);
});

test('el registro dice qué hacer y junta lo repetido con su comienzo', async () => {
  const {agrupa, queHacer}=await import('../crm-diagnostics-view.mjs');
  assert.match(queHacer({type:'api_error',action:'sendText',status:504}),/si el mensaje salió/);
  assert.match(queHacer({type:'api_error',action:'data',status:401}),/vuelva a entrar/);
  assert.match(queHacer({type:'api_error',action:'x',status:503,code:'migration_in_progress'}),/cerrada/);
  const e={type:'sync_error',lane:'chat',equipo:'A',count:2};
  const [uno,...resto]=agrupa([{...e,at:'2026-12-06T12:00:00Z'},{...e,at:'2026-12-06T10:00:00Z'}]);
  assert.equal(resto.length,0);assert.equal(uno.count,4);assert.equal(uno.desde,'2026-12-06T10:00:00.000Z');
  assert.equal(agrupa([{...e,at:'2026-12-06T12:00:00Z'},{...e,equipo:'B',at:'2026-12-06T12:00:00Z'}]).length,2);
});
