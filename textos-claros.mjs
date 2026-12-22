// Un aviso es para la persona, no para el programador: los mensajes crudos del navegador o del servidor («Failed to fetch»,
// «error 503», «Cannot read properties of null») se cambian por una frase clara. Lo demás pasa tal cual.
const CASOS = [
  [/failed to fetch|networkerror|load failed|network request failed|err_(internet|network|failed|connection)/i, 'No hay conexión con el servidor. Revise el internet e inténtelo de nuevo.'],
  [/\babort(ed|error)?\b|timed? ?out|timeout/i, 'Tardó demasiado en responder. Inténtelo de nuevo en un momento.'],
  [/permission[-_ ]denied|unauthenticated|unauthorized|forbidden|insufficient permissions|\b(http|status|código|error) 40[13]\b/i, 'Esta cuenta no tiene permiso para esa acción. Si debería tenerlo, avise al administrador.'],
  [/not[_ ]migrated|not implemented|internal (server )?error|service[ _]unavailable|\b(http|status|código|error) 5\d\d\b/i, 'El servidor no pudo completar la acción. Inténtelo de nuevo; si sigue igual, avise.'],
  [/^\s*(http |error )?4\d\d\s*$/i, 'El servidor no aceptó la acción. Actualice y vuelva a intentarlo.'],
  [/(type|reference|syntax|range)error|cannot read propert|is not a function|is not defined|is (null|undefined)\b|\[object /i, 'Algo falló dentro del panel. Recargue la página; si sigue igual, avise.'],
];
export function humaniza(detalle) {
  const t = String(detalle ?? '');
  return CASOS.find(([re]) => re.test(t))?.[1] || t;
}
