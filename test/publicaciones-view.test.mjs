import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { diaHora, diceCuenta, leeCampos, pintaCampos, pintaCuenta, pintaMaterial, pintaPieza, pintaPiezas, diceVinculo, pintaVinculos } from '../publicaciones-view.mjs';
import { creaPuenteRedes, DE_LA_APP } from '../redes-app-puente.mjs';

const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]), MALO = '"><img src=x onerror=1>';
const cuenta = (x = {}) => ({ red:'tiktok', nombre:'TikTok', usuario:'estudio', parada:'', motivo:'', tope:2, app:{ abierta:true, sesion:'ok', usuario:'estudio', equipo:'PC' }, ...x });
const pieza = (x = {}) => ({ id:'p1', red:'tiktok', estado:'por_aprobar', texto:'Hola', datos:null, categoria:'Familia', programada:'2026-12-26T21:00:00Z', nota:'', falta:'', huella:'h', imagenes:[], pide:{ tutor:false, cumple:false }, salida:null, ...x });

test('cada cuenta dice qué le falta, y solo se confirma la que la app enseña', () => {
  const dice = x => diceCuenta(cuenta(x))[1];
  assert.deepEqual([dice(), dice({ app:null }), dice({ app:{ abierta:false } }), dice({ app:{ abierta:true, sesion:'fuera' } }), dice({ parada:'persona' }), dice({ usuario:'otra' }), dice({ usuario:'' })], ['Lista', 'App cerrada', 'App cerrada', 'Falta entrar', 'Detenida', 'Otra cuenta', 'Sin confirmar']);
  assert.ok(!pintaCuenta(cuenta(), esc).includes('data-pub-fija'));assert.match(pintaCuenta(cuenta({ usuario:'' }), esc), /data-pub-fija="tiktok"/);assert.match(pintaCuenta(cuenta({ parada:'red', motivo:MALO }), esc), /Reanudar/);
  assert.ok(!pintaCuenta(cuenta({ parada:'red', motivo:MALO, nombre:MALO, usuario:MALO }), esc).includes('<img'));
});
test('una pieza enseña los botones de su estado y nada de lo que trae entra como código', () => {
  const que = (estado, salida) => [...pintaPieza(pieza({ estado, salida }), esc).matchAll(/data-pub-(\w+)/g)].map(m => m[1]).join();
  assert.deepEqual(['por_aprobar', 'aprobada', 'saliendo', 'sin_confirmar', 'no_salio', 'publicada'].map(e => que(e, { id:'s', enlace:'', motivo:'' })), ['aprueba,edita,rechaza', 'edita,rechaza', '', 'confirma,repite', 'repite', '']);
  const h = pintaPieza(pieza({ texto:MALO, nota:MALO, categoria:MALO, datos:{ titulo:MALO, precio:1500, condicion:'Nuevo' }, imagenes:['javascript:1'], salida:{ id:'s', enlace:'javascript:1', motivo:MALO } }), esc);
  assert.ok(!h.includes('<img') && !h.includes('javascript:'));assert.match(h, /RD\$1,500/);
  assert.match(pintaPieza(pieza({ estado:'publicada', salida:{ id:'s', enlace:'https://www.tiktok.com/@estudio/video/1', motivo:'' } }), esc), /Ver en TikTok/);
  const sola = pintaPieza(pieza({ estado:'sin_confirmar', salida:{ id:'s', comprobando:true } }), esc);assert.match(sola, /Comprobando/);assert.ok(!sola.includes('data-pub-'), 'mientras la app mira, no se le pide nada a la persona');
  const todo = pintaPiezas([pieza(), pieza({ estado:'sin_confirmar', salida:{ id:'s' } })], esc);assert.ok(todo.indexOf('Compruebe si salieron') < todo.indexOf('Por aprobar'));assert.match(pintaPiezas([], esc), /Todavía no hay/);
  assert.match(pintaMaterial([{ nombre:'Flyer', categoria_nombre:'XV', ya:true }], null, esc), /disabled/);
});
test('los campos van como los pide el servidor, y Marketplace exige artículo físico', () => {
  assert.deepEqual(leeCampos('tiktok', { texto:'Hola', fecha:'', hora:'' }), { texto:'Hola' });assert.match(leeCampos('tiktok', { fecha:'2026-12-26', hora:'' }).falta, /día y la hora/);
  const v = { texto:'Buen estado', titulo:' Álbum ', precio:'RD$1,500', condicion:'Nuevo', categoria:'', fisico:true };
  assert.deepEqual(leeCampos('marketplace', v), { texto:'Buen estado', datos:{ titulo:'Álbum', precio:1500, condicion:'Nuevo', producto_fisico:true } });
  for (const x of [{ precio:'1500.50' }, { precio:'1,50' }, { precio:'' }, { titulo:' ' }, { texto:'' }, { fisico:false }]) assert.ok(leeCampos('marketplace', { ...v, ...x }).falta, JSON.stringify(x));
  assert.deepEqual(diaHora('2026-12-26T01:30:00Z'), ['2026-12-25', '21:30']);assert.ok(!pintaCampos({ red:'marketplace', texto:'</textarea>' + MALO, datos:{ titulo:MALO } }, ['Nuevo'], esc).includes('<img'));
});
test('el puente solo pasa las cuatro acciones de la app, después del saludo y con un administrador', async () => {
  const mandados = [], pedidos = []; let oye, admin = true, sirve = async c => ({ ok:true, eco:c.action });
  const web = { postMessage:m => mandados.push(m), addEventListener:(_, f) => { oye = f; } }, p = creaPuenteRedes({ web, puede:() => admin, llama:c => { pedidos.push(c); return sirve(c); } });
  const pide = async (accion, datos = {}, id = 'x') => { mandados.length = 0; pedidos.length = 0; await oye({ data:{ tipo:'dcarela.redes.peticion', id, accion, datos } }); return mandados[0]; };
  assert.equal((await pide(DE_LA_APP[0])).ok, false, 'antes del saludo');assert.equal(pedidos.length, 0);
  assert.equal(await p.saluda(), true);assert.deepEqual(mandados.at(-1), { tipo:'dcarela.redes.hola' });
  assert.deepEqual(await pide('redesAppReclamar', { ejecutor:'app:PC', action:'borraTodo' }), { tipo:'dcarela.redes.respuesta', id:'x', ok:true, datos:{ ok:true, eco:'redesAppReclamar' } });
  for (const mala of ['crmPublicaciones', 'send', 'constructor']) { assert.equal((await pide(mala)).ok, false); assert.equal(pedidos.length, 0); }
  sirve = async () => ({ ok:false, error:'Ya no', code:'no_existe' });assert.deepEqual(await pide('redesAppResultado'), { tipo:'dcarela.redes.respuesta', id:'x', ok:false, error:'Ya no', codigo:'no_existe' });
  sirve = async () => { throw new Error('red'); };assert.equal((await pide('redesAppLatido')).ok, false, 'un fallo no es un permiso');
  admin = false; assert.equal((await pide('redesAppLatido')).ok, false);assert.equal(pedidos.length, 0);assert.equal(await p.saluda(), false);
  mandados.length = 0; await oye({ data:{ tipo:'dcarela.sujeto.capacidad' } });await oye({ data:null });assert.equal(mandados.length, 0, 'lo del recorte no es suyo');
  assert.equal(creaPuenteRedes({ web:undefined, llama:null, puede:null }).enApp, false);
});
test('las redes se vinculan desde el CRM: cada una dice qué falta y su botón abre esa red en la app', async () => {
  const redes = [{ red:'instagram', situacion:'dentro', usuario:MALO }, { red:'facebook', situacion:'caducada', usuario:'1' }], h = pintaVinculos(redes, true, esc);
  assert.deepEqual([...h.matchAll(/data-pub-vincula="(\w+)" aria-label="(\w+)/g)].map(m => m[1] + ':' + m[2]), ['instagram:Abrir', 'facebook:Vincular', 'tiktok:Vincular']);
  assert.ok(!h.includes('<img'));assert.match(h, /código QR/);assert.equal(diceVinculo('facebook', { situacion:'sin_abrir', usuario:'1' })[3], 'Abrir');
  for (const s of ['cargando', 'fuera', 'caducada', 'sin_confirmar', 'otra_cuenta', 'verificacion', 'dentro']) assert.equal(diceVinculo('tiktok', { situacion:s }).length, 4, s);
  assert.match(pintaVinculos(null, false, esc), /app de Windows/);assert.ok(!pintaVinculos(null, false, esc).includes('button'), 'en la Mac no hay botón que no haga nada');assert.match(pintaVinculos(null, true, esc), /Abrir Redes/);
  let oye, avisos = 0, admin = true; const mandados = [], web = { postMessage:m => mandados.push(m), addEventListener:(_, f) => { oye = f; } };
  const p = creaPuenteRedes({ web, puede:() => admin, llama:async () => ({ ok:true }), alCambiar:() => avisos++ }), manda = cuentas => oye({ data:{ tipo:'dcarela.redes.estado', cuentas } });
  const ig = { red:'instagram', sucursal:'dcarela', usuario:'estudio', situacion:'dentro' };
  await manda([ig]);assert.equal(p.redes(), null, 'antes del saludo no se cree nada');await p.saluda();mandados.length = 0;
  await manda([ig, { ...ig, sucursal:'plaza-artesanal' }, { ...ig, red:'whatsapp' }, { ...ig, situacion:'constructor' }, null]);
  assert.deepEqual(p.redes(), [{ red:'instagram', situacion:'dentro', usuario:'estudio' }]);assert.equal(avisos, 1);assert.equal(mandados.length, 0, 'un estado no se contesta');
  p.abre('tiktok');p.abre();p.abre('https://otra');assert.deepEqual(mandados, [{ tipo:'dcarela.redes.abrir', red:'tiktok' }, { tipo:'dcarela.redes.abrir' }, { tipo:'dcarela.redes.abrir' }]);
  admin = false;assert.equal(p.redes(), null);
});
test('la pantalla está conectada en el índice y en el menú', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /publicaciones-view\.mjs\?v=573/);assert.match(html, /publicaciones-view\.css\?v=573/);assert.match(html, /redes-app-puente\.mjs\?v=573/);assert.match(html, /if \(id === 'publicaciones'\) return montaPublicaciones\(\);/);assert.match(html, /puenteRedes\.saluda\(\)/);
});
