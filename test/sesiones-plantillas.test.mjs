// Sesiones que salen solas y plantillas de Meta: lo que se lee en pantalla. Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pintaSesiones, pintaCarrusel, diaYHora, creaSesiones } from '../sesiones-redes-view.mjs';
import { creaPlantillas, pintaBiblioteca, formulario, burbuja, conEjemplos, cuantasVariables, nombreInterno } from '../plantillas-view.mjs';
import { readFileSync } from 'node:fs';
import { buscaRapidas } from '../atajos-respuesta.mjs';
import { pintaEmpleado } from '../empleado-view.mjs';
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
const ses = x => ({ id:'sr-' + 'a'.repeat(24), cliente:'Ana <b>', categoria:'xv', estado:'programada', total:12, miniaturas:Array(3).fill('data:image/jpeg;base64,QQ=='), fecha:'2027-01-03', hora:'10:00', cumple:'01-03', motivo:'Es su cumpleaños', ...x });

test('el plan dice qué sale, cuándo y por qué, y escapa lo que escribió otra persona', () => {
  const h = pintaSesiones({ ok:true, modo:'sombra', sesiones:[ses()], hechas:[ses({ estado:'fuera', motivo:'El cliente no quiere que se publiquen' })] }, esc);
  for (const t of ['Ana &lt;b&gt;', 'Quinceañera · 12 fotos', 'domingo 3 de enero, 10:00 a. m.', '+9', 'En prueba', 'data-sr="fecha"', 'data-sr="cumple"', 'data-sr="quita"', 'Es su cumpleaños', 'Anteriores · 1']) assert.ok(h.includes(t), t);
  assert.equal(h.split('src="data:image/jpeg;base64,QQ=="').length, 7); assert.doesNotMatch(pintaSesiones({ ok:true, modo:'vivo', sesiones:[ses({ miniaturas:['javascript:1'] })] }, esc), /<img/);
  assert.equal(diaYHora('mal', '10:00'), ''); assert.equal(pintaSesiones(null, esc), '');
});
test('quitar pide confirmación y manda solo el identificador', async () => {
  const pedidos = []; let si = false;
  const s = creaSesiones({ esc, avisa(){}, cuadro: async () => ({ fecha:'2027-01-05', hora:'18:00', otro:null }), confirma: async () => si, repinta(){}, llama: async p => { pedidos.push(p); return { ok:true, modo:'vivo', sesiones:[ses()], hechas:[] }; } });
  await s.carga(true);
  const b = sr => ({ dataset:{ sr }, disabled:false, closest: () => ({ dataset:{ srId: ses().id } }) });
  await s.clic(b('quita')); assert.equal(pedidos.length, 1); si = true; await s.clic(b('quita'));
  assert.deepEqual(pedidos.at(-1), { action:'sesionesRedes', operation:'quita', id:ses().id });
  await s.clic(b('fecha')); assert.deepEqual(pedidos.at(-1), { action:'sesionesRedes', operation:'fecha', id:ses().id, fecha:'2027-01-05', hora:'18:00' });
});
test('las miniaturas se ven aunque el servidor las mande como enlace de datos', () => {
  const h = pintaSesiones({ ok:true, modo:'vivo', sesiones:[ses({ miniaturas:['data:image/jpeg;base64,QQ==', 'QQ=='] })], hechas:[] }, esc);
  assert.equal(h.split('src="data:image/jpeg;base64,QQ=="').length - 1, 2);
});
test('el carrusel se abre bajo su sesión, se aprueba y se rehace con el estilo elegido', async () => {
  const c = { estado:'permiso', motivo:'Hay fotos entre 70 y 79 puntos.', estilo:'polaroid', estilo_nombre:'Polaroid', laminas:7, leyenda:'Hola <b>', vista:'data:image/jpeg;base64,QQ==', musica:{ opciones:[{ titulo:'Canción <i>', artista:'Ficticio', segundos:185, en_tendencia:2, oir:'javascript:alert(1)' }] }, notas:[{ n:1, total:74, motivo:'Lo más flojo: la luz.' }], estilos:[{ id:'polaroid', nombre:'Polaroid' }, { id:'scrapbook', nombre:'Scrapbook' }] };
  const h = pintaCarrusel({ carrusel:c }, esc);
  for (const t of ['Falta su aprobación', 'Hola &lt;b&gt;', 'Canción &lt;i&gt;', '3:05', 'en tendencia', 'data-sr="carrusel_aprueba"', '74 de 100']) assert.ok(h.includes(t), t);
  assert.ok(!h.includes('javascript:')); assert.match(pintaCarrusel({ carrusel:{ ...c, estado:'a_mano' } }, esc), /Ya lo publiqué.*Publicar sin música/);
  const pedidos = [], s = creaSesiones({ esc, avisa(){}, confirma: async () => true, cuadro(){}, repinta(){}, llama: async p => { pedidos.push(p); return p.operation === 'lista' ? { ok:true, modo:'vivo', sesiones:[ses({ carrusel:{ estado:'permiso', estilo:'Polaroid' } })], hechas:[] } : { ok:true, carrusel:c }; } });
  await s.carga(true); const b = sr => ({ dataset:{ sr }, disabled:false, textContent:'', closest: q => q === '.sr-car' ? { querySelector: () => ({ value:'scrapbook' }) } : { dataset:{ srId:ses().id } } });
  await s.clic(b('carrusel')); assert.match(s.html(), /sr-car/); await s.clic(b('carrusel_prepara')); assert.deepEqual(pedidos.at(-1), { action:'sesionesRedes', operation:'carrusel_prepara', id:ses().id, estilo:'scrapbook' });
  await s.clic(b('carrusel')); assert.doesNotMatch(s.html(), /sr-car/);
});
test('la biblioteca enseña cada plantilla como la verá el cliente y solo deja pedir las que faltan', () => {
  const p = { nombre:'saludo_v1', ocasion:'Saludos', titulo:'Saludo', categoria:'MARKETING', cuerpo:'¡Hola, {{1}}! Bienvenida.', pie:'La Romana', ejemplos:['María'], botones:[{ texto:'Me interesa' }, { texto:'No quiero promociones' }, { texto:'Ver combos', url:'https://dcarelacompufoto.com/combos.html' }], estado:null };
  const h = pintaBiblioteca([p, { ...p, nombre:'otra_v1', titulo:'Otra', estado:'APPROVED' }], esc);
  assert.match(h, /¡Hola, María!/); assert.match(h, /data-tpl-pide="saludo_v1"/); assert.doesNotMatch(h, /data-tpl-pide="otra_v1"/); assert.match(h, /Aprobada/);
  assert.match(formulario(p, esc), /value="Me interesa"/); assert.match(burbuja(p, esc), /↗ Ver combos/);
  assert.equal(cuantasVariables('{{1}} y {{2}} y {{1}}'), 2); assert.equal(conEjemplos('{{1}} {{2}}', ['a']), 'a {{2}}');
  assert.match(nombreInterno('Campaña de Reyes'), /^[a-z0-9_]{3,60}$/);
});
test('la plantilla que propone el agente se ve entera y se aprueba con su botón', () => {
  const h = pintaEmpleado({ turnos:[], conClaude:true, usdMes:0, topeUsd:10, solo:{}, soloDia:{}, campanaDia:0, indicaciones:'', propuestas:[{ id:'p1', tipo:'plantilla', estado:'propuesta', titulo:'Plantilla: Reyes', motivo:'Se acerca', datos:{ cuerpo:'¡Hola, {{1}}! Reyes.', ejemplos:['Ana'], botones:[{ texto:'Me interesa' }] } }] }, esc);
  assert.match(h, /¡Hola, Ana! Reyes\./); assert.match(h, /Enviar a Meta/);
});
test('con un servidor anterior o los interruptores apagados no sale ni la sección ni un error', async () => {
  for (const d of [null, { ok:false, error:'x' }, { ok:true, items:[] }, { ok:true, modo:'apagado', sesiones:[ses()] }]) assert.equal(pintaSesiones(d, esc), '');
  const avisos = []; let pintado = 0, pedidos = 0;
  const s = creaSesiones({ esc, avisa:(...a) => avisos.push(a), cuadro(){}, confirma(){}, repinta(){ pintado++; }, llama(){ throw new Error('no'); }, consulta: async () => { pedidos++; return { ok:false, status:503, error:'x' }; } });
  await s.carga(); await s.carga(); assert.equal(s.html(), ''); assert.deepEqual([avisos.length, pintado, pedidos], [0, 0, 1]);
  const cont = { innerHTML:'antes' };
  for (const r of [{ ok:false, status:409, code:'carril_no_permitido' }, { ok:true, rows:[] }]) assert.equal(await creaPlantillas({ esc, avisa(){}, consulta: async () => r }).biblioteca(cont), false);
  assert.equal(cont.innerHTML, 'antes');
  assert.equal(await creaPlantillas({ esc, avisa(){}, llama: async () => ({ ok:true, plantillas:[] }) }).biblioteca(cont), true);
});
test('Plantillas: crear, sincronizar y la biblioteca salen solo si el servidor la trae; si no, quedan los textos para copiar', async () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n'), i = html.indexOf('async function revisaPlantillasMeta(){'), codigo = html.slice(i, html.indexOf('\n}\n', i) + 2);
  assert.match(html, /id="tplAcciones" hidden/); assert.match(html, /id="tplConServidor" hidden/); assert.match(html, /id="tplSinServidor" hidden/);
  const respuestas = [false, true, false], x = {}, $ = id => x[id] ??= { hidden:true }; let tabla = 0;
  const revisa = new Function('$', 'PLANTILLAS_VISTA', 'pintaTablaTpl', 'let PLANTILLAS_META = false;\n' + codigo + '\nreturn revisaPlantillasMeta;')($, { biblioteca: async () => respuestas.shift() }, () => { tabla++; });
  await revisa(); assert.deepEqual([x.tplAcciones.hidden, x.tplConServidor.hidden, x.tplSinServidor.hidden, tabla], [true, true, false, 0]);
  await revisa(); assert.deepEqual([x.tplAcciones.hidden, x.tplConServidor.hidden, x.tplSinServidor.hidden, tabla], [false, false, true, 1]);
  await revisa(); assert.equal(x.tplAcciones.hidden, false, 'un corte no quita lo que ya se sabía');
});
test('el empleado nombra las plantillas solo si ya propuso alguna', () => {
  const d = { turnos:[], conClaude:true, usdMes:0, topeUsd:10, solo:{}, soloDia:{}, campanaDia:0, indicaciones:'', propuestas:[] };
  assert.doesNotMatch(pintaEmpleado(d, esc), /Plantillas de WhatsApp/);
});
test('v564: solo el «no» del cliente se puede deshacer, y el carrusel dice que espera aprobación', () => {
  const h = motivo => pintaSesiones({ ok:true, modo:'vivo', sesiones:[], hechas:[ses({ estado:'fuera', motivo })] }, esc);
  assert.match(h('El cliente pidió que no se publicaran.'), /data-sr="repone"/); assert.doesNotMatch(h('Hay fotos en ropa interior.'), /data-sr="repone"/);
  assert.match(pintaCarrusel({ carrusel:null, puede:true }, esc), /espera su aprobación/);
});
test('v564: «:redes» ofrece la página de este local sin repetirla ni inventarla', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8'), linea = /const conRedes = [\s\S]*?: filas;/.exec(html)[0], con = CFG => new Function('CFG', linea + 'return conRedes;')(CFG), url = 'https://dcarelacompufoto.com/redes/';
  const f = con({ redesUrl:url }); assert.deepEqual(buscaRapidas(f([{ title:'Hola', body:'Hola' }]), 'redes').map(q => q.body), ['Aquí están todas nuestras redes: ' + url]);
  const suya = [{ title:'Mis redes', body:'Vea ' + url }]; assert.equal(f(suya), suya); assert.equal(f(null), null); assert.equal(con({})(suya), suya);
  assert.match(html, /conRedes\(await cargaRapidas\(\)\)/); assert.ok(readFileSync(new URL('../crm-config.js', import.meta.url), 'utf8').includes('redesUrl: "' + url + '"'));
});
