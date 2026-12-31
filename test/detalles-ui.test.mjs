import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { puntoEn, montaDetalles } from '../detalles-ui.mjs';

test('la tinta nace donde entra el cursor y nunca fuera del botón', () => {
  const caja = { left: 100, top: 50, width: 200, height: 40 };
  assert.deepEqual(puntoEn(caja, 150, 60), { mx: '25%', my: '25%' });
  assert.deepEqual(puntoEn(caja, 20, 500), { mx: '0%', my: '100%' });
});

test('solo marca botones, y con el dedo no hace nada', () => {
  const { document, window } = parseHTML('<html><body><button class="btn-solido"><b>Enviar</b></button><p>Texto</p></body></html>');
  montaDetalles(document);
  const boton = document.querySelector('button'); boton.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 40 });
  const pasa = (el, pointerType) => { const e = new window.Event('pointerover', { bubbles: true }); Object.assign(e, { pointerType, clientX: 50, clientY: 0 }); el.dispatchEvent(e); };
  pasa(document.querySelector('p'), 'mouse'); pasa(boton, 'touch'); assert.equal(boton.style.getPropertyValue('--mx') || '', '');
  pasa(document.querySelector('b'), 'mouse'); assert.equal(boton.style.getPropertyValue('--mx'), '50%');
});

test('ninguna regla al pasar el cursor apaga la tinta de los botones', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../css/erikc-premium.css', import.meta.url), 'utf8');
  const malas = css.match(/\.btn-(?:solido|linea)[^{}]*:hover[^{}]*\{[^}]*\bbackground:[^}]*\}/g) || [];
  assert.deepEqual(malas, [], 'use background-color: «background:» borra la tinta y el texto queda invisible');
});

test('ningún botón con tinta usa el atajo background transparente', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../css/erikc-premium.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /\.btn-(?:linea\.danger|solido\.peligro)\{[^}]*\bbackground:/);
  assert.match(css, /background:var\(--thumb-bg\)!important;color:var\(--thumb-fg\)!important/);
});
