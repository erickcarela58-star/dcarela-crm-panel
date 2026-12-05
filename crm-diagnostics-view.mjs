const NAMES = Object.freeze({
  app_error:'Error del panel', promise_error:'Error de una tarea', api_error:'Error de la API',
  sync_error:'Sincronización interrumpida', sync_recovered:'Sincronización recuperada',
  live_error:'Avisos en vivo no disponibles', live_closed:'Canal en vivo cerrado',
  live_ready:'Canal en vivo conectado', offline:'Navegador sin conexión', online:'Navegador conectado',
});
const LANES = Object.freeze({messages:'Mensajes',chat:'Conversaciones',pending:'Pendientes',aux:'Otras consultas'});

export function createDiagnosticsView({hueco, esc}) {
  let mounted = false;
  const date = value => value ? new Date(value).toLocaleString('es-DO', {day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'}) : 'Sin respuesta todavía';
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
    const rows = diag.entries();
    root.querySelector('[data-diag-count]').textContent = rows.length + ' eventos de los últimos 7 días';
    root.querySelector('[data-diag-rows]').innerHTML = rows.length
      ? '<table><thead><tr><th>Hora</th><th>Evento</th><th>Detalle</th></tr></thead><tbody>'
        + rows.map(row => {
          const detail = [row.component, LANES[row.lane], row.action, row.code, row.status ? 'HTTP ' + row.status : '', row.count > 1 ? '×' + row.count : ''].filter(Boolean).join(' · ');
          return '<tr><td>' + esc(date(row.at)) + '</td><td>' + esc(NAMES[row.type] || row.type) + '</td><td>' + esc(detail || '—') + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<div class="diagnosticos-vacio">Todavía no hay eventos registrados en este navegador.</div>';
  };
  return function montaDiagnosticos() {
    if (mounted) { render(); return; }
    mounted = true;
    const root = hueco('diagnostics', '<div class="hoja"><h1>Registro de errores</h1>'
      + '<p class="bajada">Estado de la recepción y fallos del CRM en este navegador. Se conservan 7 días sin guardar teléfonos, mensajes, imágenes ni contraseñas.</p>'
      + '<div class="diagnosticos-estado" data-diag-state></div>'
      + '<div class="diagnosticos-acciones"><button type="button" class="btn-linea" data-diag-download>Descargar diagnóstico</button>'
      + '<span data-diag-count></span></div><div class="diagnosticos-tabla" data-diag-rows></div></div>');
    root.querySelector('[data-diag-download]').addEventListener('click', () => {
      const diag = globalThis.DcarelaDiagnostics;
      if (!diag) return;
      const blob = new Blob([JSON.stringify({exportedAt:new Date().toISOString(), status:diag.status(), events:diag.entries()}, null, 2)], {type:'application/json'});
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'crm-diagnostico-' + new Date().toISOString().slice(0, 10) + '.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    });
    globalThis.DcarelaDiagnostics?.subscribe(render);
    render();
  };
}
