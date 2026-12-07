import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

for (const page of ['index.html', 'v2.html']) {
  const html = readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
  const start = html.indexOf('function cambiaMensajePropio(');
  const end = html.indexOf('function abreReaccion(', start);
  assert.ok(start >= 0 && end > start);

  const panel = (reply, recovered = true) => {
    const calls = [];
    const change = runInNewContext(html.slice(start, end) + '\ncambiaMensajePropio', {
      CRM_WEB_RECUPERADO: recovered,
      crypto: {randomUUID: () => 'd939b2ab-3421-4ab7-b650-eb7d111d8d58'},
      endpointWeb: name => name,
      setTimeout: fn => fn(),
      llama: async (body, options) => {
        calls.push({...body, endpoint: options?.endpoint});
        return reply(body);
      },
    });
    return {change, calls};
  };

  test(`${page} verifica el mismo retiro tras una respuesta incierta`, async () => {
    const {change, calls} = panel(body => body.action === 'ownMsg'
      ? {ok: false, status: 504} : {ok: true, status: 'done'});
    assert.equal((await change('mensaje-1', 'revoke', 'Duplicado')).ok, true);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].action, 'ownMsg');
    assert.equal(calls[0].reason, 'Duplicado');
    assert.equal(calls[0].endpoint, 'crmWebSend');
    assert.equal(calls[1].action, 'own_msg_status');
    assert.equal(calls[1].request_id, calls[0].request_id);
  });

  test(`${page} espera el acuse y conserva la ruta heredada`, async () => {
    const modern = panel(body => ({ok: true, status: body.action === 'ownMsg' ? 'queued' : 'failed'}));
    assert.equal((await modern.change('mensaje-1', 'edit', 'Corregido')).ok, false);
    assert.equal(modern.calls.filter(call => call.action === 'ownMsg').length, 1);

    const legacy = panel(() => ({ok: true, enviado: true}), false);
    assert.equal((await legacy.change('mensaje-1', 'edit', 'Corregido')).enviado, true);
    assert.deepEqual(legacy.calls, [{action: 'ownMsg', operation: 'edit', message_id: 'mensaje-1', text: 'Corregido', endpoint: undefined}]);
  });

  test(`${page} habilita las acciones disponibles y conserva los límites del menú`, () => {
    const anchor = html.indexOf("const globo = b.closest('[data-msg]');");
    const begin = html.indexOf("const menu = document.createElement('div');", anchor);
    const stop = html.indexOf('globo.appendChild(menu);', begin);
    assert.ok(anchor >= 0 && begin > anchor && stop > begin);

    const shown = (available, direction = 'out', minutesAgo = 1) => {
      const buttons = new Map();
      const menu = {
        set innerHTML(value) {
          for (const [, name] of value.matchAll(/data-op="([^"]+)"/g)) buttons.set(name, {name, dataset: {}, disabled: false});
        },
        querySelectorAll(selector) {
          const exclusions = [...selector.matchAll(/:not\(\[data-op="([^"]+)"\]\)/g)].map(match => match[1]);
          return [...buttons.values()].filter(button => !exclusions.includes(button.name));
        },
      };
      runInNewContext(html.slice(begin, stop), {
        document: {createElement: () => menu},
        m: {wamid: 'msg-ficticio', direction, msg_type: 'text', created_at: new Date(Date.now() - minutesAgo * 60_000).toISOString()},
        canalDe: () => 'whatsapp_qr', sel: {},
        infoEliminado: () => false, redSocial: () => false, seReacciona: () => available,
        CRM_WEB_RECUPERADO: true,
        ACCIONES_MENSAJE_WEB: {reactions: available, own_messages: available},
      });
      return buttons;
    };

    const own = shown(true);
    for (const name of ['reaccionar', 'editar', 'retirar']) assert.equal(own.get(name)?.disabled, false);
    for (const name of ['reenviar', 'citar']) assert.equal(own.get(name)?.disabled, false);
    // Eliminar solo en el CRM no existe en el servidor nuevo: no se ofrece.
    assert.equal(own.has('borrar'), false);
    for (const name of ['reaccionar', 'editar', 'retirar']) assert.equal(shown(false).has(name), false);
    assert.equal(shown(true, 'in').has('editar'), false);
    assert.equal(shown(true, 'out', 20).has('editar'), false);
    assert.equal(shown(true, 'out', 20).get('retirar')?.disabled, false);
  });
}
