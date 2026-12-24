window.DCARELA_NUBE_URL = "https://dcarela-api.dcarela-compufoto.workers.dev";
window.CRM_CONFIG = window.DCARELA_CRM_CONFIG = {
  brandName: "D'Carela Compufoto",
  productName: "CRM",
  appTitle: "D'Carela CRM",
  subtitle: "CRM comercial - Bot WhatsApp 849-524-5620",
  logoText: "DC",
  logoUrl: "https://dcarelacompufoto.com/img/logo.webp",
  accent: "#3b82f6",
  accent2: "#06b6d4",

  // Identidad del negocio (checklist de comercialización, A). Otra instalación cambia solo esto:
  // el id del negocio en Firestore y sus números (1 + 10 dígitos). Mal escritos, el panel usa los de siempre.
  principalBusinessId: "dcarela",
  telefonos: { oficial: "18495245620", web: "18097575644", dueno: "18094785620" },
  marca: { nombre: "D' Carela Compufoto", instagram: "@dcarela_compufoto", ciudad: "La Romana" },

  notificationTag: "dcarela-crm",
  firebaseFunctionsBase: "https://dcarela-api.dcarela-compufoto.workers.dev/functions",
  firebaseAgendaUrl: "https://dcarela-api.dcarela-compufoto.workers.dev/functions/crmAgenda",
  firebaseReviewsUrl: "https://dcarela-api.dcarela-compufoto.workers.dev/functions/crmReviews",
  firebaseTransportEnabled: true,
  historyRecoveryOnly: false,
  appVersionUrl: "./app-version.json",
  publicPortfolioUrl: "https://dcarelacompufoto.com/combos.html",
  // URL de la home/catálogo/wizard para combos, precios y reservas.
  publicCatalogUrl: "https://dcarelacompufoto.com/combos.html",
  // URL para ver trabajos, fotos, galería o portafolio.
  publicGalleryUrl: "https://dcarelacompufoto.com/combos.html",
  publicWeddingUrl: "https://dcarelacompufoto.com/boda.html",
  adsPanelUrl: "https://crm.dcarelacompufoto.com/anuncios/",

  // Meta Pixel para tracking de eventos del panel (mismo pixel que el catálogo)
  metaPixelId: "1377359270081777",
  privateCombosMessage: "Te comparto los combos por aqui. Antes de confirmar disponibilidad necesito saber categoria, fecha tentativa y nombre.",

  addressText: "Estamos en C/ Juan Pablo Duarte, esquina Freddy Prestol Castillo, Los Mulos, Piedra Linda, Villa Hermosa, La Romana.",
  mapsUrl: "https://maps.app.goo.gl/HwabKLVeUr7czfp16",
  // Página con todas las redes en botones; es la que abre el QR de los recibos de este local.
  redesUrl: "https://dcarelacompufoto.com/redes/",

  // Identificador PUBLICO de la Pagina de Facebook (D' Carela Compufoto). No es una credencial:
  // cualquiera lo ve en la propia Pagina. Con el, los accesos del menu abren la bandeja de esta
  // Pagina en Meta Business Suite; sin el, no se pintan accesos.
  metaPageId: "278002815394052",
  // Solo para arreglar una ruta sin republicar el panel: si Meta cambia una direccion de su
  // bandeja, se pone aqui la buena y se publica solo este archivo. Vacio = las rutas por defecto.
  metaInboxLinks: {},

  businessNumber: "18495245620",
  businessDisplayNumber: "849-524-5620",
  whatsAppWebRecovery: true,
  whatsAppManualSend: true,
  galleryCollaborationDrafts: true,
  // Poner en true solo cuando SERVICIOS y la entrada ya atiendan crear historias y generar la estrategia
  // (y subir el ?v= de crm-config.js en index.html y v2.html para que el navegador no use el archivo viejo).
  marketingWriteEnabled: true,
  // Facturas que la Caja pide mandar por WhatsApp (apartado de «Hoy»): 'apagado' no se pregunta ni se ve; 'sombra' se ve y se copia,
  // sin nada que envíe o cambie; 'encendido' deja «Confirmar y enviar». Solo aparece si el servidor ya tiene crmFacturaEnvio.
  // Pasar a 'encendido' es decisión del dueño (y subir el ?v= de crm-config.js en index.html y v2.html).
  facturaEnvio: "sombra",
  defaultView: "conversations"
};
