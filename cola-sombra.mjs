// Seguimiento en SOMBRA: a quién tocaría seguir, cuándo y con qué texto. El panel solo lo enseña: abrir el chat o copiar el texto.
import { LINEAS, MOTIVOS, rotulo, legible, numero, cuando } from './cola-textos.mjs?v=549';

const MUESTRA = 'Muestra de estilo. No se envió. El texto real se redactaría de nuevo.';
const SIN_MUESTRA = Object.freeze({
  sin_modelo: 'La IA local no respondió; se intentará de nuevo.', no_escribir: 'La IA sugiere no escribirle.',
});
const RESULTADOS = Object.freeze({ habria_salido: 'Habría salido', habria_quedado_manual: 'Habría quedado para una persona', programado: 'Programado', manual: 'Le toca a una persona', no: 'No se le sigue' });
const boton = (datos, texto) => '<button type="button" class="btn-linea fe-mover" ' + datos + '>' + texto + '</button>';
const bloque = (titulo, nota, cuerpo) => '<section class="fe-lista cola-bloque"><div class="fe-cab"><h2>' + titulo + '</h2><span>' + nota + '</span></div>' + cuerpo + '</section>';

function muestra(x, datoCopia, esc, activo) {
  if (x.borrador) return '<div class="cola-muestra"><small>' + MUESTRA + '</small><p>' + esc(x.borrador) + '</p>' + boton(datoCopia, 'Copiar texto') + '</div>';
  const estado = x.borrador_estado || x.borrador_motivo;
  return '<p class="cola-sinmuestra">' + esc(estado ? rotulo(SIN_MUESTRA, estado) : activo ? 'Sin muestra todavía.' : 'Las muestras de texto están apagadas.') + '</p>';
}
function fila(x, cuandoTxt, datoCopia, esc, activo) {
  const id = esc(x.conversation_id);
  return '<li class="cola-fila"><div class="cola-quien"><span class="fe-txt"><b>' + esc(x.nombre || 'Contacto') + '</b>'
    + '<small class="cola-motivo">' + esc(x.por_que || legible(x.motivo)) + '</small>'
    + '<small class="cola-meta">' + esc([rotulo(LINEAS, x.linea), cuandoTxt, numero(x.intento) > 1 ? 'intento ' + x.intento : ''].filter(Boolean).join(' · ')) + '</small></span></div>'
    + muestra(x, datoCopia, esc, activo)
    + '<div class="cola-acc">' + boton('data-cola-abre="' + id + '"', 'Abrir chat') + '</div></li>';
}

function pintaMuestras(b) {
  const opcion = (valor, nombre) => '<button type="button" data-cola-borradores="' + valor + '" aria-pressed="' + (b.activo === (valor === 'si')) + '"'
    + (b.activo === (valor === 'si') ? ' class="on"' : '') + (b.puedeCambiar ? '' : ' disabled') + '>' + nombre + '</button>';
  return bloque('Muestras de texto', (numero(b.hoy) ?? 0) + ' de ' + (numero(b.tope) ?? 20) + ' hoy',
    '<div class="cola-texto"><div class="segmento" role="group" aria-label="Muestras de texto">' + opcion('no', 'Apagadas') + opcion('si', 'Encendidas') + '</div>'
    + '<p>Las redacta la IA local, que comparte la tarjeta de la PC con PhotoCraft. Solo el dueño puede encenderlas.</p></div>');
}
function pintaCuentas(datos, esc) {
  const celda = (n, nombre) => '<div class="fe-etapa"><span class="fe-n">' + (numero(n) ?? '—') + '</span><span class="fe-t">' + nombre + '</span></div>';
  const dias = (datos.ultimos7 || []).map(d => '<li class="cola-vig"><span>' + esc(d.dia) + '</span><b>' + (numero(d.habria_salido) ?? '—') + ' habrían salido · ' + (numero(d.manual) ?? '—') + ' a mano</b></li>').join('');
  const motivos = Object.entries(datos.no_por_motivo || {}).map(([m, n]) => '<li class="cola-vig"><span>' + esc(rotulo(MOTIVOS, m)) + '</span><b>' + (numero(n) ?? '—') + '</b></li>').join('');
  return '<div class="fe-etapas cola-etapas">' + celda(datos.hoy?.habria_salido, 'Habrían salido hoy') + celda(datos.hoy?.manual, 'A mano hoy') + '</div>'
    + (dias ? bloque('Últimos 7 días', 'En sombra: nada salió', '<ul>' + dias + '</ul>') : '')
    + (motivos ? bloque('A quién no se le sigue', 'Por motivo', '<ul>' + motivos + '</ul>') : '');
}
function pintaRegistro(registro, esc, activo) {
  const items = registro?.items || [];
  const cuerpo = !registro ? '<div class="cola-texto">' + boton('data-cola-registro', 'Ver el registro') + '</div>'
    : !items.length ? '<p class="cola-texto">Todavía no hay nada anotado.</p>'
      : '<ul>' + items.map((x, i) => fila({ ...x, por_que: rotulo(RESULTADOS, x.resultado) + (x.motivo ? ': ' + legible(x.motivo) : '') },
        cuando(x.tocaba_at), 'data-cola-copia-registro="' + i + '"', esc, activo)).join('') + '</ul>'
        + (registro.siguiente ? '<button type="button" class="kmas kmas-btn" data-cola-registro>Ver más</button>' : '');
  const otra = registro && !registro.siguiente ? '<div class="cola-texto">' + boton('data-cola-registro', 'Actualizar') + '</div>' : '';
  return bloque('Registro', 'Lo que habría pasado', cuerpo + otra);
}

export function pintaSombra({ datos, registro = null, error = '' }, esc) {
  const aviso = '<p class="cola-aviso">Sombra: el sistema calcula a quién seguiría, cuándo y con qué texto. No envía nada a ningún cliente.</p>';
  const fallo = error ? '<p class="cola-texto" role="alert">' + esc(error) + ' ' + boton('data-cola-parte="sombra"', 'Reintentar') + '</p>' : '';
  if (!datos) return aviso + (fallo || '<p class="cola-texto">Consultando…</p>');
  const activo = !!datos.borradores?.activo, lista = datos.programados || [], total = numero(datos.total_programados) ?? lista.length;
  const filas = lista.map(x => fila(x, x.estado === 'manual' ? 'le toca a una persona' : cuando(x.cuando), 'data-cola-copia="' + esc(x.conversation_id) + '"', esc, activo)).join('');
  return aviso + fallo + pintaCuentas(datos, esc)
    + bloque('A quién tocaría', total > lista.length ? lista.length + ' de ' + total : String(total), filas ? '<ul>' + filas + '</ul>' : '<p class="cola-texto">No hay nadie programado.</p>')
    + pintaMuestras(datos.borradores || {}) + pintaRegistro(registro, esc, activo);
}
