import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createContext, runInContext } from 'node:vm';

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const original = page.slice(page.indexOf('function instante(v)'), page.indexOf('// Un mensaje sin fecha legible'));
const readCode = page.slice(page.indexOf('const lecturasCrmEnCurso'), page.indexOf('// Abrir un chat lo marca como leido.'));
const messageCode = page.slice(page.indexOf('function aplicaMensajes('), page.indexOf('const CAMPOS_MENSAJE_CRM_WEB'));

function fixture() {
  const last = '2026-12-01T19:00:00Z';
  const chat = { id:'qr1', unread:2, unread_count:2, last_customer_reply_at:last, last_message_at:last };
  const rows = new Map([[chat.id, { id:chat.id, data:() => ({ ...chat }) }]]);
  const actions = [];
  const context = createContext({
    CRM_WEB_RECUPERADO:true, sel:{ ...chat }, MSGS:[], document:{ hidden:false }, vistaActual:'conversations',
    NEGOCIO:'dcarela', escuchaMsgId:chat.id, msgsDesdeServidor:false, auth:{ currentUser:{} },
    rosterCrmWeb:{ rows }, sucursalEnConsulta:branch=>branch!=='dcarela',
    buscaConv:id=>id===chat.id?chat:null, pintaCuentas(){}, pintaChats(){}, pintaMensajes(){}, pintaComboCatalogo(){},
    citaHistorial:null, actualizaEstadoSincronizacion(){}, instanteMsg:m=>Date.parse(m.created_at),
    async llama(req) { actions.push(req); return { ok:true, read_confirmed:true }; },
  });
  runInContext(original + readCode + messageCode, context);
  const feed = (created_at = last, fromCache = false) => context.aplicaMensajes(
    { docs:[{ id:'m1', data:()=>({ direction:'in', created_at }) }], metadata:{ fromCache } }, chat.id
  );
  return {context, chat, rows, actions, feed, last};
}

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

test('el padrón histórico lento conserva la lectura reciente de un chat', async () => {
  const start = page.indexOf('let rosterCrmWeb = null;');
  const end = page.indexOf('function detieneRespaldoConvs()',start);
  let finishRoster;
  let applied;
  const historical = new Promise(resolve=>{finishRoster=resolve;});
  const context = createContext({CRM_WEB_RECUPERADO:true,auth:{currentUser:{uid:'owner'}},getDocs:()=>historical,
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
  assert.deepEqual(errors,['unavailable']);
  context.onVisibilityChange();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.deepEqual(errors,['unavailable','unavailable']);
  unwatch();
});
