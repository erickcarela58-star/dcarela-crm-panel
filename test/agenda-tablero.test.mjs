// La Agenda que se arrastra: lo que se puede probar sin navegador. El arrastre completo se prueba con el banco (e2e/banco-agenda.cjs del servidor).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from '../agenda-tablero.mjs';

const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const FIRME = { session_status: 'confirmada', reservation_status: 'confirmado' };
const sesion = (id, iso, extra = {}) => { const c = { _id: id, n: 'Prueba ' + id, scheduled_at: iso, ...FIRME, ...extra }; return { tipo: 'sesion', c, iso, firme: !!c.scheduled_at, p: T.partes(iso) }; };
const datos = (filas, extra = {}) => ({ filas, hoy: '2026-12-25', ahoraMin: 600, duracion: 60, juntas: false, esc, nombre: f => f.c.n, nombreDe: c => c.n,
  dura: f => f.dura || 60, plaza: f => !!f.plaza, choque: () => false, pago: () => null, pasada: f => f.p.dia < '2026-12-25', ...extra });

test('el día y la hora son los de La Romana, y una fecha sin hora no inventa una', () => {
  assert.deepEqual(T.partes('2026-12-26T01:30:00.000Z'), { dia: '2026-12-25', min: 21 * 60 + 30 });
  assert.deepEqual(T.partes('2026-12-26'), { dia: '2026-12-26', min: null });
  assert.equal(T.partes('mañana'), null); assert.equal(T.partes(''), null);
  assert.equal(T.isoDe('2026-12-25', 21 * 60 + 30), '2026-12-26T01:30:00.000Z');
  assert.equal(T.localDe('2026-12-25', 570), '2026-12-25T09:30');
  assert.equal(T.lunesDe('2026-12-27'), '2026-12-21'); assert.equal(T.lunesDe('2026-12-21'), '2026-12-21');
  assert.equal(T.tituloDe('sem', '2026-12-31', '2026-12-28'), '28 de diciembre al 3 de enero');
  // Un sábado se ven los siete días que vienen, no los que ya pasaron; hacia atrás, los siete anteriores.
  assert.equal(T.inicioDe('2026-12-26', '2026-12-26'), '2026-12-26'); assert.equal(T.inicioDe('2027-01-02', '2026-12-26'), '2027-01-02'); assert.equal(T.inicioDe('2026-12-25', '2026-12-26'), '2026-12-19'); assert.equal(T.tituloDe('cal', '2026-12-31'), 'Diciembre 2026');
  assert.equal(T.horaTexto(0), '12:00 a. m.'); assert.equal(T.horaTexto(720), '12:00 p. m.');
});

test('mover cambia la fecha y nada más; quien no vino vuelve a tener cita', () => {
  const iso = '2026-12-28T14:00:00.000Z';
  assert.deepEqual(T.camposAlMover({ scheduled_at: 'x', ...FIRME }, iso), { scheduled_at: iso });
  assert.deepEqual(T.camposAlMover({ scheduled_at: 'x', session_status: 'por_confirmar' }, iso), { scheduled_at: iso }, 'moverla no la confirma');
  assert.deepEqual(T.camposAlMover({ tentative_date: 'x' }, iso), { tentative_date: iso });
  const noVino = { scheduled_at: '2026-12-20T10:00:00-04:00', session_status: 'no_asistio' }, campos = T.camposAlMover(noVino, iso);
  assert.deepEqual(campos, { scheduled_at: iso, session_status: 'confirmada', reservation_status: 'confirmado' });
  assert.deepEqual(T.camposDeAntes(noVino, campos), { scheduled_at: '2026-12-20T10:00:00-04:00', session_status: 'no_asistio', reservation_status: '' }, 'con el texto exacto de antes');
});

test('qué no se arrastra: lo hecho, lo cancelado, lo de Google y lo que programa el sistema', () => {
  assert.equal(T.porQueNo(sesion('a', '2026-12-26T14:00:00Z')), '');
  assert.equal(T.porQueNo({ tipo: 'recordatorio', c: {} }), '');
  for (const f of [{ tipo: 'google' }, { tipo: 'recordatorio', auto: {}, c: {} }, sesion('a', '2026-12-26T14:00:00Z', { session_status: 'asistio' }), sesion('a', '2026-12-26T14:00:00Z', { reservation_status: 'cancelado' })]) assert.ok(T.porQueNo(f));
});

test('las citas que se cruzan van lado a lado y las que no, a todo el ancho', () => {
  const r = Object.fromEntries(T.carriles([{ id: 'a', min: 600, dura: 60 }, { id: 'b', min: 630, dura: 60 }, { id: 'c', min: 660, dura: 30 }, { id: 'd', min: 720, dura: 60 }]).map(x => [x.id, [x.carril, x.de]]));
  assert.deepEqual(r, { a: [0, 2], b: [1, 2], c: [0, 2], d: [0, 1] });
  assert.deepEqual(T.carriles([]), []);
});

test('la rejilla cubre el horario del estudio y crece si hay una cita fuera; se suelta en punto o en y media', () => {
  const H = { lv: [480, 1140], sab: [480, 1080], dom: null };
  assert.deepEqual(T.franja(['2026-12-28'], [], H), [8, 19]);
  assert.deepEqual(T.franja(['2026-12-27'], [], H), [9, 17], 'un día cerrado también se dibuja');
  assert.deepEqual(T.franja(['2026-12-28'], [{ min: 390, dura: 60 }, { min: 1230, dura: 90 }], H), [6, 22]);
  assert.equal(T.minutoEn(T.ALTO_HORA * 2 + 5, [8, 19], 60), 600); assert.equal(T.minutoEn(T.ALTO_HORA * 2.6, [8, 19], 60), 630);
  assert.equal(T.minutoEn(-50, [8, 19], 60), 480); assert.equal(T.minutoEn(9999, [8, 19], 60), 1080);
});

test('al arrastrar se avisa del choque con una confirmada de la misma sucursal, no con una por confirmar ni consigo misma', () => {
  const ana = sesion('ana', '2026-12-28T14:00:00Z'), tina = sesion('tina', '2026-12-28T18:00:00Z', { session_status: 'por_confirmar' }), d = datos([ana, tina]);
  const en = (min, x = {}) => T.choca(d, { dia: '2026-12-28', min, dura: 60, clave: 'sesion:luis', plaza: false, ...x });
  assert.equal(en(630), ana); assert.equal(en(660), null, 'empieza cuando termina la otra'); assert.equal(en(840), null);
  assert.equal(en(630, { clave: 'sesion:ana' }), null); assert.equal(en(630, { plaza: true }), null);
  assert.equal(T.choca({ ...d, juntas: true }, { dia: '2026-12-28', min: 630, dura: 60, clave: 'x', plaza: true }), ana, 'si comparten estudio, sí');
});

test('la tira cuenta lo de hoy, lo que falta cobrar en la Caja y lo que pasó sin marcar', () => {
  const filas = [sesion('hoy1', '2026-12-25T13:00:00Z'), sesion('hoy2', '2026-12-25T19:00:00Z'), sesion('ayer', '2026-12-24T14:00:00Z'), sesion('hecha', '2026-12-23T14:00:00Z', { session_status: 'asistio' }),
    sesion('duda', '2026-12-27T14:00:00Z', { session_status: 'por_confirmar' }), sesion('fuera', '2026-12-25T15:00:00Z', { session_status: 'cancelada' })];
  const pagos = { citas: { hoy2: { debe: 250000 }, hecha: { debe: 100000 }, ayer: { debe: 0 } } }, r = T.resumen(filas, datos(filas, { pagos }));
  assert.deepEqual([r.hoy.length, r.proxima.c._id, r.debe, r.cobrar.length, r.confirmar.map(f => f.c._id), r.marcar.map(f => f.c._id)], [2, 'hoy2', 350000, 2, ['duda'], ['hoy1', 'ayer']]);
  const h = T.tiraHtml(filas, datos(filas, { pagos }));
  assert.match(h, /RD\$3,500<\/b><small>por cobrar en la Caja, de 2 citas/); assert.match(h, /Sigue Prueba hoy2, 3:00 p\. m\./);
  assert.match(T.tiraHtml(filas, datos(filas, { cajaIlegible: true })), /Caja sin leer/);
});

test('«Por agendar» enseña a quien va a reservar y no tiene fecha', () => {
  const ahora = Date.parse('2026-12-25T14:00:00Z'), c = (_id, x) => ({ _id, lifecycle_stage: 'pendiente_reserva', last_message_at: '2026-12-24T10:00:00Z', ...x });
  assert.deepEqual(T.porAgendar([c('a'), c('b', { lifecycle_stage: 'reservado', last_message_at: '2026-12-25T10:00:00Z' }), c('c', { scheduled_at: 'x' }), c('d', { tentative_date: 'x' }), c('e', { lifecycle_stage: 'interesado' }),
    c('f', { last_message_at: '2026-09-01T10:00:00Z' }), c('g', { session_status: 'cancelada' }), c('h', { merged_into: 'a' })], ahora).map(x => x._id), ['b', 'a']);
});

test('el aviso del cambio lo reconoce el servidor como aviso de esa cita y no de otra', () => {
  const t = T.textoCambio({ nombre: 'Ana María', dia: '2026-12-26', min: 600, combo: 'Ternura' });
  assert.equal(t, 'Hola Ana, su sesión quedó para el sábado, 26 de diciembre a las 10:00 a. m. (Ternura). Si necesita cambiarla, escríbanos por aquí.');
  assert.match(t, /\bsu sesi[oó]n qued[oó]/, 'AVISO_DE_CITA de booking-reminders.cjs'); assert.match(t, /26 de diciembre/); assert.match(t, /10:00 a/);
  assert.equal(T.textoCambio({ nombre: '809', dia: '2026-12-26', min: 600, firme: false }), 'Hola, anotamos su sesión para el sábado, 26 de diciembre a las 10:00 a. m. Le confirmamos en breve.');
});

test('nada de lo escrito por un cliente entra como código en la página', () => {
  const f = sesion('x', '2026-12-28T14:00:00Z', { n: '<img src=x>', interested_category: '"><b>' }), d = datos([f]);
  for (const h of [T.semanaHtml('2026-12-28', d), T.diaHtml('2026-12-28', d), T.delDiaHtml('2026-12-28', d), T.bandejaHtml([f.c], d)]) { assert.doesNotMatch(h, /<img/); assert.match(h, /&lt;img src=x&gt;/); }
});

test('el mes trae semanas enteras desde el lunes, cada día es un sitio donde soltar y lo que ya se hizo no se arrastra', () => {
  const d = datos([sesion('a', '2026-12-26T14:00:00Z'), sesion('b', '2026-12-23T14:00:00Z', { session_status: 'asistio' })]), h = T.mesHtml('2026-12-25', d);
  const dias = [...h.matchAll(/data-suelta-dia="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual([dias.length, dias[0], dias.at(-1)], [35, '2026-11-30', '2027-01-03']);
  assert.match(T.delDiaHtml('2026-12-26', d), /data-cita="sesion:a" data-mueve/); assert.doesNotMatch(T.delDiaHtml('2026-12-23', d), /data-cita="sesion:b" data-mueve/);
  // En el mes, cada cita es un punto y nada más: el nombre está en la tarjeta del día.
  assert.equal([...h.matchAll(/class="at-puntos"/g)].length, 2); assert.doesNotMatch(h, /data-cita/);
});

test('las dos páginas cargan el tablero, y mover nunca avisa al cliente sin que se marque', () => {
  for (const nombre of ['v2.html', 'index.html']) {
    const html = fs.readFileSync(new URL('../' + nombre, import.meta.url), 'utf8');
    assert.match(html, /from '\.\/agenda-tablero\.mjs\?v=\d+'/); assert.match(html, /<link rel="stylesheet" href="\.\/agenda-tablero\.css\?v=\d+">/);
    const mover = html.slice(html.indexOf('function abreMoverSesion('), html.indexOf('async function deshaceMovida('));
    assert.match(mover, /id="mvAvisar"' \+ \(puede \? '' : ' disabled'\)/, 'sin marcar de entrada');
    assert.match(mover, /if \(texto\) await avisaOSalidas\(c, texto, \{ marcada:true/);
    assert.match(mover, /horas\.rechazada\(r, guarda\)/, 'el servidor decide si la hora está libre');
    assert.match(mover, /guardaCamposAgenda\(c, campos, forzar, vista\)/); assert.match(mover, /p\.min == null \? p\.dia \+ 'T10:00'/, 'una fecha sin hora no cae en el día anterior');
    assert.deepEqual(T.citaVista({ scheduled_at: '', tentative_date: '2026-12-30' }), { scheduled_at: null, tentative_date: '2026-12-30' });
  }
});
