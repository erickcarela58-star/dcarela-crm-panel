const NAMES = Object.freeze({
  app_error:'Error del panel', promise_error:'Error de una tarea', api_error:'Una acción no se completó',
  sync_error:'Sincronización interrumpida', sync_recovered:'Sincronización recuperada',
  live_error:'Avisos en vivo no disponibles', live_closed:'Canal en vivo cerrado',
  live_ready:'Canal en vivo conectado', offline:'Equipo sin internet', online:'Equipo con internet',
});
const LANES = Object.freeze({messages:'Mensajes',chat:'Conversaciones',pending:'Pendientes',aux:'Otras consultas'});
const SIN_ACCION = new Set(['sync_recovered','live_ready','online']);
const ENVIO = /^(send|sendText|sendTemplate|send_media|bridgeQueue)$/;
const PROPIA = 'crmDiagnostico', SUBE_MS = 60_000, MAX_SUBIDA = 50, CLAVE_EQUIPO = 'dcarela.crm.equipo', CLAVE_SUBIDO = 'dcarela.crm.diagnostics.subido';

// Qué hacer con cada evento, en palabras de quien atiende.
export function queHacer(row) {
  if (SIN_ACCION.has(row.type)) return 'Nada: ya se recuperó.';
  if (row.type === 'offline') return 'Revise el internet de ese equipo.';
  if (row.type === 'live_closed' || row.type === 'live_error' || row.type === 'sync_error') return 'Se reintenta solo. Si sigue más de 5 minutos, revise que SERVICIOS esté encendida.';
  if (row.type === 'app_error' || row.type === 'promise_error') return 'Recargue el CRM. Si se repite, descargue el diagnóstico.';
  if (ENVIO.test(row.action || '')) return 'Abra el chat y compruebe si el mensaje salió antes de repetirlo.';
  if (row.code === 'migration_in_progress') return 'Esa función aún está cerrada; no se hizo ningún cambio.';
  if (row.status === 401) return 'Cierre sesión y vuelva a entrar.';
  if (row.status === 403) return 'Esa cuenta no tiene permiso para esa acción.';
  if (row.status === 409) return 'Otra persona lo cambió antes. Actualice y revise.';
  if (row.status >= 500 || !row.status) return 'El servidor no respondió. Espere un momento y repita la acción.';
  return 'Revise los datos y repita la acción.';
}

// Agrupa lo repetido para decir desde cuándo pasa, en vez de una fila por intento.
export function agrupa(rows) {
  const grupos = new Map();
  for (const row of rows) {
    const clave = [row.equipo, row.type, row.component, row.lane, row.action, row.code, row.status].join('|'), previo = grupos.get(clave);
    const at = new Date(row.at).toISOString();
    if (!previo) grupos.set(clave, {...row, at, desde: at, count: Number(row.count || 1)});
    else Object.assign(previo, {at: at > previo.at ? at : previo.at, desde: at < previo.desde ? at : previo.desde, count: previo.count + Number(row.count || 1)});
  }
  return [...grupos.values()].sort((a, b) => b.at.localeCompare(a.at));
}

export function createDiagnosticsView({hueco, esc, llama}) {
  let mounted = false, alcance = 'todos', comunes = null, fallo = '';
  const guarda = globalThis.localStorage;
  const equipo = () => {
    let id = '';
    try { id = guarda.getItem(CLAVE_EQUIPO) || ''; } catch {}
    if (/^[A-Z0-9]{6}$/.test(id)) return id;
    id = crypto.randomUUID().replaceAll('-', '').slice(0, 6).toUpperCase();
    try { guarda.setItem(CLAVE_EQUIPO, id); } catch {}
    return id;
  };
  const date = value => value ? new Date(value).toLocaleString('es-DO', {day:'numeric',month:'short',hour:'numeric',minute:'2-digit'}) : 'Sin respuesta todavía';
  // Sube lo nuevo de este navegador. Sus propios fallos no se registran como novedad: se repetirían sin fin.
  let subiendo = false;
  async function sube() {
    const diag = globalThis.DcarelaDiagnostics;
    if (!diag || subiendo) return;
    let hasta = '';
    try { hasta = guarda.getItem(CLAVE_SUBIDO) || ''; } catch {}
    const nuevos = diag.entries().filter(row => row.at > hasta && row.action !== PROPIA).sort((a, b) => a.at.localeCompare(b.at)).slice(0, MAX_SUBIDA);
    if (!nuevos.some(row => !SIN_ACCION.has(row.type))) return;
    subiendo = true;
    try {
      const r = await llama({action:PROPIA, operation:'sube', equipo:equipo(), eventos:nuevos});
      if (r?.ok) try { guarda.setItem(CLAVE_SUBIDO, nuevos.at(-1).at); } catch {}
    } finally { subiendo = false; }
  }
  if (guarda) setInterval(() => void sube(), SUBE_MS);

  const render = () => {
    const diag = globalThis.DcarelaDiagnostics;
    const root = document.getElementById('vista-diagnostics');
    if (!diag || !root) return;
    const state = diag.status();
    root.querySelector('[data-diag-state]').innerHTML =
      '<div><b>Internet</b><span>' + (state.online ? 'Conectado' : 'Sin conexión') + '</span></div>'
      + '<div><b>Avisos en vivo</b><span>' + esc(state.live) + '</span></div>'
      + '<div><b>Mensajes</b><span>' + esc(date(state.lanes.messages)) + '</span></div>'
      + '<div><b>Conversaciones</b><span>' + esc(date(state.lanes.chat)) + '</span></div>'
      + '<div><b>Pendientes</b><span>' + esc(date(state.lanes.pending)) + '</span></div>';
    root.querySelectorAll('[data-diag-alcance]').forEach(b => { const on = b.dataset.diagAlcance === alcance; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    const deTodos = alcance === 'todos', rows = agrupa(deTodos ? comunes || [] : diag.entries().filter(row => row.action !== PROPIA));
    root.querySelector('[data-diag-count]').textContent = deTodos && fallo ? fallo : deTodos && !comunes ? 'Consultando…'
      : rows.length + (rows.length === 1 ? ' aviso' : ' avisos') + (deTodos ? ' de los últimos 14 días' : ' de los últimos 7 días') + ' · Este equipo es ' + equipo();
    root.querySelector('[data-diag-rows]').innerHTML = rows.length
      ? '<table><thead><tr><th>Última vez</th><th>Qué pasó</th><th>Qué hacer</th></tr></thead><tbody>'
        + rows.map(row => {
          const detail = [deTodos ? 'Equipo ' + row.equipo + (row.persona ? ' (' + row.persona + ')' : '') : '', LANES[row.lane], row.action, row.code, row.status ? 'HTTP ' + row.status : ''].filter(Boolean).join(' · ');
          return '<tr><td>' + esc(date(row.at)) + (row.count > 1 ? '<small>' + row.count + ' veces desde ' + esc(date(row.desde)) + '</small>' : '') + '</td><td><b>' + esc(NAMES[row.type] || row.type) + '</b><small>' + esc(detail) + '</small></td><td>' + esc(queHacer(row)) + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<div class="diagnosticos-vacio">' + (deTodos && (fallo || !comunes) ? 'El registro común necesita conexión con el servidor. «Este navegador» sí se puede consultar.' : 'No hay errores registrados.') + '</div>';
  };
  async function carga() {
    await sube();
    const r = await llama({action:PROPIA, operation:'lista'});
    if (r?.ok) { comunes = r.eventos; fallo = ''; } else fallo = 'No se pudo consultar el registro común.';
    render();
  }
  return function montaDiagnosticos() {
    if (mounted) { render(); void carga(); return; }
    mounted = true;
    const root = hueco('diagnostics', '<div class="hoja"><h1>Registro de errores</h1>'
      + '<p class="bajada">Fallos del CRM en todos los equipos. No guarda teléfonos, mensajes, imágenes ni contraseñas.</p>'
      + '<div class="diagnosticos-estado" data-diag-state></div>'
      + '<div class="diagnosticos-acciones"><div class="segmento" role="group" aria-label="Equipos"><button type="button" data-diag-alcance="todos">Todos los equipos</button><button type="button" data-diag-alcance="este">Este navegador</button></div>'
      + '<button type="button" class="btn-linea" data-diag-download>Descargar diagnóstico</button>'
      + '<span data-diag-count role="status"></span></div><div class="diagnosticos-tabla" data-diag-rows></div></div>');
    root.addEventListener('click', event => {
      const boton = event.target.closest('[data-diag-alcance]');
      if (boton) { alcance = boton.dataset.diagAlcance; render(); }
    });
    root.querySelector('[data-diag-download]').addEventListener('click', () => {
      const diag = globalThis.DcarelaDiagnostics;
      if (!diag) return;
      const blob = new Blob([JSON.stringify({exportedAt:new Date().toISOString(), equipo:equipo(), status:diag.status(), events:diag.entries(), todos:comunes}, null, 2)], {type:'application/json'});
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'crm-diagnostico-' + new Date().toISOString().slice(0, 10) + '.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    });
    globalThis.DcarelaDiagnostics?.subscribe(render);
    render();
    void carga();
  };
}
