// Respuestas rápidas desde el teclado (22/12/2026, dueño: «quiero llamar las respuestas rápidas con :/»).
// Escribir «:», «/» o «:/» al empezar una palabra abre la lista; lo que siga filtra. Nunca envía: solo escribe en el cuadro.
const llano = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const titulo = q => String(q?.title || q?.name || '');
const texto = q => String(q?.body || q?.text || '');

// Qué trozo del texto es el atajo. «https://», «3:30» y «:)» no lo son.
export function atajoEn(valor, cursor) {
  const m = /(^|\s)(:\/|:|\/)([\p{L}\p{N}]{0,30})$/u.exec(String(valor || '').slice(0, cursor));
  return m ? { desde: cursor - m[2].length - m[3].length, hasta: cursor, busca: m[3] } : null;
}
// Primero las que empiezan igual, luego las que lo llevan en el título y al final las que lo dicen en el texto.
export function buscaRapidas(filas, busca = '', categoria = '', tope = 7) {
  const q = llano(busca), cat = llano(categoria);
  const puntos = f => {
    const t = llano(titulo(f)), propia = cat && llano(f.categoria) === cat ? 0 : .5;
    if (!q) return propia;
    if (t.startsWith(q)) return propia;
    if (t.split(/\s+/).some(p => p.startsWith(q)) || t.replace(/\s+/g, '').startsWith(q)) return 1 + propia;
    return t.includes(q) ? 2 + propia : llano(texto(f)).includes(q) ? 3 + propia : null;
  };
  return (filas || []).filter(f => texto(f)).map((f, i) => ({ f, i, p: puntos(f) })).filter(x => x.p !== null)
    .sort((a, b) => a.p - b.p || a.i - b.i).slice(0, tope).map(x => x.f);
}
export const aplicaAtajo = (valor, a, frase) => ({ valor: valor.slice(0, a.desde) + frase + valor.slice(a.hasta), cursor: a.desde + frase.length });

export function creaAtajos({ caja, esc, carga, categoria = () => '', gestiona }) {
  const marco = caja.closest('.caja-msg') || caja.parentElement;
  let filas = null, lista = [], activo = 0, menu = null, atajo = null, turno = 0;
  const cierra = () => { turno++; menu?.remove(); menu = null; atajo = null; caja.removeAttribute('aria-activedescendant'); caja.setAttribute('aria-expanded', 'false'); };
  const pinta = aviso => {
    if (!menu) {
      menu = document.createElement('div');
      menu.className = 'atajos-rapidas'; menu.id = 'atajosRapidas'; menu.setAttribute('role', 'listbox'); menu.setAttribute('aria-label', 'Respuestas rápidas');
      // pointerdown y no click: el cuadro no pierde el cursor ni se cierra el teclado del teléfono.
      menu.onpointerdown = ev => {
        ev.preventDefault();
        const b = ev.target.closest('[data-atajo]');
        if (b) elige(Number(b.dataset.atajo)); else if (ev.target.closest('[data-gestiona]')) { cierra(); gestiona?.(); }
      };
      marco.appendChild(menu);
      caja.setAttribute('aria-controls', menu.id); caja.setAttribute('aria-expanded', 'true');
    }
    menu.innerHTML = (aviso ? '<p>' + esc(aviso) + '</p>' : lista.map((q, i) => '<button type="button" role="option" id="atajo' + i + '" data-atajo="' + i + '" aria-selected="' + (i === activo) + '"><b>'
      + esc(titulo(q) || 'Sin título') + '</b><span>' + esc(texto(q).slice(0, 110)) + '</span></button>').join(''))
      + '<button type="button" class="pie" data-gestiona>Añadir o cambiar respuestas</button>';
    if (lista.length && !aviso) { caja.setAttribute('aria-activedescendant', 'atajo' + activo); menu.children[activo]?.scrollIntoView?.({ block: 'nearest' }); }
  };
  const elige = i => {
    const q = lista[i]; if (!q || !atajo) return;
    const r = aplicaAtajo(caja.value, atajo, texto(q));
    cierra();
    caja.value = r.valor; caja.focus(); caja.setSelectionRange(r.cursor, r.cursor);
    caja.dispatchEvent(new Event('input'));
  };
  async function mira() {
    const a = caja.selectionStart === caja.selectionEnd ? atajoEn(caja.value, caja.selectionStart) : null;
    if (!a) return cierra();
    atajo = a;
    const mio = ++turno;
    if (!filas) {
      pinta('Cargando…');
      try { filas = await carga(); } catch { filas = null; }
      if (mio !== turno || !caja.isConnected) return;
      if (!filas) return cierra();
    }
    lista = buscaRapidas(filas, a.busca, categoria()); activo = 0;
    // Una barra suelta dentro de una frase no debe estorbar: si nada coincide, la lista se quita.
    if (!lista.length && a.busca) return cierra();
    pinta(lista.length ? '' : 'Todavía no hay respuestas guardadas.');
  }
  caja.addEventListener('input', () => { void mira(); });
  caja.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== caja) cierra(); }, 150));
  // En la fase de captura: con la lista abierta, Intro elige y no envía.
  marco.addEventListener('keydown', ev => {
    if (!menu || ev.target !== caja) return;
    const mueve = { ArrowDown: 1, ArrowUp: -1 }[ev.key];
    if (mueve && lista.length) activo = (activo + mueve + lista.length) % lista.length;
    else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); return cierra(); }
    else if (!(['Enter', 'Tab'].includes(ev.key) && lista.length && !ev.shiftKey && !ev.isComposing)) return;
    ev.preventDefault(); ev.stopPropagation();
    if (mueve) pinta(); else elige(activo);
  }, true);
  return { cierra, olvida: () => { filas = null; } };
}
