import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';
import { PASOS_MANUAL, pasosPara, creaManual } from '../manual-hablado.mjs';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const espera = (ms = 20) => new Promise(r => setTimeout(r, ms));
function monta({ ve = () => {}, puedeVer = () => true, falla = false } = {}) {
  const { document } = parseHTML('<html><body><nav id="nav"><div class="grupo-menu"></div><a data-vista="agenda"></a><a data-vista="hoy"></a></nav><div id="filtros"></div><button id="btnQueHacer"></button></body></html>');
  for (const n of document.querySelectorAll('*')) n.getBoundingClientRect = () => ({ top: 10, left: 10, right: 60, bottom: 40, width: 50, height: 30 });
  const idas = [], audios = [], fin = []; let vista = 'conversations';
  const manual = creaManual({ esc, doc: document, espera: 5, puedeVer, vista: () => vista, ve: v => { vista = v; idas.push(v); ve(v); }, alTerminar: c => fin.push(c),
    voz: id => { const a = { id, pausas: 0, play: () => falla ? Promise.reject(new Error('sin permiso')) : Promise.resolve(), pause() { a.pausas++; } }; audios.push(a); return a; } });
  return { document, manual, va: v => { vista = v; manual.alCambiarVista(); }, idas, audios, fin, pulsa: s => document.querySelector(s).dispatchEvent(new document.defaultView.Event('click', { bubbles: true })) };
}

test('cada paso tiene su voz grabada y el manual entero cabe en dos minutos', () => {
  for (const p of PASOS_MANUAL) assert.ok(fs.statSync(new URL('../ayudas/voz/' + p.id + '.mp3', import.meta.url)).size > 4000, p.id);
  const palabras = PASOS_MANUAL.reduce((n, p) => n + p.texto.split(/\s+/).length, 0);
  assert.ok(palabras >= 200 && palabras <= 300, String(palabras));
  assert.equal(new Set(PASOS_MANUAL.map(p => p.id)).size, PASOS_MANUAL.length);
});

test('quien no tiene una pantalla no oye hablar de ella', () => {
  const ids = pasosPara(v => v !== 'agenda').map(p => p.id);
  assert.ok(!ids.includes('agenda') && !ids.includes('agenda-ir') && !ids.includes('hoy-ir'));
  assert.ok(ids.includes('hoy') && ids.includes('final'));
});

test('al acabar la voz pasa solo; donde le toca a la persona espera, y su toque la lleva', async () => {
  const m = monta(); assert.equal(m.manual.empieza(), true); await espera();
  assert.equal(m.audios.at(-1).id, 'bienvenida'); m.audios.at(-1).onended(); await espera(520);
  assert.equal(m.audios.at(-1).id, 'chats');
  for (let k = 0; k < 3; k++) { m.pulsa('[data-mh-sigue]'); await espera(); }
  assert.equal(m.audios.at(-1).id, 'agenda-ir'); m.audios.at(-1).onended(); await espera(520);
  assert.equal(m.audios.at(-1).id, 'agenda-ir'); assert.deepEqual(m.idas, []);
  m.pulsa('[data-mh-sigue]'); await espera(160); assert.deepEqual(m.idas, ['agenda']); assert.equal(m.audios.at(-1).id, 'agenda');
  m.manual.cierra(); assert.equal(m.document.querySelector('.mh'), null); assert.deepEqual(m.fin, [false]);
});

test('si el navegador frena la voz, se lee y se avanza a mano; al llegar al final queda visto', async () => {
  const m = monta({ falla: true }); m.manual.empieza(); await espera();
  assert.equal(m.document.querySelector('.mh-voz').hidden, false);
  for (let k = 0; k < PASOS_MANUAL.length; k++) { m.pulsa('[data-mh-sigue]'); await espera(160); }
  assert.equal(m.manual.abierto(), false); assert.deepEqual(m.fin, [true]);
});

test('el manual no llama al servidor ni abre chats, y las dos páginas lo ofrecen', () => {
  const codigo = fs.readFileSync(new URL('../manual-hablado.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(codigo, /llama\(|fetch\(|\.click\(\)/);
  for (const f of ['index.html', 'v2.html']) { const h = fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'); assert.match(h, /creaManual\(/); assert.match(h, /ayudaManual/); }
});

test('si la persona se va a otra pantalla el manual se calla y se cierra, y el tabulador no sale del cartel', async () => {
  const m = monta(); m.manual.empieza(); await espera();
  const tab = new m.document.defaultView.Event('keydown', { bubbles: true, cancelable: true }); tab.key = 'Tab';
  m.document.dispatchEvent(tab); assert.equal(tab.defaultPrevented, true);
  m.manual.alCambiarVista(); assert.equal(m.manual.abierto(), true);
  const voz = m.audios.at(-1); m.va('dashboard');
  assert.equal(m.manual.abierto(), false); assert.ok(voz.pausas > 0); assert.equal(voz.onended, null);
});

test('un audio que falla no calla los siguientes', async () => {
  const m = monta(); m.manual.empieza(); await espera(); m.audios.at(-1).onerror();
  assert.equal(m.document.querySelector('.mh-voz').hidden, false);
  m.pulsa('[data-mh-sigue]'); await espera(); assert.equal(m.document.querySelector('.mh-voz').hidden, true);
  assert.equal(m.document.querySelector('[data-mh-pausa]').getAttribute('aria-label'), 'Pausar');
});
