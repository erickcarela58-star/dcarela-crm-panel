// El asistente del dueño (v556): conversación, avance del equipo y propuestas para aprobar sin salir de donde se está.
// Nada llega a un cliente desde aquí sin pasar por las mismas confirmaciones de «Empleado digital».
import { confirmaPropuesta, pintaTarjeta, quePasa, traeFlyer } from './empleado-view.mjs?v=556';

const LARGO = 600, TURNOS = 6, CADA_ABIERTO_MS = 3000, CADA_CERRADO_MS = 12000, NOTA = '\n\nRegistro del sistema:';
const ATAJOS = Object.freeze([
  { texto:'¿Qué es lo más importante hoy?' },
  { texto:'¿Cuánto se vendió hoy?', equipo:true },
  { texto:'¿Qué sesiones y entregas están pendientes?', equipo:true },
  { texto:'Prepare los seguimientos de quienes cotizaron y no reservaron' },
  { texto:'Ordene los chats que ya terminaron', equipo:true },
]);
// La nota del servidor solo hace falta cuando el texto promete algo que no quedó guardado.
const promete = t => /dej[éoó]|prepar|propuest|propuse|aprob/i.test(t);
const limpia = t => String(t || '').replace(/\*\*/g, '').trim();

export function pintaCharla(datos, esc) {
  if (!datos) return '<p class="asi-nota" role="status"><span class="cargando"></span> Abriendo…</p>';
  const turnos = datos.turnos.slice(0, TURNOS).reverse(), porAprobar = datos.propuestas.filter(p => p.estado === 'propuesta');
  const charla = turnos.map(t => {
    const [informe, nota] = String(t.informe || '').split(NOTA), vivo = datos.trabajando && t.id === datos.turnos[0].id;
    const equipo = (datos.actividad || []).map(a => '<li class="' + esc(a.estado) + '">' + esc(a.agente) + '</li>').join('');
    return (t.encargo ? '<p class="asi-yo">' + esc(t.encargo) + '</p>' : '<p class="asi-nota">Revisión del día</p>')
      + (vivo ? '<div class="asi-el" role="status"><span class="cargando"></span> Revisando el CRM…' + (equipo ? '<ul class="asi-equipo" aria-label="Subagentes trabajando">' + equipo + '</ul>' : '') + '</div>'
        : '<p class="asi-el">' + esc(limpia(informe) || 'No dejó respuesta.') + '</p>' + (/no guardó ninguna/.test(nota || '') && promete(informe) ? '<p class="asi-nota">En esta respuesta no quedó guardada ninguna acción.</p>' : ''));
  }).join('');
  const atajos = datos.trabajando ? '' : '<div class="asi-atajos">' + ATAJOS.filter(a => !a.equipo || datos.conEquipo).map(a => '<button type="button" data-asi-atajo>' + esc(a.texto) + '</button>').join('') + '</div>';
  return (charla || '<p class="asi-el">Dígame qué necesita. Reviso los chats, las sesiones y la agenda, y le dejo cada acción lista para aprobar aquí mismo.</p>')
    + (porAprobar.length ? '<h2 class="asi-titulo">Por aprobar · ' + porAprobar.length + '</h2><div class="emp-tarjetas">' + porAprobar.map(p => pintaTarjeta(p, esc)).join('') + '</div>' : '') + atajos;
}
// Por qué no puede trabajar ahora, o cadena vacía.
export function impide(datos) {
  if (!datos) return '';
  if (!datos.conClaude) return 'Falta la clave de Claude: todavía no puede trabajar.';
  return datos.usdMes >= datos.topeUsd ? 'Llegó al tope de créditos del mes.' : '';
}

export function createAsistente({ esc, llama, avisa, confirma, abreChat, alCambiar }) {
  let raiz = null, datos = null, abierto = false, ocupado = false, reloj = 0, pintado = '';
  const cuerpo = () => raiz.querySelector('.asi-cuerpo'), forma = () => raiz.querySelector('form');
  function programa() {
    clearTimeout(reloj);
    if (datos?.trabajando) reloj = setTimeout(() => void consulta(), abierto ? CADA_ABIERTO_MS : CADA_CERRADO_MS);
  }
  function pinta() {
    if (!raiz || !abierto) return;
    const aviso = impide(datos) || datos?.aviso || '', pie = raiz.querySelector('.asi-aviso'), html = pintaCharla(datos, esc);
    pie.textContent = aviso; pie.hidden = !aviso;
    forma().querySelector('button').disabled = ocupado || !datos || datos.trabajando || !!impide(datos);
    if (html === pintado) return;
    const c = cuerpo(), abajo = c.scrollHeight - c.scrollTop - c.clientHeight < 60, foco = document.activeElement?.closest?.('[data-emp-id]')?.dataset.empId;
    // Un mensaje a medio corregir no se pierde porque llegue una respuesta.
    const textos = [...c.querySelectorAll('[data-emp-texto]')].filter(t => t.value !== t.defaultValue).map(t => [t.closest('[data-emp-id]').dataset.empId, t.value]);
    c.innerHTML = pintado = html;
    for (const [id, valor] of textos) { const t = c.querySelector('[data-emp-id="' + CSS.escape(id) + '"] [data-emp-texto]'); if (t) t.value = valor; }
    if (foco) c.querySelector('[data-emp-id="' + CSS.escape(foco) + '"] [data-emp-texto]')?.focus();
    else if (abajo) alUltimo();
  }
  // Se queda en la última respuesta; las tarjetas siguen debajo.
  function alUltimo() { const c = cuerpo(), ultimo = [...c.querySelectorAll('.asi-yo,.asi-el')].at(-2) || c.querySelector('.asi-el'); if (ultimo) c.scrollTop = ultimo.offsetTop - 12; }
  async function pide(cuerpoPedido) {
    if (ocupado) return null;
    ocupado = true; pinta();
    raiz.querySelectorAll('[data-emp-decide]').forEach(b => { b.disabled = true; });
    const r = await llama({ action:'crmEmpleado', ...cuerpoPedido }).catch(() => null);
    ocupado = false; pintado = '';
    if (r?.ok) { alCambiar(r); return r; }
    avisa('No se pudo completar', r?.error || 'Sin respuesta del servidor.');
    pinta();
    return null;
  }
  async function consulta() {
    if (ocupado) return programa();
    const r = await llama({ action:'crmEmpleado', operation:'status' }).catch(() => null);
    if (ocupado) return;
    if (r?.ok) return alCambiar(r);
    if (!datos && abierto) { cuerpo().innerHTML = '<p class="asi-el" role="alert">No se pudo abrir el asistente. ' + esc(r?.error || 'Sin respuesta del servidor.') + '</p><div class="asi-atajos"><button type="button" data-asi-reintenta>Reintentar</button></div>'; pintado = ''; return; }
    programa();
  }
  async function envia(texto) {
    const encargo = texto.trim(), caja = forma().encargo;
    if (!encargo || ocupado || !datos || datos.trabajando || impide(datos)) return;
    if (await pide({ operation:'trabaja', encargo })) { if (caja.value.trim() === encargo) caja.value = ''; alUltimo(); }
  }
  async function decide(boton) {
    const tarjeta = boton.closest('[data-emp-id]'), p = datos.propuestas.find(x => x.id === tarjeta.dataset.empId), aprobar = boton.dataset.empDecide === 'si';
    if (!p) return;
    const texto = tarjeta.querySelector('[data-emp-texto]')?.value.trim();
    if (aprobar && !await confirmaPropuesta(p, texto, datos, { avisa, confirma })) return;
    if (await pide({ operation:'decide', id:p.id, aprobar, ...(aprobar && p.tipo === 'mensaje' ? { texto } : {}) })) avisa('Listo', aprobar ? quePasa(p) + ': hecho.' : 'Propuesta descartada.');
  }
  return {
    monta(nodo) {
      raiz = nodo;
      raiz.innerHTML = '<div class="asi-cuerpo" aria-live="polite"></div><p class="asi-aviso" hidden></p><form class="asi-pide"><textarea name="encargo" rows="2" maxlength="' + LARGO + '" aria-label="Escríbale al asistente" placeholder="Pregunte o pida algo…"></textarea><button class="btn-solido">Enviar</button></form>';
      raiz.addEventListener('submit', ev => { ev.preventDefault(); void envia(ev.target.encargo.value); });
      raiz.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && ev.target.name === 'encargo') { ev.preventDefault(); void envia(ev.target.value); } });
      raiz.addEventListener('click', ev => {
        const b = ev.target.closest('button');
        if (!b) return;
        if ('asiAtajo' in b.dataset) return void envia(b.textContent);
        if ('asiReintenta' in b.dataset) return void consulta();
        if (b.dataset.empChat) return abreChat(b.dataset.empChat);
        if ('empFlyer' in b.dataset) return void traeFlyer(b, { llama, avisa });
        if (b.dataset.empDecide) void decide(b);
      });
    },
    // Todo lo que contesta el servidor entra por aquí, venga del asistente o de la pantalla «Empleado digital».
    recibe(r) { datos = r; pinta(); programa(); },
    abre(si, propuesta) {
      const entra = si && !abierto;
      abierto = si; pinta();
      if (entra) { alUltimo(); void consulta(); }
      if (si && propuesta) raiz.querySelector('[data-emp-id="' + CSS.escape(propuesta) + '"]')?.scrollIntoView({ block:'start' });
      programa();
    },
  };
}
