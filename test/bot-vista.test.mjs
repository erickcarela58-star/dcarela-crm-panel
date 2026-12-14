import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {avisoDeLinea, pintaBot, pintaSeguimiento} from '../bot-view.mjs';

const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
const ahora = Date.parse('2026-12-07T15:00:00Z');
const nube = extra => ({modo:'active',apagadoPorDueno:false,conClaude:true,usdMes:1,topeUsd:15,mensajesMes:10,topeMensajes:900,combos:40,visto:ahora,...extra});
const datos = extra => ({puedeCambiar:true,conClaude:true,enHorario:true,actividad:[],nube:nube(),
  lineas:{oficial:{numero:'18495245620',modo:'active',usd:0,topeUsd:15},web:{numero:'18097575644',modo:'off',usd:0,topeUsd:15}},...extra});

test('la pantalla explica por qué una línea encendida no contesta', () => {
  const linea = {modo:'active'};
  assert.equal(avisoDeLinea('oficial', linea, datos(), ahora), '');
  assert.match(avisoDeLinea('oficial', linea, datos({nube:null}), ahora), /no ha confirmado/);
  assert.match(avisoDeLinea('oficial', linea, datos({nube:nube({modo:'off',apagadoPorDueno:true})}), ahora), /desde WhatsApp/);
  assert.match(avisoDeLinea('oficial', linea, datos({nube:nube({modo:'prueba'})}), ahora), /no ha aplicado/);
  assert.match(avisoDeLinea('oficial', linea, datos({nube:nube({combos:0})}), ahora), /no tiene precios/);
  assert.match(avisoDeLinea('oficial', linea, datos({nube:nube({conClaude:false})}), ahora), /Sin Claude/);
  assert.match(avisoDeLinea('oficial', linea, datos({nube:nube({visto:ahora-3600000})}), ahora), /Último dato/);
  assert.equal(avisoDeLinea('oficial', {modo:'off'}, datos({nube:null}), ahora), '');
});

test('no interpreta como HTML lo que escribió un cliente y solo el administrador puede cambiar el modo', () => {
  const malo = '<img src=x onerror=alert(1)>';
  const html = pintaBot(datos({puedeCambiar:false,actividad:[{conversation_id:'c1',estado:'sent',texto:malo,nombre:malo,at:'2026-12-07T14:00:00Z'}]}),
    [{id:'c2',nombre:malo,motivo:malo,desde:'2026-12-07T14:00:00Z'}], esc, ahora);
  assert.doesNotMatch(html, /<img/);
  assert.equal(html.match(/data-bot-modo="[a-z]+"[^>]* disabled/g).length, 6);
});

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
test('un envío oficial repetido tras un corte conserva su identificador', async () => {
  const inicio = html.indexOf('const ENVIOS_OFICIALES'), fin = html.indexOf('\n}\n', html.indexOf('async function llama(', inicio)) + 3;
  const vistos = [], respuestas = [{ok:false,red:true}, {ok:false,status:409}, {ok:true}, {ok:true}];
  const llama = runInNewContext(html.slice(inicio, fin) + '\nllama', {crypto, window:{}, llamaInterna: async c => { vistos.push(c.request_id); return respuestas.shift() || {ok:true}; }});
  const mensaje = {action:'sendText', conversation_id:'c1', body:'Hola'};
  for (let i = 0; i < 4; i++) await llama(mensaje);
  assert.equal(vistos[0], vistos[1], 'el reintento no puede salir como un mensaje nuevo');
  assert.notEqual(vistos[1], vistos[2], 'tras el aviso de duda, repetirlo es una decisión de la persona');
  assert.notEqual(vistos[2], vistos[3], 'dos mensajes iguales ya confirmados son dos mensajes');
  await llama({action:'data'});
  assert.equal(vistos[4], undefined);
});

test('v2.html es la misma aplicación que index.html', () => {
  assert.equal(readFileSync(new URL('../v2.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n'), html);
});

test('el seguimiento automático se ve, se cancela y no sale si el servidor no lo tiene', () => {
  assert.equal(pintaSeguimiento(null, esc), '');
  assert.equal(pintaSeguimiento({ok:false}, esc), '');
  const html = pintaSeguimiento({ok:true,puedeCambiar:false,activo:true,pendientes:[{conversation_id:'c1',nombre:'<img>',por_que:'Recibió los combos',estado:'programado',cuando:'2026-12-14T15:00:00Z'}]}, esc);
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /data-seg-cancela="c1"/);
  assert.equal(html.match(/data-seg="[a-z]+"[^>]* disabled/g).length, 2);
});
