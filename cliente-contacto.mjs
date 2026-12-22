// Corregir el nombre o el teléfono de un cliente de la Caja (crmClienteContacto). Se lee la ficha, se guarda contra la versión que se vio y,
// si otra persona la cambió mientras tanto, se enseñan los dos datos y decide quien está corrigiendo. Nada se pisa ni se borra.
export const CAMPOS_CONTACTO = Object.freeze([['nombre', 'Nombre', 120], ['telefono', 'Teléfono', 30]]);
export const nuevoPedido = pre => pre + '-' + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12));
const limpio = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const dig = v => String(v ?? '').replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
export const mismoDato = (campo, a, b) => campo === 'telefono' ? limpio(a) === limpio(b) || !!dig(a) && dig(a) === dig(b) : limpio(a) === limpio(b);
// Solo lo que cambió. Vacío no se manda: desde el CRM no se borran datos del cliente.
export function cambiosDe(visto, escrito) {
  const cambios = {};
  for (const [k, nombre] of CAMPOS_CONTACTO) {
    if (mismoDato(k, visto?.[k], escrito[k])) continue;
    if (!limpio(escrito[k])) return { error:'El campo «' + nombre + '» no se puede dejar vacío: desde aquí no se borran datos.' };
    cambios[k] = limpio(escrito[k]);
  }
  return { cambios };
}
// Conflicto: lo que la persona no tocó se queda como está ahora; solo se compara lo que sí escribió.
export const juntaConflicto = (antes, ahora, mio) => Object.fromEntries(CAMPOS_CONTACTO.map(([k]) => [k, mismoDato(k, antes?.[k], mio[k]) ? String(ahora?.[k] ?? '') : mio[k]]));
const sinRespuesta = r => !r || r.red || r.tiempo || r.incompleta || r.outcomeUnknown;
export function falloContacto(r) {
  if (sinRespuesta(r)) return 'No se recibió respuesta. Toque «Guardar» otra vez: el mismo cambio no se hace dos veces.';
  if (r.code === 'migration_in_progress' || [400, 503].includes(r.status) && !r.code) return 'Corregir clientes todavía no está activado en el servidor. No se cambió nada.';
  return String(r.error || '') || 'No se pudo guardar. No se cambió nada.';
}
export function createClienteContacto({ esc, llama, avisa, abreModal, cierraModal, alGuardar = () => {}, pedido = nuevoPedido }) {
  const cuerpo = (operacion, clienteId, extra) => ({ action:'crmClienteContacto', operacion, clienteId, ...extra });
  return async function abre(clienteId, nombre = '') {
    const m = abreModal('<div class="mtapa"><b>Corregir nombre o teléfono</b><button class="cerrarm" data-cerrar aria-label="Cerrar">×</button></div><div class="mcuerpo" data-cc-cuerpo aria-live="polite"><p class="cfgnota">Leyendo la ficha' + (nombre ? ' de ' + esc(nombre) : '') + '…</p></div>'
      + '<div class="mpatas"><button class="btn-linea" data-cerrar>Cancelar</button><button class="btn-solido" data-cc-guarda disabled>Guardar</button></div>');
    const caja = m.querySelector('[data-cc-cuerpo]'), guarda = m.querySelector('[data-cc-guarda]');
    const pide = async b => { try { return await llama(b); } catch { return null; } };
    let ficha = null, choque = null, llave = '', requestId = '', dudoso = null;   // dudoso: lo que se mandó sin que llegara respuesta
    const escrito = () => Object.fromEntries(CAMPOS_CONTACTO.map(([k]) => [k, caja.querySelector('[data-cc="' + k + '"]')?.value ?? '']));
    const dice = (texto, mal = true) => { const e = caja.querySelector('[data-cc-dice]'); if (e) { e.textContent = texto; e.className = mal ? 'cc-mal' : 'cfgnota'; } };
    function pinta(valores = ficha, pasa = ficha.pasa) {
      caja.innerHTML = (choque ? '<div class="cc-choque" role="alert"><b>Otra persona cambió esta ficha mientras usted la corregía.</b><p>Todavía no se guardó lo suyo. Compare y decida:</p><table><thead><tr><th></th><th>Ahora dice</th><th>Usted escribió</th></tr></thead><tbody>'
          + CAMPOS_CONTACTO.map(([k, n]) => '<tr' + (mismoDato(k, ficha[k], choque[k]) ? '' : ' class="dif"') + '><th>' + n + '</th><td>' + esc(ficha[k] || '—') + '</td><td>' + (mismoDato(k, ficha[k], choque[k]) ? '<small>sin diferencia</small>' : esc(choque[k] || '—')) + '</td></tr>').join('')
          + '</tbody></table><button type="button" class="btn-linea" data-cc-ahora>Dejar lo que dice ahora</button></div>' : '')
        + CAMPOS_CONTACTO.map(([k, n, max]) => '<div class="campo"><label for="cc-' + k + '">' + n + '</label><input id="cc-' + k + '" data-cc="' + k + '" maxlength="' + max + '" autocomplete="off"' + (k === 'telefono' ? ' type="tel" inputmode="tel"' : '') + ' value="' + esc(valores[k] || '') + '"></div>').join('')
        + '<p class="cfgnota">' + (pasa ? 'Al guardar cambia en el CRM y pasa a la Caja en su próxima sincronización.' : 'Al guardar cambia solo en el CRM: por ahora no pasa a la Caja.') + ' Queda anotado quién lo cambió y qué decía antes.</p><p data-cc-dice role="alert"></p>';
      guarda.textContent = choque ? 'Guardar lo mío' : 'Guardar'; guarda.disabled = false;
      const deja = caja.querySelector('[data-cc-ahora]'); if (deja) deja.onclick = () => { choque = null; pinta(); };
    }
    async function lee() {
      const r = await pide(cuerpo('ver', clienteId)); if (!caja.isConnected) return false;
      if (!r?.ok || !r.cliente?.version) { caja.innerHTML = '<p class="cc-mal" role="alert">' + esc(sinRespuesta(r) ? 'No se pudo leer la ficha. Cierre y vuelva a intentarlo.' : falloContacto(r)) + '</p>'; guarda.disabled = true; return false; }
      ficha = { ...r.cliente, pasa:r.pasaALaCaja === true }; return true;
    }
    guarda.onclick = async () => {
      if (!ficha || guarda.disabled) return;
      const mio = escrito(), { cambios, error } = cambiosDe(ficha, mio);
      if (error) return dice(error);
      if (!Object.keys(cambios).length) return dice('No hay nada que guardar: la ficha ya dice eso.', false);
      // El mismo cambio sobre la misma versión es el mismo pedido: reintentar tras un corte no lo repite.
      const nueva = JSON.stringify([ficha.version, cambios]); if (nueva !== llave) { llave = nueva; requestId = pedido('cc'); }
      guarda.disabled = true; dice('Guardando…', false);
      const r = await pide(cuerpo('corregir', clienteId, { versionVista:ficha.version, requestId, cambios }));
      if (r?.ok) { alGuardar(clienteId, r.cliente || {}, r); if (caja.isConnected) cierraModal(); return avisa(r.caja === 'sin_cambios' ? 'Sin cambios' : 'Ficha corregida', r.mensaje || ''); }
      if (!caja.isConnected) return avisa('No se confirmó el cambio', falloContacto(r));
      if (r?.code === 'contacto_version') {
        const antes = ficha; if (!await lee()) return;
        // Lo que cambió fue su propio guardado anterior, que sí llegó aunque la respuesta se perdió: no es otra persona.
        if (dudoso && CAMPOS_CONTACTO.every(([k]) => mismoDato(k, ficha[k], dudoso[k] ?? antes[k]))) { dudoso = null; choque = null; pinta(mio); return dice('Lo que guardó antes sí llegó. Toque «Guardar» para dejar lo que escribió ahora.', false); }
        choque = juntaConflicto(antes, ficha, mio); return pinta(choque);
      }
      if (sinRespuesta(r) || r.status >= 500) dudoso = cambios;
      guarda.disabled = false; dice(falloContacto(r));
    };
    if (await lee()) { pinta(); caja.querySelector('[data-cc]')?.focus(); }
  };
}
