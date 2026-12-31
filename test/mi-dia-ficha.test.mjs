import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHTML } from 'linkedom';
import { createMiDia, pintaEsperan, pintaTareas, tareasDeHoy } from '../mi-dia-view.mjs';
import { comoTrabaja, AGENTES } from '../agentes-view.mjs';

const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' })[c]);
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const vuelta = () => new Promise(r => setTimeout(r));

test('Hoy enseña lo vencido, lo de hoy y lo que no tiene fecha; lo de mañana espera', () => {
  const t = [['a', '2026-12-31'], ['b', null], ['c', '2026-12-30'], ['d', '2026-12-29']].map(([id, fecha_limite]) => ({ id, titulo:id + '<i>', fecha_limite, estado:'pendiente' }));
  assert.deepEqual(tareasDeHoy([...t, { id:'e', estado:'completada' }], '2026-12-30').map(x => x.id), ['d', 'c', 'b']);
  const h = pintaTareas({ tareas:t, personas:[] }, esc, '2026-12-30');
  assert.match(h, /Atrasada/); assert.match(h, /Ver las próximas \(1\)/); assert.doesNotMatch(h, /<i>/);
  assert.match(pintaTareas({ error:true }, esc, ''), /No se pudieron leer/);
});
test('lo que está en cero no ocupa sitio en Hoy', () => {
  const h = pintaEsperan({ personas:[], sinResponder:0, sesiones:0 }, esc);
  assert.doesNotMatch(h, /<button/); assert.match(pintaEsperan({ personas:[], sinResponder:2, sesiones:0 }, esc), /2<\/b> chats sin contestar/);
});
test('marcar hecha quita la tarea solo si el servidor lo guardó', async () => {
  const { document } = parseHTML('<html><body><div id="r"></div></body></html>'), raiz = document.getElementById('r'), avisos = []; let guarda = false;
  const v = createMiDia({ esc, llama:async c => c.action === 'tareasLista' ? { ok:true, tareas:guarda ? [] : [{ id:'k', titulo:'Barrer', estado:'pendiente' }], personas:[] } : { ok:guarda, error:'no' }, avisa:(...a) => avisos.push(a), ve() {}, abreChat() {}, verSinResponder() {}, verDetalle() {},
    clientes:() => ({ personas:[], sinResponder:0, sesiones:0 }), piden:() => 2, visible:() => false });
  raiz.innerHTML = v.html; v.monta(raiz); await v.carga(); assert.equal(v.cuenta(), 3);
  raiz.querySelector('[data-dia-hecha]').click(); await vuelta(); assert.equal(v.cuenta(), 3); assert.equal(avisos.length, 1);
  guarda = true; raiz.querySelector('[data-dia-hecha]').click(); await vuelta(); assert.equal(v.cuenta(), 2);
});
test('desde el chat, borrar una cotización viva nunca es definitivo y antes se sabe si está en la Caja', () => {
  const f = html.slice(html.indexOf('async function clicCotizaciones'), html.indexOf('function montaLimpieza'));
  assert.match(f, /definitivo = borrarIds\.every\(id => suyas\.get\(id\)\?\.estado === 'anulada'\)/);
  assert.ok(f.indexOf('await compruebaCaja(') > 0 && f.indexOf('await compruebaCaja(') < f.indexOf("action: 'cotizacionBorrar'"));
});
test('la búsqueda de clientes no se anuncia si el servidor no la tiene', () => {
  const a = AGENTES.find(x => x.clave === 'mercado');
  assert.equal(comoTrabaja(a, {}), null); assert.deepEqual(comoTrabaja(a, { sinEquipo:true }), ['mal', 'Falta instalarlo']);
  assert.deepEqual(comoTrabaja(a, { equipo:{ encendido:false } }), ['medio', 'Apagado']); assert.equal(comoTrabaja(a, { equipo:{ encendido:true, corredor:{ estado:'caido' } } })[0], 'mal');
});
test('Instagram, Messenger y Marketplace abren Conversaciones en su canal, no una pestaña de Meta', () => {
  const menu = html.slice(html.indexOf('const canalDelMenu'), html.indexOf('MENU = agrupaMenu(disponibles)'));
  assert.match(menu, /href="#conversations" data-bandeja="' \+ a\.canal/); assert.doesNotMatch(menu, /_blank/);
  const accesos = html.slice(html.indexOf('const ACCESOS_META'), html.indexOf('function accesoMeta'));
  assert.deepEqual([...accesos.matchAll(/canal:'(\w+)'/g)].map(m => m[1]), ['instagram', 'facebook', 'marketplace']);
  assert.match(html, /saltaAFiltro\('can:' \+ bandeja\.dataset\.bandeja\); ve\('conversations'\); vuelveALaLista\(\); pintaChats\(\)/);
});
test('borrar desde el chat: refresca la ficha, no toca la selección de la otra pantalla y no confunde un permiso negado con «la Caja no la tiene»', async () => {
  const f = html.slice(html.indexOf('async function clicCotizaciones'), html.indexOf('function montaLimpieza'));
  assert.match(f, /suyas\.get\(h\.id\)/); assert.match(f, /if \(!deChat\) COTZ\.sel\.clear\(\)/); assert.match(f, /return recarga\(\);\s*\}\s*\}\s*$/);
  const codigo = html.slice(html.indexOf('async function compruebaCaja'), html.indexOf('async function mandaALaCaja'));
  const con = r => new Function('CRM_WEB_RECUPERADO', 'NEGOCIO', 'NEGOCIO_PRINCIPAL', 'cotzEnCaja', 'COTZ', codigo + ';return compruebaCaja;')(true, 'a', 'a', async () => r, { enCaja:[] });
  const fila = [{ conversation_id:'u' }];
  assert.equal(await con({ ok:true, lista:[] })(fila), ''); assert.equal(await con({ ok:false, r:{ status:404 } })(fila), '');
  assert.match(await con({ ok:false, r:{ status:403 } })(fila), /administrador/); assert.match(await con({ ok:false, r:{ status:503 } })(fila), /nuevo/); assert.match(await con({ ok:false })(fila), /nuevo/);
  assert.ok(f.indexOf('const enLaCaja') < f.indexOf("action: 'cotizacionBorrar'"));
});
