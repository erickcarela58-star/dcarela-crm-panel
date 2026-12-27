// La clave de la API de Claude, en Configuración › IA conectada. Se pega aquí, el servidor la prueba y la guarda cifrada; nunca vuelve a la
// pantalla. También dice quién la usaría ahora: con todo apagado, una clave buena no hace nada.
const enRD = v => new Date(v).toLocaleString('es-DO', { timeZone:'America/Santo_Domingo', day:'numeric', month:'long', hour:'numeric', minute:'2-digit' });
const MODO = { active:'La usa', shadow:'La usa en prueba', off:'Apagado' };

export function pintaClave(d, esc) {
  const chip = d.hay ? '<i class="chip ok">Puesta</i>' : '<i class="chip medio">Falta</i>';
  const donde = !d.hay ? 'No hay clave: Claude no trabaja en esta computadora.' : d.origen === 'panel' ? 'Guardada desde aquí' + (d.guardada ? ' (' + enRD(d.guardada) + ')' : '') + '. Sirve en las dos computadoras.' : 'Está guardada solo en la computadora que manda ahora. Póngala aquí para que sirva en las dos.';
  const usos = d.usos.map(u => '<li><b>' + esc(u.nombre) + '</b> <span>' + esc(!d.hay && u.modo !== 'off' && !u.aparte ? 'Encendido, esperando la clave' : MODO[u.modo] || 'Apagado') + (u.aparte ? '. Contesta desde la nube con su propia clave; esta no se la cambia.' : '') + '</span></li>').join('');
  return '<article class="ia-tarea" data-clave><header><h3>Clave de Claude</h3>' + chip + '</header><p>' + esc(donde) + '</p>'
    + (d.ilegible ? '<p class="cf-aviso" role="alert">La clave guardada no se pudo abrir en esta computadora. Póngala otra vez.</p>' : '')
    + '<form class="ia-elige" data-clave-form><label>' + (d.hay ? 'Cambiarla' : 'Pegue la clave') + '<input type="password" name="clave" autocomplete="off" spellcheck="false" maxlength="300" placeholder="sk-ant-…" required></label>'
    + '<button type="submit" class="btn-solido">Probar y guardar</button></form>'
    + (d.hay ? '<p><button type="button" class="btn-linea" data-clave-prueba>Probar la que está</button>' + (d.origen === 'panel' ? ' <button type="button" class="btn-linea" data-clave-quita>Quitar</button>' : '') + '</p>' : '')
    + '<p role="status" data-clave-dice>' + esc(d.prueba?.dice || '') + '</p><h3>Quién la usa</h3><ul>' + usos + '</ul></article>';
}

export function createClaveClaude({ esc, llama, avisa, confirma }) {
  let nodo = null, ocupado = false;
  const pide = extra => llama({ action:'crmClaveClaude', ...extra }).catch(() => null);
  const error = r => r?.error || 'Sin respuesta del servidor.';
  async function carga() {
    const r = await pide({ operation:'lee' });
    if (r?.ok) nodo.innerHTML = pintaClave(r, esc);
    // Un servidor anterior no trae esta parte; un agente no la ve.
    else nodo.innerHTML = [400, 403, 404].includes(r?.status) ? '' : '<p class="cf-aviso" role="alert">' + esc('No se pudo leer la clave de Claude. ' + error(r)) + ' <button type="button" class="btn-linea" data-clave-otra>Reintentar</button></p>';
  }
  async function hace(extra, titulo) {
    if (ocupado) return;
    ocupado = true;
    nodo.querySelectorAll('button,input').forEach(x => { x.disabled = true; });
    nodo.querySelector('[data-clave-dice]').textContent = 'Un momento…';
    const r = await pide(extra);
    ocupado = false;
    if (r?.ok) nodo.innerHTML = pintaClave(r, esc);
    else { nodo.querySelectorAll('button,input').forEach(x => { x.disabled = false; }); nodo.querySelector('[data-clave-dice]').textContent = error(r); }
    if (r?.reinicia) avisa(titulo, 'El CRM se reinicia para usar el cambio: vuelve en medio minuto.');
  }
  return { monta(donde) {
    nodo = donde;
    nodo.addEventListener('submit', ev => {
      ev.preventDefault(); ev.stopPropagation();
      const campo = ev.target.elements.clave, valor = campo.value.trim();
      campo.value = '';
      if (valor) void hace({ operation:'guarda', valor }, 'Clave guardada');
    });
    nodo.addEventListener('change', ev => ev.stopPropagation());
    nodo.addEventListener('click', async ev => {
      if (ev.target.closest('[data-clave-otra]')) return void carga();
      if (ev.target.closest('[data-clave-prueba]')) return void hace({ operation:'prueba' }, '');
      if (ev.target.closest('[data-clave-quita]') && await confirma('¿Quitar la clave de Claude? Lo que la use dejará de trabajar con Claude.', { si:'Quitar', no:'Dejarla' })) void hace({ operation:'quita' }, 'Clave quitada');
    });
    void carga();
  } };
}
