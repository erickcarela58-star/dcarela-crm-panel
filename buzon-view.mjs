// El buzón flotante: qué chats esperan algo y por qué. Cada chat sale una sola vez, con todos sus motivos.
// Solo mira lo que el panel ya tiene cargado; las reglas de cada motivo son las de la página.
const DIA = 86400000;
const PERSONA_DIAS = 14, SESION_DIAS = 30, SEGUIMIENTO_DIAS = 30;
const ORDEN = ['persona', 'contestar', 'leer', 'seguimiento', 'sesion', 'entrega', 'aviso'];
const ms = v => Date.parse(String(v || ''));

export function pendientesDelBuzon(convs, { ahora = Date.now(), avisos = new Map(), ignorada, sinContestar, porConfirmar, vencida }) {
  const porChat = new Map(), sueltos = [];
  for (const [clave, a] of avisos) {
    const id = a.conv && (a.conv.id || a.conv._id);
    if (id) porChat.set(id, a);
    else sueltos.push({ id: clave, clave, c: null, nombre: a.nombre, detalle: a.detalle || a.titulo || '', cuando: a.cuando, razones: [{ tipo: 'aviso', texto: a.titulo || 'Aviso' }] });
  }
  const finDeHoy = new Date(ahora).setHours(23, 59, 59, 999), filas = [];
  for (const c of convs || []) {
    if (ignorada(c)) continue;
    const id = c.id || c._id, aviso = porChat.get(id), ultimo = ms(c.last_message_at);
    const atendida = ms(c.cola_omitida_at) >= (ultimo || 0);
    const pedida = ms(c.human_handoff_requested_at) || ultimo, contestar = sinContestar(c), sigue = ms(c.follow_up_at), cita = ms(c.scheduled_at);
    const razones = [];
    if (!atendida && c.human_handoff_required && ahora - pedida <= PERSONA_DIAS * DIA) razones.push({ tipo: 'persona', texto: 'Pidió una persona' });
    if (contestar) razones.push({ tipo: 'contestar', texto: 'Sin contestar' });
    else if (!atendida && Number(c.unread) > 0) razones.push({ tipo: 'leer', texto: 'Sin leer' });
    if (sigue <= finDeHoy && ahora - sigue <= SEGUIMIENTO_DIAS * DIA && !c.follow_up_sent_at) razones.push({ tipo: 'seguimiento', texto: sigue < ahora ? 'Seguimiento vencido' : 'Seguimiento de hoy' });
    if (porConfirmar(c) && ahora - cita <= SESION_DIAS * DIA) razones.push({ tipo: 'sesion', texto: 'Sesión sin marcar' });
    if (vencida(c)) razones.push({ tipo: 'entrega', texto: 'Entrega vencida' });
    if (aviso && !razones.some(r => r.tipo === 'persona') && !atendida) razones.push({ tipo: 'aviso', texto: aviso.titulo || 'Aviso' });
    if (!razones.length) continue;
    const primera = razones[0].tipo;
    filas.push({ id, clave: 'c:' + id, c, razones, detalle: aviso?.detalle || [c.human_handoff_required && c.human_handoff_reason, c.last_message_preview].filter(Boolean).join(' · ').slice(0, 220),
      cuando: primera === 'seguimiento' ? sigue : primera === 'sesion' || primera === 'entrega' ? cita || ultimo : ultimo });
  }
  const peso = x => ORDEN.indexOf(x.razones[0].tipo);
  return [...filas, ...sueltos].sort((a, b) => peso(a) - peso(b) || (b.cuando || 0) - (a.cuando || 0));
}
