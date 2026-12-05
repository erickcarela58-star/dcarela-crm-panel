(function (host) {
  'use strict';
  const KEY = 'dcarela.crm.diagnostics.v1';
  const MAX = 150;
  const AGE_MS = 7 * 24 * 60 * 60 * 1000;
  const TYPES = new Set(['app_error', 'promise_error', 'api_error', 'sync_error', 'sync_recovered', 'live_error', 'live_closed', 'live_ready', 'offline', 'online']);
  const LANES = new Set(['messages', 'chat', 'pending', 'aux']);
  const LIVE = new Set(['sin iniciar', 'conectando', 'conectado', 'reintentando']);
  const listeners = new Set();
  const now = () => Date.now();
  const safe = value => typeof value === 'string' && /^[A-Za-z0-9._/-]{1,64}$/.test(value) && !/\d{7,}/.test(value) ? value : '';
  const validTime = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) && now() - Date.parse(value) < AGE_MS && Date.parse(value) <= now() + 60000;
  const normalize = row => {
    if (!row || !TYPES.has(row.type) || !validTime(row.at)) return null;
    return {
      at: row.at,
      type: row.type,
      component: safe(row.component),
      lane: LANES.has(row.lane) ? row.lane : '',
      action: safe(row.action),
      code: safe(row.code),
      status: Number.isInteger(row.status) && row.status >= 100 && row.status <= 599 ? row.status : null,
      count: Number.isInteger(row.count) && row.count > 0 ? Math.min(row.count, 999) : 1,
    };
  };
  const compactLive = rows => {
    let readySeen = false;
    return rows.filter(row => {
      if (row.type === 'live_error' || row.type === 'live_closed' || row.type === 'offline') {
        readySeen = false;
        return true;
      }
      if (row.type !== 'live_ready') return true;
      if (readySeen) return false;
      readySeen = true;
      return true;
    });
  };
  const read = () => {
    try {
      const parsed = JSON.parse(host.localStorage?.getItem(KEY) || '[]');
      return Array.isArray(parsed) ? compactLive(parsed.map(normalize).filter(Boolean)).slice(0, MAX) : [];
    } catch { return []; }
  };
  let events = read();
  const state = { live: 'sin iniciar', lanes: Object.create(null) };
  const announce = () => { for (const listener of listeners) { try { listener(); } catch {} } };
  const persist = () => { try { host.localStorage?.setItem(KEY, JSON.stringify(events)); } catch {} };
  const record = (type, info = {}) => {
    const row = normalize({...info, at: new Date().toISOString(), type});
    if (!row) return;
    if (row.type === 'live_ready' && events.find(item =>
      item.type === 'live_ready' || item.type === 'live_error' || item.type === 'live_closed' || item.type === 'offline')?.type === 'live_ready') return;
    const previous = events[0];
    if (previous && previous.type === row.type && previous.component === row.component && previous.lane === row.lane
        && previous.action === row.action && previous.code === row.code && previous.status === row.status
        && Date.parse(row.at) - Date.parse(previous.at) < 30000) {
      previous.at = row.at;
      previous.count = Math.min(previous.count + 1, 999);
    } else events.unshift(row);
    events = events.filter(item => validTime(item.at)).slice(0, MAX);
    persist(); announce();
  };
  const markLane = lane => {
    if (!LANES.has(lane)) return;
    const old = state.lanes[lane];
    state.lanes[lane] = new Date().toISOString();
    if (!old || now() - Date.parse(old) > 5000) announce();
  };
  const setLive = value => {
    if (!LIVE.has(value) || state.live === value) return;
    state.live = value; announce();
  };
  host.DcarelaDiagnostics = Object.freeze({
    record, markLane, setLive,
    entries: () => events.map(row => ({...row})),
    status: () => ({live:state.live, lanes:{...state.lanes}, online:host.navigator?.onLine !== false}),
    subscribe: listener => { listeners.add(listener); return () => listeners.delete(listener); },
  });
  host.addEventListener?.('error', event => {
    if (event?.error) record('app_error', {component:'panel', code:safe(event.error.name) || 'Error'});
  });
  host.addEventListener?.('unhandledrejection', event => {
    const reason = event?.reason;
    record('promise_error', {component:'panel', code:safe(reason?.code) || safe(reason?.name) || 'Error'});
  });
  host.addEventListener?.('offline', () => record('offline', {component:'browser'}));
  host.addEventListener?.('online', () => record('online', {component:'browser'}));
  host.addEventListener?.('storage', event => {
    if (event.key === KEY) { events = read(); announce(); }
  });
})(globalThis);
