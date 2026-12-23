// Plantillas del WhatsApp oficial: biblioteca por ocasión, lo que está en Meta y el formulario con botones.
const ESTADO = { APPROVED:['Aprobada', 'ok'], PENDING:['En revisión', 'medio'], IN_APPEAL:['En revisión', 'medio'], REJECTED:['Rechazada', 'mal'], PAUSED:['En pausa', 'mal'], DISABLED:['Desactivada', 'mal'], MISSING_IN_META:['Ya no está en Meta', 'medio'] };
export const estadoMeta = e => ESTADO[String(e || '').toUpperCase()] || ['Sin confirmar', 'medio'];
export const BAJA = 'No quiero promociones';
export const conEjemplos = (texto, ejemplos) => String(texto || '').replace(/\{\{(\d+)\}\}/g, (todo, n) => ejemplos?.[n - 1] || todo);
export const cuantasVariables = texto => new Set([...String(texto || '').matchAll(/\{\{(\d+)\}\}/g)].map(m => m[1])).size;
export function burbuja({ cuerpo, pie, botones, ejemplos }, esc) {
  return '<div class="tpl-burbuja"><p>' + esc(conEjemplos(cuerpo, ejemplos)) + '</p>' + (pie ? '<small>' + esc(pie) + '</small>' : '')
    + (botones?.length ? '<div class="tpl-botones">' + botones.map(b => '<span>' + (b.url ? '↗ ' : '') + esc(b.texto) + '</span>').join('') + '</div>' : '') + '</div>';
}
export function pintaBiblioteca(plantillas, esc) {
  const grupos = new Map();
  for (const p of plantillas) grupos.set(p.ocasion, [...(grupos.get(p.ocasion) || []), p]);
  return [...grupos].map(([ocasion, lista]) => '<h3 class="tpl-ocasion">' + esc(ocasion) + '</h3><div class="cfggrid">' + lista.map(p => {
    const pedible = !p.estado || ['REJECTED', 'MISSING_IN_META'].includes(p.estado), [nombre, clase] = p.estado ? estadoMeta(p.estado) : [];
    return '<article class="cfgc tpl-ficha"><header><h3>' + esc(p.titulo) + '</h3>' + (nombre ? '<i class="chip ' + clase + '">' + nombre + '</i>' : '') + '</header>' + burbuja(p, esc)
      + '<div class="tpl-pie">' + (pedible ? '<button type="button" class="btn-solido" data-tpl-pide="' + esc(p.nombre) + '">Enviar a Meta</button><button type="button" class="btn-linea" data-tpl-cambia="' + esc(p.nombre) + '">Cambiar texto</button>' : '') + '</div></article>';
  }).join('') + '</div>').join('');
}
export function formulario(p, esc) {
  const b = (p?.botones || []).filter(x => !x.url && x.texto !== BAJA).map(x => x.texto), enlace = (p?.botones || []).find(x => x.url);
  return '<div class="mtapa"><b>' + (p ? 'Cambiar «' + esc(p.titulo) + '»' : 'Nueva plantilla') + '</b><button class="cerrarm" data-cerrar aria-label="Cerrar">×</button></div><div class="mcuerpo tpl-form"><div>'
    + '<div class="par"><div class="campo"><label for="tpTitulo">Nombre</label><input id="tpTitulo" maxlength="50" value="' + esc(p?.titulo || '') + '" placeholder="Campaña de Reyes"></div>'
    + '<div class="campo"><label for="tpCat">Tipo</label><select id="tpCat"><option value="MARKETING">Promoción o saludo</option><option value="UTILITY"' + (p?.categoria === 'UTILITY' ? ' selected' : '') + '>Aviso de algo que ya tiene</option></select></div></div>'
    + '<div class="campo"><label for="tpTexto">Texto</label><textarea id="tpTexto" rows="5" maxlength="1024" placeholder="¡Hola, {{1}}! …">' + esc(p?.cuerpo || '') + '</textarea><p class="cfgnota">{{1}} es el nombre del cliente. Siga con {{2}}, {{3}}… para lo demás que cambia.</p></div>'
    + '<div class="campo" id="tpEjemplosCampo" hidden><label>Ejemplos para Meta</label><div class="par" id="tpEjemplos"></div></div>'
    + '<div class="campo"><label>Botones</label><div class="tpl-campos">' + [0, 1, 2].map(i => '<input data-tpboton maxlength="25" aria-label="Botón ' + (i + 1) + '" placeholder="Botón ' + (i + 1) + '" value="' + esc(b[i] || '') + '">').join('') + '</div>'
    + '<label class="cuadro-check"><input type="checkbox" id="tpCombos"' + (enlace ? ' checked' : '') + '> Añadir «Ver combos y precios», que abre su página</label><p class="cfgnota" id="tpBaja" hidden>Las promociones llevan también «' + BAJA + '».</p></div>'
    + '</div><div class="tpl-previa"><b>Así lo recibe el cliente</b><div id="tpPrevia"></div></div></div>'
    + '<div class="mpatas"><button class="btn-linea" data-cerrar>Cancelar</button><button class="btn-solido" id="tpEnviar">Enviar a Meta</button></div>';
}
const SIN_ACENTOS = /[\u0300-\u036f]/g;
export const nombreInterno = (titulo, ahora = Date.now()) => (titulo.toLowerCase().normalize('NFD').replace(SIN_ACENTOS, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'plantilla').slice(0, 45) + '_' + Math.floor(ahora / 1000).toString(36);
export function creaPlantillas({ llama, consulta = llama, avisa, confirma, esc, abreModal, cierraModal, alEnviar }) {
  let biblioteca = [];
  async function envia(cuerpo, titulo) {
    const r = await llama({ action:'templates', operation:'create', ...cuerpo });
    if (!r?.ok) { avisa('No se envió', r?.error || 'Sin respuesta del servidor.'); return false; }
    avisa('«' + titulo + '» enviada a Meta', r.aviso || 'Se podrá usar cuando la apruebe.'); alEnviar(); return true;
  }
  function abre(p = null) {
    abreModal(formulario(p, esc));
    const m = document.getElementById('modal'), q = s => m.querySelector(s), URL_COMBOS = (p?.botones || []).find(b => b.url)?.url || 'https://dcarelacompufoto.com/combos.html';
    m.querySelectorAll('[data-cerrar]').forEach(b => { b.onclick = cierraModal; });
    const lee = () => {
      const promo = q('#tpCat').value === 'MARKETING', rapidos = [...m.querySelectorAll('[data-tpboton]')].slice(0, promo ? 2 : 3).map(i => i.value.trim()).filter(Boolean);
      return { titulo:q('#tpTitulo').value.trim(), categoria:q('#tpCat').value, cuerpo:q('#tpTexto').value.trim(), ejemplos:[...m.querySelectorAll('[data-tpejemplo]')].map(i => i.value.trim()), pie:p?.pie,
        botones:[...rapidos, ...(promo ? [BAJA] : [])].map(texto => ({ texto })).concat(q('#tpCombos').checked ? [{ texto:'Ver combos y precios', url:URL_COMBOS }] : []) };
    };
    const pinta = () => {
      const n = cuantasVariables(q('#tpTexto').value), caja = q('#tpEjemplos');
      if (caja.children.length !== n) { const antes = [...caja.querySelectorAll('input')].map(i => i.value); caja.innerHTML = Array.from({ length:n }, (_, i) => '<input data-tpejemplo maxlength="60" aria-label="Ejemplo de la variable ' + (i + 1) + '" placeholder="{{' + (i + 1) + '}}" value="' + esc(antes[i] ?? p?.ejemplos?.[i] ?? (i ? '' : 'María')) + '">').join(''); }
      const promo = q('#tpCat').value === 'MARKETING';
      q('#tpEjemplosCampo').hidden = !n; q('#tpBaja').hidden = !promo; m.querySelectorAll('[data-tpboton]')[2].hidden = promo;
      q('#tpPrevia').innerHTML = burbuja(lee(), esc);
    };
    q('.tpl-form').addEventListener('input', pinta); q('.tpl-form').addEventListener('change', pinta); pinta();
    q('#tpEnviar').onclick = async ev => {
      const d = lee(), b = ev.currentTarget;
      if (!d.titulo || d.cuerpo.length < 10) return avisa('Falta el nombre o el texto');
      if (d.ejemplos.some(x => !x)) return avisa('Falta un ejemplo', 'Meta pide uno por cada variable.');
      if (!d.botones.length) return avisa('Falta un botón', 'Así el cliente contesta con un toque.');
      b.disabled = true;
      if (await envia({ template_name:nombreInterno(d.titulo), display_name:d.titulo, body_text:d.cuerpo, category:d.categoria, examples:d.ejemplos, buttons:d.botones }, d.titulo)) cierraModal(); else b.disabled = false;
    };
  }
  return {
    abre,
    // Devuelve si el servidor tiene la biblioteca. Si no la trae, lo que hubiera se queda como estaba.
    async biblioteca(cont) {
      const r = await consulta({ action:'templates', operation:'biblioteca' });
      if (!r?.ok || !Array.isArray(r.plantillas)) return false;
      biblioteca = r.plantillas; cont.innerHTML = pintaBiblioteca(biblioteca, esc);
      cont.onclick = async ev => {
        const cambia = ev.target.closest('[data-tpl-cambia]'), pide = ev.target.closest('[data-tpl-pide]');
        if (cambia) return abre(biblioteca.find(p => p.nombre === cambia.dataset.tplCambia));
        if (!pide || pide.disabled) return;
        const p = biblioteca.find(x => x.nombre === pide.dataset.tplPide);
        if (!await confirma('Meta revisará «' + p.titulo + '». No le llega a ningún cliente.', { si:'Enviar a Meta' })) return;
        pide.disabled = true; if (!await envia({ de_biblioteca:p.nombre }, p.titulo)) pide.disabled = false;
      };
      return true;
    },
  };
}
