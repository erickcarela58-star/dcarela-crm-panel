const route = '/v1/crm/copy';
const receivedRoute = '/v1/crm/received';
const receivedSocketRoute = '/v1/crm/received-live';
const receivedSocketProtocol = 'dcarela-crm-copy-live';
const validId = id => typeof id === 'string' && /^[A-Za-z0-9._:-]{1,200}$/.test(id) && id !== '.' && id !== '..';
export function isCopyToken(token) {
  try {
    return JSON.parse(atob(String(token).split('.')[0].replaceAll('-', '+').replaceAll('_', '/'))).typ === 'dcarela-offline';
  } catch { return false; }
}

const make = (tag, text, name) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (name) node.className = name;
  return node;
};
const date = value => Number.isFinite(Date.parse(value)) ? new Intl.DateTimeFormat('es-DO', {
  timeZone: 'America/Santo_Domingo', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
}).format(new Date(value)) : '';
const messageText = row => {
  if (row.hidden) return 'Mensaje no disponible';
  if (row.attachment) return [row.body, 'Archivo disponible al reconectar'].filter(Boolean).join('\n');
  return row.body || (row.kind === 'call' ? 'Llamada' : 'Mensaje sin texto');
};

export function installCrmCopy({ auth, base, app, access, error, signOut, reload = () => location.reload() }) {
  const panel = make('section', null, 'crm-copy');
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Respaldo de conversaciones');
  const controls = make('header', null, 'crm-copy-header');
  const heading = make('h1', 'Conversaciones de respaldo');
  const state = make('p', '', 'crm-copy-state');
  state.setAttribute('role', 'status');
  const exit = make('button', 'Cerrar sesión');
  exit.type = 'button';
  exit.addEventListener('click', () => { void signOut(auth).catch(() => {}); });
  const reconnect = make('button', 'Volver al CRM');
  reconnect.type = 'button';
  reconnect.addEventListener('click', async () => {
    reconnect.disabled = true;
    try { await check(); }
    finally { reconnect.disabled = false; }
  });
  const actions = make('div', null, 'crm-copy-actions');
  actions.append(reconnect, exit);
  controls.append(heading, state, actions);
  const layout = make('div', null, 'crm-copy-layout');
  const list = make('ul', null, 'crm-copy-list');
  list.setAttribute('aria-label', 'Conversaciones recientes');
  const pendingRow = make('li');
  const pending = make('button', 'Recibidos durante la desconexión', 'crm-copy-chat');
  pending.type = 'button';
  pendingRow.hidden = true;
  pendingRow.append(pending);
  const detail = make('article', null, 'crm-copy-detail');
  detail.setAttribute('aria-label', 'Mensajes de la conversación');
  layout.append(list, detail);
  panel.append(controls, layout);
  app.before(panel);
  const viewCopy = make('button', 'Sin conexión · Consultar copia', 'crm-copy-offer');
  viewCopy.type = 'button';
  viewCopy.hidden = true;
  app.prepend(viewCopy);
  viewCopy.addEventListener('click', () => { void check(auth.currentUser, true); });

  let request, inboxRequest, selection = '', owner = '', snapshot = '', received = [];
  let receivedOpen = false, receivedAgain = false;
  let receivedSocket, receivedConnecting, receivedRenewAt = 0;
  let generation = 0, threadRequest = 0, restarting = false;
  function closeReceivedSocket() {
    const socket = receivedSocket;
    receivedSocket = null;
    if (socket && socket.readyState < 2) socket.close();
  }
  function clear() {
    viewCopy.hidden = true;
    generation++;
    threadRequest++;
    request = null;
    inboxRequest = null;
    receivedAgain = false;
    receivedConnecting = null;
    closeReceivedSocket();
    selection = '';
    owner = '';
    snapshot = '';
    received = [];
    receivedOpen = false;
    pendingRow.hidden = true;
    panel.hidden = true;
    list.replaceChildren();
    detail.replaceChildren();
  }
  function unavailable(text) {
    if (panel.hidden) return;
    clear();
    access.classList.remove('oculto');
    error.textContent = text;
    error.classList.add('on');
  }

  const fetchJson = async (path, token) => {
    const response = await fetch(base + path, { cache: 'no-store', redirect: 'error',
      ...(token ? { headers: { Authorization: 'Bearer ' + token } } : {}), signal: AbortSignal.timeout(6000) });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw Object.assign(new Error(data?.error || 'No se pudo leer el respaldo'), { status: response.status });
    return { data, source: response.headers.get('X-Dcarela-Source'), at: response.headers.get('X-Dcarela-Copy-At') };
  };
  async function copyToken(user) {
    const current = await user.getIdToken();
    return isCopyToken(current) ? current : user.getIdToken(true);
  }
  async function open(row) {
    const user = auth.currentUser, turn = ++threadRequest, sub = generation, at = snapshot;
    if (!user || user.uid !== owner) return;
    receivedOpen = false;
    pendingRow.hidden = !received.length;
    selection = row.id;
    for (const button of list.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.id === row.id));
    detail.replaceChildren(make('h2', row.name || 'Conversación'), make('p', 'Cargando mensajes…'));
    try {
      const reply = await fetchJson(route + '/' + row.id, await copyToken(user));
      if (turn !== threadRequest || sub !== generation || auth.currentUser?.uid !== owner) return;
      if (reply.source !== 'crm-copy' || reply.at !== at || reply.data?.id !== row.id || !Array.isArray(reply.data.messages)) {
        detail.replaceChildren(make('p', 'La copia cambió. Actualice la conversación.'));
        return;
      }
      const messages = make('ol', null, 'crm-copy-messages');
      for (const message of reply.data.messages) {
        const item = make('li', null, message.direction === 'out' ? 'saliente' : 'entrante');
        item.append(make('small', [message.direction === 'out' ? 'Enviado' : 'Recibido', date(message.at)].filter(Boolean).join(' · ')),
          make('p', messageText(message)));
        messages.append(item);
      }
      detail.replaceChildren(make('h2', row.name || 'Conversación'), messages.childElementCount ? messages : make('p', 'La copia no contiene mensajes de esta conversación.'));
    } catch (failure) {
      if (turn !== threadRequest || sub !== generation) return;
      if (failure.status === 401) unavailable('Su sesión de respaldo ya no está disponible.');
      else detail.replaceChildren(make('p', 'No se pudieron cargar los mensajes. Seleccione de nuevo la conversación.'));
    }
  }

  function drawReceived() {
    const scroll = detail.querySelector('ol')?.scrollTop || 0;
    const messages = make('ol', null, 'crm-copy-messages');
    for (const message of received) {
      const item = make('li', null, 'entrante');
      item.append(make('small', [message.name, date(message.at)].filter(Boolean).join(' · ')),
        make('p', messageText(message)));
      messages.append(item);
    }
    detail.replaceChildren(make('h2', 'Recibidos durante la desconexión'),
      messages.childElementCount ? messages : make('p', 'Todavía no hay mensajes nuevos en el buzón de Cloudflare.'));
    messages.scrollTop = scroll;
  }
  pending.addEventListener('click', () => {
    if (panel.hidden) return;
    threadRequest++;
    receivedOpen = true;
    selection = '';
    for (const button of list.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button === pending));
    drawReceived();
  });

  async function checkReceived(signal = false) {
    const user = auth.currentUser, sub = generation, at = snapshot;
    if (panel.hidden || document.hidden || restarting || user?.uid !== owner) return;
    if (inboxRequest) {
      if (signal) receivedAgain = true;
      return;
    }
    const valid = () => sub === generation && at === snapshot && auth.currentUser?.uid === owner && !panel.hidden;
    const task = (async () => {
      try {
        const reply = await fetchJson(receivedRoute, await copyToken(user));
        if (reply.source !== 'crm-copy' || reply.at !== at || !Array.isArray(reply.data?.messages))
          throw new Error('La copia cambió mientras se leía el buzón.');
        if (!valid()) return;
        received = reply.data.messages;
        pendingRow.hidden = !received.length && !receivedOpen;
        pending.textContent = received.length ? 'Recibidos durante la desconexión (' + received.length + ')' : 'Recibidos durante la desconexión';
        if (receivedOpen) drawReceived();
      } catch (failure) {
        if (!valid()) return;
        if (failure.status === 409) {
          void check(user, true);
          return;
        }
        if (failure.status === 401) {
          unavailable('Su sesión de respaldo ya no está disponible.');
          return;
        }
        received = [];
        pendingRow.hidden = !receivedOpen;
        if (receivedOpen) detail.replaceChildren(make('h2','Recibidos durante la desconexión'),
          make('p','El buzón de recepción no está disponible. Se actualizará al recuperar la conexión.'));
      }
    })();
    inboxRequest = task;
    try { await task; }
    finally {
      if (inboxRequest === task) {
        inboxRequest = null;
        const again = receivedAgain;
        receivedAgain = false;
        if (again && valid()) void checkReceived();
      }
    }
  }

  async function connectReceived() {
    const user = auth.currentUser, sub = generation, at = snapshot;
    const active = () => !panel.hidden && !document.hidden && !restarting
      && sub === generation && at === snapshot && user?.uid === owner && auth.currentUser?.uid === owner;
    if (!active() || receivedConnecting || typeof WebSocket !== 'function') return;
    if (receivedSocket && Date.now() < receivedRenewAt) return;
    closeReceivedSocket();
    const attempt = {};
    receivedConnecting = attempt;
    try {
      const token = await copyToken(user);
      if (!active() || receivedConnecting !== attempt || !isCopyToken(token)) return;
      const url = new URL(base + receivedSocketRoute);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(url, [receivedSocketProtocol, token]);
      receivedSocket = socket;
      receivedRenewAt = Date.now() + 100_000;
      socket.addEventListener('message', event => {
        if (receivedSocket === socket && active() && event.data === '{"type":"received-change"}') void checkReceived(true);
      });
      socket.addEventListener('close', () => {
        if (receivedSocket === socket) receivedSocket = null;
      });
    } catch {
      // La consulta periódica también funciona si el navegador no puede abrir el canal.
    } finally {
      if (receivedConnecting === attempt) receivedConnecting = null;
    }
  }

  async function show(reply, user) {
    if (reply.source !== 'crm-copy' || !date(reply.at) || !Array.isArray(reply.data?.conversations))
      throw new Error('La respuesta del respaldo llegó incompleta.');
    const rows = reply.data.conversations.filter(row => validId(row?.id));
    const previous = selection;
    const repaint = panel.hidden || owner !== user.uid || snapshot !== reply.at;
    owner = user.uid;
    snapshot = reply.at;
    if (!repaint) return;
    closeReceivedSocket();
    selection = '';
    receivedOpen = false;
    received = [];
    pendingRow.hidden = true;
    pending.setAttribute('aria-pressed', 'false');
    list.replaceChildren(pendingRow);
    for (const row of rows) {
      const entry = make('li'), button = make('button', null, 'crm-copy-chat');
      button.type = 'button';
      button.dataset.id = row.id;
      button.setAttribute('aria-pressed', 'false');
      button.append(make('span', row.name || 'Conversación'), make('small', date(row.at)));
      button.addEventListener('click', () => { void open(row); });
      entry.append(button);
      list.append(entry);
    }
    state.textContent = 'SERVICIOS desconectado. Solo lectura · Copia del ' + date(reply.at);
    app.classList.remove('on');
    viewCopy.hidden = true;
    access.classList.add('oculto');
    panel.hidden = false;
    detail.replaceChildren(make('p', rows.length ? 'Seleccione una conversación para leer sus mensajes.' : 'La copia no contiene conversaciones recientes.'));
    const selected = rows.find(row => row.id === previous);
    void checkReceived();
    void connectReceived();
    if (selected) await open(selected);
  }

  async function check(user = auth.currentUser, fallback = false) {
    if (!user || user.uid !== auth.currentUser?.uid || restarting) return false;
    if (request) return request;
    const sub = generation;
    const valid = () => sub === generation && auth.currentUser?.uid === user.uid;
    const task = (async () => {
      try {
        const { data: health } = await fetchJson('/healthz');
        if (!valid() || !health) return false;
        if (health.primaryConnected === true) {
          viewCopy.hidden = true;
          if (panel.hidden && !fallback) return false;
          const token = await user.getIdToken();
          if (isCopyToken(token)) {
            if (isCopyToken(await user.getIdToken(true)) || !valid()) return false;
            if (panel.hidden) return true;
          }
          if (!panel.hidden && valid()) {
            restarting = true;
            closeReceivedSocket();
            reload();
            return true;
          }
          return false;
        }
        if (health.primaryConnected !== false || !health.crmCopy?.generatedAt) {
          unavailable('El CRM está desconectado y la copia de conversaciones no está disponible.');
          return false;
        }
        // Un panel abierto conserva la ficha y su editor. El operador puede
        // consultar el respaldo mientras espera que vuelva la conexión.
        if (!fallback && panel.hidden && app.classList.contains('on') && app.dataset.crmOwner === user.uid) {
          viewCopy.hidden = false;
          return true;
        }
        if (!panel.hidden) state.textContent = 'SERVICIOS desconectado. Solo lectura · Copia del ' + date(snapshot);
        const token = await copyToken(user);
        if (!valid() || !isCopyToken(token)) return false;
        const reply = await fetchJson(route, token);
        if (!valid()) return false;
        await show(reply, user);
        return true;
      } catch {
        if (valid()) unavailable('No se pudo comprobar el acceso a la copia de conversaciones.');
        return false;
      }
    })();
    request = task;
    try { return await task; }
    finally { if (request === task) request = null; }
  }

  const poll = () => {
    if (document.hidden) {
      closeReceivedSocket();
      return;
    }
    void check().then(checkReceived);
    void connectReceived();
  };
  addEventListener('online', poll);
  addEventListener('focus', poll);
  document.addEventListener('visibilitychange', poll);
  setInterval(poll, 30_000);
  setInterval(() => { void checkReceived(); void connectReceived(); }, 10_000);
  return { check, clear };
}
