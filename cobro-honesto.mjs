// Cobro a mano: qué se le dice a la persona de cada envío. «Enviado» es que WhatsApp lo aceptó; nunca se afirma que llegó.
export function motivoSinCobro(conv, canal) {
  if (!conv) return 'sin chat en el CRM';
  if (conv.do_not_contact || conv.all_messages_opt_out_at) return 'pidió no recibir mensajes';
  return canal === 'whatsapp_qr' ? '' : 'solo tiene el número oficial: escríbale desde su chat';
}
export function resultadoCobro(r) {
  if (r?.ok && r.status === 'submitted') return { tipo:'enviado', clase:'ok', texto:'Enviado a WhatsApp. Falta que confirme la entrega.' };
  if (r?.ok && ['queued', 'sending'].includes(r.status)) return { tipo:'cola', clase:'medio', texto:'En cola: todavía no ha salido. No lo repita.' };
  if (r?.ok && ['expired', 'canceled'].includes(r.status)) return { tipo:'fallo', clase:'mal', texto:'No salió: venció o se canceló en la cola.' };
  if (r?.ok || !r || r.outcomeUnknown || r.red || r.tiempo) return { tipo:'duda', clase:'medio', texto:'Sin confirmar: mire el chat antes de repetirlo.' };
  return { tipo:'fallo', clase:'mal', texto:'No salió: ' + (r.error || 'el servidor no dijo por qué') };
}
export function resumenCobros(lista) {
  const n = t => lista.filter(x => x.tipo === t).length;
  const partes = [[n('enviado'), 'enviado a WhatsApp', 'enviados a WhatsApp'], [n('cola'), 'en cola', 'en cola'], [n('duda'), 'sin confirmar', 'sin confirmar'], [n('fallo'), 'no salió', 'no salieron']]
    .filter(([c]) => c).map(([c, uno, varios]) => c + ' ' + (c === 1 ? uno : varios));
  return ['Cobro: ' + (partes.join(' · ') || 'nada que enviar'), 'La entrega se ve en cada chat.'];
}
// De a uno y con pausa. Un fallo no corta a los demás ni se reintenta solo.
export async function enviaCobros({ ids, envia, pausa = 3500, espera = ms => new Promise(r => setTimeout(r, ms)), alEmpezar = () => {}, alTerminar = () => {} }) {
  const hechos = new Map();
  for (const [i, id] of [...new Set(ids)].entries()) {
    if (i) await espera(pausa);
    alEmpezar(id, i);
    let r; try { r = await envia(id); } catch { r = null; }
    const x = resultadoCobro(r); hechos.set(id, x); alTerminar(id, x);
  }
  return hechos;
}
export const totalCobro = filas => filas.reduce((s, r) => s + Math.max(0, Number(r.balance_centavos) || 0), 0);
// La pregunta de antes de mandar: a cuántos, cuánto suman y a quiénes.
export function preguntaCobro(filas, pesos, tope = 6) {
  const n = filas.length, a = n + (n === 1 ? ' cliente' : ' clientes');
  const nombres = filas.slice(0, tope).map(r => '• ' + (r.name || 'Cliente') + ' — ' + pesos(r.balance_centavos));
  if (n > tope) nombres.push('• y ' + (n - tope) + ' más');
  return { texto: 'Va a escribirle por WhatsApp a ' + a + '.\nTotal por cobrar: ' + pesos(totalCobro(filas)) + '\n\n' + nombres.join('\n') + '\n\nSale de a uno y no se puede deshacer.', si: 'Sí, enviar a ' + a };
}
