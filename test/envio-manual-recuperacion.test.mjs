// El cuadro de escribir de WhatsApp Web, con el código real del panel y datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {citaParaEnvio,creaEnvios} from '../envios-web.mjs';
import {creaPendientes,esAnterior,MOTIVOS_SERVIDOR} from '../reintentos-chat.mjs';

const respira=async()=>{for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r));};
for(const file of ['index.html','v2.html']){
  const html=readFileSync(new URL('../'+file,import.meta.url),'utf8');
  const start=html.indexOf('const YA_LO_MIRO');
  const end=html.indexOf('// La confirmación de una cita usa el mismo despacho durable',start);
  const noSalio=html.slice(html.indexOf('function noSalioDelTodo('),html.indexOf('\n',html.indexOf('function noSalioDelTodo(')));
  assert.ok(start>0&&end>start);
  const id='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',viejo='dcarela-wa-envio:owner:chat-propio',clave='dcarela-wa-cola:owner';

  function fixture(reply,{guardado={},texto='',confirma=true,cola=[],medio}={}){
    const store=new Map(Object.entries(guardado)),relojes=[];
    const input={isConnected:true,value:texto},button={disabled:false,isConnected:true},status={textContent:''};
    const nodes={texto:input,btnEnviar:button,waManualEstado:status};
    const calls=[],notices=[];let n=0;
    const context=createContext({
      auth:{currentUser:{uid:'owner'}},CFG:{},endpointWeb:x=>x,navigator:{onLine:true},NEGOCIO:'dcarela',sucursalEnConsulta:()=>false,
      sessionStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
      $:k=>nodes[k]||null,ENVIANDO:[],COLA:cola,MEDIOS_WEB:{ok:true},sel:{id:'chat-propio'},citando:null,cancelaCita(){},ajustaCajaTexto(){},
      avisa:(title,message)=>notices.push(title+': '+(message||'')),pintaMensajes(){},pintaCola(){},recalculaCola:async()=>{},indiceConPie:l=>l.length?0:-1,
      pintaBotonesMediosWeb(){},revisaMediosWeb(){},nombreDe:()=>'Otro Cliente',buscaConv:()=>({}),confirmaAqui:async()=>confirma,resumenDeEnvios:()=>'',
      apuntaEnviando:g=>context.ENVIANDO.push({created_at:new Date().toISOString(),...g}),enviaAdjuntoWeb:medio,citaParaEnvio,
      creaEnvios:o=>creaEnvios({...o,nuevoId:()=>'nuevo-'+(++n),pausa:(f,ms)=>{relojes.push({f,ms});return relojes.length;}}),creaPendientes:o=>creaPendientes({...o,pausa:()=>1,borra(){}}),esAnterior,MOTIVOS_SERVIDOR,
      // Hace de servidor anterior, que no conoce «pending» ni «retry».
      llama:async body=>{if(['pending','retry'].includes(body.action))return {ok:false,status:400};calls.push(body);return reply(body);},setTimeout:f=>f(),
    });
    runInContext(noSalio+'\n'+html.slice(start,end),context);
    context.cableaEnvioManualWeb({_id:'chat-propio',mode:'bot'});
    const pasa=async()=>{relojes.splice(0).filter(r=>r.ms<9000).forEach(r=>r.f());await respira();};
    return {store,input,button,status,calls,notices,context,pasa,envios:()=>context.enviosWeb().de('chat-propio')};
  }

  test(`${file}: con un envío pendiente se puede escribir y mandar el siguiente`,async()=>{
    const f=fixture(()=>({ok:true,status:'queued',linea:false}),{texto:'Uno'});
    await f.button.onclick();await respira();assert.equal(f.input.value,'');assert.equal(f.button.disabled,false);
    f.input.value='Dos';await f.button.onclick();await respira();
    assert.deepEqual(f.calls.filter(c=>c.action==='send').map(c=>c.text),['Uno','Dos']);
    assert.deepEqual(f.envios().map(e=>[e.estado,e.sinLinea]),[['cola',true],['cola',true]]);
    assert.equal(f.notices.length,0,'esperar en la cola no es un fallo');
  });

  test(`${file}: lo que quedó sin confirmar no bloquea el chat ni se repite solo`,async()=>{
    const f=fixture(c=>({ok:true,status:c.action==='send'?'queued':'review'}),{guardado:{[viejo]:JSON.stringify({id,text:'Mensaje anterior'})}});
    await f.pasa();assert.equal(f.envios()[0].estado,'dudoso');assert.equal(f.store.has(viejo),false);assert.equal(f.button.disabled,false);
    await f.context.tocaEnvioWeb('repite',id);await respira();
    assert.equal(f.calls.every(c=>c.action==='status'),true);
    f.input.value='Otro';await f.button.onclick();await respira();assert.equal(f.calls.filter(c=>c.action==='send').length,1);
    await f.context.tocaEnvioWeb('comprueba',id);assert.deepEqual(f.envios().map(e=>e.text),['Otro']);
    assert.equal(f.store.get(clave).includes('Mensaje anterior'),false);
  });

  test(`${file}: abrir un chat no pinta sus envíos sobre el hilo del anterior`,()=>{
    assert.doesNotMatch(html.slice(html.indexOf('function cableaEnvioManualWeb(c)'),html.indexOf('const show=',start)),/^(?!\s*\/\/).*pintaMensajes\(/m);
    assert.match(html,/ENVIANDO = \[\];\n  if \(MSGS\.length \|\| ENVIOS_WEB\?\.de\(idConv\)\.length\) pintaMensajes\(\);/);
  });

  test(`${file}: si entra otra cuenta no se pregunta ni se avisa por lo de la anterior`,async()=>{
    const f=fixture(()=>({ok:true,status:'queued'}),{texto:'Hola'});await f.button.onclick();await respira();const n=f.calls.length;
    f.context.auth.currentUser={uid:'otra'};await f.pasa();assert.equal(f.calls.length,n);assert.equal(f.notices.length,0);assert.equal(f.store.get(clave).includes('Hola'),true);
    assert.equal(f.envios().length,0,'y la otra cuenta no los ve');
  });

  test(`${file}: con el pie ya aceptado, lo siguiente sale entero`,async()=>{
    const subidas=[];const f=fixture(()=>({ok:true,status:'queued'}),{texto:'Hola',cola:[{tipo:'image',estado:''},{tipo:'image',estado:''}],medio:()=>new Promise(s=>subidas.push(s))});
    const va=f.button.onclick();await respira();subidas[0]({estado:'aceptado',id:'a1',status:'queued'});await respira();assert.equal(f.input.value,'');
    f.input.value='Hola, ¿cómo va?';await f.button.onclick();assert.equal(f.envios()[0].text,'Hola, ¿cómo va?');assert.equal(f.input.value,'');
    subidas[1]({estado:'aceptado',id:'a2',status:'queued'});await va;
  });

  test(`${file}: si no confirma haberlo mirado, el aviso se queda`,async()=>{
    const f=fixture(()=>({ok:true,status:'review'}),{guardado:{[viejo]:id},confirma:false});
    await f.pasa();await f.context.tocaEnvioWeb('comprueba',id);assert.equal(f.envios().length,1);
  });

  test(`${file}: solicitud inexistente conserva el texto sin reenviarlo`,async()=>{
    const f=fixture(()=>({ok:false,status:404}),{guardado:{[viejo]:JSON.stringify({id,text:'Mensaje anterior'})}});
    await f.pasa();
    assert.equal(f.envios()[0].estado,'no_salio');assert.equal(f.envios()[0].text,'Mensaje anterior');
    assert.deepEqual(f.calls.map(c=>c.action),['status']);assert.match(f.notices.join(),/no salió/);
  });

  test(`${file}: lo rechazado vuelve al cuadro, y si ya se está escribiendo otra cosa no la pisa`,async()=>{
    const no=()=>({ok:false,status:409,error:'Contacto bloqueado.'});
    const f=fixture(no,{texto:'Hola'});await f.button.onclick();await respira();
    assert.equal(f.input.value,'Hola');assert.equal(f.envios().length,0);assert.match(f.notices.join(),/bloqueado/);
    const g=fixture(async()=>{g.input.value='Lo siguiente';return no();},{texto:'Hola'});await g.button.onclick();await respira();
    assert.equal(g.input.value,'Lo siguiente');assert.equal(g.envios()[0].text,'Hola');
  });

  test(`${file}: mientras sube un archivo se puede escribir, y el pie no sale dos veces`,async()=>{
    let sube;const f=fixture(()=>({ok:true,status:'queued',linea:false}),{texto:'Su muestra',cola:[{tipo:'image',estado:''}],medio:()=>new Promise(s=>{sube=s;})});
    const va=f.button.onclick();await respira();assert.equal(f.button.disabled,false);
    await f.button.onclick();await respira();assert.equal(f.calls.length,0,'el pie es del archivo');
    f.input.value='Su muestra ¿Le gusta?';await f.button.onclick();await respira();
    assert.deepEqual(f.envios().map(e=>e.text),['¿Le gusta?']);assert.equal(f.calls.length,0,'espera detrás del archivo');assert.equal(f.input.value,'Su muestra');
    sube({estado:'aceptado',id:'a1',status:'queued',linea:false});await va;await respira();
    assert.equal(f.input.value,'');assert.equal(f.calls.find(c=>c.action==='send').text,'¿Le gusta?');
    assert.equal(f.context.ENVIANDO[0].envio.sinLinea,true);assert.equal(f.context.ENVIANDO[0].envio.vence,600000);
  });
}
