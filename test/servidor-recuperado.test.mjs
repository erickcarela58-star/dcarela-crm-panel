// Lo que el servidor recuperado todavía rechaza no se ofrece en el panel.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createContext, runInContext } from 'node:vm';

const paginas = ['index.html', 'v2.html'];
const lee = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const trozo = (html, desde, hasta) => {
  const a = html.indexOf(desde), b = html.indexOf(hasta, a);
  assert.ok(a >= 0 && b > a, 'no encuentro: ' + desde);
  return html.slice(a, b);
};
const esc = v => String(v ?? '');

test('el cuadro de llamar no ofrece la llamada oficial que el servidor rechaza', () => {
  for (const file of paginas) {
    const codigo = trozo(lee(file), 'function llamaAlContacto(c){', 'async function llamaPorOficial(c){');
    const cuadro = (recuperado, tel) => {
      let html = '';
      const context = createContext({ CRM_WEB_RECUPERADO:recuperado, LLAMADA:{estado:'idle'}, TEL_TXT:{oficial:'849-000-0000'},
        esc, nombreDe:() => 'Cliente demo', abreModal:h => { html = h; }, $:() => ({ querySelector:() => ({}) }), avisa(){}, cierraModal(){} });
      runInContext(codigo, context);
      context.llamaAlContacto({ wa_phone:tel });
      return html;
    };
    const recuperado = cuadro(true, '18095550101');
    assert.doesNotMatch(recuperado, /data-oficial/, file);
    assert.match(recuperado, /href="tel:\+18095550101"/);
    assert.match(cuadro(true, ''), /no tiene teléfono/);
    assert.match(cuadro(false, '18095550101'), /data-oficial/);
  }
});

test('el envío masivo no marca chats del 5644 en el servidor recuperado y sigue con los demás', async () => {
  for (const file of paginas) {
    const codigo = trozo(lee(file), 'async function abreMensajesMasivos(origen){', '/* ---- Anuncios de Meta');
    const abre = async (recuperado, chats) => {
      const avisos = []; let html = '';
      const context = createContext({ CRM_WEB_RECUPERADO:recuperado, CONVS:chats, MM_TOPE:1, MM_PAUSA_BURBUJAS:0, MM_PAUSA_PERSONAS:0,
        esc, nombreDe:c => c.id, nombreReal:c => c.id, llevaDormido:() => 3, mmBloqueo:() => '', mmPartes:() => ['hola'],
        canalDe:c => c.source, redSocial:() => false, cargaPlantillas:async () => [],
        avisa:(...a) => avisos.push(a.join(' | ')),
        abreModal:h => { html = h; return { querySelectorAll:() => [], querySelector:() => null, addEventListener(){} }; },
        $:() => ({}), });
      runInContext(codigo, context);
      await context.abreMensajesMasivos('etapa:nuevo');
      return { html, avisos };
    };
    const qr = { id:'qr-demo', source:'whatsapp_qr', last_customer_reply_at:new Date().toISOString() };
    const api = { id:'api-demo', source:'whatsapp_cloud', last_customer_reply_at:new Date().toISOString() };
    const mixto = await abre(true, [qr, api]);
    assert.match(mixto.html, /data-mmsel="api-demo"/, file);
    assert.doesNotMatch(mixto.html, /data-mmsel="qr-demo"/);
    assert.match(mixto.html, /envío masivo por el 5644 no está abierto/);
    const soloQr = await abre(true, [qr]);
    assert.equal(soloQr.html, '');
    assert.match(soloQr.avisos[0], /5644 no está abierto/);
    assert.match((await abre(false, [qr])).html, /data-mmsel="qr-demo"/);
  }
});

test('una cotización aprobada no ofrece «Enviar a la Caja» en el servidor recuperado', () => {
  for (const file of paginas) {
    const codigo = trozo(lee(file), 'function pintaCotizaciones(){', '// ---- Catálogo de la Caja');
    const pinta = (recuperado, estado, negocio = 'dcarela') => {
      const cuerpo = { innerHTML:'' };
      const context = createContext({ CRM_WEB_RECUPERADO:recuperado, NEGOCIO:negocio, ROL_ACTUAL:'agent', esc, $:() => cuerpo,
        COTZ:{ filtro:'activas', q:'', sel:new Set(), lista:[{ id:'q1', estado, etiqueta:estado, total:100 }] },
        pintaFiltrosCotz(){}, cotzDinero:v => String(v), cotzCuando:() => '' });
      runInContext(codigo, context);
      context.pintaCotizaciones();
      return cuerpo.innerHTML;
    };
    for (const estado of ['aprobada', 'en_caja']) {
      const html = pinta(true, estado);
      assert.doesNotMatch(html, /data-ccaja/, file);
      assert.match(html, /hazla en la Caja|hazlo en la Caja/);
      assert.match(pinta(false, estado), /data-ccaja="q1"/);
    }
    assert.doesNotMatch(pinta(true, 'enviada'), /en la Caja/);
    assert.doesNotMatch(pinta(true, 'aprobada', 'plaza-artesanal'), /data-ccaja|hazla en la Caja/);
    const cabecera = trozo(lee(file), 'function montaCotizaciones(){', '<div class="cotz-barra" id="cotzFiltros">');
    assert.match(cabecera, /CRM_WEB_RECUPERADO/);
  }
});

test('desde la Agenda, elegir WhatsApp Web no vuelve a preguntar la línea', async () => {
  for (const file of paginas) {
    const codigo = trozo(lee(file), 'async function abreChatAgenda(c, boton = null){', 'function montaAgenda(){');
    const abre = async caido => {
      let html = '', clic; const chats = [];
      const context = createContext({ esc, telefonoParaChat:v => v, nombreDe:() => 'Cliente demo', TEL_TXT:{oficial:'849-000-0000'}, LOGO_WA:'',
        llama:async () => ({ ok:true, escrito:false, phone:'18095550101' }), webCaido:() => caido, avisa(){}, cierraModal(){}, ve(){},
        abreModal:h => { html = h; }, $:() => ({ querySelector:() => ({ set onclick(f){ clic = f; } }) }),
        iniciaChat:(...args) => chats.push(args), abreConversacionAgenda(){} });
      runInContext(codigo, context);
      await context.abreChatAgenda({ id:'demo', wa_phone:'18095550101' });
      await clic({ target:{ closest:() => ({ dataset:{ agcanal:'web' } }) } });
      return { html, chats };
    };
    const vivo = await abre(false);
    assert.deepEqual(vivo.chats, [['18095550101', 'Cliente demo', 'web']], file);
    assert.doesNotMatch(vivo.html, /Desconectado ahora/);
    assert.match((await abre(true)).html, /Desconectado ahora/);
  }
});

// Selectores que las reglas de «servidor recuperado» dejan sin pintar.
const ocultos = () => [...lee('crm-rediseno.css').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{\s*display\s*:\s*none[^}]*\}/g)]
  .flatMap(m => m[1].split(','))
  .map(s => s.trim()).filter(s => s.startsWith('.wa-web-recuperado '))
  .map(s => s.slice('.wa-web-recuperado '.length));
const exige = (lista, html) => {
  for (const [selector, marca] of lista) {
    assert.ok(ocultos().includes(selector), 'falta ocultar ' + selector);
    assert.ok(html.includes(marca), 'el panel ya no pinta ' + marca);
  }
};
const conserva = selectores => {
  for (const selector of selectores) assert.ok(!ocultos().includes(selector), 'se ocultó algo que sí funciona: ' + selector);
};

test('en lote y en Ajustes no se ofrecen desinterés, análisis con IA ni apagar marketing', () => {
  for (const file of paginas) {
    const html = lee(file);
    exige([['[data-lote="desinteres"]', 'data-lote="desinteres"'], ['[data-lote="analizar"]', 'data-lote="analizar"'],
      ['[data-lote="apagar"]', 'data-lote="apagar"'], ['#anPrevia', 'id="anPrevia"'], ['#anLoteCfg', 'id="anLoteCfg"']], html);
    conserva(['[data-lote="atendido"]', '[data-lote="etq"]', '[data-lote="ignorar"]', '[data-lote="nada"]']);
    assert.match(html, /crm-rediseno\.css\?v=530/);
    assert.match(trozo(html, 'function analisisCfg(){', 'async function pintaUsoAnalisis(){'), /CRM_WEB_RECUPERADO/);
  }
});

test('el Planificador no ofrece crear, subir, revisar semana, reagendar ni ajustar el agente', () => {
  for (const file of paginas) {
    const html = lee(file);
    exige([['[data-r528="crear"]', 'data-r528="crear"'], ['[data-p239crear="crear"]', 'data-p239crear="'], ['[data-p239crear="subir"]', "['subir', 'Subir foto o video'"],
      ['[data-cirtab="subir"]', 'data-cirtab="subir"'], ['[data-cprepara]', 'data-cprepara='], ['[data-cgenera]', 'data-cgenera='],
      ['[data-crevisionsemana]', 'data-crevisionsemana='], ['[data-cguardaagente]', 'data-cguardaagente='], ['[data-ctendencias]', 'data-ctendencias='],
      ['[data-cinvestiga]', 'data-cinvestiga='], ['.agente-sw', 'class="agente-sw"'], ['.plan-rutina .agente-fila', 'class="plan-rutina"'],
      ['[data-csepara]', 'data-csepara='], ['[data-ctarearetry]', 'data-ctarearetry']], html);
    assert.ok(html.includes("(CRM_WEB_RECUPERADO ? '<p class=\"cont-sub\">Cambiar la rutina todavía no está abierto"), file + ': aviso de la rutina');
    conserva(['[data-caprueba-todo]', '[data-r528="estados"]', '[data-p239crear="banco"]',
      '[data-p239crear="agente"]', '[data-cirtab="porAprobar"]', '[data-cirtab="calendario"]']);

    const codigo = html.slice(html.indexOf('function pintaContenido(){'), html.indexOf('\n}\n', html.indexOf('function pintaContenido(){')) + 3);
    const pinta = (recuperado, tab, crear) => {
      const cuerpo = { innerHTML:'', closest:() => null, classList:{ remove(){} } }, llamadas = [];
      const vista = nombre => () => llamadas.push(nombre);
      const context = createContext({ CRM_WEB_RECUPERADO:recuperado, ROL_ACTUAL:'admin', esc, $:id => id === 'contCuerpo' ? cuerpo : {},
        CONT:{ tab, crear, items:[], calendario:[], estilos:[], tendencias:null }, pintaAgente(){}, navegacionContenidoHtml:() => '',
        pintaCrearContenido:vista('crear'), pintaSubir:vista('subir'), pintaFotosContenido(){}, pintaCalendario(){}, pintaTendencias(){},
        pintaEstilos(){}, pintaRedes(){}, pintaPaquete(){}, pintaFechasNicho(){}, pintaBancoFlyers(){}, pintaEstrategia(){} });
      runInContext(codigo, context);
      context.pintaContenido();
      return { html:cuerpo.innerHTML, llamadas };
    };
    for (const tab of ['crear', 'subir']) {
      const cerrado = pinta(true, tab, null);
      assert.deepEqual(cerrado.llamadas, [], file + ' ' + tab);
      assert.match(cerrado.html, /Galería o Estados/);
      assert.deepEqual(pinta(false, tab, null).llamadas, [tab]);
    }
    // La entrega que viene del editor conserva su pantalla (tiene «Volver al editor»).
    assert.deepEqual(pinta(true, 'crear', { editorDocumento:{} }).llamadas, ['crear']);
  }
});

test('no se ofrecen vencidos, desinteresados, tandas, reenvío al iPhone ni conectar TikTok, y cada bloque lo explica', () => {
  for (const file of paginas) {
    const html = lee(file);
    exige([['#recProcesar', 'id="recProcesar"'], ['#recoEscanear', 'id="recoEscanear"'], ['#limDescartar', 'id="limDescartar"'],
      ['#atSimular', 'id="atSimular"'], ['#atEnviar', 'id="atEnviar"'], ['#etSimular', 'id="etSimular"'], ['#etAplicar', 'id="etAplicar"'],
      ['[data-tar="avisar"]', 'data-tar="avisar"'], ['[data-ctiktok="app"]', 'data-ctiktok="app"'], ['[data-ctiktokconecta]', 'data-ctiktokconecta='],
      ['[data-ctiktokquita]', 'data-ctiktokquita='], ['.guia-tiktok', 'class="guia-tiktok"']], html);
    conserva(['[data-tar="hecha"]', '[data-tar="manana"]', '[data-tar="editar"]', '[data-tar="cancelar"]', '#limProgramar', '#limEnviarAhora']);
    for (const aviso of ['Procesar los vencidos todavía no está abierto', 'Buscar candidatos todavía no está abierto',
      'Las tandas de plantillas todavía no están abiertas', 'Las etiquetas en lote todavía no están abiertas', 'Conectar TikTok todavía no está abierto']) {
      assert.ok(html.includes("CRM_WEB_RECUPERADO ? '") && html.includes(aviso), file + ': ' + aviso);
    }
  }
});


test('el editor de flyers no se ofrece y la ruta #editorflyers solo muestra el aviso', async () => {
  for (const file of paginas) {
    const html = lee(file);
    exige([['[data-r528="editor"]', 'data-r528="editor"'], ['[data-p239crear="editor"]', "['editor', 'Editor de flyers'"],
      ['[data-cabrirestudio]', 'data-cabrirestudio='], ['[data-cmcpabrir]', 'data-cmcpabrir='], ['[data-ceditardiseno]', 'data-ceditardiseno='],
      ['[data-centregaeditor]', 'data-centregaeditor=']], html);
    const codigo = trozo(html, 'async function montaEditorFlyers(){', '// Solo recuerda qué plantilla abrir');
    const monta = async recuperado => {
      const host = { innerHTML:'', classList:{ add(){} } }, abiertos = [];
      const context = createContext({ CRM_WEB_RECUPERADO:recuperado, montadas:new Set(), hueco(){}, $:() => host,
        CONT:{ estilosServidorV233:true, estilos:[], items:[{}], modelos:[] }, abreEditorPlantilla:id => abiertos.push(id) });
      runInContext(codigo, context);
      await context.montaEditorFlyers();
      return { host, abiertos };
    };
    const cerrado = await monta(true);
    assert.deepEqual(cerrado.abiertos, [], file);
    assert.match(cerrado.host.innerHTML, /editor de flyers todavía no está abierto/);
    assert.equal((await monta(false)).abiertos.length, 1);
  }
});

test('«Revisar etapas» no se ofrece en Limpieza y se explica', () => {
  for (const file of paginas) {
    const html = lee(file);
    exige([['#etpRevisar', 'id="etpRevisar"'], ['#etpAplicar', 'id="etpAplicar"']], html);
    const bloque = trozo(html, '<summary>Reparar etapas rotas</summary>', '<div id="etpCuerpo">');
    assert.match(bloque, /CRM_WEB_RECUPERADO \? '<p class="aviso">Revisar y reparar etapas todavía no está abierto/, file);
  }
});

test('cobros automáticos: no se ofrece encender ni apagar, y si están encendidos se avisa', async () => {
  for (const file of paginas) {
    const codigo = trozo(lee(file), 'async function ccAutoVista(lista){', 'async function ccAutoCambia(activo){');
    const pinta = async (recuperado, activo) => {
      const caja = { innerHTML:'' };
      const context = createContext({ CRM_WEB_RECUPERADO:recuperado, ROL_ACTUAL:'admin', esc, $:() => caja,
        llama:async () => ({ ok:true, activo, filas:[], reglas:{ max:3, dias_entre:7, dias_ventana:120 } }) });
      runInContext(codigo, context);
      await context.ccAutoVista(false);
      return caja.innerHTML;
    };
    for (const activo of [true, false]) {
      assert.doesNotMatch(await pinta(true, activo), /data-ccauto-activo/, file);
      assert.match(await pinta(false, activo), new RegExp('data-ccauto-activo="' + (activo ? 0 : 1) + '"'));
    }
    assert.match(await pinta(true, true), /desde este servidor no se pueden apagar/);
    assert.doesNotMatch(await pinta(true, false), /no se pueden apagar/);
  }
});

test('las cotizaciones anuladas no ofrecen eliminarse definitivamente, ni por fila ni en lote', () => {
  for (const file of paginas) {
    const codigo = trozo(lee(file), 'function pintaCotizaciones(){', '// ---- Catálogo de la Caja');
    const pinta = (recuperado, filtro, estado) => {
      const cuerpo = { innerHTML:'' };
      const context = createContext({ CRM_WEB_RECUPERADO:recuperado, NEGOCIO:'dcarela', ROL_ACTUAL:'admin', esc, $:() => cuerpo,
        COTZ:{ filtro, q:'', sel:new Set(['q1']), lista:[{ id:'q1', estado, etiqueta:estado, total:100 }] },
        pintaFiltrosCotz(){}, cotzDinero:v => String(v), cotzCuando:() => '' });
      runInContext(codigo, context);
      context.pintaCotizaciones();
      return cuerpo.innerHTML;
    };
    const cerrada = pinta(true, 'anulada', 'anulada');
    assert.doesNotMatch(cerrada, /data-cborrar|data-csel|Eliminar definitivamente/, file);
    assert.match(cerrada, /queda guardada en «Anuladas»/i);
    assert.doesNotMatch(pinta(true, 'todas', 'anulada'), /data-cborrar="q1"/);
    const activa = pinta(true, 'activas', 'enviada');
    assert.match(activa, /data-cborrar="q1">Borrar</);
    assert.match(activa, /data-cborrar-lote="1">Borrar elegidas</);
    const antes = pinta(false, 'anulada', 'anulada');
    assert.match(antes, /data-cborrar="q1">Eliminar definitivamente</);
    assert.match(antes, /data-cborrar-lote="1">Eliminar definitivamente</);
  }
});

test('Plantillas no ofrece añadir referencias ni pedir variaciones con IA, y lo explica', () => {
  for (const file of paginas) {
    const html = lee(file);
    exige([['[data-creferencias242]', 'data-creferencias242="1"']], html);
    const codigo = trozo(html, 'function formularioEstiloContenido(){', '// Pestañas del inspector');
    const pinta = (recuperado, estiloModo) => {
      const cuerpo = { innerHTML:'' };
      const context = createContext({ CRM_WEB_RECUPERADO:recuperado, ROL_ACTUAL:'admin', esc, CONT_CATEGORIAS:[],
        CONT:{ estilos:[], vistas:{}, amandine:true, estiloModo }, lecturaReferenciaHtml:() => '' });
      runInContext(codigo, context);
      context.pintaEstilos(cuerpo);
      return cuerpo.innerHTML;
    };
    for (const modo of ['referencia', 'ia']) {
      const cerrado = pinta(true, modo);
      assert.doesNotMatch(cerrado, /data-cref|data-cestilosia|data-cestilomodo|explora estilos/, file);
      assert.match(cerrado, /desde una referencia o con IA todavía no está abierto/);
    }
    assert.match(pinta(false, 'referencia'), /data-cref="1"/);
    assert.match(pinta(false, 'ia'), /data-cestilosia="1"/);
  }
});

test('Campañas no ofrece buscar, revisar ni reanalizar destinatarios, y lo explica', async () => {
  for (const file of paginas) {
    const html = lee(file);
    exige([['.cw3-atajos', 'class="cw3-atajos"'], ['#cwBuscarBtn', 'id="cwBuscarBtn"'], ['#bcSimular', 'id="bcSimular"'],
      ['#bcReanalizaLote', 'id="bcReanalizaLote"'], ['[data-bcreanaliza]', 'data-bcreanaliza=']], html);
    assert.match(trozo(html, 'function montaBroadcast(){', 'atajosCampanaHtmlV528()'),
      /CRM_WEB_RECUPERADO \? '<p class="aviso">Los envíos masivos todavía no están abiertos/, file);
    // «Preparar campaña» de una propuesta del agente llama a la revisión sin pasar por el botón.
    const inicio = html.indexOf('async function simulaBroadcast(){');
    const codigo = html.slice(inicio, html.indexOf('\n}\n', inicio) + 3);
    const simula = async recuperado => {
      const avisos = [];
      const context = createContext({ CRM_WEB_RECUPERADO:recuperado, AUDIENCIA:null, cuerpoBc:() => null, avisa:(...a) => avisos.push(a.join(' ')) });
      runInContext(codigo, context);
      const r = await context.simulaBroadcast();
      return { r, avisos };
    };
    const cerrado = await simula(true);
    assert.ok(!cerrado.r?.ok);
    assert.match(cerrado.avisos[0], /envíos masivos todavía no están abiertos/i);
    assert.deepEqual((await simula(false)).avisos, ['Elige una plantilla']);
  }
});

test('el set navideño privado no ofrece crear el lote con el agente, y lo explica', async () => {
  for (const file of paginas) {
    const html = lee(file);
    const inicio = html.indexOf('async function pfPintaGaleria(){');
    const codigo = html.slice(inicio, html.indexOf('\n}\n', inicio) + 3);
    const pinta = async recuperado => {
      const galeria = { innerHTML:'', querySelector:() => null, querySelectorAll:() => [], addEventListener(){} };
      const context = createContext({ CRM_WEB_RECUPERADO:recuperado, ROL_ACTUAL:'admin', esc, CONT:{ hoy:'2026-11-01' },
        $:id => id === 'pfGaleria' ? galeria : id === 'pfCategoria' ? { value:'navidad' } : null,
        llama:async () => ({ ok:true, categorias:{ navidad:'Set navideño' }, items:[{ id:'demo', categoria:'navidad', original:true }] }),
        miniaturaMensaje:() => false, opcionesPlantillaNavidad:() => '', contMesNavidad:() => '2026-11' });
      runInContext(codigo, context);
      await context.pfPintaGaleria();
      return galeria.innerHTML;
    };
    const cerrado = await pinta(true);
    assert.doesNotMatch(cerrado, /pfNavidad|Usar esta foto/, file);
    assert.match(cerrado, /Crear el lote navideño todavía no está abierto/);
    assert.match(cerrado, /data-pf-quita="demo"/);
    const antes = await pinta(false);
    assert.match(antes, /<form id="pfNavidad"/);
    assert.match(antes, /Usar esta foto/);
  }
});
