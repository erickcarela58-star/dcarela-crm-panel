// Lo que la app de Windows le pide al CRM para publicar en TikTok y Marketplace. La app no tiene ficha: esta página llama al servidor con la
// sesión de la persona y le devuelve la respuesta. Solo existe dentro de la app (chrome.webview) y solo pasan estas cuatro acciones.
// Contrato: escritorio/CrmEscritorio/Redes/CONTRATO-APP.md.
export const DE_LA_APP = Object.freeze(['redesAppReclamar', 'redesAppLatido', 'redesAppResultado', 'redesAppLista']);
const REDES = new Set(['instagram', 'facebook', 'tiktok']), SITUACIONES = new Set(['sin_abrir', 'cargando', 'fuera', 'caducada', 'sin_confirmar', 'otra_cuenta', 'verificacion', 'dentro']);
// WhatsApp Web se usa a mano: se abre desde aquí, pero la app no cuenta su estado.
const ABRIBLES = new Set([...REDES, 'whatsapp']);
const llano = v => !!v && typeof v === 'object' && !Array.isArray(v);

export function creaPuenteRedes({ llama, web = globalThis.chrome?.webview, puede, alCambiar = () => {} }) {
  if (!web?.postMessage || !web.addEventListener) return { enApp:false, saluda:async () => false, abre:() => false, puede:() => false, redes:() => null };
  // Cómo está cada red en esta PC. null = la app todavía no lo ha dicho (o es anterior a la 1.0.16).
  let abierto = false, redes = null;
  const lee = l => Array.isArray(l) ? l.filter(c => llano(c) && REDES.has(c.red) && SITUACIONES.has(c.situacion) && c.sucursal === 'dcarela').slice(0, 12).map(c => ({ red:c.red, situacion:c.situacion, usuario:String(c.usuario || '').slice(0, 60) })) : null;
  const contesta = m => web.postMessage({ tipo:'dcarela.redes.respuesta', ...m });
  web.addEventListener('message', async ev => {
    const m = ev.data;
    if (llano(m) && m.tipo === 'dcarela.redes.estado') { if (abierto && puede()) { redes = lee(m.cuentas); alCambiar(); } return; }
    if (!llano(m) || m.tipo !== 'dcarela.redes.peticion' || typeof m.id !== 'string') return;
    const no = (error, codigo = '') => contesta({ id:m.id, ok:false, error, codigo });
    if (!abierto || !puede() || !DE_LA_APP.includes(m.accion) || !llano(m.datos)) return no('El CRM no aceptó la petición.');
    // `action` va al final: nada que venga en los datos puede cambiar a qué se llama.
    const r = await llama({ ...m.datos, action:m.accion }).catch(() => null);
    if (!r?.ok) return no(String(r?.error || 'Sin respuesta del servidor.').slice(0, 300), String(r?.codigo || r?.code || '').slice(0, 60));
    contesta({ id:m.id, ok:true, datos:r });
  });
  return {
    enApp:true,
    /** La app no pide nada hasta este saludo: quien entró es administrador y el servidor tiene las publicaciones encendidas. */
    async saluda() {
      if (!puede()) { abierto = false; return false; }
      const r = await llama({ action:'crmPublicaciones', operation:'vista' }).catch(() => null);
      abierto = !!r?.ok && puede();
      if (abierto) web.postMessage({ tipo:'dcarela.redes.hola' });
      return abierto;
    },
    /** Son las cuentas del negocio: solo quien administra Central las abre desde aquí. */
    puede:() => !!puede(),
    abre(red) { if (!puede()) return false; web.postMessage({ tipo:'dcarela.redes.abrir', ...(ABRIBLES.has(red) ? { red } : {}) }); return true; },
    redes:() => abierto && puede() ? redes : null,
  };
}
