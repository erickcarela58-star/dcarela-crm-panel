// Detalles animados del panel: dice por dónde entra y sale el cursor de cada botón para que la tinta nazca ahí (css/erikc-premium.css).
export const BOTONES = '.btn-solido,.btn-linea,.tarjeta-acceso button';

/** Punto del cursor dentro del botón, en porcentaje y sin salirse de él. */
export function puntoEn(caja, x, y) {
  const pct = (v, desde, largo) => Math.round(Math.min(100, Math.max(0, (v - desde) / (largo || 1) * 100)) * 10) / 10 + '%';
  return { mx: pct(x, caja.left, caja.width), my: pct(y, caja.top, caja.height) };
}

export function montaDetalles(doc = document) {
  const marca = ev => {
    if (ev.pointerType && ev.pointerType !== 'mouse' && ev.pointerType !== 'pen') return;
    const b = ev.target?.closest?.(BOTONES);
    if (!b || b.contains(ev.relatedTarget)) return;
    const { mx, my } = puntoEn(b.getBoundingClientRect(), ev.clientX, ev.clientY);
    b.style.setProperty('--mx', mx); b.style.setProperty('--my', my);
  };
  doc.addEventListener('pointerover', marca, { passive: true });
  doc.addEventListener('pointerout', marca, { passive: true });
}
