// El trabajo del asistente a la vista (v557): qué hace ahora y cuánto lleva, la lista del plan y los pasos de cada subagente.
// Solo arma el HTML. El tiempo que corre no va en el texto: sale vacío con data-asi-desde y lo llena asistente-view, para no repintar cada segundo.
const MAX_PASOS = 120, MAX_PLAN = 12, SEG = 1000, MIN = 60, HORA = 3600;
const trazo = d => '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
const MARCA = Object.freeze({ listo:trazo('<path d="M3.500 8.500l3 3 6-7"/>'), fallido:trazo('<path d="M4.500 4.500l7 7m0-7l-7 7"/>'), trabajando:'<i class="asi-punto" aria-hidden="true"></i>', cortado:trazo('<path d="M4 8h8"/>'), pendiente:'' });
const DICE_PASO = Object.freeze({ listo:'hecho', fallido:'no se pudo', trabajando:'en curso', cortado:'sin terminar' });
const DICE_TAREA = Object.freeze({ listo:'hecho', trabajando:'en curso', pendiente:'pendiente', cortado:'sin terminar' });
const FLECHA = '<svg class="asi-flecha" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.500L10.500 8 6 12.500"/></svg>';

const lista = (v, tope) => (Array.isArray(v) ? v : []).filter(x => x && typeof x === 'object').slice(0, tope);
// Los pasos traen milisegundos; los turnos, la fecha escrita. Lo que no sea una fecha no cuenta.
export const enMs = v => typeof v === 'number' ? v : v ? Date.parse(v) : NaN;

export function duracion(ms) {
  if (!Number.isFinite(ms)) return '';
  const s = Math.floor(ms / SEG);
  if (s < 1) return 'menos de 1 s';
  if (s < MIN) return s + ' s';
  return s < HORA ? Math.floor(s / MIN) + ' min ' + s % MIN + ' s' : Math.floor(s / HORA) + ' h ' + Math.floor(s % HORA / MIN) + ' min';
}
// El reloj de esta computadora puede ir detrás del servidor: nunca se enseña un tiempo negativo.
export const textoReloj = (desde, ahora) => ahora - desde < SEG ? '0 s' : duracion(ahora - desde);
const reloj = desde => Number.isFinite(desde) ? '<time class="asi-tiempo" data-asi-desde="' + desde + '" aria-hidden="true"></time>' : '';

function normaliza(turno, datos, vivo) {
  const de = vivo ? datos : turno, cierra = estado => vivo || estado !== 'trabajando' ? estado : 'cortado';
  return {
    plan: lista(de.plan, MAX_PLAN).map(t => ({ texto:String(t.texto || ''), estado:cierra(['listo', 'trabajando'].includes(t.estado) ? t.estado : 'pendiente') })),
    pasos: lista(de.actividad, MAX_PASOS).map(a => {
      const estado = cierra(['trabajando', 'fallido'].includes(a.estado) ? a.estado : 'listo');
      return { quien:String(a.quien || a.agente || 'Asistente'), texto:String(a.texto || ''), detalle:String(a.detalle || ''), estado, inicio:enMs(a.inicio), fin:enMs(a.fin) };
    }),
  };
}
function pintaPlan(plan, vivo, esc) {
  if (!plan.length) return '';
  const hechas = plan.filter(t => t.estado === 'listo').length;
  return '<p class="asi-parte"><b>Plan</b><span>' + hechas + ' de ' + plan.length + '</span></p><ul class="asi-plan">' + plan.map(t => {
    const dice = !vivo && t.estado === 'pendiente' ? 'sin hacer' : DICE_TAREA[t.estado];
    return '<li class="asi-tarea ' + t.estado + '"><span class="asi-caja">' + MARCA[t.estado] + '</span><span>' + esc(t.texto) + '</span><span class="crm-solo-lector">, ' + dice + '</span></li>';
  }).join('') + '</ul>';
}
function pintaPaso(p, esc) {
  const texto = p.texto || (p.estado === 'trabajando' ? 'Revisando su parte' : 'Revisó su parte');
  // «Hecho» y «en curso» ya se ven en la marca y el tiempo; lo que salió mal se dice siempre a la vista.
  const seVe = p.estado === 'cortado' || p.estado === 'fallido' && !p.detalle;
  return '<li class="asi-paso ' + p.estado + '"><span class="asi-marca">' + MARCA[p.estado] + '</span><span class="asi-que"><span>' + esc(texto) + '</span>' + (p.detalle ? '<small>' + esc(p.detalle) + '</small>' : '')
    + (seVe ? '<small>' + DICE_PASO[p.estado] + '</small>' : '<span class="crm-solo-lector">, ' + DICE_PASO[p.estado] + '</span>') + '</span>'
    + (p.estado === 'trabajando' ? reloj(p.inicio) : Number.isFinite(p.fin - p.inicio) ? '<span class="asi-tiempo">' + duracion(p.fin - p.inicio) + '</span>' : '') + '</li>';
}
function pintaPasos(pasos, esc) {
  const grupos = new Map();
  for (const p of pasos) grupos.set(p.quien, [...(grupos.get(p.quien) || []), p]);
  return [...grupos].map(([quien, suyos]) => '<p class="asi-parte"><b>' + esc(quien) + '</b></p><ol class="asi-pasos">' + suyos.map(p => pintaPaso(p, esc)).join('') + '</ol>').join('');
}
function queHace({ plan, pasos }) {
  const ahora = pasos.filter(p => p.estado === 'trabajando' && p.texto).at(-1) || plan.find(t => t.estado === 'trabajando' && t.texto);
  return ahora?.texto || (pasos.some(p => p.estado === 'trabajando') ? 'Revisando el CRM' : 'Pensando');
}
function resumen(turno, pasos) {
  const tardo = duracion(enMs(turno.fin) - enMs(turno.inicio)), n = pasos.length || Number(turno.pasos) || 0;
  const cuantos = n ? n + (n === 1 ? ' paso' : ' pasos') : '';
  if (!tardo) return cuantos;
  return (turno.estado === 'fallido' ? 'Se detuvo tras ' : 'Trabajó ') + tardo + (cuantos ? ' · ' + cuantos : '');
}
/* Una línea que se despliega: en curso, qué hace ahora y el tiempo corriendo; terminado, «Trabajó 42 s · 9 pasos». */
export function pintaProceso(turno, datos, { vivo, abierto }, esc) {
  const partes = normaliza(turno, datos, vivo), hay = partes.plan.length + partes.pasos.length > 0, id = 'asi-proceso-' + String(turno.id).replace(/[^\w-]/g, '');
  const linea = vivo ? '<i class="asi-late" aria-hidden="true"></i><span class="asi-ahora">' + esc(queHace(partes)) + '</span>' + reloj(enMs(turno.inicio)) : '<span class="asi-ahora">' + esc(resumen(turno, partes.pasos)) + '</span>';
  if (!hay) return vivo || resumen(turno, []) ? '<p class="asi-linea">' + linea + '</p>' : '';
  return '<button type="button" class="asi-linea" data-asi-abre="' + esc(turno.id) + '" aria-expanded="' + !!abierto + '" aria-controls="' + id + '">' + linea + FLECHA + '</button>'
    + '<div class="asi-detalle" id="' + id + '"' + (abierto ? '' : ' hidden') + '>' + pintaPlan(partes.plan, vivo, esc) + pintaPasos(partes.pasos, esc) + '</div>';
}
