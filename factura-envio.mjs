// Facturas que la Caja pidió mandar por WhatsApp y esperan a que una persona las confirme. Se ven en «Hoy» y en Agentes, Ventas, «Facturas por enviar».
// En «Hoy» el apartado solo aparece si el servidor contesta la lista (crmFacturaEnvio); la pantalla propia dice siempre cómo está.
// Nada se confirma sin haber cargado antes el mensaje completo, y siempre con un segundo toque.
// Interruptor en crm-config.js, facturaEnvio: 'apagado' (ni se pregunta), 'sombra' (se ve y se copia, sin botones que
// envíen o cambien algo) o 'encendido'. Si el servidor dice que está en sombra, manda el servidor.
import { filaDeAcciones } from './panel-vistas.mjs?v=588';
export const MODOS_FACTURA = Object.freeze(['apagado', 'sombra', 'encendido']);
export const modoFactura = v => MODOS_FACTURA.includes(v) ? v : 'sombra';
export const REFRESCO_MS = 120_000, LEJOS_MS = 600_000, REINTENTO_MS = 6 * 3_600_000, TOPE_TEXTO = 4000;

const ESTADOS = Object.freeze({ pendiente:'Por confirmar', confirmado:'Confirmada', enviando:'Saliendo', enviado:'Enviada', entregado:'Entregada',
  fallido:'No salió', cancelado:'Cancelada', expirado:'Venció', conflicto:'En conflicto' });
const TONO = Object.freeze({ pendiente:'medio', enviado:'ok', entregado:'ok', fallido:'mal', conflicto:'mal' });
const AVISOS = Object.freeze({
  telefono_cambiado:'El teléfono cambió desde que se pidió la factura: se usará el de la ficha del cliente.',
  sin_telefono:'Falta el teléfono. Escríbalo para poder enviar.',
  ficha_sin_telefono:'La ficha del cliente ya no tiene teléfono: no se manda al número anterior.',
  ficha_no_disponible:'La ficha del cliente todavía no está en el CRM; se usa el teléfono con que se pidió.',
  sin_conversacion:'Este cliente nunca ha escrito por WhatsApp: no hay chat donde mandar. Copie el mensaje y use «Ya la mandé yo».',
  baja_total:'Este cliente pidió que no le escriban. Mándela solo si él mismo pidió esta factura.',
  opt_out_marketing:'No quiere promociones; la factura sí se le puede enviar.',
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
  no_contactar:'Este contacto pidió no recibir mensajes. No se envió.', baja_total:'Este cliente pidió que no le escriban. No se envió: confirme aparte que él mismo pidió su factura.', sin_telefono:'Falta el teléfono: escríbalo y vuelva a intentar.',
  sin_conversacion:AVISOS.sin_conversacion, expirado:'Pasaron 72 horas y venció. Pídala de nuevo desde la Caja.', venta_anulada:'La venta está anulada. No se envió.',
  posible_duplicado:'No se sabe si esta factura ya salió. No se mandó otra: mire el chat y, si está ahí, use «Ya la mandé yo».', factura_saliendo:'Está saliendo ahora mismo. Espere un momento.',
  factura_estado:'Este envío ya cambió. La lista se actualizó.', factura_texto:'El mensaje debe tener de 1 a ' + TOPE_TEXTO + ' caracteres.', factura_no_existe:'Ese envío ya no existe.',
  wa_web_offline:'La línea de WhatsApp Web no está conectada.', wa_web_access:'Esta cuenta no puede enviar mensajes.', wa_web_blocked:'Este contacto tiene bloqueados los mensajes.',
  canal_no_disponible:'Esta sucursal no tiene WhatsApp Web propio.', telefono_invalido:'Ese teléfono no es válido.',
});
// Teléfono dominicano: 10 dígitos con 809, 829 o 849 (se admite el 1 del país delante). Devuelve los 10 dígitos o ''.
export function telefonoRD(v) {
  const t = String(v ?? '').trim(), d = t.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  return /^[+\d\s().-]+$/.test(t) && /^8[024]9[2-9]\d{6}$/.test(d) ? d : '';
}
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

export function createFacturaEnvio({ esc, llama, sondea = llama, avisa, confirma, copia, abreChat = null, cambio = null, modo = 'sombra', visible = () => true, aLaVista = () => true, ahora = Date.now }) {
  const pedido = modoFactura(modo);
  const raices = [], preguntando = new Set();
  let reloj = null, sinActivar = false, soporte = 'sin_mirar', proximo = 0, leido = 0, envios = [], fallo = '', frenaServidor = false, cargando = false, turno = 0;
  const ocupados = new Set(), abiertos = new Set(), detalles = new Map(), borradores = new Map(), telefonos = new Map(), errores = new Map();
  const cuerpo = (operation, extra) => ({ action:'crmFacturaEnvio', operation, ...extra });
  const efectivo = () => pedido === 'encendido' && !frenaServidor ? 'encendido' : pedido === 'apagado' ? 'apagado' : 'sombra';
  const busca = id => envios.find(e => e.envioId === id);

  // Se confirma con el mensaje y el teléfono completos a la vista: el servidor solo manda ese número si el envío todavía se puede confirmar.
  const listo = d => !!d && !d.error && !!d.mensaje && !!d.telefono;
  function mensajeHtml(e) {
    const id = esc(e.envioId), d = detalles.get(e.envioId);
    if (!abiertos.has(e.envioId)) return e.vistaPrevia ? '<p class="fx-previa">' + esc(e.vistaPrevia) + (e.vistaPrevia.length >= 160 ? '…' : '') + '</p>' : '';
    if (!d) return '<p class="fx-dato" role="status">Leyendo el mensaje…</p>';
    if (d.error) return '<p class="fx-error" role="alert">' + esc(d.error) + '</p>';
    const editable = efectivo() === 'encendido' && (acciones(e).confirmar || acciones(e).reintentar);
    return '<p class="fx-dato fx-doc"><b>Documento:</b> ' + esc(d.documento) + '</p><p class="fx-dato' + (d.telefono ? ' fx-numero' : '') + '"><b>' + (d.telefono ? 'Se enviará al' : 'Teléfono:') + '</b> ' + esc(d.telefono || e.destinatarioMascara || 'sin escribir') + '</p><textarea class="fx-texto" data-fx-texto="' + id + '" rows="8" maxlength="' + TOPE_TEXTO + '" aria-label="Mensaje completo de la factura ' + esc(e.folio) + '"' + (editable ? '' : ' readonly') + '>'
      + esc(borradores.get(e.envioId) ?? d.mensaje) + '</textarea>';
  }
  function tarjeta(e) {
    const id = esc(e.envioId), a = acciones(e), enciende = efectivo() === 'encendido', libre = enciende && !ocupados.has(e.envioId);
    const boton = (accion, texto, puede = true, clase = 'btn-linea') => '<button type="button" class="' + clase + '" data-fx="' + accion + '" data-fx-id="' + id + '"' + (puede ? '' : ' disabled') + '>' + texto + '</button>';
    const avisos = (Array.isArray(e.avisos) ? e.avisos : []).map(x => AVISOS[x]).filter(Boolean);
    const leido = abiertos.has(e.envioId) && listo(detalles.get(e.envioId));
    const revisa = enciende && !abiertos.has(e.envioId) && (a.confirmar || a.reintentar);
    const sale = (accion, texto, puede) => !puede || leido || !enciende ? boton(accion, texto, libre && puede, 'btn-solido') : boton(revisa ? 'ver' : accion, revisa ? 'Revisar para enviar' : texto, libre && revisa, 'btn-solido');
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
      + '<div class="fx-acc">' + filaDeAcciones([
          (e.estado === 'fallido' ? sale('reintentar', 'Reintentar', a.reintentar) : a.confirmar || e.estado === 'pendiente' ? sale('confirmar', 'Confirmar y enviar', a.confirmar) : '')
          , revisa ? '' : boton('ver', abiertos.has(e.envioId) ? 'Ocultar mensaje' : 'Ver mensaje'), abreChat && e.conversacionId ? boton('chat', 'Abrir chat') : '', boton('copiar', 'Copiar mensaje'),
          a.manual ? boton('manual', 'Ya la mandé yo', libre) : '', a.telefono && !pideTel && enciende ? boton('otro', 'Cambiar teléfono', libre) : '', a.cancelar ? boton('cancelar', 'Cancelar', libre) : '',
        ]) + '</div></li>';
  }
  function html(propia) {
    if (soporte !== 'si' && !propia) return '';
    const vivo = efectivo() === 'encendido', caja = (dato, cuerpo) => '<section class="fe-lista fx" aria-label="Facturas por enviar"><div class="fe-cab"><h2>' + (propia ? 'Esperando' : 'Facturas por enviar') + '</h2><small>' + dato + '</small>' + cuerpo + '</section>';
    const boton = (texto, clase = 'btn-linea') => '<button type="button" class="' + clase + '" data-fx="actualizar"' + (cargando ? ' disabled' : '') + '>' + texto + '</button>';
    if (soporte !== 'si') {
      const nota = pedido === 'apagado' ? 'Está apagado en la configuración de este panel.' : cargando || soporte === 'sin_mirar' ? 'Consultando…'
        : sinActivar ? 'El envío de facturas todavía no está activado en el servidor.' : 'No se pudo consultar. Puede haber facturas esperando.';
      return caja('', (pedido === 'apagado' || cargando || soporte === 'sin_mirar' ? '' : boton('Reintentar')) + '</div><p class="fx-nota' + (soporte === 'no' && !sinActivar && !cargando ? ' fx-error' : '') + '" role="status">' + nota + '</p>');
    }
    const n = envios.length;
    return caja(n ? String(n) : fallo ? '' : 'ninguna esperando', '<span class="chip ' + (vivo ? 'ok' : '') + '">' + (vivo ? 'En vivo' : 'En sombra') + '</span>' + boton(fallo ? 'Reintentar' : 'Actualizar') + '</div>'
      + (fallo ? '<p class="fx-nota fx-error" role="alert">' + esc(fallo) + '</p>' : '')
      + (n ? '<p class="fx-nota">' + (vivo ? 'Nada sale al cliente hasta que usted lea el mensaje y toque «Confirmar y enviar».' : 'En sombra: se ve y se copia, pero desde aquí no se envía ni se cambia nada.') + '</p><ul>' + envios.map(tarjeta).join('') + '</ul>' : ''));
  }
  // Lo escrito vive en los borradores; se devuelve el foco y el cursor para no cortar a quien está editando.
  function pinta() { for (const r of raices) pintaEn(r.el, r.propia); cambio?.(cuantas()); }
  function pintaEn(raiz, propia) {
    // El refresco no le cierra a nadie el «Más» que tiene abierto.
    const masAbierto = raiz.querySelector?.('.mas-acc[open]')?.closest('.fx-envio')?.querySelector('[data-fx-id]')?.dataset.fxId;
    const f = raiz.ownerDocument?.activeElement, dentro = f && raiz.contains?.(f) ? f : null;
    const clave = dentro && (dentro.dataset.fxTexto ? ['fx-texto', dentro.dataset.fxTexto] : dentro.dataset.fxTel ? ['fx-tel', dentro.dataset.fxTel] : null);
    const [de, a, corrido] = clave ? [dentro.selectionStart, dentro.selectionEnd, dentro.scrollTop] : [];
    raiz.innerHTML = html(propia);
    if (masAbierto) { const d = [...raiz.querySelectorAll('[data-fx-id]')].find(b => b.dataset.fxId === masAbierto)?.closest('.fx-envio')?.querySelector('.mas-acc'); if (d) d.open = true; }
    raiz.hidden = !propia && soporte !== 'si';
    if (!clave) return;
    const nuevo = [...raiz.querySelectorAll('[data-' + clave[0] + ']')].find(x => (x.dataset.fxTexto || x.dataset.fxTel) === clave[1]);
    if (nuevo) { nuevo.focus({ preventScroll:true }); try { nuevo.setSelectionRange(de, a); } catch { /* hay campos sin cursor */ } nuevo.scrollTop = corrido; }
  }
  const cuantas = () => soporte === 'si' ? envios.filter(e => ['pendiente', 'fallido'].includes(e.estado)).length : 0;
  async function actualiza() {
    if (pedido === 'apagado' || cargando) return;
    const mio = turno; cargando = true;
    if (soporte !== 'si') pinta();
    let r; try { r = await (soporte === 'si' ? llama : sondea)(cuerpo('lista')); } catch { r = null; }
    if (mio !== turno) return;
    cargando = false; leido = ahora();
    if (r?.ok && Array.isArray(r.envios)) {
      soporte = 'si'; sinActivar = false; fallo = ''; frenaServidor = r.sombra === true; envios = r.envios.filter(e => e && typeof e.envioId === 'string');
      const vivos = new Set(envios.map(e => e.envioId));
      for (const m of [detalles, borradores, telefonos, errores]) for (const id of m.keys()) if (!vivos.has(id)) m.delete(id);
      for (const id of abiertos) if (!vivos.has(id)) abiertos.delete(id);
    } else if (soporte !== 'si' || sinSoporte(r)) { sinActivar = sinSoporte(r); soporte = 'no'; proximo = ahora() + (sinActivar ? REINTENTO_MS : REFRESCO_MS); }
    else fallo = 'No se pudo consultar. La lista de abajo es la anterior y puede estar vieja.';   // nunca se borra lo que ya se veía
    pinta();
  }
  const toca = () => pedido !== 'apagado' && visible() && (aLaVista() ? (soporte === 'si' ? ahora() - leido >= REFRESCO_MS : ahora() >= proximo) : soporte === 'si' && ahora() - leido >= LEJOS_MS);
  const tic = () => toca() ? actualiza() : undefined;

  const documento = d => [d.folio ? 'factura #' + d.folio : 'factura', d.vendidaEn ? 'venta del ' + cuando(d.vendidaEn) : '', d.lineas?.length ? d.lineas.length + (d.lineas.length === 1 ? ' renglón' : ' renglones') : '', dinero(d.totalCobradoCentavos)].filter(Boolean).join(' · ');
  // Sin el mensaje y el teléfono completos a la vista no se pregunta; mientras la pregunta está abierta, otro toque no abre otra.
  async function preguntaYManda(id, operation) {
    const visto = detalles.get(id);
    if (efectivo() !== 'encendido' || !busca(id) || ocupados.has(id) || preguntando.has(id) || !abiertos.has(id) || !listo(visto)) return;
    preguntando.add(id);
    let extra = null;
    try {
      // Se vuelve a leer justo antes: si el teléfono o el mensaje cambiaron, primero se enseñan.
      const d = await leeDetalle(id, true); if (!d) return;
      if (!listo(d) || d.telefono !== visto.telefono || d.mensaje !== visto.mensaje || d.bajaTotal !== visto.bajaTotal) {
        if (!d.error) errores.set(id, d.telefono ? 'La factura cambió mientras la tenía abierta. Revise el teléfono y el mensaje, y confirme de nuevo.' : 'Este envío ya no se puede confirmar. No se envió nada.');
        return pinta();
      }
      const e = busca(id); if (!e) return;
      errores.delete(id); pinta();
      if (d.bajaTotal && !await confirma((e.cliente || 'Este cliente') + ' pidió que no le escriban.\n\n¿El propio cliente pidió que le mandaran esta factura? Si no la pidió, no la envíe.', { si:'Sí, la pidió', no:'No enviar' })) return;
      if (await confirma('Se enviará por WhatsApp la factura' + (e.folio ? ' #' + e.folio : '') + (e.cliente ? ' de ' + e.cliente : '') + ' al ' + d.telefono + ', con el mensaje que acaba de leer.', { si:'Sí, enviar', no:'Volver' })) extra = { ...editado(id), ...(d.bajaTotal ? { confirmaBajaTotal:true } : {}) };
    } finally { preguntando.delete(id); }
    const r = extra && await manda(id, operation, extra, alSalir);
    // WhatsApp no confirmó el intento anterior: solo se repite si alguien miró el chat y no estaba.
    if (r?.code !== 'posible_duplicado' || !busca(id) || preguntando.has(id)) return;
    preguntando.add(id); let repite = false;
    try { repite = await confirma('No se sabe si esta factura ya le llegó al cliente.\n\nMire primero su chat de WhatsApp. ¿Ya lo miró y la factura no está?', { si:'No está: enviarla otra vez', no:'No enviar' }); } finally { preguntando.delete(id); }
    if (repite) await manda(id, operation, { ...extra, confirmaPosibleDuplicado:true }, alSalir);
  }
  const AHORA = ['destinatarioMascara', 'avisos', 'puedeConfirmar', 'motivo', 'conversacionId'];   // el detalle dice cómo está hoy; la lista, cómo estaba al llegar
  async function leeDetalle(id, denuevo = false) {
    if (!denuevo && detalles.get(id) && !detalles.get(id).error) return detalles.get(id);
    const mio = turno; let r; try { r = await llama(cuerpo('detalle', { envioId:id })); } catch { r = null; }
    if (mio !== turno) return null;
    const x = r?.ok && typeof r.envio?.mensaje === 'string' ? r.envio : null;
    const d = x ? { mensaje: x.mensajeEnviado || x.mensaje, documento: documento(x), telefono: x.puedeConfirmar === true ? String(x.telefonoCompleto || '') : '', bajaTotal: x.requiereConfirmacionBajaTotal === true || (x.avisos || []).includes('baja_total') } : { error: r?.ok ? 'El servidor no mandó el mensaje completo.' : textoFallo(r) };
    const e = busca(id); if (x && e) for (const k of AHORA) if (x[k] !== undefined) e[k] = x[k];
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
    return r;
  }
  const editado = id => { const t = borradores.get(id), d = detalles.get(id); return t !== undefined && d && t.trim() !== String(d.mensaje || '').trim() ? { texto:t.trim() } : {}; };
  function alSalir(r) {
    if (r.aviso === 'linea_desconectada') avisa('Factura confirmada', 'WhatsApp Web no está conectado: el servidor lo intentará hasta 2 horas.');
    else avisa(r.estado === 'enviado' || r.estado === 'entregado' ? 'Factura enviada' : 'Factura confirmada', r.ya ? 'Ya estaba confirmada: no se manda dos veces.' : 'Está saliendo por WhatsApp Web.');
  }
  const hace = {
    actualizar: () => actualiza(),
    confirmar: id => preguntaYManda(id, 'confirmar'),
    reintentar: id => preguntaYManda(id, 'reintentar'),
    async ver(id) { if (abiertos.delete(id)) return pinta(); abiertos.add(id); pinta(); await leeDetalle(id); pinta(); },
    async copiar(id) {
      const d = await leeDetalle(id);
      if (!d || d.error) return avisa('No se pudo copiar', d?.error || 'Inténtelo de nuevo.');
      try { await copia(borradores.get(id) ?? d.mensaje); avisa('Mensaje copiado', 'No se envió nada.'); } catch { avisa('No se pudo copiar', 'Abra el mensaje y cópielo a mano.'); }
    },
    chat: id => { const e = busca(id); if (e?.conversacionId && abreChat) abreChat(e.conversacionId); },
    otro(id) { telefonos.set(id, ''); pinta(); raices.flatMap(r => [...r.el.querySelectorAll('[data-fx-tel]')]).find(x => x.dataset.fxTel === id && x.getClientRects().length)?.focus(); },
    telefono(id) {
      const t = telefonoRD(telefonos.get(id));
      if (!t) { errores.set(id, 'Escriba los 10 dígitos, con 809, 829 o 849: por ejemplo 809-555-0100.'); return pinta(); }
      return manda(id, 'asignarTelefono', { telefono:t }, () => { telefonos.delete(id); avisa('Teléfono guardado', 'Todavía no se ha enviado nada.'); });
    },
    async manual(id) { if (efectivo() === 'encendido' && await confirma('Se marcará como enviada por usted. Desde aquí no se manda nada al cliente.', { si:'Ya la mandé yo', no:'Volver' })) await manda(id, 'marcarManual', {}, () => avisa('Marcada como enviada')); },
    async cancelar(id) { if (efectivo() === 'encendido' && await confirma('La factura no se mandará. La venta no cambia; para mandarla después se pide de nuevo desde la Caja.', { si:'Cancelar el envío', no:'Volver' })) await manda(id, 'cancelar', {}, () => avisa('Envío cancelado', 'La venta no cambió.')); },
  };
  const clic = ev => { const b = ev.target.closest?.('[data-fx]'); return b && !b.disabled ? hace[b.dataset.fx]?.(b.dataset.fxId) : undefined; };
  const escribe = ev => { const d = ev.target.dataset || {}; if (d.fxTexto) borradores.set(d.fxTexto, ev.target.value); else if (d.fxTel) telefonos.set(d.fxTel, ev.target.value); };
  return {
    monta(el, { propia = false } = {}) { if (!el) return; raices.push({ el, propia }); el.addEventListener('click', clic); el.addEventListener('input', escribe); pinta(); if (!reloj && pedido !== 'apagado' && typeof setInterval === 'function') { reloj = setInterval(() => void tic(), 60_000); reloj.unref?.(); } },
    entra: tic, tic, actualiza, clic, escribe, modo: efectivo, soporte: () => soporte, cuantas,
    arranca: () => pedido !== 'apagado' && visible() && soporte === 'sin_mirar' && ahora() >= proximo ? actualiza() : undefined,
    reinicia() { turno++; soporte = 'sin_mirar'; proximo = leido = 0; envios = []; fallo = ''; frenaServidor = cargando = sinActivar = false; preguntando.clear();
      ocupados.clear(); abiertos.clear(); detalles.clear(); borradores.clear(); telefonos.clear(); errores.clear(); pinta(); },
  };
}
