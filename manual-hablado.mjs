// El manual hablado: dos minutos por las pantallas de todos los días. Una voz explica, el texto se lee igual y se señala el sitio.
// Solo navega y señala: no abre chats (los marcaría como leídos), no escribe, no envía ni cambia datos.
// La voz de cada paso es ayudas/voz/<id>.mp3 y dice exactamente su `texto`: si se cambia uno, se graba otra vez (herramientas/graba-manual.ps1).
import { buscaVisible, encuadra } from './guia-crm.mjs?v=588';

// `vista`: pantalla donde ocurre (si la persona no la tiene, el paso no sale). `toca`: la persona pulsa lo señalado para seguir.
export const PASOS_MANUAL = Object.freeze([
  { id: 'bienvenida', vista: 'conversations', en: '#nav .grupo-menu, #barraTel', titulo: 'Bienvenido', texto: 'Bienvenido. En dos minutos va a saber usar el CRM. En el menú está lo de todos los días. Lo demás queda guardado en «Más opciones».' },
  { id: 'chats', vista: 'conversations', en: '#filtros', titulo: 'Empiece por los chats', texto: 'Empiece siempre por Conversaciones. El número al lado dice cuántos chats no se han leído. Con «Sin responder» ve a quién le falta respuesta.' },
  { id: 'abrir', vista: 'conversations', en: '#chats [data-conv]', titulo: 'Un toque abre el chat', texto: 'Toque un nombre y se abre su chat. Debajo del nombre dice en qué va ese cliente: cotizando, pendiente de reserva o reservado.' },
  { id: 'escribir', vista: 'conversations', en: '.caja-msg textarea, #chats [data-conv]', titulo: 'Conteste, agende y cotice ahí mismo', texto: 'Dentro del chat puede contestar, agendar y cotizar sin salir. Lea el mensaje antes de mandarlo. Al terminar pulse «Atendido»: sale de sus pendientes y vuelve si el cliente escribe otra vez.' },
  { id: 'agenda-ir', vista: 'conversations', va: 'agenda', en: 'a[data-vista="agenda"]', toca: 'Toque «Agenda»', titulo: 'Ahora, la Agenda', texto: 'Ahora le toca a usted. Pulse «Agenda» en el menú.' },
  { id: 'agenda', vista: 'agenda', en: '#vista-agenda .at-cuerpo, #vista-agenda .agcal, #vista-agenda .at-col, #vista-agenda .at-celda', titulo: 'Agendar y mover citas', texto: 'Toque un hueco libre para agendar. Para cambiar una cita, arrástrela a otro día u hora. Rellena es confirmada, gris es sesión hecha, y con borde es que falta confirmar.' },
  { id: 'hoy-ir', vista: 'agenda', va: 'hoy', en: 'a[data-vista="hoy"]', toca: 'Toque «Hoy»', titulo: 'Su lista del día', texto: 'Muy bien. Ahora pulse «Hoy».' },
  { id: 'hoy', vista: 'hoy', en: '#vista-hoy .fe-lista, #vista-hoy .hoja', titulo: 'Lo que toca hacer', texto: 'Aquí está su trabajo del día: a quién contestar, las sesiones y las facturas que pidió la Caja. El botón relleno es lo que toca hacer. Lo demás está en «Más».' },
  { id: 'ventas', vista: 'cotizaciones', en: '#vista-cotizaciones .cotz, #vista-cotizaciones .hoja', titulo: 'Cotizaciones', texto: 'Las cotizaciones de cada cliente están en su chat, en la ficha. Aquí las ve todas juntas. Cuando el cliente acepte, márquela como aprobada. Si un precio no aparece, pregunte antes de prometerlo.' },
  { id: 'clientes', vista: 'poscustomers', en: '#vista-poscustomers .tabla, #vista-poscustomers .hoja', titulo: 'Qué compró y cuánto debe', texto: 'En Clientes ve lo que compró cada persona y cuánto debe, tal como está en la Caja.' },
  { id: 'buscar', en: '#btnQueHacer', titulo: '¿No encuentra algo?', texto: '¿No encuentra algo? Toque la lupa y escríbalo con sus palabras, por ejemplo: mover una cita.' },
  { id: 'final', en: '#btnAyuda, #btnQueHacer', titulo: 'Listo', texto: 'Y si se le olvida una pantalla, toque el signo de pregunta. Este manual puede repetirlo cuando quiera. Ya está listo para atender.' },
]);
export const VISTO_MANUAL = 'manual';
const ICO = { pausa: '<path d="M8 5v14M16 5v14"/>', sigue: '<path d="M7 5l12 7-12 7z"/>', repite: '<path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4"/>' };
const ico = k => '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICO[k] + '</svg>';

/** Los pasos que esta persona puede ver. Un «pulse X» se va junto con la pantalla a la que lleva. */
export const pasosPara = (puedeVer, pasos = PASOS_MANUAL) => pasos.filter(p => (!p.vista || puedeVer(p.vista)) && (!p.va || puedeVer(p.va)));

export function creaManual({ esc, ve, vista, puedeVer, alTerminar = () => {}, doc = document, voz = id => new Audio('ayudas/voz/' + id + '.mp3?v=588'), espera = 2500 }) {
  let caja = null, pasos = [], i = 0, audio = null, turno = 0, pausado = false, foco = null, destino = '';
  const $ = s => caja.querySelector(s);
  const calla = () => { if (!audio) return; audio.onended = audio.ontimeupdate = audio.onerror = null; audio.pause(); audio = null; };
  const coloca = () => { if (caja) encuadra(caja, buscaVisible(pasos[i].en, doc), doc); };
  function cierra(completo = false) {
    if (!caja) return;
    turno++; calla(); caja.remove(); caja = null; doc.body.classList.remove('con-manual');
    doc.removeEventListener('keydown', tecla, true); globalThis.removeEventListener?.('resize', coloca); foco?.focus?.({ preventScroll: true }); alTerminar(completo);
  }
  function tecla(ev) {
    // El tabulador no sale del cartel: detrás hay botones que sí hacen cosas.
    if (ev.key === 'Tab') {
      const b = [...caja.querySelectorAll('button')], k = b.indexOf(doc.activeElement);
      ev.preventDefault(); ev.stopPropagation(); b[(k + (ev.shiftKey ? b.length - 1 : 1) + (k < 0 && ev.shiftKey ? 1 : 0)) % b.length].focus(); return;
    }
    const hace = { Escape: () => cierra(), ArrowRight: () => sigue(), ArrowLeft: () => i && va(i - 1), ' ': () => ev.target.closest?.('button') ? null : pausa() }[ev.key];
    if (!hace || (ev.key === ' ' && ev.target.closest?.('button'))) return;
    ev.preventDefault(); ev.stopPropagation(); hace();
  }
  const pintaPausa = () => { const b = caja && $('[data-mh-pausa]'); if (b) { b.innerHTML = ico(pausado ? 'sigue' : 'pausa'); b.setAttribute('aria-label', pausado ? 'Seguir' : 'Pausar'); } };
  function pausa(si = !pausado) { pausado = si; if (audio) { if (si) audio.pause(); else audio.play().catch(sinVoz); } pintaPausa(); }
  // Sin voz (el navegador la frenó o no hay altavoz) el manual sigue: se lee y se avanza a mano.
  function sinVoz() { if (!caja) return; pausado = true; pintaPausa(); $('.mh-voz').hidden = false; }
  // Un audio que falla no calla los demás: se avisa en ese paso y el siguiente lo vuelve a intentar.
  const sinAudio = () => { if (caja) $('.mh-voz').hidden = false; };
  const lleva = id => { destino = id; if (vista() !== id) ve(id); };
  function sigue() { const p = pasos[i]; if (p.va) lleva(p.va); va(i + 1); }
  /** La pantalla cambió: si no la cambió el manual (botón «atrás», otra pestaña del menú), se cierra. */
  function alCambiarVista() { if (caja && destino && vista() !== destino) cierra(); }
  async function aparece(p, mio) {
    const fin = Date.now() + espera;
    while (mio === turno && !buscaVisible(p.en, doc) && Date.now() < fin) await new Promise(r => setTimeout(r, 80));
    return mio === turno;
  }
  async function va(n) {
    if (n >= pasos.length) return cierra(true);
    const mio = ++turno; calla(); i = Math.max(0, n);
    const p = pasos[i], ultimo = i === pasos.length - 1;
    if (p.vista) lleva(p.vista);
    if (!await aparece(p, mio)) return;
    buscaVisible(p.en, doc)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    caja.classList.toggle('mh-toca', !!p.toca);
    $('.gc-paso').innerHTML = '<div class="mh-barra" role="progressbar" aria-label="Avance del manual" aria-valuemin="1" aria-valuemax="' + pasos.length + '" aria-valuenow="' + (i + 1) + '">' + pasos.map((_, k) => '<i' + (k < i ? ' class="ya"' : '') + '><b></b></i>').join('') + '</div>'
      + '<b>' + esc(p.titulo) + '</b><p aria-live="polite">' + esc(p.texto) + '</p><p class="mh-voz" hidden>La voz está en pausa. Pulse ▶ para oírla o siga leyendo.</p>'
      + '<div class="gc-pie"><button type="button" class="btn-linea mh-ico" data-mh-pausa></button><button type="button" class="btn-linea mh-ico" data-mh-repite aria-label="Repetir este paso">' + ico('repite') + '</button><span></span>'
      + (ultimo ? '' : '<button type="button" class="btn-linea" data-mh-sale>Salir</button>') + '<button type="button" class="btn-solido" data-mh-sigue>' + (ultimo ? 'Listo' : p.toca ? esc(p.toca) : 'Siguiente') + '</button></div>';
    pintaPausa(); coloca(); $('[data-mh-sigue]').focus({ preventScroll: true });
    audio = voz(p.id); const barra = $('.mh-barra').children[i].firstElementChild;
    audio.ontimeupdate = () => { barra.style.transform = 'scaleX(' + Math.min(1, audio.currentTime / (audio.duration || 1)) + ')'; };
    // Al acabar la voz pasa solo; donde le toca a la persona, y al final, espera.
    audio.onended = () => { barra.style.transform = 'scaleX(1)'; if (!p.toca && !ultimo) setTimeout(() => { if (mio === turno && !pausado) sigue(); }, 450); };
    audio.onerror = sinAudio;
    if (!pausado) audio.play()?.catch?.(() => { if (mio === turno) sinVoz(); });
  }
  function pulsa(ev) {
    if (ev.target.closest('[data-mh-sigue]')) return sigue();
    if (ev.target.closest('[data-mh-sale]')) return cierra();
    if (ev.target.closest('[data-mh-pausa]')) return pausa();
    if (ev.target.closest('[data-mh-repite]')) { pausado = false; return void va(i); }
    const p = pasos[i], r = p.toca && buscaVisible(p.en, doc)?.getBoundingClientRect();
    if (r && ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom) sigue();
  }
  function empieza() {
    cierra(); pasos = pasosPara(puedeVer); if (!pasos.length) return false;
    foco = doc.activeElement; pausado = false; destino = '';
    caja = doc.createElement('div'); caja.className = 'gc-recorrido mh'; caja.innerHTML = '<div class="gc-foco"></div><div class="gc-paso" role="dialog" aria-modal="true" aria-label="Manual hablado del CRM"></div>';
    caja.addEventListener('click', pulsa); doc.body.appendChild(caja); doc.body.classList.add('con-manual');
    doc.addEventListener('keydown', tecla, true); globalThis.addEventListener?.('resize', coloca);
    void va(0); return true;
  }
  return { empieza, cierra, alCambiarVista, abierto: () => !!caja };
}
/** Lo primero que ve quien entra por primera vez. */
export const invitacionManual = () => '<div class="gc-invita" role="status"><span>¿Empieza a usar el CRM?<i class="gc-mas"> Una voz se lo enseña en dos minutos.</i></span><button type="button" class="btn-solido" data-mh-empieza>Oír el manual</button><button type="button" class="btn-linea" data-gc-no="manual">Ahora no</button></div>';
