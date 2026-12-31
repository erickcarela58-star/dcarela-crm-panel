// «IA conectada», en Configuración: qué agente y qué modelo hace cada tarea programada, cada cuánto y qué dejó. Los modelos, los recomendados y
// las explicaciones los manda el servidor (crmAgentes); aquí no hay ninguna lista propia. Solo el dueño puede cambiarlos.
const enRD = v => new Date(v).toLocaleString('es-DO', { timeZone:'America/Santo_Domingo', day:'numeric', month:'short', hour:'numeric', minute:'2-digit' });
export const cadaTexto = min => min >= 1440 ? 'Una vez al día' : min % 60 ? 'Cada ' + min + ' minutos' : min === 60 ? 'Cada hora' : 'Cada ' + min / 60 + ' horas';
const horaTexto = h => (h % 12 || 12) + (h < 12 ? ' a. m.' : ' p. m.');
const opcion = (valor, texto, elegido, esc) => '<option value="' + esc(String(valor)) + '"' + (valor === elegido ? ' selected' : '') + '>' + esc(texto) + '</option>';
const mejor = (t, m) => m.agente === t.recomendado.agente && m.id === t.recomendado.modelo;

function pintaTarea(t, d, esc) {
  const no = d.puede_cambiar ? '' : ' disabled', m = d.modelos.find(x => x.agente === t.agente && x.id === t.modelo), id = esc(t.clave);
  const elige = '<label>Quién la hace<select data-ia-modelo="' + id + '"' + no + '>'
    + d.agentes.filter(a => a.clave !== 'apagado' && d.modelos.some(x => x.agente === a.clave && (!t.solo_ve || x.ve))).map(a => '<optgroup label="' + esc(a.nombre + ' (' + a.donde + ')') + '">' + d.modelos.filter(x => x.agente === a.clave && (!t.solo_ve || x.ve)).map(x => opcion(a.clave + '|' + x.id, x.nombre + (mejor(t, x) ? ' · recomendado' : ''), t.agente + '|' + t.modelo, esc)).join('') + '</optgroup>').join('')
    + opcion('apagado|', 'Apagada', t.agente + '|' + t.modelo, esc) + '</select></label>';
  const ritmo = t.agente === 'apagado' ? '' : (t.cada.length > 1 ? '<label>Cada cuánto<select data-ia-cada="' + id + '"' + no + '>' + t.cada.map(c => opcion(c, cadaTexto(c), t.cada_min, esc)).join('') + '</select></label>' : '')
    + (t.clave === 'resumen' ? '' : '<label>' + (t.solo_ve ? 'Flyers' : 'Mensajes') + ' por vez<select data-ia-tope="' + id + '"' + no + '>' + Array.from({ length:d.tope[1] - d.tope[0] + 1 }, (_, i) => opcion(d.tope[0] + i, String(d.tope[0] + i), t.tope, esc)).join('') + '</select></label>');
  const nota = t.retirado ? 'El modelo que tenía ya no está en la lista: se apagó. Elija otro.' : !m ? '' : m.costo + '. ' + (mejor(t, m) ? t.recomendado.por_que : m.sirve);
  return '<article class="ia-tarea"><header><h3>' + esc(t.nombre) + '</h3>' + (t.agente === 'apagado' ? '<i class="chip">Apagada</i>' : t.fuera ? '<i class="chip medio">' + (t.solo_ve ? 'Las fotos salen' : 'Los chats salen') + ' de su PC</i>' : '<i class="chip ok">No sale de su PC</i>') + '</header>'
    + '<p>' + esc(t.que_hace + ' ' + t.deja) + '</p><div class="ia-elige">' + elige + ritmo + '</div>' + (nota ? '<p class="cf-nota">' + esc(nota) + '</p>' : '')
    + '<p class="ia-ultima' + (t.ultima?.estado === 'fallo' ? ' mal' : '') + '">' + (t.ultima ? '<time>' + esc(enRD(t.ultima.inicio)) + '</time> ' + esc(t.ultima.dice) : 'Todavía no ha trabajado.') + '</p></article>';
}
export function pintaIa(d, esc) {
  return '<div class="cf-fila"><div class="cf-que"><b>Trabajo programado</b><span>De ' + horaTexto(d.horas[0]) + ' a ' + horaTexto(d.horas[1]) + ', hasta ' + Number(d.mensajes_dia) + ' mensajes' + (d.flyers_dia ? ' y ' + Number(d.flyers_dia) + ' flyers' : '') + ' al día. Todo queda por aprobar: nada se envía solo.</span></div>'
    + '<div class="cf-control"><input type="checkbox" role="switch" class="cf-sw" data-ia-todo aria-label="Trabajo programado"' + (d.encendido ? ' checked' : '') + (d.puede_cambiar ? '' : ' disabled') + '></div></div>'
    + '<p class="ia-corredor ' + (d.corredor.estado === 'bien' ? '' : 'medio') + '" role="status">' + esc(d.corredor.dice) + '</p>'
    + (d.puede_cambiar ? '' : '<p class="cf-nota">Solo el dueño puede cambiar esto.</p>')
    + '<div class="ia-tareas"' + (d.encendido ? '' : ' data-apagado') + '>' + d.tareas.map(t => pintaTarea(t, d, esc)).join('') + '</div>'
    + (d.resumen ? '<h3>Resumen del día</h3><p class="ia-resumen">' + esc(d.resumen.texto) + '</p><p class="cf-nota">' + esc(enRD(d.resumen.at)) + '</p>' : '')
    + (d.solo_a_mano.length ? '<h3>Para usar a mano</h3>' + d.solo_a_mano.map(x => '<div class="cf-fila"><div class="cf-que"><b>' + esc(x.nombre) + '</b><span>' + esc(x.por_que) + '</span></div><div class="cf-control"><i>' + esc(x.costo) + '</i></div></div>').join('') : '');
}
// Lo que se guarda al tocar un control: solo esa tarea y solo los cuatro datos que el servidor acepta.
export function tareaCon(t, cambio) {
  const x = { agente:t.agente, modelo:t.modelo, cada_min:t.cada_min, tope:t.tope, ...cambio };
  return { [t.clave]:x };
}
export function createIaConectada({ esc, llama, avisa, confirma }) {
  let nodo = null, datos = null, ocupado = false, pedido = 0;
  const pinta = () => { if (nodo) nodo.innerHTML = pintaIa(datos, esc); };
  async function carga() {
    const mio = ++pedido, r = await llama({ action:'crmAgentes', operation:'lee' }).catch(() => null);
    if (mio !== pedido || !nodo) return;
    if (r?.ok && r.tareas) { datos = r; return pinta(); }
    nodo.innerHTML = '<p class="cf-aviso" role="alert">' + esc([400, 404, 503].includes(r?.status) ? 'El servidor todavía no tiene instalada esta parte.' : r?.status === 403 ? 'Solo un administrador puede verla.' : 'No se pudo leer. ' + (r?.error || 'Sin respuesta del servidor.')) + ' <button type="button" class="btn-linea" data-ia-otra>Reintentar</button></p>';
  }
  async function guarda(cuerpo) {
    if (ocupado) return;
    ocupado = true; pedido++; nodo.querySelectorAll('select,input').forEach(x => { x.disabled = true; });
    const pide = extra => llama({ action:'crmAgentes', operation:'guarda', ...cuerpo, ...extra }).catch(() => null);
    let r = await pide({}), dijoNo = false;
    // Mandar los chats a una empresa de fuera lo pregunta el servidor con sus palabras; sin un sí, no se guarda.
    if (r?.code === 'acepta_datos') { if (await confirma(r.error + '\n\n¿Usarlo de todas formas?', { si:'Sí, usarlo', no:'Seguir como estaba' })) r = await pide({ acepto_datos:true }); else dijoNo = true; }
    ocupado = false;
    if (r?.ok) datos = r;
    pinta();
    if (!dijoNo) avisa(r?.ok ? 'Guardado' : 'No se pudo guardar', r?.ok ? 'Se usa desde la próxima vez que trabaje.' : r?.error || 'Sin respuesta del servidor.');
  }
  function cambia(el) {
    if (!datos?.puede_cambiar) return;
    if ('iaTodo' in el.dataset) return void guarda({ encendido:el.checked });
    const t = clave => datos.tareas.find(x => x.clave === clave);
    if (el.dataset.iaModelo) { const [agente, modelo] = el.value.split('|'); return void guarda({ tareas:tareaCon(t(el.dataset.iaModelo), { agente, modelo }) }); }
    if (el.dataset.iaCada) return void guarda({ tareas:tareaCon(t(el.dataset.iaCada), { cada_min:Number(el.value) }) });
    if (el.dataset.iaTope) return void guarda({ tareas:tareaCon(t(el.dataset.iaTope), { tope:Number(el.value) }) });
  }
  return { monta(donde) {
    nodo = donde; nodo.innerHTML = '<p class="cf-aviso"><span class="cargando"></span> Cargando…</p>';
    nodo.addEventListener('change', ev => { ev.stopPropagation(); cambia(ev.target); });
    nodo.addEventListener('click', ev => { if (ev.target.closest('[data-ia-otra]')) void carga(); });
    void carga();
  } };
}
