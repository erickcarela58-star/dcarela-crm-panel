import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

for (const page of ['index.html', 'v2.html']) {
  const html = readFileSync(new URL(`../${page}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const start = html.indexOf('async function pintaUsuarios(');
  const end = html.indexOf('\n}\n', start) + 3;
  assert.ok(start >= 0 && end > start);

  test(`${page} ofrece acciones solo para cuentas gestionables`, async () => {
    const users = [
      {display_name: 'Dueño de prueba', role: 'admin', active: true},
      {display_name: 'Agente de prueba', user_id: 'fixture_agent', role: 'agent', active: true},
    ];
    const cont = {innerHTML: ''}, alta = {hidden: true};
    let soloLectura = true, altaCableada = 0;
    const draw = runInNewContext(html.slice(start, end) + '\npintaUsuarios', {
      $: id => ({cfgUsuarios: cont, cfgUsuarioAlta: alta})[id],
      llama: async () => ({ok: true, users, solo_lectura: soloLectura}),
      cableaUsuarios: () => { altaCableada++; },
      pintaAuditoria: () => {},
      cableaEquipo: () => {},
      cableaBajaLista: () => {},
      esc: String,
    });
    await draw(true);
    assert.equal(alta.hidden, true);
    assert.doesNotMatch(cont.innerHTML, /data-(rol|activo|clave)=/);
    soloLectura = false;
    await draw(true);
    assert.equal(alta.hidden, false);
    assert.equal(altaCableada, 1);
    for (const action of ['rol', 'activo', 'clave']) {
      assert.deepEqual([...cont.innerHTML.matchAll(new RegExp(`data-${action}="([^"]*)"`, 'g'))].map(match => match[1]), ['fixture_agent']);
    }
    assert.match(html, /id="uNuevaClave" type="password" minlength="10"/);
    assert.match(readFileSync(new URL('../config-view.mjs', import.meta.url), 'utf8'), /id="uClave" type="password" minlength="10"/);
  });
}
