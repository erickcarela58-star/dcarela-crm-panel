// Estados y redes por sesión: lo que saldrá solo, qué día y por qué. Quitar una sesión, cambiar su día o anotar el cumpleaños.
// El plan lo hace el servidor (sesiones-redes.cjs); aquí se enseña y se corrige.
const TIPO = { xv:'Quinceañera', cumpleanos:'Cumpleaños', infantil:'Infantil', maternidad:'Maternidad', embarazadas:'Maternidad', graduacion:'Graduación', bodas:'Boda', boda:'Boda', familiar:'Familia', pareja:'Pareja', navidad:'Navidad', personal:'Personal' };
const ESTADO = {
  programada:['Programada', 'ok'], preguntar:['Falta el cumpleaños', 'medio'], esperando:['Esperando al cliente', 'medio'], revisando:['Revisando las fotos', 'medio'],
  publicando:['Publicando', 'medio'], publicada:['Publicada', 'ok'], en_prueba:['Se habría publicado', 'medio'], fallo:['No salió', 'mal'], fuera:['No se publica', 'medio'], quitada:['Quitada', 'medio'],
  retirando:['Retirando', 'medio'], retirada:['Retirada', 'medio'], retirar_a_mano:['Falta borrarla de las redes', 'mal'],
};
// El mismo texto que da el servidor (sesiones-redes-reglas.cjs): solo ese «no» se puede deshacer aquí, si se leyó mal.
const NO_PUBLICAR = 'El cliente pidió que no se publicaran.';
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'], MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const VIVOS = new Set(['programada', 'preguntar', 'esperando', 'revisando']), DE_CUMPLE = new Set(['xv', 'cumpleanos', 'infantil']);
// Sin respuesta, o con una a medias, no se sabe si salió. Es el único criterio del panel para eso.
export const dudoso = r => !r || r.red || r.tiempo || r.abortado || r.incompleta || r.status >= 500;
export const SIN_CONFIRMAR = Object.freeze(['Sin confirmación', 'Mire la cuenta antes de repetir.']);
export function diaYHora(fecha, hora) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) return '';
  const [a, m, d] = fecha.split('-').map(Number), [h, min] = String(hora || '').split(':').map(Number);
  return DIAS[new Date(Date.UTC(a, m - 1, d)).getUTCDay()] + ' ' + d + ' de ' + MESES[m - 1] + (Number.isFinite(h) ? ', ' + (h % 12 || 12) + ':' + String(min).padStart(2, '0') + (h < 12 ? ' a. m.' : ' p. m.') : '');
}
const MINIATURA = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
const nombreTipo = t => TIPO[t] || (t ? t[0].toUpperCase() + t.slice(1) : 'Sesión');
const boton = (op, texto) => '<button type="button" class="btn-linea" data-sr="' + op + '">' + texto + '</button>';
// El servidor manda la miniatura como enlace de datos; las primeras versiones mandaban solo el contenido.
const mini = b => /^data:/.test(b) ? b : 'data:image/jpeg;base64,' + b;
const CARRUSEL = { sin_hacer:'Sin hacer', pendiente:'En espera', listo:'Listo', permiso:'Falta su aprobación', retenido:'Retenido', rechazado:'Rechazado', a_mano:'Falta Instagram', publicado:'Publicado', retirado:'Retirado' };
const segundos = n => n ? Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0') : '';
export function pintaCarrusel(f, esc) {
  if (!f) return '<div class="sr-car"><p class="cfgnota">Abriendo…</p></div>';
  const c = f.carrusel;
  if (!c) return '<div class="sr-car"><p class="cfgnota">' + (f.puede ? 'Todavía no se ha hecho. Se prepara solo y espera su aprobación.' : 'Hacen falta tres fotos o más.') + '</p>' + (f.puede ? '<div class="sr-acc">' + boton('carrusel_prepara', 'Prepararlo ahora') + '</div>' : '') + '</div>';
  const m = c.musica || { opciones:[] }, abierto = !['a_mano', 'publicado', 'retirado'].includes(c.estado), flojas = (c.notas || []).filter(n => n.motivo);
  return '<div class="sr-car">' + (c.vista ? '<div class="sr-tira" tabindex="0" aria-label="Vista del carrusel, se desliza"><img src="' + esc(c.vista) + '" alt="Carrusel de ' + Number(c.laminas) + ' láminas"></div>' : '')
    + '<p><b>' + esc(c.estilo_nombre || 'Carrusel') + '</b> · ' + esc(CARRUSEL[c.estado] || c.estado) + (c.motivo ? '. ' + esc(c.motivo) : '') + '</p>'
    + (c.leyenda ? '<p class="sr-ley">' + esc(c.leyenda) + '</p>' : '')
    + (c.vista ? '<p class="cfgnota">Música</p>' + (m.opciones.length ? '<ol class="sr-mus">' + m.opciones.map(o => '<li><span><b>' + esc(o.titulo) + '</b> ' + esc([o.artista, segundos(o.segundos), o.en_tendencia ? 'en tendencia' : ''].filter(Boolean).join(' · ')) + '</span>' + (/^https:\/\//.test(o.oir || '') ? '<a href="' + esc(o.oir) + '" target="_blank" rel="noopener">Oír</a>' : '') + '</li>').join('') + '</ol>' : '<p>' + esc(m.motivo || 'Se elige al publicar.') + '</p>') : '')
    + (flojas.length ? '<details><summary>Notas de las fotos</summary><ul class="sr-mus">' + c.notas.map(n => '<li><span>Foto ' + Number(n.n) + ' · ' + Number(n.total) + ' de 100' + (n.motivo ? '. ' + esc(n.motivo) : '') + '</span></li>').join('') + '</ul></details>' : '')
    + (abierto && c.estilos?.length ? '<div class="campo sr-est"><label for="srEstilo">Estilo</label><select id="srEstilo"><option value="">El que mejor vaya</option>' + c.estilos.map(e => '<option value="' + esc(e.id) + '"' + (e.id === c.estilo ? ' selected' : '') + '>' + esc(e.nombre) + '</option>').join('') + '</select></div>' : '')
    + '<div class="sr-acc">' + (c.estado === 'permiso' ? '<button type="button" class="btn-solido" data-sr="carrusel_aprueba">Aprobar</button>' : '') + (c.estado === 'a_mano' ? '<button type="button" class="btn-solido" data-sr="carrusel_publicado">Ya lo publiqué</button>' + boton('carrusel_sin_musica', 'Publicar sin música') : '')
    + (c.vista ? boton('carrusel_baja', 'Bajar láminas') : '') + (c.leyenda ? boton('carrusel_copia', 'Copiar texto') : '') + (abierto ? boton('carrusel_prepara', 'Rehacer') : '') + (['listo', 'permiso'].includes(c.estado) ? boton('carrusel_rechaza', 'No usarlo') : '') + '</div></div>';
}
function tarjeta(s, esc, abierto) {
  const [chip, clase] = ESTADO[s.estado] || [s.estado, 'medio'], minis = (s.miniaturas || []).map(mini).filter(b => MINIATURA.test(b)).slice(0, 3), mas = Number(s.total) - minis.length, vivo = VIVOS.has(s.estado);
  return '<li class="sr-ses" data-sr-id="' + esc(s.id) + '"><div class="sr-fotos">' + minis.map(b => '<img src="' + esc(b) + '" alt="">').join('') + (minis.length && mas > 0 ? '<i>+' + mas + '</i>' : '') + '</div>'
    + '<div class="sr-datos"><b>' + esc(s.cliente || 'Cliente') + '</b><span>' + esc(nombreTipo(s.categoria)) + ' · ' + Number(s.total) + (Number(s.total) === 1 ? ' foto' : ' fotos') + '</span>'
    + '<span><i class="chip ' + clase + '">' + esc(chip) + '</i>' + (s.fecha && s.estado !== 'fuera' ? ' ' + esc(diaYHora(s.fecha, s.hora)) : '') + '</span>'
    + (s.motivo ? '<span class="sr-motivo">' + esc(s.motivo) + '</span>' : '') + '</div>'
    + '<div class="sr-acc">' + (s.carrusel ? '<button type="button" class="btn-linea" data-sr="carrusel" aria-expanded="' + (abierto?.id === s.id) + '">Carrusel · ' + esc(CARRUSEL[s.carrusel.estado] || 'Sin hacer') + '</button>' : '') + (vivo ? boton('fecha', 'Cambiar día') + (DE_CUMPLE.has(s.categoria) ? boton('cumple', s.cumple ? 'Corregir cumpleaños' : 'Poner cumpleaños') : '') + boton('quita', 'Quitar') : ['quitada', 'en_prueba', 'fallo'].includes(s.estado) || (s.estado === 'fuera' && s.motivo === NO_PUBLICAR) ? boton('repone', 'Volver a poner') : '') + '</div>' + (abierto?.id === s.id ? pintaCarrusel(abierto.ficha, esc) : '') + '</li>';
}
const MODO = { vivo:'Salen solas en Estado, Instagram y Facebook.', sombra:'En prueba: arma el plan, pero no publica ni escribe a nadie.' };
export function pintaSesiones(datos, esc, abierto = null) {
  // Sin plan del servidor, o apagado, no se enseña nada.
  if (!Array.isArray(datos?.sesiones) || !MODO[datos.modo]) return '';
  const l = datos.sesiones || [], h = datos.hechas || [];
  return '<section class="sr" aria-label="Sesiones programadas solas"><header><h2>Sesiones programadas solas</h2><i class="chip ' + (datos.modo === 'vivo' ? 'ok' : 'medio') + '">' + (datos.modo === 'vivo' ? 'Funcionando' : 'En prueba') + '</i></header>'
    + '<p class="cfgnota">' + MODO[datos.modo] + (datos.modo === 'vivo' && l.concat(h).some(s => s.carrusel) ? ' El carrusel de Instagram lo publica una persona, para ponerle música.' : '') + ' Se detienen si el cliente dice que no o deja una duda, si falta el permiso del tutor de un menor o si son fotos en ropa interior.</p>'
    + (l.length ? '<ul>' + l.map(s => tarjeta(s, esc, abierto)).join('') + '</ul>' : '<p class="cfgnota">No hay sesiones por publicar.</p>')
    + (h.length ? '<details' + (h.some(s => s.id === abierto?.id) ? ' open' : '') + '><summary>Anteriores · ' + h.length + '</summary><ul>' + h.map(s => tarjeta(s, esc, abierto)).join('') + '</ul></details>' : '') + '</section>';
}
export function creaSesiones({ llama, consulta = llama, avisa, cuadro, confirma, esc, repinta }) {
  let datos = null, leido = 0, ocupado = false, abierto = null, preguntando = false;
  const guarda = r => { if (r?.ok) { datos = r; leido = Date.now(); } return r; };
  return {
    html: () => pintaSesiones(datos, esc, abierto),
    ficha: () => abierto?.ficha,
    pon: r => { if (abierto) { abierto.ficha = r; repinta(); } },
    async carga(forzar = false) {
      if (ocupado || !forzar && Date.now() - leido < 60000) return;
      ocupado = true;
      const r = await consulta({ action:'sesionesRedes', operation:'lista' });
      ocupado = false; leido = Date.now();
      if (r?.ok && Array.isArray(r.sesiones)) { datos = r; repinta(); }
    },
    async clic(b) {
      const id = b.closest('[data-sr-id]')?.dataset.srId, s = [...(datos?.sesiones || []), ...(datos?.hechas || [])].find(x => x.id === id), op = b.dataset.sr;
      if (!s || b.disabled) return;
      if (op.startsWith('carrusel')) return this.carrusel(b, s, op);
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
    async carrusel(b, s, op) {
      const pide = (operation, mas = {}) => llama({ action:'sesionesRedes', operation, id:s.id, ...mas }), c = abierto?.id === s.id ? abierto.ficha?.carrusel : null;
      if (op === 'carrusel') {
        if (abierto?.id === s.id) { abierto = null; return repinta(); }
        abierto = { id:s.id, ficha:null }; repinta();
      }
      if (op === 'carrusel_copia') {
        try { await navigator.clipboard.writeText(c.leyenda); avisa('Texto copiado', 'Péguelo en la publicación.'); } catch { avisa('No se copió', 'Seleccione el texto y cópielo a mano.'); }
        return;
      }
      if (op === 'carrusel_baja') {
        b.disabled = true;
        for (let i = 0; i < c.laminas; i++) {
          const r = await pide('carrusel_corte', { i });
          if (!r?.ok) { b.disabled = false; return avisa('No se bajaron todas', r?.error || 'Sin respuesta del servidor.'); }
          const a = document.createElement('a'); a.href = r.imagen; a.download = 'carrusel-' + String(i + 1).padStart(2, '0') + '.jpg'; a.click();
        }
        b.disabled = false; return;
      }
      const nombre = s.titulo || 'Carrusel de ' + (s.cliente || 'una sesión');
      const pregunta = op === 'carrusel_aprueba' ? ['Va a aprobar: ' + nombre + '\n\nSi la sesión ya está publicada, al aprobar puede salir ya en Facebook.', 'Aprobar']
        : op === 'carrusel_sin_musica' ? [nombre + '\n\nSale ahora en Instagram, sin canción. Después no se le puede poner.', 'Publicar sin música']
        : op === 'carrusel_rechaza' ? ['Las fotos no saldrán en el muro. Sí salen en Estado e historias.', 'No usarlo'] : null;
      if (pregunta) {
        if (preguntando) return;
        preguntando = true;
        try { if (!await confirma(pregunta[0], { si:pregunta[1] })) return; } finally { preguntando = false; }
      }
      const elegido = op === 'carrusel_prepara' ? b.closest('.sr-car')?.querySelector('#srEstilo')?.value : '';
      b.disabled = true; const antes = b.textContent; if (op === 'carrusel_prepara') b.textContent = 'Preparando…';
      const r = await pide(op, elegido && elegido !== c?.estilo ? { estilo:elegido } : {});
      if (!r?.ok) { b.disabled = false; b.textContent = antes; if (op === 'carrusel') abierto = null; repinta(); return ['carrusel_aprueba', 'carrusel_sin_musica'].includes(op) && dudoso(r) ? avisa(...SIN_CONFIRMAR) : avisa('No se pudo', r?.error || 'Sin respuesta del servidor.'); }
      if (abierto?.id !== s.id) return;
      abierto.ficha = r; if (r.carrusel) s.carrusel = { estado:r.carrusel.estado, estilo:r.carrusel.estilo_nombre };
      repinta();
    },
  };
}
