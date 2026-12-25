// Ejecutar con NODE_PATH apuntando a una instalación de linkedom. Los datos son inventados y no hay red.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createEstudios, informeHtml, pintaEstudios } from '../estudios-view.mjs';

const { parseHTML } = createRequire(import.meta.url)('linkedom');
const esc = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
const MALO = '<img src=x onerror=alert(1)>';
const estudio = (estado, extra = {}) => ({ id:'e-' + estado, url:'https://ejemplo.com/', dominio:'ejemplo.com', estado, dice:'Frase de ' + estado, pedido:'2026-12-24T14:00:00Z', fin:null, ...extra });
const DATOS = (extra = {}) => ({ ok:true, encendido:true, puede_cambiar:true, al_dia:3, quedan_hoy:2, corredor:{ estado:'bien', dice:'ERICK respondió hace poco.' }, estudios:[], ...extra });
const HTML = (d, v) => parseHTML('<html><body>' + pintaEstudios(d, esc, v) + '</body></html>').document;
const espera = () => new Promise(r => setImmediate(r));

// Monta la vista de verdad, con servidor y reloj de mentira.
function monta(responde, opciones = {}) {
  const { document, window } = parseHTML('<html><body><section><div id="donde"></div></section></body></html>');
  const llamadas = [], avisos = [], copiado = [], relojes = new Map();
  let serie = 0, ahora = 0, aLaVista = true;
  const vista = createEstudios({
    esc, avisa:(...a) => avisos.push(a), confirma: async () => opciones.si ?? true, copia: async t => { copiado.push(t); },
    llama: async c => { llamadas.push(c); return responde(c, llamadas.length); },
    visible: () => aLaVista, documento:document, ahora: () => ahora,
    programa:(fn, ms) => { relojes.set(++serie, { fn, ms }); return serie; }, cancela: id => { relojes.delete(id); },
  });
  const donde = document.getElementById('donde');
  vista.monta(donde);
  const $ = s => donde.querySelector(s);
  const dispara = async (el, tipo) => { el.dispatchEvent(new window.Event(tipo, { bubbles:true, cancelable:true })); await espera(); };
  return { document, window, donde, vista, llamadas, avisos, copiado, relojes, $,
    pulsa: s => dispara($(s), 'click'), envia: () => dispara($('[data-es-form]'), 'submit'),
    escribe: async v => { $('[data-es-url]').value = v; await dispara($('[data-es-url]'), 'input'); },
    cambiaSw: async on => { $('[data-es-sw]').checked = on; await dispara($('[data-es-sw]'), 'change'); },
    oculta: async si => { aLaVista = !si; await dispara(document, 'visibilitychange'); },
    pasa: async (ms = 60000) => { ahora += ms; for (const [id, r] of [...relojes]) { relojes.delete(id); r.fn(); } await espera(); },
    reloj: ms => { ahora += ms; }, acciones: () => llamadas.map(c => c.operation) };
}

test('apagado de fábrica: interruptor sin marcar, sin poder pedir, con lo que hace y cuándo', () => {
  const d = HTML(DATOS({ encendido:false, quedan_hoy:3 }));
  assert.ok(!d.querySelector('[data-es-sw]').hasAttribute('checked'));
  assert.ok(d.querySelector('[data-es-pide]').hasAttribute('disabled'));
  const t = d.body.textContent;
  for (const frase of ['Lee la página pública de un negocio y le cuenta cómo se anuncia. Lo hace Claude en la PC ERICK con su suscripción. No use direcciones de clientes ni páginas privadas.',
    'Empieza en unos 15 minutos si ERICK está encendida', 'redes y anuncios pueden salir cortas', 'Todavía no hay estudios.']) assert.ok(t.includes(frase), frase);
  assert.equal(d.querySelector('label [data-es-url]').closest('label').textContent.trim(), 'Dirección del negocio');
});

test('cada estado se pinta con su botón, lo que quedan hoy y el corredor', () => {
  const d = HTML(DATOS({ estudios:['espera', 'curso', 'hecho', 'fallo', 'cancelado'].map(e => estudio(e)), corredor:{ estado:'sin_noticias', dice:'ERICK no responde.' } }));
  assert.deepEqual([...d.querySelectorAll('.es-lista .chip')].map(x => x.textContent), ['En espera', 'Haciéndose', 'Hecho', 'No salió', 'Cancelado']);
  assert.deepEqual([...d.querySelectorAll('[data-es-cancela]')].map(x => x.getAttribute('data-es-cancela')), ['e-espera']);
  assert.deepEqual([...d.querySelectorAll('[data-es-ver]')].map(x => x.getAttribute('data-es-ver')), ['e-hecho']);
  assert.match(d.body.textContent, /Hoy quedan 2 de 3/);
  assert.match(d.body.textContent, /Frase de fallo/);
  assert.equal(d.querySelector('.ia-corredor.medio[role="status"]').textContent, 'ERICK no responde.');
});

test('lo que manda el servidor se escapa', () => {
  const d = HTML(DATOS({ corredor:{ estado:'bien', dice:MALO }, estudios:[estudio('hecho', { url:MALO, dominio:MALO, dice:MALO, id:'"><b>' })] }));
  assert.equal(d.querySelectorAll('img,b b,a').length, 0);
});

test('quien no es dueño ve la lista y el informe, pero no enciende, pide ni cancela', async () => {
  const m = monta(() => DATOS({ puede_cambiar:false, estudios:[estudio('espera'), estudio('hecho')] }));
  await espera();
  assert.ok(m.$('[data-es-sw]').hasAttribute('disabled'));
  assert.ok(m.$('[data-es-form]').hidden);
  assert.equal(m.$('[data-es-cancela]'), null);
  assert.ok(m.$('[data-es-ver]'));
  assert.match(m.donde.textContent, /Solo el dueño/);
  await m.envia(); await m.cambiaSw(false);
  assert.deepEqual(m.acciones(), ['lee']);
});

for (const [status, frase] of [[400, /todavía no tiene/], [404, /todavía no tiene/], [503, /todavía no tiene/], [403, /Solo el dueño y los administradores/]]) {
  test('si la primera lectura responde ' + status + ' queda una nota corta y ningún reloj', async () => {
    const m = monta(() => ({ ok:false, status, error:'x' }));
    await espera();
    assert.match(m.$('[role="alert"]').textContent, frase);
    assert.equal(m.$('[data-es-form]'), null);
    assert.equal(m.relojes.size, 0);
  });
}

test('encender manda el dato y, si el servidor dice que no, el interruptor vuelve', async () => {
  let vale = false;
  const m = monta(c => c.operation === 'lee' ? DATOS({ encendido:false }) : vale ? DATOS() : { ok:false, status:403, error:'Solo el dueño puede cambiarlo.' });
  await espera();
  await m.cambiaSw(true);
  assert.deepEqual(m.llamadas[1], { action:'crmEstudios', operation:'enciende', encendido:true });
  assert.equal(m.$('[data-es-sw]').checked, false);
  assert.equal(m.$('[data-es-error]').textContent, 'Solo el dueño puede cambiarlo.');
  vale = true;
  await m.cambiaSw(true);
  assert.equal(m.$('[data-es-sw]').checked, true);
  assert.equal(m.$('[data-es-error]').textContent, '');
});

test('dirección vacía: se dice y no se llama al servidor', async () => {
  const m = monta(() => DATOS());
  await espera();
  await m.escribe('   ');
  await m.envia();
  assert.match(m.$('[data-es-error][role="alert"]').textContent, /Escriba la dirección/);
  assert.deepEqual(m.acciones(), ['lee']);
});

for (const [status, error] of [[400, 'Esa dirección no sirve.'], [403, 'Solo el dueño.'], [409, 'Ya hay un estudio en marcha.'], [503, 'El servidor no está disponible.']]) {
  test('pedir con ' + status + ' enseña el error y conserva la dirección', async () => {
    const m = monta(c => c.operation === 'pide' ? { ok:false, status, error } : DATOS());
    await espera();
    await m.escribe('https://ejemplo.com');
    await m.envia();
    assert.equal(m.$('[data-es-error]').textContent, error);
    assert.equal(m.$('[data-es-url]').value, 'https://ejemplo.com');
    assert.ok(!m.$('[data-es-pide]').hasAttribute('disabled'));
  });
}

test('pedir bien vacía el campo, pinta el estudio y arranca el refresco', async () => {
  const m = monta(c => c.operation === 'pide' ? DATOS({ estudios:[estudio('espera')] }) : DATOS());
  await espera();
  assert.equal(m.relojes.size, 0);
  await m.escribe(' https://ejemplo.com ');
  await m.envia();
  assert.deepEqual(m.llamadas[1], { action:'crmEstudios', operation:'pide', url:'https://ejemplo.com' });
  assert.equal(m.$('[data-es-url]').value, '');
  assert.equal(m.relojes.size, 1);
  assert.equal([...m.relojes.values()][0].ms, 60000);
});

test('cancelar pregunta antes; con un no, no se manda', async () => {
  for (const si of [false, true]) {
    const m = monta(() => DATOS({ estudios:[estudio('espera')] }), { si });
    await espera();
    await m.pulsa('[data-es-cancela]');
    assert.deepEqual(m.llamadas.slice(1), si ? [{ action:'crmEstudios', operation:'cancela', id:'e-espera' }] : []);
  }
});

test('refresca cada minuto sin pisar lo escrito y para cuando ya no queda ninguno en marcha', async () => {
  const m = monta((c, n) => DATOS({ estudios:[estudio(n < 3 ? 'curso' : 'hecho')] }));
  await espera();
  await m.escribe('https://a-medias');
  const campo = m.$('[data-es-url]'), lista = m.$('.es-lista');
  await m.pasa();
  assert.equal(m.$('.es-lista'), lista, 'sin cambios no se vuelve a pintar');
  await m.pasa();
  assert.equal(m.$('[data-es-url]'), campo);
  assert.equal(campo.value, 'https://a-medias');
  assert.ok(m.$('[data-es-ver]'));
  assert.equal(m.relojes.size, 0);
  assert.deepEqual(m.acciones(), ['lee', 'lee', 'lee']);
});

test('si un refresco falla se deja lo que se veía y se vuelve a intentar', async () => {
  const m = monta((c, n) => n === 1 ? DATOS({ estudios:[estudio('curso')] }) : { ok:false, status:503 });
  await espera();
  await m.pasa();
  assert.ok(m.$('.es-lista'));
  assert.equal(m.relojes.size, 1);
});

test('oculto o desmontado no quedan relojes; al volver, se pone al día', async () => {
  const m = monta(() => DATOS({ estudios:[estudio('espera')] }));
  await espera();
  await m.oculta(true);
  assert.equal(m.relojes.size, 0);
  m.reloj(70000);
  await m.oculta(false);
  assert.equal([...m.relojes.values()][0].ms, 0);
  await m.pasa(0);
  assert.equal(m.llamadas.length, 2);
  // Cambiar de apartado solo esconde la sección.
  m.document.querySelector('section').setAttribute('hidden', '');
  m.vista.revisa();
  assert.equal(m.relojes.size, 0);
  m.document.querySelector('section').removeAttribute('hidden');
  m.vista.revisa();
  assert.equal(m.relojes.size, 1);
  m.donde.remove();
  await m.pasa();
  assert.equal(m.llamadas.length, 2);
  assert.equal(m.relojes.size, 0);
});

test('montar otra vez deja un solo reloj y recuerda la dirección escrita', async () => {
  const m = monta(() => DATOS({ estudios:[estudio('espera')] }));
  await espera();
  await m.escribe('https://a-medias');
  m.vista.monta(m.donde);
  await espera();
  assert.equal(m.relojes.size, 1);
  assert.equal(m.$('[data-es-url]').value, 'https://a-medias');
});

test('ver informe: aviso de IA, texto convertido y copiar; el refresco no lo toca', async () => {
  const texto = '# Título\n\n- uno';
  const m = monta(c => c.operation === 'informe' ? { ok:true, id:c.id, dominio:'ejemplo.com', url:'https://ejemplo.com/', fin:null, texto } : DATOS({ estudios:[estudio('hecho'), estudio('curso')] }));
  await espera();
  await m.pulsa('[data-es-ver]');
  assert.deepEqual(m.llamadas[1], { action:'crmEstudios', operation:'informe', id:'e-hecho' });
  assert.match(m.donde.textContent, /Escrito por una IA a partir de páginas públicas: compruebe los datos antes de usarlos\./);
  const cuerpo = m.$('.es-md');
  assert.ok(cuerpo.querySelector('h4') && cuerpo.querySelector('li'));
  await m.pulsa('[data-es-copia]');
  assert.deepEqual(m.copiado, [texto]);
  await m.pasa();
  assert.equal(m.$('.es-md'), cuerpo);
  await m.pulsa('[data-es-cierra]');
  assert.equal(m.$('.es-md'), null);
});

test('si el informe no está, se dice', async () => {
  const m = monta(c => c.operation === 'informe' ? { ok:false, status:404, error:'Ese informe ya no está.' } : DATOS({ estudios:[estudio('hecho')] }));
  await espera();
  await m.pulsa('[data-es-ver]');
  assert.equal(m.$('[data-es-error]').textContent, 'Ese informe ya no está.');
});

const PERMITIDAS = new Set(['h4', 'h5', 'h6', 'p', 'ul', 'ol', 'li', 'strong', 'div', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'body']);
function revisado(md) {
  const { document } = parseHTML('<html><body>' + informeHtml(md, esc) + '</body></html>');
  for (const el of document.body.querySelectorAll('*')) {
    assert.ok(PERMITIDAS.has(el.localName), el.localName);
    for (const a of el.getAttributeNames()) assert.ok(['class', 'tabindex', 'role', 'aria-label', 'start'].includes(a), a);
  }
  return document.body;
}

test('el informe nunca mete HTML, imágenes ni enlaces', () => {
  const b = revisado('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n[x](javascript:alert(1))\n\n![](https://ejemplo.com/a.png)\n\n![logo](https://ejemplo.com/b.png) y <a href="https://ejemplo.com">y</a>\n\n| <img onerror=1> | [z](javascript:1) |\n|---|---|\n| <script> | **<b>** |');
  for (const visto of ['<script>alert(1)</script>', '<img src=x onerror=alert(1)>', 'x (javascript:alert(1))', '(https://ejemplo.com/a.png)', 'logo (https://ejemplo.com/b.png)']) assert.ok(b.textContent.includes(visto), visto);
});

test('títulos, listas, negrita, párrafos y tablas', () => {
  const b = revisado('# Uno\n## Dos\n### Tres\n\nLínea **fuerte**\nsigue.\n\n- a\n- b\n\n1. c\n2) d\n\n| Red | Ritmo |\n|:---|---:|\n| Instagram | diario |\n\nfin');
  assert.deepEqual(['h4', 'h5', 'h6'].map(t => b.querySelector(t).textContent), ['Uno', 'Dos', 'Tres']);
  assert.equal(b.querySelector('p').textContent, 'Línea fuerte sigue.');
  assert.equal(b.querySelector('strong').textContent, 'fuerte');
  assert.deepEqual([...b.querySelectorAll('ul li, ol li')].map(x => x.textContent), ['a', 'b', 'c', 'd']);
  assert.deepEqual([...b.querySelectorAll('th')].map(x => x.textContent), ['Red', 'Ritmo']);
  assert.deepEqual([...b.querySelectorAll('td')].map(x => x.textContent), ['Instagram', 'diario']);
  assert.equal(b.querySelector('div.es-tabla').getAttribute('tabindex'), '0');
});

test('un informe largo y retorcido no cuelga la pantalla', () => {
  const t0 = Date.now();
  for (const trozo of ['[', '**', '|', '![', '](', ' ', '-', '# ']) revisado(trozo.repeat(40000 / trozo.length) + 'x');
  revisado('|'.repeat(20000) + '\n' + '|-'.repeat(10000));
  assert.ok(Date.now() - t0 < 4000);
});

test('un enlace sin cerrar no hace esperar', () => {
  const t0 = Date.now();
  informeHtml('[x](' + 'a'.repeat(40000), esc);
  assert.ok(Date.now() - t0 < 200, String(Date.now() - t0));
});

test('sin red al pedir: frase en español y se vuelve a leer; el informe abierto recibe el foco', async () => {
  const m = monta(c => c.operation === 'pide' ? { ok:false, red:true, error:'Failed to fetch' } : c.operation === 'informe' ? { ok:true, id:c.id, dominio:'ejemplo.com', texto:'a' } : DATOS({ estudios:[estudio('hecho')] }));
  await espera();
  await m.escribe('https://ejemplo.com');
  await m.envia();
  assert.equal(m.$('[data-es-error]').textContent, 'Sin respuesta del servidor.');
  assert.deepEqual(m.acciones(), ['lee', 'pide', 'lee']);
  let enfocado = 0;
  m.window.HTMLElement.prototype.focus = function () { if (this.localName === 'h3') enfocado++; };
  await m.pulsa('[data-es-ver]');
  assert.equal(enfocado, 1);
});

test('si el servidor del negocio no está, se dice eso y se puede reintentar', async () => {
  for (const code of ['local_server_unavailable', 'local_server_busy']) {
    const m = monta((c, n) => n === 1 ? { ok:false, status:503, code, error:'El servidor del negocio no está disponible.' } : DATOS());
    await espera();
    assert.match(m.$('[role="alert"]').textContent, /El servidor del negocio no está disponible\./);
    assert.doesNotMatch(m.donde.textContent, /todavía no tiene/);
    await m.pulsa('[data-es-otra]');
    assert.ok(m.$('[data-es-form]'));
  }
});

for (const [nombre, r] of [['outcomeUnknown', { outcomeUnknown:true, status:504 }], ['incompleta', { incompleta:true, status:200 }]]) {
  test('una acción con respuesta ' + nombre + ' vuelve a leer la lista', async () => {
    const m = monta((c, n) => c.operation === 'pide' ? { ok:false, error:'Revise si quedó hecho.', ...r } : DATOS({ estudios: n > 1 ? [estudio('espera')] : [] }));
    await espera();
    await m.escribe('https://ejemplo.com');
    await m.envia();
    assert.deepEqual(m.acciones(), ['lee', 'pide', 'lee']);
    assert.ok(m.$('.es-lista'));
    assert.equal(m.$('[data-es-error]').textContent, 'Revise si quedó hecho.');
  });
}

test('una lista numerada que se corta sigue en su número', () => {
  const b = revisado('1. a\n\n2. b\n\ntexto\n\n7) c\n8) d');
  assert.deepEqual([...b.querySelectorAll('ol')].map(x => x.getAttribute('start')), [null, '2', '7']);
});

test('el campo admite 300 letras y la ayuda dice que va la página propia', () => {
  const d = HTML(DATOS());
  assert.equal(d.querySelector('[data-es-url]').getAttribute('maxlength'), '300');
  assert.ok(d.body.textContent.includes('Ponga la página web propia del negocio; no sirve su Instagram ni su Facebook.'));
});

test('está montada en Configuración, debajo de IA conectada y con las versiones nuevas', () => {
  const lee = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  const html = lee('index.html'), config = lee('config-view.mjs');
  assert.match(config, /estudios-view\.mjs\?v=582/);
  assert.match(config, /<div data-cf-ia><\/div><div data-cf-estudios><\/div>/);
  assert.match(html, /config-view\.mjs\?v=582/);
  assert.match(html, /config-view\.css\?v=582/);
  assert.match(html, /copia: texto => navigator\.clipboard\.writeText\(texto\), visible: \(\) => vistaActual === 'config' && !document\.hidden/);
});

test('la frase del interruptor dice lo mismo que el interruptor', () => {
  const frase = d => HTML(DATOS(d)).querySelector('.cf-que span').textContent;
  assert.match(frase({ encendido:false }), /^Apagado/);
  assert.match(frase({ encendido:true }), /^Encendido/);
});
