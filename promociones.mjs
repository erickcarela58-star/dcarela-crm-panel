// «No quiere promociones» en el perfil. Solo dice lo que el servidor guarda en la ficha; no cambia permisos ni bloquea nada.
// Que falte el permiso (marketing_opt_in en falso) no es una baja: ahí no se marca nada.
export function bajaPromociones(c) {
  if (!c) return null;
  if (c.do_not_contact) return { alcance:'todo', desde:'', texto:'No contactar: tampoco quiere otros mensajes.' };
  if (c.all_messages_opt_out_at) return { alcance:'todo', desde:c.all_messages_opt_out_at, texto:'Pidió no recibir ningún mensaje.' };
  if (c.marketing_opt_out_at) return { alcance:'promociones', desde:c.marketing_opt_out_at, texto:'Pidió no recibirlas.' };
  if (c.proactive_blocked_at) return { alcance:'automaticos', desde:c.proactive_blocked_at, texto:'Fuera de los mensajes automáticos.' };
  return null;
}
export function marcaPromociones(c, esc) {
  const b = bajaPromociones(c); if (!b) return '';
  const t = Date.parse(b.desde), fecha = Number.isFinite(t) ? new Date(t).toLocaleDateString('es-DO', { timeZone:'America/Santo_Domingo', day:'numeric', month:'short', year:'numeric' }) : '';
  return '<span class="chip mal fc-noprom">No quiere promociones</span><small>' + esc(b.texto + (fecha ? ' Desde el ' + fecha + '.' : '')) + '</small>';
}
// La bandeja no pide marketing_opt_out_at (la lista de campos está cerrada en 98). Al abrir el perfil se lee esa ficha una vez;
// si no se puede, el perfil queda igual que antes.
export function createPromociones({ lee, esc, vale = 300_000, ahora = Date.now }) {
  const leidas = new Map(), idDe = c => String(c?.id || c?._id || '');
  // La bandeja se refresca y trae la ficha sin ese campo: lo ya leído se sigue viendo.
  const conLoLeido = c => ({ ...c, marketing_opt_out_at: c?.marketing_opt_out_at || leidas.get(idDe(c))?.valor || null });
  const marca = c => marcaPromociones(conLoLeido(c), esc);
  return {
    marca,
    async completa(c) {
      const id = idDe(c); if (!id) return false;
      const antes = marca(c);
      let x = leidas.get(id);
      if (!x || ahora() - x.at > vale) {
        x = { at:ahora(), dato:Promise.resolve().then(() => lee(id)).then(d => d ? { marketing_opt_out_at:d.marketing_opt_out_at || null } : null).catch(() => null) };
        leidas.set(id, x); if (leidas.size > 200) leidas.delete(leidas.keys().next().value);
      }
      const d = await x.dato;
      if (!d) { leidas.delete(id); return false; }
      x.valor = c.marketing_opt_out_at = d.marketing_opt_out_at;
      return marca(c) !== antes;
    },
    olvida: id => leidas.delete(String(id || '')),
  };
}

// Ver y volver a activar las promociones de una persona (crmPromociones). Solo a petición del cliente y con el motivo escrito.
const ESTADO_PROMO = Object.freeze({ acepta:['ok', 'Recibe promociones', 'Las aceptó.'], sin_respuesta:['', 'Sin respuesta', 'No ha dicho que sí ni que no.'],
  sin_promociones:['mal', 'No quiere promociones', 'No se le manda ninguna. Las facturas, las citas y sus conversaciones siguen igual.'],
  no_contactar:['mal', 'No contactar', 'Pidió que no le escriban nada. Eso no se levanta desde aquí.'] });
const QUE_PASO = Object.freeze({ volvio_a_aceptar:'Volvió a aceptarlas', baja_promociones:'Pidió no recibirlas', baja_total:'Pidió que no le escriban nada', baja_no_aplicada:'Baja que no se aplicó' });
const fechaPromo = v => { const t = Date.parse(v); return Number.isFinite(t) ? new Date(t).toLocaleString('es-DO', { timeZone:'America/Santo_Domingo', day:'numeric', month:'short', year:'numeric', hour:'numeric', minute:'2-digit' }) : ''; };
export function falloPromo(r) {
  if (!r || r.red || r.tiempo || r.incompleta || r.outcomeUnknown) return 'No se recibió respuesta. Tóquelo otra vez: el mismo cambio no se hace dos veces.';
  if (r.code === 'migration_in_progress' || [400, 503].includes(r.status) && !r.code) return 'Cambiar esto todavía no está activado en el servidor. No se cambió nada.';
  return String(r.error || '') || 'No se pudo completar. No se cambió nada.';
}
export function createPreferenciaPromo({ esc, llama, avisa, abreModal, cierraModal, pedido, quien = () => '', alCambiar = () => {} }) {
  return async function abre(conversacionId, nombre = '') {
    const m = abreModal('<div class="mtapa"><b>Promociones' + (nombre ? ' · ' + esc(nombre) : '') + '</b><button class="cerrarm" data-cerrar aria-label="Cerrar">×</button></div><div class="mcuerpo" data-pr aria-live="polite"><p class="cfgnota">Consultando…</p></div><div class="mpatas"><button class="btn-linea" data-cerrar>Cerrar</button><button class="btn-solido" data-pr-si hidden>Volver a activar</button></div>');
    const caja = m.querySelector('[data-pr]'), si = m.querySelector('[data-pr-si]');
    const pide = async (operacion, extra) => { try { return await llama({ action:'crmPromociones', operacion, conversacionId, ...extra }); } catch { return null; } };
    const r = await pide('ver'); if (!caja.isConnected) return;
    const p = r?.ok && r.preferencia;
    if (!p) { caja.innerHTML = '<p class="cc-mal" role="alert">' + esc(r && !r.red && !r.tiempo ? falloPromo(r) : 'No se pudo consultar. Cierre y vuelva a intentarlo.') + '</p>'; return; }
    const [tono, titulo, nota] = ESTADO_PROMO[p.estado] || ['', p.estado, ''], b = p.baja, dato = (k, v) => v ? '<div class="dato"><div class="k">' + k + '</div><div class="v">' + esc(v) + '</div></div>' : '';
    const filas = (Array.isArray(r.bitacora) ? r.bitacora : []).map(x => '<li><b>' + esc(QUE_PASO[x.que] || x.que) + '</b> · ' + esc([fechaPromo(x.en), x.por === 'cliente' ? 'el cliente' : quien(x.por) || 'una persona del equipo'].filter(Boolean).join(' · ')) + (x.motivo ? '<br><span>' + esc(x.motivo) + '</span>' : '') + '</li>').join('');
    caja.innerHTML = '<p><span class="chip ' + tono + '">' + esc(titulo) + '</span></p><p class="cfgnota">' + esc(nota) + '</p>'
      + (b ? dato('Desde', fechaPromo(b.en)) + dato('Quién', b.laPidioElCliente ? 'Lo pidió el cliente' : 'No consta que lo pidiera el cliente') + dato('Motivo', b.motivo) : p.volvioAAceptar ? dato('Volvió a aceptarlas', fechaPromo(p.volvioAAceptar.en)) + dato('Motivo', p.volvioAAceptar.motivo) : '')
      + (p.puedeVolverAAceptar ? '<div class="campo"><label for="prMotivo">¿Cómo pidió el cliente volver a recibirlas?</label><textarea id="prMotivo" rows="3" maxlength="200" placeholder="Ejemplo: lo pidió en el mostrador"></textarea></div><p class="cfgnota">Hágalo solo si el propio cliente lo pidió. Vale para ' + (p.fichas > 1 ? 'sus ' + p.fichas + ' chats con el mismo número' : 'este cliente') + ' y queda anotado con su usuario. No se le escribe nada.</p>' : '')
      + '<p data-pr-dice role="alert"></p>' + (filas ? '<details class="pr-bit"><summary>Historial</summary><ul>' + filas + '</ul></details>' : '');
    if (!p.puedeVolverAAceptar) return;
    si.hidden = false; let llave = null, requestId = '';
    const dice = (t, mal = true) => { const e = caja.querySelector('[data-pr-dice]'); if (e) { e.textContent = t; e.className = mal ? 'cc-mal' : 'cfgnota'; } };
    si.onclick = async () => {
      if (si.disabled) return;
      const motivo = caja.querySelector('#prMotivo').value.replace(/\s+/g, ' ').trim();
      if (motivo.length < 3) return dice('Escriba cómo lo pidió el cliente.');
      if (motivo !== llave) { llave = motivo; requestId = pedido('promo'); }   // reintentar lo mismo es el mismo pedido
      si.disabled = true; dice('Guardando…', false);
      const x = await pide('volver_a_aceptar', { requestId, motivo });
      if (x?.ok) { alCambiar(conversacionId, x.preferencia); if (caja.isConnected) cierraModal(); return avisa(x.sinCambios ? 'Sin cambios' : 'Vuelve a recibir promociones', x.sinCambios ? 'No estaba de baja.' : 'Quedó anotado con el motivo. No se le escribió nada.'); }
      if (!caja.isConnected) return avisa('No se confirmó el cambio', falloPromo(x));
      si.disabled = false; dice(falloPromo(x));
    };
  };
}
