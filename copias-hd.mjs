// WhatsApp manda un video o una foto en HD como dos mensajes: el normal y su copia mejor. En el hilo se enseña uno solo.
// No se borra nada, y solo se junta lo que el propio WhatsApp marcó como copia: dos videos parecidos siguen siendo dos.
const tieneArchivo = m => !!(m.media_id || m.media_url);
const eliminado = m => !!(m.metadata?.deleted || m.metadata?.deleted_at);

export function sinCopias(mensajes){
  const porWamid = new Map(mensajes.filter(m => m.wamid).map(m => [m.wamid, m])), sobran = new Set();
  for (const m of mensajes) {
    const copia = m.metadata?.copia_de, normal = copia?.wamid && porWamid.get(copia.wamid);
    if (!normal || normal === m || normal.direction !== m.direction || normal.msg_type !== m.msg_type || normal.conversation_id !== m.conversation_id) continue;
    if (eliminado(m) || eliminado(normal)) continue;
    // La mejor, solo si su archivo ya está; si no, la normal.
    sobran.add(copia.hd && tieneArchivo(m) ? normal : m);
  }
  return sobran.size ? mensajes.filter(m => !sobran.has(m)) : mensajes;
}
