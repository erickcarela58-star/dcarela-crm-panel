// «Calendario» de Mis estados: lo programado y lo publicado, por mes o por semana (acción estadosPlan).
// El servidor manda fecha y hora de República Dominicana; aquí se enseña, y el dueño puede quitar o volver a programar.

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const ESTADOS = { programado: ['Programado', '◷'], por_aprobar: ['Por aprobar', '?'], publicado: ['Publicado', '✓'], parcial: ['Salió en parte', '◐'],
  fallo: ['No salió', '!'], vencido: ['Vencido', '×'], retenido: ['Retenido', '‖'], quitado: ['Quitado', '⊘'] };
const REDES = [['whatsapp', 'WhatsApp', 'WA'], ['instagram', 'Instagram', 'IG'], ['facebook', 'Facebook', 'FB'], ['tiktok', 'TikTok', 'TT'], ['grupos', 'Grupos', 'GR']];
// Dibujos sencillos (los mismos trazos del panel); el nombre del canal ya va en el rótulo de la tarjeta.
const ico = trazo => '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' + trazo + '</svg>';
const ICONOS = {
  WhatsApp: ico('<path d="M12 2.5a9.5 9.5 0 0 0-8.2 14.3L2.5 21.5l4.8-1.3A9.5 9.5 0 1 0 12 2.5zm5.2 13.3c-.2.6-1.2 1.2-1.7 1.2-.4.1-1 .2-3.3-.7-2.8-1.2-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.8s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.2c.1.2.1.4 0 .5l-.4.6c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.6-.1l2 1c.3.1.5.2.5.3.1.2.1.8-.1 1.4z"/>'),
  Instagram: ico('<rect x="3.5" y="3.5" width="17" height="17" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.2" cy="6.8" r="1.4"/>'),
  Facebook: ico('<path d="M13.5 21v-8h2.7l.4-3.2h-3.1V7.8c0-.9.3-1.5 1.6-1.5h1.7V3.4c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.5-4 4.1v2.4H7.7V13h2.7v8h3.1z"/>'),
};
const ORIGENES = { automatico: 'Planificador (sale solo)', contenido: 'Planificador', sesion: 'Sesión de fotos', manual: 'Programado a mano' };
const POR_DIA = 3;        // tarjetas que caben en un día del mes
const A_LA_VEZ = 3;       // fotos pidiéndose al mismo tiempo
const LIMITE_MS = 25000;  // al vencer, «quita» queda en duda

const utc = f => new Date(f + 'T12:00:00Z');
const iso = d => d.toISOString().slice(0, 10);
const suma = (f, dias) => { const d = utc(f); d.setUTCDate(d.getUTCDate() + dias); return iso(d); };
const lunes = f => suma(f, -((utc(f).getUTCDay() + 6) % 7));
const nombreDia = f => { const d = utc(f); return DIAS[d.getUTCDay()] + ' ' + d.getUTCDate() + ' de ' + MESES[d.getUTCMonth()]; };
const mayus = t => t.charAt(0).toUpperCase() + t.slice(1);

/** Los días a la vista: semanas completas, de lunes a domingo. */
export function rango(vista, ancla) {
  const d = utc(ancla), y = d.getUTCFullYear(), m = d.getUTCMonth();
  const desde = lunes(vista === 'semana' ? ancla : iso(new Date(Date.UTC(y, m, 1, 12))));
  const hasta = suma(lunes(vista === 'semana' ? ancla : iso(new Date(Date.UTC(y, m + 1, 0, 12)))), 6);
  const dias = [];
  for (let f = desde; f <= hasta; f = suma(f, 1)) dias.push(f);
  return { desde, hasta, dias };
}

export function hora12(hora) {
  const x = /^(\d{1,2}):(\d\d)$/.exec(String(hora || ''));
  return x ? (Number(x[1]) % 12 || 12) + ':' + x[2] + (Number(x[1]) < 12 ? ' a. m.' : ' p. m.') : '';
}

export function creaCalendarioEstados({ llama, esc, avisa, confirma, abreModal, cierraModal, urlDeMedio, suelta = () => {}, jefe = () => false,
  irPlanificador = null, programar = null, publicar = null, volver = () => {}, ahora = () => Date.now(), doc = globalThis.document,
  angosto = () => !!globalThis.matchMedia?.('(max-width:640px)').matches }) {
  const hoy = () => iso(new Date(ahora() - 4 * 3600000));   // República Dominicana: UTC-4 todo el año
  let caja = null, vista = '', ancla = '', filtro = 'todo', items = [], info = {}, cargando = false, error = '', anterior = false, prohibido = false, admiteProgramar = false;
  let conocido = false, serie = 0, ocupado = false, observa = null, enCurso = 0, cuadroAbierto = null;
  const fotos = new Map(), cola = [];

  const manda = async cuerpo => {
    let reloj;
    try {
      return await Promise.race([llama(cuerpo), new Promise(ok => { reloj = setTimeout(() => ok({ ok: false, tiempo: true }), LIMITE_MS); })]);
    } catch (e) { return { ok: false, red: true, error: e?.message }; } finally { clearTimeout(reloj); }
  };

  // ---- fotos: solo las que se ven, pocas a la vez ----
  const idFoto = x => x.mini_id || x.foto_id || '';
  const bombea = () => {
    while (enCurso < A_LA_VEZ && cola.length) {
      const img = cola.shift(), id = img.dataset.ecfoto;
      if (!id || !img.isConnected) continue;
      enCurso++;
      Promise.resolve(fotos.get(id) || urlDeMedio(id)).catch(() => '').then(url => {
        enCurso--;
        if (url) {
          if (!caja) suelta(id);
          else { fotos.set(id, url); if (img.isConnected) { img.src = url; img.removeAttribute('data-ecfoto'); img.classList.remove('ec-espera'); } }
        } else if (img.isConnected) img.classList.add('ec-rota');
        bombea();
      });
    }
  };
  const carga1 = img => { cola.push(img); bombea(); };
  const miraFotos = raiz => {
    const faltan = [...raiz.querySelectorAll('img[data-ecfoto]')];
    if (!globalThis.IntersectionObserver) return faltan.forEach(carga1);
    observa ||= new globalThis.IntersectionObserver(vistas => {
      for (const v of vistas) if (v.isIntersecting) { observa.unobserve(v.target); carga1(v.target); }
    }, { rootMargin: '150px' });
    faltan.forEach(img => observa.observe(img));
  };
  const imagen = (id, provisional = '') => {
    const url = fotos.get(id);
    return url ? '<img src="' + esc(url) + '" alt="">'
      : '<img class="ec-espera" data-ecfoto="' + esc(id) + '"' + (provisional ? ' src="' + esc(provisional) + '"' : '') + ' alt="">';
  };
  const sobran = () => {
    const usadas = new Set(items.flatMap(x => [x.mini_id, x.foto_id]));
    for (const id of [...fotos.keys()]) if (!usadas.has(id)) { fotos.delete(id); suelta(id); }
  };

  // ---- piezas ----
  const estadoDe = x => ESTADOS[x.estado] || [String(x.estado || 'Sin estado'), '•'];
  const claseEstado = x => 'ec-e-' + (ESTADOS[x.estado] ? x.estado : 'otro');
  const redDe = c => REDES.find(([p]) => String(c).startsWith(p)) || ['', 'Otro canal', '…'];
  const redes = x => [...new Map((Array.isArray(x.canales) ? x.canales : []).map(c => [redDe(c)[1], redDe(c)])).values()];
  const enFrase = l => l.length > 1 ? l.slice(0, -1).join(', ') + ' y ' + l.at(-1) : l[0] || '';
  const visibles = () => items.filter(x => filtro === 'todo' || (x.canales || []).some(c => String(c).startsWith(filtro)))
    .sort((a, b) => (a.fecha + ' ' + a.hora).localeCompare(b.fecha + ' ' + b.hora));

  const tarjeta = x => {
    const [nombre, signo] = estadoDe(x), canales = redes(x), id = idFoto(x);
    const rotulo = [hora12(x.hora), enFrase(canales.map(c => c[1])), nombre, x.texto || x.categoria || 'Sin texto'].filter(Boolean).join('. ');
    return '<button type="button" class="ec-tar ' + claseEstado(x) + '" data-ec="item" data-id="' + esc(x.id) + '" aria-label="' + esc(rotulo) + '">'
      + '<span class="ec-foto">' + (id ? imagen(id) : '<span class="ec-sin">' + esc(x.texto || 'Sin foto') + '</span>') + '</span>'
      + '<span class="ec-info"><span class="ec-hora">' + esc(hora12(x.hora)) + '</span>'
      + '<span class="ec-canales">' + canales.map(c => ICONOS[c[1]] || '<b title="' + c[1] + '">' + c[2] + '</b>').join('') + '</span>'
      + '<span class="ec-estado"><i aria-hidden="true">' + signo + '</i><span>' + esc(nombre) + '</span></span></span></button>';
  };

  const celda = (f, lista, mes) => {
    const delDia = lista.filter(x => x.fecha === f), muestra = vista === 'mes' ? delDia.slice(0, POR_DIA) : delDia;
    const cuantas = delDia.length === 1 ? '1 publicación' : delDia.length + ' publicaciones';
    return '<section class="ec-dia' + (f === hoy() ? ' ec-hoy' : '') + (f < hoy() ? ' ec-pasado' : '') + (vista === 'mes' && f.slice(0, 7) !== mes ? ' ec-fuera' : '')
      + '" data-dia="' + f + '" aria-label="' + nombreDia(f) + ': ' + cuantas + '">'
      + '<header><button type="button" class="ec-num" data-ec="dia" data-f="' + f + '" aria-label="Ver el ' + nombreDia(f) + ', ' + cuantas + '">'
      + (vista === 'mes' ? utc(f).getUTCDate() : mayus(nombreDia(f))) + '</button>'
      + (f >= hoy() ? '<button type="button" class="ec-nuevo" data-ec="nuevo" data-f="' + f + '" aria-label="Añadir el ' + nombreDia(f) + '">+</button>' : '') + '</header>'
      + muestra.map(tarjeta).join('')
      + (delDia.length > muestra.length ? '<button type="button" class="ec-mas" data-ec="dia" data-f="' + f + '">+' + (delDia.length - muestra.length) + ' más</button>' : '')
      + (vista === 'semana' && !delDia.length ? '<p class="ec-nada">Nada</p>' : '') + '</section>';
  };

  const titulo = r => {
    const d = utc(ancla);
    if (vista === 'mes') return mayus(MESES[d.getUTCMonth()]) + ' de ' + d.getUTCFullYear();
    const a = utc(r.desde), b = utc(r.hasta);
    return a.getUTCDate() + (a.getUTCMonth() === b.getUTCMonth() ? '' : ' de ' + MESES[a.getUTCMonth()]) + ' al ' + b.getUTCDate() + ' de ' + MESES[b.getUTCMonth()] + ' de ' + b.getUTCFullYear();
  };

  const boton = (ec, texto, extra = '', clase = 'btn-linea') => '<button type="button" class="' + clase + '" data-ec="' + ec + '"' + extra + '>' + texto + '</button>';
  const opcion = (ec, dato, valor, actual, texto) => '<button type="button" data-ec="' + ec + '" data-' + dato + '="' + valor + '" aria-pressed="' + (valor === actual) + '">' + texto + '</button>';

  const pinta = () => {
    if (!caja) return;
    const foco = doc.activeElement && caja.contains?.(doc.activeElement) ? { ...doc.activeElement.dataset } : null;
    const r = rango(vista, ancla), lista = visibles(), mes = ancla.slice(0, 7);
    const atrasada = info.actualizado_at && ahora() - Date.parse(info.actualizado_at) > 86400000;
    let cuerpo;
    if (anterior) cuerpo = '<p class="ec-aviso" role="status">El calendario estará disponible al actualizar el servidor.</p>';
    else if (prohibido) cuerpo = '<p class="ec-aviso" role="alert">' + esc(error) + '</p>';
    else if (error) cuerpo = '<div class="ec-aviso" role="alert"><p>No se pudo leer el calendario. ' + esc(error) + '</p>' + boton('reintentar', 'Reintentar') + '</div>';
    else cuerpo = (cargando ? '<p class="ec-nota" role="status">Cargando…</p>'
      : !lista.length ? '<p class="ec-nota" role="status">' + (items.length ? 'No hay publicaciones con este filtro.' : 'No hay publicaciones en estas fechas.') + '</p>' : '')
      + (info.en_pausa ? '<p class="ec-aviso" role="status">La publicación automática está en pausa.</p>' : '')
      + (atrasada ? '<p class="ec-aviso" role="status">La lista puede estar atrasada.</p>' : '')
      + (vista === 'mes' ? '<div class="ec-semana" aria-hidden="true">' + ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'].map(t => '<span>' + t + '</span>').join('') + '</div>' : '')
      + '<div class="ec-rejilla ec-' + vista + '" aria-busy="' + cargando + '">' + r.dias.map(f => celda(f, lista, mes)).join('') + '</div>';
    observa?.disconnect();
    cola.length = 0;
    caja.innerHTML = '<header class="ec-cab">' + boton('volver', '‹ Mis estados') + '<h2>Calendario</h2></header>'
      + '<div class="ec-barra"><div class="ec-nav">' + boton('ant', '‹', ' aria-label="Anterior"') + boton('hoy', 'Hoy') + boton('sig', '›', ' aria-label="Siguiente"')
      + '<b aria-live="polite">' + titulo(r) + '</b></div>'
      + '<div class="ec-grupo" role="group" aria-label="Vista">' + opcion('vista', 'v', 'mes', vista, 'Mes') + opcion('vista', 'v', 'semana', vista, 'Semana') + '</div>'
      + '<div class="ec-grupo" role="group" aria-label="Canal">' + [['todo', 'Todo'], ...REDES.slice(0, 3)].map(([v, t]) => opcion('filtro', 'f', v, filtro, t)).join('') + '</div></div>'
      + cuerpo;
    miraFotos(caja);
    if (cuadroAbierto?.classList.contains('on')) miraFotos(cuadroAbierto);   // al repintar se deja de observar todo
    if (foco?.ec) [...caja.querySelectorAll('[data-ec="' + foco.ec + '"]')].find(b => Object.entries(foco).every(([k, v]) => b.dataset[k] === v))?.focus({ preventScroll: true });
  };

  const carga = async () => {
    const turno = ++serie, { desde, hasta } = rango(vista, ancla);
    cargando = true; error = ''; anterior = false; prohibido = false; pinta();
    const r = await manda({ action: 'estadosPlan', operation: 'lista', desde, hasta });
    if (turno !== serie || !caja) return;   // ya se está mirando otra cosa
    cargando = false;
    anterior = !conocido && !r.ok && r.status === 503 && r.code === 'migration_in_progress';
    prohibido = !r.ok && r.status === 403;
    if (r.ok) { conocido = true; items = Array.isArray(r.items) ? r.items : []; info = r; admiteProgramar = r.programar === true; }
    else if (!anterior) error = r.error || (prohibido ? 'Su usuario no tiene permiso.' : 'Revise la conexión.');
    pinta();
    if (r.ok) sobran();
  };

  // ---- el cuadro: un día, una publicación o «+» ----
  const cuadro = (encabezado, cuerpo, patas = '') => {
    const m = abreModal('<div class="mtapa"><b>' + encabezado + '</b><button type="button" class="cerrarm" data-cerrar aria-label="Cerrar">×</button></div>'
      + '<div class="mcuerpo">' + cuerpo + '</div><div class="mpatas"><button type="button" class="btn-linea" data-cerrar>Cerrar</button>' + patas + '</div>');
    m.querySelector('.caja').onclick = clic;
    cuadroAbierto = m;
    miraFotos(m);
  };
  const abreDia = f => {
    const delDia = visibles().filter(x => x.fecha === f);
    cuadro(mayus(nombreDia(f)), delDia.length ? '<div class="ec-lista">' + delDia.map(tarjeta).join('') + '</div>' : '<p>No hay publicaciones este día.</p>',
      f >= hoy() ? boton('nuevo', 'Añadir', ' data-f="' + f + '"', 'btn-solido') : '');
  };
  const abreItem = x => {
    const [nombre, signo] = estadoDe(x), id = x.foto_id || x.mini_id;
    const datos = [['Fecha y hora', mayus(nombreDia(x.fecha)) + (hora12(x.hora) ? ', ' + hora12(x.hora) : '')],
      ['Canales', enFrase(redes(x).map(c => c[1])) || '—'],
      ['Estado', signo + ' ' + nombre + (x.motivo ? '. ' + x.motivo : '')],
      ...(x.vistas != null && ['publicado', 'parcial'].includes(x.estado) ? [['Vistas', Number(x.vistas).toLocaleString('en-US')]] : []),
      ...(x.categoria ? [['Categoría', x.categoria]] : []),
      ...(ORIGENES[x.origen] ? [['Origen', ORIGENES[x.origen]]] : [])];
    const acciones = (x.puede_quitar && jefe() ? boton('quita', x.estado === 'quitado' ? 'Volver a programar' : 'Quitar de la programación', ' data-id="' + esc(x.id) + '"', 'btn-solido') : '')
      + (irPlanificador && x.origen === 'contenido' ? boton('plan', 'Abrir en el Planificador', ' data-f="' + esc(x.fecha) + '"') : '');
    cuadro('Publicación', '<div class="ec-det ' + claseEstado(x) + '">' + (id ? '<div class="ec-grande">' + imagen(id, fotos.get(x.mini_id) || '') + '</div>' : '')
      + '<dl>' + datos.map(([k, v]) => '<dt>' + k + '</dt><dd>' + esc(v) + '</dd>').join('') + '</dl>'
      + (x.texto ? '<p class="ec-texto">' + esc(x.texto) + '</p>' : '') + '</div>', acciones);
  };
  const abreNuevo = f => {
    const esHoy = f === hoy();
    // El servidor admite programar a mano: se abre la ventana de publicar con este día.
    if (admiteProgramar && publicar) {
      if (f > suma(hoy(), 30)) return cuadro(mayus(nombreDia(f)), '<p>Solo se puede programar hasta 30 días desde hoy.</p>');
      const datos = ' data-f="' + f + '"';
      return cuadro(mayus(nombreDia(f)), '<p>' + (esHoy ? 'En la ventana puede elegir publicar ahora o programar.' : 'Quedará programado para este día; la hora se elige en la ventana.') + '</p>',
        boton('publicar', 'Texto', datos + ' data-t="texto"') + boton('publicar', 'Foto o video', datos + ' data-t="foto"', 'btn-solido'));
    }
    if (programar) { cierraModal(); return programar(f); }
    cuadro(mayus(nombreDia(f)), '<p>Desde aquí todavía no se puede programar para otro día.' + (esHoy && publicar ? ' Hoy puede publicar ahora mismo.' : '') + '</p>',
      (irPlanificador ? boton('plan', 'Abrir el Planificador', ' data-f="' + f + '"') : '')
      + (esHoy && publicar ? boton('publicar', 'Escribir texto ahora', ' data-t="texto"') + boton('publicar', 'Publicar foto o video ahora', ' data-t="foto"', 'btn-solido') : ''));
  };

  const quita = async x => {
    if (ocupado) return;
    const valor = x.estado !== 'quitado';
    if (!await confirma(valor ? '¿Quitar esta publicación de la programación? No saldrá.' : '¿Volver a programar esta publicación?')) return;
    ocupado = true;
    const r = await manda({ action: 'estadosPlan', operation: 'quita', id: x.id, valor });
    ocupado = false;
    if (!r.ok && (r.red || r.tiempo || r.abortado || r.incompleta || r.status >= 500)) {
      cierraModal(); avisa('Sin confirmación', 'No se sabe si se guardó. Revise el calendario antes de repetir.');
      return caja && carga();
    }
    if (!r.ok) return avisa('No se guardó', r.error || 'Sin respuesta del servidor.');
    if (r.item) items = items.map(y => y.id === x.id ? { ...y, ...r.item } : y);
    // «Pedido, puede que ya esté saliendo»: se dice con las palabras del servidor, sin darlo por hecho.
    const sinEfecto = r.item && (r.item.estado === 'quitado') !== valor;
    const dicho = r.aviso || r.mensaje || ((valor && sinEfecto) || /saliendo/i.test(r.item?.motivo || '') ? r.item.motivo || 'Pedido. Puede que ya esté saliendo.' : '');
    cierraModal(); avisa(dicho || (valor ? 'Quitada de la programación' : 'Programada otra vez'));
    // Sin la publicación en la respuesta, con un aviso o con una lectura en camino que traería lo de antes, se vuelve a leer.
    if (caja) return !r.item || dicho || cargando ? carga() : pinta();
  };

  function clic(ev) {
    const b = ev.target.closest('[data-ec]');
    if (!b) return;
    const d = b.dataset, que = d.ec, x = d.id !== undefined ? items.find(y => String(y.id) === d.id) : null;
    if (que === 'volver') return volver();
    if (que === 'reintentar') return carga();
    if (que === 'hoy') { ancla = hoy(); return carga(); }
    if (que === 'ant' || que === 'sig') {
      const paso = que === 'sig' ? 1 : -1, a = utc(ancla);
      ancla = vista === 'semana' ? suma(ancla, 7 * paso) : iso(new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + paso, 1, 12)));
      items = []; info = {};
      return carga();
    }
    if (que === 'vista') { if (d.v === vista) return; vista = d.v; return carga(); }
    if (que === 'filtro') { filtro = d.f; return pinta(); }
    if (que === 'dia') return abreDia(d.f);
    if (que === 'nuevo') return abreNuevo(d.f);
    // En el teléfono las tarjetas del mes son muy chicas para atinarles: se abre el día.
    if (que === 'item' && x) return vista === 'mes' && angosto() && caja.contains?.(b) ? abreDia(x.fecha) : abreItem(x);
    if (que === 'quita' && x) return quita(x);
    if (que === 'plan') { cierraModal(); return irPlanificador(d.f); }
    if (que === 'publicar') { cierraModal(); return d.f ? publicar(d.t, { dia: d.f, programar: d.f !== hoy() }) : publicar(d.t); }
  }

  return {
    refresca() { if (caja) return carga(); },
    abre(donde) {
      caja = donde; caja.onclick = clic;
      vista ||= angosto() ? 'semana' : 'mes';
      ancla ||= hoy();
      const leida = carga();
      caja.querySelector('[data-ec="volver"]')?.focus?.({ preventScroll: true });
      return leida;
    },
    cierra() {
      if (!caja) return;
      serie++; observa?.disconnect(); cola.length = 0;
      caja.innerHTML = ''; caja = null; items = []; info = {};
      for (const id of [...fotos.keys()]) { fotos.delete(id); suelta(id); }
    },
  };
}
