import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createContext, runInContext } from 'node:vm';
import { memoriaReciente, mismasFilas } from '../panel-fluidez.mjs';
import { puntosDelDia, estadoCita } from '../panel-vistas.mjs';
import { avisoDeCitaHtml } from '../no-entregado.mjs';
import { chipChoque, choquesPorFicha } from '../agenda-horas-view.mjs';
import { chipPago } from '../agenda-pagos.mjs';

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const original = page.slice(page.indexOf('function instante(v)'), page.indexOf('// Un mensaje sin fecha legible'));
const readCode = page.slice(page.indexOf('const lecturasCrmEnCurso'), page.indexOf('// Abrir un chat lo marca como leido.'));
const messageCode = page.slice(page.indexOf('function aplicaMensajes('), page.indexOf('const CAMPOS_MENSAJE_CRM_WEB'));

test('la consulta viva y Pendientes incluyen las conversaciones WhatsApp antiguas', () => {
  for (const file of ['index.html','v2.html']) {
    const html=readFileSync(new URL('../'+file,import.meta.url),'utf8');
    const queries=[];
    const context=createContext({CRM_WEB_RECUPERADO:true,NEGOCIO:'dcarela',db:{},
      auth:{currentUser:{uid:'owner'}},paraPendientesCrm:null,
      collection:(_,name)=>name,where:(field,op,value)=>({field,op,value}),
      select:(...fields)=>({select:fields}),orderBy:(field,direction)=>({orderBy:[field,direction]}),
      limit:value=>({limit:value}),query:(name,...constraints)=>({name,constraints}),
      onSnapshot:q=>{queries.push(q);return()=>{};}});
    const start=html.indexOf('const CAMPOS_CRM_WEB =');
    const end=html.indexOf('function padronCrmWeb()',start);
    runInContext(html.slice(start,end),context);
    const live=context.consultaConversaciones();
    const pendingStart=html.indexOf('function escuchaPendientesCrmWeb()');
    const pendingEnd=html.indexOf('function aplicaConvsCrmWeb(',pendingStart);
    runInContext(html.slice(pendingStart,pendingEnd),context);
    context.escuchaPendientesCrmWeb();
    for(const q of [live,...queries]){
      const sources=q.constraints.find(c=>c.field==='source'&&c.op==='in')?.value;
      assert.deepEqual([...sources].sort(),['whatsapp','whatsapp_cloud','whatsapp_qr']);
    }
  }
});

test('la Agenda actualiza sus fichas en otra sesión y una carga vieja no las resucita', async () => {
  for (const file of ['index.html','v2.html']) {
    const html=readFileSync(new URL('../'+file,import.meta.url),'utf8');
    let manualChange, applied=[], finishRoster, stopped=false;
    const historical=new Promise(resolve=>{finishRoster=resolve;});
    const context=createContext({CRM_WEB_RECUPERADO:true,NEGOCIO:'dcarela',db:{},
      auth:{currentUser:{uid:'owner'}},convsDesdeServidor:true,paraAgendaManualCrm:null,
      collection:(_,name)=>name,where:(field,op,value)=>({field,op,value}),
      select:(...fields)=>({select:fields}),orderBy:(field,direction)=>({orderBy:[field,direction]}),
      limit:value=>({limit:value}),query:(name,...constraints)=>({name,constraints}),
      onSnapshot:(q,callback)=>{manualChange=callback;context.manualQuery=q;return()=>{stopped=true;};},
      getDocs:()=>historical,aplicaConversaciones:s=>{applied=s.docs;}});
    const start=html.indexOf('const CAMPOS_CRM_WEB =');
    const end=html.indexOf('function detieneRespaldoConvs()',start);
    runInContext(html.slice(start,end),context);
    context.escuchaAgendaManualCrmWeb();
    assert.deepEqual(JSON.parse(JSON.stringify(context.manualQuery.constraints.filter(x=>x.field))),[
      {field:'business_id',op:'==',value:'dcarela'},
      {field:'source',op:'==',value:'agenda_manual'},
    ]);
    const manual=(at)=>({id:'manual-1',data:()=>({source:'agenda_manual',scheduled_at:at})});
    const wa={id:'qr-1',data:()=>({source:'whatsapp_qr',unread:0})};
    manualChange({docs:[manual('2026-12-06T10:00:00Z')],metadata:{fromCache:false}});
    assert.equal(applied.find(row=>row.id==='manual-1').data().scheduled_at,'2026-12-06T10:00:00Z');
    manualChange({docs:[manual('2026-12-06T11:00:00Z')],metadata:{fromCache:false}});
    assert.equal(applied.find(row=>row.id==='manual-1').data().scheduled_at,'2026-12-06T11:00:00Z');
    context.aplicaConvsCrmWeb({docs:[wa],metadata:{fromCache:false}},'en vivo');
    manualChange({docs:[],metadata:{fromCache:false}});
    assert.equal(applied.some(row=>row.id==='manual-1'),false);
    finishRoster({docs:[manual('2026-12-06T10:00:00Z'),wa]});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(applied.some(row=>row.id==='manual-1'),false);
    context.detieneAgendaManualCrmWeb();
    assert.equal(stopped,true);
  }
});

test('ambas entradas del CRM evitan reutilizar el SDK anterior y cargan un solo módulo compartido', () => {
  const oldRevision = '496';
  const modules = ['auth', 'firestore'];
  const coreUrls = new Set();
  for (const file of ['index.html', 'v2.html']) {
    const html = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    const [, importMap] = html.match(/id="dcarela-local-cloud">([^<]+)</);
    const {imports} = JSON.parse(importMap);
    for (const module of modules) {
      const source = imports[`https://www.gstatic.com/firebasejs/10.14.1/firebase-${module}.js`];
      const url = new URL(source, 'https://crm.test/');
      assert.notEqual(url.searchParams.get('v'), oldRevision);
      const content = readFileSync(new URL('..' + url.pathname, import.meta.url), 'utf8');
      const [, dependency] = content.match(/from '(\.\/core\.mjs\?v=\d+)'/);
      const core = new URL(dependency, url);
      assert.equal(core.searchParams.get('v'), url.searchParams.get('v'));
      coreUrls.add(core.href);
    }
  }
  assert.equal(coreUrls.size, 1);
});

test('el estado de conexión y envío queda accesible sin dibujar una barra visible', () => {
  const {version} = JSON.parse(readFileSync(new URL('../app-version.json', import.meta.url), 'utf8'));
  for (const file of ['index.html', 'v2.html']) {
    const html = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    assert.equal(html.match(/const VERSION_CARGADA = '([^']+)'/)?.[1], version);
    assert.doesNotMatch(html, /id="estadoConexion"|id="punto"/);
    assert.match(html, /class="crm-solo-lector" id="estadoTexto" role="status" aria-live="polite"/);
    assert.match(html, /\.crm-solo-lector\{[^}]*clip:rect\(0,0,0,0\)!important/);
    assert.match(html, /id="waManualEstado" role="status"/);
  }
});

function fixture({historical=false} = {}) {
  const last = '2026-12-01T19:00:00Z';
  const chat = { id:'qr1', unread:2, unread_count:2, last_customer_reply_at:last, last_message_at:last };
  if (historical) chat._id = 'ficha-central-qr1';
  const documentId = chat._id || chat.id;
  const rows = new Map([[documentId, { id:documentId, data:() => ({ ...chat }) }]]);
  const actions = [], reintentos = new Map();
  const context = createContext({
    CRM_WEB_RECUPERADO:true, sel:{ ...chat }, MSGS:[], document:{ hidden:false }, vistaActual:'conversations',
    chatTapado:()=>false,
    NEGOCIO:'dcarela', escuchaMsgId:chat.id, msgsDesdeServidor:false, auth:{ currentUser:{} },
    rosterCrmWeb:{ rows }, sucursalEnConsulta:branch=>branch!=='dcarela',
    buscaConv:id=>id===documentId?chat:null, pintaCuentas(){}, pintaChats(){}, pintaMensajes(){}, pintaComboCatalogo(){},
    mismasFilas, MSGS_RECIENTES:memoriaReciente(5),
    citaHistorial:null, actualizaEstadoSincronizacion(){}, instanteMsg:m=>Date.parse(m.created_at),
    setTimeout(fn, ms){const id = Symbol(); reintentos.set(id, {fn, ms}); return id;},
    clearTimeout:id=>reintentos.delete(id),
    async llama(req) { actions.push(req); return { ok:true, read_confirmed:true }; },
  });
  runInContext(original + readCode + messageCode, context);
  const feed = (created_at = last, fromCache = false) => context.aplicaMensajes(
    { docs:[{ id:'m1', data:()=>({ direction:'in', created_at }) }], metadata:{ fromCache } }, chat.id
  );
  return {context, chat, rows, actions, feed, last, documentId, reintentos};
}

test('en el teléfono, con la lista delante, el chat que quedó detrás no se da por leído', async () => {
  const {context, actions, feed} = fixture();
  context.chatTapado = () => true;
  feed();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(actions.length, 0);
  context.chatTapado = () => false;
  await context.marcaLeidoCrm();
  assert.equal(actions.length, 1);
});

test('carga visible y reciente confirma la lectura y actualiza la fila', async () => {
  const {context, actions, rows, chat, feed, last} = fixture();
  feed(last,true);
  feed('2026-12-01T18:50:00Z');
  assert.equal(actions.length,0);
  context.document.hidden = true;
  feed();
  assert.equal(actions.length,0);
  context.document.hidden = false;
  feed();
  await context.marcaLeidoCrm();
  assert.equal(actions.length,1);
  assert.equal(actions[0].action,'updateLead');
  assert.equal(actions[0].fields.unread,0);
  assert.deepEqual([...actions[0].unread_observed],[2,Date.parse(last),Date.parse(last)]);
  assert.equal(chat.unread,0);
  assert.equal(context.sel.unread,0);
  assert.equal(rows.get(chat.id).data().unread,0);
});

test('una ficha con unread cero y unread_count pendiente confirma su lectura al abrirse', async () => {
  const {context,chat,actions,feed,last,rows} = fixture();
  chat.unread=0; chat.unread_count=3;
  context.sel.unread=0; context.sel.unread_count=3;
  feed();
  await context.marcaLeidoCrm();
  assert.equal(actions.length,1);
  assert.deepEqual([...actions[0].unread_observed],[3,Date.parse(last),Date.parse(last)]);
  assert.equal(rows.get(chat.id).data().unread_count,0);
  assert.equal(context.sel.unread_count,0);
});

test('un rechazo o un mensaje posterior conserva lo pendiente', async () => {
  const {context, chat, feed} = fixture();
  context.llama = async () => ({ok:false,status:409});
  feed();
  await context.marcaLeidoCrm();
  assert.equal(chat.unread,2);
  const recent = '2026-12-01T19:12:00Z';
  context.llama = async () => {
    Object.assign(chat,{unread:3,last_message_at:recent,last_customer_reply_at:recent});
    Object.assign(context.sel,chat);
    return {ok:true,read_confirmed:true};
  };
  await context.marcaLeidoCrm();
  assert.equal(chat.unread,3);
  assert.equal(context.sel.unread,3);
});

test('un chat antiguo confirma la lectura sobre su documento aunque los mensajes usen otro identificador', async () => {
  const {context, chat, rows, actions, feed, last, documentId} = fixture({historical:true});
  context.escuchaMsgId = 'otro-chat';
  feed(last);
  await context.marcaLeidoCrm();
  assert.equal(actions.length,0);
  context.escuchaMsgId = chat.id;
  feed(last);
  await context.marcaLeidoCrm();
  assert.equal(actions.length,1);
  assert.equal(actions[0].conversation_id,documentId);
  assert.equal(chat.unread,0);
  assert.equal(rows.get(documentId).data().unread,0);
});

test('la escucha y su respaldo consultan el alias y el ID de la ficha con el mismo alcance', () => {
  const {context, chat, documentId} = fixture({historical:true});
  const constraint = type => (...args) => ({type, args});
  Object.assign(context, {
    memoriaReciente, db:{}, collection:(_db,name)=>name, query:(name,...constraints)=>({name,constraints}),
    where:constraint('where'), select:constraint('select'), orderBy:constraint('orderBy'), limit:constraint('limit')
  });
  const start = page.indexOf('const CAMPOS_MENSAJE_CRM_WEB');
  const end = page.indexOf('async function sondeaMensajes(',start);
  runInContext(page.slice(start,end),context);
  const actual = context.consultaMensajesChat(chat.id);
  const respaldo = context.consultaMensajesChat(chat.id,true);
  const filtros = constraints => JSON.parse(JSON.stringify(constraints.filter(c=>c.type==='where').map(c=>c.args)));
  assert.deepEqual(filtros(actual.constraints),[['business_id','==','dcarela'],['conversation_id','in',[chat.id,documentId]]]);
  assert.deepEqual(filtros(respaldo.constraints),filtros(actual.constraints));
  assert.equal(actual.constraints.some(c=>c.type==='orderBy'),true);
  assert.equal(respaldo.constraints.some(c=>c.type==='orderBy'),false);
  context.sel._id = chat.id;
  assert.deepEqual(filtros(context.consultaMensajesChat(chat.id).constraints),[
    ['business_id','==','dcarela'],['conversation_id','==',chat.id]
  ]);
});

test('si se pierde el acuse, lo reintenta en el chat abierto sin esperar un cambio de mensajes', async () => {
  const {context, chat, actions, feed, reintentos} = fixture({historical:true});
  const confirmar = context.llama;
  context.llama = async req => actions.length ? confirmar(req) : (actions.push(req), {ok:false,status:503});
  feed();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(chat.unread,2);
  assert.equal(reintentos.size,1);
  feed();
  assert.equal(actions.length,1);
  const [{fn, ms}] = reintentos.values();
  assert.equal(ms,5000);
  fn();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(chat.unread,0);
  assert.equal(actions.length,2);
  assert.deepEqual(actions[0].unread_observed,actions[1].unread_observed);
});

test('si otro mensaje llega durante el acuse, se confirma solo después de verlo', async () => {
  const {context, chat, actions, feed} = fixture({historical:true});
  const confirmar = context.llama;
  let responder;
  context.llama = req => actions.length ? confirmar(req) : new Promise(resolve=>{
    actions.push(req);
    responder = resolve;
  });
  feed();
  const nuevo = '2026-12-01T19:12:00Z';
  Object.assign(chat,{unread:3,last_message_at:nuevo,last_customer_reply_at:nuevo});
  Object.assign(context.sel,chat);
  feed(nuevo);
  assert.equal(actions.length,1);
  responder({ok:false,status:409});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(actions.length,2);
  assert.deepEqual([...actions[1].unread_observed],[3,Date.parse(nuevo),Date.parse(nuevo)]);
  assert.equal(chat.unread,0);
});

test('el padrón histórico lento conserva la lectura reciente de un chat', async () => {
  const start = page.indexOf('let rosterCrmWeb = null;');
  const end = page.indexOf('function detieneRespaldoConvs()',start);
  let finishRoster;
  let applied;
  const historical = new Promise(resolve=>{finishRoster=resolve;});
  const context = createContext({CRM_WEB_RECUPERADO:true,convsDesdeServidor:true,auth:{currentUser:{uid:'owner'}},getDocs:()=>historical,
    aplicaConversaciones:snapshot=>{applied=snapshot.docs;},db:{},NEGOCIO:'dcarela',collection(){},query(){},where(){},select(){}});
  runInContext(`const CAMPOS_CRM_WEB=[];\n${page.slice(start,end)}`,context);
  const doc = (id,unread) => ({id,data:()=>({unread})});
  context.aplicaConvsCrmWeb({docs:[doc('chat',0)]},'en vivo');
  context.aplicaConvsCrmWeb({docs:[doc('chat',1)]},'en vivo');
  finishRoster({docs:[doc('chat',0),doc('anterior',2)]});
  await historical;
  assert.equal(applied.find(row=>row.id==='chat').data().unread,1);
  assert.equal(applied.find(row=>row.id==='anterior').data().unread,2);
});

test('la lista remota de pendientes corrige chats antiguos y prevalece sobre una carga histórica lenta', async () => {
  const start = page.indexOf('let rosterCrmWeb = null;');
  const end = page.indexOf('function detieneRespaldoConvs()',start);
  let finishRoster, applied;
  const historical = new Promise(resolve=>{finishRoster=resolve;});
  const context = createContext({CRM_WEB_RECUPERADO:true,convsDesdeServidor:true,
    auth:{currentUser:{uid:'owner'}},getDocs:()=>historical,aplicaConversaciones:s=>{applied=s.docs;},
    db:{},NEGOCIO:'dcarela',collection(){},query(){},where(){},select(){}});
  runInContext(`const CAMPOS_CRM_WEB=[];\n${page.slice(start,end)}`,context);
  const doc = (id,unread,source='whatsapp_qr',fields={}) => ({id,data:()=>({source,unread,unread_count:unread,...fields})});
  const row = id => applied.find(doc=>doc.id===id)?.data();
  context.aplicaConvsCrmWeb({docs:[doc('reciente',1)],metadata:{fromCache:false}},'en vivo');
  context.aplicaPendientesCrmWeb({docs:[],metadata:{fromCache:false}});
  finishRoster({docs:[doc('antiguo',2,'whatsapp'),doc('otra-fuente',3,'marketplace')]});
  await historical;
  assert.equal(row('antiguo').unread,0);
  assert.equal(row('antiguo').unread_count,0);
  assert.equal(row('reciente').unread,1);
  assert.equal(row('otra-fuente').unread,3);
  const last='2026-12-02T20:00:02Z';
  context.aplicaPendientesCrmWeb({docs:[doc('antiguo',1,'whatsapp',{last_inbound_at:last})]});
  assert.equal(row('antiguo').unread,1);
  assert.equal(row('antiguo').last_inbound_at,last);
  context.aplicaPendientesCrmWeb({docs:[],metadata:{fromCache:true}});
  assert.equal(row('antiguo').unread,1);
  context.aplicaPendientesCrmWeb({docs:[]});
  assert.equal(row('antiguo').unread,0);
});

test('un sondeo de Pendientes lento deja actualizar el chat abierto', async () => {
  const raw = readFileSync(new URL('../nube-sdk/core.mjs', import.meta.url),'utf8');
  const watcher = raw.slice(raw.indexOf('const watches=new Map()')).replace('export function watch','function watch');
  let id=0, finishPending;
  const calls=[], updates=[];
  const context=createContext({crypto:{randomUUID:()=>String(++id)},setInterval:()=>1,clearInterval(){},AbortSignal,
    queryBody:ref=>({collection:ref.path}),snapshot:x=>x,querySnapshot:x=>x,
    api:async (_path,{queries})=>{
      calls.push(queries);
      if(queries[0].collection) await new Promise(resolve=>{finishPending=resolve;});
      return {results:queries.map(({id})=>({id,hash:id,value:id}))};
    }});
  runInContext(watcher,context);
  const pending=context.watch({type:'query',path:'crm_conversations',
    constraints:[{type:'where',field:'unread',op:'>',value:0}]},s=>updates.push(s));
  const chat=context.watch({type:'document',path:'crm_messages/demo'},s=>updates.push(s));
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls.length,2);
  assert.deepEqual(updates,['2']);
  finishPending();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(updates,['2','1']);
  pending();chat();
});

test('un listado de conversaciones lento no bloquea la consulta del chat seleccionado', async () => {
  const raw = readFileSync(new URL('../nube-sdk/core.mjs', import.meta.url),'utf8');
  const watcher = raw.slice(raw.indexOf('const watches=new Map()')).replace('export function watch','function watch');
  let id=0, releaseRoster;
  const updates=[];
  const context=createContext({crypto:{randomUUID:()=>String(++id)},setInterval:()=>1,clearInterval(){},AbortSignal,
    queryBody:ref=>({collection:ref.path}),querySnapshot:data=>data,
    api:async (_path,{queries})=>{
      if(queries[0].collection==='crm_conversations') await new Promise(resolve=>{releaseRoster=resolve;});
      return {results:queries.map(query=>({id:query.id,hash:query.id,value:query.collection}))};
    }});
  runInContext(watcher,context);
  const stopRoster=context.watch({type:'query',path:'crm_conversations'},value=>updates.push(value));
  const stopChat=context.watch({type:'query',path:'crm_messages'},value=>updates.push(value));
  try {
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(updates,['crm_messages']);
    releaseRoster();
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(updates,['crm_messages','crm_conversations']);
  } finally { stopRoster();stopChat(); }
});

test('un sondeo colgado se cancela y una respuesta parcial activa la recuperación', async () => {
  const raw = readFileSync(new URL('../nube-sdk/core.mjs', import.meta.url),'utf8');
  const watcher = raw.slice(raw.indexOf('const watches=new Map()')).replace('export function watch','function watch');
  let calls=0;
  const errors=[];
  const context=createContext({crypto:{randomUUID:()=>String(++calls)},setInterval:()=>1,clearInterval(){},
    AbortSignal:{timeout:()=>AbortSignal.timeout(12)},snapshot:x=>x,
    api:async (_path,_request,signal)=>{
      if(errors.length)return {results:[]};
      return new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));
    }});
  runInContext(watcher,context);
  const unwatch=context.watch({type:'document',path:'crm_conversations/demo'},()=>{},error=>errors.push(error.code));
  await new Promise(resolve=>setTimeout(resolve,30));
  assert.deepEqual(errors,['deadline-exceeded']);
  context.onVisibilityChange();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.deepEqual(errors,['deadline-exceeded','unavailable']);
  unwatch();
});

test('un sondeo se recupera sin recargar aunque la respuesta no haya cambiado', async () => {
  const raw=readFileSync(new URL('../nube-sdk/core.mjs', import.meta.url),'utf8');
  const watcher=raw.slice(raw.indexOf('const watches=new Map()')).replace('export function watch','function watch');
  let calls=0,id=0;
  const updates=[],errors=[];
  const context=createContext({crypto:{randomUUID:()=>String(++id)},setInterval:()=>1,clearInterval(){},AbortSignal,
    queryBody:ref=>({collection:ref.path}),snapshot:value=>value,querySnapshot:value=>value,
    api:async (_path,{queries})=>{
      calls++;
      if(calls===2)throw Object.assign(new Error('primary unavailable'),{code:'503',status:503});
      return {results:queries.map(query=>calls===3
        ?{id:query.id,hash:'same',unchanged:true}
        :{id:query.id,hash:'same',value:{documents:[{path:'crm_messages/demo'}]}})};
    }});
  runInContext(watcher,context);
  const unwatch=context.watch({type:'document',path:'crm_messages/demo'},value=>updates.push(value),error=>errors.push(error.status));
  try{
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(calls,1);
    context.onVisibilityChange();
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(errors,[503]);
    context.onVisibilityChange();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(calls,3);
    assert.equal(updates.length,2,'la respuesta sin cambios debe informar la recuperacion al CRM');
    assert.equal(updates[1].metadata.fromCache,false);
  }finally{unwatch();}
});

test('un aviso recibido durante una consulta actualiza el chat al terminar la consulta en curso', async () => {
  const raw=readFileSync(new URL('../nube-sdk/core.mjs', import.meta.url),'utf8');
  const watcher=raw.slice(raw.indexOf('const watches=new Map()')).replace('export function watch','function watch');
  let websocket,finishFirst,polls=0;
  class TestSocket extends EventTarget{
    constructor(url,protocols){
      super();this.readyState=1;websocket=this;
      assert.equal(url.href,'wss://worker.invalid/__crm-live');
      assert.deepEqual(Array.from(protocols),['dcarela-crm-live','fixture-ticket']);
    }
    receive(type){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({type})}));}
    close(){this.readyState=3;}
  }
  const updates=[];
  const context=createContext({WebSocket:TestSocket,URL,BASE:()=> 'https://worker.invalid',
    crypto:{randomUUID:()=> 'watch'},setInterval:()=>1,clearInterval(){},AbortSignal,snapshot:data=>data,
    api:async (route,{queries})=>{
      if(route==='/functions/crmApi')return {ticket:'fixture-ticket',expiresAt:Date.now()+120000};
      polls++;
      if(polls===1)await new Promise(resolve=>{finishFirst=resolve;});
      return {results:[{id:queries[0].id,hash:String(polls),value:polls}]};
    }});
  runInContext(watcher,context);
  const unwatch=context.watch({type:'document',path:'crm_messages/fixture'},value=>updates.push(value));
  try{
    await new Promise(resolve=>setImmediate(resolve));
    websocket.receive('crm-ready');
    websocket.receive('crm-change');
    assert.equal(polls,1);
    finishFirst();
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(updates,[1,2]);
  }finally{unwatch();}
});

test('un aviso vivo recupera la lista de chats aunque el sondeo anterior fallara', async () => {
  const raw=readFileSync(new URL('../nube-sdk/core.mjs', import.meta.url),'utf8');
  const watcher=raw.slice(raw.indexOf('const watches=new Map()')).replace('export function watch','function watch');
  let websocket,polls=0;
  class TestSocket extends EventTarget{
    constructor(){super();this.readyState=1;websocket=this;}
    receive(type){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({type})}));}
    close(){this.readyState=3;}
  }
  const updates=[];
  const context=createContext({WebSocket:TestSocket,URL,BASE:()=> 'https://worker.invalid',
    crypto:{randomUUID:()=> 'chat-watch'},setInterval:()=>1,clearInterval(){},AbortSignal,
    queryBody:ref=>({collection:ref.path}),querySnapshot:data=>data,
    api:async (route,{queries})=>{
      if(route==='/functions/crmApi')return {ticket:'fixture-ticket',expiresAt:Date.now()+120000};
      polls++;
      if(polls===1)throw Object.assign(new Error('unavailable'),{code:'503',status:503});
      return {results:[{id:queries[0].id,hash:'updated',value:{documents:[]}}]};
    }});
  runInContext(watcher,context);
  const unwatch=context.watch({type:'query',path:'crm_conversations'},value=>updates.push(value));
  try{
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(polls,1);
    websocket.receive('crm-ready');
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(polls,2);
    assert.equal(updates.length,1);
  }finally{unwatch();}
});

test('un token que el servidor ya no admite se renueva una vez; si la sesión murió, se pide entrar de nuevo', async () => {
  const raw=readFileSync(new URL('../nube-sdk/core.mjs', import.meta.url),'utf8');
  const api=raw.slice(raw.indexOf('export async function api('),raw.indexOf('export function onAuth')).replace('export async function api','async function api');
  const caso=async(renovacionVive)=>{
    const rechazo=()=>Object.assign(new Error('no'),{status:401}),usados=[];let cerrada=false;
    const context=createContext({session:{},ready:async()=>{},save:v=>{cerrada=v===null;},
      idToken:async force=>{if(!force)return 'viejo';if(!renovacionVive)throw rechazo();return 'nuevo';},
      rawApi:async(_p,_b,token)=>{usados.push(token);if(token==='viejo')throw rechazo();return 'ok';}});
    runInContext(api,context);
    const r=await context.api('/v1/client/poll',{}).catch(e=>e.status);
    return {r,usados,cerrada};
  };
  assert.deepEqual(await caso(true),{r:'ok',usados:['viejo','nuevo'],cerrada:false});
  assert.deepEqual(await caso(false),{r:401,usados:['viejo'],cerrada:true});
});

test('Marketplace, Instagram y Facebook entran en la bandeja en vivo sin recargar', () => {
  for (const file of ['index.html','v2.html']) {
    const html=readFileSync(new URL('../'+file,import.meta.url),'utf8');
    const escuchas=[];
    let aplicadas=[];
    const context=createContext({CRM_WEB_RECUPERADO:true,NEGOCIO:'dcarela',db:{},
      auth:{currentUser:{uid:'owner'}},convsDesdeServidor:true,revisionConvs:0,paraConvs:null,
      paraPendientesCrm:null,paraAgendaManualCrm:null,paraOtrasRedesCrm:null,sondeoConvs:null,reintentoConvs:null,
      fallosRespaldoConvs:0,proximoRespaldoConvs:0,
      collection:(_,name)=>name,where:(field,op,value)=>({field,op,value}),
      select:(...fields)=>({select:fields}),orderBy:(field,direction)=>({orderBy:[field,direction]}),
      limit:value=>({limit:value}),query:(name,...constraints)=>({name,constraints}),
      onSnapshot:(q,...args)=>{const escucha={q,next:args.find(a=>typeof a==='function'),activa:true};escuchas.push(escucha);return()=>{escucha.activa=false;};},
      getDocs:()=>new Promise(()=>{}),aplicaConversaciones:s=>{aplicadas=s.docs;}});
    const start=html.indexOf('const CAMPOS_CRM_WEB =');
    const end=html.indexOf('function detieneRespaldoMsgs()',start);
    runInContext(html.slice(start,end),context);
    context.escuchaConversaciones();
    const redes=escuchas.find(e=>e.q.constraints.some(c=>c.field==='source'&&c.value?.includes?.('marketplace')));
    assert.ok(redes,'falta la escucha viva de las otras redes en '+file);
    const c=JSON.parse(JSON.stringify(redes.q.constraints));
    assert.deepEqual(c.filter(x=>x.field),[
      {field:'business_id',op:'==',value:'dcarela'},
      {field:'source',op:'in',value:['marketplace','instagram','facebook']},
    ]);
    assert.deepEqual(c.find(x=>x.orderBy)?.orderBy,['last_message_at','desc']);
    assert.equal(c.find(x=>x.limit)?.limit,120);
    const ficha=(id,source,texto)=>({id,data:()=>({source,last_message_preview:texto})});
    // Antes de la lista principal no se pinta nada: dejaría la bandeja solo con estas redes.
    redes.next({docs:[ficha('mk1','marketplace','uno')],metadata:{fromCache:false}});
    assert.equal(aplicadas.length,0);
    context.aplicaConvsCrmWeb({docs:[ficha('qr1','whatsapp_qr','hola')],metadata:{fromCache:false}},'en vivo');
    redes.next({docs:[ficha('mk1','marketplace','dos')],metadata:{fromCache:false}});
    assert.equal(aplicadas.find(row=>row.id==='mk1').data().last_message_preview,'dos');
    redes.next({docs:[ficha('mk1','marketplace','vieja')],metadata:{fromCache:true}});
    assert.equal(aplicadas.find(row=>row.id==='mk1').data().last_message_preview,'dos');
    assert.equal(runInContext('rosterCrmWeb.recientes.has("mk1")',context),false);
    context.detieneOtrasRedesCrmWeb();
    assert.equal(redes.activa,false);
    const sesion=html.slice(html.indexOf('onAuthStateChanged(auth, async u => {'),html.indexOf("let identidad = SUCURSAL_CONFIG_VALIDA"));
    assert.match(sesion,/detieneOtrasRedesCrmWeb\(\);/);
  }
});

test('las citas agendadas en la Caja entran en vivo y no llenan la bandeja de chats vacíos', () => {
  for (const file of ['index.html','v2.html']) {
    const html=readFileSync(new URL('../'+file,import.meta.url),'utf8');
    let escucha, aplicadas=[];
    const context=createContext({CRM_WEB_RECUPERADO:true,NEGOCIO:'dcarela',db:{},auth:{currentUser:{uid:'owner'}},convsDesdeServidor:true,
      collection:(_,name)=>name,where:(field,op,value)=>({field,op,value}),select:(...fields)=>({select:fields}),
      orderBy:(field,direction)=>({orderBy:[field,direction]}),limit:value=>({limit:value}),query:(name,...constraints)=>({name,constraints}),
      onSnapshot:(q,next)=>{escucha={q,next,activa:true};return()=>{escucha.activa=false;};},
      getDocs:()=>new Promise(()=>{}),aplicaConversaciones:s=>{aplicadas=s.docs;}});
    runInContext(html.slice(html.indexOf('const CAMPOS_CRM_WEB ='),html.indexOf('function detieneRespaldoConvs()')),context);
    context.escuchaAgendaCajaCrmWeb();
    assert.deepEqual(JSON.parse(JSON.stringify(escucha.q.constraints.filter(x=>x.field))),[
      {field:'business_id',op:'==',value:'dcarela'},{field:'caja_agenda',op:'==',value:true}]);
    const cita={id:'agenda-caja-1',data:()=>({source:'agenda_caja',scheduled_at:'2026-12-20T19:00:00.000Z'})};
    escucha.next({docs:[cita],metadata:{fromCache:false}});
    assert.equal(aplicadas.length,0);
    context.aplicaConvsCrmWeb({docs:[{id:'qr1',data:()=>({source:'whatsapp_qr'})}],metadata:{fromCache:false}},'en vivo');
    escucha.next({docs:[cita],metadata:{fromCache:false}});
    assert.ok(aplicadas.some(row=>row.id==='agenda-caja-1'));
    context.detieneAgendaCajaCrmWeb();
    assert.equal(escucha.activa,false);
    const bandeja=createContext({$:()=>({value:''}),filtro:'todos',CONVS_REDES:[],CONVS_IGNORADAS:[],CONVS_OCULTAS:[],anclado:()=>false,
      coincideContacto:()=>true,canalDe:()=>'whatsapp_cloud',
      CONVS:[{_id:'vacia',source:'agenda_caja'},{_id:'escrita',source:'agenda_caja',last_message_at:'2026-12-13T10:00:00Z'},{_id:'manual',source:'agenda_manual'}]});
    runInContext(html.slice(html.indexOf('function filtradas(){'),html.indexOf('/* ---- Buscar dentro de los mensajes')),bandeja);
    assert.deepEqual([...bandeja.filtradas().map(c=>c._id)].sort(),['escrita','manual']);
    assert.match(html,/detieneAgendaManualCrmWeb\(\);\s*detieneAgendaCajaCrmWeb\(\);/);
  }
});

test('una cita de la Caja se ve en la Agenda con nombre y combo: semana, día y el día pulsado del mes', () => {
  for (const file of ['index.html','v2.html']) {
    const html=readFileSync(new URL('../'+file,import.meta.url),'utf8').replace(/\r\n/g,'\n');
    const funcion=nombre=>{
      const desde=html.indexOf('\nfunction '+nombre+'(');
      assert.ok(desde>=0,nombre);
      return html.slice(desde,html.indexOf('\n}\n',desde)+3);
    };
    const cuerpo={innerHTML:''};
    const context=createContext({CONVS_OCULTAS:[],CONVS_REDES:[],agMes:new Date(2026,11,1),agDia:new Date(2026,11,20,12),
      CONVS:[{_id:'agenda-caja-1',source:'agenda_caja',customer_name:'Cliente Ficticio',wa_phone:'',lifecycle_stage:'reservado',
        selected_combo_name:'Combo Uno + Combo Dos',scheduled_at:'2026-12-20T19:00:00.000Z',session_status:'confirmada',reservation_status:'confirmado'}],
      $:()=>cuerpo,esc:v=>String(v??''),nombreDe:c=>c.customer_name,citasGoogle:()=>[],graficaAgendaHtml:()=>'',
      LEYENDA_AGENDA:[],estadoCita,puntosDelDia,avisoDeCitaHtml,PLAZA_AG:new Set(),CHOQUES_FICHA:new Map(),chipChoque,chipPago,PAGOS_AG:null});
    runInContext([html.match(/\nconst soloDiaAg = .*\n/)[0].replace('const ','var '),...['instanteRD','instanteAg','diaAg','claveDiaAg','mismoDia','horaAg','citasDe','filasAgenda','nombreCita','posibleDuplicada','diaYaPasado','filaCita',
      'navAgenda','pintaAgendaSemana','pintaAgendaDia','pintaAgendaCalendario'].map(funcion),
      html.match(/\nconst porHoraAg = .*\n/)[0].replace('const ','var ')].join('\n'),context);
    for (const vista of ['pintaAgendaSemana','pintaAgendaDia','pintaAgendaCalendario']) {
      cuerpo.innerHTML='';
      context[vista](context.filasAgenda());
      assert.match(cuerpo.innerHTML,/<b>Cliente Ficticio<\/b><small>[^<]*Combo Uno \+ Combo Dos<\/small>/,file+' '+vista);
      assert.match(cuerpo.innerHTML,/Confirmada|¿Se hizo\?/,file+' '+vista);
    }
  }
});

test('la cita de la Caja en un chat de WhatsApp muestra el nombre del cajero y señala la posible duplicada', () => {
  for (const file of ['index.html','v2.html']) {
    const html=readFileSync(new URL('../'+file,import.meta.url),'utf8').replace(/\r\n/g,'\n');
    const funcion=nombre=>{
      const desde=html.indexOf('\nfunction '+nombre+'(');
      assert.ok(desde>=0,nombre);
      return html.slice(desde,html.indexOf('\n}\n',desde)+3);
    };
    for (const campo of ['caja_cliente_nombre','caja_cita','caja_posible_duplicado','caja_sucursal'])
      assert.ok(html.match(/const CAMPOS_CRM_WEB = .*/)[0].includes("'"+campo+"'"),campo);
    const futura=new Date(Date.now()+5*86400000).toISOString(), pasada='2020-01-05T19:00:00.000Z';
    const chat={_id:'wa1',source:'whatsapp_qr',contact_name:'~La Reina~',caja_cliente_nombre:'Josefina Perez',
      caja_cita:futura,scheduled_at:futura,caja_posible_duplicado:['wa2']};
    const context=createContext({CONVS:[chat,{_id:'wa2',session_status:'confirmada'}],CONVS_OCULTAS:[],CONVS_REDES:[],
      nombreDe:c=>c.contact_name,esc:v=>String(v??''),horaAg:()=>'3:00',estadoCita,avisoDeCitaHtml,canalDe:()=>'',CANALES:{},filaGoogle:()=>'',PLAZA_AG:new Set(['wa9']),chipChoque,chipPago,PAGOS_AG:null,
      CHOQUES_FICHA:choquesPorFicha([{firme:true,citas:[{conversation_id:'wa1',nombre:'Josefina Perez',desde:futura},{conversation_id:'wa7',nombre:'Ana Prueba',desde:futura}]}])});
    runInContext(['nombreCita','posibleDuplicada','filaCita'].map(funcion).join('\n')+'\nfunction instanteRD(v){return new Date(v);}',context);
    const fila=c=>context.filaCita({c,iso:c.scheduled_at,firme:true,tipo:'sesion'});
    assert.match(fila(chat),/<b>Josefina Perez<\/b>/,file);
    assert.doesNotMatch(fila(chat),/>Plaza<\/i>/,file);
    assert.match(fila({...chat,caja_sucursal:'plaza-artesanal'}),/>Plaza<\/i>/,file);
    assert.match(fila(chat),/¿Duplicada\?/,file);
    assert.match(fila(chat),/>Choca con Ana Prueba<\/i>/,file);
    assert.doesNotMatch(fila({...chat,_id:'wa9'}),/Choca con/,file);assert.match(fila({...chat,_id:'wa9'}),/>Plaza<\/i>/,file);
    context.CONVS[1].session_status='cancelada';
    assert.doesNotMatch(fila(chat),/¿Duplicada\?/,file);
    // Meses después el mismo chat reservó otra cosa: la fila es la de siempre.
    assert.match(fila({...chat,caja_cita:pasada}),/<b>~La Reina~<\/b>/,file);
  }
});

test('Agendar desde Central no ofrece la ficha que creó la agenda de Plaza', () => {
  for (const file of ['index.html','v2.html']) {
    const html=readFileSync(new URL('../'+file,import.meta.url),'utf8').replace(/\r\n/g,'\n');
    assert.ok(html.match(/const CAMPOS_CRM_WEB = .*/)[0].includes("'sucursal'"),file);
    const desde=html.indexOf('\nfunction abreAgendar(');
    const funcion=html.slice(desde,html.indexOf('\n}\n',desde)+3);
    const elementos={};
    const $=id=>elementos[id]??=({value:'',innerHTML:'',querySelectorAll:()=>[]});
    const plaza={_id:'agenda-caja-p',source:'agenda_caja',sucursal:'plaza-artesanal',contact_name:'Persona Plaza',wa_phone:'18095550001'};
    const central={_id:'agenda-caja-c',source:'agenda_caja',contact_name:'Persona Central',wa_phone:'18095550002'};
    const context=createContext({$,CONVS:[plaza,central],CONVS_TODAS:[plaza,central],
      CLIENTES_CAJA:{filas:[{name:'Persona de Caja',phone:'18095550001'}]},clientesDeCaja(){},telefonoParaChat:v=>v,
      coincideContacto:()=>true,soloDigitos:v=>String(v||''),nombreDe:c=>c.contact_name,esc:v=>String(v??''),telefonoLegible:v=>v,
      fechaLocal:()=>'2026-12-20T10:00',abreModal(){},comboPickerHtml:()=>'',canalRecordatorioHtml:()=>'',
      puedeAvisarReservaAhora:()=>false,notaAvisoReserva:()=>'',montaComboPicker(){},cierraModal(){},selectorDeHoras:()=>({cambiaFicha(){}})});
    runInContext(funcion,context);
    context.abreAgendar();
    $('agBusca').value='Persona';
    $('agBusca').oninput();
    const lista=$('agRes').innerHTML;
    assert.doesNotMatch(lista,/Persona Plaza/,file);
    assert.match(lista,/Persona Central/,file);
    // El mismo teléfono como cliente de la caja de Central, sin chat propio, sigue saliendo.
    assert.match(lista,/data-ag-caja="18095550001"/,file);
  }
});

test('lo que el servidor guarda en un chat antiguo no se revierte en la siguiente actualización', async () => {
  for (const file of ['index.html','v2.html']) {
    const html=readFileSync(new URL('../'+file,import.meta.url),'utf8').replace(/\r\n/g,'\n');
    let aplicadas=[], respuesta;
    const context=createContext({CRM_WEB_RECUPERADO:true,convsDesdeServidor:true,auth:{currentUser:{uid:'owner'}},
      window:{},crypto,llamaInterna:async()=>respuesta,getDocs:()=>new Promise(()=>{}),
      aplicaConversaciones:s=>{aplicadas=s.docs;},db:{},NEGOCIO:'dcarela',collection(){},query(){},where(){},select(){},orderBy(){},limit(){}});
    const llamada=html.slice(html.indexOf('const ENVIOS_OFICIALES'), html.indexOf('\n}\n', html.indexOf('async function llama(')) + 3);
    const padron=html.slice(html.indexOf('let rosterCrmWeb = null;'),html.indexOf('function detieneRespaldoConvs()'));
    runInContext(`${llamada}\nconst CAMPOS_CRM_WEB=[];\n${padron}`,context);
    const doc=(id,fields)=>({id,data:()=>({source:'whatsapp_qr',...fields})});
    const reciente=()=>context.aplicaConvsCrmWeb({docs:[doc('reciente',{})],metadata:{fromCache:false}},'en vivo');
    const fila=id=>aplicadas.find(r=>r.id===id)?.data();
    reciente();
    runInContext(`rosterCrmWeb.rows.set('antiguo',{id:'antiguo',data:()=>({source:'whatsapp_qr',lifecycle_stage:'nuevo',unread:2,mode:'bot'})})`,context);
    const cambia=async(cuerpo,r)=>{respuesta=r;await context.llama({conversation_id:'antiguo',...cuerpo});reciente();return fila('antiguo');};
    const fields={lifecycle_stage:'interesado',atendido_at:'2026-12-01T10:00:00.000Z',labels:['demo'],follow_up_at:'',unread:0};
    let ficha=await cambia({action:'updateLead',fields},{ok:false,status:503});
    assert.equal(ficha.lifecycle_stage,'nuevo');
    ficha=await cambia({action:'updateLead',fields},{ok:true,updated:Object.keys(fields)});
    assert.equal(ficha.lifecycle_stage,'interesado');
    assert.equal(ficha.atendido_at,fields.atendido_at);
    assert.deepEqual([...ficha.labels],['demo']);
    assert.equal(ficha.follow_up_at,null);
    assert.equal(ficha.unread,2,'unread tiene su propio camino');
    ficha=await cambia({action:'mode',mode:'human'},{ok:true,mode:'human',bot_paused:true,human_handoff_required:true});
    assert.equal(ficha.mode,'human');
    assert.equal(ficha.bot_paused,true);
    assert.equal(ficha.human_handoff_required,true);
    assert.equal(ficha.bot_pause_reason,'manual');
    ficha=await cambia({action:'mode',mode:'bot'},{ok:true,mode:'bot',bot_paused:false,human_handoff_required:false,bot_pause_reason:null});
    assert.equal(ficha.bot_pause_reason,null);
    ficha=await cambia({action:'confirmSessionCompleted'},{ok:true,session_status:'asistio',lifecycle_stage:'cliente',attended_at:'2026-12-01T11:00:00.000Z'});
    assert.equal(ficha.session_status,'asistio');
    assert.equal(ficha.lifecycle_stage,'cliente');
    ficha=await cambia({action:'ignore',operation:'mark',alcance:'ficha',kind:'familia',reason:''},{ok:true,hechas:1});
    assert.ok(ficha.ignored_at);
    assert.equal(ficha.ignored_kind,'familia');
    ficha=await cambia({action:'ignore',operation:'unmark',alcance:'ficha'},{ok:true,hechas:1});
    assert.equal(ficha.ignored_at,null);
    // El «Ignorar» rápido marca por número: tampoco puede revertirse en un chat antiguo.
    ficha=await cambia({action:'ignore',operation:'mark',alcance:'numero',kind:'otro'},{ok:true,hechas:1});
    assert.ok(ficha.ignored_at);
    ficha=await cambia({action:'ignore',operation:'unmark',alcance:'numero'},{ok:true,hechas:0,fallos:[{error:'demo'}]});
    assert.ok(ficha.ignored_at,'sin ninguna ficha hecha no se cambia nada');
    ficha=await cambia({action:'saveContact',nombre:'Nombre nuevo'},{ok:true,solo_crm:true,nombre:'Nombre nuevo'});
    assert.equal(ficha.customer_name,'Nombre nuevo',file);
    assert.equal(ficha.display_name,'Nombre nuevo');
    const anclado='2026-12-01T12:00:00.000Z', silencio='2026-12-02T12:00:00.000Z';
    ficha=await cambia({action:'chatPin',pin:true},{ok:true,pinned_at:anclado,solo_crm:true});
    assert.equal(ficha.pinned_at,anclado);
    ficha=await cambia({action:'chatFlags',mute:'8h'},{ok:true,muted_until:silencio,solo_crm:true});
    assert.equal(ficha.muted_until,silencio);
    assert.equal(ficha.pinned_at,anclado);
    ficha=await cambia({action:'chatFlags',pin:false},{ok:true,pinned_at:null,solo_crm:true});
    assert.equal(ficha.pinned_at,null);
    ficha=await cambia({action:'chatFlags',unread:true},{ok:true,unread:1,solo_crm:true});
    assert.equal(ficha.unread,2,'unread tiene su propio camino');
    // «Dejar fuera» en Hoy: cada chat queda marcado con su propio último mensaje.
    runInContext(`for (const [id,fecha] of [['viejo1','2026-11-20T09:00:00.000Z'],['viejo2','2026-11-21T09:00:00.000Z']])
      rosterCrmWeb.rows.set(id,{id,data:()=>({source:'whatsapp_qr',last_message_at:fecha})})`,context);
    respuesta={ok:true,hechas:2};
    await context.llama({action:'colaOmitir',ids:['viejo1','desconocido','viejo2']});
    reciente();
    assert.equal(fila('viejo1').cola_omitida_at,'2026-11-20T09:00:00.000Z');
    assert.equal(fila('viejo2').cola_omitida_at,'2026-11-21T09:00:00.000Z');
    assert.equal(fila('desconocido'),undefined);
    // Una ficha que el padrón no tiene no se inventa.
    respuesta={ok:true,updated:['lifecycle_stage']};
    await context.llama({action:'updateLead',conversation_id:'desconocido',fields:{lifecycle_stage:'cliente'}});
    assert.equal(runInContext(`rosterCrmWeb.rows.has('desconocido')`,context),false);
  }
});

test('un chat con más de 400 mensajes permite cargar los anteriores', async () => {
  for (const file of ['index.html','v2.html']) {
    const html=readFileSync(new URL('../'+file,import.meta.url),'utf8');
    const tramo=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
    const pintados=[], abiertas=[];
    const tipo=nombre=>(...args)=>({type:nombre,args});
    const context=createContext({CRM_WEB_RECUPERADO:true,NEGOCIO:'dcarela',db:{},sel:{id:'qr1'},MSGS:[],
      msgsDesdeServidor:false,citaHistorial:null,escuchaMsgId:'qr1',revisionMsgs:0,mismasFilas,
      MSGS_RECIENTES:memoriaReciente(5),memoriaReciente,actualizaEstadoSincronizacion(){},pintaComboCatalogo(){},
      marcaLeidoCrm(){},instanteMsg:m=>m.n,collection:(_db,name)=>name,query:(name,...constraints)=>({name,constraints}),
      where:tipo('where'),select:tipo('select'),orderBy:tipo('orderBy'),limit:tipo('limit'),
      detieneRespaldoMsgs(){},abreEscuchaMensajes:(...args)=>abiertas.push(args),
      pintaMensajes:conservaLugar=>pintados.push(!!conservaLugar),preparaReloj:null});
    runInContext(tramo('function aplicaMensajes(','const CAMPOS_MENSAJE_CRM_WEB'),context);
    runInContext(tramo('const CAMPOS_MENSAJE_CRM_WEB','async function sondeaMensajes('),context);
    const tope=chat=>context.consultaMensajesChat('qr1',false,chat).constraints.find(c=>c.type==='limit').args[0];
    const llegan=n=>context.aplicaMensajes({metadata:{fromCache:false},
      docs:Array.from({length:n},(_,i)=>({id:'m'+i,data:()=>({n:i})}))},'qr1');
    assert.equal(tope(context.sel),400);
    llegan(399);
    assert.equal(context.piezaAnteriores(),null,file);
    llegan(400);
    assert.match(context.piezaAnteriores().html,/data-anteriores[^>]*>Cargar anteriores</);
    context.cargaAnteriores();
    assert.equal(tope(context.sel),800);
    // Otro chat (lectura anticipada) sigue pidiendo solo los últimos 400.
    assert.equal(tope({id:'qr1'}),400);
    assert.deepEqual(abiertas,[['qr1',false]]);
    pintados.length=0;
    // Justo 400: no llega nada nuevo, pero hay que repintar para quitar «Cargando…» y el botón.
    llegan(400);
    assert.deepEqual(pintados,[true]);
    assert.equal(context.piezaAnteriores(),null);
    assert.equal(runInContext("MSGS_RECIENTES.lee('qr1').length",context),400);
    llegan(900);
    assert.equal(runInContext("MSGS_RECIENTES.lee('qr1').length",context),400,'la memoria guarda solo los últimos');
    assert.match(tramo('function escuchaMensajes(idConv){','document.addEventListener'),/limiteMsgs = TANDA_MSGS/);
    const pinta=tramo('function pintaMensajes(','function abreBuscaChat(');
    assert.match(pinta,/piezaAnteriores\(\)/);
    assert.match(pinta,/cargaAnteriores\(\)/);
  }
});

test('las peticiones POST no piden no-store (así el navegador guarda el preflight) y el sondeo con avisos en vivo es más espaciado', () => {
  const raw = readFileSync(new URL('../nube-sdk/core.mjs', import.meta.url),'utf8');
  assert.match(raw, /\.\.\.\(body===undefined\?\{cache:'no-store'\}:\{\}\)/);
  assert.doesNotMatch(raw, /credentials:'omit',cache:'no-store'/);
  assert.match(raw, /liveReady\?10000:1500/);
  assert.match(raw, /liveReady\?20000:3000/);
});
