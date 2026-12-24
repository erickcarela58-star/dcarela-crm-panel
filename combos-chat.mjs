// Ventana «Combos» del chat: se ven los flyers, se marcan los que interesan y se agregan juntos al mensaje.

const plano = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function filtraCombos(filas, { cat = '', busca = '' } = {}) {
  const palabras = plano(busca).split(/\s+/).filter(Boolean);
  return filas.filter(c => (!cat || c.grupo === cat)
    && palabras.every(p => plano([c.nombre, c.catLabel, c.ref, c.precio, String(c.precio).replace(/\D/g, ''), ...c.items].join(' ')).includes(p)));
}

// Una categoría que solo tiene catálogo PDF (Bodas) también sale, con cero combos sueltos.
export function gruposDeCombos(filas, catalogos = []) {
  const m = new Map();
  for (const c of filas) m.set(c.grupo, { cat: c.grupo, label: c.catLabel, n: (m.get(c.grupo)?.n || 0) + 1 });
  for (const p of catalogos) if (!m.has(p.cat)) m.set(p.cat, { cat: p.cat, label: p.label, n: 0 });
  return [...m.values()];
}

// Con varios combos el texto los nombra una vez: el detalle de cada uno ya va dibujado en su imagen.
export function textoDeVarios(combos) {
  return ['Le comparto estas opciones:', ...combos.map(c => '• ' + c.nombre + (c.precio ? ' — ' + c.precio : '')),
    '', 'Si le interesa alguna, dígame su fecha tentativa y le confirmamos disponibilidad.'].join('\n');
}

// Pide de pocos en pocos y guarda lo que llegó. `clave` cambia si cambia el combo, así nunca se reutiliza un precio viejo.
export function creaFlyers(pide, { aLaVez = 3 } = {}) {
  const guardados = new Map(), espera = [];
  let activos = 0;
  const clave = c => c.id + '|' + JSON.stringify([c.nombre, c.precio, c.items, c.incluye, c.fotoId]);
  const sigue = () => {
    while (activos < aLaVez && espera.length) {
      const t = espera.shift();
      activos++;
      Promise.resolve().then(() => pide(t.c)).then(t.ok, t.mal).finally(() => { activos--; sigue(); });
    }
  };
  // Lo que alguien va a enviar pasa delante de las miniaturas que solo se están mirando.
  return (c, { urgente = false } = {}) => {
    const k = clave(c);
    const previo = guardados.get(k);
    if (previo) {
      const i = urgente ? espera.findIndex(t => t.k === k) : -1;
      if (i > 0) espera.unshift(...espera.splice(i, 1));
      return previo;
    }
    const p = new Promise((ok, mal) => { espera[urgente ? 'unshift' : 'push']({ c, k, ok, mal }); });
    guardados.set(k, p);
    p.catch(() => guardados.delete(k));
    sigue();
    return p;
  };
}

export function createCombosChat({ esc, avisa, abreModal, cierraModal, flyer, lee, pdf, vestidos, solicitudes, agrega, chatId }) {
  let vista = null;
  // Al cerrar, el cuadro queda oculto en la página: estar en ella no es estar abierto.
  const abierta = v => !!v?.caja.isConnected && !!v.caja.closest('.modal.on');

  const tarjeta = c => '<button type="button" class="cbx-card" data-cbx="' + esc(c.id) + '" aria-pressed="' + vista.marcados.has(c.id) + '">'
    + '<span class="cbx-foto"' + (c.imagen ? '' : ' data-pide') + '>' + (c.imagen ? '<img src="' + esc(c.imagen) + '" alt="" loading="lazy">' : '') + '</span>'
    + '<b>' + esc(c.nombre) + '</b><span>' + esc([c.precio, c.digital].filter(Boolean).join(' · ')) + '</span></button>';

  function pintaPie() {
    const n = vista.marcados.size, g = vista.catalogos.find(p => p.cat === vista.cat), pie = vista.caja.querySelector('.cbx-pie');
    pie.innerHTML = '<span>' + (n ? n + (n === 1 ? ' combo elegido' : ' combos elegidos') : esc(vista.sinArchivos || 'Elige uno o varios combos.')) + '</span>'
      + (n ? '<button type="button" class="btn-linea" data-cbx-quita>Quitar selección</button>' : '')
      + (g && !vista.sinArchivos ? '<button type="button" class="btn-linea" data-cbx-pdf="' + esc(g.cat) + '">Agregar el PDF de ' + esc(g.label) + '</button>' : '')
      + '<button type="button" class="btn-solido" data-cbx-agrega' + (n ? '' : ' disabled') + '>' + (vista.sinArchivos ? 'Agregar solo el texto' : 'Agregar al chat') + '</button>';
  }

  function pintaLista() {
    const { caja, filas, cat, busca } = vista, lista = filtraCombos(filas, { cat, busca });
    caja.querySelector('.cbx-cats').innerHTML = [{ cat: '', label: 'Todos', n: filas.length }, ...gruposDeCombos(filas, vista.catalogos)]
      .map(g => '<button type="button" data-cbx-cat="' + esc(g.cat) + '"' + (g.cat === cat ? ' aria-current="true"' : '') + '>' + esc(g.label) + (g.n ? '<i>' + g.n + '</i>' : '') + '</button>').join('');
    caja.querySelector('.cbx-extra').innerHTML = (cat && lista.length > 1 ? '<button type="button" class="btn-linea" data-cbx-todos>Elegir los ' + lista.length + '</button>' : '')
      + (cat === 'xv' && !vista.sinArchivos ? '<button type="button" class="btn-linea" data-cbx-vestidos>Agregar los vestidos</button>' : '')
      + (cat === 'navidad' && vista.verSolicitudes ? '<button type="button" class="btn-linea" data-cbx-solicitudes>Solicitudes de la web</button>' : '');
    const grid = caja.querySelector('.cbx-grid');
    grid.innerHTML = lista.map(tarjeta).join('') || '<p class="cbx-vacio">' + (cat && !busca ? 'Esta categoría se envía completa, en su catálogo PDF.' : 'Ningún combo coincide con la búsqueda.') + '</p>';
    vista.mira?.disconnect();
    vista.mira = new IntersectionObserver(entradas => {
      for (const e of entradas) if (e.isIntersecting) { vista?.mira.unobserve(e.target); void muestraFoto(e.target); }
    }, { root: grid, rootMargin: '200px' });
    for (const hueco of grid.querySelectorAll('[data-pide]')) vista.mira.observe(hueco);
    pintaPie();
  }

  async function muestraFoto(hueco) {
    const c = vista.filas.find(x => x.id === hueco.parentNode.dataset.cbx);
    try { hueco.innerHTML = '<img src="' + esc((await flyer(c)).url) + '" alt="">'; }
    catch (e) { hueco.innerHTML = '<small>' + esc(e?.message || 'No se pudo preparar la imagen.') + '</small>'; }
  }

  async function agregaMarcados(boton) {
    const esta = vista, elegidos = esta.filas.filter(c => esta.marcados.has(c.id));
    if (esta.sinArchivos) { cierraModal(); return agrega(elegidos, []); }
    boton.disabled = true;
    let listos = 0;
    const cuenta = () => { boton.textContent = elegidos.length > 1 ? 'Preparando ' + listos + ' de ' + elegidos.length + '…' : 'Preparando…'; };
    cuenta();
    const r = await Promise.allSettled(elegidos.map(c => lee(c).then(x => { listos++; if (vista === esta) cuenta(); return x; })));
    // Cerró la ventana o cambió de chat mientras se preparaban: no se agrega nada en el equivocado.
    if (vista !== esta || !abierta(esta) || chatId() !== esta.chat) return;
    const fallo = r.findIndex(x => x.status === 'rejected');
    if (fallo >= 0) { pintaPie(); return avisa('No se pudo preparar ' + elegidos[fallo].nombre, r[fallo].reason?.message || 'Inténtalo de nuevo.'); }
    cierraModal();
    agrega(elegidos, r.map(x => x.value));
  }

  function alPulsar(ev) {
    const b = ev.target.closest('button'), d = b?.dataset;
    if (!b) return;
    if ('cbxCat' in d) { vista.cat = d.cbxCat; return pintaLista(); }
    if ('cbx' in d) {
      const on = !vista.marcados.delete(d.cbx);
      if (on) vista.marcados.add(d.cbx);
      b.setAttribute('aria-pressed', on);
      return pintaPie();
    }
    if ('cbxQuita' in d) { vista.marcados.clear(); return pintaLista(); }
    if ('cbxTodos' in d) { for (const c of filtraCombos(vista.filas, vista)) vista.marcados.add(c.id); return pintaLista(); }
    if ('cbxAgrega' in d) return void agregaMarcados(b);
    if ('cbxPdf' in d) return void pdf(d.cbxPdf, b);
    if ('cbxVestidos' in d) return void vestidos(b);
    if ('cbxSolicitudes' in d) return solicitudes();
  }

  return {
    // `filas`, `catalogos`, `sinArchivos` (motivo, si por este chat no salen imágenes), `verSolicitudes`, `aviso`.
    abre(datos) {
      const misma = abierta(vista) && vista.chat === datos.chat;
      if (misma) { Object.assign(vista, datos); return pintaLista(); }
      abreModal('<div class="mtapa"><b>Combos</b><input type="search" class="cbx-busca" placeholder="Buscar por nombre, precio o categoría" aria-label="Buscar combo">'
        + '<button class="cerrarm" data-cerrar aria-label="Cerrar">×</button></div>'
        + '<div class="cbx"><nav class="cbx-cats" aria-label="Categorías"></nav><div class="cbx-cuerpo"><p class="aviso" role="alert" hidden></p><div class="cbx-extra"></div><div class="cbx-grid"></div></div></div>'
        + '<div class="mpatas cbx-pie"></div>');
      const caja = document.querySelector('#modal .caja');
      caja.classList.add('ancha', 'cbx-caja');
      vista = { cat: '', busca: '', marcados: new Set(), mira: null, ...datos, caja };
      const aviso = caja.querySelector('.aviso');
      aviso.hidden = !datos.aviso; aviso.textContent = datos.aviso || '';
      const busca = caja.querySelector('.cbx-busca');
      busca.oninput = () => { vista.busca = busca.value; pintaLista(); };
      caja.onclick = alPulsar;
      pintaLista();
      busca.focus();
    },
  };
}
