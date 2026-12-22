// Facturas que la Caja pidió mandar por WhatsApp y esperan a que una persona las confirme. Va en «Hoy».
// El apartado solo aparece si el servidor contesta la lista (crmFacturaEnvio): sin eso no se ve nada ni se insiste.
// Interruptor en crm-config.js, facturaEnvio: 'apagado' (ni se pregunta), 'sombra' (se ve y se copia, sin botones que
// envíen o cambien algo) o 'encendido'. Si el servidor dice que está en sombra, manda el servidor.
export const MODOS_FACTURA = Object.freeze(['apagado', 'sombra', 'encendido']);
export const modoFactura = v => MODOS_FACTURA.includes(v) ? v : 'sombra';
export const REFRESCO_MS = 120_000, REINTENTO_MS = 6 * 3_600_000, TOPE_TEXTO = 4000;

const ESTADOS = Object.freeze({ pendiente:'Por confirmar', confirmado:'Confirmada', enviando:'Saliendo', enviado:'Enviada', entregado:'Entregada',
  fallido:'No salió', cancelado:'Cancelada', expirado:'Venció', conflicto:'En conflicto' });
const TONO = Object.freeze({ pendiente:'medio', enviado:'ok', entregado:'ok', fallido:'mal', conflicto:'mal' });
const AVISOS = Object.freeze({
  telefono_cambiado:'El teléfono cambió desde que se pidió la factura: se usará el de la ficha del cliente.',
  sin_telefono:'Falta el teléfono. Escríbalo para poder enviar.',
  ficha_sin_telefono:'La ficha del cliente ya no tiene teléfono: no se manda al número anterior.',
  ficha_no_disponible:'La ficha del cliente todavía no está en el CRM; se usa el teléfono con que se pidió.',
  sin_conversacion:'Este cliente nunca ha escrito por WhatsApp: no hay chat donde mandar. Copie el mensaje y use «Ya la mandé yo».',
  opt_out_marketing:'No quiere promociones. La factura es de su compra: usted decide.',
  totales_no_cuadran:'Las líneas no suman el total: revise antes de enviar.',
  redondeo_no_cuadra:'El redondeo no cuadra con lo cobrado: revise antes de enviar.',
  venta_anulada_despues:'La Caja anuló esta venta cuando ya estaba confirmada. Revise antes de enviar.',
  version_en_conflicto:'La Caja mandó otra versión distinta del mismo envío y no se cambió. Pídala de nuevo desde la Caja.',
});
const MOTIVOS = Object.freeze({
  no_contactar:'Este contacto pidió no recibir mensajes.', venta_anulada:'La venta está anulada.', expirado:'Pasaron 72 horas sin confirmar.',
  linea_desconectada:'La línea de WhatsApp Web estaba desconectada.', not_connected:'La línea de WhatsApp Web no estaba conectada.',
  revision_manual:'WhatsApp Web la dejó en revisión: mire el chat antes de repetir.', expirado_en_cola:'Venció en la cola sin salir.', cancelado_en_cola:'Se canceló en la cola.',
});
const ERRORES = Object.freeze({
  no_contactar:'Este contacto pidió no recibir mensajes. No se envió.', sin_telefono:'Falta el teléfono: escríbalo y vuelva a intentar.',
  sin_conversacion:AVISOS.sin_conversacion, expirado:'Pasaron 72 horas y venció. Pídala de nuevo desde la Caja.', venta_anulada:'La venta está anulada. No se envió.',
  factura_estado:'Este envío ya cambió. La lista se actualizó.', factura_texto:'El mensaje debe tener de 1 a ' + TOPE_TEXTO + ' caracteres.', factura_no_existe:'Ese envío ya no existe.',
  wa_web_offline:'La línea de WhatsApp Web no está conectada.', wa_web_access:'Esta cuenta no puede enviar mensajes.', wa_web_blocked:'Este contacto tiene bloqueados los mensajes.',
  canal_no_disponible:'Esta sucursal no tiene WhatsApp Web propio.', telefono_invalido:'Ese teléfono no es válido.',
});
const TIPO_TEL = /^[+\d][\d\s().-]{6,19}$/;
const dinero = c => c == null || !Number.isFinite(Number(c)) ? '' : 'RD$' + (Number(c) / 100).toLocaleString('en-US', { minimumFractionDigits:2, maximumFractionDigits:2 });
const cuando = v => { const t = Date.parse(v); return Number.isFinite(t) ? new Date(t).toLocaleString('es-DO', { timeZone:'America/Santo_Domingo', day:'numeric', month:'short', hour:'numeric', minute:'2-digit' }) : ''; };

// El servidor todavía no la tiene (o no deja verla): no es un fallo que haya que enseñar.
export const sinSoporte = r => !!r && (r.ok === true ? !Array.isArray(r.envios) : r.code === 'migration_in_progress' || [400, 403, 404, 501, 503].includes(r.status) && !String(r.code || '').startsWith('local_server_') && !r.red && !r.tiempo);
export function textoFallo(r) {
  if (!r || r.red || r.tiempo || r.incompleta) return 'No se recibió respuesta. Mire la lista antes de repetir: el servidor no manda dos veces el mismo envío.';
  return ERRORES[r.code] || String(r.error || '') || 'No se pudo completar. Inténtelo de nuevo.';
}
export function acciones(e) {
  const vivo = ['pendiente', 'fallido'].includes(e.estado), vetado = ['no_contactar', 'venta_anulada'].includes(e.motivo);
  return { confirmar: e.estado === 'pendiente' && e.puedeConfirmar === true && !vetado, reintentar: e.estado === 'fallido' && e.puedeConfirmar === true && !vetado,
    manual: vivo && !vetado, telefono: vivo && !vetado, cancelar: vivo && e.motivo !== 'venta_anulada' };
}

export function createFacturaEnvio({ esc, llama, sondea = llama, avisa, confirma, copia, abreChat = null, modo = 'sombra', visible = () => true, aLaVista = () => true, ahora = Date.now }) {
  const pedido = modoFactura(modo);
  let raiz = null, reloj = null, soporte = 'sin_mirar', proximo = 0, leido = 0, envios = [], fallo = '', frenaServidor = false, cargando = false, turno = 0;
  const ocupados = new Set(), abiertos = new Set(), detalles = new Map(), borradores = new Map(), telefonos = new Map(), errores = new Map();
  const cuerpo = (operation, extra) => ({ action:'crmFacturaEnvio', operation, ...extra });
  const efectivo = () => pedido === 'encendido' && !frenaServidor ? 'encendido' : pedido === 'apagado' ? 'apagado' : 'sombra';
  const busca = id => envios.find(e => e.envioId === id);

  function mensajeHtml(e) {
    const id = esc(e.envioId), d = detalles.get(e.envioId);
    if (!abiertos.has(e.envioId)) return e.vistaPrevia ? '<p class="fx-previa">' + esc(e.vistaPrevia) + (e.vistaPrevia.length >= 160 ? '…' : '') + '</p>' : '';
    if (!d) return '<p class="fx-dato" role="status">Leyendo el mensaje…</p>';
    if (d.error) return '<p class="fx-error" role="alert">' + esc(d.error) + '</p>';
    const editable = efectivo() === 'encendido' && (acciones(e).confirmar || acciones(e).reintentar);
    return '<textarea class="fx-texto" data-fx-texto="' + id + '" rows="8" maxlength="' + TOPE_TEXTO + '" aria-label="Mensaje completo de la factura ' + esc(e.folio) + '"' + (editable ? '' : ' readonly') + '>'
      + esc(borradores.get(e.envioId) ?? d.mensaje) + '</textarea>';
  }
  function tarjeta(e) {
    const id = esc(e.envioId), a = acciones(e), enciende = efectivo() === 'encendido', libre = enciende && !ocupados.has(e.envioId);
    const boton = (accion, texto, puede = true, clase = 'btn-linea') => '<button type="button" class="' + clase + '" data-fx="' + accion + '" data-fx-id="' + id + '"' + (puede ? '' : ' disabled') + '>' + texto + '</button>';
    const avisos = (Array.isArray(e.avisos) ? e.avisos : []).map(x => AVISOS[x]).filter(Boolean);
    const pideTel = a.telefono && (!e.puedeConfirmar || telefonos.has(e.envioId));
    return '<li class="fx-envio" aria-busy="' + ocupados.has(e.envioId) + '">'
      + '<div class="fx-cab"><b>' + esc((e.folio ? 'Factura #' + e.folio : 'Factura') + (e.cliente ? ' · ' + e.cliente : '')) + '</b><span class="chip ' + (TONO[e.estado] || '') + '">' + esc(ESTADOS[e.estado] || e.estado) + '</span>'
      +   '<b class="fx-total">' + esc(dinero(e.totalCobradoCentavos)) + '</b></div>'
      + '<p class="fx-dato">' + esc(['Para ' + (e.destinatarioMascara || 'un número sin escribir'), e.vence ? 'vence el ' + cuando(e.vence) : ''].filter(Boolean).join(' · ')) + '</p>'
      + (e.motivo ? '<p class="fx-aviso">' + esc(MOTIVOS[e.motivo] || (e.estado === 'cancelado' ? e.motivo : 'No salió. Mire el chat antes de repetir.')) + '</p>' : '')
      + avisos.map(x => '<p class="fx-aviso">' + esc(x) + '</p>').join('')
      + mensajeHtml(e)
      + (pideTel && enciende ? '<div class="fx-tel"><input type="tel" inputmode="tel" autocomplete="off" maxlength="20" placeholder="Teléfono con WhatsApp" aria-label="Teléfono para la factura ' + esc(e.folio) + '" data-fx-tel="' + id + '" value="' + esc(telefonos.get(e.envioId) || '') + '">' + boton('telefono', 'Guardar teléfono', libre) + '</div>' : '')
      + (errores.get(e.envioId) ? '<p class="fx-error" role="alert">' + esc(errores.get(e.envioId)) + '</p>' : '')
      + '<div class="fx-acc">'
      +   (e.estado === 'fallido' ? boton('reintentar', 'Reintentar', libre && a.reintentar, 'btn-solido') : a.confirmar || e.estado === 'pendiente' ? boton('confirmar', 'Confirmar y enviar', libre && a.confirmar, 'btn-solido') : '')
      +   boton('ver', abiertos.has(e.envioId) ? 'Ocultar mensaje' : 'Ver mensaje') + boton('copiar', 'Copiar')
      +   (abreChat && e.conversacionId ? boton('chat', 'Abrir chat') : '')
      +   (a.manual ? boton('manual', 'Ya la mandé yo', libre) : '') + (a.telefono && !pideTel && enciende ? boton('otro', 'Cambiar teléfono', libre) : '')
      +   (a.cancelar ? boton('cancelar', 'Cancelar', libre) : '')
      + '</div></li>';
  }
  function html() {
    if (soporte !== 'si') return '';
    const sombra = efectivo() !== 'encendido';
    return '<section class="fe-lista fx" aria-label="Facturas por enviar"><div class="fe-cab"><h2>Facturas por enviar</h2><small>' + (envios.length ? envios.length : 'ninguna esperando') + '</small>'
      + '<button type="button" class="btn-linea" data-fx="actualizar"' + (cargando ? ' disabled' : '') + '>Actualizar</button></div>'
      + (fallo ? '<p class="fx-nota fx-error" role="alert">' + esc(fallo) + '</p>' : '')
      + (envios.length ? '<p class="fx-nota">' + (sombra ? 'En sombra: se ve y se copia, pero desde aquí no se envía ni se cambia nada.' : 'Nada sale al cliente hasta que usted toque «Confirmar y enviar».') + '</p><ul>' + envios.map(tarjeta).join('') + '</ul>' : '')
      + '</section>';
  }
  // Lo escrito vive en los borradores; se devuelve el foco y el cursor para no cortar a quien está editando.
  function pinta() {
    if (!raiz) return;
    const f = raiz.ownerDocument?.activeElement, dentro = f && raiz.contains?.(f) ? f : null;
    const clave = dentro && (dentro.dataset.fxTexto ? ['fx-texto', dentro.dataset.fxTexto] : dentro.dataset.fxTel ? ['fx-tel', dentro.dataset.fxTel] : null);
    const [de, a, corrido] = clave ? [dentro.selectionStart, dentro.selectionEnd, dentro.scrollTop] : [];
    raiz.innerHTML = html();
    raiz.hidden = soporte !== 'si';
    if (!clave) return;
    const nuevo = [...raiz.querySelectorAll('[data-' + clave[0] + ']')].find(x => (x.dataset.fxTexto || x.dataset.fxTel) === clave[1]);
    if (nuevo) { nuevo.focus({ preventScroll:true }); try { nuevo.setSelectionRange(de, a); } catch { /* hay campos sin cursor */ } nuevo.scrollTop = corrido; }
  }
  async function actualiza() {
    if (pedido === 'apagado' || cargando) return;
    const mio = turno; cargando = true;
    let r; try { r = await (soporte === 'si' ? llama : sondea)(cuerpo('lista')); } catch { r = null; }
    if (mio !== turno) return;
    cargando = false; leido = ahora();
    if (r?.ok && Array.isArray(r.envios)) {
      soporte = 'si'; fallo = ''; frenaServidor = r.sombra === true; envios = r.envios.filter(e => e && typeof e.envioId === 'string');
      const vivos = new Set(envios.map(e => e.envioId));
      for (const m of [detalles, borradores, telefonos, errores]) for (const id of m.keys()) if (!vivos.has(id)) m.delete(id);
      for (const id of abiertos) if (!vivos.has(id)) abiertos.delete(id);
    } else if (soporte !== 'si') { soporte = 'no'; proximo = ahora() + (sinSoporte(r) ? REINTENTO_MS : REFRESCO_MS); }
    else fallo = 'No se pudo actualizar la lista. Lo que se ve puede estar viejo.';   // nunca se borra lo que ya se veía
    pinta();
  }
  const toca = () => pedido !== 'apagado' && visible() && aLaVista() && (soporte === 'si' ? ahora() - leido >= REFRESCO_MS : ahora() >= proximo);
  const tic = () => toca() ? actualiza() : undefined;

  async function leeDetalle(id) {
    if (detalles.get(id) && !detalles.get(id).error) return detalles.get(id);
    const mio = turno; let r; try { r = await llama(cuerpo('detalle', { envioId:id })); } catch { r = null; }
    if (mio !== turno) return null;
    const d = r?.ok && typeof r.envio?.mensaje === 'string' ? { mensaje: r.envio.mensajeEnviado || r.envio.mensaje } : { error: r?.ok ? 'El servidor no mandó el mensaje completo.' : textoFallo(r) };
    detalles.set(id, d); return d;
  }
  async function manda(id, operation, extra, hecho) {
    if (efectivo() !== 'encendido' || ocupados.has(id)) return;       // el segundo toque no hace nada
    const mio = turno; ocupados.add(id); errores.delete(id); pinta();
    let r; try { r = await llama(cuerpo(operation, { envioId:id, ...extra })); } catch { r = null; }
    if (mio !== turno) return;
    ocupados.delete(id);
    if (r?.ok) hecho(r); else errores.set(id, textoFallo(r));
    detalles.delete(id); if (r?.ok) borradores.delete(id);
    await actualiza();
    if (abiertos.has(id) && busca(id)) { await leeDetalle(id); pinta(); }
  }
  const editado = id => { const t = borradores.get(id), d = detalles.get(id); return t !== undefined && d && t.trim() !== String(d.mensaje || '').trim() ? { texto:t.trim() } : {}; };
  function alSalir(r) {
    if (r.aviso === 'linea_desconectada') avisa('Factura confirmada', 'WhatsApp Web no está conectado: el servidor lo intentará hasta 2 horas.');
    else avisa(r.estado === 'enviado' || r.estado === 'entregado' ? 'Factura enviada' : 'Factura confirmada', r.ya ? 'Ya estaba confirmada: no se manda dos veces.' : 'Está saliendo por WhatsApp Web.');
  }
  const hace = {
    actualizar: () => actualiza(),
    confirmar: id => manda(id, 'confirmar', editado(id), alSalir),
    reintentar: id => manda(id, 'reintentar', editado(id), alSalir),
    async ver(id) { if (abiertos.delete(id)) return pinta(); abiertos.add(id); pinta(); await leeDetalle(id); pinta(); },
    async copiar(id) {
      const d = await leeDetalle(id);
      if (!d || d.error) return avisa('No se pudo copiar', d?.error || 'Inténtelo de nuevo.');
      try { await copia(borradores.get(id) ?? d.mensaje); avisa('Mensaje copiado', 'No se envió nada.'); } catch { avisa('No se pudo copiar', 'Abra el mensaje y cópielo a mano.'); }
    },
    chat: id => { const e = busca(id); if (e?.conversacionId && abreChat) abreChat(e.conversacionId); },
    otro(id) { telefonos.set(id, ''); pinta(); [...raiz.querySelectorAll('[data-fx-tel]')].find(x => x.dataset.fxTel === id)?.focus(); },
    telefono(id) {
      const t = String(telefonos.get(id) || '').trim();
      if (!TIPO_TEL.test(t)) { errores.set(id, 'Escriba el teléfono completo, por ejemplo 809-555-0100.'); return pinta(); }
      return manda(id, 'asignarTelefono', { telefono:t }, () => { telefonos.delete(id); avisa('Teléfono guardado', 'Todavía no se ha enviado nada.'); });
    },
    async manual(id) { if (efectivo() === 'encendido' && await confirma('Se marcará como enviada por usted. Desde aquí no se manda nada al cliente.', { si:'Ya la mandé yo', no:'Volver' })) await manda(id, 'marcarManual', {}, () => avisa('Marcada como enviada')); },
    async cancelar(id) { if (efectivo() === 'encendido' && await confirma('La factura no se mandará. La venta no cambia; para mandarla después se pide de nuevo desde la Caja.', { si:'Cancelar el envío', no:'Volver' })) await manda(id, 'cancelar', {}, () => avisa('Envío cancelado', 'La venta no cambió.')); },
  };
  const clic = ev => { const b = ev.target.closest?.('[data-fx]'); return b && !b.disabled ? hace[b.dataset.fx]?.(b.dataset.fxId) : undefined; };
  const escribe = ev => { const d = ev.target.dataset || {}; if (d.fxTexto) borradores.set(d.fxTexto, ev.target.value); else if (d.fxTel) telefonos.set(d.fxTel, ev.target.value); };
  return {
    monta(el) { raiz = el; if (!el) return; el.addEventListener('click', clic); el.addEventListener('input', escribe); pinta(); if (!reloj && pedido !== 'apagado' && typeof setInterval === 'function') { reloj = setInterval(() => void tic(), 60_000); reloj.unref?.(); } },
    entra: tic, tic, actualiza, clic, escribe, modo: efectivo, soporte: () => soporte, cuantas: () => envios.length,
    reinicia() { turno++; soporte = 'sin_mirar'; proximo = leido = 0; envios = []; fallo = ''; frenaServidor = cargando = false;
      ocupados.clear(); abiertos.clear(); detalles.clear(); borradores.clear(); telefonos.clear(); errores.clear(); pinta(); },
  };
}
