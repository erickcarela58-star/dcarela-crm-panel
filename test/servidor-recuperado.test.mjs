// Lo que el servidor recuperado todavía rechaza no se ofrece en el panel.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { filaDeAcciones } from '../panel-vistas.mjs';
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
      const context = createContext({ PRECIO_VIGENTE:'', filaDeAcciones, CRM_WEB_RECUPERADO:recuperado, NEGOCIO:negocio, ROL_ACTUAL:'agent', esc, $:() => cuerpo,
        COTZ:{ filtro:'activas', q:'', sel:new Set(), lista:[{ id:'q1', estado, etiqueta:estado, total:100 }] },
        pintaFiltrosCotz(){}, cotzDinero:v => String(v), cotzCuando:() => '' });
      runInContext(codigo, context);
      context.pintaCotizaciones();
      return cuerpo.innerHTML;
    };
    for (const estado of ['aprobada', 'en_caja']) {
      const html = pinta(true, estado);
      assert.doesNotMatch(html, /data-ccaja/, file);
      assert.match(html, /Copiar para la Caja|hazlo en la Caja/);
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
    assert.match(html, /crm-rediseno\.css\?v=585/);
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


test('el editor de flyers solo se abre con una publicación de Sesiones de trabajo; la ruta suelta lo explica', async () => {
  for (const file of paginas) {
    const html = lee(file);
    exige([['[data-r528="editor"]', 'data-r528="editor"'], ['[data-p239crear="editor"]', "['editor', 'Editor de flyers'"],
      ['[data-cabrirestudio]', 'data-cabrirestudio='], ['[data-cmcpabrir]', 'data-cmcpabrir='], ['[data-ceditardiseno]', 'data-ceditardiseno='],
      ['[data-centregaeditor]', 'data-centregaeditor=']], html);
    const codigo = trozo(html, 'async function montaEditorFlyers(){', '// Solo recuerda qué plantilla abrir');
    const monta = async (recuperado, editorSesion) => {
      const host = { innerHTML:'', classList:{ add(){} } }, abiertos = [];
      const context = createContext({ CRM_WEB_RECUPERADO:recuperado, montadas:new Set(), hueco(){}, $:() => host,
        CONT:{ editorSesion, estilosServidorV233:true, estilos:[], items:[{}], modelos:[] }, abreEditorPlantilla:(...x) => abiertos.push(x) });
      runInContext(codigo, context);
      await context.montaEditorFlyers();
      return { host, abiertos };
    };
    const cerrado = await monta(true);
    assert.deepEqual(cerrado.abiertos, [], file);
    assert.match(cerrado.host.innerHTML, /ábralo desde Agentes/);
    assert.equal((await monta(false)).abiertos.length, 1);
    assert.deepEqual((await monta(true, { pieza:{ id:'ce-1', estilo_id:'v9-pauta-a1' } })).abiertos, [['v9-pauta-a1', 'ce-1']]);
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
      const context = createContext({ PRECIO_VIGENTE:'', filaDeAcciones, CRM_WEB_RECUPERADO:recuperado, NEGOCIO:'dcarela', ROL_ACTUAL:'admin', esc, $:() => cuerpo,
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

test('Campañas deja buscar y revisar destinatarios, avisa si el envío está apagado y no lo intenta', async () => {
  const css = readFileSync(new URL('../crm-rediseno.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /wa-web-recuperado (\.cw3-atajos|#cwBuscarBtn|#bcSimular)/);
  for (const file of paginas) {
    const html = lee(file);
    exige([['#bcReanalizaLote', 'id="bcReanalizaLote"'], ['[data-bcreanaliza]', 'data-bcreanaliza=']], html);
    assert.doesNotMatch(html, /envíos masivos todavía no están abiertos/i, file);
    assert.doesNotMatch(html, /\.bc-pasos\{position:sticky/, 'la barra de pasos no tapa la lista');
    const codigo = trozo(html, 'let CAMPANAS_SRV = null;', '\n// ===== Fase 3 · asistente');
    const caja = { innerHTML:'' }, avisos = [], pedidos = [];
    let vista = { ok:true, envio_real:false, puede_enviar:true, campanas:[{ id:'bc-demo-1', canal:'web', estado:'activa', total:9, pendientes:4 }, { id:'bc-demo-2', canal:'web', estado:'activa', total:9, pendientes:0 }] };
    const context = createContext({ esc, ROL_ACTUAL:'admin', $:() => caja, avisa:(...a) => avisos.push(a.join(' ')), confirmaAqui:async () => true,
      llamaInterna:async () => vista, llama:async c => { pedidos.push(c); return { ok:true }; } });
    runInContext(codigo, context);
    await context.cargaCampanasServidor();
    assert.match(caja.innerHTML, /El envío real está apagado hasta que usted lo encienda/);
    assert.match(caja.innerHTML, /Faltan 4 de 9/);
    assert.doesNotMatch(caja.innerHTML, /bc-demo-2/, 'la que ya terminó no sale');
    assert.equal(context.envioDeCampanasApagado(), true);
    assert.match(avisos[0], /no salió ningún mensaje/);
    await context.mueveCampana({ target:{ closest:() => ({ dataset:{ bcmueve:'detener', id:'bc-demo-1' } }) } });
    assert.equal(JSON.stringify(pedidos[0]), JSON.stringify({ action:'crmCampanas', operation:'detener', campaign_key:'bc-demo-1' }));
    vista = { ok:true, envio_real:true, puede_enviar:true, campanas:[] };
    await context.cargaCampanasServidor();
    assert.equal(caja.innerHTML, '');
    assert.equal(context.envioDeCampanasApagado(), false);
    for (const [desde, hasta] of [['async function enviaBroadcast(){', 'const revisionActual'], ['const entran = previo.elegibles;', 'if (!entran)']])
      assert.match(trozo(html, desde, hasta), /envioDeCampanasApagado|envio_real === false/);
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

// Una función completa del panel, desde su cabecera hasta la llave que la cierra.
const funcion = (html, cabecera) => trozo(html, cabecera, '\n}\n') + '\n}';

test('no se ofrecen botones de Plantillas, iPhone, Planificador, Combos de la Plaza ni marketing', () => {
  for (const file of paginas) {
    const html = lee(file);
    exige([['#btnNuevaTpl', 'id="btnNuevaTpl"'], ['#btnSyncTpl', 'id="btnSyncTpl"'], ['[data-tihecha]', 'data-tihecha='], ['[data-tivuelve]', 'data-tivuelve='],
      ['[data-cestilo]', 'data-cestilo="borrar"'], ['[data-cgform]', 'data-cgform='], ['[data-cgpub]', 'data-cgpub='], ['[data-cffecha]', 'data-cffecha='],
      ['[data-cquitaev]', 'data-cquitaev='], ['[data-crestaura]', 'data-crestaura='], ['[data-cborraf]', 'data-cborraf='], ['[data-cidea]', 'data-cidea='],
      ['[data-cmbsucursal]', 'data-cmbsucursal='], ['[data-cmbsuc="plaza"]', "['plaza', 'Plaza Artesanal', 'whatsapp_plaza']"],
      ['[data-mkacc="analizar"]', 'data-mkacc="analizar"'], ['[data-mkacc="descartar"]', 'data-mkacc="descartar"'], ['[data-mkacc="reabrir"]', 'data-mkacc="reabrir"'],
      ['[data-mkacc="desc"]', 'data-mkacc="desc"'], ['[data-mkacc="mant"]', 'data-mkacc="mant"'], ['[data-mkacc="descTodos"]', 'data-mkacc="descTodos"']], html);
    // Quitar un grupo sí lo admite el servidor; las campañas se quedan como estaban.
    conserva(['[data-cgquita]', '[data-mkacc="preparar"]', '[data-mkacc="meta"]', '[data-mkacc="ver"]', '[data-mkacc="linea"]',
      '[data-bpanel="colab"]', '[data-bpanel="flyer"]', '[data-hcrear]', '[data-cmuestra]', '[data-cmbsuc="central"]', '#btnRecargaTpl', '[data-tpl-propia]']);
    assert.match(html, /crm-rediseno\.css\?v=585/);
  }
});

test('la entrega se marca con los pasos de la sesión, sin configurar colaboradores', async () => {
  for (const file of paginas) {
    const codigo = funcion(lee(file), 'function pintaEntrega(c){');
    const pinta = (recuperado, entrega) => {
      const caja = { innerHTML:'' };
      const context = createContext({ CRM_WEB_RECUPERADO:recuperado, ROL_ACTUAL:'admin', esc, $:() => caja,
        ENTREGA_NOMBRES:{ digitales_pendientes:'Digitales', en_produccion:'Producción', listo:'Lista', entregado:'Entregado' },
        telefonoLegible:v => v, fechaLocal:v => v });
      runInContext(codigo, context);
      context.pintaEntrega({ entrega });
      return caja.innerHTML;
    };
    for (const entrega of [{ estado:'digitales_pendientes', requiere_produccion:true }, { estado:'en_produccion' }, { estado:'listo' }]) {
      const cerrado = pinta(true, entrega);
      assert.match(cerrado, /data-entrega=/, file);
      assert.doesNotMatch(cerrado, /data-entrega-colabs/);
      assert.match(pinta(false, entrega), /data-entrega=/);
    }
    assert.match(pinta(false, { estado:'en_produccion' }), /data-entrega-colabs/);
    const pasos = [], sel = { id:'demo', entrega:{ estado:'listo' } };
    let si = true;
    const context = createContext({ CRM_WEB_RECUPERADO:true, sel, nombreDe:() => 'Cliente demo', confirmaAqui:async () => si,
      daPasoSesion:async (c, p) => { pasos.push(c.id + ':' + p); }, pintaEntrega(){}, llama:() => assert.fail('no usa la acción cerrada') });
    runInContext(funcion(lee(file), 'async function avanzaEntrega(paso){'), context);
    await context.avanzaEntrega('entregado'); si = false; await context.avanzaEntrega('entregado');
    assert.deepEqual(pasos, ['demo:entregado'], 'sin confirmar no marca nada');
  }
});

test('las plantillas de Meta se listan con su estado, sus botones y su interruptor', async () => {
  const { estadoMeta } = await import('../plantillas-view.mjs');
  for (const file of paginas) {
    const codigo = funcion(lee(file), 'async function pintaTablaTpl(forzar){'), cont = { innerHTML:'' };
    const context = createContext({ PLANTILLAS_META:true, esc, estadoMeta, $:() => cont, cargaPlantillas:async () => [{ id:'t1', template_name:'demo', active:true, meta_status:'APPROVED', buttons:[{ texto:'Me interesa' }] }, { id:'t2', template_name:'otra', active:false, meta_status:'REJECTED' }] });
    runInContext(codigo, context);
    await context.pintaTablaTpl();
    assert.match(cont.innerHTML, /Aprobada/, file); assert.match(cont.innerHTML, /Rechazada/); assert.match(cont.innerHTML, /Me interesa/);
    assert.match(cont.innerHTML, /interruptor on" data-tpl="0">sí/); assert.match(cont.innerHTML, /data-tpl="1">no/);
    context.PLANTILLAS_META = false; await context.pintaTablaTpl();
    assert.doesNotMatch(cont.innerHTML, /data-tpl=|interruptor/, 'un servidor anterior lo enseña sin interruptor'); assert.match(cont.innerHTML, /<span>sí<\/span>/);
  }
});

test('el asistente no se abre: #planning lo explica y el Funnel deja abierto el chat', async () => {
  for (const file of paginas) {
    const html = lee(file);
    const idas = [], huecos = [];
    const context = createContext({ CRM_WEB_RECUPERADO:true, montadas:new Set(), hueco:(...a) => huecos.push(a), ve:v => idas.push(v) });
    runInContext(funcion(html, 'function montaPlanificacion(){') + '\n' + funcion(html, "async function preguntaAlAsistente(c, texto = ''){"), context);
    context.montaPlanificacion();
    context.montaPlanificacion();
    await context.preguntaAlAsistente({ id:'demo' }, 'Pide la fecha');
    assert.deepEqual(idas, [], file);
    assert.equal(huecos.length, 1);
    assert.match(huecos[0][1], /asistente todavía no está abierto/);
    assert.doesNotMatch(huecos[0][1], /<button|<textarea/);
  }
});

test('el catálogo de la Caja se lee, pero no ofrece cambiar el producto', () => {
  for (const file of paginas) {
    const codigo = funcion(lee(file), 'function pintaCatalogoCaja(){');
    const pinta = recuperado => {
      const cuerpo = { innerHTML:'' };
      const context = createContext({ CRM_WEB_RECUPERADO:recuperado, ROL_ACTUAL:'admin', NEGOCIO:'dcarela', NEGOCIO_PRINCIPAL:'dcarela', esc, $:() => cuerpo,
        CATCAJA:{ sucursal:'dcarela', datos:{ piezas:[{ nombre:'Cuadro', llave:'c', producto:'Cuadro 11x14', precio:1, confianza:'alta' }] } },
        CONF_CATCAJA:{}, cotzDinero:v => String(v), pintaFiltrosCotz(){}, cargaCatalogoCaja(){} });
      runInContext(codigo, context);
      context.pintaCatalogoCaja();
      return cuerpo.innerHTML;
    };
    const cerrado = pinta(true);
    assert.doesNotMatch(cerrado, /data-cmapa/, file);
    assert.match(cerrado, /Cuadro 11x14/);
    assert.match(pinta(false), /data-cmapa="1"/);
  }
});

// La escritura de marketing solo se ofrece cuando crm-config.js dice que el servidor ya la atiende.
const escrituraMarketing = (html, recuperado, cfg) => {
  const context = createContext({ CRM_WEB_RECUPERADO:recuperado, CFG:cfg });
  return runInContext(trozo(html, 'const MARKETING_ESCRITURA =', '\n') + '\nMARKETING_ESCRITURA', context);
};

test('la escritura de marketing del panel recuperado está apagada salvo que crm-config.js la encienda', () => {
  for (const file of paginas) {
    const html = lee(file);
    assert.equal(escrituraMarketing(html, true, {}), false, file);
    assert.equal(escrituraMarketing(html, true, { marketingWriteEnabled:'true' }), false, file);
    assert.equal(escrituraMarketing(html, true, { marketingWriteEnabled:true }), true, file);
    assert.equal(escrituraMarketing(html, false, {}), true, file);
  }
});

test('la Galería ofrece crear historias solo a administración y con la escritura atendida', () => {
  for (const file of paginas) {
    const html = lee(file);
    const codigo = funcion(html, 'function formularioCrearBanco(){') + '\n' + funcion(html, 'function pintaBancoFlyers(cuerpo){');
    const pinta = (rol, escritura) => {
      const cuerpo = { innerHTML:'' };
      const context = createContext({ MARKETING_ESCRITURA:escritura, ROL_ACTUAL:rol, esc, cargaBancoFlyers(){}, tarjetaBanco:() => '',
        panelDescargaBanco:() => '', plantillasGaleria:() => [], BANCO_CATS:{}, BANCO_TIPOS:{}, BANCO_ESTADOS:{}, GALERIA_BORRADORES:true,
        BANCO:{ datos:null, cargando:true, marcadas:new Set(), panel:'flyer', pagina:0, q:'', cat:'', tipo:'', estado:'', orden:'recientes' } });
      runInContext(codigo, context);
      context.pintaBancoFlyers(cuerpo);
      return cuerpo.innerHTML;
    };
    const abierta = pinta('admin', true);
    assert.match(abierta, /data-hcrear="1"/, file);
    assert.match(abierta, /data-bpanel="flyer"/);
    assert.doesNotMatch(abierta, /todavía no está abierto/);
    const cerrada = pinta('admin', false);
    assert.doesNotMatch(cerrada, /data-hcrear|data-bpanel="flyer"/, file);
    assert.match(cerrada, /data-bpanel="colab"/);
    assert.match(cerrada, /todavía no está abierto/);
    assert.doesNotMatch(pinta('agent', true), /data-bpanel="flyer"/, file);
  }
});

test('la estrategia ofrece generarla y crear sus historias solo a administración y con la escritura atendida', () => {
  for (const file of paginas) {
    const codigo = funcion(lee(file), 'function pintaEstrategia(cuerpo){');
    const pinta = (rol, escritura) => {
      const cuerpo = { innerHTML:'' };
      const context = createContext({ CRM_WEB_RECUPERADO:true, MARKETING_ESCRITURA:escritura, ROL_ACTUAL:rol, esc, cargaEstrategia(){},
        ESTR_PILARES:{}, ESTR_RED:{}, ESTR_HISTORIAS:['xv'],
        ESTR:{ datos:{ pilares:[], medidas:[], semanas:[{ semana:1, foco:'XV', publicaciones:[{ dia:'lunes', canal:'ig', formato:'historia', categoria:'xv', gancho:'g', idea:'i' }] }] } } });
      runInContext(codigo, context);
      context.pintaEstrategia(cuerpo);
      return cuerpo.innerHTML;
    };
    const admin = pinta('admin', true);
    assert.match(admin, /id="estSem"[\s\S]*data-estgen="1"[\s\S]*data-estcrear="1"/, file);
    assert.doesNotMatch(admin, /todavía no está abierto/);
    const cerrada = pinta('admin', false);
    assert.doesNotMatch(cerrada, /data-estgen|data-estcrear|id="estSem"/, file);
    assert.match(cerrada, /todavía no está abierto/);
    assert.match(cerrada, /Semana 1/);
    const equipo = pinta('agent', true);
    assert.doesNotMatch(equipo, /data-estgen|data-estcrear|id="estSem"/, file);
    assert.match(equipo, /Semana 1/);
  }
});

test('la barra de etiquetas guarda con crmAjustes como lista y vuelve a leerla al entrar', async () => {
  for (const file of paginas) {
    const html = lee(file);
    const codigo = ['function aplicaAjustes(valores){', 'async function cargaAjustesPropios(){', 'function puedeEditarBarra(){', 'async function guardaEtiquetasBarra(lista){']
      .map(c => funcion(html, c)).join('\n') + '\nglobalThis.AJUSTES = AJUSTES;';
    const abre = (recuperado, respuesta) => {
      const llamadas = [], avisos = [], viejos = [];
      const context = createContext({ CRM_WEB_RECUPERADO:recuperado, ROL_ACTUAL:'admin', NEGOCIO:'dcarela', NEGOCIO_PRINCIPAL:'dcarela', AJUSTES:{},
        vistaActual:'conversations', pintaChats(){}, avisa:(...a) => avisos.push(a.join(' | ')),
        llama:async cuerpo => { llamadas.push(JSON.parse(JSON.stringify(cuerpo))); return respuesta; },
        guardaAjuste:async (...a) => { viejos.push(a); return true; } });
      runInContext(codigo, context);
      return { context, llamadas, avisos, viejos };
    };
    const bien = abre(true, { ok:true, valores:{ etiquetas_filtro:['nuevo', 'xv'] } });
    assert.equal(await bien.context.guardaEtiquetasBarra(['nuevo', 'xv']), true, file);
    // llama() añade sucursal_de_trabajo: el servidor de entrada exige exactamente esas cuatro claves.
    assert.deepEqual(bien.llamadas, [{ action:'crmAjustes', operation:'guarda', cambios:{ etiquetas_filtro:['nuevo', 'xv'] } }]);
    assert.equal(bien.context.AJUSTES.etiquetas_filtro, 'nuevo,xv');
    assert.equal(bien.viejos.length, 0);

    const recarga = abre(true, { ok:true, valores:{ etiquetas_filtro:['cliente'] } });
    await recarga.context.cargaAjustesPropios();
    assert.deepEqual(recarga.llamadas, [{ action:'crmAjustes', operation:'lee' }]);
    assert.equal(recarga.context.AJUSTES.etiquetas_filtro, 'cliente');

    const no = abre(true, { ok:false, error:'Solo un administrador puede cambiar la configuración.' });
    assert.equal(await no.context.guardaEtiquetasBarra([]), false);
    assert.match(no.avisos[0], /Solo un administrador/);

    const antes = abre(false, { ok:true });
    await antes.context.guardaEtiquetasBarra(['a', 'b']);
    assert.deepEqual(antes.viejos, [['etiquetas_filtro', 'a,b']]);
    assert.equal(antes.llamadas.length, 0);
    assert.match(html, /if \(CRM_WEB_RECUPERADO && NEGOCIO === NEGOCIO_PRINCIPAL\) void cargaAjustesPropios\(\);/);
  }
});

test('solo quien puede guardar ve la × y el + de la barra de etiquetas', () => {
  for (const file of paginas) {
    const html = lee(file);
    const codigo = funcion(html, 'function puedeEditarBarra(){') + '\n' + trozo(html, 'function pintaChats(){', '\n  const filas = filtradas();') + '\n}';
    const barra = (recuperado, rol, negocio = 'dcarela') => {
      const filtros = { innerHTML:'' };
      const context = createContext({ CRM_WEB_RECUPERADO:recuperado, ROL_ACTUAL:rol, NEGOCIO:negocio, NEGOCIO_PRINCIPAL:'dcarela', esc,
        $:id => id === 'filtros' ? filtros : id === 'chats' ? {} : null, webCaido:() => false, filtro:'todos',
        CONVS:[], CONVS_IGNORADAS:[], CONVS_OCULTAS:[], CONVS_REDES:[], CANALES:{}, LINEA_QR:null,
        etiquetasEnLaBarra:() => ['xv'], etiquetasDe:() => [], llamadaPendiente:() => false, anclado:() => false });
      runInContext(codigo, context);
      context.pintaChats();
      return filtros.innerHTML;
    };
    for (const html of [barra(true, 'admin'), barra(false, 'agent')]) assert.match(html, /data-quitaetq="xv"[\s\S]*id="masEtq"/, file);
    for (const html of [barra(true, 'agent'), barra(true, 'supervisor'), barra(true, 'admin', 'plaza-artesanal')]) {
      assert.match(html, /data-filtro="etq:xv"/);
      assert.doesNotMatch(html, /data-quitaetq|masEtq/);
    }
  }
});
