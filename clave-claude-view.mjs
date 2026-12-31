// La clave de la API de Claude, en Configuración › Clave de Claude. Se pega aquí, el servidor la prueba y la guarda cifrada; nunca vuelve a la
// pantalla. También dice quién la usaría ahora: con todo apagado, una clave buena no hace nada.
const enRD = v => new Date(v).toLocaleString('es-DO', { timeZone:'America/Santo_Domingo', day:'numeric', month:'long', hour:'numeric', minute:'2-digit' });
const MODO = { active:'La usa', shadow:'La usa en prueba', off:'Apagado' };

export function pintaClave(d, esc) {
  const chip = d.hay ? '<i class="chip ok">Puesta</i>' : '<i class="chip mal">Falta</i>';
  const donde = !d.hay ? 'No hay clave: Claude no trabaja en esta computadora.' : d.origen === 'panel' ? 'Guardada desde aquí' + (d.guardada ? ' (' + enRD(d.guardada) + ')' : '') + '. Sirve en las dos computadoras.' : 'Está guardada solo en la computadora que manda ahora. Póngala aquí para que sirva en las dos.';
  const usos = d.usos.map(u => '<li><b>' + esc(u.nombre) + '</b> <span>' + esc(!d.hay && u.modo !== 'off' && !u.aparte ? 'Encendido, esperando la clave' : MODO[u.modo] || 'Apagado') + (u.aparte ? '. Contesta desde la nube con su propia clave; esta no se la cambia.' : '') + '</span></li>').join('');
  return '<div class="cl-caja" data-clave><p class="cl-estado">' + chip + '<span>' + esc(donde) + '</span></p>'
    + (d.ilegible ? '<p class="cf-aviso" role="alert">La clave guardada no se pudo abrir en esta computadora. Póngala otra vez.</p>' : '')
    + '<form class="cl-pone" data-clave-form><label for="clClave">' + (d.hay ? 'Cambiarla' : 'Pegue la clave aquí') + '</label><div><input id="clClave" type="password" name="clave" autocomplete="off" spellcheck="false" maxlength="300" placeholder="sk-ant-…" required>'
    + '<button type="submit" class="btn-solido">Probar y guardar</button></div></form>'
    + '<p class="cl-dice" role="status" data-clave-dice>' + esc(d.prueba?.dice || '') + '</p>'
    + '<p class="cl-pie"><a class="btn-linea" href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">Crear una clave</a>'
    + (d.hay ? '<button type="button" class="btn-linea" data-clave-prueba>Probar la que está</button>' + (d.origen === 'panel' ? '<button type="button" class="btn-linea" data-clave-quita>Quitar</button>' : '') : '') + '</p>'
    + '<h3>Quién la usa</h3><ul class="cl-usos">' + usos + '</ul></div>';
}

export function createClaveClaude({ esc, llama, avisa, confirma }) {
  let nodo = null, ocupado = false;
  const pide = extra => llama({ action:'crmClaveClaude', ...extra }).catch(() => null);
  const error = r => r?.error || 'Sin respuesta del servidor.';
  async function carga() {
    const r = await pide({ operation:'lee' });
    if (r?.ok && r.usos) nodo.innerHTML = pintaClave(r, esc);
    // Nunca en blanco: si aquí no se puede poner, se dice por qué.
    else if (r?.status === 403) nodo.innerHTML = '<p class="cf-aviso">Solo un administrador puede ver o cambiar la clave.</p>';
    else if ([400, 404].includes(r?.status)) nodo.innerHTML = '<p class="cf-aviso" role="alert">Este servidor todavía no guarda la clave desde aquí. <button type="button" class="btn-linea" data-clave-otra>Reintentar</button></p>';
    else nodo.innerHTML = '<p class="cf-aviso" role="alert">' + esc('No se pudo leer la clave de Claude. ' + error(r)) + ' <button type="button" class="btn-linea" data-clave-otra>Reintentar</button></p>';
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
