// El buscador de la bandeja: lo que se escribe se busca también en el servidor (todas las personas y todos los mensajes, aunque el chat
// no esté cargado aquí). Se espera a que la persona deje de escribir y una respuesta vieja nunca tapa a la nueva.
export const MINIMO = 3;
const ESPERA_MS = 350, REINTENTO_MS = 900, REINTENTOS = 3;

export function creaBuscador({ pide, pinta, espera = ESPERA_MS, pausa = setTimeout, suelta = clearTimeout }){
  let turno = 0, reloj = null, ultimo = '';
  const cancela = () => { turno++; ultimo = ''; suelta(reloj); };
  const corre = async (texto, mio) => {
    for (let intento = 0; ; intento++) {
      const r = await pide(texto);
      if (mio !== turno) return;
      // Hay dos búsquedas de otras personas en curso: se vuelve a pedir en un momento, sin molestar.
      if (r?.status === 429 && intento < REINTENTOS) {
        await new Promise(s => pausa(s, REINTENTO_MS));
        if (mio !== turno) return;
        continue;
      }
      return pinta({ texto, r, buscando:false });
    }
  };
  return {
    cancela,
    busca(valor, { ya = false } = {}){
      const texto = String(valor || '').trim();
      if (texto.length < MINIMO) { cancela(); return pinta({ texto, r:null, buscando:false }); }
      if (texto === ultimo && !ya) return;
      const mio = ++turno;
      ultimo = texto;
      suelta(reloj);
      pinta({ texto, r:null, buscando:true });
      reloj = pausa(() => { void corre(texto, mio); }, ya ? 0 : espera);
    },
  };
}

/** El filtro de la bandeja mientras se busca: al empezar a escribir pasa a «Todos» y al borrar vuelve al que había, o al último tocado. */
export function creaFiltroDeBusqueda(){
  let antes = null;
  const hay = texto => !!String(texto || '').trim();
  return {
    escribe(texto, filtro){
      if (hay(texto) === (antes !== null)) return filtro;
      if (antes === null) { antes = filtro; return 'todos'; }
      const vuelve = antes;
      antes = null;
      return vuelve;
    },
    elige(texto, filtro){ if (hay(texto)) antes = filtro; return filtro; },
  };
}

const limpia = c => c.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** Marca en el fragmento las palabras buscadas, sin importar tildes ni mayúsculas; un teléfono, aunque lleve guiones o espacios. */
export function resalta(fragmento, consulta, esc){
  const letras = [...String(fragmento || '')], sitios = [];
  let normal = '';
  letras.forEach((letra, i) => { for (const c of limpia(letra)) { normal += c; sitios.push(i); } });
  const marcadas = new Set(), marca = (a, b) => { for (let i = a; i < b; i++) marcadas.add(sitios[i]); };
  const cifras = String(consulta).replace(/\D/g, ''), esNumero = /^[\d\s+().-]+$/.test(String(consulta).trim()) && cifras.length >= 7;
  const partes = esNumero ? [[...(cifras.length === 11 && cifras[0] === '1' ? cifras.slice(1) : cifras)].join('[\\s().-]*')]
    : [...new Set(limpia(String(consulta)).split(/\s+/).filter(Boolean))].map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  for (const parte of partes) for (const x of normal.matchAll(new RegExp(parte, 'g'))) marca(x.index, x.index + x[0].length);
  let html = '', dentro = false;
  letras.forEach((letra, i) => {
    if (marcadas.has(i) !== dentro) { html += dentro ? '</mark>' : '<mark>'; dentro = !dentro; }
    html += esc(letra);
  });
  return html + (dentro ? '</mark>' : '');
}

/** La respuesta agrupada por chat. Un servidor anterior solo manda la lista suelta: se agrupa aquí. */
export function chatsDe(r){
  if (Array.isArray(r?.chats)) return r.chats;
  const por = new Map();
  for (const m of r?.resultados || []) {
    const c = por.get(m.conversation_id) || { conversation_id:m.conversation_id, nombre:m.contacto, telefono:'', canal:m.canal, por:'mensaje', total:0, mensajes:[] };
    por.set(m.conversation_id, { ...c, total:c.total + 1, mensajes:[...c.mensajes, m] });
  }
  return [...por.values()];
}
const cuantos = (n, uno, varios) => n.toLocaleString('es-DO') + ' ' + (n === 1 ? uno : varios);

/** `yaEnLista`: chats que la lista de abajo ya enseña por su nombre; no se repiten arriba. `fecha(iso)` y `telefono(t)` los pone el panel. */
export function pintaResultados({ r, texto, esc, fecha, telefono, yaEnLista = new Set() }){
  const chats = chatsDe(r), personas = chats.filter(c => c.por === 'contacto' && !yaEnLista.has(c.conversation_id)), conMensajes = chats.filter(c => c.mensajes?.length);
  const ignorado = c => c.ignorado ? '<em>ignorado</em>' : '';
  const nombre = c => esc(c.nombre || (c.telefono ? telefono(c.telefono) : 'Sin nombre'));
  const persona = c => '<button type="button" class="resfila" data-resconv="' + esc(c.conversation_id) + '"><span class="resquien"><span>' + nombre(c) + ignorado(c) + '</span><i>' + esc(fecha(c.ultimo)) + '</i></span>'
    + (c.telefono ? '<span class="restexto">' + esc(telefono(c.telefono)) + '</span>' : '') + '</button>';
  const fila = (c, m) => '<button type="button" class="resfila resmsg" data-resconv="' + esc(c.conversation_id) + '" data-resmsg="' + esc(m.id) + '" data-resfecha="' + esc(m.created_at || '') + '">'
    + '<span class="restexto">' + (m.direction === 'out' ? '<b>Usted:</b> ' : '') + resalta(m.texto, texto, esc) + '</span><i>' + esc(fecha(m.created_at)) + '</i></button>';
  const grupo = c => '<section class="resgrupo" data-resgrupo="' + esc(c.conversation_id) + '"><button type="button" class="resquien" data-resconv="' + esc(c.conversation_id) + '"><span>' + nombre(c) + ignorado(c) + '</span>'
    + '<i>' + cuantos(c.total, 'mensaje', 'mensajes') + '</i></button>' + c.mensajes.map(m => fila(c, m)).join('')
    + (c.total > c.mensajes.length ? '<button type="button" class="resmas" data-resmas="' + esc(c.conversation_id) + '">Ver los ' + c.total.toLocaleString('es-DO') + ' de este chat</button>' : '') + '</section>';
  if (!personas.length && !conMensajes.length)
    return '<div class="resvacio">Ningún mensaje dice eso' + (r?.mirados ? ' (se buscó en los ' + r.mirados.toLocaleString('es-DO') + ' guardados)' : '') + '.</div>';
  const quedan = Math.max(0, (r?.total_chats || 0) - conMensajes.length);
  return (personas.length ? '<div class="rescab">Otros chats</div>' + personas.map(persona).join('') : '')
    + (conMensajes.length ? '<div class="rescab">Mensajes · ' + cuantos(r?.total_chats || conMensajes.length, 'chat', 'chats') + '</div>' + conMensajes.map(grupo).join('') : '')
    + (quedan ? '<div class="resvacio">Hay ' + cuantos(quedan, 'chat más', 'chats más') + ' con eso. Escriba otra palabra para afinar.</div>' : '');
}
