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
