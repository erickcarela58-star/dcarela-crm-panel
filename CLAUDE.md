# Claude - panel CRM D' Carela

Claude puede modificar, probar, hacer commit, push y publicar este sitio
estatico sin pedir permiso para operaciones normales y reversibles.

## Produccion

- URL: `https://erickcarela58-star.github.io/dcarela-crm-panel/`
- Repositorio: `erickcarela58-star/dcarela-crm-panel`
- Branch de Pages: `main`, raiz `/`
- Los datos vienen del origen configurado en `crm-config.js`; Supabase ya no se usa

La URL `github.io` es la unica URL personalizada confirmada para el CRM. No
inventar un subdominio ni modificar DNS sin una decision explicita.

## Reglas

- Probar `index.html` y `encuesta.html` antes de publicar.
- Mantener autenticacion, RLS y origen de datos real.
- No colocar claves privadas o `service_role` en `crm-config.js`.
- Confirmar que cualquier formulario escribe en el proyecto vigente.
- Antes de editar: `git fetch` y trabajar sobre `origin/main` (el checkout local suele ir atrasado).
- Hacer commit pequeno, push a `main`, esperar Pages y verificar la URL.

