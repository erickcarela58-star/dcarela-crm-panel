import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sigueAlFinal } from '../chat-tareas.mjs';

const lee = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8'), html = lee('index.html');
test('un aviso que le quita alto al hilo no tapa el último mensaje, y a quien leía arriba no lo mueve', () => {
  let avisa; class Observa { constructor(f) { avisa = f; } observe() {} }
  const hilo = { scrollHeight:1000, clientHeight:400, scrollTop:600 };
  sigueAlFinal(hilo, Observa); hilo.clientHeight = 330; avisa(); assert.equal(hilo.scrollTop, 1000);
  const arriba = { scrollHeight:1000, clientHeight:400, scrollTop:100 };
  sigueAlFinal(arriba, Observa); arriba.clientHeight = 330; avisa(); assert.equal(arriba.scrollTop, 100);
  assert.equal(sigueAlFinal(null, Observa), null);
});
// 30/12, el dueño: «el chat debe estar justo como estaba antes, con todos sus botones». Es el de la 583: nada se esconde en «Filtros» ni en «⋯».
test('la lista enseña todos sus filtros y no los guarda detrás de otro botón', () => {
  assert.match(html, /\[\['todos','Todos'\],\['sinleer','Sin leer'\],\['sinresp','Sin responder'\],\['humano','Humano'\],\['bot','Bot'\]/);
  assert.doesNotMatch(html, /filtrosMas|eligeVarios|con-mas/); assert.match(html, /placeholder="Buscar nombre, teléfono o mensaje…"/);
});
test('Atendido e Ignorar siguen en la cabecera aunque sea estrecha', () => {
  const css = lee('crm-chat.css') + lee('css/mesa.css') + lee('css/erikc-premium.css') + lee('crm-rediseno.css');
  assert.doesNotMatch(css, /#btn(Atendido|Ignorar)[^{}]*\{[^}]*display:\s*none/); assert.doesNotMatch(html, /masAtendido|masIgnorar/);
  assert.match(lee('crm-chat.css'), /#btnAtendido::before\{content:"✓"/); assert.match(lee('crm-chat.css'), /#btnIgnorar::before\{content:"⊘"/);
});
test('la ficha es la de antes: mismo título, mismos apartados y sus cinco accesos', () => {
  assert.deepEqual([...html.matchAll(/\+ accion\('(\w+)'/g)].map(m => m[1]), ['agendar', 'cotizar', 'combos', 'recordar', 'ignorar']);
  assert.match(html, /<b>Ficha<\/b>/); assert.match(html, /\['datos', 'Datos del lead', /); assert.match(html, /\['notas', 'Notas internas', /);
  assert.doesNotMatch(html, /CHAT_TAREAS|FICHA_TRATO|ficha-trato/);
});
test('preguntar por el permiso de las fotos se ve sin abrir ningún menú', () => {
  assert.doesNotMatch(lee('css/mesa.css') + lee('permiso-fotos.css'), /\.pf-fila:not\(/);
});
