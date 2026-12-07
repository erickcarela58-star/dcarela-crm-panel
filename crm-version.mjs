const releaseNumber = version => Number(/-crm-v(\d+)(?:-|$)/.exec(version || '')?.[1] || 0);

export function installVersionUpdater({button, loaded, page = location, request = fetch, clock = Date.now}) {
  if (!button) return null;
  let available = '';
  let busy = false;
  const loadedNumber = releaseNumber(loaded);

  function render() {
    button.hidden = false;
    button.className = available ? 'version hay' : 'version';
    button.disabled = busy;
    button.textContent = busy ? 'Actualizando…' : available
      ? 'Nueva versión · actualizar' : 'v' + loadedNumber;
    button.title = available ? 'Actualizar a ' + available : 'Versión ' + loaded;
  }

  async function refresh() {
    try {
      const url = new URL('./app-version.json', page.href);
      url.searchParams.set('t', clock());
      const response = await request(url, {cache:'no-store', signal:AbortSignal.timeout(3000)});
      if (response.ok) {
        const {version} = await response.json();
        if (typeof version === 'string' && releaseNumber(version) > Math.max(loadedNumber, releaseNumber(available))) {
          available = version;
        }
      }
    } catch { /* Conservar el último anuncio válido si se interrumpe el manifiesto. */ }
    render();
  }

  button.addEventListener('click', async () => {
    if (!available || busy) return;
    busy = true;
    render();
    try {
      await refresh();
      const target = new URL(page.href);
      target.searchParams.set('v', available);
      target.searchParams.set('_actualiza', clock());
      page.replace(target.href);
    } finally {
      busy = false;
      render();
    }
  });
  render();
  return refresh;
}
