// El asistente del editor de flyers: el dueño escribe qué quiere, Claude mueve los controles, el motor V7 lo dibuja y el asistente
// revisa su propio resultado. Aquí no se guarda nada: eso sigue siendo «Guardar en la publicación».
const MAX_RONDA = 2, MAX_VISTA = 24000, ESPERA_MS = 90000;
export const IDEAS = ['Más elegante', 'Letra más grande', 'Otra foto', 'Otra plantilla', 'Otro titular'];
// Los controles que el servidor sabe cambiar (editor-asistente.cjs); lo demás no viaja.
export const CONTROLES = ['texto_muestra_l1', 'texto_muestra_l2', 'copy_secundario', 'cta_texto', 'etiqueta_texto', 'mes_texto', 'tipografia', 'tipografia_subtitulo', 'peso_titulo', 'mayusculas_titulo', 'escala_titulo', 'escala_subtitulo', 'escala_cta',
  'escala_marca', 'alineacion', 'alineacion_subtitulo', 'orden_lectura', 'acento', 'texto', 'color_subtitulo', 'color_marca', 'color_panel', 'efecto', 'sombra', 'dx_titulo', 'dy_titulo', 'dx_subtitulo', 'dy_subtitulo', 'dx_cta', 'dy_cta',
  'mostrar_marca', 'mostrar_contactos', 'mostrar_mes', 'degradado_modo', 'degradado_color1', 'degradado_color2', 'degradado_opacidad1', 'degradado_opacidad2'];
// Lo que se conserva al pasar a otra plantilla: los textos y lo que se muestra. Colores, tamaños y posiciones son de cada plantilla.
const SE_QUEDA = ['texto_muestra_l1', 'texto_muestra_l2', 'copy_secundario', 'cta_texto', 'etiqueta_texto', 'mes_texto', 'marca_texto', 'redes_texto', 'ubicacion_texto', 'mostrar_marca', 'mostrar_contactos', 'mostrar_mes', 'mostrar_whatsapp', 'preservar_foto'];

export const disenoDe = (plantilla, v) => ({ plantilla, ...Object.fromEntries(CONTROLES.filter(k => v[k] !== undefined && v[k] !== '').map(k => [k, v[k]])), publicacion: v._pieza_texto || '' });
// De los cambios del servidor a los campos del formulario. El titular vive en dos sitios cuando se edita una publicación.
export function camposDe(cambios) {
  const { plantilla: _p, foto_id, publicacion, ...c } = cambios, sale = Object.fromEntries(Object.entries(c).filter(([k]) => CONTROLES.includes(k)));
  if (c.texto_muestra_l1 !== undefined) sale.pieza_l1 = c.texto_muestra_l1;
  if (c.texto_muestra_l2 !== undefined) sale.pieza_l2 = c.texto_muestra_l2;
  if (foto_id) sale.foto_id = foto_id;
  if (publicacion) sale.pieza_texto = publicacion;
  return sale;
}
export const paraOtraPlantilla = (pieza, plantilla, v) => ({ ...pieza, estilo_id:plantilla, foto_id:v._foto_id || pieza.foto_id, texto:v._pieza_texto || pieza.texto, titular:{ l1:v._pieza_l1 || v.texto_muestra_l1, l2:v._pieza_l2 || v.texto_muestra_l2 || '' },
  documento_editor:{ ...pieza.documento_editor, personalizacion:Object.fromEntries(SE_QUEDA.filter(k => v[k] !== undefined).map(k => [k, v[k]])) } });

export function pintaAsistente(e, esc) {
  return '<div class="eia-pide"><input type="text" name="eia_mensaje" maxlength="400" autocomplete="off" aria-label="Qué quiere cambiar" placeholder="Dígame qué cambiar del flyer"' + (e.haciendo ? ' disabled' : '') + '>'
    + (e.haciendo ? '<button type="button" class="e238-btn" data-eia="para">Detener</button>' : '<button type="button" class="e238-btn" data-eia="pide">Pedir</button>') + '</div>'
    + '<div class="eia-dice" role="status">' + (e.haciendo ? '<span class="cargando"></span> ' + esc(e.haciendo)
      : e.dice ? '<p' + (e.mal ? ' class="eia-mal"' : '') + '>' + esc(e.dice) + '</p>' + (e.reparos ? '<p class="eia-mal">El motor todavía pone reparos: ' + esc(e.reparos) + '</p>' : '') + (e.antes ? '<button type="button" class="e238-btn" data-eia="deshace">Deshacer</button>' : '')
      : '') + '</div>'
    + (e.haciendo || e.dice ? '' : '<div class="eia-ideas">' + IDEAS.map(i => '<button type="button" class="e238-chip" data-eia-idea="' + esc(i) + '">' + esc(i) + '</button>').join('') + '</div>');
}
// La vista, más pequeña para que quepa en el pedido.
async function encoge(src) {
  if (!/^data:image\//.test(src || '')) return undefined;
  const img = new Image(); img.src = src; await img.decode();
  for (const [ancho, calidad] of [[420, .7], [420, .5], [320, .5], [240, .45]]) {
    const c = document.createElement('canvas'); c.width = ancho; c.height = Math.round(ancho * img.naturalHeight / img.naturalWidth); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const b = c.toDataURL('image/jpeg', calidad).split(',')[1]; if (b.length <= MAX_VISTA) return b;
  }
  return undefined;
}

// `sesion` es CONT.editorSesion: vive aunque el editor se vuelva a montar con otra plantilla. `actual()` da el formulario de ahora o null si se cerró.
export function creaAsistente({ sesion, actual, abre, ponCampo, llama, esc, encogeVista = encoge, espera = ESPERA_MS }) {
  const e = { haciendo:'', dice:'', mal:false, reparos:'', antes:null, previos:[], ultima:null };
  let caja = null, llega = null, parado = false;
  const guarda = () => caja?.closest('.ed-ses')?.querySelector('[data-ed-guarda]');
  const pinta = () => { if (!caja) return; caja.innerHTML = pintaAsistente(e, esc); const b = guarda(); if (b) b.disabled = !!e.haciendo; };
  const foto = () => { const a = actual().__api238; return { plantilla:a.idReal, valores:a.valores() }; };
  const sigue = () => { if (parado) throw Object.assign(new Error('Lo detuve. Puede deshacer lo que alcanzó a cambiar.'), { parado:true }); if (!actual()) throw Object.assign(new Error(''), { cerrado:true }); };
  // Hace un cambio y espera a que el motor lo dibuje.
  const dibuja = fn => new Promise(ok => { const reloj = setTimeout(() => fin({ error:'El motor tardó demasiado en dibujarlo.' }), espera), fin = r => { clearTimeout(reloj); llega = null; ok(r); }; llega = fin; fn(); });
  function pon(campos) {
    const f = actual(), a = f.__api238; a.guardaHistorial();
    if (campos.foto_id) a.ponFotoPrincipal(campos.foto_id);
    for (const [k, v] of Object.entries(campos)) if (f.elements[k]) ponCampo(f.elements[k], v);
    a.sincroniza(); a.guardaHistorial(); a.programaVista(0);
  }
  function aplica(cambios) {
    const { plantilla, valores } = foto(), campos = camposDe(cambios), otra = cambios.plantilla && cambios.plantilla !== plantilla;
    return dibuja(() => {
      if (otra) { sesion.pieza = paraOtraPlantilla(sesion.pieza, cambios.plantilla, valores); abre(cambios.plantilla, sesion.pieza.id); }
      if (!otra || Object.keys(campos).length) pon(campos);
    });
  }
  const revisionDe = r => r?.error ? { estado:'error', motivos:[r.error] } : r?.control ? { estado:r.control.estado, motivos:r.control.motivos || [] } : null;
  async function pide(mensaje) {
    mensaje = String(mensaje || '').trim(); if (!mensaje || e.haciendo) return;
    const antes = foto(); let cambio = false;
    parado = false; Object.assign(e, { haciendo:'Mirando el flyer…', dice:'', mal:false, reparos:'', antes:null }); pinta();
    try {
      for (let ronda = 0; ronda <= MAX_RONDA; ronda++) {
        const { plantilla, valores } = foto(), vista = await encogeVista(actual().__api238.ultimaVista()).catch(() => undefined), revision = revisionDe(e.ultima);
        const r = await llama({ action:'crmEmpleado', operation:'editor_pide', id:'planificador:' + sesion.pieza.id, pedido:{ mensaje, ronda, diseno:disenoDe(plantilla, valores), previos:e.previos, ...(vista ? { vista } : {}), ...(revision ? { revision } : {}) } }).catch(x => ({ ok:false, error:x?.message }));
        sigue();
        if (!r?.ok) { if (!cambio) throw new Error(r?.error || 'El asistente no contestó.'); break; }
        const hay = Object.keys(r.cambios || {}).length > 0;
        // Lo primero que dice es lo que usted pidió; si después corrige algo, se añade.
        if (!e.dice) e.dice = r.dice; else if (hay && r.dice) e.dice += ' ' + r.dice;
        if (!hay) break;
        e.haciendo = ronda ? 'Corrigiendo un detalle…' : 'Cambiando el flyer…'; pinta();
        cambio = true; await aplica(r.cambios); sigue();
        e.haciendo = 'Revisando cómo quedó…'; pinta();
      }
      e.previos = [...e.previos, { pidio:mensaje, dice:e.dice }].slice(-3);
      const rev = cambio && revisionDe(e.ultima); if (rev && rev.estado !== 'apta') e.reparos = rev.motivos.slice(0, 2).join('. ') || 'revise el diseño antes de guardar';
    } catch (x) { if (x.cerrado) return; Object.assign(e, { dice:x.message, mal:!x.parado }); }
    finally { e.haciendo = ''; if (cambio) e.antes = antes; pinta(); }
  }
  async function deshace() {
    const { plantilla, valores } = e.antes; Object.assign(e, { haciendo:'Volviendo a como estaba…', dice:'', reparos:'', mal:false, antes:null }); e.previos.pop(); pinta();
    const campos = Object.fromEntries(Object.entries(valores).filter(([k]) => !['_pieza_id', '_formato', '_fotos_mosaico_ids', 'preservar_foto'].includes(k)).map(([k, v]) => [k.replace(/^_/, ''), v]));
    await dibuja(() => { if (actual().__api238.idReal !== plantilla) { sesion.pieza = paraOtraPlantilla(sesion.pieza, plantilla, valores); abre(plantilla, sesion.pieza.id); } pon(campos); });
    if (!actual()) return; Object.assign(e, { haciendo:'', dice:'Quedó como estaba.' }); pinta();
  }
  // Cada vez que se abre el editor (también al cambiar de plantilla) se engancha a la vista del motor y se pinta donde toca.
  function monta(f, lugar) {
    const a = f.__api238, vista = a.alVista, estado = a.alEstado;
    a.alVista = async (r, v, o) => { await vista?.(r, v, o); if (!o?.pendiente) { e.ultima = { control:r.control_diseno || null }; llega?.(e.ultima); } };
    a.alEstado = (tipo, texto) => { estado?.(tipo, texto); if (tipo === 'error') { e.ultima = { error:texto }; llega?.(e.ultima); } };
    caja = document.createElement('section'); caja.className = 'eia e238-card'; caja.setAttribute('aria-label', 'Pedir un cambio al asistente'); lugar(caja);
    // El editor escucha todo lo que pasa en su formulario: lo de aquí no le toca.
    for (const t of ['input', 'change', 'keydown', 'pointerdown']) caja.addEventListener(t, ev => { ev.stopPropagation(); if (t === 'keydown' && ev.key === 'Enter' && ev.target.name === 'eia_mensaje') { ev.preventDefault(); pide(ev.target.value); } });
    caja.addEventListener('click', ev => { const b = ev.target.closest('button'); if (!b) return; ev.preventDefault(); ev.stopPropagation();
      if (b.dataset.eiaIdea) return pide(b.dataset.eiaIdea); if (b.dataset.eia === 'para') { parado = true; e.haciendo = 'Deteniendo…'; return pinta(); } if (b.dataset.eia === 'deshace') return deshace(); pide(caja.querySelector('[name=eia_mensaje]').value); });
    pinta();
  }
  return { monta, pide, deshace, estado:e };
}
