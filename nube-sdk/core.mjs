// Thin browser transport. No data database, credential or model is bundled with the app.
export const BASE=()=>String(globalThis.DCARELA_NUBE_URL||globalThis.CRM_CONFIG?.localCloudBase||'https://dcarela-api.dcarela-compufoto.workers.dev').replace(/\/$/,'');
const SESSION='dcarela_nube_session_v1',DEVICE='dcarela_nube_device_v1';
const RELAY_503_REASONS=new Set(['local_server_unavailable','local_server_disconnected','local_server_busy']);
const listeners=new Set();let pendingRefresh,authReady,session;
try{session=JSON.parse(localStorage.getItem(SESSION)||'null');}catch{session=null;}
export const auth={currentUser:null};
function device(){let key=localStorage.getItem(DEVICE);if(!key){key=crypto.randomUUID().replaceAll('-','');localStorage.setItem(DEVICE,key);}return key;}
function user(value){
  if(!value)return null;
  return {...value,getIdToken:force=>idToken(force),getIdTokenResult:async force=>{
    const token=await idToken(force),encoded=token.split('.')[1].replaceAll('-','+').replaceAll('_','/');
    return {token,claims:JSON.parse(atob(encoded))};
  }};
}
function save(value){session=value?{...value,expiresAt:Date.now()+Number(value.expiresIn||3600)*1000}:null;if(session)localStorage.setItem(SESSION,JSON.stringify(session));else localStorage.removeItem(SESSION);auth.currentUser=user(session?.user);for(const callback of listeners)queueMicrotask(()=>callback(auth.currentUser));}
export async function rawApi(path,body,token,signal){
  let response;
  try{response=await fetch(BASE()+path,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(token?{Authorization:'Bearer '+token}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),credentials:'omit',...(body===undefined?{cache:'no-store'}:{}),signal});}
  catch(error){
    const code=error?.name==='TimeoutError'?'deadline-exceeded':'network-request-failed';
    throw Object.assign(new Error(code==='deadline-exceeded'?'El servidor tardó demasiado':'No se pudo conectar con el servidor'),{code});
  }
  let result;try{result=await response.json();}catch{throw Object.assign(new Error('El servidor local no esta disponible'),{code:'unavailable'});}
  // Lecturas servidas por la copia en la nube (SERVICIOS apagada): el panel avisa y apaga lo que necesita el servidor.
  const source=response.headers?.get?.('X-Dcarela-Source');
  if(response.ok&&source==='crm-copy')globalThis.dispatchEvent?.(new Event('dcarela-copia-crm'));
  else if(response.ok&&!source)globalThis.dispatchEvent?.(new Event('dcarela-servidor-vivo'));
  if(!response.ok){
    const reason=response.status===503&&RELAY_503_REASONS.has(result?.error)?result.error:null;
    if(reason==='local_server_unavailable')globalThis.dispatchEvent?.(new Event('dcarela-servidor-apagado'));
    throw Object.assign(new Error(result?.error||'No se completo la operacion'),{code:result?.code||reason||String(response.status),status:response.status});
  }return result;
}
// Sin sesion local se muestra el formulario de acceso. Ya no se carga el SDK de Firebase para heredar sesiones antiguas.
export function ready(){if(!authReady)authReady=(async()=>{if(session){auth.currentUser=user(session.user);try{await idToken();}catch(error){if(error.status===401)save(null);}}return auth.currentUser;})();return authReady;}
export async function idToken(force=false){
  if(!session)throw Object.assign(new Error('Sesion requerida'),{code:'auth/user-signed-out'});
  if(!force&&session.expiresAt>Date.now()+60000)return session.idToken;
  if(!pendingRefresh)pendingRefresh=(async()=>{
    const refresh=async()=>{let latest;try{latest=JSON.parse(localStorage.getItem(SESSION));}catch{}if(latest?.refreshToken)session=latest;if(!force&&session.expiresAt>Date.now()+60000)return session.idToken;save(await rawApi('/v1/auth/refresh',{refreshToken:session.refreshToken}));return session.idToken;};
    return navigator.locks? navigator.locks.request('dcarela_nube_refresh',refresh):refresh();
  })().finally(()=>{pendingRefresh=null;});return pendingRefresh;
}
export async function api(path,body,signal){
  await ready();const token=await idToken();
  try{return await rawApi(path,body,token,signal);}
  catch(error){
    if(error.status!==401||!session)throw error;
    // El servidor no admite un token que aquí parece vigente (su reloj cambió o la sesión se cerró): se renueva una vez y,
    // si tampoco vale, se vuelve a la pantalla de acceso en lugar de quedarse sin datos y sin decir nada.
    const nuevo=await idToken(true).catch(e=>{if(e.status===401)save(null);throw e;});
    return rawApi(path,body,nuevo,signal);
  }
}
export function onAuth(callback,error){listeners.add(callback);ready().then(()=>callback(auth.currentUser)).catch(e=>error?.(e));return()=>listeners.delete(callback);}
export async function login(email,password){save(await rawApi('/v1/auth/login',{email,password,deviceKey:device()}));authReady=Promise.resolve(auth.currentUser);return {user:auth.currentUser};}
export async function logout(){
  try{
    if(!session)return;
    const token=await idToken().catch(()=>null);
    await rawApi('/v1/auth/logout',{refreshToken:session?.refreshToken},token);
  }finally{save(null);}
}
globalThis.addEventListener?.('storage',event=>{if(event.key===SESSION){try{session=JSON.parse(event.newValue);}catch{session=null;}auth.currentUser=user(session?.user);for(const callback of listeners)callback(auth.currentUser);}});
export class Timestamp{constructor(seconds,nanoseconds){this.seconds=seconds;this.nanoseconds=nanoseconds;}static now(){return this.fromMillis(Date.now());}static fromMillis(ms){return new Timestamp(Math.floor(ms/1000),Math.floor((ms%1000)*1e6));}static fromDate(date){return this.fromMillis(date.getTime());}toMillis(){return this.seconds*1000+this.nanoseconds/1e6;}toDate(){return new Date(this.toMillis());}toJSON(){return {seconds:this.seconds,nanoseconds:this.nanoseconds};}isEqual(t){return t?.seconds===this.seconds&&t?.nanoseconds===this.nanoseconds;}}
export function encode(value){
  if(value===null)return {nullValue:null};if(typeof value==='string')return {stringValue:value};if(typeof value==='boolean')return {booleanValue:value};
  if(typeof value==='number')return Number.isSafeInteger(value)?{integerValue:String(value)}:{doubleValue:Number.isFinite(value)?value:String(value)};
  if(value?.__dcarelaTransform)return {localTransform:{kind:value.__dcarelaTransform,values:(value.values||[]).map(encode)}};
  if(value instanceof Date)return {timestampValue:value.toISOString()};if(value instanceof Timestamp)return {timestampValue:new Date(value.seconds*1000).toISOString().slice(0,19)+'.'+String(value.nanoseconds).padStart(9,'0')+'Z'};
  if(value?.path&&value.type==='document')return {referenceValue:'projects/erikccarela/databases/(default)/documents/'+value.path};
  if(Array.isArray(value))return {arrayValue:{values:value.map(encode)}};
  if(value&&typeof value==='object')return {mapValue:{fields:Object.fromEntries(Object.entries(value).map(([k,v])=>[k,encode(v)]))}};
  throw new TypeError('Dato no admitido');
}
export function decode(raw){
  if(!raw)return undefined;if('nullValue'in raw)return null;if('stringValue'in raw)return raw.stringValue;if('booleanValue'in raw)return raw.booleanValue;
  if('integerValue'in raw){const n=Number(raw.integerValue);return Number.isSafeInteger(n)?n:raw.integerValue;}if('doubleValue'in raw)return Number(raw.doubleValue);
  if('timestampValue'in raw){const s=raw.timestampValue,m=s.match(/\.(\d{1,9})Z$/);return new Timestamp(Math.floor(Date.parse(s)/1000),Number((m?.[1]||'').padEnd(9,'0')));}
  if('bytesValue'in raw)return Uint8Array.from(atob(raw.bytesValue),c=>c.charCodeAt(0));if('referenceValue'in raw)return docRef(raw.referenceValue.split('/documents/')[1]);
  if('arrayValue'in raw)return (raw.arrayValue.values||[]).map(decode);if('mapValue'in raw)return Object.fromEntries(Object.entries(raw.mapValue.fields||{}).map(([k,v])=>[k,decode(v)]));if('geoPointValue'in raw)return raw.geoPointValue;throw new TypeError('Dato remoto no admitido');
}
export const db={type:'firestore',app:{options:{projectId:'erikccarela'}}};
export function docRef(path){return {type:'document',path,id:path.split('/').at(-1),firestore:db};}
export function collectionRef(path){return {type:'collection',path,id:path.split('/').at(-1),firestore:db,constraints:[]};}
// Descodifica una sola vez por documento; cada data() entrega su propia copia de primer nivel.
export function snapshot(data){const ref=docRef(data.path),exists=!!data.exists;let leido;const lee=()=>exists?(leido??=decode({mapValue:{fields:data.fields}})):undefined;return {id:ref.id,ref,exists:()=>exists,data:()=>exists?{...lee()}:undefined,get:field=>field.split('.').reduce((v,k)=>v?.[k],lee()),metadata:{fromCache:false,hasPendingWrites:false},_wire:data};}
export function querySnapshot(data,previous){const docs=(data.documents||[]).map(snapshot),old=new Map((previous?.docs||[]).map((d,i)=>[d.id,{d,i}]));return {docs,size:docs.length,empty:!docs.length,metadata:{fromCache:false,hasPendingWrites:false},forEach:fn=>docs.forEach(fn),docChanges:()=>{
  const changes=[];docs.forEach((d,i)=>{const was=old.get(d.id);if(!was)changes.push({type:'added',doc:d,oldIndex:-1,newIndex:i});else if(JSON.stringify(was.d._wire)!==JSON.stringify(d._wire))changes.push({type:'modified',doc:d,oldIndex:was.i,newIndex:i});old.delete(d.id);});for(const {d,i} of old.values())changes.push({type:'removed',doc:d,oldIndex:i,newIndex:-1});return changes;
}};}
export function queryBody(ref){
  const body={collection:ref.path,filters:[],orderBy:[]};
  for(const c of ref.constraints||[]){if(c.type==='where')body.filters.push({field:c.field,op:c.op,value:encode(c.value)});else if(c.type==='orderBy')body.orderBy.push({field:c.field,direction:c.direction});else if(c.type==='limit')body.limit=c.n;else if(c.type==='select')body.select=c.fields;else if(!['startAfter','startAt','endAt','endBefore'].includes(c.type))throw new Error('Consulta no admitida');}
  for(const c of ref.constraints||[]){if(!['startAfter','startAt','endAt','endBefore'].includes(c.type))continue;
    if(c.values.length===1&&c.values[0]?._wire){
      const snap=c.values[0];if(!body.orderBy.some(o=>o.field==='__name__'))body.orderBy.push({field:'__name__',direction:body.orderBy.at(-1)?.direction||'asc'});
      body[c.type]=body.orderBy.map(o=>encode(o.field==='__name__'?snap.ref:snap.get(o.field)));
    }else body[c.type]=c.values.map(encode);
  }return body;
}
const watches=new Map(),busyLanes=new Set(),liveRefresh=new Set();let watchTimer;
const diagnostics=()=>globalThis.DcarelaDiagnostics;
const pageVisible=()=>typeof document==='undefined'||!document.hidden;
const crmLanes=['messages','chat','pending'];
const isCrmWatch=watch=>crmLanes.includes(watch.lane);
let liveSocket,liveRequest,liveReady=false,liveRetryAt=0,liveRenewAt=0,lastChatPoll=0,lastMessagePoll=0;
function stopCrmLive(){
  liveRequest=null;liveReady=false;liveRenewAt=0;
  const socket=liveSocket;liveSocket=null;
  if(socket&&socket.readyState<2)socket.close();
}
function requestLiveRefresh(){
  lastChatPoll=lastMessagePoll=Date.now();
  // Un aviso vivo es evidencia nueva también para la lista y Pendientes. Si su último
  // sondeo falló, no los dejes esperando el plazo de recuperación anterior.
  for(const watch of watches.values())if(isCrmWatch(watch))watch.nextPollAt=0;
  for(const lane of crmLanes){
    liveRefresh.add(lane);
    void pollLane(lane);
  }
}
async function connectCrmLive(){
  if(typeof WebSocket!=='function'||![...watches.values()].some(isCrmWatch)){
    stopCrmLive();
    return;
  }
  if(!pageVisible())return;
  if(liveSocket&&Date.now()>=liveRenewAt)stopCrmLive();
  if(liveSocket||liveRequest||Date.now()<liveRetryAt)return;
  const attempt={};liveRequest=attempt;
  diagnostics()?.setLive('conectando');
  try{
    const {ticket,expiresAt}=await api('/functions/crmApi',{action:'crmLiveTicket',sucursal_de_trabajo:'dcarela'},AbortSignal.timeout(WATCH_TIMEOUT_MS));
    if(liveRequest!==attempt||!pageVisible())return;
    if(typeof ticket!=='string'||!Number.isFinite(expiresAt)||expiresAt<=Date.now()+5000)throw new Error('Avisos no disponibles');
    const address=new URL('/__crm-live',BASE());
    address.protocol=address.protocol==='https:'?'wss:':'ws:';
    const socket=new WebSocket(address,['dcarela-crm-live',ticket]);
    liveSocket=socket;liveRenewAt=Math.min(expiresAt-5000,Date.now()+WATCH_TIMEOUT_MS);
    socket.addEventListener('message',event=>{
      if(liveSocket!==socket||!pageVisible())return;
      let type;
      try{type=JSON.parse(event.data)?.type;}catch{return;}
      if(type==='crm-ready'){
        liveReady=true;liveRenewAt=expiresAt-5000;liveRetryAt=0;
        diagnostics()?.setLive('conectado');
        diagnostics()?.record('live_ready',{component:'crmLive'});
        for(const w of watches.values())if(isCrmWatch(w))w.nextPollAt=0;
        requestLiveRefresh();
      }else if(type==='crm-change'&&liveReady){
        requestLiveRefresh();
      }
    });
    socket.addEventListener('close',event=>{
      if(liveSocket!==socket)return;
      diagnostics()?.record('live_closed',{component:'crmLive',code:'ws_'+String(event.code)});
      diagnostics()?.setLive('reintentando');
      stopCrmLive();liveRetryAt=Date.now()+10000;
      pollWhenVisible(true);
    });
  }catch(error){
    diagnostics()?.record('live_error',{component:'crmLive',code:error?.code||error?.name||'Error',status:error?.status});
    diagnostics()?.setLive('reintentando');
    if(liveRequest===attempt)liveRetryAt=Date.now()+15000;
  }finally{
    if(liveRequest===attempt)liveRequest=null;
  }
}
function pollWhenVisible(force=false){
  if(!pageVisible())return;
  void connectCrmLive();
  const now=Date.now();
  // Con el aviso en vivo conectado, el sondeo es solo la red de seguridad: cada aviso ya lo adelanta.
  if(force||now-lastMessagePoll>=(liveReady?10000:1500)){
    lastMessagePoll=now;void pollLane('messages');
  }
  if(force||now-lastChatPoll>=(liveReady?20000:3000)){
    lastChatPoll=now;void pollLane('chat');void pollLane('pending');void pollLane('aux');
  }
}
function onVisibilityChange(){
  if(!pageVisible()){stopCrmLive();return;}
  for(const w of watches.values())w.nextPollAt=0;
  liveRetryAt=0;
  pollWhenVisible(true);
}
const WATCH_TIMEOUT_MS=8000;
function watchLane(ref){
  if(/^crm_messages(?:\/|$)/.test(ref.path||''))return 'messages';
  if(ref.path==='crm_conversations'&&ref.constraints?.some(c=>c.type==='where'&&c.field==='unread'&&c.op==='>'&&c.value===0))return 'pending';
  if(/^crm_conversations(?:\/|$)/.test(ref.path||'')||ref.path==='crm_channel_state/whatsapp_qr')return 'chat';
  return 'aux';
}
const retryDelay=(failures,lane)=>{
  const base=lane==='messages'?1000:2000;
  const ceiling=lane==='messages'?5000:15000;
  return Math.min(ceiling,base*2**Math.min(Math.max(0,failures-1),4))+Math.floor(Math.random()*500);
};
function reportPollError(group,cause){
  const code=cause?.name==='TimeoutError'?'deadline-exceeded':cause?.name==='TypeError'?'network-request-failed':'unavailable';
  const error=typeof cause?.code==='string'&&cause.code?cause:Object.assign(new Error('Conexión interrumpida'),{code,...(Number.isInteger(cause?.status)?{status:cause.status}:{})});
  if(group.some(([id,w])=>watches.get(id)===w&&w.failures===0))
    diagnostics()?.record('sync_error',{component:'poll',lane:group[0]?.[1]?.lane,code:error.code,status:error.status});
  for(const [id,w] of group){
    if(watches.get(id)!==w)continue;
    w.failures++;w.nextPollAt=Date.now()+retryDelay(w.failures,w.lane);
    try{w.error?.(error);}catch{/* Una vista no debe interrumpir las demás. */}
  }
}
export function watch(ref,next,error){
  const id=crypto.randomUUID(),lane=watchLane(ref);watches.set(id,{ref,next,error,lane,hash:null,previous:null,failures:0,nextPollAt:0});
  if(!watchTimer){
    watchTimer=setInterval(pollWhenVisible,1500);
    if(typeof document!=='undefined')document.addEventListener('visibilitychange',onVisibilityChange);
    globalThis.addEventListener?.('online',onVisibilityChange);
  }
  if(busyLanes.has(lane))liveRefresh.add(lane);
  void connectCrmLive();void pollLane(lane);
  return()=>{watches.delete(id);if(!watches.size){stopCrmLive();liveRefresh.clear();clearInterval(watchTimer);watchTimer=null;if(typeof document!=='undefined')document.removeEventListener('visibilitychange',onVisibilityChange);globalThis.removeEventListener?.('online',onVisibilityChange);}};
}
async function pollLane(name){
  if(busyLanes.has(name)||!watches.size||!pageVisible())return;
  busyLanes.add(name);
  liveRefresh.delete(name);
  try{
    const lane=[...watches].filter(([,w])=>w.lane===name&&Date.now()>=w.nextPollAt);
    for(let i=0;i<lane.length;i+=12){
      const group=lane.slice(i,i+12);let result;
      try{result=await api('/v1/client/poll',{queries:group.map(([id,w])=>({id,hash:w.hash,...(w.ref.type==='document'?{path:w.ref.path}:queryBody(w.ref))}))},AbortSignal.timeout(WATCH_TIMEOUT_MS));
        if(!Array.isArray(result.results))throw new Error('Respuesta de sondeo incompleta');
      }catch(error){reportPollError(group,error);continue;}
      const byId=new Map(result.results.filter(row=>row&&typeof row.id==='string').map(row=>[row.id,row]));
      for(const [id,w] of group){
        if(watches.get(id)!==w)continue;
        const r=byId.get(id);
        if(!r){reportPollError([[id,w]]);continue;}
        if(r.error){reportPollError([[r.id,w]],Object.assign(new Error(r.error),{code:String(r.status),status:r.status}));continue;}
        const recovering=w.failures>0;
        w.failures=0;w.nextPollAt=0;
        diagnostics()?.markLane(w.lane);
        if(recovering)diagnostics()?.record('sync_recovered',{component:'poll',lane:w.lane});
        if(r.unchanged){
          if(recovering&&w.previous){
            try{w.next({...w.previous,metadata:{...(w.previous.metadata||{}),fromCache:false,hasPendingWrites:false}});}
            catch(error){diagnostics()?.record('app_error',{component:'watch',lane:w.lane,code:error?.name||'Error'});try{w.error?.(error);}catch{/* Una vista no debe interrumpir las demás. */}}
          }
          continue;
        }
        try{const snap=w.ref.type==='document'?snapshot(r.value):querySnapshot(r.value,w.previous);w.next(snap);w.hash=r.hash;w.previous=snap;}
        catch(error){diagnostics()?.record('app_error',{component:'watch',lane:w.lane,code:error?.name||'Error'});try{w.error?.(error);}catch{/* La siguiente consulta aún puede continuar. */}}
      }
    }
  }finally{
    busyLanes.delete(name);
    if(liveRefresh.has(name))void pollLane(name);
  }
}
