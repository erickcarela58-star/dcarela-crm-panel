// Miniaturas del planificador. El mes llega sin ellas (con ellas pesaba hasta 28 MB y el cambio de mes parecía no responder);
// cada una se trae, por día, cuando su hueco entra en pantalla.
const HUECO = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7#mini:';
const BUSCA = 'img[src^="data:image/gif"][src*="#mini:"]';

export function creaMiniaturas({ pideDia, Interseccion = globalThis.IntersectionObserver, Mutacion = globalThis.MutationObserver }) {
  let contexto = null, guardadas = new Map(), items = [], raiz = null, vista = null, trabajando = false;
  const cola = new Set();

  function pinta() {
    for (const img of raiz?.querySelectorAll(BUSCA) || []) {
      const real = guardadas.get(img.getAttribute('src').slice(HUECO.length + 11));
      if (real) { vista?.unobserve(img); img.src = real; }
    }
  }
  async function trabaja() {
    if (trabajando) return;
    trabajando = true;
    try {
      while (cola.size) {
        const [dia] = cola, de = contexto;
        cola.delete(dia);
        let r = null;
        try { r = await pideDia(dia); } catch { /* el hueco queda y se vuelve a pedir al mostrarlo otra vez */ }
        if (de !== contexto || !r?.ok) continue;
        for (const x of r.items || []) if (x.miniatura) guardadas.set(x.id, x.miniatura);
        for (const x of items) if (String(x.miniatura || '').startsWith(HUECO) && guardadas.has(x.id)) x.miniatura = guardadas.get(x.id);
        pinta();
      }
    } finally { trabajando = false; }
  }
  function pide(img) {
    const dia = String(img.getAttribute('src') || '').slice(HUECO.length, HUECO.length + 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dia)) { cola.add(dia); void trabaja(); }
  }
  const observa = () => { for (const img of raiz.querySelectorAll(BUSCA)) vista.observe(img); };

  return {
    // Las piezas tal como las usa el panel: con su miniatura si ya se trajo, o con un hueco que la pide al verse.
    prepara(lista, de) {
      if (de !== contexto) { contexto = de; guardadas = new Map(); cola.clear(); }
      items = lista.map(x => x.miniatura_pendiente ? { ...x, miniatura: guardadas.get(x.id) || HUECO + x.fecha + ':' + x.id } : x);
      return items;
    },
    vigila(elemento) {
      if (!elemento || elemento === raiz || !Interseccion || !Mutacion) return;
      raiz = elemento;
      vista?.disconnect();
      vista = new Interseccion(entradas => { for (const e of entradas) if (e.isIntersecting) { vista.unobserve(e.target); pide(e.target); } }, { rootMargin: '200px' });
      new Mutacion(observa).observe(raiz, { childList: true, subtree: true });
      observa();
    },
  };
}
