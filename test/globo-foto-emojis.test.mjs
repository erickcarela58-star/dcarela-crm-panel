import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const lee = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('la tipografía de emojis va delante de las del sistema en todas las familias del panel', () => {
  const css = lee('css/erikc-premium.css');
  for (const v of ['--tipo', '--f-serif', '--f-mono']) {
    const familias = css.match(new RegExp(v + ':([^;]+);'))[1].split(',').map(x => x.trim());
    assert.equal(familias[1], '"CRM Emoji"', v);
  }
});

test('el ancho máximo de la foto del globo no usa porcentajes', () => {
  const ancho = lee('crm-chat.css').match(/\.globo \.mmedia\{max-width:([^}]+)\}/)[1];
  assert.doesNotMatch(ancho, /%/);
});
