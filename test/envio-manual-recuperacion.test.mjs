import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';

for(const file of ['index.html','v2.html']){
  const html=readFileSync(new URL('../'+file,import.meta.url),'utf8');
  const start=html.indexOf('function cableaEnvioManualWeb(c)');
  const end=html.indexOf('// La confirmación de una cita usa el mismo despacho durable',start);
  const source=html.slice(start,end);
  const id='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
  const key='dcarela-wa-envio:owner:chat-propio';

  function fixture(reply){
    const store=new Map([[key,JSON.stringify({id,text:'Mensaje anterior'})]]);
    const input={isConnected:true,value:''};
    const button={disabled:false,isConnected:true};
    const status={textContent:''};
    const review={hidden:true,disabled:false};
    const nodes={texto:input,btnEnviar:button,waManualEstado:status,waRevision:review};
    const calls=[],notices=[];
    const context=createContext({
      auth:{currentUser:{uid:'owner'}},CFG:{firebaseFunctionsBase:'https://crm.test/functions'},
      sessionStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
      $:k=>nodes[k]||null,ENVIANDO:[],COLA:[],MEDIOS_WEB:{ok:false},sel:{id:'chat-propio'},
      avisa:(title,message)=>notices.push(message),pintaMensajes(){},pintaCola(){},
      pintaBotonesMediosWeb(){},revisaMediosWeb(){},
      setTimeout:callback=>callback(),
      apuntaEnviando:()=>({body:'Mensaje anterior'}),
      llama:async body=>{calls.push(body);return reply;},
      confirmaAqui:async()=>true,
    });
    runInContext(source,context);
    context.cableaEnvioManualWeb({_id:'chat-propio',mode:'bot'});
    return {store,input,button,status,review,calls,notices};
  }

  test(`${file}: revisión permite liberar el chat solo tras comprobar WhatsApp`,async()=>{
    const f=fixture({ok:true,status:'review'});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(f.review.hidden,false);
    assert.equal(f.button.disabled,true);
    assert.equal(f.calls.every(c=>c.action==='status'),true);
    await f.review.onclick();
    assert.equal(f.store.has(key),false);
    assert.equal(f.button.disabled,false);
    assert.equal(f.calls.every(c=>c.action==='status'),true);
  });

  test(`${file}: solicitud inexistente recupera el texto sin reenviarlo`,async()=>{
    const f=fixture({ok:false,status:404});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(f.store.has(key),false);
    assert.equal(f.input.value,'Mensaje anterior');
    assert.equal(f.button.disabled,false);
    assert.equal(f.calls.length,1);
    assert.equal(f.calls[0].action,'status');
  });

  test(`${file}: cola sin acuse permite revisar sin desbloquear ni duplicar`,async()=>{
    const f=fixture({ok:true,status:'queued'});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(f.review.hidden,false);
    assert.equal(f.button.disabled,true);
    await f.review.onclick();
    assert.equal(f.button.disabled,true);
    assert.equal(f.store.has(key),true);
    assert.equal(f.calls.every(c=>c.action==='status'),true);
  });
}
