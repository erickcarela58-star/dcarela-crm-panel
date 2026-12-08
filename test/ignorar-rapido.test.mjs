import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const fuente = html.match(/const MOTIVOS_RAPIDOS = [\s\S]*?\nfunction ignorarRapido\(c\)\{[\s\S]*?\n}\n/)[0];

function monta(respuesta){
  const llamadas = [], pasos = [];
  const { guardaIgnorar, ignorarRapido } = new Function('llama', 'avisa', 'recalculaVisibles', 'pintaChats', 'sel',
    'pintaModoChat', 'pintaFichaActual', 'abreModal', fuente + 'return { guardaIgnorar, ignorarRapido };')(
    async cuerpo => { llamadas.push(cuerpo); return respuesta; }, t => pasos.push(t), () => pasos.push('recalcula'),
    () => pasos.push('lista'), null, () => {}, () => {}, () => pasos.push('modal'));
  return { guardaIgnorar, ignorarRapido, llamadas, pasos };
}

test('ignorar marca el número entero y actualiza la lista al momento', async () => {
  const m = monta({ ok: true, hechas: 1 }), c = { _id: 'a' };
  await m.guardaIgnorar(c, { operation: 'mark', kind: 'familia' }, 'Ignorado');
  assert.deepEqual(m.llamadas[0], { action: 'ignore', conversation_id: 'a', alcance: 'numero', operation: 'mark', kind: 'familia' });
  assert.ok(c.ignored_at);
  assert.equal(c.ignored_kind, 'familia');
  assert.deepEqual(m.pasos, ['recalcula', 'lista', 'Ignorado']);
});

test('si el servidor falla, la ficha no cambia', async () => {
  const m = monta({ ok: false, error: 'sin permiso' }), c = { _id: 'a' };
  await m.guardaIgnorar(c, { operation: 'mark', kind: 'otro' }, 'Ignorado');
  assert.equal(c.ignored_at, undefined);
  assert.deepEqual(m.pasos, ['No se pudo']);
});

test('en un chat ya ignorado el mismo botón restaura sin preguntar', async () => {
  const m = monta({ ok: true, hechas: 1 }), c = { _id: 'a', ignored_at: '2026-12-08T00:00:00Z', ignored_kind: 'personal' };
  await m.ignorarRapido(c);
  assert.equal(m.llamadas[0].operation, 'unmark');
  assert.equal(c.ignored_at, null);
  assert.ok(!m.pasos.includes('modal'));
});

test('Ignorar está a la vista en la cabecera del chat y en la ficha', () => {
  assert.match(html, /id="btnIgnorar"/);
  assert.match(html, /accion\('ignorar'/);
});
