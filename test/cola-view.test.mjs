// Cola de seguimiento del servidor, en SOMBRA: el panel la muestra y no envía nada. Todos los datos son inventados.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createColaView, pintaResumen, pintaVigilancia, pintaSombra } from '../cola-view.mjs';
import { pintaSeguimiento } from '../bot-view.mjs';

const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const AHORA = Date.parse('2026-12-07T15:00:00Z');   // 11:00 a. m. en RD
const hace = h => new Date(AHORA - h * 3600000).toISOString();
const MALO = '<img src=x onerror=alert(1)>';
const bandeja = (hoy, semana, antes) => ({ total: hoy + semana + antes, hoy, semana, antes });

const resumen = (extra = {}) => ({
  ok: true, sombra: true, calculado_at: hace(0), relleno: { completo: true, hechas: 40, total: 40 }, contador: 7,
  bandejas: {
    por_contestar: bandeja(2, 1, 1), le_debemos: bandeja(1, 0, 0), cerrar_a_mano: bandeja(1, 0, 0),
    promesas: { total: 3, vencidas: 0, hoy: 1, futuras: 2 }, enfriando: bandeja(0, 4, 0), recuperar: bandeja(0, 0, 6),
  },
  apartados: { con_cita: 2, al_dia: 9, acuses: 1, atendido: 3, cerrado: 5, fuera: 4, descartado_sistema_anterior: 2, omitidos_sin_respuesta: 1 },
  vigilancia: { entradas_en_revision: 0, capturas_en_cuarentena: 0, capturas_atascadas: 0, envios_sin_confirmar: 0, sin_contestar: { mas_1h: 3, mas_24h: 1, mas_antiguo_at: hace(30) } },
  dueno: null, ...extra,
});
const fila = (id, grupo = 'hoy', extra = {}) => ({
  conversation_id: id, nombre: 'Persona ' + id, linea: 'oficial', sucursal: 'dcarela', etapa: 'cotizando', motivo: 'pendiente',
  motivo_texto: 'Escribió y nadie contestó', grupo, desde_at: hace(grupo === 'hoy' ? 2 : grupo === 'semana' ? 80 : 400),
  ultimo_at: hace(2), activa_at: null, texto: 'Hola, ¿tienen fecha?', chips: [], ...extra,
});
const lista = (items, siguiente = '', total = items.length) => ({ ok: true, bandeja: 'por_contestar', total, siguiente, items });
const sombra = (extra = {}) => ({
  ok: true, sombra: true, envia: false, borradores: { activo: false, puedeCambiar: true, hoy: 0, tope: 20, modelo: 'modelo-de-prueba' },
  hoy: { habria_salido: 1, manual: 2 }, ultimos7: [{ dia: '2026-12-06', habria_salido: 2, manual: 0 }], no_por_motivo: { ya_reservo: 4 },
  programados: [{ conversation_id: 's1', nombre: 'Persona Sombra', linea: 'puente', estado: 'programado', caso: 'combos', cuando: hace(-3), intento: 1,
    por_que: 'Recibió los combos', borrador: 'Hola, ¿pudo verlos?', borrador_estado: 'listo', borrador_motivo: '' }],
  total_programados: 1, ...extra,
});

// Panel de mentira: guarda lo que se le pide y contesta lo que la prueba diga.
function monta(responde, { visible = () => true, confirma = async () => true, aLaVista = () => true, falla = false } = {}) {
  const pedidos = [], avisos = [], abiertos = [], marcadas = [], copiados = [];
  let reloj = AHORA;
  const raiz = { innerHTML: '', oyentes: {}, addEventListener(t, f) { this.oyentes[t] = f; }, querySelector: () => null };
  const vista = createColaView({
    esc, visible, confirma, aLaVista, ahora: () => reloj,
    llama: async c => { pedidos.push(c); return responde(c, pedidos.length); },
    avisa: (t, d) => avisos.push([t, d]), abreChat: id => abiertos.push(id), copia: async t => { if (falla) throw new Error('sin permiso'); copiados.push(t); },
    marcada: (id, campos) => marcadas.push([id, campos]),
  });
  vista.monta(raiz);
  return { vista, raiz, pedidos, avisos, abiertos, marcadas, copiados, avanza: ms => { reloj += ms; } };
}
const normal = c => c.action === 'crmCola' && c.operation === 'resumen' ? resumen()
  : c.action === 'crmCola' ? lista([fila('a1'), fila('a2', 'semana'), fila('a3', 'antes')])
    : c.action === 'crmSombra' && c.operation === 'registro' ? { ok: true, items: [], siguiente: '' }
      : c.action === 'crmSombra' ? sombra() : { ok: true, updated: Object.keys(c.fields || {}) };
const claves = o => Object.keys(o).sort();
const clic = (vista, datos) => vista.clic({ target: { closest: () => ({ dataset: datos }) } });

test('el resumen pide solo sus claves (la entrada las cuenta) y pinta las seis bandejas con la primera abierta', async () => {
  const m = monta(normal);
  await m.vista.actualiza();
  assert.deepEqual(claves(m.pedidos[0]), ['action', 'operation']);
  assert.deepEqual(claves(m.pedidos[1]), ['action', 'bandeja', 'cursor', 'operation']);
  assert.equal(m.pedidos[1].cursor, '');
  assert.equal(m.pedidos[1].bandeja, 'por_contestar');
  for (const titulo of ['Por contestar', 'Les debemos', 'Cerrar a mano', 'Promesas y fechas', 'Se enfrían', 'Cerrados por silencio']) assert.match(m.raiz.innerHTML, new RegExp(titulo));
  assert.match(m.raiz.innerHTML, /2 de hoy · 1 de la semana · 1 de antes/);
  assert.match(m.raiz.innerHTML, /0 vencidas · 1 de hoy · 2 futuras/);
  assert.equal(m.vista.modo(), 'servidor');
});

test('lo que escribió un cliente no se interpreta como HTML', async () => {
  const m = monta(c => c.operation === 'resumen' ? resumen({ dueno: { texto: MALO, urgentes: [{ conversation_id: MALO, nombre_pila: MALO, bandeja: 'le_debemos', motivo: MALO, desde_at: hace(3) }] } })
    : lista([fila(MALO, 'hoy', { nombre: MALO, texto: MALO, motivo_texto: MALO, etapa: MALO, linea: MALO, chips: [MALO], sucursal: MALO })]));
  await m.vista.actualiza();
  assert.doesNotMatch(m.raiz.innerHTML, /<img/);
  assert.doesNotMatch(pintaSombra({ datos: sombra({ programados: [{ ...sombra().programados[0], nombre: MALO, borrador: MALO, por_que: MALO }], no_por_motivo: { [MALO]: 1 } }) }, esc, AHORA), /<img/);
});

test('no hay ningún control de enviar, aprobar ni programar', async () => {
  const m = monta(normal);
  await m.vista.actualiza();
  await m.vista.parte('sombra');
  const todo = m.raiz.innerHTML + pintaResumen({ resumen: resumen() }, esc, AHORA);
  assert.doesNotMatch(todo, /<button[^>]*>(?:(?!<\/button>).)*?\b(Enviar|Aprobar|Programar)\b/i);
  assert.doesNotMatch(todo, /data-[a-z-]*(envia|aprueba|programa)/i);
  clic(m.vista, { colaAtiende: 'a1' });
  await Promise.resolve();
  assert.deepEqual([...new Set(m.pedidos.map(p => p.action))].sort().filter(a => !['crmCola', 'crmSombra', 'updateLead'].includes(a)), []);
});

test('si la cola falla se cae a la vista local con un aviso en español y el contador local', async () => {
  const casos = [
    [{ ok: false, status: 503, code: 'migration_in_progress', error: 'x' }, /todavía no tiene la cola/],
    [{ ok: false, status: 503, error: 'La cola aún no está instalada.' }, /todavía no tiene la cola/],
    [{ ok: false, status: 404, error: 'not_found' }, /todavía no tiene la cola/],
    [{ ok: false, status: 400, error: 'Acción inválida.' }, /todavía no tiene la cola/],
    [{ ok: true }, /todavía no tiene la cola/],                       // servidor viejo que contesta cualquier cosa
    [{ ok: false, status: 403, error: 'forbidden' }, /no tiene permiso/],
    [{ ok: false, red: true, error: 'Failed to fetch' }, /No se pudo conectar/],
    [{ ok: false, status: 503, code: 'local_server_unavailable', error: 'El servidor del negocio no está disponible.' }, /no está disponible/],
    [{ ok: false, status: 500, error: 'service_unavailable' }, /no pudo calcular/],
  ];
  for (const [respuesta, texto] of casos) {
    const m = monta(() => respuesta);
    await m.vista.actualiza();
    assert.equal(m.vista.modo(), 'local', JSON.stringify(respuesta));
    assert.equal(m.vista.cuenta(), null);
    assert.match(m.raiz.innerHTML, texto);
    assert.match(m.raiz.innerHTML, /solo 14 días y 40 por lista/);
    assert.doesNotMatch(m.raiz.innerHTML, /Todo al día|Failed to fetch|service_unavailable|not_found|forbidden/);
  }
});

test('una excepción al pedir tampoco deja la pantalla en blanco', async () => {
  const m = monta(() => { throw new Error('boom'); });
  await m.vista.actualiza();
  assert.equal(m.vista.modo(), 'local');
  assert.match(m.raiz.innerHTML, /No se pudo conectar/);
});

test('el contador del servidor vale solo con menos de 5 minutos y el relleno terminado', async () => {
  const m = monta(normal);
  assert.equal(m.vista.cuenta(), null);
  await m.vista.actualiza();
  assert.equal(m.vista.cuenta(), 7);
  m.avanza(5 * 60000 + 1);
  assert.equal(m.vista.cuenta(), null);

  const parcial = monta(c => c.operation === 'resumen' ? resumen({ relleno: { completo: false, hechas: 200, total: 900 } }) : lista([]));
  await parcial.vista.actualiza();
  assert.equal(parcial.vista.cuenta(), null);
  assert.match(parcial.raiz.innerHTML, /todavía está revisando los chats \(200 de 900\)/);
  assert.match(parcial.raiz.innerHTML, /class="fe-n">4\+</, 'una cifra parcial no se presenta como total');
});

test('las listas se piden por páginas, se acumulan sin repetir y paran cuando no hay más', async () => {
  const paginas = { '': lista([fila('a1'), fila('a2')], 'p2', 3), p2: lista([fila('a2'), fila('a3')], '', 3) };
  const m = monta(c => c.operation === 'resumen' ? resumen({ bandejas: { ...resumen().bandejas, por_contestar: bandeja(3, 0, 0) } }) : paginas[c.cursor]);
  await m.vista.actualiza();
  assert.match(m.raiz.innerHTML, /data-cola-mas/);
  await m.vista.mas();
  assert.equal(m.pedidos.at(-1).cursor, 'p2');
  assert.equal(m.raiz.innerHTML.match(/data-cola-fila=/g).length, 3);
  assert.doesNotMatch(m.raiz.innerHTML, /data-cola-mas/);
  const antes = m.pedidos.length;
  await m.vista.mas();
  assert.equal(m.pedidos.length, antes);
});

test('los de antes van plegados pero contados', async () => {
  const m = monta(normal);
  await m.vista.actualiza();
  assert.match(m.raiz.innerHTML, /data-cola-antes[^>]*aria-expanded="false"[^>]*>Antes · 1/);
  assert.doesNotMatch(m.raiz.innerHTML, /data-cola-fila="a3"/);
  await m.vista.antes();
  assert.match(m.raiz.innerHTML, /data-cola-fila="a3"/);
});

test('un apartado se puede abrir; el descarte del sistema anterior solo se cuenta', async () => {
  const m = monta(normal);
  await m.vista.actualiza();
  assert.match(m.raiz.innerHTML, /data-cola-bandeja="omitidos_sin_respuesta"/);
  assert.doesNotMatch(m.raiz.innerHTML, /data-cola-bandeja="descartado_sistema_anterior"/);
  await m.vista.elige('cerrado');
  assert.equal(m.pedidos.at(-1).bandeja, 'cerrado');
  assert.doesNotMatch(m.raiz.innerHTML, /data-cola-atiende|data-cola-pospone/);
});

test('«Atendido» marca con la hora del último mensaje del servidor y quita la fila', async () => {
  const m = monta(normal);
  await m.vista.actualiza();
  await m.vista.atiende('a1');
  const pedido = m.pedidos.at(-1);
  assert.equal(pedido.action, 'updateLead');
  assert.equal(pedido.conversation_id, 'a1');
  // Con la hora de lo que se vio, no la del clic: un mensaje que la lista aún no traía sigue pendiente.
  assert.deepEqual(pedido.fields, { atendido_at: hace(2), cola_omitida_at: hace(2) });
  assert.doesNotMatch(m.raiz.innerHTML, /data-cola-fila="a1"/);
  assert.equal(m.vista.cuenta(), 6);
  assert.equal(m.marcadas[0][0], 'a1');
  // El servidor tarda una vuelta en reclasificar: un resumen pedido enseguida no la devuelve.
  await m.vista.actualiza();
  assert.equal(m.vista.cuenta(), 6);
  assert.doesNotMatch(m.raiz.innerHTML, /data-cola-fila="a1"/);
});

test('si el servidor no confirma, la fila se queda y se avisa', async () => {
  const m = monta(c => c.action === 'updateLead' ? { ok: false, error: 'No se guardó.' } : normal(c));
  await m.vista.actualiza();
  await m.vista.atiende('a1');
  assert.match(m.raiz.innerHTML, /data-cola-fila="a1"/);
  assert.equal(m.vista.cuenta(), 7);
  assert.equal(m.avisos.at(-1)[0], 'No se pudo marcar');
});

test('«Posponer» guarda la fecha a las 9 de la mañana de RD junto con la marca', async () => {
  const m = monta(normal);
  await m.vista.actualiza();
  clic(m.vista, { colaPospone: 'a1' });
  assert.match(m.raiz.innerHTML, /data-cola-dias="1"/);
  await m.vista.pospone('a1', { dias: 1 });
  const pedido = m.pedidos.at(-1);
  assert.deepEqual(pedido.fields, { follow_up_at: '2026-12-08T13:00:00.000Z', cola_omitida_at: hace(2) });
  assert.doesNotMatch(m.raiz.innerHTML, /data-cola-fila="a1"/);
  await m.vista.pospone('a2', { fecha: '2026-12-07' });      // hoy no es posponer
  assert.equal(m.avisos.at(-1)[0], 'Fecha no válida');
  assert.equal(m.pedidos.filter(p => p.action === 'updateLead').length, 1);
});

test('tras repasar lo marcado, las páginas ya abiertas no se pierden', async () => {
  const paginas = { '': lista([fila('a1'), fila('a2')], 'p2', 3), p2: lista([fila('a3')], '', 3) };
  const m = monta(c => c.action === 'updateLead' ? { ok: true } : c.operation === 'resumen'
    ? resumen({ bandejas: { ...resumen().bandejas, por_contestar: bandeja(3, 0, 0) } }) : paginas[c.cursor]);
  await m.vista.actualiza();
  await m.vista.mas();
  await m.vista.atiende('a1');
  paginas[''] = lista([fila('a2')], 'p2', 2);
  m.avanza(121000);
  await m.vista.actualiza();
  assert.equal(m.raiz.innerHTML.match(/data-cola-fila=/g).length, 2);
  assert.match(m.raiz.innerHTML, /data-cola-fila="a3"/);
});

test('con «Posponer» abierto el refresco espera', async () => {
  const m = monta(normal);
  await m.vista.arranca();
  clic(m.vista, { colaPospone: 'a1' });
  const antes = m.pedidos.length;
  m.avanza(121000); await m.vista.tic();
  assert.equal(m.pedidos.length, antes);
  m.vista.reinicia();
});

test('una promesa con fecha por delante no ofrece «Atendido»: seguiría apartada', async () => {
  const m = monta(c => c.operation === 'resumen' ? resumen()
    : lista([fila('p1', 'hoy', { desde_at: hace(-72) }), fila('p2', 'hoy', { desde_at: hace(1) })]));
  await m.vista.actualiza();
  await m.vista.elige('promesas');
  assert.doesNotMatch(m.raiz.innerHTML, /data-cola-atiende="p1"/);
  assert.match(m.raiz.innerHTML, /data-cola-atiende="p2"/);
});

test('abrir un chat usa su identificador', async () => {
  const m = monta(normal);
  await m.vista.actualiza();
  clic(m.vista, { colaAbre: 'a2' });
  assert.deepEqual(m.abiertos, ['a2']);
});

test('el resumen del dueño solo sale si el servidor lo manda', () => {
  assert.doesNotMatch(pintaResumen({ resumen: resumen() }, esc, AHORA), /id="colaDueno"/);
  const html = pintaResumen({ resumen: resumen({ dueno: { texto: 'Hay tres cosas urgentes.', urgentes: [{ conversation_id: 'u1', nombre_pila: 'Uno', bandeja: 'por_contestar', motivo: 'sin contestar', desde_at: hace(5) }] } }) }, esc, AHORA);
  assert.match(html, /id="colaDueno"/);
  assert.match(html, /data-cola-abre="u1"/);
});

test('un dato de vigilancia que no se pudo leer dice «sin dato», nunca cero', () => {
  const html = pintaVigilancia({ entradas_en_revision: null, capturas_atascadas: 2, linea_puente: null, modelo_local: { estado: 'falla', alerta: true } }, esc, AHORA);
  assert.match(html, /data-vig="entradas_en_revision"[^>]*>.*?<b>sin dato<\/b>/);
  assert.match(html, /data-vig="envios_sin_confirmar"[^>]*>.*?<b>sin dato<\/b>/);
  assert.match(html, /class="cola-vig alerta" data-vig="capturas_atascadas"/);
  assert.match(html, /class="cola-vig alerta" data-vig="modelo_local"/);
  assert.match(pintaVigilancia(null, esc, AHORA), /sin dato/);
  const puente = pintaVigilancia({ linea_puente: { status: 'connected', host_last_seen_at: hace(1) } }, esc, AHORA);
  assert.match(puente, /class="cola-vig alerta" data-vig="linea_puente"/, 'un latido de hace una hora avisa');
  assert.doesNotMatch(pintaVigilancia({ linea_puente: { status: 'unlinked' } }, esc, AHORA), /alerta" data-vig="linea_puente"/);
});

test('la sombra dice que no envía, rotula la muestra y solo ofrece abrir y copiar', async () => {
  const m = monta(normal);
  await m.vista.actualiza();
  await m.vista.parte('sombra');
  assert.deepEqual(claves(m.pedidos.find(p => p.action === 'crmSombra')), ['action', 'operation']);
  assert.match(m.raiz.innerHTML, /Seguimiento \(sombra: no se envía nada\)/);
  assert.match(m.raiz.innerHTML, /Muestra de estilo\. No se envió\. El texto real se redactaría de nuevo/);
  await clic(m.vista, { colaCopia: 's1' });
  assert.deepEqual(m.copiados, ['Hola, ¿pudo verlos?']);
  await m.vista.masRegistro();
  assert.deepEqual(claves(m.pedidos.at(-1)), ['action', 'cursor', 'operation']);
});

test('las muestras las enciende solo quien el servidor autoriza, y confirmando', async () => {
  const no = monta(normal, { confirma: async () => false });
  await no.vista.actualiza();
  await no.vista.parte('sombra');
  await no.vista.borradores(true);
  assert.equal(no.pedidos.filter(p => p.operation === 'borradores').length, 0);
  const si = monta(c => c.operation === 'borradores' ? sombra({ borradores: { activo: c.activo, puedeCambiar: true, hoy: 0, tope: 20 } }) : normal(c));
  await si.vista.actualiza();
  await si.vista.parte('sombra');
  await si.vista.borradores(true);
  const pedido = si.pedidos.at(-1);
  assert.deepEqual(claves(pedido), ['action', 'activo', 'operation']);
  assert.equal(pedido.activo, true);
  const ajeno = pintaSombra({ datos: sombra({ borradores: { activo: false, puedeCambiar: false, hoy: 0, tope: 20 } }) }, esc, AHORA);
  assert.equal(ajeno.match(/data-cola-borradores="[a-z]+"[^>]* disabled/g).length, 2);
});

test('al cerrar la sesión no queda nada de la anterior y una respuesta tardía se descarta', async () => {
  let suelta;
  const m = monta(c => c.operation === 'resumen' ? new Promise(r => { suelta = r; }) : lista([]));
  const pedido = m.vista.actualiza();
  m.vista.reinicia();
  suelta(resumen({ dueno: { texto: 'privado', urgentes: [] } }));
  await pedido;
  assert.equal(m.vista.cuenta(), null);
  assert.doesNotMatch(m.raiz.innerHTML, /privado/);
});

test('se refresca cada 120 s con la pestaña visible y se espacia si el servidor no tiene la función', async () => {
  let visible = true;
  const m = monta(normal, { visible: () => visible });
  await m.vista.tic();
  assert.equal(m.pedidos.length, 0, 'sin arrancar no pide nada');
  await m.vista.arranca();
  const resumenes = () => m.pedidos.filter(p => p.operation === 'resumen').length;
  assert.equal(resumenes(), 1);
  m.avanza(60000); await m.vista.tic();
  assert.equal(resumenes(), 1);
  m.avanza(61000); visible = false; await m.vista.tic();
  assert.equal(resumenes(), 1);
  visible = true; await m.vista.tic();
  assert.equal(resumenes(), 2);
  m.vista.reinicia();

  const viejo = monta(() => ({ ok: false, status: 503, code: 'migration_in_progress' }));
  await viejo.vista.arranca();
  viejo.avanza(121000); await viejo.vista.tic();
  assert.equal(viejo.pedidos.length, 1);
  viejo.avanza(15 * 60000); await viejo.vista.tic();
  assert.equal(viejo.pedidos.length, 2);
  viejo.vista.reinicia();
});

// Una hora con «Hoy» delante y mensajes entrando: las cifras de la bandeja cambian en cada resumen.
async function horaConPaginas(paginas, { atiendeCada = 0 } = {}) {
  let n = 0;
  const m = monta(c => c.action === 'updateLead' ? { ok: true }
    : c.operation === 'resumen' ? resumen({ bandejas: { ...resumen().bandejas, por_contestar: bandeja(2 + (++n % 7), 0, 40) } })
      : (i => lista(Array.from({ length: 25 }, (_, k) => fila('p' + i + '-' + k)), i < paginas ? 'p' + (i + 1) : '', paginas * 25))(Number(c.cursor.slice(1) || 1)));
  await m.vista.arranca();
  for (let i = 1; i < paginas; i++) await m.vista.mas();
  const desde = m.pedidos.length;
  for (let paso = 1; paso <= 120; paso++) {
    m.avanza(30_000);
    await m.vista.tic();
    if (atiendeCada && paso % atiendeCada === 0) await m.vista.atiende('p1-' + paso / atiendeCada);
  }
  m.vista.reinicia();
  const hechos = m.pedidos.slice(desde).filter(c => c.action !== 'updateLead');
  return { porMinuto: hechos.length / 60, listas: hechos.filter(c => c.operation === 'lista').length };
}

test('con varias páginas abiertas el repaso se espacia: nunca más de 2 peticiones por minuto', async () => {
  for (const paginas of [1, 2, 4, 8]) {
    const { porMinuto, listas } = await horaConPaginas(paginas);
    assert.ok(porMinuto <= 1.2, paginas + ' páginas: ' + porMinuto + ' por minuto');
    assert.ok(listas >= 24, paginas + ' páginas: la lista se sigue repasando (' + listas + ')');
  }
});

test('atender chats uno tras otro no vuelve a pedir todas las páginas cada vez', async () => {
  const { porMinuto } = await horaConPaginas(4, { atiendeCada: 4 });
  assert.ok(porMinuto <= 1.2, porMinuto + ' por minuto');
});

test('en una sucursal sin cola no se pide nada ni sale aviso', async () => {
  const m = monta(normal);
  await m.vista.arranca({ aplica: false });
  assert.equal(m.pedidos.length, 0);
  assert.equal(m.vista.modo(), 'apagada');
  assert.equal(m.raiz.innerHTML, '');
});

test('«Encendido» queda cerrado mientras el envío real esté en sombra', () => {
  const base = { ok: true, puedeCambiar: true, activo: false, pendientes: [] };
  const enciende = html => /data-seg="encender"[^>]* disabled/.test(html);
  for (const extra of [{}, { puedeEncender: false }, { puedeEncender: true, configurado: false }]) {
    const html = pintaSeguimiento({ ...base, ...extra }, esc);
    assert.ok(enciende(html), JSON.stringify(extra));
    assert.doesNotMatch(html, /data-seg="apagar"[^>]* disabled/);
  }
  assert.match(pintaSeguimiento({ ...base, configurado: false }, esc), /En sombra: el envío real está cerrado/);
  // Un servidor sin el cerrojo puede estar enviando: no se afirma que está cerrado.
  for (const viejo of [{ configurado: true }, { configurado: true, activo: true }]) {
    const html = pintaSeguimiento({ ...base, ...viejo }, esc);
    assert.match(html, /aún no tiene el cerrojo/);
    assert.doesNotMatch(html, /envío real está cerrado/);
  }
  assert.match(pintaSeguimiento({ ...base, puedeEncender: false, configurado: true }, esc), /Solo el dueño puede encenderlo/);
  assert.ok(!enciende(pintaSeguimiento({ ...base, puedeEncender: true, configurado: true }, esc)));
});

test('fuera de «Hoy» solo se pide el resumen; al entrar se completa la lista', async () => {
  let enHoy = false;
  const m = monta(normal, { aLaVista: () => enHoy });
  await m.vista.arranca();
  assert.deepEqual(m.pedidos.map(p => p.operation), ['resumen']);
  assert.equal(m.vista.cuenta(), 7);
  enHoy = true;
  await m.vista.entra();
  assert.deepEqual(m.pedidos.map(p => p.operation), ['resumen', 'lista']);
  m.avanza(121000);
  await m.vista.entra();
  assert.equal(m.pedidos.filter(p => p.operation === 'resumen').length, 2);
  m.vista.reinicia();
});

test('cada botón de la pantalla hace lo suyo', async () => {
  const m = monta(c => c.operation === 'lista' && c.bandeja === 'por_contestar' && !c.cursor ? lista([fila('a1'), fila('a2'), fila('a3')], 'p2', 5) : normal(c));
  await m.vista.actualiza();
  await clic(m.vista, { colaBandeja: 'por_contestar' });
  await clic(m.vista, { colaAntes: '' });
  await clic(m.vista, { colaMas: '' });
  clic(m.vista, { colaPospone: 'a1' });
  clic(m.vista, { colaCierra: '' });
  assert.doesNotMatch(m.raiz.innerHTML, /data-cola-dias/);
  clic(m.vista, { colaPospone: 'a1' });
  await clic(m.vista, { colaDias: '3' });
  assert.equal(m.pedidos.at(-1).fields.follow_up_at, '2026-12-10T13:00:00.000Z');
  clic(m.vista, { colaPospone: 'a2' });
  m.raiz.oyentes.input({ target: { dataset: { colaFecha: '' }, value: '2027-01-05' } });
  await clic(m.vista, { colaGuardaFecha: '' });
  assert.equal(m.pedidos.at(-1).fields.follow_up_at, '2027-01-05T13:00:00.000Z');
  await clic(m.vista, { colaAtiende: 'a3' });
  assert.equal(m.pedidos.at(-1).conversation_id, 'a3');
  await clic(m.vista, { colaParte: 'sombra' });
  await clic(m.vista, { colaBorradores: 'si' });
  await clic(m.vista, { colaReintenta: '' });
  await clic(m.vista, { colaParte: 'bandejas' });
  await clic(m.vista, { colaReintentaLista: '' });
  assert.equal(clic(m.vista, { otraCosa: '' }), undefined);
});

test('los fallos de la sombra, del registro y de copiar se dicen sin romper la pantalla', async () => {
  const m = monta(c => c.action === 'crmSombra' ? { ok: false, status: 403 } : normal(c), { falla: true });
  await m.vista.actualiza();
  await m.vista.parte('sombra');
  assert.match(m.raiz.innerHTML, /no tiene permiso/);
  await m.vista.masRegistro();
  assert.equal(m.avisos.at(-1)[0], 'No se pudo leer el registro');
  await m.vista.borradores(true);
  assert.equal(m.avisos.at(-1)[1], 'Solo el dueño puede cambiar las muestras.');

  const sin = monta(c => c.operation === 'registro' ? { ok: true, siguiente: '', items: [{ conversation_id: 'r1', nombre: 'Uno', linea: 'oficial', resultado: 'habria_quedado_manual', motivo: 'fuera_de_24h', tocaba_at: hace(3), borrador: 'Texto' }] } : normal(c), { falla: true });
  await sin.vista.actualiza();
  await sin.vista.parte('sombra');
  await sin.vista.masRegistro();
  assert.match(sin.raiz.innerHTML, /Habría quedado para una persona/);
  await clic(sin.vista, { colaCopiaRegistro: '0' });
  assert.equal(sin.avisos.at(-1)[0], 'No se pudo copiar');

  const lenta = monta(c => c.operation === 'lista' ? { ok: false, status: 500 } : normal(c));
  await lenta.vista.actualiza();
  assert.match(lenta.raiz.innerHTML, /no pudo calcular la cola\. <button/);
});

test('la vigilancia acepta números, sí/no, objetos y lo que no conoce', () => {
  const html = pintaVigilancia({ entradas_en_revision: { valor: 3 }, modelo_local: 'apagado_por_config', linea_oficial: false, linea_puente: { status: 'connected', alerta: true }, capturas_atascadas: true }, esc, AHORA);
  assert.match(html, /alerta" data-vig="entradas_en_revision"/);
  assert.match(html, /apagada por configuración/);
  assert.doesNotMatch(html, /alerta" data-vig="modelo_local"/);
  assert.match(html, /alerta" data-vig="linea_oficial"/);
  assert.match(html, /alerta" data-vig="linea_puente"/);
  assert.match(pintaResumen({ resumen: resumen({ apartados: {}, bandejas: {}, relleno: undefined }) }, esc, AHORA), /sin dato/);
  assert.match(pintaSombra({ datos: null, error: 'x' }, esc), /Reintentar/);
  assert.match(pintaSombra({ datos: { sombra: true }, registro: { items: [], siguiente: '' } }, esc), /No hay nadie programado[\s\S]*Todavía no hay nada anotado/);
});

test('datos incompletos del servidor no rompen el pintado ni se inventan', async () => {
  const x = sombra().programados[0];
  const html = pintaSombra({ datos: sombra({ borradores: { activo: true, puedeCambiar: false }, hoy: {}, ultimos7: [{ dia: '2026-12-05' }], no_por_motivo: { raro_motivo: 'x' },
    programados: [{ conversation_id: 'v1', borrador: '', borrador_estado: 'no_escribir', intento: 2, cuando: 'mal' }, { ...x, borrador: '', borrador_estado: '', estado: 'manual' }], total_programados: 250 }) }, esc, AHORA);
  assert.match(html, /La IA sugiere no escribirle/);
  assert.match(html, /Sin muestra todavía/);
  assert.match(html, /2 de 250/);
  assert.match(html, /intento 2/);
  assert.match(html, /raro motivo<\/span><b>—/);
  assert.match(pintaSombra({ datos: sombra({ borradores: undefined, programados: undefined, total_programados: undefined }) }, esc), /No hay nadie programado/);

  const resumido = pintaResumen({ resumen: resumen({ dueno: { urgentes: [{}] }, apartados: undefined, vigilancia: { sin_contestar: {}, linea_puente: {}, linea_oficial: { status: '' } } }),
    lista: { items: [{ conversation_id: 'z1', desde_at: 'mal', chips: undefined }], siguiente: '' } }, esc, AHORA);
  assert.match(resumido, /Sin nombre/);
  assert.match(resumido, /Sin mensajes/);
  assert.match(resumido, /sin dato con más de 1 h/);

  for (const [respuesta, texto] of [[{ ok: false, status: 401 }, /sesión venció/], [{ ok: false, status: 501 }, /todavía no tiene/], [{ ok: false, abortado: true }, /No se pudo conectar/],
    [{ ok: false, code: 'local_server_busy' }, /no está disponible/], [null, /No se pudo conectar/]]) {
    const m = monta(() => respuesta);
    await m.vista.actualiza();
    assert.match(m.raiz.innerHTML, texto);
  }
});

test('«Atendido» no da por visto un mensaje que la fila no mostraba, y alcanza hasta lo que la puso en la lista', async () => {
  const casos = [
    [{ ultimo_at: hace(9), desde_at: hace(9) }, hace(9)],
    [{ ultimo_at: hace(30), desde_at: hace(3) }, hace(3)],            // una fecha vencida o un cierre posterior al último mensaje
    [{ ultimo_at: hace(2), desde_at: hace(80) }, hace(2)],
    [{ ultimo_at: null, desde_at: hace(5) }, hace(5)],
    [{ ultimo_at: null, desde_at: null }, new Date(AHORA).toISOString()],
  ];
  for (const [campos, esperado] of casos) {
    const m = monta(c => c.operation === 'lista' ? lista([fila('v1', 'hoy', campos)]) : normal(c));
    await m.vista.actualiza();
    await m.vista.atiende('v1');
    assert.equal(m.pedidos.at(-1).fields.atendido_at, esperado, JSON.stringify(campos));
  }
});

// La forma que devuelve el servidor (cola-vigilancia): cada contador es { n, alerta }.
test('la vigilancia pinta los contadores y las líneas tal como los manda el servidor', () => {
  const html = pintaVigilancia({ entradas_en_revision: { n: 3, alerta: true }, capturas_en_cuarentena: { n: 0, alerta: false },
    capturas_atascadas: null, envios_sin_confirmar: { n: 2, alerta: true }, linea_puente: { estado: 'offline', visto_at: hace(5), alerta: true },
    linea_oficial: { ultimo_at: hace(1), alerta: false }, modelo_local: { estado: 'sin_modelo', alerta: true } }, esc, AHORA);
  const linea = clave => html.match(new RegExp('<li class="cola-vig([^"]*)" data-vig="' + clave + '"><span>[^<]*</span><b>([^<]*)</b>')).slice(1);
  assert.deepEqual(linea('entradas_en_revision'), [' alerta', '3']);
  assert.deepEqual(linea('capturas_en_cuarentena'), ['', '0']);
  assert.deepEqual(linea('capturas_atascadas'), ['', 'sin dato']);
  assert.deepEqual(linea('envios_sin_confirmar'), [' alerta', '2']);
  assert.equal(linea('linea_puente')[0], ' alerta');
  assert.match(linea('linea_puente')[1], /^sin conexión · latido /);
  assert.match(linea('linea_oficial')[1], /^último /);
  assert.equal(linea('modelo_local')[1], 'falta el modelo');
});

test('el registro de la sombra ya cargado se puede volver a pedir desde el principio', async () => {
  let vuelta = 0;
  const m = monta(c => c.operation !== 'registro' ? normal(c) : { ok: true, siguiente: '', items: [{ conversation_id: 'r' + ++vuelta, nombre: 'Anotado ' + vuelta, linea: 'oficial', resultado: 'habria_salido', tocaba_at: hace(1) }] });
  await m.vista.actualiza();
  await m.vista.parte('sombra');
  await m.vista.masRegistro();
  assert.match(m.raiz.innerHTML, /data-cola-registro[^>]*>Actualizar</);
  await m.vista.masRegistro();
  assert.equal(m.pedidos.at(-1).cursor, '');
  assert.match(m.raiz.innerHTML, /Anotado 2/);
  assert.doesNotMatch(m.raiz.innerHTML, /Anotado 1/);
});

test('el descarte del sistema anterior se rotula como parte de «Cerrados», cuya cifra coincide con su lista', async () => {
  const m = monta(normal);
  await m.vista.actualiza();
  assert.match(m.raiz.innerHTML, /Cerrados <b>5<\/b>/);
  assert.match(m.raiz.innerHTML, /De los cerrados, por el sistema anterior <b>2<\/b>/);
});

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('Hoy monta la cola, ya no marca los viejos en bloque y solo suma «entrega» y «reserva_avisada» a los campos', () => {
  assert.doesNotMatch(html, /omiteViejosEnHoy|data-hviejos|viejos como atendidos/);
  assert.match(html, /import \{ createColaView \} from '\.\/cola-view\.mjs\?v=572'/);
  assert.match(html, /id="hoyCola"/);
  const campos = html.match(/const CAMPOS_CRM_WEB = \[([^\]]*)\];/)[1].split(',');
  assert.equal(campos.length, 100);
});

test('la versión v588 es la misma en el archivo y en la página', () => {
  const { version } = JSON.parse(readFileSync(new URL('../app-version.json', import.meta.url), 'utf8'));
  assert.match(version, /-v588-/);
  assert.ok(html.includes("const VERSION_CARGADA = '" + version + "'"));
  assert.match(html, /bot-view\.mjs\?v=588/);
  // En una sucursal de consulta no se marca atendido desde el chat.
  assert.match(html, /'btnModo','btnAtendido','btnTransferir'/);
  assert.match(html, /cola-view\.css\?v=584/);
});

test('el parte del día sale en su orden, lleva a su sitio y no llama cero a lo que no se leyó', async () => {
  const cita = (id, at, confirmada) => ({ conversation_id: id, nombre: 'Persona ' + id, at, confirmada, sucursal: 'Central' });
  const parte = { clases: [
    { clase: 'responder', total: 5, items: [{ conversation_id: 'c1', nombre: MALO, dice: 'Escribió y nadie contestó', at: hace(2) }] },
    { clase: 'cobrar', total: 0, items: [], saldos: { clientes: 2, centavos: 1250050 } },
    { clase: 'entregar', total: null, vencidas: null, items: [] },
    { clase: 'aprobar', total: 2, al_menos: true, items: [{ vista: 'publicaciones', nombre: 'TikTok y Marketplace', dice: '2 publicaciones esperan su aprobación', at: null }, { vista: 'otra', nombre: 'X', dice: '', at: null }] },
  ], hoy: [cita('h1', '2026-12-07T19:00:00Z', true), cita('h2', null, false)], fallos: { total: 1, items: [{ vista: 'trabajos', nombre: 'Lote de prueba', dice: 'No terminó', at: hace(1) }] }, sin_dato: ['Entregas'] };
  const html = pintaResumen({ resumen: resumen({ dueno: { texto: 'viejo', urgentes: [], parte } }), ocultas: [], listas: {}, antesAbierto: {} }, esc, AHORA);
  assert.deepEqual([...html.matchAll(/data-parte="(\w+)"/g)].map(m => m[1]), ['responder', 'cobrar', 'entregar', 'aprobar']);
  assert.match(html, /Responder<b>5<\/b>/); assert.match(html, /Entregar<b>—<\/b>/); assert.match(html, /Aprobar<b>2\+<\/b>/);
  assert.match(html, /RD\$12,500\.5 por cobrar|RD\$12,500\.50 por cobrar/);
  assert.match(html, /No se pudo leer: Entregas\./);
  assert.match(html, /3:00\sp\.\sm\./); assert.match(html, /Sin hora/);
  assert.match(html, /data-cola-vista="publicaciones"/); assert.match(html, /data-cola-vista="trabajos"/);
  assert.doesNotMatch(html, /data-cola-vista="otra"|<img src=x|viejo/);
});
