import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { creaCanales, filasDeConectar, pintaConectar, pintaTabla, controlesLinea } from '../canales-view.mjs';
import { creaPuenteRedes } from '../redes-app-puente.mjs';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
const p = { status:'disconnected' }, numero = '809-757-5644', publica = { facebook:{ lista:true }, instagram:{ lista:true } };

test('dentro de la app cada red tiene un botón y dice cómo está su sesión', () => {
  const filas = filasDeConectar({ p, numero, publica, enApp:true, redes:[{ red:'facebook', situacion:'dentro', usuario:'<x>' }, { red:'instagram', situacion:'fuera', usuario:'' }] });
  assert.deepEqual(filas.map(f => [f.id, f.boton]), [['linea', 'Vincular'], ['whatsapp', 'Abrir'], ['facebook', 'Abrir'], ['instagram', 'Iniciar sesión'], ['tiktok', 'Abrir']]);
  assert.deepEqual(filas[2].estados.map(e => e.texto), ['El CRM ya publica aquí', 'Sesión abierta']);
  const html = pintaConectar(filas, { esc, logos:{}, enApp:true });
  assert.ok(html.includes('&lt;x&gt;') && !html.includes('<x>'));assert.doesNotMatch(html, /abra el programa/);
});

test('en un navegador no hay botones que no harían nada: dice dónde se entra', () => {
  const filas = filasDeConectar({ p:{ status:'connected', host_online:true }, numero, publica }), html = pintaConectar(filas, { esc, logos:{}, enApp:false });
  assert.deepEqual(filas.map(f => f.boton), ['Administrar', '', '', '', '']);
  assert.doesNotMatch(html, /data-entra-red/);assert.match(html, /abra el programa <b>D' Carela CRM<\/b> en la computadora principal del estudio/);
});

test('vincular el número es lo primero, y los controles quedan fuera de la tabla', () => {
  const c = controlesLinea({ esc, numero:'18097575644' }), html = pintaTabla([], { esc, logos:{}, webAbierto:true, controles:c });
  assert.ok(c.indexOf('id="bridgePairBtn"') < c.indexOf('id="bridgeActivateBtn"') && c.indexOf('id="bridgeCodePanel"') < c.indexOf('id="bridgeActivateBtn"'));
  assert.ok(html.indexOf('id="bridgePairBtn"') < html.indexOf('<table'));assert.equal(html.split('id="cnLineaWeb"').length, 2);
});

test('el botón pide a la app esa red; el de la línea lleva a generar el código', async () => {
  const abiertas = [], cosas = { bridgePairBtn:{ focus() { cosas.foco = true; } }, cnLineaWeb:{ hidden:true, scrollIntoView() { cosas.baja = true; } }, cnConectar:{ innerHTML:'' },
    canalesLista:{ firstElementChild:null, innerHTML:'', querySelector:() => null } };
  let redes = null;
  const vista = creaCanales({ $:id => cosas[id], esc, llama:async () => ({ ok:false }), chats:() => [], canalDe:() => '', telefono:String, logos:{}, accesos:{}, numeroOficial:'', numeroWeb:'', redesActivas:() => false,
    leidoMarketplace:async () => '', motivoPausa:() => '', linea:{ pon() {} }, app:{ dentro:() => true, puede:() => true, redes:() => redes, abre:r => abiertas.push(r) } });
  await vista.pinta();
  const toca = dataset => cosas.canalesLista.onclick({ target:{ closest:() => ({ dataset }) } });
  await toca({ entraRed:'whatsapp' });await toca({ vinculaLinea:'' });
  assert.deepEqual(abiertas, ['whatsapp']);assert.ok(cosas.foco && cosas.baja && cosas.cnLineaWeb.hidden === false);
  redes = [{ red:'instagram', situacion:'dentro', usuario:'estudio' }];vista.refrescaRedes();
  assert.match(cosas.cnConectar.innerHTML, /Instagram · estudio/);
});

test('la app recibe WhatsApp Web como red que se puede abrir, y nada inventado', () => {
  const van = [], web = { postMessage:m => van.push(m), addEventListener() {} }, puente = creaPuenteRedes({ llama:async () => null, web, puede:() => true });
  puente.abre('whatsapp');puente.abre('otra');
  assert.deepEqual(van, [{ tipo:'dcarela.redes.abrir', red:'whatsapp' }, { tipo:'dcarela.redes.abrir' }]);
});

test('sin respuesta no afirma que la línea esté sin vincular, y si está vinculada ofrece administrarla', () => {
  const [muda] = filasDeConectar({ p:{}, sabido:false, numero });
  assert.equal(muda.estados[0].texto, 'No se pudo comprobar');
  assert.equal(muda.boton, 'Administrar');
  for (const viva of [{ state:'ready' }, { status:'connected' }, { connected:true }]) assert.equal(filasDeConectar({ p:viva, numero })[0].boton, 'Administrar');
  assert.equal(filasDeConectar({ p:{ status:'disconnected' }, numero })[0].boton, 'Vincular');
});

test('la fila de la línea cambia cuando el sondeo dice que ya se vinculó, y nadie sin permiso ve botones de las redes', async () => {
  const { document } = parseHTML('<html><body><div id="canalesLista"></div></body></html>'), previo = globalThis.document;
  globalThis.document = document;
  try {
    const vista = creaCanales({ $:id => document.getElementById(id), esc:x => String(x), llama:async a => a.action === 'bridgeStatus' ? { ok:true, bridge:{ status:'disconnected' } } : { ok:false }, avisa() {}, ve() {}, filtra() {},
      canalDe:() => '', telefono:x => x, chats:() => [], logos:{}, accesos:{}, numeroOficial:'1', numeroWeb:'2', redesActivas:() => false, leidoMarketplace:async () => '', motivoPausa:() => '',
      linea:{ pon() {} }, app:{ dentro:() => true, puede:() => false, redes:() => null, abre() {} } });
    await vista.pinta();
    const lista = document.getElementById('cnConectar');
    assert.match(lista.innerHTML, /Sin vincular/); assert.doesNotMatch(lista.innerHTML, /data-entra-red/);
    vista.refrescaRedes({ status:'connected', host_online:true });
    assert.match(lista.innerHTML, /Conectado/); assert.doesNotMatch(lista.innerHTML, /Sin vincular/);
    assert.equal(document.querySelector('[data-canal="whatsapp_qr"] .cn-estado').textContent, 'Conectado');
  } finally { globalThis.document = previo; }
});

test('sin respuesta, la lista y la tabla dicen lo mismo: no se pudo comprobar', async () => {
  const { document } = parseHTML('<html><body><div id="canalesLista"></div></body></html>');
  const vista = creaCanales({ $:id => document.getElementById(id), esc:x => String(x), llama:async () => ({ ok:false }), avisa() {}, ve() {}, filtra() {},
    canalDe:() => '', telefono:x => x, chats:() => [], logos:{}, accesos:{}, numeroOficial:'1', numeroWeb:'2', redesActivas:() => false, leidoMarketplace:async () => '', motivoPausa:() => '', linea:{ pon() {} } });
  await vista.pinta();
  assert.match(document.getElementById('cnConectar').innerHTML, /No se pudo comprobar/);
  assert.equal(document.querySelector('[data-canal="whatsapp_qr"] .cn-estado').textContent, 'No se pudo comprobar');
});
