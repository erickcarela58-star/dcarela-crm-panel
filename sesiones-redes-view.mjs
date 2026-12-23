// Estados y redes por sesión: lo que saldrá solo, qué día y por qué. Quitar una sesión, cambiar su día o anotar el cumpleaños.
// El plan lo hace el servidor (sesiones-redes.cjs); aquí se enseña y se corrige.
const TIPO = { xv:'Quinceañera', cumpleanos:'Cumpleaños', infantil:'Infantil', maternidad:'Maternidad', embarazadas:'Maternidad', graduacion:'Graduación', bodas:'Boda', boda:'Boda', familiar:'Familia', pareja:'Pareja', navidad:'Navidad', personal:'Personal' };
const ESTADO = {
  programada:['Programada', 'ok'], preguntar:['Falta el cumpleaños', 'medio'], esperando:['Esperando al cliente', 'medio'], revisando:['Revisando las fotos', 'medio'],
  publicando:['Publicando', 'medio'], publicada:['Publicada', 'ok'], en_prueba:['Se habría publicado', 'medio'], fallo:['No salió', 'mal'], fuera:['No se publica', 'medio'], quitada:['Quitada', 'medio'],
  retirando:['Retirando', 'medio'], retirada:['Retirada', 'medio'], retirar_a_mano:['Falta borrarla de las redes', 'mal'],
};
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'], MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const VIVOS = new Set(['programada', 'preguntar', 'esperando', 'revisando']), DE_CUMPLE = new Set(['xv', 'cumpleanos', 'infantil']);
export function diaYHora(fecha, hora) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) return '';
  const [a, m, d] = fecha.split('-').map(Number), [h, min] = String(hora || '').split(':').map(Number);
  return DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()] + ' ' + d + ' de ' + MESES[m - 1] + (Number.isFinite(h) ? ', ' + (h % 12 || 12) + ':' + String(min).padStart(2, '0') + (h < 12 ? ' a. m.' : ' p. m.') : '');
}
const MINIATURA = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
const nombreTipo = t => TIPO[t] || (t ? t[0].toUpperCase() + t.slice(1) : 'Sesión');
const boton = (op, texto) => '<button type="button" class="btn-linea" data-sr="' + op + '">' + texto + '</button>';
function tarjeta(s, esc) {
  const [chip, clase] = ESTADO[s.estado] || [s.estado, 'medio'], minis = (s.miniaturas || []).filter(b => MINIATURA.test(b)).slice(0, 3), mas = Number(s.total) - minis.length, vivo = VIVOS.has(s.estado);
  return '<li class="sr-ses" data-sr-id="' + esc(s.id) + '"><div class="sr-fotos">' + minis.map(b => '<img src="' + esc(b) + '" alt="">').join('') + (minis.length && mas > 0 ? '<i>+' + mas + '</i>' : '') + '</div>'
    + '<div class="sr-datos"><b>' + esc(s.cliente || 'Cliente') + '</b><span>' + esc(nombreTipo(s.categoria)) + ' · ' + Number(s.total) + (Number(s.total) === 1 ? ' foto' : ' fotos') + '</span>'
    + '<span><i class="chip ' + clase + '">' + esc(chip) + '</i>' + (s.fecha && s.estado !== 'fuera' ? ' ' + esc(diaYHora(s.fecha, s.hora)) : '') + '</span>'
    + (s.motivo ? '<span class="sr-motivo">' + esc(s.motivo) + '</span>' : '') + '</div>'
    + '<div class="sr-acc">' + (vivo ? boton('fecha', 'Cambiar día') + (DE_CUMPLE.has(s.categoria) ? boton('cumple', s.cumple ? 'Corregir cumpleaños' : 'Poner cumpleaños') : '') + boton('quita', 'Quitar') : ['quitada', 'en_prueba', 'fallo'].includes(s.estado) ? boton('repone', 'Volver a poner') : '') + '</div></li>';
}
const MODO = { vivo:'Salen solas en Estado, Instagram y Facebook.', sombra:'En prueba: arma el plan, pero no publica ni escribe a nadie.', apagado:'Apagado.' };
export function pintaSesiones(datos, esc) {
  if (!datos) return '';
  if (!datos.ok) return '<section class="sr"><header><h2>Sesiones programadas solas</h2></header><p class="cfgnota">' + esc(datos.error || 'No se pudo leer el plan.') + '</p></section>';
  const l = datos.sesiones || [], h = datos.hechas || [];
  return '<section class="sr" aria-label="Sesiones programadas solas"><header><h2>Sesiones programadas solas</h2><i class="chip ' + (datos.modo === 'vivo' ? 'ok' : 'medio') + '">' + (datos.modo === 'vivo' ? 'Funcionando' : datos.modo === 'sombra' ? 'En prueba' : 'Apagado') + '</i></header>'
    + '<p class="cfgnota">' + (MODO[datos.modo] || '') + ' Solo se detienen si el cliente dice que no o si son fotos en ropa interior.</p>'
    + (l.length ? '<ul>' + l.map(s => tarjeta(s, esc)).join('') + '</ul>' : '<p class="cfgnota">No hay sesiones por publicar.</p>')
    + (h.length ? '<details><summary>Anteriores · ' + h.length + '</summary><ul>' + h.map(s => tarjeta(s, esc)).join('') + '</ul></details>' : '') + '</section>';
}
export function creaSesiones({ llama, avisa, cuadro, confirma, esc, repinta }) {
  let datos = null, leido = 0, ocupado = false;
  const guarda = r => { if (r?.ok) { datos = r; leido = Date.now(); } return r; };
  return {
    html: () => pintaSesiones(datos, esc),
    async carga(forzar = false) {
      if (ocupado || !forzar && datos && Date.now() - leido < 60000) return;
      ocupado = true;
      const r = await llama({ action:'sesionesRedes', operation:'lista' });
      ocupado = false; leido = Date.now();
      if (r?.ok) datos = r; else if (!datos?.ok) datos = { ok:false, error: r?.error || '' };
      repinta();
    },
    async clic(b) {
      const id = b.closest('[data-sr-id]')?.dataset.srId, s = [...(datos?.sesiones || []), ...(datos?.hechas || [])].find(x => x.id === id), op = b.dataset.sr;
      if (!s || b.disabled) return;
      let extra = {};
      if (op === 'quita' && !await confirma('Las fotos de ' + (s.cliente || 'esta sesión') + ' no se publicarán.', { si:'Quitar' })) return;
      if (op === 'fecha') {
        extra = await cuadro('Cambiar día', '<div class="par"><div class="campo"><label for="srFecha">Día</label><input type="date" id="srFecha" value="' + esc(s.fecha || '') + '"></div><div class="campo"><label for="srHora">Hora</label><input type="time" id="srHora" min="07:00" max="21:59" value="' + esc(s.hora || '18:00') + '"></div></div>', 'Guardar',
          m => m.querySelector('#srFecha').value && m.querySelector('#srHora').value ? { fecha:m.querySelector('#srFecha').value, hora:m.querySelector('#srHora').value } : null);
      }
      if (op === 'cumple') {
        const [mes, dia] = String(s.cumple || '').split('-').map(Number);
        extra = await cuadro('Cumpleaños', '<div class="par"><div class="campo"><label for="srDia">Día</label><select id="srDia"><option value="">Elija</option>' + Array.from({ length:31 }, (_, i) => '<option' + (i + 1 === dia ? ' selected' : '') + '>' + (i + 1) + '</option>').join('') + '</select></div><div class="campo"><label for="srMes">Mes</label><select id="srMes"><option value="">Elija</option>' + MESES.map((m, i) => '<option value="' + (i + 1) + '"' + (i + 1 === mes ? ' selected' : '') + '>' + m + '</option>').join('') + '</select></div></div>', 'Guardar',
          m => { const d = m.querySelector('#srDia').value, x = m.querySelector('#srMes').value; return d && x ? { cumple: x.padStart(2, '0') + '-' + d.padStart(2, '0') } : null; });
      }
      if (!extra) return;
      b.disabled = true;
      const r = guarda(await llama({ action:'sesionesRedes', operation:op, id, ...(op === 'fecha' ? { fecha:extra.fecha, hora:extra.hora } : op === 'cumple' ? { cumple:extra.cumple } : {}) }));
      if (!r?.ok) { b.disabled = false; return avisa('No se guardó', r?.error || 'Sin respuesta del servidor.'); }
      repinta();
    },
  };
}
