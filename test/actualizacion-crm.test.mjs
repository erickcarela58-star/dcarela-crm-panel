import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {installVersionUpdater} from '../crm-version.mjs';

const version = n => `2026-12-03-crm-v${n}-actualizacion`;
const fixtureButton = () => ({addEventListener(event, listener) { this[event] = listener; }});

test('ambas páginas anuncian exactamente la versión del manifiesto', () => {
  const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
  const manifest = JSON.parse(read('app-version.json'));
  for (const filename of ['index.html', 'v2.html']) {
    const html = read(filename);
    assert.equal(/const VERSION_CARGADA = '([^']+)'/.exec(html)?.[1], manifest.version);
    assert.match(html, /installVersionUpdater\(\{button:\$\('version'\), loaded:VERSION_CARGADA\}\)/);
  }
});

test('un clic consulta la última versión y conserva la ruta y el chat', async () => {
  const arrivals = [version(502), version(503)];
  const target = [];
  const button = fixtureButton();
  const update = installVersionUpdater({button, loaded:version(501), clock:()=>100,
    page:{href:'https://crm.example/v2.html?chat=propio&v=anterior#mensajes',replace:url=>target.push(url)},
    request:async (url,options)=>{
      assert.equal(url.pathname,'/app-version.json');
      assert.equal(options.cache,'no-store');
      return {ok:true,json:async()=>({version:arrivals.shift()})};
    }});
  await update();
  assert.match(button.textContent, /versión nueva/);
  await button.click();
  assert.deepEqual(target, ['https://crm.example/v2.html?chat=propio&v='+version(503)+'&_actualiza=100#mensajes']);
});

test('el manifiesto igual o anterior no produce otro aviso al abrir la última página', async () => {
  let available = version(503);
  const button = fixtureButton();
  const update = installVersionUpdater({button,loaded:available,
    page:{href:'https://crm.example/',replace:()=>assert.fail('no debe navegar')},
    request:async()=>({ok:true,json:async()=>({version:available})})});
  await update();
  assert.equal(button.textContent,'v '+version(503));
  available = version(502);
  await update();
  assert.equal(button.className,'version');
  await button.click();
});
