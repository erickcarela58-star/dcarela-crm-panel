// El pago de cada cita y el conteo de sesiones. Datos inventados.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chipPago, sumaSinReserva, notaSinReserva, conConteo, listaSinConfirmar } from '../agenda-pagos.mjs';
const esc = v => String(v ?? '').replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));

test('la cita dice si está pagada, a medias o pendiente, y no inventa lo que falta', () => {
  assert.match(chipPago({ estado: 'pagada', total: 250000, abonado: 250000, debe: 0, folio: 7 }, esc), /chip agpago ok.*Cobrado RD\$2,500 de RD\$2,500 · Venta 7.*>Pagada</);
  assert.match(chipPago({ estado: 'parcial', total: 250000, abonado: 100000, debe: 150000 }, esc), /Falta RD\$1,500.*>Pago parcial</);
  assert.match(chipPago({ estado: 'pendiente', total: 250000, abonado: 0, debe: 250000 }, esc), />Pago pendiente</);
  assert.match(chipPago({ estado: 'sin_pago' }, esc), />Sin pago en Caja</);
  assert.match(chipPago({ estado: 'revisar' }, esc), />Revisar pago</);
  for (const nada of [undefined, null, {}, { estado: 'constructor' }]) assert.equal(chipPago(nada, esc), '');
});
test('las hechas suman las pagadas sin reserva una vez y avisan de las dudosas', () => {
  const meses = [{ clave: '2026-11', agendadas: 3, hechas: 2 }, { clave: '2026-12', agendadas: 1, hechas: 1 }];
  const con = sumaSinReserva(meses, { meses: { '2026-12': { sin_reserva: 4, sin_cliente: 1, revisar: 2 } } });
  assert.deepEqual(con.map(m => m.hechas), [2, 5]);
  assert.equal(meses[1].hechas, 1);
  assert.match(notaSinReserva(con), /Incluye 4 pagadas en la Caja sin reserva\. 3 más sin sumar/);
  assert.deepEqual(sumaSinReserva(meses, null).map(m => m.hechas), [2, 1]);
  assert.equal(notaSinReserva(sumaSinReserva(meses, null)), '');
});
test('las dos pantallas lo usan', () => {
  for (const f of ['v2.html', 'index.html']) {
    const t = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.match(t, /chipPago\(PAGOS_AG\?\.citas\?\.\[c\._id\], esc\)/);
    assert.match(t, /agCategoria \? null : PAGOS_AG/);
  }
});
test('los avisos no atribuyen la duda solo a las citas', () => {
  assert.match(chipPago({ estado: 'revisar' }, esc), /No se sabe qué cobro corresponde o cuánto falta/);
  assert.match(notaSinReserva([{ dudosas: 2 }]), /2 más sin sumar: hay que mirarlas en la Caja\./);
});

// El conteo unido que manda el servidor: agendadas, hechas sin agendar y sin confirmar.
const CONTEO = { desde: '2026-01', conteo: { '2026-12': { agendadas: 5, hechas: 4, hechas_sin_agendar: 1, sin_confirmar: 3 } } };
const LOCALES = [{ clave: '2025-12', agendadas: 2, hechas: 1 }, { clave: '2026-11', agendadas: 3, hechas: 2 }, { clave: '2026-12', agendadas: 9, hechas: 9 }];

test('manda el conteo del servidor; un mes sin movimiento es cero y uno sin leer no inventa', () => {
  const [viejo, vacio, lleno] = conConteo(LOCALES, CONTEO);
  assert.deepEqual([lleno.agendadas, lleno.hechas, lleno.sinAgendar, lleno.sinConfirmar], [5, 4, 1, 3]);
  assert.deepEqual([vacio.agendadas, vacio.hechas, vacio.sinAgendar, vacio.sinConfirmar], [0, 0, 0, 0]);
  assert.deepEqual([viejo.agendadas, viejo.hechas, viejo.sinAgendar, viejo.sinConfirmar], [2, 1, null, null]);
  assert.equal(LOCALES[2].hechas, 9);
});
test('la lista dice el motivo en palabras sencillas, deja abrir el chat de la cita y escapa todo', () => {
  const html = listaSinConfirmar([
    { tipo: 'cita', motivo: 'citas_sin_marcar', fecha: '2026-12-09', conversacion: 'a"><img>' },
    { tipo: 'venta', motivo: 'con_deuda', fecha: '2026-12-05', folio: '<b>7', sucursal: 'plaza-artesanal' },
    { tipo: 'venta', motivo: 'sin_cliente', fecha: '2026-12-04', folio: null, sucursal: 'dcarela' },
  ], esc, () => '<script>Ana');
  assert.doesNotMatch(html, /<img>|<b>7|<script>/);
  assert.match(html, /nadie marcó si se hizo/);
  assert.match(html, /falta por pagar/);
  assert.match(html, /Plaza/);
  assert.match(html, /sin número/);
  assert.equal(html.match(/data-agsin-chat/g).length, 1);
  assert.match(listaSinConfirmar([], esc, () => ''), /No queda nada por confirmar/);
});

// La gráfica tal como está en la pantalla, con datos inventados.
function grafica(archivo, { pagos, ilegible = false, categoria = '' }) {
  const t = readFileSync(new URL('../' + archivo, import.meta.url), 'utf8');
  const trozo = t.slice(t.indexOf('function graficaAgendaHtml()'), t.indexOf('function pintaAgendaCalendario('));
  const locales = () => [{ clave: '2026-12', nombre: 'dic', agendadas: 9, hechas: 9 }];
  return new Function('sumaSinReserva', 'notaSinReserva', 'conConteo', 'datosGraficaAgenda', 'esc', 'PAGOS_AG', 'CAJA_ILEGIBLE', 'agCategoria',
    'const CONVS=[],CONVS_OCULTAS=[],CONVS_REDES=[],CATEGORIAS=[],agPeriodo=6,agMes=new Date(2026,11,15),claveDiaAg=()=>"2026-12-15";' + trozo + 'return graficaAgendaHtml();')(
    sumaSinReserva, notaSinReserva, conConteo, locales, esc, pagos, ilegible, categoria);
}
test('las dos pantallas enseñan las tres cifras, avisan si la Caja falla y con servidor viejo se ven como antes', () => {
  for (const f of ['v2.html', 'index.html']) {
    const nuevo = grafica(f, { pagos: CONTEO });
    for (const texto of [/<b>5<\/b><small>Agendadas/, /<b>4<\/b><small>Hechas</, /<b>1<\/b><small>Hechas sin agendar/, /<b>3<\/b><small>Sin confirmar/, /data-agsin="2026-12"/])
      assert.match(nuevo, texto, f);
    const viejo = grafica(f, { pagos: { meses: { '2026-12': { sin_reserva: 2 } } } });
    assert.match(viejo, /<b>11<\/b><small>Hechas/, f);
    assert.doesNotMatch(viejo, /Sin confirmar|No se pudo leer la Caja/, f);
    const fallo = grafica(f, { pagos: null, ilegible: true });
    assert.match(fallo, /No se pudo leer la Caja: el conteo solo incluye la agenda/, f);
    assert.match(fallo, /<b>9<\/b><small>Hechas/, f);
    const porCategoria = grafica(f, { pagos: CONTEO, categoria: 'Boda' });
    assert.match(porCategoria, /no se puede filtrar/, f);
    assert.doesNotMatch(porCategoria, /data-agsin/, f);
    const t = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.match(t, /CAJA_ILEGIBLE = r\.pagos === null/, f);
    assert.match(t, /operation:'sin_confirmar'/, f);
  }
});

test('marcar o deshacer una sesión vuelve a pedir el conteo al momento', () => {
  for (const f of ['v2.html', 'index.html']) {
    const t = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    for (const [desde, hasta] of [['async function marcaSesionRealizada(', 'function ponSesion('], ['function ponSesion(', 'async function daPasoSesion(']])
      assert.match(t.slice(t.indexOf(desde), t.indexOf(hasta)), /void refrescaChoques\(\);/, f);
  }
});

test('las barras locales cuentan una hecha el día de su cita, igual que los cuadros', () => {
  const hecha = extra => ({ session_status: 'asistio', ...extra });
  for (const f of ['v2.html', 'index.html']) {
    const t = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    const trozo = (desde, hasta) => t.slice(t.indexOf(desde), t.indexOf(hasta));
    const datos = new Function("const ZONA_AG='America/Santo_Domingo',soloDiaAg=v=>/^\\d{4}-\\d{2}-\\d{2}$/.test(String(v||'').trim());"
      + trozo('function diaAg(', 'function horaAg(') + trozo('function datosGraficaAgenda(', 'function graficaAgendaHtml()') + 'return datosGraficaAgenda;')();
    const hechas = fichas => datos(fichas, new Date(2026, 11, 15), '', 3).map(m => m.hechas);
    assert.deepEqual(hechas([hecha({ scheduled_at: '2026-11-30T16:00:00Z', attended_at: '2026-12-01T16:00:00Z' })]), [0, 1, 0], f);
    assert.deepEqual(hechas([hecha({ tentative_date: '2026-11-30', attended_at: '2026-12-01T16:00:00Z' })]), [0, 1, 0], f);
    assert.deepEqual(hechas([hecha({ scheduled_at: '2026-12-20T16:00:00Z', attended_at: '2026-11-05T16:00:00Z' })]), [0, 1, 0], f);
    assert.deepEqual(hechas([hecha({ attended_at: '2026-12-01T16:00:00Z' })]), [0, 0, 1], f);
  }
});

test('una respuesta vieja del conteo no pisa a la nueva, y si la última falla no se queda sin datos', async () => {
  for (const f of ['v2.html', 'index.html']) {
    const t = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    const trozo = t.slice(t.indexOf('let CHOQUES_AG'), t.indexOf('// Lo que falta por confirmar de un mes'));
    const monta = () => {
      const pedidas = [];
      const panel = new Function('llama', 'choquesPorFicha', "const vistaActual='chats',sel=null;" + trozo
        + 'return { pide: refrescaChoques, pagos: () => PAGOS_AG };')(() => new Promise(r => pedidas.push(r)), () => new Map());
      return { ...panel, pedidas };
    };
    const buena = n => ({ ok: true, choques: [], pagos: { n } }), mala = { ok: false };
    // Cada caso: las respuestas en el orden en que llegan [petición, respuesta] y lo que debe quedar.
    for (const [llegan, queda] of [
      [[[1, buena(2)], [0, buena(1)]], 2],
      [[[0, buena(1)], [1, mala]], 1],
      [[[1, mala], [0, buena(1)]], 1],
    ]) {
      const p = monta(), hechas = [p.pide(), p.pide()];
      for (const [i, r] of llegan) { p.pedidas[i](r); await hechas[i]; }
      assert.deepEqual(p.pagos(), { n: queda }, f);
    }
    // La nueva trae lo mismo que ya está pintado: aun así, la anterior que llega tarde se descarta.
    const p = monta(), primera = p.pide();
    p.pedidas[0](buena(2)); await primera;
    const vieja = p.pide(), nueva = p.pide();
    p.pedidas[2](buena(2)); await nueva;
    p.pedidas[1](buena(1)); await vieja;
    assert.deepEqual(p.pagos(), { n: 2 }, f);
  }
});
