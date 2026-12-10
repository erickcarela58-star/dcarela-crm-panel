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
  const muestra = () => {
    oculta();
    barra = documento.createElement('div');
    barra.className = 'sin-conexion';
    barra.setAttribute('role', 'status');
    const texto = documento.createElement('span');
    texto.textContent = 'Sin conexión con SERVICIOS: ves los chats desde la nube; enviar o cambiar algo necesita SERVICIOS. El panel vuelve solo.';
    barra.append(texto);
    if (verCopia) {
      const boton = documento.createElement('button');
      boton.type = 'button';
      boton.textContent = 'Ver copia de conversaciones';
      boton.addEventListener('click', () => { void verCopia(); });
      barra.append(boton);
    }
    app.append(barra);
    app.classList.add('sin-servidor');
    reloj = setInterval(() => { void reintenta(); }, cada);
  };
  // Para avisar a mitad de sesión sin rehacer la barra en cada lectura.
  const activo = () => barra !== null;
  return { muestra, oculta, reintenta, activo };
}
