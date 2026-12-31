// La cadena de la sesión: qué se pregunta, en qué grupo de «Hoy» cae y qué pasa si el servidor aún no la conoce. Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { leeEntrega, pasoDelChat, preguntaDe, sesionesPorCerrar, entregaVencida, desconocePasos, esPasoConfirmado, textoSaldo, nombrePaso } from '../sesion-pasos-view.mjs';
import { chipPago } from '../agenda-pagos.mjs';
import { estadoCita } from '../panel-vistas.mjs';
import { pendientesDelBuzon } from '../buzon-view.mjs';

const lee = nombre => readFileSync(new URL('../' + nombre, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const html = lee('index.html');
const AHORA = Date.parse('2026-12-22T15:00:00-04:00');
const hace = dias => new Date(AHORA - dias * 86400000).toISOString();
const chat = extra => ({ id: 'c' + Math.random(), session_status: 'asistio', attended_at: hace(1), scheduled_at: hace(1), ...extra });
const paso = c => pasoDelChat(c, { ahora: AHORA });

function fn(nombre) {
  const i = html.search(new RegExp('^(async )?function ' + nombre + '\\(', 'm'));
  assert.ok(i >= 0, 'no existe ' + nombre);
  const una = html.slice(i, html.indexOf('\n', i));
  return /\}\s*$/.test(una) && !/\{\s*$/.test(una) ? una : html.slice(i, html.indexOf('\n}\n', i) + 3);
}

test('se pregunta una sola cosa y en orden', () => {
  assert.equal(paso(chat({ session_status: 'confirmada' })), 'realizada');
  assert.equal(paso(chat({ session_status: 'confirmada', scheduled_at: hace(-2) })), null, 'la cita todavía no llega');
  for (const p of ['elegidas', 'editadas', 'digitales', 'produccion', 'entregado', 'resena', 'permiso'])
    assert.equal(paso(chat({ entrega: { paso_siguiente: p } })), p);
  assert.equal(paso(chat({ entrega: { paso_siguiente: 'fin' } })), null);
  assert.equal(paso(chat({})), 'abrir', 'realizada pero sin entrega abierta');
  assert.equal(paso(chat({ attended_at: hace(90), scheduled_at: hace(90) })), null, 'las viejas no se persiguen');
  assert.equal(paso(chat({ session_status: 'no_asistio' })), null);
  assert.equal(paso(chat({ session_status: 'cancelada' })), null);
  assert.equal(paso(null), null);
});

test('una reservación nueva ya pasada manda sobre la entrega anterior', () => {
  assert.equal(paso(chat({ session_status: 'confirmada', entrega: { paso_siguiente: 'resena' } })), 'realizada');
});

test('lee los nombres que la entrega ya tenía', () => {
  const e = leeEntrega({ estado: 'en_produccion', digitales_entregadas_at: hace(2), requiere_produccion: true });
  assert.equal(e.digitales_at, hace(2)); assert.equal(e.lleva_impresos, true); assert.equal(e.paso, 'produccion');
  assert.equal(leeEntrega({ estado: 'digitales_pendientes' }).paso, 'elegidas');
  assert.equal(leeEntrega({ estado: 'digitales_pendientes', elegidas_at: hace(1) }).paso, 'editadas');
  assert.equal(leeEntrega({ estado: 'digitales_pendientes', elegidas_at: hace(1), editadas_at: hace(1) }).paso, 'digitales');
  assert.equal(leeEntrega({ estado: 'listo' }).paso, 'entregado');
  assert.equal(leeEntrega({ estado: 'entregado' }).paso, 'fin');
  assert.equal(leeEntrega({ estado: 'listo', paso_siguiente: 'permiso' }).paso, 'permiso', 'manda el servidor');
  assert.equal(leeEntrega(null), null); assert.equal(leeEntrega({ algo: 1 }), null);
});

test('cada pregunta tiene dos botones', () => {
  for (const p of ['realizada', 'abrir', 'elegidas', 'editadas', 'digitales', 'produccion', 'entregado', 'resena', 'permiso']) {
    const q = preguntaDe(p);
    assert.equal(q.botones.length, 2, p); assert.ok(q.texto.endsWith('?'), p);
  }
  assert.deepEqual(preguntaDe('realizada').botones.map(b => b.paso), ['realizada', 'no_vino']);
  assert.deepEqual(preguntaDe('elegidas').botones.map(b => [b.paso, b.valor]), [['elegidas', undefined], ['elegidas', 'saltar']]);
  assert.deepEqual(preguntaDe('resena').botones.map(b => b.valor), ['pedida', 'dejo']);
  assert.equal(preguntaDe('fin'), null);
});

test('el plazo de las digitales vence a los 3 días', () => {
  assert.equal(entregaVencida(chat({ entrega: { paso_siguiente: 'digitales', vence_digitales_at: hace(1) } }), AHORA), true);
  assert.equal(entregaVencida(chat({ entrega: { paso_siguiente: 'editadas', realizada_at: hace(2) } }), AHORA), false);
  assert.equal(entregaVencida(chat({ entrega: { paso_siguiente: 'editadas', realizada_at: hace(4) } }), AHORA), true);
  assert.equal(entregaVencida(chat({ entrega: { paso_siguiente: 'resena', realizada_at: hace(40) } }), AHORA), false);
});

test('en «Hoy» cada ficha cae en un solo grupo y las canceladas no salen', () => {
  const convs = [
    chat({ id: 'a', session_status: 'confirmada' }), chat({ id: 'b', entrega: { paso_siguiente: 'elegidas' } }),
    chat({ id: 'c', entrega: { paso_siguiente: 'editadas' } }), chat({ id: 'd', entrega: { paso_siguiente: 'digitales', vence_digitales_at: hace(1) } }),
    chat({ id: 'e', entrega: { paso_siguiente: 'produccion', lleva_impresos: true } }), chat({ id: 'f', entrega: { paso_siguiente: 'entregado' }, caja_sucursal: 'plaza-artesanal' }),
    chat({ id: 'g', entrega: { paso_siguiente: 'permiso' } }), chat({ id: 'h' }), chat({ id: 'i', session_status: 'cancelada' }),
    chat({ id: 'j', session_status: 'no_asistio' }), chat({ id: 'k', entrega: { paso_siguiente: 'fin' } }), chat({ id: 'l', session_status: 'confirmada', scheduled_at: hace(-1) }),
  ];
  const { total, grupos } = sesionesPorCerrar(convs, { ahora: AHORA });
  assert.deepEqual(grupos.map(g => [g.id, g.items.map(x => x.id)]), [
    ['sin_marcar', ['a']], ['seguir', ['h']], ['elegir', ['b']], ['editar', ['c']], ['enviar', ['d']], ['entregar', ['e', 'f']], ['cierre', ['g']]]);
  assert.equal(total, 8);
  assert.equal(grupos.find(g => g.id === 'enviar').items[0].vencida, true);
  assert.equal(grupos.find(g => g.id === 'entregar').items[1].plaza, true);
  const sin = sesionesPorCerrar(convs, { ahora: AHORA, conPasos: false });
  assert.deepEqual(sin.grupos.map(g => g.id), ['sin_marcar'], 'sin servidor nuevo solo se pide marcar lo que ya se puede');
  assert.deepEqual(sesionesPorCerrar(convs, { ahora: AHORA, sucursal: 'plaza' }).grupos.map(g => g.id), ['entregar']);
});

test('reconoce al servidor que aún no tiene los pasos, sin confundirlo con uno apagado', () => {
  assert.equal(desconocePasos({ ok: false, status: 503, code: 'migration_in_progress' }), true);
  assert.equal(desconocePasos({ ok: false, status: 404, error: 'not_found' }), true);
  assert.equal(desconocePasos({ ok: false, status: 400, error: 'Acción de chat no admitida.' }), true);
  assert.equal(desconocePasos({ ok: false, status: 501, error: 'accion no migrada', code: 'action_not_migrated' }), true, 'la entrada ya lo deja pasar y el servidor sigue siendo el de antes');
  assert.equal(desconocePasos({ ok: false, status: 503, code: 'local_server_unavailable' }), false);
  assert.equal(desconocePasos({ ok: false, status: 404, error: 'Conversación no encontrada.' }), false);
  assert.equal(desconocePasos({ ok: false, status: 409, error: 'Ese paso no toca todavía.' }), false);
  assert.equal(desconocePasos({ ok: false, red: true }), false);
  assert.equal(desconocePasos({ ok: true }), false);
});

test('solo da por guardado lo que el servidor devuelve', () => {
  assert.equal(esPasoConfirmado('elegidas', { ok: true, entrega: { paso_siguiente: 'editadas' } }), true);
  assert.equal(esPasoConfirmado('elegidas', { ok: true }), false);
  assert.equal(esPasoConfirmado('no_vino', { ok: true, session_status: 'no_asistio' }), true);
  assert.equal(esPasoConfirmado('no_vino', { ok: true, session_status: 'confirmada' }), false);
  assert.equal(esPasoConfirmado('deshacer', { ok: true, entrega: null, session_status: 'confirmada' }), true);
  assert.equal(esPasoConfirmado('elegidas', null), false);
});

test('el saldo se dice en claro', () => {
  assert.match(textoSaldo({ estado: 'debe', centavos: 125050, at: hace(0) }), /debe RD\$1,250\.50/);
  assert.match(textoSaldo({ estado: 'saldado', centavos: 0 }), /saldado/);
  assert.match(textoSaldo({ estado: 'no_aparece', centavos: null }), /no aparece/i);
});

/* ---- En la página ------------------------------------------------------- */
function pagina(respuestas, extra = {}) {
  const pedidos = [], avisos = [];
  const c = chat({ id: 'chat-ficticio', session_status: 'confirmada', ...extra });
  const nada = () => {};
  const ctx = vm.createContext({
    SESION_PASOS: { abierto: null, ocupados: new Set(), hechos: new Map(), aplazado: '' }, sel: c, vistaActual: 'conversations', desconocePasos, esPasoConfirmado, textoSaldo, nombrePaso,
    llama: async p => { pedidos.push(JSON.parse(JSON.stringify(p))); return respuestas.shift(); },
    avisa: (t, d) => avisos.push([t, d]), nombreDe: () => 'Cliente Ficticio', buscaConv: () => c, confirmaAqui: async () => ctx.confirma, confirma: true,
    pidePermiso: async () => ({ publicar: true, menor: false, tutor: false }), marcaSesionRealizada: async () => pedidos.push('confirmSessionCompleted'),
    pintaFlujoChat: nada, repintaFicha: nada, pintaChats: nada, pintaCuentas: nada, pintaHoy: nada, pintaAgenda: nada, $: () => null,
  });
  vm.runInContext([fn('repintaSesion'), fn('ponSesion'), fn('daPasoSesion'), fn('deshacePasoSesion')].join('\n'), ctx);
  return { ctx, c, pedidos, avisos };
}

test('«No vino» usa la acción nueva y, si el servidor no la conoce, la de siempre', async () => {
  const p = pagina([{ ok: false, status: 503, code: 'migration_in_progress' }, { ok: true, updated: ['session_status'] }]);
  await p.ctx.daPasoSesion(p.c, 'no_vino');
  assert.deepEqual(p.pedidos, [{ action: 'sesionPaso', conversation_id: 'chat-ficticio', paso: 'no_vino' },
    { action: 'updateLead', conversation_id: 'chat-ficticio', fields: { session_status: 'no_asistio' } }]);
  assert.equal(p.c.session_status, 'no_asistio');
  assert.equal(p.ctx.SESION_PASOS.abierto, false);
  p.ctx.llama = async x => { p.pedidos.push(x); return { ok: true, updated: ['session_status'] }; };
  await p.ctx.deshacePasoSesion(p.c);
  assert.equal(p.pedidos.at(-1).fields.session_status, 'confirmada', 'deshacer devuelve el estado de antes');
  assert.equal(p.c.session_status, 'confirmada');
});

test('con la entrada nueva y el servidor de antes, «No vino» también se guarda y se deshace', async () => {
  const p = pagina([{ ok: false, status: 501, error: 'accion no migrada', code: 'action_not_migrated' }, { ok: true, updated: ['session_status'] }, { ok: true, updated: ['session_status'] }], { session_status: 'agendada' });
  await p.ctx.daPasoSesion(p.c, 'no_vino');
  assert.equal(p.c.session_status, 'no_asistio');
  await p.ctx.deshacePasoSesion(p.c);
  // «agendada» viene de fichas importadas: updateLead no la admite y contestaría 400.
  assert.equal(p.pedidos.at(-1).fields.session_status, 'confirmada');
  assert.equal(p.c.session_status, 'confirmada');
});

test('marcar la sesión realizada olvida el «No vino» de antes: «Deshacer» ya no la borra', async () => {
  const p = pagina([]);
  p.ctx.SESION_PASOS.hechos.set('chat-ficticio', { paso: 'no_vino', previo: 'confirmada' });
  p.ctx.llama = async () => ({ ok: true, session_status: 'asistio', lifecycle_stage: 'cliente', attended_at: hace(0) });
  vm.runInContext(fn('marcaSesionRealizada'), p.ctx);
  await p.ctx.marcaSesionRealizada(p.c, {});
  assert.equal(p.c.session_status, 'asistio');
  assert.equal(p.ctx.SESION_PASOS.hechos.size, 0);
});

test('un paso que el servidor no conoce no se finge guardado', async () => {
  const entrega = { paso_siguiente: 'elegidas' };
  const p = pagina([{ ok: false, status: 404, error: 'not_found' }], { session_status: 'asistio', entrega });
  await p.ctx.daPasoSesion(p.c, 'elegidas');
  assert.deepEqual(p.c.entrega, entrega);
  assert.equal(p.ctx.SESION_PASOS.abierto, false);
  assert.match(p.avisos[0].join(' '), /todavía no está abierto/i);
});

test('un fallo de red no cierra los pasos ni cambia la ficha', async () => {
  const p = pagina([{ ok: false, status: 503, code: 'local_server_unavailable', error: 'apagado' }], { session_status: 'asistio', entrega: { paso_siguiente: 'elegidas' } });
  await p.ctx.daPasoSesion(p.c, 'elegidas');
  assert.equal(p.ctx.SESION_PASOS.abierto, null);
  assert.equal(p.c.entrega.paso_siguiente, 'elegidas');
});

test('«Sesión realizada» sigue por su acción de siempre', async () => {
  const p = pagina([]);
  await p.ctx.daPasoSesion(p.c, 'realizada');
  assert.deepEqual(p.pedidos, ['confirmSessionCompleted']);
});

test('«Sesión realizada» desde la lista, sin chat abierto (teléfono): confirma, envía una sola vez y quita el renglón', async () => {
  const p = pagina([], { scheduled_at: hace(2) });
  const filas = () => pendientesDelBuzon([p.c], { ahora: AHORA, porConfirmar: c => c.session_status !== 'asistio', vencida: () => false, ignorada: () => false });
  let lista = filas(), preguntas = 0, contesta;
  assert.equal(lista.length, 1);
  p.ctx.sel = null;
  p.ctx.confirmaAqui = async () => { preguntas++; return true; };
  p.ctx.llama = x => { p.pedidos.push(x.action); return new Promise(r => { contesta = r; }); };
  p.ctx.pintaAtencion = () => { lista = filas(); };
  vm.runInContext(fn('marcaSesionRealizada'), p.ctx);
  const boton = {}, primero = p.ctx.marcaSesionRealizada(p.c, boton);
  await p.ctx.marcaSesionRealizada(p.c, {});   // la lista se redibuja mientras contesta: botón nuevo y activo
  await new Promise(r => setImmediate(r));
  contesta({ ok: true, session_status: 'asistio', lifecycle_stage: 'cliente', attended_at: hace(0) });
  await primero;
  assert.equal(preguntas, 1);
  assert.deepEqual(p.pedidos, ['confirmSessionCompleted']);
  assert.deepEqual(lista, []);
});

test('si «Sesión realizada» falla o se cancela, el chat queda libre para reintentar', async () => {
  const p = pagina([]);
  p.ctx.llama = async x => { p.pedidos.push(x.action); throw new Error('sin red'); };
  vm.runInContext(fn('marcaSesionRealizada'), p.ctx);
  await p.ctx.marcaSesionRealizada(p.c, {});
  p.ctx.confirma = false;
  await p.ctx.marcaSesionRealizada(p.c, {});
  p.ctx.confirma = true;
  await p.ctx.marcaSesionRealizada(p.c, {});
  assert.deepEqual(p.pedidos, ['confirmSessionCompleted', 'confirmSessionCompleted']);
  assert.equal(p.ctx.SESION_PASOS.ocupados.size, 0);
});

test('entregar mira el saldo una vez y, si debe, pregunta antes de marcar', async () => {
  const debe = { ok: true, saldo: { estado: 'debe', centavos: 50000, at: hace(0) } };
  const hecho = { ok: true, entrega: { paso_siguiente: 'resena' }, session_status: 'asistio' };
  const no = pagina([debe], { session_status: 'asistio', entrega: { paso_siguiente: 'entregado' } });
  no.ctx.confirma = false;
  await no.ctx.daPasoSesion(no.c, 'entregado');
  assert.deepEqual(no.pedidos.map(x => x.paso), ['saldo']);
  const si = pagina([debe, hecho], { session_status: 'asistio', entrega: { paso_siguiente: 'entregado' } });
  await si.ctx.daPasoSesion(si.c, 'entregado');
  assert.deepEqual(si.pedidos.map(x => x.paso), ['saldo', 'entregado']);
  assert.equal(si.c.entrega.paso_siguiente, 'resena');
});

test('el permiso viaja con sus tres respuestas', async () => {
  const p = pagina([{ ok: true, entrega: { paso_siguiente: 'fin' }, session_status: 'asistio' }], { session_status: 'asistio', entrega: { paso_siguiente: 'permiso' } });
  await p.ctx.daPasoSesion(p.c, 'permiso', 'si');
  assert.deepEqual(p.pedidos[0].valor, { publicar: true, menor: false, tutor: false });
});

test('la bandeja pide «entrega» sin pasar el tope de 100 campos y guarda lo que confirma sesionPaso', () => {
  const campos = html.match(/const CAMPOS_CRM_WEB = \[([^\]]*)\];/)[1].split(',').map(x => x.replace(/'/g, ''));
  assert.ok(campos.includes('entrega'));
  assert.equal(new Set(campos).size, campos.length);
  assert.ok(campos.length <= 100, campos.length + ' campos');
  assert.match(html, /\['updateLead','mode','confirmSessionCompleted','sesionPaso'/);
  assert.match(html, /cuerpo\.action === 'confirmSessionCompleted' \|\| cuerpo\.action === 'sesionPaso'/);
  assert.match(html, /id="hoyCerrar"/);
  assert.match(html, /id:'novino', texto:'No vino'/);
});

/* ---- Hecha y con deuda: dos datos separados ----------------------------- */
const DEUDAS = [['parcial', 'Pago parcial', 100000, 150000, 'RD$1,500'], ['pendiente', 'Pago pendiente', 0, 250000, 'RD$2,500']];
test('la Agenda y la ficha enseñan a la vez que se hizo y lo que falta por pagar', () => {
  for (const archivo of ['index.html', 'v2.html']) {
    const t = lee(archivo);
    const trozo = nombre => { const i = t.indexOf('\nfunction ' + nombre + '('); return t.slice(i, t.indexOf('\n}\n', i) + 3); };
    for (const [estado, etiqueta, abonado, debe, falta] of DEUDAS) {
      const c = chat({ _id: 'f', id: 'f' });
      const ctx = vm.createContext({ PAGOS_AG: { citas: { f: { estado, total: 250000, abonado, debe } } }, chipPago, estadoCita, esc: v => String(v ?? ''),
        nombreDe: () => 'Cliente Ficticio', nombreCita: () => 'Cliente Ficticio', horaAg: () => '3:00', avisoDeCitaHtml: () => '', PLAZA_AG: new Set(),
        CHOQUES_FICHA: new Map(), chipChoque: () => '', posibleDuplicada: () => false, instanteRD: v => new Date(v), esCuando: () => 'el sábado', fechaCorta: () => '5 dic' });
      vm.runInContext(trozo('filaCita') + trozo('resumenTratoFicha'), ctx);
      const fila = ctx.filaCita({ c, iso: c.scheduled_at, firme: true, tipo: 'sesion' }), ficha = ctx.resumenTratoFicha(c);
      for (const [donde, html] of [['Agenda', fila], ['ficha', ficha]]) {
        const visible = html.replace(/<[^>]*>/g, ' ');
        for (const texto of ['Realizada', etiqueta, 'Falta ' + falta]) assert.ok(visible.includes(texto), archivo + ' ' + donde + ': ' + texto);
      }
    }
  }
});
test('marcar «Sesión realizada» no pregunta por el saldo', async () => {
  const p = pagina([]), preguntas = [];
  p.ctx.confirmaAqui = async texto => { preguntas.push(texto); return true; };
  p.ctx.llama = async x => { p.pedidos.push(x.action); return { ok: true, session_status: 'asistio', lifecycle_stage: 'cliente', attended_at: hace(0) }; };
  vm.runInContext(fn('marcaSesionRealizada'), p.ctx);
  await p.ctx.daPasoSesion(p.c, 'realizada');
  assert.deepEqual(p.pedidos, ['confirmSessionCompleted']);
  assert.equal(preguntas.length, 1);
  assert.doesNotMatch(preguntas[0], /saldo|debe|pag/i);
  assert.equal(p.c.session_status, 'asistio');
});

test('un saldo que la Caja no puede precisar no se muestra como «no aparece» ni como saldado', () => {
  const s = textoSaldo({ estado: 'no_aparece', centavos: null, por_confirmar: true });
  assert.equal(s, 'Saldo por confirmar en la Caja');
  assert.equal(textoSaldo({ estado: 'no_aparece' }), 'No aparece en la Caja');
});
