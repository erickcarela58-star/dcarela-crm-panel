/** Si se estaba leyendo lo último y algo le quita alto al hilo (un aviso, el teclado), lo último sigue a la vista. */
export function sigueAlFinal(hilo, Observa = globalThis.ResizeObserver) {
  if (!hilo || !Observa) return null;
  let alto = hilo.clientHeight;
  const o = new Observa(() => {
    const antes = alto; alto = hilo.clientHeight;
    if (alto > 0 && alto < antes && hilo.scrollHeight - hilo.scrollTop - antes < 80) hilo.scrollTop = hilo.scrollHeight;
  });
  o.observe(hilo);
  return o;
}
