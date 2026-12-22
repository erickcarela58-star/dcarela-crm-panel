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
