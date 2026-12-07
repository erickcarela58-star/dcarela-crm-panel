// Piezas para que la bandeja y el hilo cambien sin rehacerse enteros.

// Cada contenedor recuerda de qué texto salió cada hijo: solo se toca el que cambió.
const LISTAS = new WeakMap();

const clavesUnicas = piezas => {
  const vistas = new Map();
  return piezas.map(p => {
    const n = vistas.get(p.clave) || 0;
    vistas.set(p.clave, n + 1);
    return n ? { ...p, clave: p.clave + '#' + n } : p;
  });
};

// `piezas`: [{clave, html}], y cada html produce UN elemento. `conserva(nodo)` evita tocar uno que está en uso (un audio sonando).
export function actualizaLista(cont, piezas, { conserva = () => false } = {}) {
  const antes = LISTAS.get(cont) || new Map(), ahora = new Map(), lista = clavesUnicas(piezas);
  const activo = cont.ownerDocument.activeElement, foco = activo && activo !== cont && cont.contains(activo) ? lugarDelFoco(cont, activo, antes) : null;
  const nuevas = [];
  for (const { clave, html } of lista) {
    const previa = antes.get(clave), sirve = previa && previa.nodo.parentNode === cont;
    if (sirve && (previa.html === html || conserva(previa.nodo))) ahora.set(clave, previa);
    else { const pieza = { html, nodo: null }; ahora.set(clave, pieza); nuevas.push(pieza); }
  }
  if (nuevas.length) {
    const molde = cont.ownerDocument.createElement('template');
    molde.innerHTML = nuevas.map(p => p.html).join('');
    const nodos = [...molde.content.children];
    if (nodos.length !== nuevas.length) throw new Error('Cada pieza de la lista debe ser un solo elemento');
    nuevas.forEach((p, i) => { p.nodo = nodos[i]; });
  }
  const quedan = new Set([...ahora.values()].map(p => p.nodo));
  for (const hijo of [...cont.childNodes]) if (!quedan.has(hijo)) hijo.remove();
  let sigue = cont.firstChild;
  for (const { nodo } of ahora.values()) {
    if (nodo === sigue) sigue = sigue.nextSibling;
    else cont.insertBefore(nodo, sigue);
  }
  LISTAS.set(cont, ahora);
  if (foco && cont.ownerDocument.activeElement !== activo) devuelveFoco(ahora, foco);
  return nuevas.length;
}
// Obliga a rehacer la lista entera la próxima vez.
export const olvidaLista = cont => { LISTAS.delete(cont); };

const ENFOCABLES = 'a[href],button,input,select,textarea,[tabindex]';
function lugarDelFoco(cont, activo, piezas) {
  for (const [clave, { nodo }] of piezas) {
    if (nodo.contains(activo)) return { clave, indice: nodo === activo ? -1 : [...nodo.querySelectorAll(ENFOCABLES)].indexOf(activo) };
  }
  return null;
}
function devuelveFoco(piezas, { clave, indice }) {
  const nodo = piezas.get(clave)?.nodo;
  (indice < 0 ? nodo : nodo?.querySelectorAll(ENFOCABLES)[indice])?.focus({ preventScroll: true });
}

// Igualdad de filas campo a campo. Comparar el JSON de 2.200 fichas bloqueaba la pantalla en cada aviso.
const mismoValor = (a, b) => a === b || (a !== null && b !== null && typeof a === 'object' && typeof b === 'object' && JSON.stringify(a) === JSON.stringify(b));
function mismaFila(a, b) {
  if (a === b) return true;
  const claves = Object.keys(a);
  return claves.length === Object.keys(b).length && claves.every(k => Object.hasOwn(b, k) && mismoValor(a[k], b[k]));
}
export const mismasFilas = (a, b) => a.length === b.length && a.every((fila, i) => mismaFila(fila, b[i]));

// Guarda lo último usado y suelta lo más viejo.
export function memoriaReciente(max) {
  const datos = new Map();
  return {
    lee(clave) {
      if (!datos.has(clave)) return undefined;
      const valor = datos.get(clave);
      datos.delete(clave); datos.set(clave, valor);
      return valor;
    },
    tiene: clave => datos.has(clave),
    guarda(clave, valor) {
      datos.delete(clave); datos.set(clave, valor);
      if (datos.size > max) datos.delete(datos.keys().next().value);
    },
    vacia: () => datos.clear(),
  };
}

// Varios avisos seguidos se atienden en una sola pasada.
export function juntaAvisos(fn, ms, { espera = setTimeout, suelta = clearTimeout } = {}) {
  let reloj = null, ultimo = null;
  const corre = () => { reloj = null; const args = ultimo; ultimo = null; fn(...args); };
  const pide = (...args) => { ultimo = args; reloj ??= espera(corre, ms); };
  pide.cancela = () => { if (reloj !== null) suelta(reloj); reloj = null; ultimo = null; };
  return pide;
}

// Crear un formateador de fecha por cada mensaje costaba más que dibujarlo.
const HORA = new Intl.DateTimeFormat('es-DO', { hour: '2-digit', minute: '2-digit' });
const DIA = new Intl.DateTimeFormat('es-DO', { day: 'numeric', month: 'short' });
const DIA_CON_ANIO = new Intl.DateTimeFormat('es-DO', { day: 'numeric', month: 'short', year: 'numeric' });
const SEMANA = new Intl.DateTimeFormat('es-DO', { weekday: 'long' });
const medianoche = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const diasAtras = (d, hoy) => Math.round((medianoche(hoy) - medianoche(d)) / 86_400_000);
const fecha = (d, hoy) => (d.getFullYear() === hoy.getFullYear() ? DIA : DIA_CON_ANIO).format(d);
export const horaCorta = d => HORA.format(d);
// La lista: hora si es de hoy, «ayer», el día de la semana y después la fecha.
export function cuandoEnLista(d, hoy = new Date()) {
  const n = diasAtras(d, hoy);
  return n === 0 ? HORA.format(d) : n === 1 ? 'ayer' : n > 1 && n < 7 ? SEMANA.format(d) : fecha(d, hoy);
}
// El separador del hilo.
export function rotuloDia(d, hoy = new Date()) {
  const n = diasAtras(d, hoy), dia = SEMANA.format(d);
  return n === 0 ? 'Hoy' : n === 1 ? 'Ayer' : n > 1 && n < 7 ? dia[0].toUpperCase() + dia.slice(1) : fecha(d, hoy);
}
