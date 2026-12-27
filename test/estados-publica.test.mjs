import test from 'node:test';
import assert from 'node:assert/strict';
import { REDES, motivoDeRed, textoDeRedes } from '../estados-publica.mjs';
const red = id => REDES.find(x => x.id === id);
const lista = { instagram: { lista: true }, facebook: { lista: true }, tiktok: { lista: false, motivo: 'Falta conectar la cuenta' } };
const fotos = n => Array.from({ length: n }, () => ({ video: false }));

test('una red sin conectar no se puede marcar y dice por qué', () => {
  assert.equal(motivoDeRed(red('tiktok'), { redes: lista, piezas: fotos(1) }), 'Falta conectar la cuenta');
  assert.equal(motivoDeRed(red('instagram_historia'), { redes: null, piezas: fotos(1) }), 'Comprobando…');
  assert.equal(motivoDeRed(red('instagram_historia'), { redes: {}, piezas: fotos(1) }), 'No disponible');
});
test('la publicación con varias piezas admite hasta 10 fotos y ningún video; la historia admite todas', () => {
  const muro = red('instagram_muro'), historia = red('facebook_historia');
  assert.equal(motivoDeRed(muro, { redes: lista, piezas: fotos(10) }), '');
  assert.match(motivoDeRed(muro, { redes: lista, piezas: fotos(11) }), /Hasta 10/);
  assert.match(motivoDeRed(muro, { redes: lista, piezas: [...fotos(1), { video: true }] }), /solo fotos/);
  assert.equal(motivoDeRed(muro, { redes: lista, piezas: [{ video: true }] }), '');
  assert.equal(motivoDeRed(historia, { redes: lista, piezas: [...fotos(20), { video: true }] }), '');
});
test('el resultado de cada red se lee en español con su motivo', () => {
  assert.deepEqual(textoDeRedes([{ red: 'instagram_muro', estado: 'publicada', error: '' }, { red: 'facebook_historia', estado: 'fallo', error: 'Sin permiso' }]),
    ['Instagram (publicación): publicada', 'Facebook (historia): no salió. Sin permiso']);
  assert.deepEqual(textoDeRedes([{ red: 'facebook_historia', estado: 'retenida', error: 'Retenida: falta confirmar' }]),
    ['Facebook (historia): esperando el permiso del cliente. Retenida: falta confirmar']);
});
