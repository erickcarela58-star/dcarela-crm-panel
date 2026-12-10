import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const panel = readFileSync(new URL('../v2.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const trozo = (desde, hasta) => { const a = panel.indexOf(desde), b = panel.indexOf(hasta, a); assert.ok(a > 0 && b > a, desde); return panel.slice(a, b); };
const codigo = trozo('function webCaido()', '// Los dos sitios donde se pulsa un número');

function monta(linea){
  const pedidos = [], botones = ['oficial','web'].map(l => ({dataset:{linea:l}}));
  const caja = {html:''};
  const ctx = {LINEA_QR:linea, INICIANDO_CHAT:false, esc:v=>String(v), telefonoLegible:v=>v, avisa(){}, abre(){}, cierraModal(){}, pintaChats(){}, cierraBusquedaMensajes(){},
    abreModal:h=>{caja.html=h;}, $:id=>id==='modal'?{querySelectorAll:()=>botones}:null, esperaConversacion:async id=>({id}),
    llama:async p=>{pedidos.push(p);return {ok:true,estado:'abierto',conversation_id:'c1'};}};
  runInNewContext(codigo, ctx);
  return {ctx, caja, botones, pedidos};
}

test('un número nuevo no se abre solo: primero se elige el WhatsApp', async () => {
  const x = monta({vinculado:true, hostVivo:true});
  await x.ctx.iniciaChat('18095550003', 'Ana');
  assert.equal(x.pedidos.length, 0);
  assert.match(x.caja.html, /849-524-5620/); assert.match(x.caja.html, /809-757-5644/); assert.doesNotMatch(x.caja.html, /Desconectado/);
  x.botones[0].onclick();
  await new Promise(r => setImmediate(r));
  assert.equal(x.pedidos[0].linea, 'oficial'); assert.equal(x.pedidos[0].phone, '18095550003');
});

test('si el 5644 está caído, el selector lo dice antes de elegirlo', async () => {
  const x = monta({vinculado:false, hostVivo:true});
  await x.ctx.iniciaChat('18095550003');
  assert.match(x.caja.html, /Desconectado ahora/);
});
