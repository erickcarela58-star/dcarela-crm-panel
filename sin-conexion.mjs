// Con SERVICIOS apagada el CRM abre su panel de siempre, avisa que no hay conexión y vuelve solo.
const CLAVE = 'crm_identidad';

export function guardaIdentidad(almacen, uid, negocio, identidad) {
  try {
    almacen.setItem(CLAVE, JSON.stringify({ uid, negocio, rol: identidad.rol_efectivo }));
  } catch { /* sin almacenamiento solo se pierde el arranque sin servidor */ }
}

export function olvidaIdentidad(almacen) {
  try { almacen.removeItem(CLAVE); } catch { /* nada que olvidar */ }
}

// Solo sirve para dibujar el menú: el servidor sigue decidiendo qué se puede leer o cambiar.
export function identidadGuardada(almacen, uid, negocio) {
  try {
    const g = JSON.parse(almacen.getItem(CLAVE) || 'null');
    if (!g || g.uid !== uid || g.negocio !== negocio || !g.rol) return null;
    return { ok: true, activo: true, rol_efectivo: g.rol, sucursal_efectiva: negocio };
  } catch { return null; }
}

export function esCorteDelServidor(respuesta) {
  if (!respuesta || respuesta.ok || respuesta.status === 403) return false;
  return !!(respuesta.red || respuesta.tiempo || respuesta.incompleta)
    || respuesta.status === 429 || respuesta.status >= 500;
}

export function createAvisoSinConexion({ app, prueba, verCopia, vuelve, cada = 15000, documento = document }) {
  let reloj = null, probando = false, barra = null;
  const oculta = () => {
    clearInterval(reloj);
    reloj = null;
    barra?.remove();
    barra = null;
    app.classList.remove('sin-servidor');
  };
  async function reintenta() {
    if (probando || !barra) return;
    probando = true;
    try {
      const respuesta = await prueba();
      if (barra && !esCorteDelServidor(respuesta)) {
        oculta();
        await vuelve();
      }
    } finally { probando = false; }
  }
  // `sondea` false: no se pregunta aparte; la barra se quita cuando una lectura normal vuelve a contestar.
  const muestra = ({ sondea = true } = {}) => {
    oculta();
    barra = documento.createElement('div');
    barra.className = 'sin-conexion';
    barra.setAttribute('role', 'status');
    const titulo = documento.createElement('b'), texto = documento.createElement('span');
    titulo.textContent = 'El servidor del negocio está apagado.';
    texto.textContent = (sondea ? 'Lees los chats desde la copia en la nube, pero no se puede' : 'Lo que ves puede no estar al día y no se puede') + ' enviar ni guardar cambios. Cuando vuelva, el panel sigue solo.';
    const dice = documento.createElement('div');
    dice.append(titulo, texto);
    barra.append(dice);
    if (verCopia) {
      const boton = documento.createElement('button');
      boton.type = 'button';
      boton.textContent = 'Ver copia de conversaciones';
      boton.addEventListener('click', () => { void verCopia(); });
      barra.append(boton);
    }
    app.append(barra);
    app.classList.add('sin-servidor');
    if (sondea) reloj = setInterval(() => { void reintenta(); }, cada);
  };
  // Para avisar a mitad de sesión sin rehacer la barra en cada lectura.
  const activo = () => barra !== null;
  const pasivo = () => barra !== null && reloj === null;
  return { muestra, oculta, reintenta, activo, pasivo };
}
