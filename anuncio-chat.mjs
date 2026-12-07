// De qué anuncio llegó el cliente: una tarjeta dentro de su primer mensaje, como en WhatsApp.
// Lo guardado en la ficha sale al instante; la imagen la trae el servidor y se recuerda mientras el panel esté abierto.
const fecha = v => v ? new Date(v).toLocaleDateString('es-DO', { day:'numeric', month:'long' }) : '';
export const llegoPorAnuncio = c => !!(c && (c.anuncio_id || c.anuncio_clid || c.anuncio_titular));
const enlaceSeguro = v => /^https:\/\/((www\.|m\.)?(facebook|instagram)\.com|fb\.me)\//.test(v || '') ? v : '';
const imagenSegura = v => /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v || '') ? v : '';
const MARGEN_MS = 5 * 60_000;

export function pintaAnuncioDelChat(c, vista, esc) {
  const titulo = vista?.titulo || c.anuncio_titular || 'Anuncio de Meta', texto = vista?.texto || c.anuncio_texto || '';
  const imagen = imagenSegura(vista?.imagen), enlace = enlaceSeguro(vista?.enlace) || enlaceSeguro(c.anuncio_url), visto = fecha(c.anuncio_visto_en);
  const [abre, cierra] = enlace ? ['<a class="anc-tarjeta" href="' + esc(enlace) + '" target="_blank" rel="noopener noreferrer">', '</a>'] : ['<div class="anc-tarjeta">', '</div>'];
  return abre + (imagen ? '<img src="' + imagen + '" alt="Imagen del anuncio">' : '')
    + '<span><small>Llegó por un anuncio' + (visto ? ' · ' + esc(visto) : '') + (vista?.campana ? ' · ' + esc(vista.campana) : '') + '</small>'
    + '<b>' + esc(titulo) + '</b>' + (texto ? '<em>' + esc(texto) + '</em>' : '') + '</span>' + cierra;
}

// El mensaje que trae la tarjeta: el primero del cliente desde que se vio el anuncio; si no hay, su primero.
export function mensajeDelAnuncio(c, mensajes, instante) {
  const suyos = mensajes.filter(m => m.direction !== 'out');
  const desde = Date.parse(c.anuncio_visto_en || '') - MARGEN_MS;
  return suyos.find(m => instante(m) >= desde) || suyos[0] || null;
}

export function createAnuncioDelChat({ esc, llama, repinta }) {
  const vistas = new Map();
  return function tarjeta(c) {
    if (!llegoPorAnuncio(c)) return '';
    const id = c.id || c._id, clave = c.anuncio_id || id;
    if (!vistas.has(clave)) {
      vistas.set(clave, null);
      void llama({ action:'anuncioVista', conversation_id:id }).then(r => {
        if (!r?.ok) return;   // se queda con lo de la ficha; no se insiste en cada repintado
        vistas.set(clave, r);
        repinta(id);
      });
    }
    return pintaAnuncioDelChat(c, vistas.get(clave), esc);
  };
}
