// La cola de seguimiento del servidor dentro de «Hoy». En SOMBRA: lee, abre chats, marca como atendido y pospone.
// No manda nada a nadie. Si el servidor no la tiene (o falla), «Hoy» sigue con su vista local y se dice por qué.
import { clasificaFallo, fechaDentroDe, seguimientoEl } from './cola-textos.mjs?v=561';
import { pintaResumen, sinOcultas, cuentaEnContador } from './cola-pintado.mjs?v=572';
import { pintaSombra } from './cola-sombra.mjs?v=561';

export { pintaResumen, pintaVigilancia } from './cola-pintado.mjs?v=572';
export { pintaSombra };

const REFRESCO_MS = 120_000;           // cuida el cupo de Cloudflare
const SIN_FUNCION_MS = 15 * 60_000;    // un servidor sin la cola no se consulta cada dos minutos
const CONTADOR_VALE_MS = 5 * 60_000;
const LISTA_VALE_MS = 10 * 60_000;
const RECLASIFICA_MS = 45_000;         // el servidor repasa cada 30 s

const inicial = () => ({
  aplica: true, resumen: null, recibido: 0, fallo: null, parte: 'bandejas', bandeja: 'por_contestar', listas: {}, antesAbierto: {},
  ocultas: [], pospone: '', fecha: '', sombra: null, registro: null, errorSombra: '',
});

export function createColaView({ esc, llama, avisa, confirma, abreChat, irA = () => {}, copia, marcada = () => {}, visible = () => true, aLaVista = () => true, cambio = () => {}, ahora = Date.now }) {
  let estado = inicial(), raiz = null, reloj = null, turno = 0, intento = 0;
  const ocupadas = new Set();

  const modo = () => !estado.aplica ? 'apagada' : estado.fallo ? 'local' : estado.resumen ? 'servidor' : 'consultando';
  function cuenta() {
    const r = estado.resumen;
    if (!r || r.relleno?.completo !== true || ahora() - estado.recibido > CONTADOR_VALE_MS) return null;
    return sinOcultas(r, estado.ocultas).contador;
  }
  function html() {
    if (!estado.aplica) return '';
    if (estado.fallo) return '<p class="cola-aviso" role="status">' + esc(estado.fallo.texto) + ' Se muestra la vista local de hoy: solo 14 días y 40 por lista. '
      + '<button type="button" class="btn-linea fe-mover" data-cola-reintenta>Reintentar</button></p>';
    if (!estado.resumen) return '<p class="cola-texto">Consultando la cola del servidor…</p>';
    const pestana = (clave, nombre) => '<button type="button" data-cola-parte="' + clave + '" aria-pressed="' + (estado.parte === clave) + '"' + (estado.parte === clave ? ' class="on"' : '') + '>' + nombre + '</button>';
    return '<div class="segmento cola-partes" role="group" aria-label="Parte de Hoy">' + pestana('bandejas', 'Bandejas') + pestana('sombra', 'Seguimiento (sombra: no se envía nada)') + '</div>'
      + (estado.parte === 'sombra' ? pintaSombra({ datos: estado.sombra, registro: estado.registro, error: estado.errorSombra }, esc)
        : pintaResumen({ ...estado, lista: estado.listas[estado.bandeja] }, esc, ahora()));
  }
  function pinta() {
    if (!raiz) return;
    const corrido = raiz.querySelector('.cola-etapas')?.scrollLeft || 0;
    raiz.innerHTML = html();
    const fichas = raiz.querySelector('.cola-etapas');
    if (fichas) fichas.scrollLeft = corrido;
  }
  const pon = parche => { estado = { ...estado, ...parche }; pinta(); };

  // Ninguna petición lanza hacia fuera, y la respuesta de una sesión anterior se descarta.
  async function pide(cuerpo) {
    const mio = turno;
    let r;
    try { r = await llama(cuerpo); } catch { r = null; }
    return mio === turno ? { r, vigente: true } : { vigente: false };
  }

  // ---- listas ----
  const firma = bandeja => JSON.stringify(estado.resumen?.bandejas?.[bandeja] ?? estado.resumen?.apartados?.[bandeja] ?? null);
  const ponLista = (bandeja, parche) => pon({ listas: { ...estado.listas, [bandeja]: { items: [], siguiente: '', paginas: 0, ...estado.listas[bandeja], ...parche } } });
  async function carga(bandeja, { sigue = false } = {}) {
    const previa = estado.listas[bandeja];
    if (previa?.cargando || sigue && !previa?.siguiente) return;
    ponLista(bandeja, { cargando: true, error: '' });
    const paginas = sigue ? 1 : Math.max(1, previa?.paginas || 0);
    let items = sigue ? previa.items : [], cursor = sigue ? previa.siguiente : '', leidas = 0;
    for (; leidas < paginas; leidas++) {
      const { r, vigente } = await pide({ action: 'crmCola', operation: 'lista', bandeja, cursor });
      if (!vigente) return;
      if (!r?.ok || !Array.isArray(r.items)) return ponLista(bandeja, { cargando: false, error: clasificaFallo(r).texto, cargadaAt: 0 });
      const vistos = new Set(items.map(x => x.conversation_id));
      items = [...items, ...r.items.filter(x => !vistos.has(x.conversation_id))];
      cursor = typeof r.siguiente === 'string' ? r.siguiente : '';
      if (!cursor) { leidas++; break; }
    }
    ponLista(bandeja, { items, siguiente: cursor, paginas: sigue ? previa.paginas + 1 : leidas, cargando: false, firma: firma(bandeja), cargadaAt: ahora() });
  }
  // Sin firma la lista queda por repasar, pero respeta la espera por páginas.
  const porRepasar = (listas, ids) => Object.fromEntries(Object.entries(listas)
    .map(([bandeja, l]) => [bandeja, { ...l, items: l.items.filter(x => !ids.has(x.conversation_id)), firma: '' }]));
  const caducada = bandeja => {
    const l = estado.listas[bandeja];
    if (!l || !l.cargadaAt) return true;
    // Cada página abierta es una petición: con varias, el repaso se espacia para no gastar el cupo. El margen de 30 s
    // es el paso del reloj, para que caiga justo en el resumen que toca.
    if (l.paginas > 1 && ahora() - l.cargadaAt < l.paginas * REFRESCO_MS - 30_000) return false;
    return l.firma !== firma(bandeja) || ahora() - l.cargadaAt > LISTA_VALE_MS;
  };

  // ---- resumen ----
  async function actualiza() {
    if (!estado.aplica) return;
    const pedido = ahora();
    intento = pedido;
    const { r, vigente } = await pide({ action: 'crmCola', operation: 'resumen' });
    if (!vigente) return;
    if (!r?.ok || r.sombra !== true || !r.bandejas || typeof r.contador !== 'number') {
      const fallo = clasificaFallo(r);
      const olvida = fallo.tipo === 'no_instalada' || fallo.tipo === 'sin_permiso';
      pon({ fallo, ...(olvida ? { resumen: null, listas: {}, sombra: null, registro: null } : {}) });
      return cambio();
    }
    const ocultas = estado.ocultas.filter(o => pedido < o.at + RECLASIFICA_MS);
    const sueltas = new Set(estado.ocultas.filter(o => !ocultas.includes(o)).map(o => o.id));
    pon({ resumen: r, recibido: ahora(), fallo: null, ocultas, listas: sueltas.size ? porRepasar(estado.listas, sueltas) : estado.listas });
    cambio();
    await completa();
  }
  // Fuera de «Hoy» basta el resumen para el contador: las listas se piden cuando alguien las mira.
  async function completa() {
    if (!aLaVista() || !estado.resumen || estado.fallo) return;
    if (estado.parte === 'sombra') await cargaSombra();
    else if (caducada(estado.bandeja)) await carga(estado.bandeja);
  }
  const entra = () => reloj && ahora() - intento >= REFRESCO_MS && !estado.fallo ? actualiza() : completa();

  // ---- sombra ----
  async function cargaSombra() {
    const { r, vigente } = await pide({ action: 'crmSombra', operation: 'estado' });
    if (!vigente) return;
    if (r?.ok && r.sombra === true) return pon({ sombra: r, errorSombra: '' });
    pon({ errorSombra: clasificaFallo(r).texto });
  }
  async function masRegistro() {
    const previo = estado.registro?.siguiente ? estado.registro : null;   // sin más páginas, se pide de nuevo entero
    const { r, vigente } = await pide({ action: 'crmSombra', operation: 'registro', cursor: previo?.siguiente || '' });
    if (!vigente) return;
    if (!r?.ok || !Array.isArray(r.items)) return avisa('No se pudo leer el registro', clasificaFallo(r).texto);
    pon({ registro: { items: [...(previo?.items || []), ...r.items], siguiente: r.siguiente || '' } });
  }
  async function borradores(activo) {
    if (activo === !!estado.sombra?.borradores?.activo) return;
    if (activo && !await confirma('La IA local redactará muestras de texto en la PC del negocio, que comparte la tarjeta con PhotoCraft.\n\nNada se envía. ¿Encender las muestras?', { si: 'Encender' })) return;
    const { r, vigente } = await pide({ action: 'crmSombra', operation: 'borradores', activo });
    if (!vigente) return;
    if (!r?.ok) return avisa('No se pudo cambiar', r?.status === 403 ? 'Solo el dueño puede cambiar las muestras.' : clasificaFallo(r).texto);
    pon({ sombra: r, errorSombra: '' });
  }
  async function copiaTexto(texto) {
    if (!texto) return;
    try { await copia(texto); avisa('Texto copiado', 'No se envió nada.'); }
    catch { avisa('No se pudo copiar', 'Selecciónelo y cópielo a mano.'); }
  }

  // ---- acciones de una fila ----
  function busca(id) {
    for (const bandeja of [estado.bandeja, ...Object.keys(estado.listas)]) {
      const item = estado.listas[bandeja]?.items.find(x => x.conversation_id === id);
      if (item) return { item, bandeja };
    }
    return null;
  }
  async function marca(id, fields, titulo) {
    const hallada = busca(id);
    if (!hallada || ocupadas.has(id)) return;
    ocupadas.add(id);
    const { r, vigente } = await pide({ action: 'updateLead', conversation_id: id, fields });
    ocupadas.delete(id);
    if (!vigente) return;
    if (!r?.ok) return avisa('No se pudo marcar', r?.error || 'Actualice el chat antes de volver a intentarlo.');
    const { item, bandeja } = hallada;
    const oculta = { id, at: ahora(), bandeja, grupo: grupoDe(bandeja, item), cuenta: cuentaEnContador(bandeja, item, ahora()) };
    pon({ ocultas: [...estado.ocultas.filter(o => o.id !== id), oculta], pospone: '', fecha: '' });
    marcada(id, fields);
    cambio();
    avisa(titulo, 'Si el cliente vuelve a escribir, reaparece.');
  }
  // Las promesas se cuentan como vencidas, de hoy o futuras; las demás, por antigüedad.
  function grupoDe(bandeja, item) {
    if (bandeja !== 'promesas') return item.grupo || 'hoy';
    const t = Date.parse(item.desde_at), dia = fechaDentroDe(0, ahora()), suyo = fechaDentroDe(0, t || ahora());
    return suyo < dia ? 'vencidas' : suyo > dia ? 'futuras' : 'hoy';
  }
  const marcaDe = id => busca(id)?.item.ultimo_at || new Date(ahora()).toISOString();
  // «Atendido» vale hasta lo que la fila mostraba (su último mensaje o lo que la puso en la lista), no hasta la hora del clic:
  // lo que entró después y nadie vio sigue pendiente.
  function vistoHasta(id) {
    const x = busca(id)?.item, visto = [x?.ultimo_at, x?.desde_at].map(v => Date.parse(v)).filter(Number.isFinite);
    return new Date(visto.length ? Math.min(ahora(), Math.max(...visto)) : ahora()).toISOString();
  }
  const atiende = id => marca(id, { atendido_at: vistoHasta(id), cola_omitida_at: marcaDe(id) }, 'Atendido');
  async function pospone(id, { dias, fecha } = {}) {
    const cuandoSea = seguimientoEl(dias ? fechaDentroDe(dias, ahora()) : fecha, ahora());
    if (!cuandoSea) return avisa('Fecha no válida', 'Elija una fecha a partir de mañana.');
    await marca(id, { follow_up_at: cuandoSea, cola_omitida_at: marcaDe(id) }, 'Pospuesto');
  }

  function elige(bandeja) {
    pon({ bandeja, pospone: '', fecha: '' });
    const pedido = caducada(bandeja) ? carga(bandeja) : Promise.resolve();
    raiz?.querySelector('#colaLista')?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
    return pedido;
  }
  const mas = () => carga(estado.bandeja, { sigue: true });
  function antes() {
    const abierto = !estado.antesAbierto[estado.bandeja];
    pon({ antesAbierto: { ...estado.antesAbierto, [estado.bandeja]: abierto } });
    const l = estado.listas[estado.bandeja];
    return abierto && l?.siguiente && !l.items.some(x => x.grupo === 'antes') ? mas() : Promise.resolve();
  }
  function parte(cual) {
    pon({ parte: cual, pospone: '' });
    return cual === 'sombra' ? cargaSombra() : caducada(estado.bandeja) ? carga(estado.bandeja) : Promise.resolve();
  }

  const PULSA = {
    colaBandeja: v => elige(v), colaMas: () => mas(), colaAntes: () => antes(), colaParte: v => parte(v), colaAbre: v => abreChat(v), colaVista: v => irA(v),
    colaAtiende: v => atiende(v), colaPospone: v => pon({ pospone: estado.pospone === v ? '' : v, fecha: '' }),
    colaDias: v => pospone(estado.pospone, { dias: Number(v) }), colaGuardaFecha: () => pospone(estado.pospone, { fecha: estado.fecha }),
    colaCierra: () => pon({ pospone: '', fecha: '' }), colaBorradores: v => borradores(v === 'si'),
    colaCopia: v => copiaTexto(estado.sombra?.programados?.find(x => x.conversation_id === v)?.borrador),
    colaCopiaRegistro: v => copiaTexto(estado.registro?.items?.[Number(v)]?.borrador),
    colaRegistro: () => masRegistro(), colaReintenta: () => actualiza(), colaReintentaLista: () => carga(estado.bandeja),
  };
  function clic(ev) {
    const datos = ev.target.closest('button')?.dataset;
    const clave = datos && Object.keys(PULSA).find(k => k in datos);
    return clave ? PULSA[clave](datos[clave]) : undefined;
  }

  function monta(el) {
    raiz = el;
    raiz.addEventListener('click', clic);
    raiz.addEventListener('input', ev => { if ('colaFecha' in (ev.target.dataset || {})) estado = { ...estado, fecha: ev.target.value }; });
    pinta();
  }
  function tic() {
    if (!reloj || !visible() || estado.pospone) return Promise.resolve();
    const espera = ['no_instalada', 'sin_permiso'].includes(estado.fallo?.tipo) ? SIN_FUNCION_MS : REFRESCO_MS;
    return ahora() - intento >= espera ? actualiza() : Promise.resolve();
  }
  function detiene() {
    turno++; intento = 0; ocupadas.clear();
    if (reloj) { clearInterval(reloj); reloj = null; }
  }
  // Al entrar (o cambiar de cuenta) no queda nada de la sesión anterior.
  function arranca({ aplica = true } = {}) {
    detiene();
    estado = { ...inicial(), aplica };
    pinta();
    if (!aplica) return Promise.resolve();
    reloj = setInterval(() => { void tic(); }, 30_000);
    reloj.unref?.();
    return visible() ? actualiza() : Promise.resolve();
  }
  function reinicia() { detiene(); estado = inicial(); pinta(); }

  return { monta, entra, arranca, reinicia, actualiza, tic, cuenta, modo, html, clic, elige, mas, antes, parte, atiende, pospone, borradores, masRegistro };
}
