// «Compras y entregas» de la ficha y las ventas sin cliente: lo que pasó de verdad en la Caja (acción clienteCaja).
// El servidor empareja y calcula; aquí solo se enseña y se anota qué se llevó. Lo que no consta se dice «por confirmar», nunca cero.
import { desconocePasos } from './sesion-pasos-view.mjs?v=583';

const VIGENCIA = 60000;   // lo leído de un chat sirve un minuto
const ULTIMAS = 3;
const ZONA = 'America/Santo_Domingo';
const conocido = n => typeof n === 'number' && Number.isFinite(n);
const dinero = c => 'RD$' + (c / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
function cuando(v, conHora = true) {
  const d = new Date(v || NaN);
  return Number.isNaN(d.getTime()) ? 'fecha por confirmar'
    : d.toLocaleString('es-DO', { timeZone: ZONA, day: 'numeric', month: 'short', ...(conHora ? { hour: 'numeric', minute: '2-digit' } : { year: 'numeric' }) });
}
const ESTADOS = { listo: ['ok', 'Listo'], en_produccion: ['medio', 'En producción'], por_confirmar: ['', 'Por confirmar'] };
const SIN_DATOS = {
  revisar: ['Revisar', 'No se sabe cuál es el cliente de la Caja. Revíselo en la Caja: no se mezclan cuentas.', ''],
  sin_registro: ['Sin registro', 'No aparece ninguna compra con este teléfono.', 'Puede estar cobrada en la Caja sin su nombre.'],
  sin_identificar: ['Sin identificar', 'Esta ficha no tiene teléfono ni cliente de la Caja enlazado.', 'Guárdele el teléfono para ver sus compras.'],
  no_disponible: ['No disponible', 'No se pudo leer la Caja: no quiere decir que no haya compras. Confírmelo en la Caja.', ''],
};
const saldoTexto = c => !conocido(c) ? 'Saldo por confirmar' : c > 0 ? 'Debe ' + dinero(c) : 'Sin deuda';
const porEntregar = d => (d.articulos || []).filter(a => a.estado !== 'recogido');
const hayQueVer = d => d.estado === 'ok' && (porEntregar(d).length > 0 || d.saldo_centavos > 0 || (d.saldos || []).some(s => s.centavos > 0) || (d.facturas || []).some(f => f.pendiente_centavos > 0));
// Para devolver el foco del teclado al mismo control después de repintar.
const atributo = (a, v) => v == null ? '' : '[' + a + '="' + String(v).replace(/["\\]/g, '\\$&') + '"]';
function selectorDe(el) {
  if (el.tagName !== 'SUMMARY') return el.tagName.toLowerCase() + ['data-cjf', 'data-i', 'data-op', 'data-venta'].map(a => atributo(a, el.getAttribute(a))).join('');
  const combo = el.parentElement.getAttribute('data-combo');   // un desplegable interior se reconoce por lo que despliega
  return combo == null ? 'details.cjf>summary' : 'details' + atributo('data-combo', combo) + '>summary';
}
const quien = (r, yo) => r.por && r.por === yo ? 'usted' : r.por_nombre || 'otra persona del equipo';
const claveDe = a => a.venta + '\n' + a.clave;
const porDefecto = a => conocido(a.pendientes) && a.pendientes > 0 ? String(a.pendientes) : '1';

function historial(a, activo, esc, yo) {
  return (a.recogidos || []).map(r => '<div class="cjf-hecho"><small>Recogió ' + esc(r.cantidad) + ' · ' + esc(quien(r, yo)) + ' · ' + esc(cuando(r.at)) + '</small>'
    + (activo ? '<button type="button" class="btn-linea cjf-boton" data-cjf="deshacer" data-op="' + esc(r.operacion) + '" aria-label="Deshacer lo recogido de ' + esc(a.nombre) + '">Deshacer</button>' : '')
    + '</div>').join('');
}

function htmlArticulo(a, i, v, esc) {
  const entregado = a.estado === 'recogido', e = ESTADOS[a.estado] || ESTADOS.por_confirmar;
  const falta = !conocido(a.cantidad) ? 'Cantidad por confirmar' : a.recogidas > 0 && !entregado ? 'Faltan ' + a.pendientes + ' de ' + a.cantidad : '';
  const notas = [falta, a.combo && a.combo !== a.nombre ? 'Del ' + a.combo : '', a.nota, a.fuente === 'entrega' ? 'Entregado según los pasos de la sesión' : ''].filter(Boolean);
  const pide = !conocido(a.pendientes) || a.pendientes > 1 || v.cantidades?.has(claveDe(a));
  return '<li class="cjf-art"><div class="cjf-linea"><span><b>' + (conocido(a.cantidad) ? esc(a.cantidad) + ' × ' : '') + esc(a.nombre) + '</b></span>'
    + (entregado ? '<i class="cjf-chip ok">Recogido</i>' : '<i class="cjf-chip ' + e[0] + '">' + e[1] + '</i>') + '</div>'
    + notas.map(n => '<small>' + esc(n) + '</small>').join('')
    + (v.activo && !entregado ? '<div class="cjf-marca">'
      + (pide ? '<input type="number" inputmode="numeric" min="1" step="1" data-i="' + i + '" value="' + esc(v.cantidades?.get(claveDe(a)) ?? porDefecto(a)) + '" aria-label="Cuántos se llevó de ' + esc(a.nombre) + '">' : '')
      + '<button type="button" class="btn-linea cjf-boton" data-cjf="recogio" data-i="' + i + '" aria-label="Recogió ' + esc(a.nombre) + '"' + (v.ocupado ? ' disabled' : '') + '>Recogió</button></div>' : '')
    + historial(a, v.activo, esc, v.yo) + '</li>';
}

// Los artículos se juntan por factura para poder marcar de una vez todo lo de una.
function grupos(d, lista, v, esc, conBoton) {
  const ventas = [...new Set(lista.map(a => a.venta))];
  return ventas.map(venta => {
    const f = (d.facturas || []).find(x => x.venta === venta), suyos = lista.filter(a => a.venta === venta);
    const todo = conBoton && v.activo && suyos.filter(a => conocido(a.pendientes) && a.pendientes > 0).length > 1;
    return '<div class="cjf-venta"><div class="cjf-cab">' + (f ? 'Factura ' + esc(f.folio ?? 'sin número') + ' · ' + esc(f.sucursal_nombre) + ' · ' + esc(cuando(f.fecha, false)) : 'Otra factura') + '</div>'
      + '<ul>' + suyos.map(a => htmlArticulo(a, d.articulos.indexOf(a), v, esc)).join('') + '</ul>'
      + (todo ? '<button type="button" class="btn-solido cjf-boton" data-cjf="factura" data-venta="' + esc(venta) + '"' + (v.ocupado ? ' disabled' : '') + '>Recogió todo lo de esta factura</button>' : '')
      + '</div>';
  }).join('');
}

function htmlLinea(l, clave, v, esc) {
  const nombre = (conocido(l.cantidad) ? esc(l.cantidad) + ' × ' : 'Cantidad por confirmar · ') + esc(l.nombre) + (l.devueltas > 0 ? ' <small>(devuelto: ' + esc(l.devueltas) + ')</small>' : '');
  if (!l.combo) return '<li>' + nombre + '</li>';
  if (!l.incluye) return '<li>' + nombre + '<small>' + esc(l.nota || 'sin lista de artículos') + '</small></li>';
  return '<li><details class="cjf-combo" data-combo="' + esc(clave) + '"' + (v.combos?.has(clave) ? ' open' : '') + '><summary>' + nombre + '</summary><ul>'
    + l.incluye.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></details></li>';
}

function htmlFactura(f, v, esc) {
  const pago = f.anulada ? ['mal', 'Anulada'] : f.pendiente_centavos > 0 ? ['mal', 'Falta ' + dinero(f.pendiente_centavos)]
    : f.pago === 'pagada' ? ['ok', 'Pagada'] : ['', 'Pago por confirmar'];
  return '<div class="cjf-factura' + (f.anulada ? ' anulada' : '') + '"><div class="cjf-linea"><b>Factura ' + esc(f.folio ?? 'sin número') + '</b><i class="cjf-chip ' + pago[0] + '">' + esc(pago[1]) + '</i></div>'
    + '<small>' + esc(cuando(f.fecha, false)) + ' · ' + esc(f.sucursal_nombre) + '</small>'
    + '<ul>' + (f.lineas || []).map((l, i) => htmlLinea(l, f.venta + ':' + i, v, esc)).join('') + '</ul>'
    + '<div class="cjf-linea"><span>' + (conocido(f.total_centavos) ? 'Total ' + dinero(f.total_centavos) : 'Total por confirmar') + '</span>'
    + (f.devuelto_centavos > 0 ? '<span class="cjf-devuelto">Devuelto ' + dinero(f.devuelto_centavos) + '</span>' : '') + '</div></div>';
}

const grupo = (nota, abierto, dentro) => '<details class="grupo cjf"' + (abierto ? ' open' : '') + '><summary>Compras y entregas <span class="nota">' + nota + '</span></summary><div class="dentro">' + dentro + '</div></details>';
const reintentar = '<button type="button" class="btn-linea cjf-boton" data-cjf="reintentar">Reintentar</button>';

/** El bloque entero a partir de lo leído. `v.r` es la respuesta de «ficha»; sin ella no se pinta nada. */
export function htmlCompras(v, esc, yo) {
  const r = v?.r;
  if (!r) return '';
  if (!r.ok) return grupo('Sin consultar', v.abierto ?? false, '<p class="aviso">No se pudo consultar la Caja. ' + esc(r.error || '') + '</p>' + reintentar);
  const d = r.caja || {}, ver = { ...v, activo: r.recogido_activo === true, yo };
  const hasta = Object.entries(d.datos_hasta || {}).map(([s, at]) => (s === 'plaza-artesanal' ? 'Plaza Artesanal' : 'Central') + ' ' + cuando(at));
  const fecha = hasta.length ? '<p class="cjf-fecha">Datos de la Caja hasta: ' + esc(hasta.join(' · ')) + '</p>' : '';
  if (d.estado !== 'ok') {
    const [nota, frase, ayuda] = SIN_DATOS[d.estado] || SIN_DATOS.no_disponible;
    return grupo(nota, v.abierto ?? false, '<p class="aviso">' + esc(d.aviso || frase) + (ayuda ? ' ' + ayuda : '') + '</p>'
      + (d.estado === 'no_disponible' ? reintentar : '') + fecha);
  }
  const pendientes = porEntregar(d), hechos = (d.articulos || []).filter(a => a.estado === 'recogido'), sueltos = d.recogido_sin_articulo || [];
  const facturas = d.facturas || [], vistas = v.todas ? facturas : facturas.slice(0, ULTIMAS);
  const saldo = saldoTexto(d.saldo_centavos);
  const porSucursal = (d.saldos || []).length > 1 ? '<small>' + d.saldos.map(s => esc(s.sucursal === 'plaza-artesanal' ? 'Plaza Artesanal' : 'Central') + ': ' + saldoTexto(s.centavos)).join(' · ') + '</small>' : '';
  return grupo(esc(saldo) + (pendientes.length ? ' · ' + pendientes.length + ' por entregar' : ''), v.abierto ?? hayQueVer(d),
    '<p class="cjf-saldo' + (d.saldo_centavos > 0 ? ' debe' : '') + '">' + saldo + '</p>' + porSucursal
    + '<h4>Pendiente de entregar</h4>' + (pendientes.length ? grupos(d, pendientes, ver, esc, true) : '<p class="aviso">No consta nada pendiente de entregar.</p>')
    + (hechos.length || sueltos.length ? '<details class="cjf-hechos" data-combo="hechos"' + (v.combos?.has('hechos') ? ' open' : '') + '><summary>Ya recogido (' + (hechos.length + sueltos.length) + ')</summary>'
      + grupos(d, hechos, ver, esc, false)
      + sueltos.map(x => '<div class="cjf-art"><b>' + esc(x.nombre) + '</b><small>Anotado, pero ya no figura en la factura.</small>' + historial({ nombre: x.nombre, recogidos: [x] }, ver.activo, esc, yo) + '</div>').join('')
      + '</details>' : '')
    + '<h4>Facturas</h4>' + (facturas.length ? vistas.map(f => htmlFactura(f, v, esc)).join('') : '<p class="aviso">Sin facturas en los registros disponibles.</p>')
    + (facturas.length > ULTIMAS ? '<button type="button" class="btn-linea cjf-boton" data-cjf="todas" aria-expanded="' + !!v.todas + '">' + (v.todas ? 'Ver solo las últimas' : 'Ver todas (' + facturas.length + ')') + '</button>' : '')
    + fecha);
}

const operacionesDe = d => new Set([...(d?.articulos || []).flatMap(a => a.recogidos || []), ...(d?.recogido_sin_articulo || [])].map(x => x.operacion));
// El servidor (o la entrada) dice que ese intento no guardó nada.
const SEGUROS = ['ocupado', 'local_server_unavailable', 'local_server_busy'];
// «duda»: no se sabe si quedó anotado. «seguro»: se puede corregir y volver a marcar. «rechazo»: lo demás.
const clase = r => r?.outcomeUnknown ? 'duda' : SEGUROS.includes(r?.code) ? 'seguro'
  : !r || r.red || r.tiempo || r.incompleta || r.abortado || r.status >= 500 ? 'duda' : 'rechazo';
// Respuestas que, al reintentar, prueban que el envío anterior tampoco quedó (o que ya consta).
const ZANJAN = ['excede', 'sin_articulo', 'operacion_usada'];
const RECHAZOS = {
  apagado: 'Marcar «Recogió» está apagado en el servidor.',
  operacion_usada: 'Esa operación ya se usó. Revise lo anotado e inténtelo de nuevo.',
  sin_articulo: 'Ese artículo ya no está en las facturas de este cliente.',
  ocupado: 'Otra persona guardó un cambio a la vez. Vuelva a intentarlo.',
};

export function creaCajaFicha({ llama, esc, avisa, confirma, yo, nombre = c => c.display_name || c.customer_name || '', doc = globalThis.document, ahora = Date.now, uuid = () => globalThis.crypto.randomUUID() }) {
  const chats = new Map();
  // Lo que quedó en duda va por chat y aparte de lo leído, que se reinicia; solo se borra al cerrar sesión.
  const memorias = new Map(), aplazadas = new Map();
  let servidorViejo = false, sesion = 0, pulsado = false;
  const nuevo = firma => ({ firma, r: null, pintada: null, leido: 0, version: 0, enVuelo: false, todas: false, abierto: undefined, ocupado: false, combos: new Set(), cantidades: new Map(), nombre: '' });
  const memoria = id => memorias.get(id) || memorias.set(id, { dudosas: [], anotadas: new Map() }).get(id);
  function estado(c) {
    const id = String(c.id || c._id || ''), firma = [c.wa_phone, c.pos_client_id].join('|');
    let s = chats.get(id);
    if (!s || s.firma !== firma) chats.set(id, s = nuevo(firma));
    return [id, s];
  }
  // El hueco del chat que está a la vista; si ya se cambió de chat, no hay.
  const hueco = id => { const h = doc.getElementById('fichaCompras'); return h && h.getAttribute('data-chat') === id ? h : null; };
  // El otro bloque de la ficha solo puede decir «aquí se ven» cuando este enseña el saldo.
  function rotula(s) {
    const el = doc.getElementById('cajaSaldoDonde');
    if (el) el.textContent = s.pintada?.ok && s.pintada.caja?.estado === 'ok' ? 'aquí se ven, pero solo se cambian allá.' : 'se consultan en la Caja.';
  }
  function pinta(id, s) {
    const h = hueco(id);
    if (!h || chats.get(id) !== s) return;
    // Rehacer el bloque entre pulsar y soltar se come el clic.
    if (pulsado) { aplazadas.set(id, s); return; }
    const foco = h.contains?.(doc.activeElement) ? doc.activeElement : null;
    const marca = foco && selectorDe(foco);
    s.pintada = s.r;
    h.innerHTML = htmlCompras(s, esc, yo());
    const d = h.querySelector('details.cjf');
    if (d) d.setAttribute('data-de-serie', String(d.hasAttribute('open')));   // para que la ficha distinga lo que abre la persona
    rotula(s);
    if (foco) (h.querySelector(marca) || h.querySelector('summary'))?.focus?.({ preventScroll: true });
  }
  // Se suelta en la vuelta siguiente, para que el clic llegue antes que el repintado.
  const suelta = () => {
    if (!pulsado && !aplazadas.size) return;
    setTimeout(() => {
      pulsado = false;
      const van = [...aplazadas];
      aplazadas.clear();
      for (const [id, s] of van) pinta(id, s);
    });
  };
  doc.addEventListener?.('pointerdown', ev => { pulsado = !!doc.getElementById('fichaCompras')?.contains?.(ev.target); }, true);
  for (const tipo of ['pointerup', 'pointercancel', 'contextmenu']) doc.addEventListener?.(tipo, suelta, true);
  doc.defaultView?.addEventListener?.('blur', suelta);
  // Mientras se guarda el botón queda apagado y pierde el foco: se devuelve al terminar, si la persona no se fue a otra cosa.
  function enfoca(id, selector) {
    const h = hueco(id), en = doc.activeElement;
    if (h && selector && (!en || en === doc.body || h.contains?.(en))) (h.querySelector(selector) || h.querySelector('summary'))?.focus?.({ preventScroll: true });
  }
  async function lee(id, s) {
    const version = ++s.version;
    s.enVuelo = true;
    let r;
    try { r = await llama({ action: 'clienteCaja', operation: 'ficha', conversation_id: id }); }
    catch (e) { r = { ok: false, red: true, error: String(e?.message || e) }; }
    if (s.version !== version || chats.get(id) !== s) return;
    s.enVuelo = false;
    if (desconocePasos(r)) { servidorViejo = true; chats.clear(); const h = doc.getElementById('fichaCompras'); if (h) h.innerHTML = ''; return; }
    pone(id, s, r);
    pinta(id, s);
  }
  function pone(id, s, r) {
    s.r = r; s.leido = ahora();
    const m = memorias.get(id);
    if (!r.ok || !m) return;
    const hechas = operacionesDe(r.caja);
    for (const op of m.dudosas.filter(x => hechas.has(x.operacion))) {
      for (const a of op.articulos) {
        m.anotadas.set(claveDe(a), { operacion: op.operacion, linea: op.lineas[op.articulos.indexOf(a)] });
        s.cantidades.set(claveDe(a), '');
      }
      avisa('Sí quedó anotado', op.lineas.join(', ') + '. No hace falta repetirlo.');
    }
    m.dudosas = m.dudosas.filter(x => !hechas.has(x.operacion));
  }
  async function envia(id, s, cuerpo) {
    const mia = sesion, sigue = () => mia === sesion && !!hueco(id) && chats.get(id) === s;
    const quita = () => { const m = memoria(id); m.dudosas = m.dudosas.filter(x => x.operacion !== cuerpo.operacion); };
    s.ocupado = true; pinta(id, s);
    let r, preguntado = false;
    try {
      r = await llama(cuerpo);
      if (r?.code === 'excede' && sigue()) {
        preguntado = true;
        if (await confirma((s.nombre ? s.nombre + '\n\n' : '') + (r.error || 'Es más de lo pendiente.') + '\n\n¿Anotarlo de todas formas?', { si: 'Sí, anotar', no: 'No' })) {
          if (!sigue()) {
            if (mia === sesion) quita();
            s.ocupado = false; pinta(id, s);
            avisa('No se anotó', 'Cambió la conversación antes de confirmarlo.');
            return;
          }
          r = await llama({ ...cuerpo, confirmar: true });
        }
      }
    } catch (e) { r = { ok: false, red: true, error: String(e?.message || e) }; }
    s.ocupado = false;
    if (mia !== sesion) return;   // lo de una sesión cerrada no se guarda ni se avisa
    // Lo marcado en una ficha cuenta en las demás del mismo teléfono: se vuelven a leer.
    for (const [otro, o] of chats) {
      if (o === s) continue;
      o.version++; o.enVuelo = false; o.r = null;
      if (hueco(otro)) { pinta(otro, o); void lee(otro, o); }
    }
    s.version++; s.enVuelo = false;
    const m = memoria(id), op = m.dudosas.find(x => x.operacion === cuerpo.operacion);
    if (r?.ok && r.caja) {
      // Lo recién anotado queda a la vista, con su «Deshacer», aunque ya no quede nada pendiente.
      s.abierto = true; s.combos.add('hechos');
      quita();
      for (const a of cuerpo.articulos || []) { m.anotadas.delete(claveDe(a)); s.cantidades.delete(claveDe(a)); }
      for (const [k, x] of m.anotadas) if (x.operacion === cuerpo.operacion) m.anotadas.delete(k);
      pone(id, s, r); pinta(id, s); enfoca(id, s.foco);
      avisa(cuerpo.operation === 'deshacer' ? 'Deshecho' : 'Anotado', r.repetida ? 'Ya estaba guardado.' : 'Guardado en la ficha.');
      return;
    }
    const como = clase(r);
    if (como === 'duda') {
      if (op) op.incierta = true;
      avisa('Sin confirmar', (r?.error || 'No llegó la respuesta.') + ' Puede que haya quedado anotado: revíselo antes de repetirlo.');
    } else if (op?.incierta && !ZANJAN.includes(r.code)) {
      avisa('Sin confirmar', 'Este intento no se guardó, pero el anterior puede que sí. ' + (RECHAZOS[r.code] || r.error || ''));
    } else {
      quita();
      if (r.code !== 'excede' || !preguntado) avisa('No se guardó', RECHAZOS[r.code] || r.error || 'El servidor no lo aceptó.');
    }
    s.leido = 0;
    pinta(id, s);
    // Sin servidor, releer solo cambiaría la lista por un fallo y no dejaría corregir la cantidad.
    if (!(como === 'seguro' && r.code !== 'ocupado')) await lee(id, s);
    enfoca(id, s.foco);
  }
  // Pregunta antes de guardar. Si mientras tanto cambió la conversación, no se hace y se dice.
  async function pregunta(id, s, texto, botones, detalle) {
    const mia = sesion;
    s.ocupado = true;
    const si = await confirma(texto, botones);
    s.ocupado = false;
    if (si && mia === sesion && hueco(id) && chats.get(id) === s) return true;
    pinta(id, s);
    if (si) avisa('No se anotó', detalle);
    return false;
  }
  async function marca(id, s, lista) {
    if (s.ocupado || !lista.length) return;
    const articulos = lista.map(x => ({ venta: x.a.venta, clave: x.a.clave, cantidad: x.cantidad }));
    const lineas = lista.map(x => x.cantidad + ' × ' + x.a.nombre), firma = JSON.stringify(articulos), m = memoria(id);
    // Mientras no se sepa si la anterior quedó, sobre esos artículos solo se puede repetir esa misma.
    const previa = m.dudosas.find(p => p.articulos.some(x => articulos.some(y => x.venta === y.venta && x.clave === y.clave)));
    const antes = lista.map(x => m.anotadas.get(claveDe(x.a))?.linea).filter(Boolean);
    const texto = previa ? 'Quedó una anotación sin confirmar:\n' + previa.lineas.join('\n') + '\n¿Volver a enviar esa misma?'
      : (antes.length ? 'Ya quedó anotado ' + antes.join(', ') + '.\n¿Anotar que además se llevó esto?\n' : '¿Anotar que se llevó esto?\n') + lineas.join('\n');
    if (!await pregunta(id, s, texto, { si: previa ? 'Sí, enviar' : 'Sí, recogió', no: 'No' }, 'Cambió la conversación antes de confirmarlo.')) return;
    const op = previa || { operacion: uuid(), articulos, firma, lineas, incierta: false };
    if (!previa) m.dudosas.push(op);
    await envia(id, s, { action: 'clienteCaja', operation: 'recogio', conversation_id: id, operacion: op.operacion, articulos: op.articulos });
  }
  async function deshace(id, s, operacion) {
    if (s.ocupado) return;
    const d = s.pintada.caja, n = [...(d.articulos || []).flatMap(a => a.recogidos || []), ...(d.recogido_sin_articulo || [])].filter(x => x.operacion === operacion).length;
    if (!await pregunta(id, s, 'Se deshace toda esa anotación (' + n + (n === 1 ? ' artículo' : ' artículos') + '). ¿Deshacer?', { si: 'Sí, deshacer', no: 'No' }, 'Cambió la conversación: no se deshizo nada.')) return;
    await envia(id, s, { action: 'clienteCaja', operation: 'deshacer', conversation_id: id, operacion });
  }
  function pulsa(id, s, ev) {
    const t = ev.target, resumen = t.closest?.('summary');
    if (resumen) {   // se recuerda lo que la persona abrió o cerró, porque la ficha se rehace a menudo
      const d = resumen.parentElement, abre = !!d._cerrando || !d.hasAttribute('open');   // el panel anima el cierre con «open» aún puesto
      if (d.getAttribute('data-combo') != null) s.combos[abre ? 'add' : 'delete'](d.getAttribute('data-combo'));
      else s.abierto = abre;
      return;
    }
    const b = t.closest?.('[data-cjf]');
    // Se actúa sobre lo que la persona tiene delante, no sobre una lectura que aún no se ha pintado.
    if (!b || !s.pintada) return;
    s.foco = selectorDe(b);
    const que = b.getAttribute('data-cjf');
    if (que === 'reintentar') { s.leido = 0; void lee(id, s); return; }
    if (que === 'todas') { s.todas = !s.todas; pinta(id, s); return; }
    if (que === 'deshacer') { void deshace(id, s, b.getAttribute('data-op')); return; }
    const todos = s.pintada.caja.articulos;
    if (que === 'factura') {
      void marca(id, s, todos.filter(a => a.venta === b.getAttribute('data-venta') && a.estado !== 'recogido' && a.pendientes > 0).slice(0, 50).map(a => ({ a, cantidad: a.pendientes })));
      return;
    }
    const a = todos[Number(b.getAttribute('data-i'))];
    if (!a) return;
    const cantidad = Number(s.cantidades.get(claveDe(a)) ?? porDefecto(a));
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 1000) { avisa('Revise la cantidad', 'Escriba cuántos se llevó, en números enteros.'); return; }
    void marca(id, s, [{ a, cantidad }]);
  }
  return {
    /** El sitio del bloque en la ficha, ya con lo que se sepa de este chat. */
    hueco(c) {
      const [id, s] = estado(c);
      s.pintada = s.r;
      return '<div id="fichaCompras" data-chat="' + esc(id) + '">' + (servidorViejo ? '' : htmlCompras(s, esc, yo())) + '</div>';
    },
    /** Después de poner la ficha en la página: conecta los botones y lee si hace falta. */
    cablea(c) {
      if (servidorViejo) return;
      const [id, s] = estado(c), h = hueco(id);
      if (!h) return;
      s.nombre = nombre(c) || '';
      rotula(s);
      h.onclick = ev => pulsa(id, s, ev);
      h.oninput = ev => {
        const a = s.pintada?.caja?.articulos?.[Number(ev.target.getAttribute('data-i'))];
        if (a) s.cantidades.set(claveDe(a), ev.target.value);
      };
      if (id && !s.enVuelo && !s.ocupado && (!s.r || ahora() - s.leido >= VIGENCIA)) void lee(id, s);
    },
    olvida() { sesion++; chats.clear(); memorias.clear(); aplazadas.clear(); servidorViejo = false; },
  };
}

/** Ventas con algo que entregar y sin cliente. Solo lectura: se asignan en la Caja. */
function resultadosSueltas(v, esc) {
  const r = v.r;
  let dentro;
  if (!r) dentro = '<p class="bajada">Leyendo la Caja…</p>';
  else if (!r.ok) dentro = '<p class="aviso">No se pudieron leer las ventas. ' + esc(r.error || '') + '</p><button type="button" class="btn-linea cjf-boton" data-cjf="reintentar">Reintentar</button>';
  else {
    const ventas = r.ventas || [];
    dentro = (r.total > ventas.length ? '<p class="aviso">Se muestran ' + ventas.length + ' de ' + esc(r.total) + '.</p>' : '')
      + (ventas.length ? ventas.map(x => '<div class="cjf-factura"><div class="cjf-linea"><b>Venta ' + esc(x.folio ?? 'sin número') + '</b><span>' + (conocido(x.total_centavos) ? dinero(x.total_centavos) : 'Total por confirmar') + '</span></div>'
        + '<small>' + esc(cuando(x.fecha)) + ' · ' + esc(x.sucursal_nombre) + '</small>'
        + '<ul>' + (x.lineas || []).map(l => '<li>' + (conocido(l.cantidad) ? esc(l.cantidad) + ' × ' : '') + esc(l.nombre) + '</li>').join('') + '</ul>'
        + (x.sugerencia ? '<p class="cjf-sugerencia">Puede ser de <b>' + esc(x.sugerencia.nombre) + '</b>. ' + esc(x.sugerencia.indicio) + '</p>' : '<small>Sin indicio de quién es.</small>')
        + '</div>').join('') : '<p class="aviso">No hay ventas sin cliente en ese mes.</p>');
  }
  return dentro;
}
export function htmlSueltas(v, esc) {
  return '<details class="grupo cjf cjf-sueltas"' + (v.abierto ? ' open' : '') + '><summary>Ventas sin cliente</summary><div class="dentro">'
    + '<p class="bajada">Ventas con algo que entregar y sin cliente. Aquí solo se consultan: el cliente se asigna en la Caja.</p>'
    + '<label class="cjf-mes">Mes <input type="month" value="' + esc(v.mes) + '"></label><div class="cjf-resultados">' + resultadosSueltas(v, esc) + '</div></div></details>';
}

export function creaVentasSueltas({ llama, esc, puede, doc = globalThis.document, ahora = Date.now }) {
  const s = { r: null, mes: '', abierto: false, leido: 0, version: 0, enVuelo: false };
  let servidorViejo = false, conocidoServidor = false;
  function pinta() {
    const h = doc.getElementById('ccSueltas');
    if (!h) return;
    // Hasta saber que el servidor conoce la acción no se ofrece nada.
    const ver = puede() && conocidoServidor && !servidorViejo;
    // El campo del mes no se rehace: se perdería lo que se está tecleando en él.
    const resultados = ver && h.querySelector('.cjf-resultados');
    if (resultados) resultados.innerHTML = resultadosSueltas(s, esc);
    else h.innerHTML = ver ? htmlSueltas(s, esc) : '';
    h.onchange = ev => { if (/^20\d\d-(0[1-9]|1[0-2])$/.test(ev.target.value) && ev.target.value !== s.mes) { s.mes = ev.target.value; s.r = null; pinta(); void lee(); } };
    h.onclick = ev => {
      const resumen = ev.target.closest?.('summary');
      if (resumen) s.abierto = !!resumen.parentElement._cerrando || !resumen.parentElement.hasAttribute('open');
      else if (ev.target.closest?.('[data-cjf="reintentar"]')) { s.r = null; pinta(); void lee(); }
    };
  }
  async function lee() {
    const version = ++s.version, [a, m] = s.mes.split('-').map(Number);
    s.enVuelo = true;
    let r;
    try { r = await llama({ action: 'clienteCaja', operation: 'sueltas', desde: s.mes + '-01', hasta: s.mes + '-' + new Date(Date.UTC(a, m, 0)).getUTCDate() }); }
    catch (e) { r = { ok: false, error: String(e?.message || e) }; }
    if (s.version !== version) return;
    s.enVuelo = false; s.r = r; s.leido = ahora();
    if (desconocePasos(r)) servidorViejo = true; else conocidoServidor = true;
    pinta();
  }
  return {
    monta() {
      pinta();
      if (!puede() || servidorViejo) return;
      s.mes ||= new Date(ahora()).toLocaleDateString('en-CA', { timeZone: ZONA }).slice(0, 7);
      if (!s.enVuelo && (!s.r || ahora() - s.leido >= VIGENCIA)) void lee();
    },
    olvida() { s.version++; Object.assign(s, { r: null, mes: '', abierto: false, leido: 0, enVuelo: false }); servidorViejo = conocidoServidor = false; pinta(); },
  };
}
